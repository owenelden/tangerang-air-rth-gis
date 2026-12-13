import * as turf from '@turf/turf';
import type {
  KecamatanCollection,
  KecamatanFeature,
  McdaWeights,
  MetricKey,
  ProximityInspection,
  RthPointCollection,
  TemporalMode,
} from '../types/gis';

export function getPm25(p: KecamatanFeature['properties'], mode: TemporalMode): number {
  if (typeof p.pm25_active === 'number') return p.pm25_active;
  return mode === 'live' ? p.pm25_live : p.pm25_30d;
}

export function getNo2(p: KecamatanFeature['properties'], mode: TemporalMode): number {
  if (typeof p.no2_active === 'number') return p.no2_active;
  return mode === 'live' ? p.no2_live : p.no2_30d;
}

export function getAqi(p: KecamatanFeature['properties'], mode: TemporalMode): number {
  if (mode === 'live') return p.aqi_live;
  if (mode === 'timelapse' && typeof p.pm25_active === 'number') {
    // US EPA linear approximation for PM2.5 -> AQI for consistent daily display
    const c = p.pm25_active;
    if (c <= 12) return Math.round((50 / 12) * c);
    if (c <= 35.4) return Math.round(51 + ((c - 12.1) / 23.3) * 49);
    if (c <= 55.4) return Math.round(101 + ((c - 35.5) / 19.9) * 49);
    if (c <= 150.4) return Math.round(151 + ((c - 55.5) / 94.9) * 49);
    return 201;
  }
  return p.aqi_30d;
}

export function getPriorityTier(score: number): 'Sangat Tinggi' | 'Tinggi' | 'Sedang' | 'Rendah' {
  if (score >= 70) return 'Sangat Tinggi';
  if (score >= 50) return 'Tinggi';
  if (score >= 30) return 'Sedang';
  return 'Rendah';
}

export function getAqiMeta(aqi: number): { label: string; color: string; bg: string } {
  if (aqi <= 50) return { label: 'Baik', color: '#22c55e', bg: 'rgba(34,197,94,0.16)' };
  if (aqi <= 100) return { label: 'Sedang', color: '#eab308', bg: 'rgba(234,179,8,0.16)' };
  if (aqi <= 150) return { label: 'Sensitif', color: '#f97316', bg: 'rgba(249,115,22,0.18)' };
  if (aqi <= 200) return { label: 'Tidak Sehat', color: '#ef4444', bg: 'rgba(239,68,68,0.18)' };
  return { label: 'Sangat Tidak Sehat', color: '#a855f7', bg: 'rgba(168,85,247,0.2)' };
}

export function getTierColor(tier: string): string {
  switch (tier) {
    case 'Sangat Tinggi':
      return '#dc2626';
    case 'Tinggi':
      return '#ea580c';
    case 'Sedang':
      return '#ca8a04';
    default:
      return '#16a34a';
  }
}

export interface GlobalTrendBounds {
  pm25Min: number;
  pm25Max: number;
  no2Min: number;
  no2Max: number;
  dates: string[];
  dailyAvgPm25: number[];
  dailyAvgNo2: number[];
}

export function computeGlobalTrendBounds(fc: KecamatanCollection): GlobalTrendBounds {
  const firstTrend = fc.features[0]?.properties.daily_trend_14d ?? [];
  const dates = firstTrend.map((d) => d.date);
  let pm25Min = Infinity;
  let pm25Max = -Infinity;
  let no2Min = Infinity;
  let no2Max = -Infinity;

  const dailyAvgPm25: number[] = [];
  const dailyAvgNo2: number[] = [];

  for (let i = 0; i < dates.length; i++) {
    let sumP = 0;
    let sumN = 0;
    let cnt = 0;
    for (const f of fc.features) {
      const pt = f.properties.daily_trend_14d?.[i];
      if (!pt) continue;
      const p = pt.pm25 ?? f.properties.pm25_30d;
      const n = pt.no2 ?? f.properties.no2_30d;
      pm25Min = Math.min(pm25Min, p);
      pm25Max = Math.max(pm25Max, p);
      no2Min = Math.min(no2Min, n);
      no2Max = Math.max(no2Max, n);
      sumP += p;
      sumN += n;
      cnt++;
    }
    dailyAvgPm25.push(cnt ? Number((sumP / cnt).toFixed(1)) : 0);
    dailyAvgNo2.push(cnt ? Number((sumN / cnt).toFixed(1)) : 0);
  }

  return {
    pm25Min: Number.isFinite(pm25Min) ? pm25Min : 35,
    pm25Max: Number.isFinite(pm25Max) ? pm25Max : 110,
    no2Min: Number.isFinite(no2Min) ? no2Min : 25,
    no2Max: Number.isFinite(no2Max) ? no2Max : 85,
    dates,
    dailyAvgPm25,
    dailyAvgNo2,
  };
}

