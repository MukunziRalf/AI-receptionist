import React from 'react';
import type { EmotionReading, ProsodyMetrics, UserEmotion } from '../types/companion';

interface EmotionTrackerPanelProps {
  currentEmotion: EmotionReading;
  history: EmotionReading[];
  prosody: ProsodyMetrics;
  isMicActive: boolean;
  onLogManualCheckIn: (emotion: UserEmotion) => void;
}

const EMOTION_COORDS: Record<UserEmotion, { valence: number; arousal: number; color: string }> = {
  joy: { valence: 0.8, arousal: 0.68, color: '#34D399' },
  excitement: { valence: 0.85, arousal: 0.9, color: '#22D3EE' },
  curiosity: { valence: 0.4, arousal: 0.6, color: '#38BDF8' },
  calm: { valence: 0.45, arousal: 0.22, color: '#2DD4BF' },
  neutral: { valence: 0.05, arousal: 0.42, color: '#94A3B8' },
  stress: { valence: -0.58, arousal: 0.82, color: '#F59E0B' },
  frustration: { valence: -0.72, arousal: 0.86, color: '#FB7185' },
  sadness: { valence: -0.75, arousal: 0.25, color: '#818CF8' },
};

const QUICK_MOODS: { id: UserEmotion; label: string }[] = [
  { id: 'joy', label: 'Joyful' },
  { id: 'curiosity', label: 'Curious' },
  { id: 'calm', label: 'Calm' },
  { id: 'stress', label: 'Stressed' },
  { id: 'sadness', label: 'Low' },
];

export const EmotionTrackerPanel: React.FC<EmotionTrackerPanelProps> = ({
  currentEmotion,
  history,
  prosody,
  isMicActive,
  onLogManualCheckIn,
}) => {
  const meta = EMOTION_COORDS[currentEmotion.emotion] || EMOTION_COORDS.neutral;

  // Map valence (-1..1) and arousal (0..1) into SVG coordinates (200x160)
  const plotX = 100 + currentEmotion.valence * 80;
  const plotY = 140 - currentEmotion.arousal * 120;

  const recentHistory = history.slice(-14);
  const sparkPoints = recentHistory
    .map((item, idx) => {
      const x = recentHistory.length <= 1 ? 120 : (idx / (recentHistory.length - 1)) * 240;
      const y = 32 - item.valence * 24;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Primary Emotion State Header */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#1E2636]">
        <div>
          <div className="text-xs font-mono text-slate-400">Real-Time Emotion State</div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              className="text-2xl font-display font-semibold capitalize"
              style={{ color: meta.color }}
            >
              {currentEmotion.emotion}
            </span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {Math.round(currentEmotion.confidence * 100)}% confidence
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{currentEmotion.note}</p>
        </div>
        <div className="text-right font-mono text-xs text-slate-400 shrink-0 tabular-nums">
          <div>Valence: {currentEmotion.valence >= 0 ? '+' : ''}{currentEmotion.valence.toFixed(2)}</div>
          <div className="mt-0.5">Arousal: {currentEmotion.arousal.toFixed(2)}</div>
        </div>
      </div>

      {/* 2D Valence-Arousal Quadrant Grid */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-300">Affective Coordinate Field</span>
          <span className="text-[11px] font-mono text-slate-500">Local & AI Fusion</span>
        </div>
        <div className="bg-[#07090E] border border-[#1E2636] rounded-md p-3">
          <svg viewBox="0 0 200 160" className="w-full h-40">
            {/* Axes */}
            <line x1="20" y1="80" x2="180" y2="80" stroke="#1E2636" strokeWidth="1" />
            <line x1="100" y1="15" x2="100" y2="145" stroke="#1E2636" strokeWidth="1" />
            {/* Concentric calibration rings */}
            <circle cx="100" cy="80" r="34" fill="none" stroke="#1E2636" strokeDasharray="2 3" />
            <circle cx="100" cy="80" r="64" fill="none" stroke="#1E2636" strokeDasharray="2 3" />

            {/* Quadrant Labels */}
            <text x="24" y="24" fill="#64748B" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              TENSE / STRESSED
            </text>
            <text x="122" y="24" fill="#64748B" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              EXCITED / JOY
            </text>
            <text x="24" y="142" fill="#64748B" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              LOW / SUBDUED
            </text>
            <text x="128" y="142" fill="#64748B" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              CALM / SERENE
            </text>

            {/* Recent trail */}
            {recentHistory.slice(-5).map((pt, i) => {
              const px = 100 + pt.valence * 80;
              const py = 140 - pt.arousal * 120;
              return (
                <circle
                  key={pt.id}
                  cx={px}
                  cy={py}
                  r={2.2}
                  fill="#06B6D4"
                  opacity={0.18 + i * 0.12}
                />
              );
            })}

            {/* Current Emotion Vector */}
            <line
              x1="100"
              y1="80"
              x2={plotX}
              y2={plotY}
              stroke={meta.color}
              strokeWidth="1.2"
              opacity="0.55"
            />
            <circle cx={plotX} cy={plotY} r="7" fill={meta.color} opacity="0.22" />
            <circle cx={plotX} cy={plotY} r="3.8" fill={meta.color} />
          </svg>
        </div>
      </div>

      {/* Live Local Acoustic Prosody Telemetry */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-300">On-Device Vocal Prosody</span>
          <span className="text-[11px] font-mono text-slate-400">
            {isMicActive ? (prosody.speaking ? 'Voice Active' : 'Mic Armed') : 'Mic Off'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Pitch F0</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {prosody.pitchHz > 0 ? `${prosody.pitchHz} Hz` : '-- Hz'}
            </div>
          </div>
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Input Level</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {isMicActive ? `${prosody.volumeDb} dB` : '-- dB'}
            </div>
          </div>
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Pitch Variance</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {isMicActive ? `±${prosody.pitchVariance} Hz` : '-- Hz'}
            </div>
          </div>
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Cadence Rate</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {isMicActive ? `${prosody.cadenceHz} syl/s` : '-- syl/s'}
            </div>
          </div>
        </div>
      </div>

      {/* Valence History Sparkline */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-300">Valence Trend (Local Session)</span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {history.length} readings
          </span>
        </div>
        <div className="bg-[#07090E] border border-[#1E2636] rounded p-3">
          {recentHistory.length >= 2 ? (
            <svg viewBox="0 0 240 64" className="w-full h-14">
              <line x1="0" y1="32" x2="240" y2="32" stroke="#1E2636" strokeDasharray="3 3" />
              <polyline
                fill="none"
                stroke="#06B6D4"
                strokeWidth="1.8"
                strokeLinejoin="round"
                points={sparkPoints}
              />
            </svg>
          ) : (
            <div className="h-14 flex items-center justify-center text-xs text-slate-500">
              Speak or send a message to chart emotional valence over time.
            </div>
          )}
        </div>
      </div>

      {/* Quick Mood Calibration */}
      <div>
        <div className="text-xs font-medium text-slate-300 mb-2">Quick Emotional Check-In</div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onLogManualCheckIn(m.id)}
              className="px-2.5 py-1.5 text-xs bg-[#111622] border border-[#1E2636] hover:border-cyan-500/50 hover:text-cyan-300 text-slate-300 rounded transition-colors whitespace-nowrap shrink-0"
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
