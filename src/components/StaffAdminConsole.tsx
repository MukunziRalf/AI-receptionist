import React, { useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Lock,
  Mic,
  MicOff,
  Monitor,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PREBUILT_VOICES,
  SUPPORTED_LANGUAGES,
  type AvatarMode,
  type EmotionReading,
  type HotelReservation,
  type HotelRoomType,
  type PersonalityTraits,
  type PipelineStage,
  type PipelineTimings,
  type ProcessingMode,
  type ProsodyMetrics,
  type ServoFrame,
  type TrainedVoiceCommand,
  type UserEmotion,
  type VoiceGender,
  type VoiceOutputEngine,
} from '../types/companion';
import type { ArkitBlendshapeFrame } from '../utils/arkitBlendshapes';
import type {
  PortraitLandmarks,
  ReceptionistPreset,
  ReceptionistPresetId,
} from '../utils/portraitAnimator';
import type {
  BusinessProfile,
  HotelTrainingFields,
  RetrievedChunk,
} from '../utils/ragKnowledgeBase';
import type { ReceptionistEmotionTag, VisemeCode } from '../utils/visemeEngine';
import { Audio2FacePanel, type PythonBackendHealth } from './Audio2FacePanel';
import { EmotionTrackerPanel } from './EmotionTrackerPanel';
import { HardwarePipelinePanel } from './HardwarePipelinePanel';
import { KnowledgeRagPanel } from './KnowledgeRagPanel';
import { OfflineVoicePanel } from './OfflineVoicePanel';
import { PersonalityPanel } from './PersonalityPanel';
import { ReceptionistSelector } from './ReceptionistSelector';
import { ReservationNotificationToast } from './ReservationNotificationToast';
import { ReservationsPanel } from './ReservationsPanel';
import { ThreeHumanAvatarStage } from './ThreeHumanAvatarStage';

export type StaffSection =
  | 'bookings'
  | 'knowledge'
  | 'a2f'
  | 'personality'
  | 'voice'
  | 'telemetry'
  | 'security';

interface StaffAdminConsoleProps {
  activeSection: StaffSection;
  onChangeSection: (section: StaffSection) => void;
  onExitToCustomerDesk: () => void;

  // Hotel & Reservations
  businessProfile: BusinessProfile;
  activeHotelRooms: HotelRoomType[];
  reservations: HotelReservation[];
  latestBooking: HotelReservation | null;
  onDismissBooking: () => void;
  onManualCreateReservation: (input: {
    guestName: string;
    roomType: string;
    checkInDate: string;
    checkOutDate: string;
    guests: number;
    specialRequests?: string;
  }) => void;
  onCancelReservation: (id: string) => void;
  onDeleteReservation: (id: string) => void;

  // Knowledge RAG
  ragEnabled: boolean;
  onToggleRag: (enabled: boolean) => void;
  onSelectPresetProfile: (profileId: string) => void;
  onUpdateBusinessDoc: (companyName: string, receptionistTitle: string, rawDocument: string) => void;
  onTrainHotel: (fields: HotelTrainingFields, receptionistTitle: string) => Promise<void>;
  onIndexEmbeddings: () => Promise<void>;
  isIndexingEmbeddings: boolean;
  lastRetrieved: RetrievedChunk[];

  // Audio2Face & ChatAvatar
  pythonServerUrl: string;
  onChangePythonUrl: (url: string) => void;
  usePythonPipeline: boolean;
  onToggleUsePython: (enabled: boolean) => void;
  pythonStatus: PythonBackendHealth;
  isConnectingPython: boolean;
  onConnectAndSyncPython: () => Promise<void>;
  onDisconnectPython: () => void;
  arkitTelemetry: ArkitBlendshapeFrame;
  a2fLastMode: string | null;
  avatarMode: AvatarMode;
  onChangeAvatarMode: (mode: AvatarMode) => void;
  selectedReceptionistId: ReceptionistPresetId;
  receptionistPreset: ReceptionistPreset;
  onSelectReceptionist: (id: ReceptionistPresetId) => void;
  portraitImageUrl: string | null;
  portraitLandmarks: PortraitLandmarks;
  portraitStripBg: boolean;
  isHydratingPortrait?: boolean;
  isDetectingPortrait?: boolean;
  onUploadPortraitFile: (file: File) => void;
  onChangePortraitLandmarks: (landmarks: PortraitLandmarks) => void;
  onAutoDetectPortrait?: () => void;
  onTogglePortraitStripBg: (strip: boolean) => void;
  onResetPortrait: () => void;
  customAvatarFiles: File[] | null;
  customAvatarName: string | null;
  customAvatarMorphCount: number;
  customAvatarError: string | null;
  onUploadChatAvatarFiles: (files: File[]) => void;
  onClearChatAvatarGlb: () => void;