/**
 * Recompute active pollutants, MCDA Weighted Overlay scores, and rankings for 30d, Live, or Time-Lapse day.
 */
export function recomputeMcda(
  fc: KecamatanCollection,
  weights: McdaWeights,
  mode: TemporalMode,
  timelapseDayIndex = 0,
  globalBounds?: GlobalTrendBounds
): KecamatanCollection {
  const totalW = weights.pm25 + weights.no2 + weights.rthDeficit || 1;
  const wPm25 = weights.pm25 / totalW;
  const wNo2 = weights.no2 / totalW;
  const wDef = weights.rthDeficit / totalW;

  const activePairs = fc.features.map((f) => {
    const p = f.properties;
    if (mode === 'timelapse') {
      const dayPt = p.daily_trend_14d?.[timelapseDayIndex];
      return {
        pm25: typeof dayPt?.pm25 === 'number' ? dayPt.pm25 : p.pm25_30d,
        no2: typeof dayPt?.no2 === 'number' ? dayPt.no2 : p.no2_30d,
      };
    }
    if (mode === 'live') {
      return { pm25: p.pm25_live, no2: p.no2_live };
    }
    return { pm25: p.pm25_30d, no2: p.no2_30d };
  });

  const pm25s = activePairs.map((x) => x.pm25);
  const no2s = activePairs.map((x) => x.no2);
  const defs = fc.features.map((f) => f.properties.rth_deficit_pct);

  // In Time-Lapse mode, normalize against the fixed 14-day global min/max so height & color truly breathe day-to-day!
  const minP = mode === 'timelapse' && globalBounds ? globalBounds.pm25Min : Math.min(...pm25s);
  const maxP = mode === 'timelapse' && globalBounds ? globalBounds.pm25Max : Math.max(...pm25s);
  const minN = mode === 'timelapse' && globalBounds ? globalBounds.no2Min : Math.min(...no2s);
  const maxN = mode === 'timelapse' && globalBounds ? globalBounds.no2Max : Math.max(...no2s);
  const minD = Math.min(...defs);
  const maxD = Math.max(...defs);

  const norm = (v: number, mn: number, mx: number) =>
    mx === mn ? 0.5 : Math.max(0, Math.min(1, (v - mn) / (mx - mn)));

  const updatedFeatures: KecamatanFeature[] = fc.features.map((f, idx) => {
    const p = f.properties;
    const { pm25, no2 } = activePairs[idx];
    const nP = norm(pm25, minP, maxP);
    const nN = norm(no2, minN, maxN);
    const nD = norm(p.rth_deficit_pct, minD, maxD);
    const score = Number(((wPm25 * nP + wNo2 * nN + wDef * nD) * 100).toFixed(1));

    return {
      ...f,
      properties: {
        ...p,
        pm25_active: Number(pm25.toFixed(2)),
        no2_active: Number(no2.toFixed(2)),
        norm_pm25: Number(nP.toFixed(3)),
        norm_no2: Number(nN.toFixed(3)),
        norm_rth_deficit: Number(nD.toFixed(3)),
        priority_score: score,
        priority_tier: getPriorityTier(score),
      },
    };
  });

  const sorted = [...updatedFeatures].sort(
    (a, b) => b.properties.priority_score - a.properties.priority_score
  );
  const rankMap = new Map(sorted.map((f, idx) => [f.properties.id, idx + 1]));

  return {
    type: 'FeatureCollection',
    features: updatedFeatures.map((f) => ({
      ...f,
      properties: {
        ...f.properties,
        priority_rank: rankMap.get(f.properties.id) ?? 1,
      },
    })),
  };
}

export function computeIdwAtPoint(
  lon: number,
  lat: number,
  samples: Array<{ lon: number; lat: number; value: number }>,
  power = 2
): number {
  let num = 0;
  let den = 0;
  for (const s of samples) {
    const dx = lon - s.lon;
    const dy = lat - s.lat;
    const distSq = dx * dx + dy * dy;
    if (distSq < 1e-10) return s.value;
    const w = 1 / Math.pow(Math.sqrt(distSq), power);
    num += w * s.value;
    den += w;
  }
  return den === 0 ? 0 : num / den;
}

