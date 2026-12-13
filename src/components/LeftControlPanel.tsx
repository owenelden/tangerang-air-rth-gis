import React, { useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, RotateCcw, X } from 'lucide-react';
import type { BasemapMode, McdaWeights, TemporalMode } from '../types/gis';

interface LeftControlPanelProps {
  temporalMode: TemporalMode;
  setTemporalMode: (m: TemporalMode) => void;
  basemap: BasemapMode;
  setBasemap: (b: BasemapMode) => void;
  showChoropleth: boolean;
  setShowChoropleth: (v: boolean) => void;
  showIdwRaster: boolean;
  setShowIdwRaster: (v: boolean) => void;
  idwOpacity: number;
  setIdwOpacity: (v: number) => void;
  showRthLayer: boolean;
  setShowRthLayer: (v: boolean) => void;
  showLabels: boolean;
  setShowLabels: (v: boolean) => void;
  weights: McdaWeights;
  setWeights: (w: McdaWeights) => void;
  onSyncLive: () => void;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  isMobile?: boolean;
  onClose?: () => void;
}

const DEFAULT_WEIGHTS: McdaWeights = { pm25: 40, no2: 25, rthDeficit: 35 };

export const LeftControlPanel: React.FC<LeftControlPanelProps> = ({
  temporalMode,
  setTemporalMode,
  basemap,
  setBasemap,
  showChoropleth,
  setShowChoropleth,
  showIdwRaster,
  setShowIdwRaster,
  idwOpacity,
  setIdwOpacity,
  showRthLayer,
  setShowRthLayer,
  showLabels,
  setShowLabels,
  weights,
  setWeights,
  onSyncLive,
  isSyncing,
  lastSyncedAt,
  isMobile = false,
  onClose,
}) => {
  const [mcdaOpen, setMcdaOpen] = useState(false);
  const weightSum = weights.pm25 + weights.no2 + weights.rthDeficit || 1;
  const pctPm = Math.round((weights.pm25 / weightSum) * 100);
  const pctNo2 = Math.round((weights.no2 / weightSum) * 100);
  const pctRth = Math.round((weights.rthDeficit / weightSum) * 100);

  return (
    <aside
      className={`${
        isMobile ? 'w-full max-h-[62vh]' : 'w-[252px] max-h-[calc(100vh-148px)]'
      } bg-white/96 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_4px_20px_rgba(0,0,0,0.1)] flex flex-col overflow-hidden select-none`}
    >
      <div className="px-3.5 py-2.5 border-b border-zinc-200 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Layer & Parameter
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-zinc-400">EPSG:4326</span>
          {isMobile && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel layer"
              className="p-1 -mr-1 rounded text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="overflow-y-auto divide-y divide-zinc-200/80">
        {/* Layers List */}
        <section className="p-3 space-y-2">
          <div className="text-[11px] font-medium text-zinc-500">Layer Peta</div>

          <label className="flex items-center justify-between py-1 cursor-pointer text-xs text-zinc-800 hover:text-zinc-950">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-[2px] border border-zinc-400 bg-zinc-200 shrink-0" />
              <span>Batas Kecamatan</span>
              <span className="text-[10px] text-zinc-400">Vektor</span>
            </span>
            <input
              type="checkbox"
              checked={showChoropleth}
              onChange={(e) => setShowChoropleth(e.target.checked)}
              className="accent-zinc-900 w-3.5 h-3.5"
            />
          </label>

          <div className="py-1 space-y-1.5">
            <label className="flex items-center justify-between cursor-pointer text-xs text-zinc-800 hover:text-zinc-950">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-amber-500/85 shrink-0" />
                <span>Interpolasi IDW</span>
                <span className="text-[10px] text-zinc-400">Raster</span>
              </span>
              <input
                type="checkbox"
                checked={showIdwRaster}
                onChange={(e) => setShowIdwRaster(e.target.checked)}
                className="accent-zinc-900 w-3.5 h-3.5"
              />
            </label>
            {showIdwRaster && (
              <div className="flex items-center gap-2 pl-4.5">
                <span className="text-[10px] text-zinc-400">Opasitas</span>
                <input
                  type="range"
                  min={0.15}
                  max={0.95}
                  step={0.05}
                  value={idwOpacity}
                  onChange={(e) => setIdwOpacity(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="text-[10px] font-mono text-zinc-600 w-7 text-right">
                  {Math.round(idwOpacity * 100)}%
                </span>
              </div>
            )}
          </div>

          <label className="flex items-center justify-between py-1 cursor-pointer text-xs text-zinc-800 hover:text-zinc-950">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-600 shrink-0" />
              <span>Poligon RTH (OSM)</span>
              <span className="text-[10px] text-zinc-400">Vektor</span>
            </span>
            <input
              type="checkbox"
              checked={showRthLayer}
              onChange={(e) => setShowRthLayer(e.target.checked)}
              className="accent-zinc-900 w-3.5 h-3.5"
            />
          </label>

          <label className="flex items-center justify-between py-1 cursor-pointer text-xs text-zinc-800 hover:text-zinc-950">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 flex items-center justify-center text-[9px] font-mono text-zinc-500">
                Aa
              </span>
              <span>Label Kecamatan</span>
            </span>
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(e) => setShowLabels(e.target.checked)}
              className="accent-zinc-900 w-3.5 h-3.5"
            />
          </label>
        </section>

        {/* Data Source & Sync */}
        <section className="p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-500">Data Kualitas Udara</span>
            <span className="text-[10px] font-mono text-zinc-400">Open-Meteo</span>
          </div>
          <div className="grid grid-cols-3 bg-zinc-100 p-0.5 rounded-md border border-zinc-200/80">
            <button
              onClick={() => setTemporalMode('30d')}
              className={`py-1 rounded-[5px] text-[10.5px] font-medium transition-colors ${
                temporalMode === '30d'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              30 Hari
            </button>
            <button
              onClick={() => setTemporalMode('timelapse')}
              className={`py-1 rounded-[5px] text-[10.5px] font-medium transition-colors ${
                temporalMode === 'timelapse'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              14h Anim
            </button>
            <button
              onClick={() => setTemporalMode('live')}
              className={`py-1 rounded-[5px] text-[10.5px] font-medium transition-colors ${
                temporalMode === 'live'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Live API
            </button>
          </div>
          <button
            onClick={onSyncLive}
            disabled={isSyncing}
            className="w-full py-1.5 px-2.5 rounded-md bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-800 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Data Live'}
          </button>
          {lastSyncedAt && (
            <div className="text-[10px] font-mono text-zinc-500 text-center">
              Terakhir diperbarui {lastSyncedAt} WIB
            </div>
          )}
        </section>

        {/* Collapsible MCDA Weights */}
        <section className="p-3">
          <button
            type="button"
            onClick={() => setMcdaOpen((v) => !v)}
            className="w-full flex items-center justify-between text-left"
          >
            <span className="text-[11px] font-medium text-zinc-700 flex items-center gap-1">
              {mcdaOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
              )}
              Bobot MCDA
            </span>
            <span className="text-[10px] font-mono text-zinc-500">
              {pctPm}/{pctNo2}/{pctRth}
            </span>
          </button>

          {mcdaOpen && (
            <div className="mt-2.5 space-y-2.5 pt-2 border-t border-zinc-100">
              {[
                { key: 'pm25' as const, label: 'PM2.5', val: weights.pm25, pct: pctPm },
                { key: 'no2' as const, label: 'NO₂', val: weights.no2, pct: pctNo2 },
                {
                  key: 'rthDeficit' as const,
                  label: 'Defisit RTH',
                  val: weights.rthDeficit,
                  pct: pctRth,
                },
              ].map((s) => (
                <div key={s.key} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-600">{s.label}</span>
                    <span className="font-mono text-zinc-900">{s.pct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={s.val}
                    onChange={(e) => setWeights({ ...weights, [s.key]: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              ))}
              <button
                onClick={() => setWeights(DEFAULT_WEIGHTS)}
                className="text-[11px] text-zinc-500 hover:text-zinc-900 flex items-center gap-1 pt-0.5"
              >
                <RotateCcw className="w-3 h-3" /> Kembalikan default (40/25/35)
              </button>
            </div>
          )}
        </section>

        {/* Basemap */}
        <section className="p-3 space-y-2">
          <div className="text-[11px] font-medium text-zinc-500">Peta Dasar</div>
          <div className="grid grid-cols-3 bg-zinc-100 p-0.5 rounded-md border border-zinc-200/80">
            {(
              [
                { id: 'light', label: 'Terang' },
                { id: 'satellite', label: 'Satelit' },
                { id: 'dark', label: 'Gelap' },
              ] as Array<{ id: BasemapMode; label: string }>
            ).map((bm) => (
              <button
                key={bm.id}
                onClick={() => setBasemap(bm.id)}
                className={`py-1 rounded-[5px] text-[11px] font-medium transition-colors ${
                  basemap === bm.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                {bm.label}
              </button>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
};
