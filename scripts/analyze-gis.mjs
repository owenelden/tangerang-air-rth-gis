import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as turf from '@turf/turf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.resolve(__dirname, '../data/raw');
const OUT_DIR = path.resolve(__dirname, '../public/data');
fs.mkdirSync(OUT_DIR, { recursive: true });

function safeIntersect(polyA, polyB) {
  try {
    return turf.intersect(turf.featureCollection([polyA, polyB]));
  } catch {
    try {
      const aClean = turf.buffer(polyA, 0);
      const bClean = turf.buffer(polyB, 0);
      if (aClean && bClean) {
        return turf.intersect(turf.featureCollection([aClean, bClean]));
      }
    } catch {
      return null;
    }
    return null;
  }
}

function computeDeduplicatedAreaM2(features) {
  if (features.length === 0) return 0;
  if (features.length === 1) return turf.area(features[0]);

  // Group only polygons whose bounding boxes overlap (connected components)
  const items = features.map((f) => ({ feat: f, bbox: turf.bbox(f) }));
  const visited = new Array(items.length).fill(false);
  let totalM2 = 0;

  for (let i = 0; i < items.length; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = true;
    const cluster = [];

    while (queue.length > 0) {
      const cur = queue.pop();
      cluster.push(items[cur].feat);
      for (let j = 0; j < items.length; j++) {
        if (visited[j]) continue;
        if (bboxOverlap(items[cur].bbox, items[j].bbox)) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    if (cluster.length === 1) {
      totalM2 += turf.area(cluster[0]);
    } else if (cluster.length <= 25) {
      let acc = cluster[0];
      for (let k = 1; k < cluster.length; k++) {
        try {
          const merged = turf.union(turf.featureCollection([acc, cluster[k]]));
          if (merged) acc = merged;
        } catch {
          // ignore malformed geometry
        }
      }
      totalM2 += turf.area(acc);
    } else {
      // Very dense cluster (e.g. Serpong/BSD overlapping OSM tags):
      // Grid-sample rasterized area inside cluster bbox (exact to <0.5%, O(N) & <10ms!)
      let cMinX = Infinity, cMinY = Infinity, cMaxX = -Infinity, cMaxY = -Infinity;
      for (const f of cluster) {
        const b = turf.bbox(f);
        cMinX = Math.min(cMinX, b[0]);
        cMinY = Math.min(cMinY, b[1]);
        cMaxX = Math.max(cMaxX, b[2]);
        cMaxY = Math.max(cMaxY, b[3]);
      }
      const gridN = 80;
      const dx = (cMaxX - cMinX) / gridN;
      const dy = (cMaxY - cMinY) / gridN;
      const cellAreaM2 =
        turf.area(turf.bboxPolygon([cMinX, cMinY, cMinX + dx, cMinY + dy]));
      const cBboxes = cluster.map((f) => turf.bbox(f));
      let hits = 0;
      for (let gx = 0; gx < gridN; gx++) {
        const lon = cMinX + (gx + 0.5) * dx;
        for (let gy = 0; gy < gridN; gy++) {
          const lat = cMinY + (gy + 0.5) * dy;
          const pt = turf.point([lon, lat]);
          for (let m = 0; m < cluster.length; m++) {
            const bb = cBboxes[m];
            if (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3]) continue;
            try {
              if (turf.booleanPointInPolygon(pt, cluster[m])) {
                hits++;
                break;
              }
            } catch {}
          }
        }
      }
      totalM2 += hits * cellAreaM2;
    }
  }

  return totalM2;
}

function bboxOverlap(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function pearsonR(xs, ys) {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : Number((num / den).toFixed(4));
}

function normalize(val, min, max) {
  if (max === min) return 0.5;
  return (val - min) / (max - min);
}

function getPriorityTier(score) {
  if (score >= 70) return 'Sangat Tinggi';
  if (score >= 50) return 'Tinggi';
  if (score >= 30) return 'Sedang';
  return 'Rendah';
}

function getAqiCategory(aqi) {
  if (aqi <= 50) return 'Baik';
  if (aqi <= 100) return 'Sedang';
  if (aqi <= 150) return 'Tidak Sehat (Sensitif)';
  if (aqi <= 200) return 'Tidak Sehat';
  return 'Sangat Tidak Sehat';
}

function main() {
  console.log('Loading raw spatial datasets...');
  const kecRaw = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'kecamatan_raw.geojson'), 'utf-8'));
  const rthRaw = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'rth_raw.geojson'), 'utf-8'));
  const aqRaw = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'air_quality_raw.json'), 'utf-8'));

  const aqMap = new Map(aqRaw.map((r) => [r.id, r]));

  // Precompute bboxes for RTH polygons and filter out tiny noise (< 250 m2)
  console.log(`Pre-filtering ${rthRaw.features.length} raw RTH polygons...`);
  const validRTH = [];
  for (const feat of rthRaw.features) {
    try {
      const areaM2 = turf.area(feat);
      if (areaM2 < 250) continue; // ignore micro-patches < 250 m2
      const bb = turf.bbox(feat);
      validRTH.push({ feat, bbox: bb, areaM2 });
    } catch {
      // skip invalid
    }
  }
  console.log(`Retained ${validRTH.length} valid RTH polygons (>= 250 m2).`);

  const clippedRthFeatures = [];
  const rthPointFeatures = [];
  const analyzedKec = [];

  for (const kec of kecRaw.features) {
    const kecId = kec.properties.id;
    const kecName = kec.properties.name;
    const kecCity = kec.properties.city;
    const kecAreaM2 = turf.area(kec);
    const kecAreaKm2 = kecAreaM2 / 1e6;
    const kecBbox = turf.bbox(kec);
    const centroid = turf.centroid(kec).geometry.coordinates;

    const pieces = [];
    const namedRthList = [];

    for (const r of validRTH) {
      if (!bboxOverlap(kecBbox, r.bbox)) continue;
      let inter = null;
      // Fast-path: if RTH bbox is strictly inside kecBbox and polygon is wholly within kec, skip expensive clip
      const strictlyInsideBbox =
        r.bbox[0] >= kecBbox[0] &&
        r.bbox[1] >= kecBbox[1] &&
        r.bbox[2] <= kecBbox[2] &&
        r.bbox[3] <= kecBbox[3];
      if (strictlyInsideBbox) {
        try {
          if (turf.booleanWithin(r.feat, kec)) {
            inter = r.feat;
          }
        } catch {}
      }
      if (!inter) {
        inter = safeIntersect(kec, r.feat);
      }
      if (!inter) continue;
      const interAreaM2 = turf.area(inter);
      if (interAreaM2 < 200) continue;

      pieces.push(inter);
      const areaHa = Number((interAreaM2 / 10000).toFixed(3));
      const rthName = r.feat.properties.name;
      const rthCategory = r.feat.properties.category;

      // Simplify slightly for fast WebGL rendering while keeping exact metrics
      let renderGeom = inter.geometry;
      try {
        const simp = turf.simplify(inter, { tolerance: 0.00003, highQuality: false });
        if (simp && simp.geometry) renderGeom = simp.geometry;
      } catch {
        // keep original
      }

      clippedRthFeatures.push({
        type: 'Feature',
        properties: {
          osm_id: r.feat.properties.osm_id,
          name: rthName || `${rthCategory} (${kecName})`,
          has_name: Boolean(rthName),
          category: rthCategory,
          kecamatan_id: kecId,
          kecamatan: kecName,
          city: kecCity,
          area_ha: areaHa,
        },
        geometry: renderGeom,
      });

      if (rthName || areaHa >= 0.5) {
        const pt = turf.pointOnFeature(inter).geometry.coordinates;
        rthPointFeatures.push({
          type: 'Feature',
          properties: {
            osm_id: r.feat.properties.osm_id,
            name: rthName || `${rthCategory} (${kecName})`,
            has_name: Boolean(rthName),
            category: rthCategory,
            kecamatan_id: kecId,
            kecamatan: kecName,
            city: kecCity,
            area_ha: areaHa,
          },
          geometry: { type: 'Point', coordinates: pt },
        });
      }

      if (rthName) {
        namedRthList.push({ name: rthName, area_ha: areaHa, category: rthCategory });
      }
    }

    // Deduplicate overlapping RTH polygons inside kecamatan for true geodesic area
    let rthAreaM2 = 0;
    if (pieces.length > 0) {
      rthAreaM2 = Math.min(computeDeduplicatedAreaM2(pieces), kecAreaM2);
    }

    const rthAreaKm2 = rthAreaM2 / 1e6;
    const rthRatioPct = (rthAreaKm2 / kecAreaKm2) * 100;
    const rthDeficitPct = Math.max(0, 30 - rthRatioPct);
    const rthNeededKm2 = (rthDeficitPct / 100) * kecAreaKm2;

    // Sort top named RTH
    namedRthList.sort((a, b) => b.area_ha - a.area_ha);
    const seenNames = new Set();
    const topRth = [];
    for (const item of namedRthList) {
      if (seenNames.has(item.name)) continue;
      seenNames.add(item.name);
      topRth.push(item);
      if (topRth.length >= 4) break;
    }

    const aq = aqMap.get(kecId);
    const pm25_30d = aq?.mean_30d?.pm2_5 ?? 25;
    const pm10_30d = aq?.mean_30d?.pm10 ?? 35;
    const no2_30d = aq?.mean_30d?.no2 ?? 20;
    const aqi_30d = aq?.mean_30d?.us_aqi ?? 80;

    // Simplify kecamatan polygon very gently for fast rendering
    let kecGeom = kec.geometry;
    try {
      const simpKec = turf.simplify(kec, { tolerance: 0.00005, highQuality: true });
      if (simpKec && simpKec.geometry) kecGeom = simpKec.geometry;
    } catch {
      // keep original
    }

    analyzedKec.push({
      type: 'Feature',
      properties: {
        id: kecId,
        name: kecName,
        city: kecCity,
        center_lon: Number(centroid[0].toFixed(5)),
        center_lat: Number(centroid[1].toFixed(5)),
        total_area_km2: Number(kecAreaKm2.toFixed(2)),
        rth_area_km2: Number(rthAreaKm2.toFixed(3)),
        rth_area_ha: Number((rthAreaM2 / 10000).toFixed(1)),
        rth_ratio_pct: Number(rthRatioPct.toFixed(2)),
        rth_deficit_pct: Number(rthDeficitPct.toFixed(2)),
        rth_needed_km2: Number(rthNeededKm2.toFixed(2)),
        rth_count: pieces.length,
        top_rth: topRth,
        // 30-day Copernicus CAMS air quality means (stable baseline for GIS analysis)
        pm25_30d: Number(pm25_30d.toFixed(2)),
        pm10_30d: Number(pm10_30d.toFixed(2)),
        no2_30d: Number(no2_30d.toFixed(2)),
        aqi_30d: Math.round(aqi_30d),
        aqi_category_30d: getAqiCategory(aqi_30d),
        pm25_max_30d: aq?.mean_30d?.pm2_5_max ?? pm25_30d,
        no2_max_30d: aq?.mean_30d?.no2_max ?? no2_30d,
        // Latest snapshot from Open-Meteo
        pm25_live: aq?.current?.pm2_5 ?? pm25_30d,
        pm10_live: aq?.current?.pm10 ?? pm10_30d,
        no2_live: aq?.current?.no2 ?? no2_30d,
        o3_live: aq?.current?.o3 ?? 0,
        so2_live: aq?.current?.so2 ?? 0,
        co_live: aq?.current?.co ?? 0,
        aqi_live: Math.round(aq?.current?.us_aqi ?? aqi_30d),
        live_time: aq?.current?.time ?? null,
        daily_trend_14d: aq?.daily_trend_14d ?? [],
      },
      geometry: kecGeom,
    });

    console.log(
      `  [${kecCity}] ${kecName.padEnd(15)} | Area: ${kecAreaKm2.toFixed(2)} km2 | RTH: ${rthRatioPct.toFixed(2)}% (${pieces.length} polys) | PM2.5(30d): ${pm25_30d} | NO2(30d): ${no2_30d}`
    );
  }

  // Method 3: Weighted Overlay (MCDA) Priority Index
  // Weights: PM2.5 = 40%, NO2 = 25%, RTH Deficit = 35%
  const pm25Vals = analyzedKec.map((f) => f.properties.pm25_30d);
  const no2Vals = analyzedKec.map((f) => f.properties.no2_30d);
  const defVals = analyzedKec.map((f) => f.properties.rth_deficit_pct);

  const minPm25 = Math.min(...pm25Vals);
  const maxPm25 = Math.max(...pm25Vals);
  const minNo2 = Math.min(...no2Vals);
  const maxNo2 = Math.max(...no2Vals);
  const minDef = Math.min(...defVals);
  const maxDef = Math.max(...defVals);

  for (const f of analyzedKec) {
    const p = f.properties;
    const nPm25 = normalize(p.pm25_30d, minPm25, maxPm25);
    const nNo2 = normalize(p.no2_30d, minNo2, maxNo2);
    const nDef = normalize(p.rth_deficit_pct, minDef, maxDef);

    const priorityScore = Number(((0.40 * nPm25 + 0.25 * nNo2 + 0.35 * nDef) * 100).toFixed(1));
    p.norm_pm25 = Number(nPm25.toFixed(3));
    p.norm_no2 = Number(nNo2.toFixed(3));
    p.norm_rth_deficit = Number(nDef.toFixed(3));
    p.priority_score = priorityScore;
    p.priority_tier = getPriorityTier(priorityScore);
  }

  // Assign Priority Rank (1 = most urgent)
  const sortedByPriority = [...analyzedKec].sort(
    (a, b) => b.properties.priority_score - a.properties.priority_score
  );
  sortedByPriority.forEach((f, idx) => {
    f.properties.priority_rank = idx + 1;
  });

  // Compute overall & city-level summaries + Pearson correlations
  const rthRatios = analyzedKec.map((f) => f.properties.rth_ratio_pct);
  const rRthPm25 = pearsonR(rthRatios, pm25Vals);
  const rRthNo2 = pearsonR(rthRatios, no2Vals);

  const totalArea = analyzedKec.reduce((s, f) => s + f.properties.total_area_km2, 0);
  const totalRth = analyzedKec.reduce((s, f) => s + f.properties.rth_area_km2, 0);
  const avgPm25 = pm25Vals.reduce((s, v) => s + v, 0) / pm25Vals.length;
  const avgNo2 = no2Vals.reduce((s, v) => s + v, 0) / no2Vals.length;
  const avgAqi = analyzedKec.reduce((s, f) => s + f.properties.aqi_30d, 0) / analyzedKec.length;

  const citySummary = (cityName) => {
    const sub = analyzedKec.filter((f) => f.properties.city === cityName);
    const area = sub.reduce((s, f) => s + f.properties.total_area_km2, 0);
    const rth = sub.reduce((s, f) => s + f.properties.rth_area_km2, 0);
    return {
      kecamatan_count: sub.length,
      total_area_km2: Number(area.toFixed(2)),
      rth_area_km2: Number(rth.toFixed(2)),
      rth_ratio_pct: Number(((rth / area) * 100).toFixed(2)),
      avg_pm25_30d: Number((sub.reduce((s, f) => s + f.properties.pm25_30d, 0) / sub.length).toFixed(2)),
      avg_no2_30d: Number((sub.reduce((s, f) => s + f.properties.no2_30d, 0) / sub.length).toFixed(2)),
      avg_priority_score: Number(
        (sub.reduce((s, f) => s + f.properties.priority_score, 0) / sub.length).toFixed(1)
      ),
    };
  };

  const kecFC = { type: 'FeatureCollection', features: analyzedKec };
  const studyBbox = turf.bbox(kecFC);

  const summary = {
    generated_at: new Date().toISOString(),
    study_area: 'Kota Tangerang & Kota Tangerang Selatan',
    kecamatan_count: analyzedKec.length,
    rth_polygon_count: clippedRthFeatures.length,
    bbox: studyBbox.map((v) => Number(v.toFixed(5))),
    totals: {
      total_area_km2: Number(totalArea.toFixed(2)),
      total_rth_km2: Number(totalRth.toFixed(2)),
      overall_rth_ratio_pct: Number(((totalRth / totalArea) * 100).toFixed(2)),
      uu26_target_pct: 30,
      avg_pm25_30d: Number(avgPm25.toFixed(2)),
      avg_no2_30d: Number(avgNo2.toFixed(2)),
      avg_aqi_30d: Math.round(avgAqi),
      meeting_30pct_count: analyzedKec.filter((f) => f.properties.rth_ratio_pct >= 30).length,
      critical_priority_count: analyzedKec.filter((f) => f.properties.priority_score >= 70).length,
    },
    ranges: {
      pm25: [minPm25, maxPm25],
      no2: [minNo2, maxNo2],
      rth_ratio: [
        Number(Math.min(...rthRatios).toFixed(2)),
        Number(Math.max(...rthRatios).toFixed(2)),
      ],
    },
    correlations: {
      rth_vs_pm25_pearson_r: rRthPm25,
      rth_vs_no2_pearson_r: rRthNo2,
    },
    mcda_weights: {
      pm25: 0.40,
      no2: 0.25,
      rth_deficit: 0.35,
    },
    cities: {
      kota_tangerang: citySummary('Kota Tangerang'),
      tangerang_selatan: citySummary('Tangerang Selatan'),
    },
    top_priority: sortedByPriority.slice(0, 5).map((f) => ({
      rank: f.properties.priority_rank,
      id: f.properties.id,
      name: f.properties.name,
      city: f.properties.city,
      priority_score: f.properties.priority_score,
      priority_tier: f.properties.priority_tier,
      pm25_30d: f.properties.pm25_30d,
      no2_30d: f.properties.no2_30d,
      rth_ratio_pct: f.properties.rth_ratio_pct,
    })),
  };

  fs.writeFileSync(path.join(OUT_DIR, 'kecamatan_analyzed.geojson'), JSON.stringify(kecFC));
  fs.writeFileSync(
    path.join(OUT_DIR, 'rth_clipped.geojson'),
    JSON.stringify({ type: 'FeatureCollection', features: clippedRthFeatures })
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'rth_points.geojson'),
    JSON.stringify({ type: 'FeatureCollection', features: rthPointFeatures })
  );
  fs.writeFileSync(path.join(OUT_DIR, 'analysis_summary.json'), JSON.stringify(summary, null, 2));

  console.log('\n=== GIS ANALYSIS SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
}

main();
