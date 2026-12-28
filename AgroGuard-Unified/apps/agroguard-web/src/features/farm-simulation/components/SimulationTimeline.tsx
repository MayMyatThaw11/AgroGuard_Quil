import { useLang } from '../lib/i18n';
import React from 'react';
import {
  RotateCcw,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Droplets
} from 'lucide-react';
import { SEASON_DAYS, getGrowthStage } from '../lib/metrics';

export interface SimulationTimelineProps {
  currentDay: number;
  onSelectDay: (day: number) => void;
  isSimulating: boolean;
  onToggleSimulate: () => void;
  speed: 1 | 2 | 4;
  onChangeSpeed: (speed: 1 | 2 | 4) => void;
  onRestart: () => void;
  breakpoints?: number[];
}

export const SimulationTimeline: React.FC<SimulationTimelineProps> = ({
  currentDay,
  onSelectDay,
  isSimulating,
  onToggleSimulate,
  speed,
  onChangeSpeed,
  onRestart,
  breakpoints = [35, 68, 92]
}) => {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => my ? mm : en;
  const stage = getGrowthStage(currentDay);
  const strategy = currentDay < 45 ? t('AWD Deficit Regime', 'ရေသွင်းရေထုတ်') : currentDay < 85 ? t('Canopy Inundation', 'ရေတင်ထားခြင်း') : t('Pre-Harvest Drain', 'မရိတ်မီ ရေထုတ်ခြင်း');

  const handlePrevDay = () => {
    onSelectDay(Math.max(1, currentDay - 1));
  };

  const handleNextDay = () => {
    onSelectDay(Math.min(SEASON_DAYS, currentDay + 1));
  };

  return (
    <div
      className="wb-timeline"
      role="region"
      aria-label={t('Example simulation timeline', 'သရုပ်ပြအချိန်ဇယား')}
    >
      {/* 1. Left Controls: Restart, Prev, Play/Pause, Next, Speed */}
      <div className="flex items-center space-x-1.5 shrink-0">
        <button
          type="button"
          onClick={onRestart}
          className="p-1.5 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition"
          title={t('Restart simulation to Day 1', 'ပထမရက်မှ ပြန်စရန်')}
          aria-label={t('Restart simulation', 'ပြန်စရန်')}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handlePrevDay}
          disabled={currentDay <= 1}
          className="p-1.5 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition disabled:opacity-40"
          title={t('Step to previous day', 'ယခင်ရက်သို့')}
          aria-label={t('Previous day', 'ယခင်ရက်')}
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleSimulate}
          className={`p-1.5 rounded font-semibold transition-colors ${
            isSimulating
              ? 'bg-[var(--accent)] text-[var(--accent-text)]'
              : 'bg-[var(--surface-raised)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border-default)]'
          }`}
          title={isSimulating ? t('Pause timeline playback', 'ခေတ္တရပ်ရန်') : t('Play 120-day timeline', 'ရက် ၁၂၀ ဖွင့်ရန်')}
          aria-label={isSimulating ? t('Pause timeline', 'ခေတ္တရပ်ရန်') : t('Play timeline', 'ဖွင့်ရန်')}
        >
          {isSimulating ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
        </button>

        <button
          type="button"
          onClick={handleNextDay}
          disabled={currentDay >= SEASON_DAYS}
          className="p-1.5 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition disabled:opacity-40"
          title={t('Step to next day', 'နောက်ရက်သို့')}
          aria-label={t('Next day', 'နောက်ရက်')}
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>

        {/* Speed Selector (1x, 2x, 4x) */}
        <div className="flex items-center space-x-0.5 ml-1 bg-[var(--surface-sunken)] p-0.5 rounded border border-[var(--border-subtle)] font-mono text-[10px]">
          {([1, 2, 4] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => onChangeSpeed(s)}
              className={`px-1.5 py-0.5 rounded transition ${
                speed === s
                  ? 'bg-[var(--surface-raised)] text-[var(--accent)] font-bold'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      {/* 2. Center: Draggable Timeline with Markers & Stages */}
      <div className="wb-track">
        <div className="wb-stage">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-[var(--text-primary)] tabular-nums">
              {t('Example day', 'နမူနာရက်')} {currentDay} <span className="text-[var(--text-tertiary)] font-normal">/ {SEASON_DAYS}</span>
            </span>
            <span>
              {stage}
            </span>
          </div>

          <div className="wb-strategy">
            <span className="flex items-center space-x-1">
              <Droplets className="w-3 h-3 text-[var(--accent)]" />
              <span>{strategy}</span>
            </span>
          </div>
        </div>

        {/* Draggable Scrubber with Event & Risk Markers */}
        <div className="relative flex items-center h-4">
          <input
            type="range"
            min="1"
            max={SEASON_DAYS}
            value={currentDay}
            onChange={(e) => onSelectDay(Number(e.target.value))}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5 bg-[var(--surface-sunken)] rounded-full"
            aria-label={t('Simulation day scrubber', 'သရုပ်ပြရက်ရွေးရန်')}
          />

          {/* Breakpoint markers */}
          {breakpoints.map((bp) => {
            const pct = ((bp - 1) / (SEASON_DAYS - 1)) * 100;
            return (
              <div
                key={bp}
                style={{ left: `${pct}%` }}
                className="absolute -top-1 w-1.5 h-3 bg-[var(--status-warning)] opacity-80 rounded-2xs pointer-events-none"
                title={`Breakpoint at Day ${bp}`}
              />
            );
          })}
        </div>
      </div>

    </div>
  );
};
