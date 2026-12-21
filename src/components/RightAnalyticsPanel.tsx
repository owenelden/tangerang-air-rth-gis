import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type {
  AnalysisSummary,
  KecamatanCollection,
  KecamatanFeature,
  TemporalMode,
} from '../types/gis';
import { getAqi, getAqiMeta, getNo2, getPm25, getTierColor } from '../utils/spatial';

interface RightAnalyticsPanelProps {
  kecData: KecamatanCollection;
  summary: AnalysisSummary;
  selectedKec: KecamatanFeature | null;
  onSelectKec: (kec: KecamatanFeature | null) => void;
  temporalMode: TemporalMode;
  activeDateLabel?: string | null;
  isMobile?: boolean;
  onClose?: () => void;
}

type TabKey = 'overview' | 'detail' | 'charts';

export const RightAnalyticsPanel: React.FC<RightAnalyticsPanelProps> = ({
  kecData,
  summary,
  selectedKec,
  onSelectKec,
  temporalMode,
  activeDateLabel,
  isMobile = false,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [cityFilter, setCityFilter] = useState<'all' | 'Kota Tangerang' | 'Tangerang Selatan'>(
    'all'
  );

  React.useEffect(() => {
    if (selectedKec) {
      setActiveTab('detail');
    } else if (activeTab === 'detail') {
      setActiveTab('overview');
    }
  }, [selectedKec?.properties.id]);

  const rankedList = useMemo(
    () =>
      [...kecData.features]
        .filter((f) => cityFilter === 'all' || f.properties.city === cityFilter)
        .sort((a, b) => b.properties.priority_score - a.properties.priority_score),
    [kecData, cityFilter]
  );

  const cityStats = useMemo(() => {
    const calc = (cityName: string) => {
      const sub = kecData.features.filter((f) => f.properties.city === cityName);
      if (sub.length === 0) return null;
      const area = sub.reduce((s, f) => s + f.properties.total_area_km2, 0);
      const rth = sub.reduce((s, f) => s + f.properties.rth_area_km2, 0);
      const pm25 = sub.reduce((s, f) => s + getPm25(f.properties, temporalMode), 0) / sub.length;
      const no2 = sub.reduce((s, f) => s + getNo2(f.properties, temporalMode), 0) / sub.length;
      return { count: sub.length, rthPct: (rth / area) * 100, pm25, no2 };
    };
    return {
      kotaTangerang: calc('Kota Tangerang'),
      tangsel: calc('Tangerang Selatan'),
    };
  }, [kecData, temporalMode]);

  const scatterKota = useMemo(
    () =>
      kecData.features
        .filter((f) => f.properties.city === 'Kota Tangerang')
        .map((f) => ({
          name: f.properties.name,
          rth: f.properties.rth_ratio_pct,
          pm25: getPm25(f.properties, temporalMode),
          priority: f.properties.priority_score,
        })),
    [kecData, temporalMode]
  );

  const scatterTangsel = useMemo(
    () =>
      kecData.features
        .filter((f) => f.properties.city === 'Tangerang Selatan')
        .map((f) => ({
          name: f.properties.name,
          rth: f.properties.rth_ratio_pct,
          pm25: getPm25(f.properties, temporalMode),
          priority: f.properties.priority_score,
        })),
    [kecData, temporalMode]
  );

  const barChartData = useMemo(
    () =>
      [...kecData.features]
        .sort((a, b) => b.properties.priority_score - a.properties.priority_score)
        .slice(0, 10)
        .map((f) => ({
          name:
            f.properties.name.length > 11
              ? f.properties.name.slice(0, 10) + '…'
              : f.properties.name,
          score: f.properties.priority_score,
          tier: f.properties.priority_tier,
        })),
    [kecData]
  );

  const avgPm25 = useMemo(
    () =>
      kecData.features.reduce((s, f) => s + getPm25(f.properties, temporalMode), 0) /
      (kecData.features.length || 1),
    [kecData, temporalMode]
  );

  const avgNo2 = useMemo(
    () =>
      kecData.features.reduce((s, f) => s + getNo2(f.properties, temporalMode), 0) /
      (kecData.features.length || 1),
    [kecData, temporalMode]
  );

  const criticalCount = useMemo(
    () => kecData.features.filter((f) => f.properties.priority_score >= 70).length,
    [kecData]
  );

  return (
    <aside
      className={`${
        isMobile ? 'w-full max-h-[64vh]' : 'w-[320px] xl:w-[344px] max-h-[calc(100vh-88px)]'
      } bg-white/96 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_4px_20px_rgba(0,0,0,0.1)] flex flex-col overflow-hidden`}
    >
      {/* Clean Underline Tabs */}
      <div className="flex items-center border-b border-zinc-200 px-2 pt-1 bg-zinc-50/70">
        {(
          [
            { key: 'overview', label: 'Ringkasan' },
            { key: 'detail', label: 'Kecamatan' },
            { key: 'charts', label: 'Korelasi' },
          ] as Array<{ key: TabKey; label: string }>
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex-1 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === t.key
                ? 'border-zinc-950 text-zinc-950'
                : 'border-transparent text-zinc-500 hover:text-zinc-800'
            }`}
          >
            {t.label}
          </button>
        ))}
        {isMobile && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel analisis"
            className="p-1.5 ml-1 mb-0.5 rounded text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200/60"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'overview' && (
          <div className="divide-y divide-zinc-200">
            {/* Editorial 2x2 Metric Grid */}
            <div className="grid grid-cols-2 divide-x divide-zinc-200">
              <div className="p-3.5">
                <div className="text-[11px] text-zinc-500">Rasio RTH Total</div>
                <div className="text-xl font-semibold font-mono text-zinc-950 mt-0.5">
                  {summary.totals.overall_rth_ratio_pct.toFixed(2)}%
                </div>
                <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                  {summary.totals.total_rth_km2.toFixed(1)} / {summary.totals.total_area_km2.toFixed(0)} km²
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[11px] text-zinc-500">
                  PM2.5 (
                  {temporalMode === 'live'
                    ? 'Live'
                    : temporalMode === 'timelapse' && activeDateLabel
                    ? activeDateLabel
                    : '30h'}
                  )
                </div>
                <div className="text-xl font-semibold font-mono text-zinc-950 mt-0.5">
                  {avgPm25.toFixed(1)}
                  <span className="text-[11px] font-normal text-zinc-400 ml-1">µg/m³</span>
                </div>
                <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                  NO₂ {avgNo2.toFixed(1)} µg/m³
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-zinc-200">
              <div className="p-3.5">
                <div className="text-[11px] text-zinc-500">Prioritas Kritis</div>
                <div className="text-lg font-semibold font-mono text-zinc-950 mt-0.5">
                  {criticalCount}
                  <span className="text-xs font-normal text-zinc-400">
                    {' '}
                    / {kecData.features.length} kec.
                  </span>
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5">Skor MCDA ≥ 70</div>
              </div>

              <div className="p-3.5">
                <div className="text-[11px] text-zinc-500">Target UU 26/2007</div>
                <div className="text-lg font-semibold font-mono text-zinc-950 mt-0.5">
                  {summary.totals.meeting_30pct_count}
                  <span className="text-xs font-normal text-zinc-400"> / 20 kec.</span>
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  {summary.rth_polygon_count.toLocaleString('id-ID')} poligon RTH
                </div>
              </div>
            </div>

            {/* Clean City Comparison Table */}
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-zinc-500 mb-2">
                Perbandingan Antar Wilayah
              </div>
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-400 text-left">
                    <th className="pb-1.5 font-medium">Wilayah</th>
                    <th className="pb-1.5 font-medium text-right">RTH</th>
                    <th className="pb-1.5 font-medium text-right">PM2.5</th>
                    <th className="pb-1.5 font-medium text-right">NO₂</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono">
                  {cityStats.kotaTangerang && (
                    <tr>
                      <td className="py-1.5 font-sans font-medium text-zinc-800">
                        Kota Tangerang{' '}
                        <span className="text-zinc-400 font-normal">
                          ({cityStats.kotaTangerang.count})
                        </span>
                      </td>
                      <td className="py-1.5 text-right text-emerald-700">
                        {cityStats.kotaTangerang.rthPct.toFixed(1)}%
                      </td>
                      <td className="py-1.5 text-right text-zinc-800">
                        {cityStats.kotaTangerang.pm25.toFixed(1)}
                      </td>
                      <td className="py-1.5 text-right text-zinc-600">
                        {cityStats.kotaTangerang.no2.toFixed(1)}
                      </td>
                    </tr>
                  )}
                  {cityStats.tangsel && (
                    <tr>
                      <td className="py-1.5 font-sans font-medium text-zinc-800">
                        Tangsel{' '}
                        <span className="text-zinc-400 font-normal">
                          ({cityStats.tangsel.count})
                        </span>
                      </td>
                      <td className="py-1.5 text-right text-emerald-700">
                        {cityStats.tangsel.rthPct.toFixed(1)}%
                      </td>
                      <td className="py-1.5 text-right text-zinc-800">
                        {cityStats.tangsel.pm25.toFixed(1)}
                      </td>
                      <td className="py-1.5 text-right text-zinc-600">
                        {cityStats.tangsel.no2.toFixed(1)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Priority Ranking List */}
            <div className="p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-medium text-zinc-500 whitespace-nowrap">
                  Prioritas RTH
                </span>
                <div className="flex items-center gap-1 text-[10px] shrink-0">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'Kota Tangerang', label: 'Kota Tng' },
                      { id: 'Tangerang Selatan', label: 'Tangsel' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setCityFilter(c.id)}
                      className={`px-1.5 py-0.5 rounded whitespace-nowrap transition-colors ${
                        cityFilter === c.id
                          ? 'bg-zinc-900 text-white font-medium'
                          : 'text-zinc-500 hover:bg-zinc-100'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-zinc-100 border-t border-zinc-200">
                {rankedList.map((feat) => {
                  const p = feat.properties;
                  const isSelected = selectedKec?.properties.id === p.id;
                  const pm = getPm25(p, temporalMode);
                  const tierColor = getTierColor(p.priority_tier);
                  return (
                    <button
                      key={p.id}
                      onClick={() => onSelectKec(feat)}
                      className={`w-full text-left py-2 px-1.5 transition-colors flex items-center gap-2.5 ${
                        isSelected ? 'bg-zinc-100' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <span className="w-5 text-[11px] font-mono text-zinc-400 text-right shrink-0">
                        {p.priority_rank}
                      </span>
                      <span
                        className="w-1.5 h-6 rounded-full shrink-0"
                        style={{ backgroundColor: tierColor }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-900 truncate">
                            {p.name}
                          </span>
                          <span className="text-xs font-mono font-semibold text-zinc-950">
                            {p.priority_score.toFixed(1)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-zinc-500 mt-0.5">
                          <span className="truncate">{p.city}</span>
                          <span className="font-mono">
                            PM2.5 {pm.toFixed(1)} · RTH {p.rth_ratio_pct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'detail' && (
          <div className="p-3.5">
            {!selectedKec ? (
              <div className="py-16 text-center px-4">
                <div className="text-xs font-medium text-zinc-700">Belum ada kecamatan dipilih</div>
                <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                  Klik poligon kecamatan pada peta atau pilih salah satu baris pada tab Ringkasan.
                </p>
              </div>
            ) : (
              (() => {
                const p = selectedKec.properties;
                const pm25 = getPm25(p, temporalMode);
                const no2 = getNo2(p, temporalMode);
                const aqi = getAqi(p, temporalMode);
                const aqiMeta = getAqiMeta(aqi);
                const rthBarPct = Math.min(100, (p.rth_ratio_pct / 30) * 100);
                const tierColor = getTierColor(p.priority_tier);

                return (
                  <div className="space-y-4">
                    {/* Header */}
                    <div className="pb-3 border-b border-zinc-200">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-zinc-500">{p.city}</div>
                          <h3 className="text-base font-semibold text-zinc-950 leading-tight mt-0.5">
                            Kecamatan {p.name}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="text-[10px] font-mono font-medium px-2 py-0.5 rounded border"
                            style={{
                              color: tierColor,
                              borderColor: `${tierColor}55`,
                              backgroundColor: `${tierColor}10`,
                            }}
                          >
                            #{p.priority_rank} · {p.priority_tier}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectKec(null);
                              setActiveTab('overview');
                            }}
                            title="Batal pilih kecamatan"
                            aria-label="Batal pilih kecamatan"
                            className="p-1 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-zinc-100">
                        <div>
                          <div className="text-[10px] text-zinc-400">Skor MCDA</div>
                          <div className="text-sm font-mono font-semibold text-zinc-950">
                            {p.priority_score.toFixed(1)}
                            <span className="text-[10px] text-zinc-400 font-normal">/100</span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-400">US AQI</div>
                          <div className="text-sm font-mono font-semibold text-zinc-950">
                            {aqi}{' '}
                            <span className="text-[10px] font-sans font-normal text-zinc-500">
                              ({aqiMeta.label})
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-400">Luas Wilayah</div>
                          <div className="text-sm font-mono font-semibold text-zinc-950">
                            {p.total_area_km2.toFixed(2)} km²
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* RTH Deficit Progress */}
                    <div className="space-y-2 pb-3 border-b border-zinc-200">
                      <div className="flex items-baseline justify-between">
                        <span className="text-[11px] font-medium text-zinc-600">
                          Ketersediaan RTH (Target 30%)
                        </span>
                        <span className="text-xs font-mono font-semibold text-emerald-700">
                          {p.rth_ratio_pct.toFixed(2)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-zinc-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                          style={{ width: `${rthBarPct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] font-mono text-zinc-500">
                        <span>
                          {p.rth_area_ha.toFixed(1)} Ha ({p.rth_count} poligon)
                        </span>
                        <span>UU 26/2007: 30%</span>
                      </div>
                      {p.rth_deficit_pct > 0 ? (
                        <p className="text-[11px] text-zinc-600 bg-zinc-50 border border-zinc-200 rounded px-2.5 py-1.5 leading-snug">
                          Defisit <strong className="font-mono text-zinc-900">{p.rth_deficit_pct.toFixed(1)}%</strong> — butuh
                          tambahan <strong className="font-mono text-zinc-900">{p.rth_needed_km2.toFixed(2)} km²</strong> RTH.
                        </p>
                      ) : (
                        <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 leading-snug">
                          Memenuhi target minimal 30% RTH (perlu diperhatikan proporsi RTH publik vs
                          non-publik).
                        </p>
                      )}
                    </div>

                    {/* Pollutant Table */}
                    <div className="pb-3 border-b border-zinc-200">
                      <div className="text-[11px] font-medium text-zinc-600 mb-1.5">
                        Konsentrasi Polutan (
                        {temporalMode === 'live'
                          ? 'Live'
                          : temporalMode === 'timelapse' && activeDateLabel
                          ? activeDateLabel
                          : 'Rata-rata 30 Hari'}
                        )
                      </div>
                      <table className="w-full text-[11px] border-collapse">
                        <tbody className="divide-y divide-zinc-100">
                          <tr>
                            <td className="py-1.5 text-zinc-600">PM2.5 (Batas WHO 24h: 15)</td>
                            <td className="py-1.5 text-right font-mono font-semibold text-zinc-950">
                              {pm25.toFixed(1)} µg/m³
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 text-zinc-600">NO₂ (Batas WHO 24h: 25)</td>
                            <td className="py-1.5 text-right font-mono font-semibold text-zinc-950">
                              {no2.toFixed(1)} µg/m³
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 text-zinc-600">PM10 (Rata-rata 30h)</td>
                            <td className="py-1.5 text-right font-mono text-zinc-700">
                              {p.pm10_30d.toFixed(1)} µg/m³
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* 14-day Trend */}
                    {p.daily_trend_14d && p.daily_trend_14d.length > 0 && (
                      <div className="pb-3 border-b border-zinc-200">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-medium text-zinc-600">
                            Tren Harian 14 Hari Terakhir
                          </span>
                          <div className="flex items-center gap-2.5 text-[10px] text-zinc-500">
                            <span className="flex items-center gap-1">
                              <span className="w-2 h-0.5 bg-amber-600 inline-block" /> PM2.5
                            </span>
                            <span className="flex items-center gap-1">
                              <span className="w-2 h-0.5 bg-zinc-700 inline-block" /> NO₂
                            </span>
                          </div>
                        </div>
                        <div className="h-32 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                              data={p.daily_trend_14d}
                              margin={{ top: 4, right: 4, left: -26, bottom: 0 }}
                            >
                              <CartesianGrid strokeDasharray="2 2" stroke="#e4e4e7" />
                              <XAxis
                                dataKey="date"
                                tick={{ fill: '#71717a', fontSize: 9 }}
                                tickFormatter={(d) => String(d).slice(5)}
                                axisLine={{ stroke: '#d4d4d8' }}
                                tickLine={false}
                              />
                              <YAxis
                                tick={{ fill: '#71717a', fontSize: 9 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#ffffff',
                                  border: '1px solid #e4e4e7',
                                  borderRadius: 6,
                                  fontSize: 11,
                                  color: '#09090b',
                                }}
                              />
                              <Area
                                type="monotone"
                                dataKey="pm25"
                                name="PM2.5 (µg/m³)"
                                stroke="#d97706"
                                fill="#f59e0b"
                                fillOpacity={0.12}
                                strokeWidth={1.75}
                              />
                              <Area
                                type="monotone"
                                dataKey="no2"
                                name="NO₂ (µg/m³)"
                                stroke="#3f3f46"
                                fill="#52525b"
                                fillOpacity={0.07}
                                strokeWidth={1.5}
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {/* Named RTH */}
                    <div>
                      <div className="text-[11px] font-medium text-zinc-600 mb-1.5">
                        RTH Utama Terdata (OSM)
                      </div>
                      {p.top_rth && p.top_rth.length > 0 ? (
                        <ul className="divide-y divide-zinc-100 border-t border-zinc-200">
                          {p.top_rth.map((r, i) => {
                            const cleanName =
                              r.name && r.name.replace(/['"`\s]/g, '').length >= 2
                                ? r.name
                                : 'Ruang Terbuka Hijau';
                            return (
                              <li
                                key={`${r.name}-${i}`}
                                className="flex items-baseline justify-between py-1.5 text-xs"
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="text-zinc-900 font-medium truncate">
                                    {cleanName}
                                  </div>
                                  <div className="text-[10px] text-zinc-400">{r.category}</div>
                                </div>
                                <span className="font-mono text-[11px] text-zinc-700 shrink-0">
                                  {r.area_ha < 0.1 ? '< 0.1 Ha' : `${r.area_ha.toFixed(1)} Ha`}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-zinc-500">
                          Terdapat {p.rth_count} poligon lahan hijau tanpa nama resmi di OSM.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {activeTab === 'charts' && (
          <div className="divide-y divide-zinc-200">
            {/* Pearson Summary */}
            <div className="p-3.5 space-y-2.5">
              <div className="text-[11px] font-medium text-zinc-600">
                Uji Korelasi Spasial (Pearson r)
              </div>
              <div className="grid grid-cols-2 border border-zinc-200 rounded-md divide-x divide-zinc-200 bg-zinc-50/70">
                <div className="p-2.5">
                  <div className="text-[10px] text-zinc-500">RTH (%) vs PM2.5</div>
                  <div className="text-base font-mono font-semibold text-zinc-950 mt-0.5">
                    r = {summary.correlations.rth_vs_pm25_pearson_r.toFixed(3)}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[10px] text-zinc-500">RTH (%) vs NO₂</div>
                  <div className="text-base font-mono font-semibold text-zinc-950 mt-0.5">
                    r = {summary.correlations.rth_vs_no2_pearson_r.toFixed(3)}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Korelasi negatif mengindikasikan kecamatan dengan rasio RTH lebih rendah cenderung
                mencatat konsentrasi PM2.5 lebih tinggi, di samping pengaruh emisi lintas batas.
              </p>
            </div>

            {/* Scatter Plot */}
            <div className="p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-zinc-700">
                  Sebaran RTH (%) vs PM2.5
                </span>
                <div className="flex items-center gap-2.5 text-[10px] text-zinc-500">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-zinc-900" /> Kota Tng
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-600" /> Tangsel
                  </span>
                </div>
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 10, left: -24, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="#e4e4e7" />
                    <XAxis
                      type="number"
                      dataKey="rth"
                      name="RTH"
                      unit="%"
                      tick={{ fill: '#71717a', fontSize: 10 }}
                      axisLine={{ stroke: '#d4d4d8' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="number"
                      dataKey="pm25"
                      name="PM2.5"
                      domain={['auto', 'auto']}
                      tick={{ fill: '#71717a', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ZAxis type="number" dataKey="priority" range={[40, 120]} />
                    <Tooltip
                      cursor={{ strokeDasharray: '2 2' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-white border border-zinc-200 rounded-md px-2.5 py-1.5 text-[11px] shadow-md">
                            <div className="font-semibold text-zinc-950">{d.name}</div>
                            <div className="font-mono text-zinc-600">RTH: {d.rth}%</div>
                            <div className="font-mono text-zinc-600">PM2.5: {d.pm25} µg/m³</div>
                            <div className="font-mono text-zinc-900">Skor: {d.priority}</div>
                          </div>
                        );
                      }}
                    />
                    <Scatter name="Kota Tangerang" data={scatterKota} fill="#18181b" />
                    <Scatter name="Tangerang Selatan" data={scatterTangsel} fill="#059669" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top 10 Bar Chart */}
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-zinc-700 mb-2">
                10 Kecamatan Prioritas Tertinggi (Skor MCDA)
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={barChartData}
                    layout="vertical"
                    margin={{ top: 2, right: 12, left: 4, bottom: 2 }}
                  >
                    <CartesianGrid strokeDasharray="2 2" stroke="#e4e4e7" horizontal={false} />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      tick={{ fill: '#71717a', fontSize: 10 }}
                      axisLine={{ stroke: '#d4d4d8' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={86}
                      interval={0}
                      tick={{ fill: '#3f3f46', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e4e4e7',
                        borderRadius: 6,
                        fontSize: 11,
                      }}
                      formatter={(val: number) => [`${val.toFixed(1)} / 100`, 'Skor MCDA']}
                    />
                    <Bar dataKey="score" radius={[0, 3, 3, 0]} barSize={12}>
                      {barChartData.map((entry, idx) => (
                        <Cell key={idx} fill={getTierColor(entry.tier)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
