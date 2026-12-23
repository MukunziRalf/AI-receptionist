import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PERSONALITY_PRESETS,
  PREBUILT_VOICES,
  SUPPORTED_LANGUAGES,
  type AvatarMode,
  type CompanionMessage,
  type EmotionReading,
  type HotelReservation,
  type MovementCue,
  type PersonalityTraits,
  type PipelineStage,
  type PipelineTimings,
  type ProcessingMode,
  type ProsodyMetrics,
  type RobotExpression,
  type ServoFrame,
  type TrainedVoiceCommand,
  type UserEmotion,
  type VoiceGender,
  type VoiceOutputEngine,
} from './types/companion';
import {
  analyzeProsodyEmotionLocal,
  analyzeTextEmotionLocal,
  mapEmotionToRobotReaction,
} from './utils/emotionAnalyzer';
import {
  generateLocalOfflineReply,
  generateLocalRagReply,
} from './utils/localCompanionBrain';
import {
  matchOfflineCommand,
  speakLocally,
  startLocalMicrophonePipeline,
  startSpeechRecognition,
  type LocalAudioPipeline,
  type SpeechRecognitionHandle,
} from './utils/offlineVoiceEngine';
import {
  computeServoKinematics,
  HardwareServoController,
} from './utils/servoController';
import {
  BUSINESS_PROFILES,
  chunkKnowledgeText,
  compileHotelTrainingDocument,
  createHotelReservationRecord,
  DEFAULT_HOTEL_ROOMS,
  DEFAULT_HOTEL_TRAINING,
  retrieveChunksLocal,
  type BusinessProfile,
  type HotelTrainingFields,
  type RetrievedChunk,
} from './utils/ragKnowledgeBase';
import {
  mapSetExpressionToTag,
  parseAndStripEmotionTag,
  sampleVisemeAtProgress,
  textToVisemeTimeline,
  type ReceptionistEmotionTag,
  type VisemeCode,
} from './utils/visemeEngine';
import {
  visemeAndEmotionToArkit,
  type ArkitBlendshapeFrame,
} from './utils/arkitBlendshapes';
import type { PythonBackendHealth } from './components/Audio2FacePanel';
import { CustomerDeskView } from './components/CustomerDeskView';
import { playReservationChime } from './components/ReservationNotificationToast';
import { StaffAdminConsole, type StaffSection } from './components/StaffAdminConsole';
import { StaffPinModal } from './components/StaffPinModal';
import { GeminiLiveClient } from './utils/geminiLiveClient';
import {
  getReceptionistPreset,
  STANDARD_PORTRAIT_LANDMARKS,
  type PortraitLandmarks,
  type ReceptionistPresetId,
} from './utils/portraitAnimator';
import {
  clearCustomPortrait,
  loadCustomPortrait,
  saveCustomPortrait,
} from './utils/portraitStorage';

const STORAGE_KEYS = {
  personality: 'lumen_companion_personality_v1',
  messages: 'lumen_companion_messages_v1',
  emotions: 'lumen_companion_emotions_v1',
  commands: 'lumen_companion_voice_commands_v1',
  settings: 'lumen_companion_settings_v1',
  business: 'lumen_companion_business_rag_v1',
  reservations: 'lumen_hotel_reservations_v1',
  security: 'lumen_staff_security_v1',
  portrait: 'lumen_portrait_avatar_v1',
};

const DEFAULT_PERSONALITY: PersonalityTraits = {
  companionName: 'Elena',
  ...PERSONALITY_PRESETS[0].traits,
  customDirective: '',
};

const DEFAULT_PROSODY: ProsodyMetrics = {
  volumeDb: -60,
  rms: 0,
  pitchHz: 0,
  pitchVariance: 0,
  spectralCentroid: 0,
  cadenceHz: 0,
  speaking: false,
};

