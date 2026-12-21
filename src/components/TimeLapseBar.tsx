import React from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import type { MetricKey } from '../types/gis';

interface TimeLapseBarProps {
  dates: string[];
  dailyAvgPm25: number[];
  dailyAvgNo2: number[];
  activeIndex: number;
  setActiveIndex: (idx: number) => void;
  isPlaying: boolean;
  setIsPlaying: (v: boolean) => void;
  speedMs: number;
  setSpeedMs: (ms: number) => void;
  metric: MetricKey;
  onClose: () => void;
  elevatedAbove3DBar: boolean;
  leftOffsetPx: number;
  isMobile?: boolean;
}

const MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatIndoDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${d} ${MONTHS_ID[mIdx]} ${y}`;
}

export const TimeLapseBar: React.FC<TimeLapseBarProps> = ({
  dates,
  dailyAvgPm25,
  dailyAvgNo2,
  activeIndex,
  setActiveIndex,
  isPlaying,
  setIsPlaying,
  speedMs,
  setSpeedMs,
  metric,
  onClose,
  elevatedAbove3DBar,
  leftOffsetPx,
  isMobile = false,
}) => {
  if (dates.length === 0) return null;

  const useNo2 = metric === 'no2';
  const series = useNo2 ? dailyAvgNo2 : dailyAvgPm25;
  const maxVal = Math.max(...series, 1);
  const minVal = Math.min(...series, 0);
  const span = Math.max(maxVal - minVal, 1);

  const curDate = dates[activeIndex] ?? dates[0];
  const curPm25 = dailyAvgPm25[activeIndex] ?? 0;
  const curNo2 = dailyAvgNo2[activeIndex] ?? 0;

  return (
    <div
      className={`absolute z-20 bg-white/96 backdrop-blur-md border border-zinc-200/90 rounded-lg shadow-[0_4px_20px_rgba(0,0,0,0.09)] px-3 py-2 select-none transition-all ${
        isMobile
          ? elevatedAbove3DBar
            ? 'left-2.5 right-2.5 bottom-20'
            : 'left-2.5 right-2.5 bottom-7'
          : elevatedAbove3DBar
          ? 'w-[396px] bottom-20'
          : 'w-[396px] bottom-7'
      }`}
      style={isMobile ? undefined : { left: leftOffsetPx }}
    >
      {/* Top Row: Play Controls + Active Date + Daily Avg */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setActiveIndex((activeIndex - 1 + dates.length) % dates.length);
            }}
            aria-label="Hari sebelumnya"
            className="h-7 w-7 rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            aria-label={isPlaying ? 'Jeda Time-Lapse' : 'Putar Time-Lapse'}
            className="h-7 px-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-medium flex items-center gap-1.5 transition-colors"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {isPlaying ? 'Jeda' : 'Putar'}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setActiveIndex((activeIndex + 1) % dates.length);
            }}
            aria-label="Hari berikutnya"
            className="h-7 w-7 rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSpeedMs(speedMs === 850 ? 450 : 850)}
            title="Ubah kecepatan animasi"
            className="h-7 px-1.5 rounded-md border border-zinc-200 text-[10px] font-mono text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 transition-colors"
          >
            {speedMs === 450 ? '2x' : '1x'}
          </button>
        </div>

        <div className="text-right min-w-0">
          <div className="text-xs font-semibold font-mono text-zinc-950 leading-tight">
            {formatIndoDate(curDate)}
          </div>
          <div className="text-[10px] font-mono text-zinc-500 whitespace-nowrap">
            PM2.5 {curPm25.toFixed(1)} · NO₂ {curNo2.toFixed(1)} µg/m³
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Tutup Time-Lapse"
          aria-label="Tutup Time-Lapse"
          className="h-7 w-7 rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 flex items-center justify-center shrink-0 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interactive 14-Day Sparkline Scrubber */}
      <div className="flex items-end gap-1 h-8 pt-1">
        {dates.map((d, idx) => {
          const val = series[idx] ?? 0;
          const pct = 22 + ((val - minVal) / span) * 78;
          const isActive = idx === activeIndex;
          return (
            <button
              key={d}
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveIndex(idx);
              }}
              title={`${formatIndoDate(d)} — ${useNo2 ? 'NO₂' : 'PM2.5'}: ${val.toFixed(1)} µg/m³`}
              className="group flex-1 h-full flex flex-col justify-end items-center cursor-pointer"
            >
              <span
                className={`w-full rounded-t-[2px] transition-all duration-200 ${
                  isActive
                    ? 'bg-zinc-900'
                    : idx < activeIndex
                    ? 'bg-amber-500/75 group-hover:bg-amber-600'
                    : 'bg-zinc-300 group-hover:bg-zinc-400'
                }`}
                style={{ height: `${pct}%` }}
              />
            </button>
          );
        })}
      </div>

      <div className="flex justify-between text-[9px] font-mono text-zinc-400 mt-1">
        <span>{dates[0].slice(5)}</span>
        <span>
          Time-Lapse 14 Hari ({activeIndex + 1}/{dates.length})
        </span>
        <span>{dates[dates.length - 1].slice(5)}</span>
      </div>
    </div>
  );
};
