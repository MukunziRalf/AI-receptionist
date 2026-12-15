import React, { useState } from 'react';
import { Download, Lock, Mic, ShieldCheck, Trash2, Volume2 } from 'lucide-react';
import type {
  ProcessingMode,
  TrainedVoiceCommand,
  VoiceOutputEngine,
} from '../types/companion';

interface OfflineVoicePanelProps {
  processingMode: ProcessingMode;
  onChangeProcessingMode: (mode: ProcessingMode) => void;
  voiceEngine: VoiceOutputEngine;
  onChangeVoiceEngine: (engine: VoiceOutputEngine) => void;
  speechRecognitionMode: 'on_device' | 'browser_speech' | 'acoustic_only' | 'idle';
  isMicActive: boolean;
  onStartMic: () => Promise<void>;
  trainedCommands: TrainedVoiceCommand[];
  onTrainCommand: (
    phrase: string,
    action: TrainedVoiceCommand['action']
  ) => Promise<void>;
  onDeleteCommand: (id: string) => void;
  lastMatchedCommand: string | null;
  localStats: {
    messages: number;
    emotions: number;
    commands: number;
  };
  onExportLocalData: () => void;
  onClearLocalData: () => void;
}

const COMMAND_ACTIONS: Array<{ id: TrainedVoiceCommand['action']; label: string }> = [
  { id: 'greet', label: 'Warm Greeting' },
  { id: 'status', label: 'Privacy & Status Check' },
  { id: 'calm', label: 'Guided Calm Breath' },
  { id: 'joke', label: 'Tell a Joke' },
  { id: 'emotion_check', label: 'Read My Emotion' },
];

