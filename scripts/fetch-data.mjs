import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as turf from '@turf/turf';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.resolve(__dirname, '../data/raw');
fs.mkdirSync(RAW_DIR, { recursive: true });

const TARGET_KECAMATAN = [
  // Kota Tangerang (13)
  { name: 'Batuceper', city: 'Kota Tangerang', aliases: ['batuceper', 'batu ceper'] },
  { name: 'Benda', city: 'Kota Tangerang', aliases: ['benda'] },
  { name: 'Cibodas', city: 'Kota Tangerang', aliases: ['cibodas'] },
  { name: 'Ciledug', city: 'Kota Tangerang', aliases: ['ciledug'] },
  { name: 'Cipondoh', city: 'Kota Tangerang', aliases: ['cipondoh'] },
  { name: 'Jatiuwung', city: 'Kota Tangerang', aliases: ['jatiuwung'] },
  { name: 'Karang Tengah', city: 'Kota Tangerang', aliases: ['karang tengah', 'karangtengah'] },
  { name: 'Karawaci', city: 'Kota Tangerang', aliases: ['karawaci'] },
  { name: 'Larangan', city: 'Kota Tangerang', aliases: ['larangan'] },
  { name: 'Neglasari', city: 'Kota Tangerang', aliases: ['neglasari'] },
  { name: 'Periuk', city: 'Kota Tangerang', aliases: ['periuk'] },
  { name: 'Pinang', city: 'Kota Tangerang', aliases: ['pinang'] },
  { name: 'Tangerang', city: 'Kota Tangerang', aliases: ['tangerang', 'kecamatan tangerang'] },
  // Kota Tangerang Selatan (7)
  { name: 'Ciputat', city: 'Tangerang Selatan', aliases: ['ciputat'] },
  { name: 'Ciputat Timur', city: 'Tangerang Selatan', aliases: ['ciputat timur'] },
  { name: 'Pamulang', city: 'Tangerang Selatan', aliases: ['pamulang'] },
  { name: 'Pondok Aren', city: 'Tangerang Selatan', aliases: ['pondok aren', 'pondokaren'] },
  { name: 'Serpong', city: 'Tangerang Selatan', aliases: ['serpong'] },
  { name: 'Serpong Utara', city: 'Tangerang Selatan', aliases: ['serpong utara'] },
  { name: 'Setu', city: 'Tangerang Selatan', aliases: ['setu'] },
];

const OVERPASS_ENDPOINTS = [
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function queryOverpass(query, label) {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`[Overpass] Fetching ${label} from ${endpoint}...`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'TangerangEcoAirGIS/1.0 (Academic GIS Project)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) {
        console.warn(`[Overpass] HTTP ${res.status} from ${endpoint}`);
        continue;
      }
      const text = await res.text();
      if (!text.trim().startsWith('{')) {
        console.warn(`[Overpass] Non-JSON response from ${endpoint}`);
        continue;
      }
      const json = JSON.parse(text);
      if (json && Array.isArray(json.elements)) {
        console.log(`[Overpass] Got ${json.elements.length} elements for ${label}`);
        return json;
      }
    } catch (err) {
      console.warn(`[Overpass] Failed ${endpoint}: ${err.message}`);
    }
  }
  throw new Error(`All Overpass endpoints failed for ${label}`);
}

function stitchWaysToRings(wayGeoms) {
  const segments = wayGeoms
    .filter((g) => Array.isArray(g) && g.length >= 2)
    .map((g) => g.map((pt) => [pt.lon, pt.lat]));

  const rings = [];
  const used = new Array(segments.length).fill(false);
  const samePt = (a, b) => Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let ring = [...segments[i]];

    let extended = true;
    while (extended && !samePt(ring[0], ring[ring.length - 1])) {
      extended = false;
      const tail = ring[ring.length - 1];
      const head = ring[0];

      for (let j = 0; j < segments.length; j++) {
        if (used[j]) continue;
        const seg = segments[j];
        if (samePt(tail, seg[0])) {
          ring = ring.concat(seg.slice(1));
          used[j] = true;
          extended = true;
          break;
        } else if (samePt(tail, seg[seg.length - 1])) {
          ring = ring.concat([...seg].reverse().slice(1));
          used[j] = true;
          extended = true;
          break;
        } else if (samePt(head, seg[seg.length - 1])) {
          ring = seg.slice(0, -1).concat(ring);
          used[j] = true;
          extended = true;
          break;
        } else if (samePt(head, seg[0])) {
          ring = [...seg].reverse().slice(0, -1).concat(ring);
          used[j] = true;
          extended = true;
          break;
        }
      }
    }

    if (ring.length >= 4) {
      if (!samePt(ring[0], ring[ring.length - 1])) {
        ring.push(ring[0]);
      }
      rings.push(ring);
    }
  }
  return rings;
}