  // Personality
  personality: PersonalityTraits;
  onChangePersonality: (traits: PersonalityTraits) => void;
  onResetPersonality: () => void;

  // Offline Voice & Privacy
  processingMode: ProcessingMode;
  onChangeProcessingMode: (mode: ProcessingMode) => void;
  voiceEngine: VoiceOutputEngine;
  onChangeVoiceEngine: (engine: VoiceOutputEngine) => void;
  voiceGender: VoiceGender;
  onChangeVoiceGender: (gender: VoiceGender) => void;
  voiceName: string;
  onChangeVoiceName: (name: string) => void;
  localVoiceUri: string;
  onChangeLocalVoiceUri: (uri: string) => void;
  onPreviewVoice: () => void;
  speechRecognitionMode: 'on_device' | 'browser_speech' | 'acoustic_only' | 'idle';
  isMicActive: boolean;
  onStartMic: () => Promise<void>;
  onStopMic: () => void;
  trainedCommands: TrainedVoiceCommand[];
  onTrainCommand: (phrase: string, action: TrainedVoiceCommand['action']) => Promise<void>;
  onDeleteCommand: (id: string) => void;
  lastMatchedCommand: string | null;
  localStats: { messages: number; emotions: number; commands: number };
  onExportLocalData: () => void;
  onClearLocalData: () => void;

  // Emotion & Hardware Pipeline
  currentEmotion: EmotionReading;
  emotionHistory: EmotionReading[];
  prosody: ProsodyMetrics;
  onLogManualMood: (emotion: UserEmotion) => void;
  pipelineStage: PipelineStage;
  timings: PipelineTimings;
  servoFrame: ServoFrame;
  continuousLoop: boolean;
  onToggleContinuousLoop: (val: boolean) => void;
  serialSupported: boolean;
  serialConnected: boolean;
  serialError: string | null;
  onConnectSerial: () => Promise<void>;
  onDisconnectSerial: () => Promise<void>;

  // Live Preview Controls
  targetLanguage: string;
  onChangeTargetLanguage: (code: string) => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  emotionTag: ReceptionistEmotionTag;
  expressionIntensity?: number;
  isThinking: boolean;
  isSpeaking: boolean;
  visemeTimeline: VisemeCode[];
  speechDurationMs: number;
  speechStartedAt: number;
  liveAudioJawOpen?: number;
  isAudioDriven?: boolean;
  externalArkitFrame: Record<string, number> | null;
  onAvatarModelLoaded: (morphCount: number) => void;
  onAvatarModelError: (msg: string) => void;
  onTapAvatar: () => void;
  onSendTestMessage: (text: string) => Promise<void>;

  // Staff Security Settings
  staffPinEnabled: boolean;
  staffPinCode: string;
  onUpdateStaffSecurity: (enabled: boolean, pinCode: string) => void;
  onClearGuestScreen: () => void;
}