function sampleColorRamp(
  t: number,
  metric: 'pm25' | 'no2' | 'priority'
): [number, number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const stops: Array<[number, number, number, number]> =
    metric === 'no2'
      ? [
          [0.0, 29, 78, 216],
          [0.25, 6, 182, 212],
          [0.5, 250, 204, 21],
          [0.75, 249, 115, 22],
          [1.0, 220, 38, 38],
        ]
      : metric === 'pm25'
      ? [
          [0.0, 16, 185, 129],
          [0.28, 234, 179, 8],
          [0.55, 249, 115, 22],
          [0.8, 239, 68, 68],
          [1.0, 153, 27, 27],
        ]
      : [
          [0.0, 22, 163, 74],
          [0.35, 234, 179, 8],
          [0.68, 249, 115, 22],
          [1.0, 220, 38, 38],
        ];

  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, r0, g0, b0] = stops[i];
    const [t1, r1, g1, b1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const f = (clamped - t0) / (t1 - t0 || 1);
      return [
        Math.round(r0 + (r1 - r0) * f),
        Math.round(g0 + (g1 - g0) * f),
        Math.round(b0 + (b1 - b0) * f),
        215,
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3], 215];
}

export function generateIdwRasterDataUrl(
  fc: KecamatanCollection,
  bbox: [number, number, number, number],
  metric: 'pm25' | 'no2' | 'priority',
  mode: TemporalMode,
  power = 2.2,
  width = 220,
  height = 220,
  globalBounds?: GlobalTrendBounds
): string {
  const [minLon, minLat, maxLon, maxLat] = bbox;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const mctx = maskCanvas.getContext('2d');
  if (!mctx) return '';

  const lonToX = (lon: number) => ((lon - minLon) / (maxLon - minLon)) * width;
  const latToY = (lat: number) => ((maxLat - lat) / (maxLat - minLat)) * height;

  mctx.fillStyle = '#ffffff';
  const drawRings = (rings: number[][][]) => {
    mctx.beginPath();
    for (const ring of rings) {
      ring.forEach(([lon, lat], idx) => {
        const x = lonToX(lon);
        const y = latToY(lat);
        if (idx === 0) mctx.moveTo(x, y);
        else mctx.lineTo(x, y);
      });
      mctx.closePath();
    }
    mctx.fill('evenodd');
  };

  for (const feat of fc.features) {
    if (feat.geometry.type === 'Polygon') {
      drawRings(feat.geometry.coordinates);
    } else if (feat.geometry.type === 'MultiPolygon') {
      for (const poly of feat.geometry.coordinates) {
        drawRings(poly);
      }
    }
  }
  const maskData = mctx.getImageData(0, 0, width, height).data;

  const samples = fc.features.map((f) => ({
    lon: f.properties.center_lon,
    lat: f.properties.center_lat,
    value:
      metric === 'pm25'
        ? getPm25(f.properties, mode)
        : metric === 'no2'
        ? getNo2(f.properties, mode)
        : f.properties.priority_score,
  }));

  const vals = samples.map((s) => s.value);
  let minVal = Math.min(...vals);
  let maxVal = Math.max(...vals);

  if (mode === 'timelapse' && globalBounds) {
    if (metric === 'pm25') {
      minVal = globalBounds.pm25Min;
      maxVal = globalBounds.pm25Max;
    } else if (metric === 'no2') {
      minVal = globalBounds.no2Min;
      maxVal = globalBounds.no2Max;
    } else {
      minVal = 0;
      maxVal = 100;
    }
  }
  const span = maxVal - minVal || 1;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const octx = outCanvas.getContext('2d');
  if (!octx) return '';

  const imgData = octx.createImageData(width, height);
  const data = imgData.data;

  for (let y = 0; y < height; y++) {
    const lat = maxLat - ((y + 0.5) / height) * (maxLat - minLat);
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const alphaMask = maskData[idx + 3];
      if (alphaMask < 20) continue;

      const lon = minLon + ((x + 0.5) / width) * (maxLon - minLon);
      const idwVal = computeIdwAtPoint(lon, lat, samples, power);
      const t = (idwVal - minVal) / span;
      const [r, g, b, a] = sampleColorRamp(t, metric);

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round((a * alphaMask) / 255);
    }
  }

  octx.putImageData(imgData, 0, 0);
  return outCanvas.toDataURL('image/png');
}