function relationToGeoJSONFeature(el) {
  const outerGeoms = [];
  const innerGeoms = [];
  for (const m of el.members || []) {
    if (m.type === 'way' && m.geometry) {
      if (m.role === 'inner') innerGeoms.push(m.geometry);
      else outerGeoms.push(m.geometry);
    }
  }
  const outerRings = stitchWaysToRings(outerGeoms);
  const innerRings = stitchWaysToRings(innerGeoms);
  if (outerRings.length === 0) return null;

  let geometry;
  if (outerRings.length === 1) {
    geometry = { type: 'Polygon', coordinates: [outerRings[0], ...innerRings] };
  } else {
    geometry = { type: 'MultiPolygon', coordinates: outerRings.map((r) => [r]) };
  }

  return {
    type: 'Feature',
    properties: { ...(el.tags || {}), osm_id: el.id },
    geometry,
  };
}

function normalizeName(str) {
  return (str || '')
    .toLowerCase()
    .replace(/^kecamatan\s+/i, '')
    .replace(/^kec\.\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchSingleFromNominatim(target) {
  const queries = [
    `Kecamatan ${target.name}, ${target.city}, Banten, Indonesia`,
    `${target.name}, ${target.city}, Indonesia`,
  ];
  for (const q of queries) {
    await sleep(1100);
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=geojson&polygon_geojson=1&limit=8`;
    console.log(`[Nominatim] Querying: ${q}`);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TangerangEcoAirGIS/1.0 (Academic GIS Project)' },
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) continue;
    const gj = await res.json();
    const polys = (gj.features || [])
      .filter((f) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'))
      .map((f) => ({ feat: f, areaKm2: turf.area(f) / 1e6 }))
      .filter(({ areaKm2 }) => areaKm2 >= 4.5 && areaKm2 <= 50);

    if (polys.length > 0) {
      const chosen = polys[0].feat;
      const [lon, lat] = turf.centroid(chosen).geometry.coordinates;
      if (lon >= 106.52 && lon <= 106.80 && lat >= -6.38 && lat <= -6.08) {
        return {
          type: 'Feature',
          properties: {
            id: target.name.toLowerCase().replace(/\s+/g, '-'),
            name: target.name,
            city: target.city,
            source_id: chosen.properties?.osm_id || null,
            area_check_km2: Number(polys[0].areaKm2.toFixed(2)),
            center_lon: Number(lon.toFixed(5)),
            center_lat: Number(lat.toFixed(5)),
          },
          geometry: chosen.geometry,
        };
      }
    }
  }
  return null;
}

async function fetchKecamatanBoundaries() {
  const cachePath = path.join(RAW_DIR, 'kecamatan_raw.geojson');

  // Query ONLY admin_level=6 (Kecamatan in Indonesia OSM) — plus 7 ONLY if area is between 4.5 and 50 km2!
  const query = `
[out:json][timeout:60];
(
  relation["boundary"="administrative"]["admin_level"="6"](-6.37,106.54,-6.08,106.78);
);
out geom;
`;
  const data = await queryOverpass(query, 'Kecamatan boundaries (admin_level=6)');
  const rawFeatures = [];
  for (const el of data.elements) {
    if (el.type !== 'relation') continue;
    const feat = relationToGeoJSONFeature(el);
    if (feat) {
      const areaKm2 = turf.area(feat) / 1e6;
      const [lon, lat] = turf.centroid(feat).geometry.coordinates;
      rawFeatures.push({ feat, areaKm2, lon, lat });
    }
  }
  console.log(`Parsed ${rawFeatures.length} admin_level=6 polygons from Overpass.`);

  const matched = [];
  const missing = [];

  for (const target of TARGET_KECAMATAN) {
    const candidates = rawFeatures.filter(({ feat, areaKm2, lon, lat }) => {
      const n = normalizeName(feat.properties.name || feat.properties['name:id']);
      if (!target.aliases.includes(n)) return false;
      // Strict area check: every kecamatan in Kota Tangerang & Tangsel is 5–45 km2!
      // Excludes kelurahan (<4.5 km2) and whole Kota (>60 km2)
      if (areaKm2 < 4.5 || areaKm2 > 50) return false;
      if (lon < 106.53 || lon > 106.79 || lat < -6.38 || lat > -6.08) return false;
      if (target.name === 'Setu' && lat > -6.28) return false;
      if (target.name === 'Tangerang' && (lon < 106.60 || lon > 106.67 || lat < -6.22 || lat > -6.14)) {
        return false;
      }
      return true;
    });

    if (candidates.length > 0) {
      const chosen = candidates[0];
      console.log(
        `  [OK] ${target.name.padEnd(15)} (${target.city.padEnd(17)}) | Area: ${chosen.areaKm2.toFixed(2)} km2 | OSM #${chosen.feat.properties.osm_id}`
      );
      matched.push({
        type: 'Feature',
        properties: {
          id: target.name.toLowerCase().replace(/\s+/g, '-'),
          name: target.name,
          city: target.city,
          source_id: chosen.feat.properties.osm_id || null,
          center_lon: Number(chosen.lon.toFixed(5)),
          center_lat: Number(chosen.lat.toFixed(5)),
        },
        geometry: chosen.feat.geometry,
      });
    } else {
      missing.push(target);
    }
  }

  console.log(`Overpass admin_level=6 matched ${matched.length}/20. Fetching ${missing.length} remaining via Nominatim...`);
  for (const target of missing) {
    const feat = await fetchSingleFromNominatim(target);
    if (feat) {
      matched.push(feat);
      console.log(`  [OK-Nom] ${target.name} (${target.city}) | Area: ${feat.properties.area_check_km2} km2`);
    } else {
      console.error(`  [ERR] Failed to fetch ${target.name} (${target.city})`);
    }
  }

  const fc = { type: 'FeatureCollection', features: matched };
  fs.writeFileSync(cachePath, JSON.stringify(fc));
  console.log(`Saved ${matched.length}/20 TRUE kecamatan boundaries.`);
  return fc;
}