export const OfflineVoicePanel: React.FC<OfflineVoicePanelProps> = ({
  processingMode,
  onChangeProcessingMode,
  voiceEngine,
  onChangeVoiceEngine,
  speechRecognitionMode,
  isMicActive,
  onStartMic,
  trainedCommands,
  onTrainCommand,
  onDeleteCommand,
  lastMatchedCommand,
  localStats,
  onExportLocalData,
  onClearLocalData,
}) => {
  const [newPhrase, setNewPhrase] = useState('');
  const [newAction, setNewAction] = useState<TrainedVoiceCommand['action']>('greet');
  const [isRecordingCmd, setIsRecordingCmd] = useState(false);

  const handleRecordCommand = async () => {
    const phrase = newPhrase.trim() || COMMAND_ACTIONS.find((a) => a.id === newAction)?.label || 'Command';
    setIsRecordingCmd(true);
    try {
      if (!isMicActive) {
        await onStartMic();
      }
      await onTrainCommand(phrase, newAction);
      setNewPhrase('');
    } finally {
      setIsRecordingCmd(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Local Privacy & Processing Mode */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-200 mb-2">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <span>Data Processing & Privacy Mode</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#07090E] border border-[#1E2636] rounded-md">
          <button
            type="button"
            onClick={() => onChangeProcessingMode('offline')}
            className={`px-3 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              processingMode === 'offline'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Offline Local-Only
          </button>
          <button
            type="button"
            onClick={() => onChangeProcessingMode('hybrid')}
            className={`px-3 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              processingMode === 'hybrid'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Hybrid AI + Local
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-400 leading-relaxed">
          {processingMode === 'offline'
            ? 'Strict local mode active: zero network requests. Voice DSP, emotion tracking, multilingual replies, speech output, and memory remain strictly in your browser.'
            : 'Hybrid mode: voice prosody, acoustic command matching, and memory stay local, while multilingual reasoning connects to the AI server.'}
        </p>
      </div>

      {/* Speech Synthesis Engine */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-200 mb-2">
          <Volume2 className="w-4 h-4 text-cyan-400" />
          <span>Voice Output Engine</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#07090E] border border-[#1E2636] rounded-md">
          <button
            type="button"
            onClick={() => onChangeVoiceEngine('local')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              voiceEngine === 'local'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            On-Device Voice
          </button>
          <button
            type="button"
            disabled={processingMode === 'offline'}
            onClick={() => onChangeVoiceEngine('cloud')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              voiceEngine === 'cloud' && processingMode === 'hybrid'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            Studio Neural TTS
          </button>
          <button
            type="button"
            disabled={processingMode === 'offline'}
            onClick={() => onChangeVoiceEngine('gemini_live')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              voiceEngine === 'gemini_live' && processingMode === 'hybrid'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            Gemini Live Voice
          </button>
        </div>
        <div className="mt-2 text-[11px] font-mono text-slate-400">
          Recognition Pipeline:{' '}
          <span className="text-slate-200">
            {voiceEngine === 'gemini_live' && processingMode === 'hybrid'
              ? 'Gemini 4 Live WebSocket (16kHz in / 24kHz PCM out)'
              : speechRecognitionMode === 'on_device'
                ? 'On-Device Speech Pack + Local DSP'
                : speechRecognitionMode === 'acoustic_only'
                  ? '100% Local Acoustic Matcher + Text'
                  : speechRecognitionMode === 'browser_speech'
                    ? 'Web Speech + Local Acoustic DSP'
                    : 'Standby (Click Enable Voice)'}
          </span>
        </div>
      </div>

      {/* Trainable Offline Acoustic Voice Commands */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Lock className="w-3.5 h-3.5 text-cyan-400" />
            <span>Train Offline Acoustic Commands</span>
          </div>
          {lastMatchedCommand && (
            <span className="text-[11px] font-mono text-emerald-400">
              Matched: {lastMatchedCommand}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400 mb-3 leading-relaxed">
          Record a 1.5-second voice fingerprint stored locally. Spoken phrases match via on-device Dynamic Time Warping without internet or speech servers.
        </p>

        <div className="flex flex-col gap-2 bg-[#07090E] border border-[#1E2636] rounded p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newPhrase}
              onChange={(e) => setNewPhrase(e.target.value)}
              placeholder="Spoken cue (e.g. Hey Lumen)"
              className="px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <select
              value={newAction}
              onChange={(e) => setNewAction(e.target.value as TrainedVoiceCommand['action'])}
              className="px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              {COMMAND_ACTIONS.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={isRecordingCmd}
            onClick={handleRecordCommand}
            className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors disabled:opacity-60"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{isRecordingCmd ? 'Recording 1.5s Local Print...' : 'Record 1.5s Voice Print'}</span>
          </button>
        </div>

        {/* Trained Commands List */}
        <div className="mt-3 flex flex-col divide-y divide-[#1E2636] border border-[#1E2636] rounded bg-[#07090E]">
          {trainedCommands.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 text-center">
              No custom offline voice prints saved yet.
            </div>
          ) : (
            trainedCommands.map((cmd) => (
              <div key={cmd.id} className="flex items-center justify-between px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="text-slate-200 font-medium">{cmd.phrase}</span>
                  <span className="text-slate-500 mx-1.5">·</span>
                  <span className="text-slate-400 font-mono text-[11px]">
                    {COMMAND_ACTIONS.find((a) => a.id === cmd.action)?.label} ({cmd.frames.length}f)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteCommand(cmd.id)}
                  aria-label={`Delete command ${cmd.phrase}`}
                  className="p-1 text-slate-500 hover:text-rose-400 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Local Storage Privacy Audit & Controls */}
      <div>
        <div className="text-xs font-medium text-slate-200 mb-2">Local Browser Storage</div>
        <div className="flex items-center gap-3 text-xs font-mono text-slate-400 tabular-nums mb-3">
          <span>{localStats.messages} messages</span>
          <span aria-hidden="true">·</span>
          <span>{localStats.emotions} emotion readings</span>
          <span aria-hidden="true">·</span>
          <span>{localStats.commands} voice prints</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportLocalData}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#111622] border border-[#1E2636] hover:border-slate-600 text-slate-200 rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Memory</span>
          </button>
          <button
            type="button"
            onClick={onClearLocalData}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#111622] border border-[#1E2636] hover:border-rose-500/50 text-slate-300 hover:text-rose-300 rounded transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All Local Data</span>
          </button>
        </div>
      </div>
    </div>
  );
};