export function inspectCoordinate(
  coord: [number, number],
  kecFc: KecamatanCollection,
  rthPoints: RthPointCollection,
  mode: TemporalMode
): ProximityInspection | null {
  const pt = turf.point(coord);

  let foundKec: KecamatanFeature | null = null;
  for (const f of kecFc.features) {
    try {
      if (turf.booleanPointInPolygon(pt, f)) {
        foundKec = f;
        break;
      }
    } catch {
      // ignore
    }
  }

  const pm25Samples = kecFc.features.map((f) => ({
    lon: f.properties.center_lon,
    lat: f.properties.center_lat,
    value: getPm25(f.properties, mode),
  }));
  const no2Samples = kecFc.features.map((f) => ({
    lon: f.properties.center_lon,
    lat: f.properties.center_lat,
    value: getNo2(f.properties, mode),
  }));

  const interpolatedPm25 = Number(computeIdwAtPoint(coord[0], coord[1], pm25Samples, 2).toFixed(2));
  const interpolatedNo2 = Number(computeIdwAtPoint(coord[0], coord[1], no2Samples, 2).toFixed(2));

  let nearestFeature = rthPoints.features[0];
  let minDistKm = Infinity;
  for (const rp of rthPoints.features) {
    const d = turf.distance(pt, rp, { units: 'kilometers' });
    if (d < minDistKm) {
      minDistKm = d;
      nearestFeature = rp;
    }
  }

  if (!nearestFeature) return null;

  return {
    clickedCoord: coord,
    kecamatanName: foundKec?.properties.name ?? null,
    city: foundKec?.properties.city ?? null,
    interpolatedPm25,
    interpolatedNo2,
    nearestRthName: nearestFeature.properties.name,
    nearestRthCategory: nearestFeature.properties.category,
    nearestRthAreaHa: nearestFeature.properties.area_ha,
    nearestRthCoord: nearestFeature.geometry.coordinates as [number, number],
    distanceKm: Number(minDistKm.toFixed(2)),
    walkingMinutes: Math.max(1, Math.round((minDistKm / 4.8) * 60)),
  };
}

export async function fetchLiveAirQuality(
  fc: KecamatanCollection
): Promise<{ updated: KecamatanCollection; syncedAt: string; latestDate: string | null }> {
  const lats = fc.features.map((f) => f.properties.center_lat).join(',');
  const lons = fc.features.map((f) => f.properties.center_lon).join(',');

  // Fetch BOTH real-time current readings AND rolling past 14 days hourly series in 1 batch request
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,us_aqi&hourly=pm2_5,nitrogen_dioxide&past_days=14&forecast_days=1&timezone=Asia%2FJakarta`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo API HTTP ${res.status}`);
  const raw = await res.json();
  const list = Array.isArray(raw) ? raw : [raw];

  const syncedAt = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const avg = (arr: number[]) => {
    if (arr.length === 0) return null;
    return Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2));
  };

  let latestDate: string | null = null;

  const updatedFeatures: KecamatanFeature[] = fc.features.map((f, idx) => {
    const item = list[idx];
    if (!item) return f;
    const cur = item.current || {};
    const hourly = item.hourly || {};

    // Aggregate hourly series into rolling 14-day daily means up to TODAY
    const times: string[] = hourly.time || [];
    const pm25Series: Array<number | null> = hourly.pm2_5 || [];
    const no2Series: Array<number | null> = hourly.nitrogen_dioxide || [];

    const dailyMap = new Map<string, { pm25: number[]; no2: number[] }>();
    for (let i = 0; i < times.length; i++) {
      const day = times[i].slice(0, 10);
      if (!dailyMap.has(day)) dailyMap.set(day, { pm25: [], no2: [] });
      const pVal = pm25Series[i];
      const nVal = no2Series[i];
      if (typeof pVal === 'number' && Number.isFinite(pVal)) dailyMap.get(day)!.pm25.push(pVal);
      if (typeof nVal === 'number' && Number.isFinite(nVal)) dailyMap.get(day)!.no2.push(nVal);
    }

    const freshTrend = Array.from(dailyMap.entries())
      .filter(([, vals]) => vals.pm25.length > 0)
      .slice(-14)
      .map(([date, vals]) => ({
        date,
        pm25: avg(vals.pm25),
        no2: avg(vals.no2),
      }));

    if (freshTrend.length > 0) {
      latestDate = freshTrend[freshTrend.length - 1].date;
    }

    return {
      ...f,
      properties: {
        ...f.properties,
        pm25_live:
          typeof cur.pm2_5 === 'number' ? Number(cur.pm2_5.toFixed(2)) : f.properties.pm25_live,
        pm10_live:
          typeof cur.pm10 === 'number' ? Number(cur.pm10.toFixed(2)) : f.properties.pm10_live,
        no2_live:
          typeof cur.nitrogen_dioxide === 'number'
            ? Number(cur.nitrogen_dioxide.toFixed(2))
            : f.properties.no2_live,
        o3_live: typeof cur.ozone === 'number' ? Number(cur.ozone.toFixed(1)) : f.properties.o3_live,
        so2_live:
          typeof cur.sulphur_dioxide === 'number'
            ? Number(cur.sulphur_dioxide.toFixed(2))
            : f.properties.so2_live,
        co_live:
          typeof cur.carbon_monoxide === 'number'
            ? Number(cur.carbon_monoxide.toFixed(0))
            : f.properties.co_live,
        aqi_live: typeof cur.us_aqi === 'number' ? Math.round(cur.us_aqi) : f.properties.aqi_live,
        live_time: cur.time ?? f.properties.live_time,
        daily_trend_14d: freshTrend.length >= 7 ? freshTrend : f.properties.daily_trend_14d,
      },
    };
  });

  return {
    updated: { type: 'FeatureCollection', features: updatedFeatures },
    syncedAt,
    latestDate,
  };
}

