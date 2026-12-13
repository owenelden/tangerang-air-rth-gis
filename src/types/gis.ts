export interface DailyTrendPoint {
  date: string;
  pm25: number | null;
  no2: number | null;
}

export interface NamedRthItem {
  name: string;
  area_ha: number;
  category: string;
}

export interface KecamatanProperties {
  id: string;
  name: string;
  city: 'Kota Tangerang' | 'Tangerang Selatan' | string;
  center_lon: number;
  center_lat: number;
  total_area_km2: number;
  rth_area_km2: number;
  rth_area_ha: number;
  rth_ratio_pct: number;
  rth_deficit_pct: number;
  rth_needed_km2: number;
  rth_count: number;
  top_rth: NamedRthItem[];
  pm25_30d: number;
  pm10_30d: number;
  no2_30d: number;
  aqi_30d: number;
  aqi_category_30d: string;
  pm25_max_30d: number;
  no2_max_30d: number;
  pm25_live: number;
  pm10_live: number;
  no2_live: number;
  o3_live: number;
  so2_live: number;
  co_live: number;
  aqi_live: number;
  live_time: string | null;
  daily_trend_14d: DailyTrendPoint[];
  norm_pm25: number;
  norm_no2: number;
  norm_rth_deficit: number;
  priority_score: number;
  priority_tier: 'Sangat Tinggi' | 'Tinggi' | 'Sedang' | 'Rendah';
  priority_rank: number;
  pm25_active?: number;
  no2_active?: number;
}

export type KecamatanFeature = GeoJSON.Feature<
  GeoJSON.Polygon | GeoJSON.MultiPolygon,
  KecamatanProperties
>;

export type KecamatanCollection = GeoJSON.FeatureCollection<
  GeoJSON.Polygon | GeoJSON.MultiPolygon,
  KecamatanProperties
>;

export interface RthProperties {
  osm_id: number;
  name: string;
  has_name: boolean;
  category: string;
  kecamatan_id: string;
  kecamatan: string;
  city: string;
  area_ha: number;
}

export type RthCollection = GeoJSON.FeatureCollection<
  GeoJSON.Polygon | GeoJSON.MultiPolygon,
  RthProperties
>;

export type RthPointCollection = GeoJSON.FeatureCollection<GeoJSON.Point, RthProperties>;

export interface CitySummary {
  kecamatan_count: number;
  total_area_km2: number;
  rth_area_km2: number;
  rth_ratio_pct: number;
  avg_pm25_30d: number;
  avg_no2_30d: number;
  avg_priority_score: number;
}

export interface AnalysisSummary {
  generated_at: string;
  study_area: string;
  kecamatan_count: number;
  rth_polygon_count: number;
  bbox: [number, number, number, number];
  totals: {
    total_area_km2: number;
    total_rth_km2: number;
    overall_rth_ratio_pct: number;
    uu26_target_pct: number;
    avg_pm25_30d: number;
    avg_no2_30d: number;
    avg_aqi_30d: number;
    meeting_30pct_count: number;
    critical_priority_count: number;
  };
  ranges: {
    pm25: [number, number];
    no2: [number, number];
    rth_ratio: [number, number];
  };
  correlations: {
    rth_vs_pm25_pearson_r: number;
    rth_vs_no2_pearson_r: number;
  };
  mcda_weights: {
    pm25: number;
    no2: number;
    rth_deficit: number;
  };
  cities: {
    kota_tangerang: CitySummary;
    tangerang_selatan: CitySummary;
  };
}

export type MetricKey = 'priority' | 'pm25' | 'no2' | 'rth_ratio';
export type TemporalMode = '30d' | 'live' | 'timelapse';
export type BasemapMode = 'dark' | 'satellite' | 'light';

export interface McdaWeights {
  pm25: number;
  no2: number;
  rthDeficit: number;
}

export interface ProximityInspection {
  clickedCoord: [number, number];
  kecamatanName: string | null;
  city: string | null;
  interpolatedPm25: number;
  interpolatedNo2: number;
  nearestRthName: string;
  nearestRthCategory: string;
  nearestRthAreaHa: number;
  nearestRthCoord: [number, number];
  distanceKm: number;
  walkingMinutes: number;
}
