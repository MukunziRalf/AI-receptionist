import React from 'react';
import { Check } from 'lucide-react';
import type { AvatarMode } from '../types/companion';
import {
  RECEPTIONIST_PRESETS,
  type ReceptionistPresetId,
} from '../utils/portraitAnimator';

interface ReceptionistSelectorProps {
  selectedId: ReceptionistPresetId;
  avatarMode: AvatarMode;
  onSelect: (id: ReceptionistPresetId) => void;
  compact?: boolean;
}

export const ReceptionistSelector: React.FC<ReceptionistSelectorProps> = ({
  selectedId,
  avatarMode,
  onSelect,
  compact = false,
}) => {
  return (
    <div
      className={
        compact
          ? 'grid grid-cols-4 gap-2'
          : 'grid grid-cols-2 sm:grid-cols-4 gap-2.5'
      }
      role="radiogroup"
      aria-label="Choose AI Receptionist"
    >
      {RECEPTIONIST_PRESETS.map((preset) => {
        const isActive = avatarMode === 'studio_portrait' && selectedId === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => onSelect(preset.id)}
            className={`group relative flex flex-col overflow-hidden rounded-md border text-left transition-all focus-visible:outline-2 focus-visible:outline-cyan-400 ${
              isActive
                ? 'border-cyan-400 bg-cyan-500/12 ring-1 ring-cyan-400/40'
                : 'border-[#1E2636] bg-[#07090E] hover:border-slate-500'
            }`}
          >
            <div
              className={`relative w-full overflow-hidden bg-[#0E1320] ${
                compact ? 'aspect-[4/3]' : 'aspect-square'
              }`}
            >
              <img
                src={preset.imageUrl}
                alt={preset.name}
                className={`w-full h-full transition-transform duration-200 ${preset.thumbnailClassName}`}
              />
              {isActive && (
                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center shadow">
                  <Check className="w-3 h-3 stroke-[2.75]" />
                </span>
              )}
            </div>
            <div className={compact ? 'px-2 py-1.5' : 'px-2.5 py-2'}>
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`font-medium truncate ${
                    compact ? 'text-[11px]' : 'text-xs'
                  } ${isActive ? 'text-cyan-200' : 'text-slate-100'}`}
                >
                  {preset.name}
                </span>
                {!compact && (
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {preset.isRobot ? 'AI' : preset.gender === 'female' ? 'Woman' : 'Man'}
                  </span>
                )}
              </div>
              {!compact && (
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {preset.roleLabel}
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};
