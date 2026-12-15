import React, { useEffect, useState } from 'react';
import {
  CalendarCheck2,
  Globe,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  SUPPORTED_LANGUAGES,
  type AvatarMode,
  type CompanionMessage,
  type HotelReservation,
  type PipelineStage,
  type ProsodyMetrics,
} from '../types/companion';
import type { ReceptionistEmotionTag, VisemeCode } from '../utils/visemeEngine';
import type { PortraitLandmarks } from '../utils/portraitAnimator';
import { ThreeHumanAvatarStage } from './ThreeHumanAvatarStage';

interface CustomerDeskViewProps {
  companyName: string;
  receptionistName: string;
  receptionistTitle: string;
  targetLanguage: string;
  onChangeTargetLanguage: (code: string) => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  emotionTag: ReceptionistEmotionTag;
  expressionIntensity?: number;
  pipelineStage: PipelineStage;
  isMicActive: boolean;
  onStartMic: () => void;
  onStopMic: () => void;
  isThinking: boolean;
  isSpeaking: boolean;
  visemeTimeline: VisemeCode[];
  speechDurationMs: number;
  speechStartedAt: number;
  liveAudioJawOpen?: number;
  isAudioDriven?: boolean;
  externalArkitFrame: Record<string, number> | null;
  avatarMode: AvatarMode;
  portraitImageUrl: string | null;
  portraitLandmarks: PortraitLandmarks;
  portraitStripBg: boolean;
  isHydratingPortrait?: boolean;
  customAvatarFiles: File[] | null;
  onAvatarModelLoaded: (morphCount: number) => void;
  onAvatarModelError: (msg: string) => void;
  onTapAvatar: () => void;
  messages: CompanionMessage[];
  onSendMessage: (text: string) => Promise<void>;
  onSpeakText: (text: string, langCode: string) => Promise<void>;
  onResetGuestSession: () => void;
  latestBooking: HotelReservation | null;
  onDismissBooking: () => void;
  interimTranscript: string;
  prosody: ProsodyMetrics;
  inputText: string;
  onChangeInputText: (val: string) => void;
  samplePrompts: Array<{ label: string; text: string }>;
  errorBanner: string | null;
  onDismissError: () => void;
  onOpenStaffPortal: () => void;
}

export const CustomerDeskView: React.FC<CustomerDeskViewProps> = ({
  companyName,
  receptionistName,
  receptionistTitle,
  targetLanguage,
  onChangeTargetLanguage,
  autoSpeak,
  onToggleAutoSpeak,
  emotionTag,
  expressionIntensity = 0.85,
  pipelineStage,
  isMicActive,
  onStartMic,
  onStopMic,
  isThinking,
  isSpeaking,
  visemeTimeline,
  speechDurationMs,
  speechStartedAt,
  liveAudioJawOpen = 0,
  isAudioDriven = false,
  externalArkitFrame,
  avatarMode,
  portraitImageUrl,
  portraitLandmarks,
  portraitStripBg,
  isHydratingPortrait = false,
  customAvatarFiles,
  onAvatarModelLoaded,
  onAvatarModelError,
  onTapAvatar,
  latestBooking,
  onDismissBooking,
  errorBanner,
  onDismissError,
  onOpenStaffPortal,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside sandboxed iframes
    }
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col">
      {/* Minimal Hospitality Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 lg:px-8 py-3.5 border-b border-[#1E2636] bg-[#07090E]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-lg font-display font-semibold tracking-tight text-slate-100 truncate">
            {companyName}
          </span>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">·</span>
          <span className="hidden sm:inline text-xs text-slate-400 truncate">
            AI Receptionist
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={isMicActive ? onStopMic : onStartMic}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              isMicActive
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/50 hover:bg-rose-500/30'
                : 'bg-[#111622] text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/10'
            }`}
          >
            {isMicActive ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{isMicActive ? 'Stop Voice' : 'Speak'}</span>
          </button>

          <label className="flex items-center gap-1.5 text-xs text-slate-300 bg-[#0B0E17] border border-[#1E2636] rounded px-2.5 py-1.5">
            <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <select
              aria-label="Language"
              value={targetLanguage}
              onChange={(e) => onChangeTargetLanguage(e.target.value)}
              className="bg-transparent text-slate-200 text-xs focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} className="bg-[#0B0E17]">
                  {lang.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onToggleAutoSpeak}
            aria-label={autoSpeak ? 'Mute receptionist voice' : 'Unmute receptionist voice'}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap"
          >
            {autoSpeak ? (
              <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span className="hidden sm:inline">{autoSpeak ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-400 hover:text-slate-200 transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenStaffPortal}
            title="Staff Portal"
            aria-label="Open Staff Portal"
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-200 border border-transparent hover:border-[#1E2636] rounded transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Staff</span>
          </button>
        </div>
      </header>

      {/* Pure Customer-Facing AI Receptionist Stage */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-col gap-3">
        {errorBanner && (
          <div className="px-4 py-2 bg-rose-500/10 border border-rose-500/40 rounded text-xs text-rose-200 flex items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="text-rose-300 hover:text-white underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {latestBooking && (
          <div className="px-5 py-3.5 bg-emerald-500/10 border border-emerald-500/35 rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 text-emerald-100">
              <CalendarCheck2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <div className="font-semibold">
                  Reservation Confirmed · Code {latestBooking.confirmationCode}
                </div>
                <div className="text-xs text-emerald-200/80 mt-0.5">
                  {latestBooking.guestName} · {latestBooking.roomType} ·{' '}
                  {latestBooking.checkInDate} to {latestBooking.checkOutDate} · Estimated total $
                  {latestBooking.totalEstimate}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissBooking}
              className="px-3 py-1.5 text-xs font-medium text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 rounded transition-colors"
            >
              Done
            </button>
          </div>
        )}

        <ThreeHumanAvatarStage
          receptionistName={receptionistName}
          companyName={companyName}
          receptionistTitle={receptionistTitle}
          emotionTag={emotionTag}
          expressionIntensity={expressionIntensity}
          pipelineStage={pipelineStage}
          isListening={isMicActive}
          isThinking={isThinking}
          isSpeaking={isSpeaking}
          visemeTimeline={visemeTimeline}
          speechDurationMs={speechDurationMs}
          speechStartedAt={speechStartedAt}
          liveAudioJawOpen={liveAudioJawOpen}
          isAudioDriven={isAudioDriven}
          externalArkitFrame={externalArkitFrame}
          avatarMode={avatarMode}
          portraitImageUrl={portraitImageUrl}
          portraitLandmarks={portraitLandmarks}
          portraitStripBg={portraitStripBg}
          isHydratingPortrait={isHydratingPortrait}
          customAvatarFiles={customAvatarFiles}
          onAvatarModelLoaded={onAvatarModelLoaded}
          onAvatarModelError={onAvatarModelError}
          onTapAvatar={onTapAvatar}
          customerFacing
          isKioskMode
        />
      </main>
    </div>
  );
};