export function getMetricLabel(metric: MetricKey): { title: string; unit: string; short: string } {
  switch (metric) {
    case 'priority':
      return { title: 'Indeks Prioritas RTH (MCDA)', unit: '/100', short: 'Prioritas' };
    case 'pm25':
      return { title: 'Konsentrasi PM2.5', unit: 'µg/m³', short: 'PM2.5' };
    case 'no2':
      return { title: 'Konsentrasi NO₂', unit: 'µg/m³', short: 'NO₂' };
    case 'rth_ratio':
      return { title: 'Rasio Ruang Terbuka Hijau', unit: '%', short: 'Rasio RTH' };
  }
}

export function getChoroplethExpression(
  metric: MetricKey,
  mode: TemporalMode,
  fc?: KecamatanCollection,
  globalBounds?: GlobalTrendBounds
): maplibregl.ExpressionSpecification {
  if (metric === 'rth_ratio') {
    return [
      'interpolate',
      ['linear'],
      ['get', 'rth_ratio_pct'],
      0, '#7f1d1d',
      2, '#dc2626',
      5, '#f59e0b',
      9, '#84cc16',
      15, '#22c55e',
      25, '#059669',
    ];
  }
  if (metric === 'pm25') {
    const vals = fc ? fc.features.map((f) => getPm25(f.properties, mode)) : [35, 105];
    const mn = mode === 'timelapse' && globalBounds ? globalBounds.pm25Min : Math.min(...vals);
    const mx = mode === 'timelapse' && globalBounds ? globalBounds.pm25Max : Math.max(...vals);
    const span = Math.max(mx - mn, 1);
    return [
      'interpolate',
      ['linear'],
      ['get', 'pm25_active'],
      mn, '#10b981',
      mn + span * 0.25, '#84cc16',
      mn + span * 0.5, '#eab308',
      mn + span * 0.75, '#f97316',
      mx, '#b91c1c',
    ];
  }
  if (metric === 'no2') {
    const vals = fc ? fc.features.map((f) => getNo2(f.properties, mode)) : [25, 85];
    const mn = mode === 'timelapse' && globalBounds ? globalBounds.no2Min : Math.min(...vals);
    const mx = mode === 'timelapse' && globalBounds ? globalBounds.no2Max : Math.max(...vals);
    const span = Math.max(mx - mn, 1);
    return [
      'interpolate',
      ['linear'],
      ['get', 'no2_active'],
      mn, '#1d4ed8',
      mn + span * 0.25, '#06b6d4',
      mn + span * 0.5, '#eab308',
      mn + span * 0.75, '#f97316',
      mx, '#b91c1c',
    ];
  }
  return [
    'interpolate',
    ['linear'],
    ['get', 'priority_score'],
    0, '#16a34a',
    30, '#84cc16',
    50, '#eab308',
    70, '#f97316',
    85, '#dc2626',
    100, '#991b1b',
  ];
}
