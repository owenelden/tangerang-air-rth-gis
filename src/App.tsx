import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Crosshair,
  Layers,
  PanelRight,
  RotateCcw,
} from 'lucide-react';
import { LeftControlPanel } from './components/LeftControlPanel';
import { MapViewport } from './components/MapViewport';
import { MethodologyModal } from './components/MethodologyModal';
import { RightAnalyticsPanel } from './components/RightAnalyticsPanel';
import { TimeLapseBar } from './components/TimeLapseBar';
import type {
  AnalysisSummary,
  BasemapMode,
  KecamatanCollection,
  KecamatanFeature,
  McdaWeights,
  MetricKey,
  RthCollection,
  RthPointCollection,
  TemporalMode,
} from './types/gis';
import {
  computeGlobalTrendBounds,
  fetchLiveAirQuality,
  recomputeMcda,
} from './utils/spatial';

export function App() {
  const [rawKecData, setRawKecData] = useState<KecamatanCollection | null>(null);
  const [rthData, setRthData] = useState<RthCollection | null>(null);
  const [rthPoints, setRthPoints] = useState<RthPointCollection | null>(null);
  const [summary, setSummary] = useState<AnalysisSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // GIS Map & Analysis State
  const [metric, setMetric] = useState<MetricKey>('priority');
  const [is3D, setIs3D] = useState(false);
  const [splitMode, setSplitMode] = useState(false);
  const [temporalMode, setTemporalMode] = useState<TemporalMode>('30d');
  const [basemap, setBasemap] = useState<BasemapMode>('light');
  const [showChoropleth, setShowChoropleth] = useState(true);
  const [showIdwRaster, setShowIdwRaster] = useState(true);
  const [idwOpacity, setIdwOpacity] = useState(0.5);
  const [showRthLayer, setShowRthLayer] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [inspectToolActive, setInspectToolActive] = useState(false);
  const [weights, setWeights] = useState<McdaWeights>({ pm25: 40, no2: 25, rthDeficit: 35 });

  // Time-Lapse 14-Day Playback State
  const [timelapseIndex, setTimelapseIndex] = useState(0);
  const [isPlayingTimelapse, setIsPlayingTimelapse] = useState(false);
  const [timelapseSpeedMs, setTimelapseSpeedMs] = useState(850);

  // Floating Chrome State
  const [selectedKecId, setSelectedKecId] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    async function loadDatasets() {
      try {
        const base = import.meta.env.BASE_URL;
        const [kecRes, rthRes, ptRes, sumRes] = await Promise.all([
          fetch(`${base}data/kecamatan_analyzed.geojson`),
          fetch(`${base}data/rth_clipped.geojson`),
          fetch(`${base}data/rth_points.geojson`),
          fetch(`${base}data/analysis_summary.json`),
        ]);
        if (!kecRes.ok || !rthRes.ok || !ptRes.ok || !sumRes.ok) {
          throw new Error('Gagal memuat dataset GeoJSON analisis spasial.');
        }
        const [kecJson, rthJson, ptJson, sumJson] = await Promise.all([
          kecRes.json(),
          rthRes.json(),
          ptRes.json(),
          sumRes.json(),
        ]);
        setRawKecData(kecJson);
        setRthData(rthJson);
        setRthPoints(ptJson);
        setSummary(sumJson);

        // Silently refresh rolling 14-day & live air quality from Open-Meteo on startup
        // so presentations on any future date (e.g. 23 Des) always include that day's real data,
        // while keeping the bundled GeoJSON snapshot as an instant offline fallback.
        fetchLiveAirQuality(kecJson)
          .then(({ updated, syncedAt }) => {
            setRawKecData(updated);
            setLastSyncedAt(syncedAt);
          })
          .catch(() => {
            // Keep bundled snapshot quietly if offline
          });
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Error loading spatial datasets');
      }
    }
    loadDatasets();
  }, []);

  const globalBounds = useMemo(() => {
    if (!rawKecData) {
      return {
        pm25Min: 35,
        pm25Max: 110,
        no2Min: 25,
        no2Max: 85,
        dates: [],
        dailyAvgPm25: [],
        dailyAvgNo2: [],
      };
    }
    return computeGlobalTrendBounds(rawKecData);
  }, [rawKecData]);

  // Playback timer loop for Time-Lapse
  useEffect(() => {
    if (temporalMode !== 'timelapse' || !isPlayingTimelapse || globalBounds.dates.length === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setTimelapseIndex((prev) => (prev + 1) % globalBounds.dates.length);
    }, timelapseSpeedMs);
    return () => window.clearInterval(timer);
  }, [temporalMode, isPlayingTimelapse, timelapseSpeedMs, globalBounds.dates.length]);

  const handleToggleTimelapse = () => {
    if (temporalMode === 'timelapse') {
      setIsPlayingTimelapse(false);
      setTemporalMode('30d');
    } else {
      setTemporalMode('timelapse');
      if (metric === 'rth_ratio') setMetric('pm25');
      setTimelapseIndex(0);
      setIsPlayingTimelapse(true);
    }
  };

  const handleSetTemporalMode = (m: TemporalMode) => {
    setTemporalMode(m);
    if (m === 'timelapse') {
      if (metric === 'rth_ratio') setMetric('pm25');
      setIsPlayingTimelapse(true);
    } else {
      setIsPlayingTimelapse(false);
    }
  };

  const computedKecData = useMemo(() => {
    if (!rawKecData) return null;
    return recomputeMcda(rawKecData, weights, temporalMode, timelapseIndex, globalBounds);
  }, [rawKecData, weights, temporalMode, timelapseIndex, globalBounds]);

  const selectedKec: KecamatanFeature | null = useMemo(() => {
    if (!computedKecData || !selectedKecId) return null;
    return computedKecData.features.find((f) => f.properties.id === selectedKecId) ?? null;
  }, [computedKecData, selectedKecId]);

  const handleSyncLive = async () => {
    if (!rawKecData || isSyncing) return;
    setIsSyncing(true);
    try {
      const { updated, syncedAt } = await fetchLiveAirQuality(rawKecData);
      setRawKecData(updated);
      setLastSyncedAt(syncedAt);
      setIsPlayingTimelapse(false);
      setTemporalMode('live');
    } catch (err) {
      console.error('Live sync error:', err);
      alert('Gagal menyinkronkan Open-Meteo API. Periksa koneksi internet Anda.');
    } finally {
      setIsSyncing(false);
    }
  };

  const activeDateLabel =
    temporalMode === 'timelapse' && globalBounds.dates[timelapseIndex]
      ? globalBounds.dates[timelapseIndex].slice(5)
      : null;

  if (loadError) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-zinc-50 text-zinc-900 p-6">
        <div className="max-w-sm text-center space-y-1.5">
          <div className="text-sm font-semibold">Gagal Memuat Dataset GIS</div>
          <p className="text-xs text-zinc-500">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!computedKecData || !rthData || !rthPoints || !summary) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-zinc-50 text-zinc-700 gap-1">
        <div className="text-xs font-medium">Memuat data spasial Tangerang Raya...</div>
        <div className="text-[11px] font-mono text-zinc-400">
          20 Kecamatan · Poligon RTH OSM · Copernicus CAMS
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-200 text-zinc-900">
      {/* Full-Bleed Map Canvas */}
      <MapViewport
        kecData={computedKecData}
        rthData={rthData}
        rthPoints={rthPoints}
        bbox={summary.bbox}
        metric={metric}
        is3D={is3D}
        splitMode={splitMode}
        temporalMode={temporalMode}
        basemap={basemap}
        showChoropleth={showChoropleth}
        showIdwRaster={showIdwRaster}
        idwOpacity={idwOpacity}
        showRthLayer={showRthLayer}
        showLabels={showLabels}
        inspectToolActive={inspectToolActive}
        selectedKec={selectedKec}
        onSelectKec={(kec) => {
          setSelectedKecId(kec.properties.id);
          setRightOpen(true);
        }}
        resetSignal={resetSignal}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        globalBounds={globalBounds}
      />

      {/* Top-Left Floating Command Bar */}
      <header className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto h-9 bg-white/95 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_2px_10px_rgba(0,0,0,0.06)] px-3 flex items-center gap-2.5">
          <button
            onClick={() => setLeftOpen((v) => !v)}
            title={leftOpen ? 'Tutup panel layer' : 'Buka panel layer'}
            className={`p-1 -ml-1 rounded transition-colors ${
              leftOpen ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-baseline gap-1.5">
            <h1 className="text-xs font-semibold tracking-tight text-zinc-950">
              Tangerang EcoAir
            </h1>
            <span className="text-[10px] font-mono text-zinc-400">GIS</span>
          </div>
          <span className="h-3.5 w-px bg-zinc-200 hidden sm:inline-block" />
          <span className="text-[11px] text-zinc-500 hidden xl:inline">
            Kota Tangerang & Tangsel
          </span>
        </div>

        {/* View Mode Switcher: 2D / 3D / Split */}
        <div className="pointer-events-auto h-9 bg-white/95 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_2px_10px_rgba(0,0,0,0.06)] p-1 flex items-center gap-0.5">
          {(
            [
              {
                id: '2d',
                label: '2D',
                active: !splitMode && !is3D,
                onClick: () => {
                  setSplitMode(false);
                  setIs3D(false);
                },
              },
              {
                id: '3d',
                label: '3D',
                active: !splitMode && is3D,
                onClick: () => {
                  setSplitMode(false);
                  setIs3D(true);
                },
              },
              {
                id: 'split',
                label: 'Split',
                active: splitMode,
                onClick: () => setSplitMode((v) => !v),
              },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              onClick={mode.onClick}
              className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors ${
                mode.active
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Variable Switcher */}
        <div className="pointer-events-auto h-9 bg-white/95 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_2px_10px_rgba(0,0,0,0.06)] p-1 flex items-center gap-0.5">
          {(
            [
              { key: 'priority', label: 'Prioritas' },
              { key: 'pm25', label: 'PM2.5' },
              { key: 'no2', label: 'NO₂' },
              { key: 'rth_ratio', label: 'RTH' },
            ] as Array<{ key: MetricKey; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              onClick={() => setMetric(item.key)}
              className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors ${
                metric === item.key
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 1-Click 14-Day Time-Lapse Trigger */}
        <button
          onClick={handleToggleTimelapse}
          title="Putar animasi dinamika polusi 14 hari terakhir"
          className={`pointer-events-auto h-9 px-2.5 rounded-lg border text-xs font-medium shadow-[0_2px_10px_rgba(0,0,0,0.06)] flex items-center gap-1.5 transition-colors ${
            temporalMode === 'timelapse'
              ? 'bg-zinc-900 border-zinc-900 text-white'
              : 'bg-white/95 backdrop-blur-md border-zinc-200/90 text-zinc-700 hover:text-zinc-950'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Time-Lapse</span>
        </button>
      </header>

      {/* Top-Right Floating Tools */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        <button
          onClick={() => setInspectToolActive((v) => !v)}
          title="Klik titik di peta untuk menghitung IDW lokal dan jarak ke RTH terdekat"
          className={`h-9 px-2.5 rounded-lg border text-xs font-medium shadow-[0_2px_10px_rgba(0,0,0,0.06)] flex items-center gap-1.5 transition-colors ${
            inspectToolActive
              ? 'bg-zinc-900 border-zinc-900 text-white'
              : 'bg-white/95 backdrop-blur-md border-zinc-200/90 text-zinc-700 hover:text-zinc-950'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">
            {inspectToolActive ? 'Klik Peta' : 'Inspeksi Titik'}
          </span>
        </button>

        <button
          onClick={() => setResetSignal((n) => n + 1)}
          title="Reset tampilan kamera"
          className="h-9 w-9 rounded-lg bg-white/95 backdrop-blur-md border border-zinc-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.06)] flex items-center justify-center text-zinc-600 hover:text-zinc-950 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setMethodologyOpen(true)}
          className="h-9 px-3 rounded-lg bg-white/95 backdrop-blur-md border border-zinc-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.06)] text-xs font-medium text-zinc-700 hover:text-zinc-950 transition-colors"
        >
          Metodologi
        </button>

        <button
          onClick={() => setRightOpen((v) => !v)}
          title={rightOpen ? 'Sembunyikan panel analisis' : 'Tampilkan panel analisis'}
          className={`h-9 w-9 rounded-lg border shadow-[0_2px_10px_rgba(0,0,0,0.06)] flex items-center justify-center transition-colors ${
            rightOpen
              ? 'bg-zinc-900 border-zinc-900 text-white'
              : 'bg-white/95 backdrop-blur-md border-zinc-200/90 text-zinc-600 hover:text-zinc-950'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Left Floating Layer Sheet */}
      {leftOpen && (
        <div className="absolute top-15 left-3 z-20">
          <LeftControlPanel
            temporalMode={temporalMode}
            setTemporalMode={handleSetTemporalMode}
            basemap={basemap}
            setBasemap={setBasemap}
            showChoropleth={showChoropleth}
            setShowChoropleth={setShowChoropleth}
            showIdwRaster={showIdwRaster}
            setShowIdwRaster={setShowIdwRaster}
            idwOpacity={idwOpacity}
            setIdwOpacity={setIdwOpacity}
            showRthLayer={showRthLayer}
            setShowRthLayer={setShowRthLayer}
            showLabels={showLabels}
            setShowLabels={setShowLabels}
            weights={weights}
            setWeights={setWeights}
            onSyncLive={handleSyncLive}
            isSyncing={isSyncing}
            lastSyncedAt={lastSyncedAt}
          />
        </div>
      )}

      {/* Right Floating Inspector Sheet */}
      {rightOpen && (
        <div className="absolute top-15 right-3 z-20">
          <RightAnalyticsPanel
            kecData={computedKecData}
            summary={summary}
            selectedKec={selectedKec}
            onSelectKec={(kec) => setSelectedKecId(kec.properties.id)}
            temporalMode={temporalMode}
            activeDateLabel={activeDateLabel}
          />
        </div>
      )}

      {/* 14-Day Interactive Time-Lapse Playback Bar */}
      {temporalMode === 'timelapse' && (
        <TimeLapseBar
          dates={globalBounds.dates}
          dailyAvgPm25={globalBounds.dailyAvgPm25}
          dailyAvgNo2={globalBounds.dailyAvgNo2}
          activeIndex={timelapseIndex}
          setActiveIndex={setTimelapseIndex}
          isPlaying={isPlayingTimelapse}
          setIsPlaying={setIsPlayingTimelapse}
          speedMs={timelapseSpeedMs}
          setSpeedMs={setTimelapseSpeedMs}
          metric={metric}
          onClose={() => {
            setIsPlayingTimelapse(false);
            setTemporalMode('30d');
          }}
          elevatedAbove3DBar={is3D && !splitMode}
          leftOffsetPx={leftOpen ? 276 : 56}
        />
      )}

      <MethodologyModal open={methodologyOpen} onClose={() => setMethodologyOpen(false)} />
    </div>
  );
}

export default App;