const GENERAL_PROMPTS = [
  { label: 'Ask in English', text: 'What makes a great guest welcome?' },
  { label: 'Pregunta en Español', text: '¿Cómo puedes ayudarme hoy?' },
  { label: 'Demander en Français', text: 'Quels services recommandez-vous aujourd’hui ?' },
  { label: '日本語で質問', text: 'こんにちは！案内をお願いできますか？' },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [viewMode, setViewMode] = useState<'customer' | 'admin'>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
      ? 'admin'
      : 'customer'
  );
  const [staffSection, setStaffSection] = useState<StaffSection>('bookings');
  const savedSecurity = loadJson<{ pinEnabled: boolean; pinCode: string }>(
    STORAGE_KEYS.security,
    { pinEnabled: false, pinCode: '1234' }
  );
  const [staffPinEnabled, setStaffPinEnabled] = useState<boolean>(savedSecurity.pinEnabled);
  const [staffPinCode, setStaffPinCode] = useState<string>(savedSecurity.pinCode || '1234');
  const [staffUnlocked, setStaffUnlocked] = useState<boolean>(!savedSecurity.pinEnabled);
  const [showPinModal, setShowPinModal] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/admin') &&
    savedSecurity.pinEnabled
  );

  const [personality, setPersonality] = useState<PersonalityTraits>(() => {
    const loaded = loadJson<PersonalityTraits>(STORAGE_KEYS.personality, DEFAULT_PERSONALITY);
    // Sanitize any legacy persona values so deprecated personas never render
    if (
      loaded.presetId === 'professor' ||
      /dux|prof/i.test(loaded.companionName)
    ) {
      return DEFAULT_PERSONALITY;
    }
    return loaded;
  });

  const [messages, setMessages] = useState<CompanionMessage[]>(() =>
    loadJson(STORAGE_KEYS.messages, [
      {
        id: 'welcome-1',
        role: 'companion',
        text: 'Welcome to Aurora Grand Hotel! I am Elena, your AI receptionist. How may I help you today?',
        languageCode: 'en',
        timestamp: Date.now(),
        expression: 'happy',
        movement: 'nod',
        processingSource: 'local_offline',
      },
    ])
  );

  const [emotionHistory, setEmotionHistory] = useState<EmotionReading[]>(() =>
    loadJson(STORAGE_KEYS.emotions, [
      {
        id: 'init-emo',
        timestamp: Date.now(),
        emotion: 'calm',
        confidence: 0.78,
        valence: 0.42,
        arousal: 0.35,
        source: 'local_nlu',
        note: 'Initial welcoming front-desk state.',
      },
    ])
  );

  const [trainedCommands, setTrainedCommands] = useState<TrainedVoiceCommand[]>(() =>
    loadJson(STORAGE_KEYS.commands, [])
  );

  const savedSettings = loadJson<{
    targetLanguage: string;
    processingMode: ProcessingMode;
    voiceEngine: VoiceOutputEngine;
    voiceGender?: VoiceGender;
    voiceName?: string;
    localVoiceUri?: string;
    autoSpeak: boolean;
    ragEnabled?: boolean;
  }>(STORAGE_KEYS.settings, {
    targetLanguage: 'auto',
    processingMode: 'hybrid',
    voiceEngine: 'cloud',
    voiceGender: 'female',
    voiceName: 'Kore',
    localVoiceUri: 'auto',
    autoSpeak: true,
    ragEnabled: true,
  });

  const [targetLanguage, setTargetLanguage] = useState<string>(savedSettings.targetLanguage);
  const [processingMode, setProcessingMode] = useState<ProcessingMode>(savedSettings.processingMode);
  const [voiceEngine, setVoiceEngine] = useState<VoiceOutputEngine>(savedSettings.voiceEngine);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(savedSettings.voiceGender || 'female');
  const [voiceName, setVoiceName] = useState<string>(savedSettings.voiceName || 'Kore');
  const [localVoiceUri, setLocalVoiceUri] = useState<string>(savedSettings.localVoiceUri || 'auto');
  const [autoSpeak, setAutoSpeak] = useState<boolean>(savedSettings.autoSpeak);
  const [ragEnabled, setRagEnabled] = useState<boolean>(savedSettings.ragEnabled ?? true);

  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(() => {
    const fallbackBase = BUSINESS_PROFILES[0];
    const stored = loadJson<BusinessProfile | null>(STORAGE_KEYS.business, null);
    if (!stored || stored.id === 'nexus-hq') {
      return {
        ...fallbackBase,
        chunks: chunkKnowledgeText(fallbackBase.rawDocument),
      };
    }
    return {
      ...stored,
      hotelTraining: stored.hotelTraining || {
        ...DEFAULT_HOTEL_TRAINING,
        hotelName: stored.companyName,
      },
    };
  });

  const [reservations, setReservations] = useState<HotelReservation[]>(() =>
    loadJson<HotelReservation[]>(STORAGE_KEYS.reservations, [])
  );
  const [latestBooking, setLatestBooking] = useState<HotelReservation | null>(null);

  const [lastRetrieved, setLastRetrieved] = useState<RetrievedChunk[]>([]);
  const [isIndexingEmbeddings, setIsIndexingEmbeddings] = useState(false);

  const [expression, setExpression] = useState<RobotExpression>('happy');
  const [emotionTag, setEmotionTag] = useState<ReceptionistEmotionTag>('SMILE');
  const [expressionIntensity, setExpressionIntensity] = useState<number>(0.85);
  const [visemeTimeline, setVisemeTimeline] = useState<VisemeCode[]>(['REST']);
  const [speechDurationMs, setSpeechDurationMs] = useState<number>(2200);
  const [speechStartedAt, setSpeechStartedAt] = useState<number>(0);

  const [movement, setMovement] = useState<MovementCue>('idle');
  const [inputText, setInputText] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [speechRecognitionMode, setSpeechRecognitionMode] = useState<
    'on_device' | 'browser_speech' | 'acoustic_only' | 'idle'
  >('idle');
  const [prosody, setProsody] = useState<ProsodyMetrics>(DEFAULT_PROSODY);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastMatchedCommand, setLastMatchedCommand] = useState<string | null>(null);

  const [pipelineStage, setPipelineStage] = useState<PipelineStage>('idle');
  const [timings, setTimings] = useState<PipelineTimings>({
    sttLastMs: null,
    llmLastMs: null,
    ttsLastMs: null,
  });
  const [continuousLoop, setContinuousLoop] = useState<boolean>(true);
  const [servoFrame, setServoFrame] = useState<ServoFrame>({
    yawDeg: 0,
    pitchDeg: 0,
    jawPct: 0,
    browDeg: 0,
    timestamp: Date.now(),
  });
  const [serialConnected, setSerialConnected] = useState<boolean>(false);
  const [serialError, setSerialError] = useState<string | null>(null);

  // Custom Python + NVIDIA Audio2Face + MetaHuman LiveLink bridge state
  const [pythonServerUrl, setPythonServerUrl] = useState<string>('http://localhost:8000');
  const [usePythonPipeline, setUsePythonPipeline] = useState<boolean>(false);
  const [isConnectingPython, setIsConnectingPython] = useState<boolean>(false);
  const [pythonStatus, setPythonStatus] = useState<PythonBackendHealth>({
    connected: false,
    error: null,
  });
  const [externalArkitFrame, setExternalArkitFrame] = useState<Record<string, number> | null>(null);
  const [a2fLastMode, setA2fLastMode] = useState<string | null>(null);
  const [arkitTelemetry, setArkitTelemetry] = useState<ArkitBlendshapeFrame>(() =>
    visemeAndEmotionToArkit({ jawOpen: 0, mouthWidth: 1 }, 'SMILE', false, 0)
  );
  const pythonWsRef = useRef<WebSocket | null>(null);

  // Animated Portrait & Hyper3D ChatAvatar (.glb / .gltf / .fbx / .zip) state
  const savedPortrait = loadJson<{
    avatarMode?: AvatarMode;
    receptionistId?: ReceptionistPresetId;
    portraitImageUrl?: string | null;
    portraitLandmarks?: PortraitLandmarks;
    portraitStripBg?: boolean;
  }>(STORAGE_KEYS.portrait, {});
  const [avatarMode, setAvatarMode] = useState<AvatarMode>(() =>
    savedPortrait.avatarMode && savedPortrait.avatarMode !== 'custom_glb'
      ? savedPortrait.avatarMode
      : 'studio_portrait'
  );
  const [selectedReceptionistId, setSelectedReceptionistId] = useState<ReceptionistPresetId>(() =>
    getReceptionistPreset(savedPortrait.receptionistId).id
  );
  const activeReceptionistPreset = getReceptionistPreset(selectedReceptionistId);
  const [portraitImageUrl, setPortraitImageUrl] = useState<string | null>(
    savedPortrait.portraitImageUrl ?? null
  );
  const [portraitLandmarks, setPortraitLandmarks] = useState<PortraitLandmarks>(
    savedPortrait.portraitLandmarks ?? STANDARD_PORTRAIT_LANDMARKS
  );
  const [portraitStripBg, setPortraitStripBg] = useState<boolean>(
    savedPortrait.portraitStripBg ?? true
  );
  const [isHydratingPortrait, setIsHydratingPortrait] = useState<boolean>(() =>
    Boolean(savedPortrait.avatarMode === 'custom_portrait' && !savedPortrait.portraitImageUrl)
  );
  const [isDetectingPortrait, setIsDetectingPortrait] = useState<boolean>(false);
  const [liveAudioJawOpen, setLiveAudioJawOpen] = useState<number>(0);
  const [isAudioDriven, setIsAudioDriven] = useState<boolean>(false);

  const [customAvatarFiles, setCustomAvatarFiles] = useState<File[] | null>(null);
  const [customAvatarName, setCustomAvatarName] = useState<string | null>(null);
  const [customAvatarMorphCount, setCustomAvatarMorphCount] = useState<number>(0);
  const [customAvatarError, setCustomAvatarError] = useState<string | null>(null);

  const micPipelineRef = useRef<LocalAudioPipeline | null>(null);
  const speechHandleRef = useRef<SpeechRecognitionHandle | null>(null);
  const geminiLiveRef = useRef<GeminiLiveClient | null>(null);
  const liveInputBufferRef = useRef<string>('');
  const liveReplyIdRef = useRef<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ttsRafRef = useRef<number>(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsCooldownUntilRef = useRef<number>(0);
  const ttsSessionPinnedLocalRef = useRef<boolean>(false);
  const chatCooldownUntilRef = useRef<number>(0);
  const lastForegroundVoiceAtRef = useRef<number>(0);
  const foregroundSamplesSeenRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const isThinkingRef = useRef<boolean>(false);
  const lastTtsEndedAtRef = useRef<number>(0);
  const chatAbortRef = useRef<AbortController | null>(null);
  const namesByGenderRef = useRef<{ female: string; male: string }>({
    female:
      voiceGender === 'female' &&
      personality.companionName &&
      personality.companionName.trim().toLowerCase() !== 'julian'
        ? personality.companionName
        : 'Elena',
    male:
      voiceGender === 'male' &&
      personality.companionName &&
      personality.companionName.trim().toLowerCase() !== 'elena'
        ? personality.companionName
        : 'Julian',
  });
  const lastProsodyReadingAt = useRef<number>(0);
  const servoControllerRef = useRef<HardwareServoController>(new HardwareServoController());
  const speechTurnStartedAt = useRef<number>(Date.now());

  const currentEmotion = emotionHistory[emotionHistory.length - 1] || {
    id: 'fallback',
    timestamp: Date.now(),
    emotion: 'neutral' as UserEmotion,
    confidence: 0.6,
    valence: 0.1,
    arousal: 0.4,
    source: 'local_nlu' as const,
    note: 'Awaiting guest input.',
  };

  const activeHotelRooms = businessProfile.hotelTraining?.rooms || DEFAULT_HOTEL_ROOMS;

  // Persist locally in localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.personality, JSON.stringify(personality));
  }, [personality]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.messages, JSON.stringify(messages.slice(-80)));
  }, [messages]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.emotions, JSON.stringify(emotionHistory.slice(-60)));
  }, [emotionHistory]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.commands, JSON.stringify(trainedCommands));
  }, [trainedCommands]);

  useEffect(() => {
    const nextSettings = {
      targetLanguage,
      processingMode,
      voiceEngine,
      voiceGender,
      voiceName,
      localVoiceUri,
      autoSpeak,
      ragEnabled,
    };
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(nextSettings));
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('ai_receptionist_reservations');
        ch.postMessage({
          type: 'settings_updated',
          settings: nextSettings,
          companionName: personality.companionName,
          receptionistId: selectedReceptionistId,
          avatarMode: avatarMode === 'custom_glb' ? 'studio_portrait' : avatarMode,
        });
        ch.close();
      }
    } catch {
      // BroadcastChannel optional
    }
  }, [targetLanguage, processingMode, voiceEngine, voiceGender, voiceName, localVoiceUri, autoSpeak, ragEnabled, personality.companionName, selectedReceptionistId, avatarMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.business, JSON.stringify(businessProfile));
  }, [businessProfile]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reservations, JSON.stringify(reservations));
  }, [reservations]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      if ('BroadcastChannel' in window) {
        channel = new BroadcastChannel('ai_receptionist_reservations');
        channel.onmessage = (
          evt: MessageEvent<{
            type?: string;
            booking?: HotelReservation;
            settings?: {
              targetLanguage?: string;
              processingMode?: ProcessingMode;
              voiceEngine?: VoiceOutputEngine;
              voiceGender?: VoiceGender;
              voiceName?: string;
              localVoiceUri?: string;
              autoSpeak?: boolean;
              ragEnabled?: boolean;
            };
            companionName?: string;
            receptionistId?: ReceptionistPresetId;
            avatarMode?: AvatarMode;
          }>
        ) => {
          if (evt.data?.type === 'reservation_finalized' && evt.data.booking) {
            const incoming = evt.data.booking;
            setReservations((prev) =>
              prev.some((r) => r.id === incoming.id) ? prev : [incoming, ...prev]
            );
            setLatestBooking(incoming);
            playReservationChime();
          } else if (evt.data?.type === 'settings_updated' && evt.data.settings) {
            const s = evt.data.settings;
            if (s.voiceGender) setVoiceGender(s.voiceGender);
            if (s.voiceName) setVoiceName(s.voiceName);
            if (typeof s.localVoiceUri === 'string') setLocalVoiceUri(s.localVoiceUri);
            if (s.voiceEngine) setVoiceEngine(s.voiceEngine);
            if (s.processingMode) setProcessingMode(s.processingMode);
            if (s.targetLanguage) setTargetLanguage(s.targetLanguage);
            if (typeof s.autoSpeak === 'boolean') setAutoSpeak(s.autoSpeak);
            if (evt.data.receptionistId) {
              setSelectedReceptionistId(getReceptionistPreset(evt.data.receptionistId).id);
            }
            if (evt.data.avatarMode && evt.data.avatarMode !== 'custom_glb') {
              setAvatarMode(evt.data.avatarMode);
            }
            if (evt.data.companionName) {
              setPersonality((prev) =>
                prev.companionName === evt.data.companionName
                  ? prev
                  : { ...prev, companionName: evt.data.companionName! }
              );
            }
          }
        };
      }
    } catch {
      // BroadcastChannel optional
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.reservations && e.newValue) {
        try {
          const next = JSON.parse(e.newValue) as HotelReservation[];
          if (Array.isArray(next)) {
            setReservations((prev) => {
              const newest = next.find((item) => !prev.some((p) => p.id === item.id));
              if (newest) {
                setLatestBooking(newest);
                playReservationChime();
              }
              return next;
            });
          }
        } catch {
          // Ignore malformed storage payload
        }
      } else if (e.key === STORAGE_KEYS.settings && e.newValue) {
        try {
          const s = JSON.parse(e.newValue) as {
            targetLanguage?: string;
            processingMode?: ProcessingMode;
            voiceEngine?: VoiceOutputEngine;
            voiceGender?: VoiceGender;
            voiceName?: string;
            localVoiceUri?: string;
            autoSpeak?: boolean;
          };
          if (s.voiceGender) setVoiceGender(s.voiceGender);
          if (s.voiceName) setVoiceName(s.voiceName);
          if (typeof s.localVoiceUri === 'string') setLocalVoiceUri(s.localVoiceUri);
          if (s.voiceEngine) setVoiceEngine(s.voiceEngine);
          if (s.processingMode) setProcessingMode(s.processingMode);
          if (s.targetLanguage) setTargetLanguage(s.targetLanguage);
          if (typeof s.autoSpeak === 'boolean') setAutoSpeak(s.autoSpeak);
        } catch {
          // Ignore malformed storage payload
        }
      } else if (e.key === STORAGE_KEYS.personality && e.newValue) {
        try {
          const p = JSON.parse(e.newValue) as PersonalityTraits;
          if (p && typeof p.companionName === 'string') {
            setPersonality(p);
          }
        } catch {
          // Ignore malformed storage payload
        }
      } else if (e.key === STORAGE_KEYS.portrait && e.newValue) {
        try {
          const p = JSON.parse(e.newValue) as {
            avatarMode?: AvatarMode;
            receptionistId?: ReceptionistPresetId;
          };
          if (p.receptionistId) {
            setSelectedReceptionistId(getReceptionistPreset(p.receptionistId).id);
          }
          if (p.avatarMode && p.avatarMode !== 'custom_glb') {
            setAvatarMode(p.avatarMode);
          }
        } catch {
          // Ignore malformed storage payload
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.security,
      JSON.stringify({ pinEnabled: staffPinEnabled, pinCode: staffPinCode })
    );
  }, [staffPinEnabled, staffPinCode]);

  // Hydrate uploaded portrait from IndexedDB on startup so custom avatars survive reloads
  useEffect(() => {
    let active = true;
    loadCustomPortrait()
      .then((stored) => {
        if (!active) return;
        if (stored && !portraitImageUrl) {
          setPortraitImageUrl(stored);
        }
      })
      .finally(() => {
        if (active) setIsHydratingPortrait(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      // Keep localStorage payload compact; full uploaded portrait lives in IndexedDB
      const compactPreview =
        portraitImageUrl && portraitImageUrl.startsWith('data:') && portraitImageUrl.length < 450_000
          ? portraitImageUrl
          : null;
      localStorage.setItem(
        STORAGE_KEYS.portrait,
        JSON.stringify({
          avatarMode: avatarMode === 'custom_glb' ? 'studio_portrait' : avatarMode,
          receptionistId: selectedReceptionistId,
          portraitImageUrl: compactPreview,
          portraitLandmarks,
          portraitStripBg,
        })
      );
    } catch {
      // IndexedDB still preserves the portrait even when localStorage is full
    }
  }, [avatarMode, selectedReceptionistId, portraitImageUrl, portraitLandmarks, portraitStripBg]);

  // Sync browser back/forward navigation between / (Customer) and /admin (Staff)
  useEffect(() => {
    const onPopState = () => {
      const nextIsAdmin = window.location.pathname.startsWith('/admin');
      if (nextIsAdmin) {
        if (staffPinEnabled && !staffUnlocked) {
          setShowPinModal(true);
        } else {
          setViewMode('admin');
        }
      } else {
        setViewMode('customer');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [staffPinEnabled, staffUnlocked]);

  // Reset transient movement back to gentle idle after cue completes
  const triggerMovement = useCallback((cue: MovementCue) => {
    setMovement(cue);
    if (cue !== 'idle') {
      window.setTimeout(() => {
        setMovement((prev) => (prev === cue ? 'idle' : prev));
      }, 1700);
    }
  }, []);

  // Live 25Hz Kinematic + ARKit Blendshape Telemetry Loop
  useEffect(() => {
    let phase = 0;
    const interval = window.setInterval(() => {
      phase += 0.16;
      const frame = computeServoKinematics(
        expression,
        movement,
        isSpeaking,
        phase,
        personality.expressiveness
      );
      setServoFrame(frame);
      if (servoControllerRef.current.isConnected()) {
        void servoControllerRef.current.sendFrame(frame);
      }

      if (externalArkitFrame) {
        setArkitTelemetry({
          JawOpen: externalArkitFrame.JawOpen ?? 0,
          MouthFunnel: externalArkitFrame.MouthFunnel ?? 0,
          MouthPucker: externalArkitFrame.MouthPucker ?? 0,
          MouthSmileLeft: externalArkitFrame.MouthSmileLeft ?? 0,
          MouthSmileRight: externalArkitFrame.MouthSmileRight ?? 0,
          MouthFrownLeft: externalArkitFrame.MouthFrownLeft ?? 0,
          MouthFrownRight: externalArkitFrame.MouthFrownRight ?? 0,
          BrowInnerUp: externalArkitFrame.BrowInnerUp ?? 0,
          BrowOuterUpLeft: externalArkitFrame.BrowOuterUpLeft ?? 0,
          CheekSquintLeft: externalArkitFrame.CheekSquintLeft ?? 0,
          EyeBlinkLeft: externalArkitFrame.EyeBlinkLeft ?? 0,
          EyeBlinkRight: externalArkitFrame.EyeBlinkRight ?? 0,
        });
      } else {
        const elapsedSpeech = Date.now() - speechStartedAt;
        const progress01 =
          speechDurationMs > 0 ? (elapsedSpeech % speechDurationMs) / speechDurationMs : 0;
        const viseme = sampleVisemeAtProgress(visemeTimeline, progress01, isSpeaking);
        const blink = (phase % 14) > 13.6 ? 0.95 : 0;
        setArkitTelemetry(
          visemeAndEmotionToArkit(
            viseme,
            emotionTag,
            isSpeaking,
            blink,
            expressionIntensity
          )
        );
      }
    }, 40);
    return () => window.clearInterval(interval);
  }, [
    expression,
    movement,
    isSpeaking,
    personality.expressiveness,
    externalArkitFrame,
    speechStartedAt,
    speechDurationMs,
    visemeTimeline,
    emotionTag,
    expressionIntensity,
  ]);

  // Clean up Python Audio2Face WebSocket and TTS playback on unmount
  useEffect(() => {
    return () => {
      pythonWsRef.current?.close();
      ttsAbortRef.current?.abort();
      if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
      try {
        ttsSourceRef.current?.stop();
      } catch {
        // Ignore already stopped source
      }
      if (ttsCtxRef.current && ttsCtxRef.current.state !== 'closed') {
        void ttsCtxRef.current.close();
      }
    };
  }, []);

  const stopActiveTtsPlayback = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsRafRef.current) {
      cancelAnimationFrame(ttsRafRef.current);
      ttsRafRef.current = 0;
    }
    if (ttsSourceRef.current) {
      try {
        ttsSourceRef.current.onended = null;
        ttsSourceRef.current.stop();
        ttsSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped source
      }
      ttsSourceRef.current = null;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.onplaying = null;
      audioPlayerRef.current.onended = null;
      audioPlayerRef.current.onerror = null;
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    geminiLiveRef.current?.interruptPlayback();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setLiveAudioJawOpen(0);
    setIsAudioDriven(false);
    if (isSpeakingRef.current) {
      lastTtsEndedAtRef.current = Date.now();
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    if (isSpeakingRef.current && !isSpeaking) {
      lastTtsEndedAtRef.current = Date.now();
    }
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isThinkingRef.current = isThinking;
  }, [isThinking]);

  const speakResponse = useCallback(
    async (
      text: string,
      langCode: string,
      voiceOverride?: { voiceName?: string; voiceGender?: VoiceGender; localVoiceUri?: string }
    ) => {
      stopActiveTtsPlayback();
      const activeVoiceName = voiceOverride?.voiceName ?? voiceName;
      const activeVoiceGender = voiceOverride?.voiceGender ?? voiceGender;
      const activeLocalVoiceUri = voiceOverride?.localVoiceUri ?? localVoiceUri;
      const { cleanText } = parseAndStripEmotionTag(text);
      const timeline = textToVisemeTimeline(cleanText);
      const estDuration = Math.max(1100, cleanText.length * 62);
      setVisemeTimeline(timeline);
      setSpeechDurationMs(estDuration);

      if (!autoSpeak) {
        setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
        return;
      }

      const effectiveLangCode = targetLanguage !== 'auto' ? targetLanguage : langCode;
      const langMeta =
        SUPPORTED_LANGUAGES.find((l) => l.code === effectiveLangCode) ||
        SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage) ||
        SUPPORTED_LANGUAGES[1];

      const effectiveEngine =
        processingMode === 'offline' ||
        activeLocalVoiceUri !== 'auto' ||
        ttsSessionPinnedLocalRef.current
          ? 'local'
          : voiceEngine;
      const ttsStart = performance.now();
      setPipelineStage('voice_tts');

      const finishSpeaking = () => {
        if (ttsRafRef.current) {
          cancelAnimationFrame(ttsRafRef.current);
          ttsRafRef.current = 0;
        }
        setLiveAudioJawOpen(0);
        setIsAudioDriven(false);
        setIsSpeaking(false);
        setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
      };

      if (
        (effectiveEngine === 'cloud' || effectiveEngine === 'gemini_live') &&
        Date.now() >= ttsCooldownUntilRef.current
      ) {
        const controller = new AbortController();
        ttsAbortRef.current = controller;
        const timeoutId = window.setTimeout(() => controller.abort(), 1800);
        try {
          const res = await fetch('/api/companion/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              text: cleanText,
              voiceName: activeVoiceName,
              style: `Speak in ${langMeta.name} as a poised ${activeVoiceGender} hotel receptionist with warmth ${personality.warmth}/100`,
            }),
          });
          window.clearTimeout(timeoutId);
          if (res.status === 429) {
            ttsCooldownUntilRef.current = Date.now() + 180_000;
            ttsSessionPinnedLocalRef.current = true;
            throw new Error('Cloud TTS quota reached');
          }
          if (!res.ok) {
            ttsSessionPinnedLocalRef.current = true;
            throw new Error('Cloud TTS unavailable');
          }
          const data = (await res.json()) as { audioBase64?: string };
          if (controller.signal.aborted) return;

          if (data.audioBase64) {
            setTimings((prev) => ({
              ...prev,
              ttsLastMs: Math.round(performance.now() - ttsStart),
            }));

            // Decode and drive lip-sync directly from the real audio waveform so voice & mouth are locked together
            try {
              const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
              if (!ttsCtxRef.current || ttsCtxRef.current.state === 'closed') {
                ttsCtxRef.current = new AudioCtx();
              }
              const ctx = ttsCtxRef.current;
              if (ctx.state === 'suspended') {
                await ctx.resume();
              }
              const binary = atob(data.audioBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
              }
              const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
              if (controller.signal.aborted) return;

              const source = ctx.createBufferSource();
              source.buffer = audioBuffer;
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(analyser);
              analyser.connect(ctx.destination);
              ttsSourceRef.current = source;

              const timeData = new Uint8Array(analyser.fftSize);
              const measureLoop = () => {
                if (ttsSourceRef.current !== source) return;
                analyser.getByteTimeDomainData(timeData);
                let sumSq = 0;
                for (let i = 0; i < timeData.length; i++) {
                  const n = (timeData[i] - 128) / 128;
                  sumSq += n * n;
                }
                const rms = Math.sqrt(sumSq / timeData.length);
                const jawOpen = Math.min(0.95, Math.max(0, (rms - 0.014) * 5.2));
                setLiveAudioJawOpen(jawOpen);
                ttsRafRef.current = requestAnimationFrame(measureLoop);
              };

              setSpeechDurationMs(Math.round(audioBuffer.duration * 1000));
              setSpeechStartedAt(Date.now());
              setPipelineStage('output_servo');
              setIsAudioDriven(true);
              setIsSpeaking(true);
              source.onended = () => {
                if (ttsSourceRef.current === source) {
                  ttsSourceRef.current = null;
                  finishSpeaking();
                }
              };
              source.start(0);
              ttsRafRef.current = requestAnimationFrame(measureLoop);
              return;
            } catch {
              // Fallback to HTMLAudioElement, keeping lips still until audio.onplaying fires
              const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
              audioPlayerRef.current = audio;
              audio.onloadedmetadata = () => {
                if (audio.duration && Number.isFinite(audio.duration)) {
                  setSpeechDurationMs(Math.round(audio.duration * 1000));
                }
              };
              audio.onplaying = () => {
                setSpeechStartedAt(Date.now());
                setPipelineStage('output_servo');
                setIsAudioDriven(false);
                setIsSpeaking(true);
              };
              audio.onended = finishSpeaking;
              audio.onerror = finishSpeaking;
              await audio.play();
              return;
            }
          }
        } catch {
          window.clearTimeout(timeoutId);
          ttsSessionPinnedLocalRef.current = true;
          setLiveAudioJawOpen(0);
          setIsAudioDriven(false);
          setIsSpeaking(false);
        }
      }

      speakLocally(
        cleanText,
        langMeta.speechLocale,
        personality.expressiveness,
        () => {
          setTimings((prev) => ({
            ...prev,
            ttsLastMs: Math.round(performance.now() - ttsStart),
          }));
          setSpeechStartedAt(Date.now());
          setIsAudioDriven(false);
          setIsSpeaking(true);
          setPipelineStage('output_servo');
        },
        finishSpeaking,
        activeVoiceGender,
        activeLocalVoiceUri,
        activeVoiceName
      );
    },
    [
      autoSpeak,
      processingMode,
      voiceEngine,
      voiceGender,
      voiceName,
      localVoiceUri,
      targetLanguage,
      personality.warmth,
      personality.expressiveness,
      isMicActive,
      continuousLoop,
      stopActiveTtsPlayback,
    ]
  );

  const broadcastFinalizedBooking = useCallback((record: HotelReservation) => {
    setLatestBooking(record);
    playReservationChime();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('ai_receptionist_reservations');
        ch.postMessage({ type: 'reservation_finalized', booking: record });
        ch.close();
      }
    } catch {
      // Ignore broadcast errors
    }
  }, []);

  const commitReservationFromDraft = useCallback(
    (
      draft: {
        shouldBook?: boolean;
        guestName?: string;
        roomType?: string;
        checkInDate?: string;
        checkOutDate?: string;
        guests?: number;
        specialRequests?: string;
      },
      bookedVia: 'ai_receptionist' | 'desk_form'
    ): HotelReservation | null => {
      if (
        !draft.shouldBook ||
        !draft.guestName?.trim() ||
        !draft.roomType?.trim() ||
        !draft.checkInDate ||
        !draft.checkOutDate
      ) {
        return null;
      }

      const record = createHotelReservationRecord({
        hotelName: businessProfile.companyName,
        guestName: draft.guestName,
        roomType: draft.roomType,
        checkInDate: draft.checkInDate,
        checkOutDate: draft.checkOutDate,
        guests: draft.guests || 2,
        specialRequests: draft.specialRequests,
        rooms: activeHotelRooms,
        bookedVia,
      });

      setReservations((prev) => [record, ...prev]);
      broadcastFinalizedBooking(record);
      return record;
    },
    [businessProfile.companyName, activeHotelRooms, broadcastFinalizedBooking]
  );

  const commitReservationRef = useRef(commitReservationFromDraft);
  commitReservationRef.current = commitReservationFromDraft;

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      // Immediately interrupt any active speech or in-flight reply when guest asks a question
      stopActiveTtsPlayback();
      chatAbortRef.current?.abort();
      const chatController = new AbortController();
      chatAbortRef.current = chatController;

      setErrorBanner(null);
      setInputText('');
      setInterimTranscript('');

      // 1. Immediate real-time local emotion reading
      const localEmo = analyzeTextEmotionLocal(text, isMicActive ? prosody : null);
      setEmotionHistory((prev) => [...prev, localEmo]);
      const immediateReaction = mapEmotionToRobotReaction(localEmo.emotion);
      setExpression(immediateReaction.expression);
      triggerMovement(immediateReaction.movement);

      const userMsg: CompanionMessage = {
        id: `usr-${Date.now()}`,
        role: 'user',
        text,
        languageCode: targetLanguage === 'auto' ? 'auto' : targetLanguage,
        timestamp: Date.now(),
        userEmotion: localEmo.emotion,
        processingSource: processingMode === 'offline' ? 'local_offline' : 'cloud_gemini',
      };

      setMessages((prev) => [...prev, userMsg]);

      if (processingMode === 'hybrid' && voiceEngine === 'gemini_live' && geminiLiveRef.current) {
        liveReplyIdRef.current = null;
        liveInputBufferRef.current = '';
        setPipelineStage('brain_llm');
        geminiLiveRef.current.sendText(text);
        return;
      }

      setIsThinking(true);
      setPipelineStage('brain_llm');
      const llmStart = performance.now();

      try {
        let retrievedChunks: RetrievedChunk[] = [];
        if (ragEnabled) {
          retrievedChunks = retrieveChunksLocal(text, businessProfile.chunks, 4);
          setLastRetrieved(retrievedChunks);
        }

        if (usePythonPipeline && pythonStatus.connected) {
          const base = pythonServerUrl.replace(/\/+$/, '');
          const pyRes = await fetch(`${base}/api/python/pipeline`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: text,
              targetLanguage,
              history: messages.slice(-8).map((m) => ({
                role: m.role,
                text: m.text,
              })),
              generateVoice: autoSpeak,
              streamToAudio2Face: true,
            }),
          });
          const pyData = await pyRes.json();
          if (!pyRes.ok) {
            throw new Error(pyData.detail || pyData.error || 'Python backend request failed');
          }

          setTimings((prev) => ({
            ...prev,
            llmLastMs: Math.round(performance.now() - llmStart),
          }));

          const parsedReply = parseAndStripEmotionTag(String(pyData.reply || ''));
          let finalReply = parsedReply.cleanText;

          if (pyData.reservationBooking?.shouldBook) {
            const booked = commitReservationFromDraft(pyData.reservationBooking, 'ai_receptionist');
            if (booked) {
              finalReply = `${finalReply} Confirmation code: ${booked.confirmationCode} (Estimated total: $${booked.totalEstimate} for ${booked.nights} ${booked.nights === 1 ? 'night' : 'nights'}).`;
            }
          }

          const resolvedTag = (pyData.emotionTag as ReceptionistEmotionTag) || parsedReply.tag;
          setEmotionTag(
            ['SMILE', 'EMPATHETIC', 'SURPRISED', 'NEUTRAL'].includes(resolvedTag)
              ? resolvedTag
              : 'SMILE'
          );

          if (pyData.audio2face?.mode) {
            setA2fLastMode(String(pyData.audio2face.mode));
          }

          const companionMsg: CompanionMessage = {
            id: `bot-${Date.now()}`,
            role: 'companion',
            text: finalReply,
            languageCode: pyData.detectedLanguage || 'en',
            timestamp: Date.now(),
            expression: resolvedTag === 'EMPATHETIC' ? 'empathetic' : 'happy',
            movement: 'nod',
            processingSource: 'cloud_gemini',
          };

          setMessages((prev) => [...prev, companionMsg]);
          setExpression(companionMsg.expression || 'happy');
          triggerMovement('nod');

          if (pyData.audioBase64 && autoSpeak) {
            if (audioPlayerRef.current) {
              audioPlayerRef.current.pause();
            }
            const audio = new Audio(`data:audio/wav;base64,${pyData.audioBase64}`);
            audioPlayerRef.current = audio;
            setPipelineStage('output_servo');
            setIsSpeaking(true);
            setSpeechStartedAt(Date.now());
            setVisemeTimeline(textToVisemeTimeline(finalReply));
            audio.onloadedmetadata = () => {
              if (audio.duration && Number.isFinite(audio.duration)) {
                setSpeechDurationMs(Math.round(audio.duration * 1000));
              }
            };
            audio.onended = () => {
              setIsSpeaking(false);
              setExternalArkitFrame(null);
              setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
            };
            await audio.play();
          } else {
            void speakResponse(finalReply, companionMsg.languageCode);
          }
        } else {
          const emitLocalFallback = () => {
            const recentUserTexts = messages
              .filter((m) => m.role === 'user')
              .slice(-4)
              .map((m) => m.text);
            const fallbackResult = ragEnabled
              ? generateLocalRagReply(
                  text,
                  businessProfile.companyName,
                  retrievedChunks,
                  targetLanguage,
                  activeHotelRooms,
                  recentUserTexts
                )
              : generateLocalOfflineReply(text, targetLanguage, personality, localEmo);

            setTimings((prev) => ({
              ...prev,
              llmLastMs: Math.round(performance.now() - llmStart),
            }));

            let fallbackText = fallbackResult.reply;
            if (fallbackResult.reservationBooking?.shouldBook) {
              const booked = commitReservationFromDraft(
                fallbackResult.reservationBooking,
                'ai_receptionist'
              );
              if (booked) {
                fallbackText = `${fallbackText} Confirmation code: ${booked.confirmationCode} (estimated total $${booked.totalEstimate} for ${booked.nights} ${booked.nights === 1 ? 'night' : 'nights'}).`;
              }
            }

            const nextTag: ReceptionistEmotionTag =
              fallbackResult.emotionTag ??
              (fallbackResult.robotExpression === 'empathetic' ? 'EMPATHETIC' : 'SMILE');
            setEmotionTag(nextTag);

            const companionMsg: CompanionMessage = {
              id: `bot-${Date.now()}`,
              role: 'companion',
              text: fallbackText,
              languageCode: fallbackResult.detectedLanguage,
              timestamp: Date.now(),
              expression: fallbackResult.robotExpression,
              movement: fallbackResult.movementCue,
              processingSource: 'local_offline',
            };

            setMessages((prev) => [...prev, companionMsg]);
            setExpression(fallbackResult.robotExpression);
            triggerMovement(fallbackResult.movementCue);
            void speakResponse(fallbackText, fallbackResult.detectedLanguage);
          };

          if (processingMode === 'offline' || Date.now() < chatCooldownUntilRef.current) {
            emitLocalFallback();
            return;
          }

          const fetchController = new AbortController();
          let timedOut = false;
          const onUserCancel = () => fetchController.abort();
          chatController.signal.addEventListener('abort', onUserCancel, { once: true });
          const chatTimeoutId = window.setTimeout(() => {
            timedOut = true;
            fetchController.abort();
          }, 3200);

          let response: Response;
          try {
            response = await fetch('/api/companion/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: fetchController.signal,
              body: JSON.stringify({
                message: text,
                targetLanguage,
                voiceGender,
                personality,
                currentLocalEmotion: {
                  emotion: localEmo.emotion,
                  valence: localEmo.valence,
                  arousal: localEmo.arousal,
                  note: localEmo.note,
                },
                history: messages.slice(-4).map((m) => ({
                  role: m.role,
                  text: m.text,
                })),
                receptionistContext: ragEnabled
                  ? {
                      enabled: true,
                      companyName: businessProfile.companyName,
                      receptionistTitle: businessProfile.receptionistTitle,
                      todayDate: new Date().toISOString().slice(0, 10),
                      hotelRooms: businessProfile.industry === 'hotel' ? activeHotelRooms : [],
                      fullHotelGuide: businessProfile.rawDocument,
                      retrievedChunks: retrievedChunks.map((r) => ({
                        title: r.chunk.title,
                        content: r.chunk.content,
                        score: r.score,
                      })),
                    }
                  : undefined,
              }),
            });
          } catch (fetchErr: unknown) {
            window.clearTimeout(chatTimeoutId);
            chatController.signal.removeEventListener('abort', onUserCancel);
            if (chatController.signal.aborted && !timedOut) return;
            emitLocalFallback();
            return;
          }
          window.clearTimeout(chatTimeoutId);
          chatController.signal.removeEventListener('abort', onUserCancel);

          if (chatController.signal.aborted) return;
          const data = await response.json();
          if (!response.ok) {
            const errStr = String(data.error || '');
            if (
              response.status === 429 ||
              response.status === 503 ||
              response.status >= 500 ||
              data.code === 'QUOTA_EXHAUSTED' ||
              data.code === 'HIGH_DEMAND' ||
              /high demand|unavailable|overloaded|quota/i.test(errStr)
            ) {
              if (response.status === 429 || data.code === 'QUOTA_EXHAUSTED') {
                chatCooldownUntilRef.current = Date.now() + 180_000;
              }
              emitLocalFallback();
              return;
            }
            const rawErr = String(data.error || `Server error (${response.status})`);
            if (rawErr.trim().startsWith('{')) {
              try {
                const parsedErr = JSON.parse(rawErr) as { error?: { message?: string } };
                throw new Error(parsedErr?.error?.message || rawErr);
              } catch {
                throw new Error(rawErr);
              }
            }
            throw new Error(rawErr);
          }

          setTimings((prev) => ({
            ...prev,
            llmLastMs: Math.round(performance.now() - llmStart),
          }));

          const aiEmotion: EmotionReading = {
            id: `emo-ai-${Date.now()}`,
            timestamp: Date.now(),
            emotion: data.userEmotion || localEmo.emotion,
            confidence: 0.9,
            valence: typeof data.emotionValence === 'number' ? data.emotionValence : localEmo.valence,
            arousal: typeof data.emotionArousal === 'number' ? data.emotionArousal : localEmo.arousal,
            source: 'hybrid_ai',
            note: data.emotionNote || localEmo.note,
          };

          setEmotionHistory((prev) => [...prev, aiEmotion]);

          const parsedReply = parseAndStripEmotionTag(String(data.reply || ''));
          let finalReply = parsedReply.cleanText;

          if (data.reservationBooking?.shouldBook) {
            const booked = commitReservationFromDraft(data.reservationBooking, 'ai_receptionist');
            if (booked) {
              finalReply = `${finalReply} Confirmation code: ${booked.confirmationCode} (Estimated total: $${booked.totalEstimate} for ${booked.nights} ${booked.nights === 1 ? 'night' : 'nights'}).`;
            }
          }

          const resolvedTag = (data.emotionTag as ReceptionistEmotionTag) || parsedReply.tag;
          setEmotionTag(
            ['SMILE', 'WARM_NOD', 'LAUGH', 'EMPATHETIC', 'SURPRISED', 'NEUTRAL'].includes(resolvedTag)
              ? resolvedTag
              : 'NEUTRAL'
          );
          if (typeof data.expressionIntensity === 'number') {
            setExpressionIntensity(Math.max(0.2, Math.min(1, data.expressionIntensity)));
          } else {
            setExpressionIntensity(0.85);
          }

          const nextExpression = (data.robotExpression as RobotExpression) || 'happy';
          const nextMovement = (data.movementCue as MovementCue) || 'nod';

          const companionMsg: CompanionMessage = {
            id: `bot-${Date.now()}`,
            role: 'companion',
            text: finalReply,
            languageCode: data.detectedLanguage || 'en',
            timestamp: Date.now(),
            expression: nextExpression,
            movement: nextMovement,
            processingSource: 'cloud_gemini',
          };

          setMessages((prev) => [...prev, companionMsg]);
          setExpression(nextExpression);
          triggerMovement(nextMovement);
          void speakResponse(finalReply, companionMsg.languageCode);
        }
      } catch (err: unknown) {
        if (chatController.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Unable to reach receptionist engine.';
        setErrorBanner(msg);
        setExpression('empathetic');
        setEmotionTag('EMPATHETIC');
        triggerMovement('tilt_left');
        setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
      } finally {
        if (chatAbortRef.current === chatController) {
          chatAbortRef.current = null;
          setIsThinking(false);
        }
      }
    },
    [
      isMicActive,
      prosody,
      targetLanguage,
      processingMode,
      voiceEngine,
      voiceGender,
      personality,
      messages,
      ragEnabled,
      businessProfile,
      activeHotelRooms,
      continuousLoop,
      stopActiveTtsPlayback,
      triggerMovement,
      speakResponse,
      commitReservationFromDraft,
    ]
  );

  const handleTrainedCommandTrigger = useCallback(
    (cmd: TrainedVoiceCommand) => {
      setLastMatchedCommand(cmd.phrase);
      if (cmd.action === 'greet') {
        void sendMessage('Hello! Welcome to the hotel.');
      } else if (cmd.action === 'status') {
        void sendMessage('What rooms and rates are available?');
      } else if (cmd.action === 'calm') {
        void sendMessage('I feel stressed after traveling, can you help?');
      } else if (cmd.action === 'joke') {
        void sendMessage('What time is check-in and breakfast?');
      } else if (cmd.action === 'emotion_check') {
        if (viewMode === 'admin') {
          setStaffSection('telemetry');
        }
        setExpression('curious');
        triggerMovement('tilt_right');
        void speakResponse(
          `Your current emotional reading is ${currentEmotion.emotion}. ${currentEmotion.note}`,
          targetLanguage === 'auto' ? 'en' : targetLanguage
        );
      }
    },
    [sendMessage, triggerMovement, speakResponse, currentEmotion, targetLanguage, viewMode]
  );

  // Refs to avoid stale closures inside audio pipeline callbacks
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  const stopTtsRef = useRef(stopActiveTtsPlayback);
  stopTtsRef.current = stopActiveTtsPlayback;
  const trainedCmdsRef = useRef(trainedCommands);
  trainedCmdsRef.current = trainedCommands;
  const handleCmdTriggerRef = useRef(handleTrainedCommandTrigger);
  handleCmdTriggerRef.current = handleTrainedCommandTrigger;

  const stopMicrophone = useCallback(() => {
    micPipelineRef.current?.stop();
    micPipelineRef.current = null;
    speechHandleRef.current?.stop();
    speechHandleRef.current = null;
    geminiLiveRef.current?.disconnect();
    geminiLiveRef.current = null;
    liveInputBufferRef.current = '';
    liveReplyIdRef.current = null;
    lastForegroundVoiceAtRef.current = 0;
    foregroundSamplesSeenRef.current = false;
    setLiveAudioJawOpen(0);
    setIsAudioDriven(false);
    setIsSpeaking(false);
    setIsMicActive(false);
    setSpeechRecognitionMode('idle');
    setProsody(DEFAULT_PROSODY);
    setInterimTranscript('');
    setPipelineStage('idle');
  }, []);

  const startMicrophone = useCallback(async () => {
    if (isMicActive) return;
    stopActiveTtsPlayback();
    setErrorBanner(null);
    lastForegroundVoiceAtRef.current = 0;
    foregroundSamplesSeenRef.current = false;

    if (processingMode === 'hybrid' && voiceEngine === 'gemini_live') {
      try {
        liveInputBufferRef.current = '';
        liveReplyIdRef.current = null;
        const client = new GeminiLiveClient({
          onReady: () => {
            setIsMicActive(true);
            setPipelineStage('input_stt');
            setSpeechRecognitionMode('on_device');
            setEmotionTag('SMILE');
            setExpression('happy');
          },
          onAudioLevel: (jawOpen01, speaking) => {
            setLiveAudioJawOpen(jawOpen01);
            setIsAudioDriven(speaking);
            setIsSpeaking(speaking);
            setProsody((prev) => ({
              ...prev,
              speaking,
              rms: speaking ? Math.max(0.18, jawOpen01 * 0.45) : 0,
            }));
            setPipelineStage(speaking ? 'output_servo' : 'input_stt');
          },
          onInputTranscript: (chunk) => {
            liveInputBufferRef.current += chunk;
            setInterimTranscript(liveInputBufferRef.current.trim());
          },
          onOutputTranscript: (fullText) => {
            const spokenSoFar = liveInputBufferRef.current.trim();
            if (spokenSoFar) {
              liveInputBufferRef.current = '';
              setInterimTranscript('');
              const guestMsg: CompanionMessage = {
                id: `usr-live-${Date.now()}`,
                role: 'user',
                text: spokenSoFar,
                languageCode: targetLanguage === 'auto' ? 'auto' : targetLanguage,
                timestamp: Date.now(),
                processingSource: 'cloud_gemini',
              };
              setMessages((prev) => [...prev, guestMsg]);
            }

            if (!liveReplyIdRef.current) {
              const draftId = `bot-live-${Date.now()}`;
              liveReplyIdRef.current = draftId;
              setMessages((prev) => [
                ...prev,
                {
                  id: draftId,
                  role: 'companion',
                  text: fullText,
                  languageCode: targetLanguage === 'auto' ? 'en' : targetLanguage,
                  timestamp: Date.now(),
                  expression: 'happy',
                  movement: 'nod',
                  processingSource: 'cloud_gemini',
                },
              ]);
            } else {
              const targetId = liveReplyIdRef.current;
              setMessages((prev) =>
                prev.map((m) => (m.id === targetId ? { ...m, text: fullText } : m))
              );
            }
          },
          onExpression: (emotion, intensity) => {
            const tag = mapSetExpressionToTag(emotion);
            setEmotionTag(tag);
            setExpressionIntensity(intensity);
            const norm = emotion.trim().toLowerCase();
            if (norm === 'laugh' || norm === 'smile' || norm === 'warm_nod') {
              setExpression('happy');
              triggerMovement('nod');
            } else if (norm === 'empathetic') {
              setExpression('empathetic');
              triggerMovement('tilt_left');
            } else if (norm === 'surprised') {
              setExpression('curious');
              triggerMovement('lean_in');
            } else {
              setExpression('neutral');
            }
          },
          onReservation: (booking) => {
            commitReservationRef.current(booking, 'ai_receptionist');
          },
          onInterrupted: () => {
            liveReplyIdRef.current = null;
            setLiveAudioJawOpen(0);
            setIsAudioDriven(false);
            setIsSpeaking(false);
            setPipelineStage('input_stt');
          },
          onTurnComplete: (completedText) => {
            if (liveReplyIdRef.current && completedText) {
              const targetId = liveReplyIdRef.current;
              setMessages((prev) =>
                prev.map((m) => (m.id === targetId ? { ...m, text: completedText } : m))
              );
            }
            liveReplyIdRef.current = null;
            liveInputBufferRef.current = '';
            setInterimTranscript('');
          },
          onError: (msg) => {
            setErrorBanner(msg);
            stopMicrophone();
          },
          onClose: () => {
            if (geminiLiveRef.current) {
              stopMicrophone();
            }
          },
        });

        geminiLiveRef.current = client;
        setIsMicActive(true);
        setPipelineStage('input_stt');
        await client.connect({
          companyName: businessProfile.companyName,
          receptionistName: personality.companionName || (voiceGender === 'male' ? 'Julian' : 'Elena'),
          receptionistTitle: businessProfile.receptionistTitle,
          targetLanguage,
          hotelGuide: businessProfile.rawDocument,
          rooms: activeHotelRooms,
          voiceName,
          voiceGender,
        });
      } catch {
        setErrorBanner('Microphone access or live voice connection failed.');
        stopMicrophone();
      }
      return;
    }

    try {
      const pipeline = await startLocalMicrophonePipeline(
        (metrics) => {
          setProsody(metrics);
          if (metrics.speaking) {
            lastForegroundVoiceAtRef.current = Date.now();
            foregroundSamplesSeenRef.current = true;
            if (speechTurnStartedAt.current === 0) {
              speechTurnStartedAt.current = Date.now();
            }
          }
          if (metrics.speaking && metrics.pitchHz > 0 && Date.now() - lastProsodyReadingAt.current > 2400) {
            lastProsodyReadingAt.current = Date.now();
            const proReading = analyzeProsodyEmotionLocal(metrics);
            setEmotionHistory((prev) => [...prev, proReading]);
            const reaction = mapEmotionToRobotReaction(proReading.emotion);
            setExpression(reaction.expression);
          }
        },
        (frames) => {
          const match = matchOfflineCommand(frames, trainedCmdsRef.current);
          if (match) {
            handleCmdTriggerRef.current(match.command);
          }
        }
      );

      micPipelineRef.current = pipeline;
      setIsMicActive(true);
      setPipelineStage('input_stt');
      speechTurnStartedAt.current = Date.now();

      const langMeta =
        SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage) || SUPPORTED_LANGUAGES[1];

      const isAiBusyOrEchoing = () =>
        isSpeakingRef.current ||
        isThinkingRef.current ||
        Date.now() - lastTtsEndedAtRef.current < 650;

      const recHandle = startSpeechRecognition(
        langMeta.speechLocale,
        processingMode === 'offline',
        (interim) => {
          if (isAiBusyOrEchoing()) {
            setInterimTranscript('');
            return;
          }
          const hasRecentForeground =
            foregroundSamplesSeenRef.current &&
            Date.now() - lastForegroundVoiceAtRef.current < 1600;
          if (hasRecentForeground) {
            setInterimTranscript(interim);
            setPipelineStage('input_stt');
          } else if (!interim.trim()) {
            setInterimTranscript('');
          }
        },
        (finalText) => {
          if (isAiBusyOrEchoing()) {
            setInterimTranscript('');
            return;
          }
          const clean = finalText.trim();
          if (clean.length < 3 || /^(um+|uh+|ah+|oh+|hm+|er+)$/i.test(clean)) {
            setInterimTranscript('');
            return;
          }
          if (
            !foregroundSamplesSeenRef.current ||
            Date.now() - lastForegroundVoiceAtRef.current > 2800
          ) {
            setInterimTranscript('');
            return;
          }
          const sttMs = Math.max(80, Math.min(4500, Date.now() - speechTurnStartedAt.current));
          setTimings((prev) => ({ ...prev, sttLastMs: sttMs }));
          speechTurnStartedAt.current = Date.now();
          setInterimTranscript('');
          void sendMessageRef.current(clean);
        },
        (statusMsg) => {
          setErrorBanner(statusMsg);
        },
        {
          isBlocked: isAiBusyOrEchoing,
          getLastForegroundAt: () => lastForegroundVoiceAtRef.current,
          silenceFlushMs: 1550,
        }
      );
      speechHandleRef.current = recHandle;
      setSpeechRecognitionMode(recHandle.mode);
    } catch {
      setErrorBanner('Microphone access was denied or unavailable in this browser.');
      stopMicrophone();
    }
  }, [
    isMicActive,
    targetLanguage,
    processingMode,
    voiceEngine,
    voiceGender,
    voiceName,
    businessProfile.companyName,
    businessProfile.receptionistTitle,
    businessProfile.rawDocument,
    personality.companionName,
    activeHotelRooms,
    stopActiveTtsPlayback,
    triggerMovement,
    stopMicrophone,
  ]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      micPipelineRef.current?.stop();
      speechHandleRef.current?.stop();
      geminiLiveRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (geminiLiveRef.current && (processingMode !== 'hybrid' || voiceEngine !== 'gemini_live')) {
      stopMicrophone();
    }
  }, [processingMode, voiceEngine, stopMicrophone]);

  useEffect(() => {
    if (!isMicActive || geminiLiveRef.current) return;
    speechHandleRef.current?.stop();
    const langMeta =
      SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage) || SUPPORTED_LANGUAGES[1];
    const isAiBusyOrEchoing = () =>
      isSpeakingRef.current ||
      isThinkingRef.current ||
      Date.now() - lastTtsEndedAtRef.current < 650;

    const recHandle = startSpeechRecognition(
      langMeta.speechLocale,
      processingMode === 'offline',
      (interim) => {
        if (isAiBusyOrEchoing()) {
          setInterimTranscript('');
          return;
        }
        const hasRecentForeground =
          foregroundSamplesSeenRef.current &&
          Date.now() - lastForegroundVoiceAtRef.current < 1600;
        if (hasRecentForeground) {
          setInterimTranscript(interim);
          setPipelineStage('input_stt');
        } else if (!interim.trim()) {
          setInterimTranscript('');
        }
      },
      (finalText) => {
        if (isAiBusyOrEchoing()) {
          setInterimTranscript('');
          return;
        }
        const clean = finalText.trim();
        if (clean.length < 3 || /^(um+|uh+|ah+|oh+|hm+|er+)$/i.test(clean)) {
          setInterimTranscript('');
          return;
        }
        if (
          !foregroundSamplesSeenRef.current ||
          Date.now() - lastForegroundVoiceAtRef.current > 2800
        ) {
          setInterimTranscript('');
          return;
        }
        setInterimTranscript('');
        void sendMessageRef.current(clean);
      },
      (statusMsg) => setErrorBanner(statusMsg),
      {
        isBlocked: isAiBusyOrEchoing,
        getLastForegroundAt: () => lastForegroundVoiceAtRef.current,
        silenceFlushMs: 1550,
      }
    );
    speechHandleRef.current = recHandle;
    setSpeechRecognitionMode(recHandle.mode);
  }, [targetLanguage, processingMode, isMicActive]);

  const handleTrainCommand = async (
    phrase: string,
    action: TrainedVoiceCommand['action']
  ) => {
    if (!micPipelineRef.current) return;
    const frames = await micPipelineRef.current.captureCommandFrames(1500);
    const newCmd: TrainedVoiceCommand = {
      id: `cmd-${Date.now()}`,
      phrase,
      action,
      frames,
      createdAt: Date.now(),
    };
    setTrainedCommands((prev) => [...prev, newCmd]);
    setExpression('happy');
    triggerMovement('nod');
  };

  const handleTapAvatar = () => {
    const line = `Welcome to ${businessProfile.companyName}! How may I assist you with your stay or reservation today?`;
    setExpression('happy');
    setEmotionTag('SMILE');
    triggerMovement('nod');
    if (autoSpeak) {
      void speakResponse(line, targetLanguage === 'auto' ? 'en' : targetLanguage);
    }
  };

  const handleLogManualMood = (emotion: UserEmotion) => {
    const coords = {
      joy: { v: 0.8, a: 0.65 },
      curiosity: { v: 0.4, a: 0.6 },
      calm: { v: 0.45, a: 0.22 },
      stress: { v: -0.58, a: 0.8 },
      sadness: { v: -0.7, a: 0.26 },
      frustration: { v: -0.68, a: 0.82 },
      excitement: { v: 0.84, a: 0.88 },
      neutral: { v: 0.05, a: 0.4 },
    }[emotion];

    const reading: EmotionReading = {
      id: `manual-${Date.now()}`,
      timestamp: Date.now(),
      emotion,
      confidence: 1.0,
      valence: coords.v,
      arousal: coords.a,
      source: 'local_nlu',
      note: 'Manual emotional check-in.',
    };
    setEmotionHistory((prev) => [...prev, reading]);
    const reaction = mapEmotionToRobotReaction(emotion);
    setExpression(reaction.expression);
    triggerMovement(reaction.movement);
  };

  const handleExportLocalData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      personality,
      businessProfile,
      reservations,
      messages,
      emotionHistory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hotel-receptionist-data.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearLocalData = () => {
    setMessages([]);
    setReservations([]);
    setLatestBooking(null);
    setEmotionHistory([
      {
        id: `reset-${Date.now()}`,
        timestamp: Date.now(),
        emotion: 'neutral',
        confidence: 0.8,
        valence: 0.1,
        arousal: 0.4,
        source: 'local_nlu',
        note: 'Local memory cleared.',
      },
    ]);
    setTrainedCommands([]);
    localStorage.removeItem(STORAGE_KEYS.messages);
    localStorage.removeItem(STORAGE_KEYS.emotions);
    localStorage.removeItem(STORAGE_KEYS.commands);
    localStorage.removeItem(STORAGE_KEYS.reservations);
  };

  const handleConnectSerial = async () => {
    setSerialError(null);
    try {
      await servoControllerRef.current.connect(115200);
      setSerialConnected(true);
    } catch (err: unknown) {
      setSerialError(
        err instanceof Error ? err.message : 'Unable to connect to USB serial controller.'
      );
    }
  };

  const handleDisconnectSerial = async () => {
    await servoControllerRef.current.disconnect();
    setSerialConnected(false);
  };

  const handleSelectBusinessProfile = (profileId: string) => {
    const found = BUSINESS_PROFILES.find((p) => p.id === profileId);
    if (!found) return;
    setBusinessProfile({
      ...found,
      chunks: chunkKnowledgeText(found.rawDocument),
    });
    setLastRetrieved([]);
    setRagEnabled(true);
    setEmotionTag('SMILE');
  };

  const handleUpdateBusinessDoc = (
    companyName: string,
    receptionistTitle: string,
    rawDocument: string
  ) => {
    setBusinessProfile((prev) => ({
      ...prev,
      companyName,
      receptionistTitle,
      rawDocument,
      chunks: chunkKnowledgeText(rawDocument),
    }));
  };

  const indexChunksOnServer = async (chunksToIndex: BusinessProfile['chunks']) => {
    if (processingMode !== 'hybrid') return chunksToIndex;
    setIsIndexingEmbeddings(true);
    try {
      const texts = chunksToIndex.map((c) => `${c.title}\n${c.content}`);
      const res = await fetch('/api/rag/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Gracefully keep local lexical index if cloud embedding quota is reached
        return chunksToIndex;
      }
      const embeddings = (data.embeddings || []) as number[][];
      return chunksToIndex.map((c, idx) => ({
        ...c,
        embedding: embeddings[idx],
      }));
    } catch {
      return chunksToIndex;
    } finally {
      setIsIndexingEmbeddings(false);
    }
  };

  const handleIndexEmbeddings = async () => {
    if (processingMode === 'offline') {
      setErrorBanner('Switch to Hybrid AI mode to compute cloud vector embeddings, or use local retrieval.');
      return;
    }
    const updatedChunks = await indexChunksOnServer(businessProfile.chunks);
    setBusinessProfile((prev) => ({
      ...prev,
      chunks: updatedChunks,
      lastTrainedAt: Date.now(),
    }));
  };

  const handleTrainHotel = async (
    fields: HotelTrainingFields,
    receptionistTitle: string
  ) => {
    const compiledDoc = compileHotelTrainingDocument(fields);
    const freshChunks = chunkKnowledgeText(compiledDoc);
    const indexedChunks = await indexChunksOnServer(freshChunks);

    setBusinessProfile({
      id: 'aurora-hotel',
      companyName: fields.hotelName.trim() || 'Hotel Front Desk',
      industry: 'hotel',
      receptionistTitle: receptionistTitle.trim() || 'Hotel Receptionist & Concierge',
      hotelTraining: fields,
      rawDocument: compiledDoc,
      chunks: indexedChunks,
      lastTrainedAt: Date.now(),
    });
    setRagEnabled(true);
    setEmotionTag('SMILE');
    setExpression('happy');
    triggerMovement('nod');

    if (pythonStatus.connected) {
      const base = pythonServerUrl.replace(/\/+$/, '');
      try {
        await fetch(`${base}/api/python/hotel/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hotelName: fields.hotelName.trim() || 'Hotel Front Desk',
            receptionistTitle: receptionistTitle.trim() || 'Hotel Receptionist & Concierge',
            rawDocument: compiledDoc,
            rooms: fields.rooms,
          }),
        });
      } catch {
        // Non-blocking sync attempt
      }
    }
  };

  const handleDisconnectPython = () => {
    pythonWsRef.current?.close();
    pythonWsRef.current = null;
    setExternalArkitFrame(null);
    setUsePythonPipeline(false);
    setPythonStatus({ connected: false, error: null });
  };

  const handleConnectAndSyncPython = async () => {
    const base = pythonServerUrl.replace(/\/+$/, '');
    setIsConnectingPython(true);
    setPythonStatus((prev) => ({ ...prev, error: null }));
    try {
      const healthRes = await fetch(`${base}/health`);
      if (!healthRes.ok) {
        throw new Error(`Python backend returned HTTP ${healthRes.status}`);
      }
      const healthData = await healthRes.json();

      const syncRes = await fetch(`${base}/api/python/hotel/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotelName: businessProfile.companyName,
          receptionistTitle: businessProfile.receptionistTitle,
          rawDocument: businessProfile.rawDocument,
          rooms: activeHotelRooms,
        }),
      });
      const syncData = syncRes.ok ? await syncRes.json() : {};

      // Connect WebSocket for live ARKit 52-blendshape frames from Audio2Face
      pythonWsRef.current?.close();
      const wsUrl = base.replace(/^http/i, 'ws') + '/ws/audio2face';
      try {
        const ws = new WebSocket(wsUrl);
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data) as {
              type?: string;
              weights?: Record<string, number>;
            };
            if (msg.type === 'arkit_frame' && msg.weights) {
              setExternalArkitFrame(msg.weights);
            }
          } catch {
            // Ignore malformed ws frame
          }
        };
        ws.onclose = () => {
          setExternalArkitFrame(null);
        };
        pythonWsRef.current = ws;
      } catch {
        // WebSocket optional
      }

      setPythonStatus({
        connected: true,
        whisperModel: healthData.whisperModel,
        llmProvider: healthData.llmProvider,
        elevenLabsConfigured: healthData.elevenLabsConfigured,
        audio2FaceReachable: healthData.audio2FaceReachable,
        audio2FaceTarget: healthData.audio2FaceTarget,
        liveLinkTarget: healthData.liveLinkTarget,
        liveLinkSubject: healthData.liveLinkSubject,
        indexedChunks: syncData.indexedChunks ?? healthData.indexedChunks,
        error: null,
      });
      setUsePythonPipeline(true);
    } catch (err: unknown) {
      setPythonStatus({
        connected: false,
        error:
          err instanceof Error
            ? `Could not reach Python backend at ${base} (${err.message}). Start it locally with "uvicorn main:app --port 8000".`
            : `Could not reach Python backend at ${base}.`,
      });
      setUsePythonPipeline(false);
    } finally {
      setIsConnectingPython(false);
    }
  };

  const handleUploadChatAvatarFiles = useCallback((files: File[]) => {
    setCustomAvatarError(null);
    setCustomAvatarMorphCount(0);
    setCustomAvatarFiles(files);
    const primary =
      files.find((f) => /\.(glb|gltf|fbx|zip)$/i.test(f.name)) || files[0];
    setCustomAvatarName(primary ? primary.name : null);
    setAvatarMode('custom_glb');
  }, []);

  const handleClearChatAvatarGlb = useCallback(() => {
    setCustomAvatarFiles(null);
    setCustomAvatarName(null);
    setCustomAvatarMorphCount(0);
    setCustomAvatarError(null);
    setAvatarMode('studio_portrait');
  }, []);

  const downscalePortraitDataUrl = useCallback(async (rawUrl: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(64, Math.round(img.width * scale));
        const h = Math.max(64, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        // Preserve alpha channel for transparent PNGs; otherwise compact JPEG
        const isPng = rawUrl.startsWith('data:image/png');
        resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.9));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    });
  }, []);

  const detectPortraitLandmarks = useCallback(async (imageUrl: string) => {
    if (!imageUrl) return;
    setIsDetectingPortrait(true);
    try {
      const mimeMatch = imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const res = await fetch('/api/portrait/detect-landmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: imageUrl, mimeType }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { landmarks?: PortraitLandmarks };
      if (data.landmarks?.leftEye && data.landmarks?.rightEye && data.landmarks?.mouth) {
        setPortraitLandmarks(data.landmarks);
      }
    } catch {
      // Keep manual / standard landmarks if offline or detection fails
    } finally {
      setIsDetectingPortrait(false);
    }
  }, []);

  const handleUploadPortraitFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === 'string') {
          const compactUrl = await downscalePortraitDataUrl(reader.result);
          setPortraitImageUrl(compactUrl);
          setPortraitLandmarks(STANDARD_PORTRAIT_LANDMARKS);
          setPortraitStripBg(false);
          setAvatarMode('custom_portrait');
          void saveCustomPortrait(compactUrl);
          void detectPortraitLandmarks(compactUrl);
        }
      };
      reader.onerror = () => {
        const objectUrl = URL.createObjectURL(file);
        setPortraitImageUrl(objectUrl);
        setPortraitLandmarks(STANDARD_PORTRAIT_LANDMARKS);
        setPortraitStripBg(false);
        setAvatarMode('custom_portrait');
      };
      reader.readAsDataURL(file);
    },
    [downscalePortraitDataUrl, detectPortraitLandmarks]
  );

  const handleAutoDetectPortrait = useCallback(() => {
    if (portraitImageUrl) {
      void detectPortraitLandmarks(portraitImageUrl);
    }
  }, [portraitImageUrl, detectPortraitLandmarks]);

  const handleResetPortrait = useCallback(() => {
    setPortraitImageUrl(null);
    setPortraitLandmarks(STANDARD_PORTRAIT_LANDMARKS);
    setPortraitStripBg(true);
    setAvatarMode('studio_portrait');
    void clearCustomPortrait();
  }, []);

  const handleAvatarModelLoaded = useCallback((morphTargetCount: number) => {
    setCustomAvatarMorphCount(morphTargetCount);
    setCustomAvatarError(null);
  }, []);

  const handleAvatarModelError = useCallback((errorMsg: string) => {
    setCustomAvatarError(errorMsg);
    setCustomAvatarMorphCount(0);
  }, []);

  const handleManualCreateReservation = (input: {
    guestName: string;
    roomType: string;
    checkInDate: string;
    checkOutDate: string;
    guests: number;
    specialRequests?: string;
  }) => {
    const record = createHotelReservationRecord({
      hotelName: businessProfile.companyName,
      guestName: input.guestName,
      roomType: input.roomType,
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      guests: input.guests,
      specialRequests: input.specialRequests,
      rooms: activeHotelRooms,
      bookedVia: 'desk_form',
    });
    setReservations((prev) => [record, ...prev]);
    broadcastFinalizedBooking(record);
    setEmotionTag('SMILE');
    setExpression('happy');
    triggerMovement('nod');
  };

  const navigateToMode = useCallback((mode: 'customer' | 'admin') => {
    setViewMode(mode);
    if (typeof window !== 'undefined') {
      const targetPath = mode === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  }, []);

  const handleOpenStaffPortal = useCallback(() => {
    if (staffPinEnabled && !staffUnlocked) {
      setShowPinModal(true);
    } else {
      navigateToMode('admin');
    }
  }, [staffPinEnabled, staffUnlocked, navigateToMode]);

  const handleResetGuestSession = useCallback(() => {
    const activeName =
      personality.companionName || (voiceGender === 'male' ? 'Julian' : 'Elena');
    stopActiveTtsPlayback();
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'companion',
        text: `Welcome to ${businessProfile.companyName}! I am ${activeName}, your AI receptionist. How may I help you today?`,
        languageCode: 'en',
        timestamp: Date.now(),
        expression: 'happy',
        movement: 'nod',
        processingSource: 'local_offline',
      },
    ]);
    setLatestBooking(null);
    setErrorBanner(null);
    setEmotionTag('SMILE');
    setExpression('happy');
  }, [businessProfile.companyName, personality.companionName, voiceGender, stopActiveTtsPlayback]);

  const handleToggleAutoSpeak = useCallback(() => {
    if (autoSpeak) {
      stopActiveTtsPlayback();
    }
    setAutoSpeak((prev) => !prev);
  }, [autoSpeak, stopActiveTtsPlayback]);

  const handleChangeVoiceGender = useCallback(
    (nextGender: VoiceGender) => {
      stopActiveTtsPlayback();
      if (geminiLiveRef.current) {
        stopMicrophone();
      }
      if (nextGender !== voiceGender) {
        const currentClean = (personality.companionName || '').trim();
        if (currentClean) {
          namesByGenderRef.current[voiceGender] = currentClean;
        }
      }
      let nextName =
        namesByGenderRef.current[nextGender] || (nextGender === 'male' ? 'Julian' : 'Elena');
      if (nextGender === 'male' && ['elena', 'vanessa', 'lumen', 'sofia', 'claire', 'maya', 'aria'].includes(nextName.toLowerCase())) {
        nextName = 'Julian';
      }
      if (nextGender === 'female' && ['julian', 'chris', 'tonny', 'marcus', 'daniel', 'oliver', 'liam'].includes(nextName.toLowerCase())) {
        nextName = 'Elena';
      }
      namesByGenderRef.current[nextGender] = nextName;

      setVoiceGender(nextGender);
      setLocalVoiceUri('auto');
      ttsSessionPinnedLocalRef.current = false;
      let nextVoiceId = voiceName;
      const currentMatches = PREBUILT_VOICES.some(
        (v) => v.gender === nextGender && v.id.toLowerCase() === voiceName.toLowerCase()
      );
      if (!currentMatches) {
        const firstMatch = PREBUILT_VOICES.find((v) => v.gender === nextGender);
        if (firstMatch) {
          nextVoiceId = firstMatch.id;
          setVoiceName(firstMatch.id);
        }
      }

      setPersonality((prev) => ({
        ...prev,
        companionName: nextName,
      }));
      setMessages((prev) =>
        prev.map((m) =>
          m.id.startsWith('welcome-')
            ? {
                ...m,
                text: `Welcome to ${businessProfile.companyName}! I am ${nextName}, your AI receptionist. How may I help you today?`,
              }
            : m
        )
      );

      if (autoSpeak && nextGender !== voiceGender) {
        setEmotionTag('SMILE');
        setExpression('happy');
        triggerMovement('nod');
        void speakResponse(
          `Hello, I am ${nextName}. How may I help you?`,
          targetLanguage === 'auto' ? 'en' : targetLanguage,
          { voiceName: nextVoiceId, voiceGender: nextGender, localVoiceUri: 'auto' }
        );
      }
    },
    [
      voiceGender,
      voiceName,
      personality.companionName,
      businessProfile.companyName,
      autoSpeak,
      targetLanguage,
      stopActiveTtsPlayback,
      stopMicrophone,
      triggerMovement,
      speakResponse,
    ]
  );

  const handleChangeVoiceName = useCallback(
    (nextVoice: string) => {
      stopActiveTtsPlayback();
      if (geminiLiveRef.current) {
        stopMicrophone();
      }
      ttsSessionPinnedLocalRef.current = false;
      ttsCooldownUntilRef.current = 0;
      setVoiceName(nextVoice);
      setLocalVoiceUri('auto');
      if (autoSpeak) {
        const activeName =
          personality.companionName || (voiceGender === 'male' ? 'Julian' : 'Elena');
        setEmotionTag('SMILE');
        setExpression('happy');
        triggerMovement('nod');
        void speakResponse(
          `Hello, I am ${activeName}. How may I help you?`,
          targetLanguage === 'auto' ? 'en' : targetLanguage,
          { voiceName: nextVoice, voiceGender, localVoiceUri: 'auto' }
        );
      }
    },
    [
      autoSpeak,
      personality.companionName,
      voiceGender,
      targetLanguage,
      stopActiveTtsPlayback,
      stopMicrophone,
      triggerMovement,
      speakResponse,
    ]
  );

  const handleSelectReceptionist = useCallback(
    (nextId: ReceptionistPresetId) => {
      const preset = getReceptionistPreset(nextId);
      stopActiveTtsPlayback();
      if (geminiLiveRef.current) {
        stopMicrophone();
      }
      setSelectedReceptionistId(preset.id);
      setAvatarMode('studio_portrait');
      setVoiceGender(preset.gender);
      setVoiceName(preset.defaultVoice);
      setLocalVoiceUri('auto');
      ttsSessionPinnedLocalRef.current = false;
      ttsCooldownUntilRef.current = 0;
      namesByGenderRef.current[preset.gender] = preset.name;
      setPersonality((prev) => ({
        ...prev,
        companionName: preset.name,
      }));
      setMessages((prev) =>
        prev.map((m) =>
          m.id.startsWith('welcome-')
            ? {
                ...m,
                text: `Welcome to ${businessProfile.companyName}! I am ${preset.name}, your AI receptionist. How may I help you today?`,
              }
            : m
        )
      );
      if (autoSpeak) {
        setEmotionTag('SMILE');
        setExpression('happy');
        triggerMovement('nod');
        void speakResponse(
          `Hello, I am ${preset.name}. How may I help you?`,
          targetLanguage === 'auto' ? 'en' : targetLanguage,
          { voiceName: preset.defaultVoice, voiceGender: preset.gender, localVoiceUri: 'auto' }
        );
      }
    },
    [
      businessProfile.companyName,
      autoSpeak,
      targetLanguage,
      stopActiveTtsPlayback,
      stopMicrophone,
      triggerMovement,
      speakResponse,
    ]
  );

  const handleChangeLocalVoiceUri = useCallback(
    (nextUri: string) => {
      stopActiveTtsPlayback();
      setLocalVoiceUri(nextUri);
      if (autoSpeak) {
        const activeName =
          personality.companionName || (voiceGender === 'male' ? 'Julian' : 'Elena');
        setEmotionTag('SMILE');
        setExpression('happy');
        triggerMovement('nod');
        void speakResponse(
          `Hello, I am ${activeName}. How may I help you?`,
          targetLanguage === 'auto' ? 'en' : targetLanguage,
          { localVoiceUri: nextUri }
        );
      }
    },
    [
      autoSpeak,
      personality.companionName,
      voiceGender,
      targetLanguage,
      stopActiveTtsPlayback,
      triggerMovement,
      speakResponse,
    ]
  );

  const handlePreviewVoice = useCallback(() => {
    const activeName =
      personality.companionName || (voiceGender === 'male' ? 'Julian' : 'Elena');
    const sample = `Hello! I am ${activeName} at ${businessProfile.companyName}. How can I assist you today?`;
    setEmotionTag('SMILE');
    setExpressionIntensity(0.92);
    setExpression('happy');
    triggerMovement('nod');
    void speakResponse(sample, targetLanguage === 'auto' ? 'en' : targetLanguage);
  }, [
    businessProfile.companyName,
    personality.companionName,
    voiceGender,
    targetLanguage,
    triggerMovement,
    speakResponse,
  ]);

  const activeSamplePrompts = ragEnabled
    ? businessProfile.industry === 'hotel'
      ? [
          {
            label: 'Book a Room',
            text: 'I would like to book a Deluxe King Room from 2026-12-20 to 2026-12-23 under Maya Patel for 2 guests.',
          },
          { label: 'Room Rates', text: 'What room types and nightly rates do you have available?' },
          { label: 'Check-in & Wi-Fi', text: 'What time is check-in and what is the Wi-Fi password?' },
          { label: 'Breakfast & Spa', text: 'Tell me about breakfast, vegan options, and spa hours.' },
        ]
      : businessProfile.industry === 'restaurant'
        ? [
            { label: 'Vegan Options', text: 'Do you have vegan and gluten-free dinner options?' },
            { label: 'Opening Hours', text: 'What are your opening hours and parking rates?' },
            { label: 'Corkage Policy', text: 'Can we bring our own bottle of wine?' },
          ]
        : [
            { label: 'Hours & Parking', text: 'What are your clinic hours and where do visitors park?' },
            { label: 'Walk-Ins', text: 'Do you accept walk-in appointments?' },
          ]
    : GENERAL_PROMPTS;

  if (viewMode === 'admin' && (!staffPinEnabled || staffUnlocked)) {
    return (
      <StaffAdminConsole
        activeSection={staffSection}
        onChangeSection={setStaffSection}
        onExitToCustomerDesk={() => navigateToMode('customer')}
        businessProfile={businessProfile}
        activeHotelRooms={activeHotelRooms}
        reservations={reservations}
        latestBooking={latestBooking}
        onDismissBooking={() => setLatestBooking(null)}
        onManualCreateReservation={handleManualCreateReservation}
        onCancelReservation={(id) =>
          setReservations((prev) =>
            prev.map((r) => (r.id === id ? { ...r, status: 'cancelled' } : r))
          )
        }
        onDeleteReservation={(id) =>
          setReservations((prev) => prev.filter((r) => r.id !== id))
        }
        ragEnabled={ragEnabled}
        onToggleRag={setRagEnabled}
        onSelectPresetProfile={handleSelectBusinessProfile}
        onUpdateBusinessDoc={handleUpdateBusinessDoc}
        onTrainHotel={handleTrainHotel}
        onIndexEmbeddings={handleIndexEmbeddings}
        isIndexingEmbeddings={isIndexingEmbeddings}
        lastRetrieved={lastRetrieved}
        pythonServerUrl={pythonServerUrl}
        onChangePythonUrl={setPythonServerUrl}
        usePythonPipeline={usePythonPipeline}
        onToggleUsePython={setUsePythonPipeline}
        pythonStatus={pythonStatus}
        isConnectingPython={isConnectingPython}
        onConnectAndSyncPython={handleConnectAndSyncPython}
        onDisconnectPython={handleDisconnectPython}
        arkitTelemetry={arkitTelemetry}
        a2fLastMode={a2fLastMode}
        avatarMode={avatarMode}
        onChangeAvatarMode={setAvatarMode}
        selectedReceptionistId={selectedReceptionistId}
        receptionistPreset={activeReceptionistPreset}
        onSelectReceptionist={handleSelectReceptionist}
        portraitImageUrl={portraitImageUrl}
        portraitLandmarks={portraitLandmarks}
        portraitStripBg={portraitStripBg}
        isHydratingPortrait={isHydratingPortrait}
        isDetectingPortrait={isDetectingPortrait}
        onUploadPortraitFile={handleUploadPortraitFile}
        onChangePortraitLandmarks={setPortraitLandmarks}
        onAutoDetectPortrait={handleAutoDetectPortrait}
        onTogglePortraitStripBg={setPortraitStripBg}
        onResetPortrait={handleResetPortrait}
        customAvatarFiles={customAvatarFiles}
        customAvatarName={customAvatarName}
        customAvatarMorphCount={customAvatarMorphCount}
        customAvatarError={customAvatarError}
        onUploadChatAvatarFiles={handleUploadChatAvatarFiles}
        onClearChatAvatarGlb={handleClearChatAvatarGlb}
        personality={personality}
        onChangePersonality={setPersonality}
        onResetPersonality={() => setPersonality(DEFAULT_PERSONALITY)}
        processingMode={processingMode}
        onChangeProcessingMode={setProcessingMode}
        voiceEngine={voiceEngine}
        onChangeVoiceEngine={(engine) => {
          ttsSessionPinnedLocalRef.current = false;
          ttsCooldownUntilRef.current = 0;
          setVoiceEngine(engine);
        }}
        voiceGender={voiceGender}
        onChangeVoiceGender={handleChangeVoiceGender}
        voiceName={voiceName}
        onChangeVoiceName={handleChangeVoiceName}
        localVoiceUri={localVoiceUri}
        onChangeLocalVoiceUri={handleChangeLocalVoiceUri}
        onPreviewVoice={handlePreviewVoice}
        speechRecognitionMode={speechRecognitionMode}
        isMicActive={isMicActive}
        onStartMic={startMicrophone}
        onStopMic={stopMicrophone}
        trainedCommands={trainedCommands}
        onTrainCommand={handleTrainCommand}
        onDeleteCommand={(id) =>
          setTrainedCommands((prev) => prev.filter((c) => c.id !== id))
        }
        lastMatchedCommand={lastMatchedCommand}
        localStats={{
          messages: messages.length,
          emotions: emotionHistory.length,
          commands: trainedCommands.length,
        }}
        onExportLocalData={handleExportLocalData}
        onClearLocalData={handleClearLocalData}
        currentEmotion={currentEmotion}
        emotionHistory={emotionHistory}
        prosody={prosody}
        onLogManualMood={handleLogManualMood}
        pipelineStage={pipelineStage}
        timings={timings}
        servoFrame={servoFrame}
        continuousLoop={continuousLoop}
        onToggleContinuousLoop={setContinuousLoop}
        serialSupported={servoControllerRef.current.isSupported()}
        serialConnected={serialConnected}
        serialError={serialError}
        onConnectSerial={handleConnectSerial}
        onDisconnectSerial={handleDisconnectSerial}
        targetLanguage={targetLanguage}
        onChangeTargetLanguage={setTargetLanguage}
        autoSpeak={autoSpeak}
        onToggleAutoSpeak={handleToggleAutoSpeak}
        emotionTag={emotionTag}
        expressionIntensity={expressionIntensity}
        isThinking={isThinking}
        isSpeaking={isSpeaking}
        visemeTimeline={visemeTimeline}
        speechDurationMs={speechDurationMs}
        speechStartedAt={speechStartedAt}
        liveAudioJawOpen={liveAudioJawOpen}
        isAudioDriven={isAudioDriven}
        externalArkitFrame={externalArkitFrame}
        onAvatarModelLoaded={handleAvatarModelLoaded}
        onAvatarModelError={handleAvatarModelError}
        onTapAvatar={handleTapAvatar}
        onSendTestMessage={sendMessage}
        staffPinEnabled={staffPinEnabled}
        staffPinCode={staffPinCode}
        onUpdateStaffSecurity={(enabled, pin) => {
          setStaffPinEnabled(enabled);
          setStaffPinCode(pin);
          setStaffUnlocked(true);
        }}
        onClearGuestScreen={handleResetGuestSession}
      />
    );
  }

  return (
    <>
      <CustomerDeskView
        companyName={businessProfile.companyName}
        receptionistName={personality.companionName || (voiceGender === 'male' ? 'Julian' : 'Elena')}
        receptionistTitle={businessProfile.receptionistTitle}
        targetLanguage={targetLanguage}
        onChangeTargetLanguage={setTargetLanguage}
        autoSpeak={autoSpeak}
        onToggleAutoSpeak={handleToggleAutoSpeak}
        emotionTag={emotionTag}
        expressionIntensity={expressionIntensity}
        pipelineStage={pipelineStage}
        isMicActive={isMicActive}
        onStartMic={startMicrophone}
        onStopMic={stopMicrophone}
        isThinking={isThinking}
        isSpeaking={isSpeaking}
        visemeTimeline={visemeTimeline}
        speechDurationMs={speechDurationMs}
        speechStartedAt={speechStartedAt}
        liveAudioJawOpen={liveAudioJawOpen}
        isAudioDriven={isAudioDriven}
        externalArkitFrame={externalArkitFrame}
        avatarMode={avatarMode}
        receptionistPreset={activeReceptionistPreset}
        portraitImageUrl={portraitImageUrl}
        portraitLandmarks={portraitLandmarks}
        portraitStripBg={portraitStripBg}
        isHydratingPortrait={isHydratingPortrait}
        customAvatarFiles={customAvatarFiles}
        onAvatarModelLoaded={handleAvatarModelLoaded}
        onAvatarModelError={handleAvatarModelError}
        onTapAvatar={handleTapAvatar}
        messages={messages}
        onSendMessage={sendMessage}
        onSpeakText={speakResponse}
        onResetGuestSession={handleResetGuestSession}
        latestBooking={latestBooking}
        onDismissBooking={() => setLatestBooking(null)}
        interimTranscript={interimTranscript}
        prosody={prosody}
        inputText={inputText}
        onChangeInputText={setInputText}
        samplePrompts={activeSamplePrompts}
        errorBanner={errorBanner}
        onDismissError={() => setErrorBanner(null)}
        onOpenStaffPortal={handleOpenStaffPortal}
      />

      {showPinModal && (
        <StaffPinModal
          expectedPin={staffPinCode}
          onSuccess={() => {
            setStaffUnlocked(true);
            setShowPinModal(false);
            navigateToMode('admin');
          }}
          onCancel={() => {
            setShowPinModal(false);
            if (window.location.pathname.startsWith('/admin')) {
              navigateToMode('customer');
            }
          }}
        />
      )}
    </>
  );
}
