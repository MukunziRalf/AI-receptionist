import React from 'react';
import { PERSONALITY_PRESETS, type PersonalityTraits } from '../types/companion';

interface PersonalityPanelProps {
  traits: PersonalityTraits;
  onChange: (next: PersonalityTraits) => void;
  onReset: () => void;
}

const SLIDER_FIELDS: Array<{
  key: keyof Pick<
    PersonalityTraits,
    'warmth' | 'curiosity' | 'humor' | 'expressiveness' | 'conciseness'
  >;
  label: string;
  lowLabel: string;
  highLabel: string;
}> = [
  { key: 'warmth', label: 'Warmth & Empathy', lowLabel: 'Objective', highLabel: 'Deeply Caring' },
  { key: 'curiosity', label: 'Curiosity & Inquiry', lowLabel: 'Direct', highLabel: 'Inquisitive' },
  { key: 'humor', label: 'Playful Wit', lowLabel: 'Serious', highLabel: 'Witty' },
  { key: 'expressiveness', label: 'Motion & Face Expressiveness', lowLabel: 'Subtle', highLabel: 'Animated' },
  { key: 'conciseness', label: 'Response Conciseness', lowLabel: 'Detailed', highLabel: 'Brief' },
];

export const PersonalityPanel: React.FC<PersonalityPanelProps> = ({
  traits,
  onChange,
  onReset,
}) => {
  const applyPreset = (presetId: string) => {
    const preset = PERSONALITY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      ...traits,
      ...preset.traits,
    });
  };

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Companion Identity */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between mb-2">
          <label htmlFor="companion-name-input" className="text-xs font-medium text-slate-300">
            Companion Name
          </label>
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-slate-400 hover:text-cyan-400 transition-colors"
          >
            Reset Defaults
          </button>
        </div>
        <input
          id="companion-name-input"
          type="text"
          maxLength={24}
          value={traits.companionName}
          onChange={(e) => onChange({ ...traits, companionName: e.target.value })}
          placeholder="Lumen"
          className="w-full px-3 py-2 text-sm bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
        />
      </div>

      {/* Personality Archetype Presets */}
      <div>
        <div className="text-xs font-medium text-slate-300 mb-2">Personality Presets</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PERSONALITY_PRESETS.map((preset) => {
            const active = traits.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`text-left px-3 py-2.5 rounded border transition-colors ${
                  active
                    ? 'bg-cyan-500/12 border-cyan-500/60 text-slate-100'
                    : 'bg-[#07090E] border-[#1E2636] text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="text-xs font-semibold">{preset.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  {preset.summary}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Trait Calibration Sliders */}
      <div className="flex flex-col gap-4 pt-2 border-t border-[#1E2636]">
        <div className="text-xs font-medium text-slate-300">Fine-Grain Trait Calibration</div>
        {SLIDER_FIELDS.map((field) => {
          const val = traits[field.key];
          return (
            <div key={field.key} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-200">{field.label}</span>
                <span className="font-mono text-cyan-400 tabular-nums">{val}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={val}
                aria-label={field.label}
                onChange={(e) =>
                  onChange({
                    ...traits,
                    presetId: 'custom',
                    [field.key]: Number(e.target.value),
                  })
                }
                className="precision-slider w-full"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>{field.lowLabel}</span>
                <span>{field.highLabel}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Custom Behavioral Directive */}
      <div className="pt-2 border-t border-[#1E2636]">
        <label htmlFor="custom-directive" className="block text-xs font-medium text-slate-300 mb-1.5">
          Custom Behavioral Note (Stored Locally)
        </label>
        <textarea
          id="custom-directive"
          rows={3}
          maxLength={240}
          value={traits.customDirective}
          onChange={(e) => onChange({ ...traits, customDirective: e.target.value })}
          placeholder="Example: Encourage mindful breaks, use clear physics analogies, and greet me warmly."
          className="w-full px-3 py-2 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 resize-none"
        />
      </div>
    </div>
  );
};