async function fetchAirQualityData(kecamatanFC) {
  const lats = kecamatanFC.features.map((f) => f.properties.center_lat).join(',');
  const lons = kecamatanFC.features.map((f) => f.properties.center_lon).join(',');

  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,us_aqi,european_aqi&hourly=pm2_5,pm10,nitrogen_dioxide,us_aqi&past_days=30&forecast_days=1&timezone=Asia%2FJakarta`;

  console.log('[Open-Meteo] Fetching 30-day + current air quality for all 20 kecamatan...');
  const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const raw = await res.json();
  const list = Array.isArray(raw) ? raw : [raw];

  const avg = (arr) => {
    const valid = (arr || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (valid.length === 0) return null;
    return Number((valid.reduce((s, v) => s + v, 0) / valid.length).toFixed(2));
  };
  const maxVal = (arr) => {
    const valid = (arr || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (valid.length === 0) return null;
    return Number(Math.max(...valid).toFixed(2));
  };

  const records = kecamatanFC.features.map((f, idx) => {
    const item = list[idx] || {};
    const cur = item.current || {};
    const hourly = item.hourly || {};

    const times = hourly.time || [];
    const pm25Series = hourly.pm2_5 || [];
    const no2Series = hourly.nitrogen_dioxide || [];

    const dailyMap = new Map();
    for (let i = 0; i < times.length; i++) {
      const day = times[i].slice(0, 10);
      if (!dailyMap.has(day)) dailyMap.set(day, { pm25: [], no2: [] });
      if (typeof pm25Series[i] === 'number') dailyMap.get(day).pm25.push(pm25Series[i]);
      if (typeof no2Series[i] === 'number') dailyMap.get(day).no2.push(no2Series[i]);
    }
    const dailyTrend = Array.from(dailyMap.entries())
      .slice(-14)
      .map(([date, vals]) => ({
        date,
        pm25: avg(vals.pm25),
        no2: avg(vals.no2),
      }));

    return {
      id: f.properties.id,
      name: f.properties.name,
      city: f.properties.city,
      lat: f.properties.center_lat,
      lon: f.properties.center_lon,
      fetched_at: new Date().toISOString(),
      current: {
        time: cur.time,
        pm2_5: cur.pm2_5,
        pm10: cur.pm10,
        no2: cur.nitrogen_dioxide,
        o3: cur.ozone,
        so2: cur.sulphur_dioxide,
        co: cur.carbon_monoxide,
        us_aqi: cur.us_aqi,
        eu_aqi: cur.european_aqi,
      },
      mean_30d: {
        pm2_5: avg(pm25Series),
        pm10: avg(hourly.pm10),
        no2: avg(no2Series),
        us_aqi: avg(hourly.us_aqi),
        pm2_5_max: maxVal(pm25Series),
        no2_max: maxVal(no2Series),
      },
      daily_trend_14d: dailyTrend,
    };
  });

  fs.writeFileSync(path.join(RAW_DIR, 'air_quality_raw.json'), JSON.stringify(records, null, 2));
  console.log(`[Open-Meteo] Saved air quality records for ${records.length} kecamatan.`);
  return records;
}

async function main() {
  const kecFC = await fetchKecamatanBoundaries();
  // Keep cached rth_raw.geojson (3042 polygons already fetched!)
  if (!fs.existsSync(path.join(RAW_DIR, 'rth_raw.geojson'))) {
    throw new Error('rth_raw.geojson missing!');
  }
  await fetchAirQualityData(kecFC);
  console.log('Done refreshing true 20 kecamatan boundaries + air quality!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