export const StaffAdminConsole: React.FC<StaffAdminConsoleProps> = (props) => {
  const [testInput, setTestInput] = useState('');
  const [pinDraft, setPinDraft] = useState(props.staffPinCode);
  const [pinEnabledDraft, setPinEnabledDraft] = useState(props.staffPinEnabled);
  const [savedSecurityNotice, setSavedSecurityNotice] = useState(false);
  const [copiedLink, setCopiedLink] = useState<'customer' | 'admin' | null>(null);

  const activeReservationsCount = props.reservations.filter(
    (r) => r.status === 'confirmed'
  ).length;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const customerUrl = `${origin}/`;
  const adminUrl = `${origin}/admin`;

  const copyUrl = async (which: 'customer' | 'admin', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLink(which);
      window.setTimeout(() => setCopiedLink(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveSecurity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pinDraft.trim() || '1234';
    props.onUpdateStaffSecurity(pinEnabledDraft, cleanPin);
    setPinDraft(cleanPin);
    setSavedSecurityNotice(true);
    window.setTimeout(() => setSavedSecurityNotice(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col">
      <ReservationNotificationToast
        booking={props.latestBooking}
        onDismiss={props.onDismissBooking}
        onViewBookings={() => props.onChangeSection('bookings')}
        variant="staff"
      />
      {/* Staff Back-Office Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 border-b border-[#1E2636] bg-[#07090E]">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-lg font-display font-semibold tracking-tight text-slate-100">
            {props.businessProfile.companyName}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-xs text-cyan-400 font-medium">Staff Back Office</span>
        </div>

        <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto">
          {(
            [
              {
                id: 'bookings',
                label:
                  activeReservationsCount > 0
                    ? `Bookings (${activeReservationsCount})`
                    : 'Bookings',
              },
              { id: 'knowledge', label: 'Train Hotel' },
              { id: 'a2f', label: '3D Avatar & Audio2Face' },
              { id: 'personality', label: 'Personality' },
              { id: 'voice', label: 'Voice & Modes' },
              { id: 'telemetry', label: 'Emotion & Pipeline' },
              { id: 'security', label: 'Desk Security' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => props.onChangeSection(item.id)}
              className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
                props.activeSection === item.id
                  ? 'text-cyan-400 border-cyan-400'
                  : 'text-slate-400 border-transparent hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={props.onExitToCustomerDesk}
          className="flex items-center gap-2 px-4 py-2 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Monitor className="w-3.5 h-3.5" />
          <span>Customer Desk View</span>
        </button>
      </header>

      {/* Main Back-Office Split Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Active Staff Management Panel */}
        <section className="lg:col-span-7 bg-[#0B0E17] border border-[#1E2636] rounded-lg flex flex-col min-h-[600px] max-h-[800px]">
          {props.activeSection === 'bookings' && (
            <ReservationsPanel
              hotelName={props.businessProfile.companyName}
              rooms={props.activeHotelRooms}
              reservations={props.reservations}
              onCreateReservation={props.onManualCreateReservation}
              onCancelReservation={props.onCancelReservation}
              onDeleteReservation={props.onDeleteReservation}
            />
          )}

          {props.activeSection === 'knowledge' && (
            <KnowledgeRagPanel
              ragEnabled={props.ragEnabled}
              onToggleRag={props.onToggleRag}
              activeProfile={props.businessProfile}
              onSelectPresetProfile={props.onSelectPresetProfile}
              onUpdateDocument={props.onUpdateBusinessDoc}
              onTrainHotel={props.onTrainHotel}
              onIndexEmbeddings={props.onIndexEmbeddings}
              isIndexing={props.isIndexingEmbeddings}
              hasVectorEmbeddings={props.businessProfile.chunks.some(
                (c) => c.embedding && c.embedding.length > 0
              )}
              lastRetrieved={props.lastRetrieved}
            />
          )}

          {props.activeSection === 'a2f' && (
            <Audio2FacePanel
              pythonServerUrl={props.pythonServerUrl}
              onChangePythonUrl={props.onChangePythonUrl}
              usePythonPipeline={props.usePythonPipeline}
              onToggleUsePython={props.onToggleUsePython}
              pythonStatus={props.pythonStatus}
              isConnectingPython={props.isConnectingPython}
              onConnectAndSyncPython={props.onConnectAndSyncPython}
              onDisconnectPython={props.onDisconnectPython}
              arkitFrame={props.arkitTelemetry}
              a2fLastMode={props.a2fLastMode}
              hotelName={props.businessProfile.companyName}
              avatarMode={props.avatarMode}
              onChangeAvatarMode={props.onChangeAvatarMode}
              selectedReceptionistId={props.selectedReceptionistId}
              onSelectReceptionist={props.onSelectReceptionist}
              portraitImageUrl={props.portraitImageUrl}
              portraitLandmarks={props.portraitLandmarks}
              portraitStripBg={props.portraitStripBg}
              isDetectingPortrait={props.isDetectingPortrait}
              onUploadPortraitFile={props.onUploadPortraitFile}
              onChangePortraitLandmarks={props.onChangePortraitLandmarks}
              onAutoDetectPortrait={props.onAutoDetectPortrait}
              onTogglePortraitStripBg={props.onTogglePortraitStripBg}
              onResetPortrait={props.onResetPortrait}
              customAvatarName={props.customAvatarName}
              customAvatarMorphCount={props.customAvatarMorphCount}
              customAvatarError={props.customAvatarError}
              onUploadChatAvatarFiles={props.onUploadChatAvatarFiles}
              onClearChatAvatarGlb={props.onClearChatAvatarGlb}
            />
          )}

          {props.activeSection === 'personality' && (
            <PersonalityPanel
              traits={props.personality}
              onChange={props.onChangePersonality}
              onReset={props.onResetPersonality}
            />
          )}

          {props.activeSection === 'voice' && (
            <OfflineVoicePanel
              processingMode={props.processingMode}
              onChangeProcessingMode={props.onChangeProcessingMode}
              voiceEngine={props.voiceEngine}
              onChangeVoiceEngine={props.onChangeVoiceEngine}
              voiceGender={props.voiceGender}
              onChangeVoiceGender={props.onChangeVoiceGender}
              voiceName={props.voiceName}
              onChangeVoiceName={props.onChangeVoiceName}
              localVoiceUri={props.localVoiceUri}
              onChangeLocalVoiceUri={props.onChangeLocalVoiceUri}
              receptionistName={props.personality.companionName || (props.voiceGender === 'male' ? 'Julian' : 'Elena')}
              onPreviewVoice={props.onPreviewVoice}
              speechRecognitionMode={props.speechRecognitionMode}
              isMicActive={props.isMicActive}
              onStartMic={props.onStartMic}
              trainedCommands={props.trainedCommands}
              onTrainCommand={props.onTrainCommand}
              onDeleteCommand={props.onDeleteCommand}
              lastMatchedCommand={props.lastMatchedCommand}
              localStats={props.localStats}
              onExportLocalData={props.onExportLocalData}
              onClearLocalData={props.onClearLocalData}
            />
          )}

          {props.activeSection === 'telemetry' && (
            <div className="flex flex-col divide-y divide-[#1E2636] overflow-y-auto h-full">
              <div className="min-h-[380px]">
                <EmotionTrackerPanel
                  currentEmotion={props.currentEmotion}
                  history={props.emotionHistory}
                  prosody={props.prosody}
                  isMicActive={props.isMicActive}
                  onLogManualCheckIn={props.onLogManualMood}
                />
              </div>
              <div className="min-h-[360px]">
                <HardwarePipelinePanel
                  pipelineStage={props.pipelineStage}
                  timings={props.timings}
                  servoFrame={props.servoFrame}
                  continuousLoop={props.continuousLoop}
                  onToggleContinuousLoop={props.onToggleContinuousLoop}
                  serialSupported={props.serialSupported}
                  serialConnected={props.serialConnected}
                  serialError={props.serialError}
                  onConnectSerial={props.onConnectSerial}
                  onDisconnectSerial={props.onDisconnectSerial}
                />
              </div>
            </div>
          )}

          {props.activeSection === 'security' && (
            <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
              <div className="pb-5 border-b border-[#1E2636]">
                <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-100 mb-1.5">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  <span>Separate Customer Desk & Staff Portal URLs</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  Customers opening the root URL only see the AI Receptionist. Keep the Staff Back-Office URL on staff tablets or desktop computers.
                </p>

                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#07090E] border border-[#1E2636] rounded">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200">
                        Customer Receptionist Screen
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {customerUrl}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyUrl('customer', customerUrl)}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#111622] hover:bg-[#171E2E] border border-[#1E2636] text-slate-200 rounded"
                      >
                        {copiedLink === 'customer' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedLink === 'customer' ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={props.onExitToCustomerDesk}
                        className="px-3 py-1.5 text-xs font-medium bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400"
                      >
                        Open
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#07090E] border border-[#1E2636] rounded">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200">
                        Staff Back-Office URL
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {adminUrl}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyUrl('admin', adminUrl)}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#111622] hover:bg-[#171E2E] border border-[#1E2636] text-slate-200 rounded shrink-0"
                    >
                      {copiedLink === 'admin' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedLink === 'admin' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveSecurity} className="pb-5 border-b border-[#1E2636] flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-100">
                    <Lock className="w-4 h-4 text-cyan-400" />
                    <span>Lobby Tablet PIN Protection</span>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pinEnabledDraft}
                      onChange={(e) => setPinEnabledDraft(e.target.checked)}
                      className="accent-cyan-500"
                    />
                    <span>Require PIN for Staff Portal</span>
                  </label>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  When enabled, tapping the discreet Staff button on the customer screen prompts for this PIN before opening bookings or hotel settings.
                </p>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={pinDraft}
                    onChange={(e) => setPinDraft(e.target.value)}
                    placeholder="Staff PIN (e.g. 1234)"
                    className="px-3 py-2 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded transition-colors"
                  >
                    Save Security Settings
                  </button>
                  {savedSecurityNotice && (
                    <span className="text-xs text-emerald-400">Saved</span>
                  )}
                </div>
              </form>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Reset Guest Conversation Screen
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Clears visible dialogue on the customer screen without removing hotel bookings or training.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={props.onClearGuestScreen}
                  className="px-3.5 py-2 text-xs bg-[#111622] hover:bg-[#171E2E] border border-[#1E2636] text-slate-200 rounded shrink-0"
                >
                  Clear Screen
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Staff Live Receptionist Test & Preview */}
        <aside className="lg:col-span-5 flex flex-col gap-4">
          <ThreeHumanAvatarStage
            receptionistName={props.personality.companionName || (props.voiceGender === 'male' ? 'Julian' : 'Elena')}
            companyName={props.businessProfile.companyName}
            receptionistTitle={props.businessProfile.receptionistTitle}
            emotionTag={props.emotionTag}
            expressionIntensity={props.expressionIntensity ?? 0.85}
            pipelineStage={props.pipelineStage}
            isListening={props.isMicActive}
            isThinking={props.isThinking}
            isSpeaking={props.isSpeaking}
            visemeTimeline={props.visemeTimeline}
            speechDurationMs={props.speechDurationMs}
            speechStartedAt={props.speechStartedAt}
            liveAudioJawOpen={props.liveAudioJawOpen ?? 0}
            isAudioDriven={props.isAudioDriven ?? false}
            externalArkitFrame={props.externalArkitFrame}
            avatarMode={props.avatarMode}
            receptionistPreset={props.receptionistPreset}
            portraitImageUrl={props.portraitImageUrl}
            portraitLandmarks={props.portraitLandmarks}
            portraitStripBg={props.portraitStripBg}
            isHydratingPortrait={props.isHydratingPortrait}
            customAvatarFiles={props.customAvatarFiles}
            onAvatarModelLoaded={props.onAvatarModelLoaded}
            onAvatarModelError={props.onAvatarModelError}
            onTapAvatar={props.onTapAvatar}
          />

          <div className="bg-[#0B0E17] border border-[#1E2636] rounded-lg p-4 flex flex-col gap-3">
            <ReceptionistSelector
              selectedId={props.selectedReceptionistId}
              avatarMode={props.avatarMode}
              onSelect={props.onSelectReceptionist}
              compact
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-200">
                Test Sandbox ·{' '}
                <span className="text-cyan-300">
                  {props.personality.companionName || (props.voiceGender === 'male' ? 'Julian' : 'Elena')}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-[#07090E] border border-[#1E2636] rounded p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => props.onChangeVoiceGender('female')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      props.voiceGender === 'female'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Woman
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onChangeVoiceGender('male')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      props.voiceGender === 'male'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Man
                  </button>
                </div>
                <select
                  aria-label="Test Voice"
                  value={props.voiceName}
                  onChange={(e) => props.onChangeVoiceName(e.target.value)}
                  className="bg-[#07090E] border border-[#1E2636] text-slate-200 rounded px-2 py-1 text-xs"
                >
                  {PREBUILT_VOICES.filter((v) => v.gender === props.voiceGender).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                  {!PREBUILT_VOICES.some(
                    (v) => v.gender === props.voiceGender && v.id.toLowerCase() === props.voiceName.toLowerCase()
                  ) && (
                    <option value={props.voiceName}>{props.voiceName}</option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => props.onChangeSection('voice')}
                  className="px-2 py-1 bg-[#07090E] border border-[#1E2636] rounded text-[11px] text-cyan-300 hover:border-cyan-500/40"
                >
                  All Voices
                </button>
                <label className="flex items-center gap-1.5 text-slate-400">
                  <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  <select
                    aria-label="Test Language"
                    value={props.targetLanguage}
                    onChange={(e) => props.onChangeTargetLanguage(e.target.value)}
                    className="bg-[#07090E] border border-[#1E2636] text-slate-200 rounded px-2 py-1 text-xs"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={props.onToggleAutoSpeak}
                  className="px-2 py-1 bg-[#07090E] border border-[#1E2636] rounded text-slate-300 hover:text-cyan-300"
                >
                  {props.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!testInput.trim()) return;
                void props.onSendTestMessage(testInput);
                setTestInput('');
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={props.isMicActive ? props.onStopMic : props.onStartMic}
                className={`p-2 rounded border transition-colors shrink-0 ${
                  props.isMicActive
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                    : 'bg-[#07090E] border-[#1E2636] text-cyan-400 hover:border-cyan-500/40'
                }`}
                aria-label={props.isMicActive ? 'Stop test mic' : 'Start test mic'}
              >
                {props.isMicActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                placeholder="Test receptionist reply or booking..."
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={!testInput.trim() || props.isThinking}
                className="px-3.5 py-2 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 rounded shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </aside>
      </main>
    </div>
  );
};
