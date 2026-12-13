import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Globe,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Send,
  Shield,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PERSONALITY_PRESETS,
  SUPPORTED_LANGUAGES,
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
  retrieveChunksHybrid,
  retrieveChunksLocal,
  type BusinessProfile,
  type HotelTrainingFields,
  type RetrievedChunk,
} from './utils/ragKnowledgeBase';
import {
  parseAndStripEmotionTag,
  textToVisemeTimeline,
  type ReceptionistEmotionTag,
  type VisemeCode,
} from './utils/visemeEngine';
import { ThreeHumanAvatarStage } from './components/ThreeHumanAvatarStage';
import { EmotionTrackerPanel } from './components/EmotionTrackerPanel';
import { PersonalityPanel } from './components/PersonalityPanel';
import { OfflineVoicePanel } from './components/OfflineVoicePanel';
import { HardwarePipelinePanel } from './components/HardwarePipelinePanel';
import { KnowledgeRagPanel } from './components/KnowledgeRagPanel';
import { ReservationsPanel } from './components/ReservationsPanel';

type InspectorTab =
  | 'dialogue'
  | 'bookings'
  | 'knowledge'
  | 'emotion'
  | 'personality'
  | 'privacy'
  | 'pipeline';

const STORAGE_KEYS = {
  personality: 'lumen_companion_personality_v1',
  messages: 'lumen_companion_messages_v1',
  emotions: 'lumen_companion_emotions_v1',
  commands: 'lumen_companion_voice_commands_v1',
  settings: 'lumen_companion_settings_v1',
  business: 'lumen_companion_business_rag_v1',
  reservations: 'lumen_hotel_reservations_v1',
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
  const [activeTab, setActiveTab] = useState<InspectorTab>('dialogue');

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
        text: 'Welcome to Aurora Grand Hotel! I am Elena, your AI receptionist. Ask me about our rooms, check-in times, or amenities, book a reservation directly with me, or train me on your own hotel details.',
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
    autoSpeak: boolean;
    ragEnabled?: boolean;
  }>(STORAGE_KEYS.settings, {
    targetLanguage: 'auto',
    processingMode: 'hybrid',
    voiceEngine: 'local',
    autoSpeak: true,
    ragEnabled: true,
  });

  const [targetLanguage, setTargetLanguage] = useState<string>(savedSettings.targetLanguage);
  const [processingMode, setProcessingMode] = useState<ProcessingMode>(savedSettings.processingMode);
  const [voiceEngine, setVoiceEngine] = useState<VoiceOutputEngine>(savedSettings.voiceEngine);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(savedSettings.autoSpeak);
  const [ragEnabled, setRagEnabled] = useState<boolean>(savedSettings.ragEnabled ?? true);
  const [isKioskMode, setIsKioskMode] = useState<boolean>(false);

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
  const [isQuotaError, setIsQuotaError] = useState<boolean>(false);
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

  const micPipelineRef = useRef<LocalAudioPipeline | null>(null);
  const speechHandleRef = useRef<SpeechRecognitionHandle | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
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
    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({
        targetLanguage,
        processingMode,
        voiceEngine,
        autoSpeak,
        ragEnabled,
      })
    );
  }, [targetLanguage, processingMode, voiceEngine, autoSpeak, ragEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.business, JSON.stringify(businessProfile));
  }, [businessProfile]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reservations, JSON.stringify(reservations));
  }, [reservations]);

  // Auto-scroll conversation log
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isThinking]);

  // Reset transient movement back to gentle idle after cue completes
  const triggerMovement = useCallback((cue: MovementCue) => {
    setMovement(cue);
    if (cue !== 'idle') {
      window.setTimeout(() => {
        setMovement((prev) => (prev === cue ? 'idle' : prev));
      }, 1700);
    }
  }, []);

  // Live 25Hz Kinematic Loop + Optional Web Serial Hardware Streaming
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
    }, 40);
    return () => window.clearInterval(interval);
  }, [expression, movement, isSpeaking, personality.expressiveness]);

  const speakResponse = useCallback(
    async (text: string, langCode: string) => {
      const { cleanText } = parseAndStripEmotionTag(text);
      const timeline = textToVisemeTimeline(cleanText);
      const estDuration = Math.max(1100, cleanText.length * 62);
      setVisemeTimeline(timeline);
      setSpeechDurationMs(estDuration);
      setSpeechStartedAt(Date.now());

      if (!autoSpeak) {
        setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
        return;
      }

      const langMeta =
        SUPPORTED_LANGUAGES.find((l) => l.code === langCode) ||
        SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage) ||
        SUPPORTED_LANGUAGES[1];

      const effectiveEngine = processingMode === 'offline' ? 'local' : voiceEngine;
      const ttsStart = performance.now();
      setPipelineStage('voice_tts');

      const finishSpeaking = () => {
        setIsSpeaking(false);
        setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
      };

      if (effectiveEngine === 'cloud') {
        try {
          setIsSpeaking(true);
          setSpeechStartedAt(Date.now());
          const res = await fetch('/api/companion/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: cleanText,
              style: `Speak in ${langMeta.name} with warmth ${personality.warmth}/100 as a poised hotel receptionist`,
            }),
          });
          if (!res.ok) throw new Error('Cloud TTS unavailable');
          const data = (await res.json()) as { audioBase64?: string };
          if (data.audioBase64) {
            setTimings((prev) => ({
              ...prev,
              ttsLastMs: Math.round(performance.now() - ttsStart),
            }));
            setPipelineStage('output_servo');
            if (audioPlayerRef.current) {
              audioPlayerRef.current.pause();
            }
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            audioPlayerRef.current = audio;
            audio.onloadedmetadata = () => {
              if (audio.duration && Number.isFinite(audio.duration)) {
                setSpeechDurationMs(Math.round(audio.duration * 1000));
              }
            };
            audio.onended = finishSpeaking;
            audio.onerror = finishSpeaking;
            setSpeechStartedAt(Date.now());
            await audio.play();
            return;
          }
        } catch {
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
          setIsSpeaking(true);
          setPipelineStage('output_servo');
        },
        finishSpeaking
      );
    },
    [
      autoSpeak,
      processingMode,
      voiceEngine,
      targetLanguage,
      personality.warmth,
      personality.expressiveness,
      isMicActive,
      continuousLoop,
    ]
  );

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
      setLatestBooking(record);
      return record;
    },
    [businessProfile.companyName, activeHotelRooms]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isThinking) return;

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
      setIsThinking(true);
      setPipelineStage('brain_llm');
      const llmStart = performance.now();

      try {
        let retrievedChunks: RetrievedChunk[] = [];
        if (ragEnabled) {
          let queryEmbedding: number[] | null = null;
          if (
            processingMode === 'hybrid' &&
            businessProfile.chunks.some((c) => c.embedding && c.embedding.length > 0)
          ) {
            try {
              const embRes = await fetch('/api/rag/embed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ texts: [text] }),
              });
              if (embRes.ok) {
                const embData = (await embRes.json()) as { embeddings?: number[][] };
                queryEmbedding = embData.embeddings?.[0] ?? null;
              }
            } catch {
              // Fall back seamlessly to local lexical scoring
            }
          }
          retrievedChunks = queryEmbedding
            ? retrieveChunksHybrid(text, queryEmbedding, businessProfile.chunks, 4)
            : retrieveChunksLocal(text, businessProfile.chunks, 4);
          setLastRetrieved(retrievedChunks);
        }

        if (processingMode === 'offline') {
          const localResult = ragEnabled
            ? generateLocalRagReply(
                text,
                businessProfile.companyName,
                retrievedChunks,
                targetLanguage,
                activeHotelRooms
              )
            : generateLocalOfflineReply(
                text,
                targetLanguage,
                personality,
                localEmo
              );

          setTimings((prev) => ({
            ...prev,
            llmLastMs: Math.round(performance.now() - llmStart),
          }));

          let finalReply = localResult.reply;
          if (localResult.reservationBooking?.shouldBook) {
            const booked = commitReservationFromDraft(
              localResult.reservationBooking,
              'ai_receptionist'
            );
            if (booked) {
              finalReply = `${finalReply} Your confirmation code is ${booked.confirmationCode} (estimated total $${booked.totalEstimate} for ${booked.nights} ${booked.nights === 1 ? 'night' : 'nights'}).`;
            }
          }

          const nextTag: ReceptionistEmotionTag =
            localResult.emotionTag ??
            (localResult.robotExpression === 'empathetic' ? 'EMPATHETIC' : 'SMILE');
          setEmotionTag(nextTag);

          const companionMsg: CompanionMessage = {
            id: `bot-${Date.now()}`,
            role: 'companion',
            text: finalReply,
            languageCode: localResult.detectedLanguage,
            timestamp: Date.now(),
            expression: localResult.robotExpression,
            movement: localResult.movementCue,
            processingSource: 'local_offline',
          };

          setMessages((prev) => [...prev, companionMsg]);
          setExpression(localResult.robotExpression);
          triggerMovement(localResult.movementCue);
          void speakResponse(finalReply, localResult.detectedLanguage);
        } else {
          const response = await fetch('/api/companion/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: text,
              targetLanguage,
              personality,
              currentLocalEmotion: {
                emotion: localEmo.emotion,
                valence: localEmo.valence,
                arousal: localEmo.arousal,
                note: localEmo.note,
              },
              history: messages.slice(-10).map((m) => ({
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

          const data = await response.json();
          if (!response.ok) {
            if (response.status === 429 || data.code === 'QUOTA_EXHAUSTED') {
              setIsQuotaError(true);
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
          setIsQuotaError(false);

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
            ['SMILE', 'EMPATHETIC', 'SURPRISED', 'NEUTRAL'].includes(resolvedTag)
              ? resolvedTag
              : 'NEUTRAL'
          );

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
        const msg = err instanceof Error ? err.message : 'Unable to reach receptionist engine.';
        setErrorBanner(msg);
        setExpression('empathetic');
        setEmotionTag('EMPATHETIC');
        triggerMovement('tilt_left');
        setPipelineStage(isMicActive && continuousLoop ? 'input_stt' : 'idle');
      } finally {
        setIsThinking(false);
      }
    },
    [
      isThinking,
      isMicActive,
      prosody,
      targetLanguage,
      processingMode,
      personality,
      messages,
      ragEnabled,
      businessProfile,
      activeHotelRooms,
      continuousLoop,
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
        setActiveTab('emotion');
        setExpression('curious');
        triggerMovement('tilt_right');
        void speakResponse(
          `Your current emotional reading is ${currentEmotion.emotion}. ${currentEmotion.note}`,
          targetLanguage === 'auto' ? 'en' : targetLanguage
        );
      }
    },
    [sendMessage, triggerMovement, speakResponse, currentEmotion, targetLanguage]
  );

  // Refs to avoid stale closures inside audio pipeline callbacks
  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;
  const trainedCmdsRef = useRef(trainedCommands);
  trainedCmdsRef.current = trainedCommands;
  const handleCmdTriggerRef = useRef(handleTrainedCommandTrigger);
  handleCmdTriggerRef.current = handleTrainedCommandTrigger;

  const stopMicrophone = useCallback(() => {
    micPipelineRef.current?.stop();
    micPipelineRef.current = null;
    speechHandleRef.current?.stop();
    speechHandleRef.current = null;
    setIsMicActive(false);
    setSpeechRecognitionMode('idle');
    setProsody(DEFAULT_PROSODY);
    setInterimTranscript('');
    setPipelineStage('idle');
  }, []);

  const startMicrophone = useCallback(async () => {
    if (isMicActive) return;
    setErrorBanner(null);

    try {
      const pipeline = await startLocalMicrophonePipeline(
        (metrics) => {
          setProsody(metrics);
          if (metrics.speaking && speechTurnStartedAt.current === 0) {
            speechTurnStartedAt.current = Date.now();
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

      const recHandle = startSpeechRecognition(
        langMeta.speechLocale,
        processingMode === 'offline',
        (interim) => {
          setInterimTranscript(interim);
          if (interim) {
            setPipelineStage('input_stt');
          }
        },
        (finalText) => {
          const sttMs = Math.max(80, Math.min(4500, Date.now() - speechTurnStartedAt.current));
          setTimings((prev) => ({ ...prev, sttLastMs: sttMs }));
          speechTurnStartedAt.current = Date.now();
          setInterimTranscript('');
          void sendMessageRef.current(finalText);
        },
        (statusMsg) => {
          setErrorBanner(statusMsg);
        }
      );
      speechHandleRef.current = recHandle;
      setSpeechRecognitionMode(recHandle.mode);
    } catch {
      setErrorBanner('Microphone access was denied or unavailable in this browser.');
      stopMicrophone();
    }
  }, [isMicActive, targetLanguage, processingMode, stopMicrophone]);

  useEffect(() => {
    return () => {
      micPipelineRef.current?.stop();
      speechHandleRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!isMicActive) return;
    speechHandleRef.current?.stop();
    const langMeta =
      SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage) || SUPPORTED_LANGUAGES[1];
    const recHandle = startSpeechRecognition(
      langMeta.speechLocale,
      processingMode === 'offline',
      (interim) => setInterimTranscript(interim),
      (finalText) => {
        setInterimTranscript('');
        void sendMessageRef.current(finalText);
      },
      (statusMsg) => setErrorBanner(statusMsg)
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
  };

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
    setLatestBooking(record);
    setEmotionTag('SMILE');
    setExpression('happy');
    triggerMovement('nod');
  };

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

  const lastCompanionReply = [...messages].reverse().find((m) => m.role === 'companion');
  const activeReservationsCount = reservations.filter((r) => r.status === 'confirmed').length;

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 exact zones separated by gap-8 (Hidden in Kiosk Mode) */}
      {!isKioskMode && (
        <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-[#1E2636] bg-[#07090E]">
          {/* Zone 1: Single-line Brand Wordmark */}
          <span className="text-lg font-display font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            {businessProfile.companyName} · Concierge
          </span>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'dialogue', label: 'Dialogue' },
                { id: 'bookings', label: activeReservationsCount > 0 ? `Bookings (${activeReservationsCount})` : 'Bookings' },
                { id: 'knowledge', label: 'Train Hotel' },
                { id: 'emotion', label: 'Emotion' },
                { id: 'personality', label: 'Personality' },
              ] as const
            ).map((navItem) => (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setActiveTab(navItem.id)}
                className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
                  activeTab === navItem.id
                    ? 'text-cyan-400 border-cyan-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {navItem.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={isMicActive ? stopMicrophone : startMicrophone}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                isMicActive
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/50 hover:bg-rose-500/30'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              }`}
            >
              {isMicActive ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isMicActive ? 'Stop Voice' : 'Enable Voice'}</span>
            </button>
          </div>
        </header>
      )}

      {/* Workspace Calibration Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-2.5 border-b border-[#1E2636] bg-[#0B0E17] text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-slate-400">
            <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <select
              aria-label="Target Language"
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="bg-[#07090E] border border-[#1E2636] text-slate-200 rounded px-2.5 py-1 text-xs focus:outline-none focus:border-cyan-500"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-1 p-0.5 bg-[#07090E] border border-[#1E2636] rounded">
            <button
              type="button"
              onClick={() => setProcessingMode('offline')}
              className={`px-2.5 py-1 rounded text-xs transition-colors whitespace-nowrap shrink-0 ${
                processingMode === 'offline'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Offline Local
            </button>
            <button
              type="button"
              onClick={() => setProcessingMode('hybrid')}
              className={`px-2.5 py-1 rounded text-xs transition-colors whitespace-nowrap shrink-0 ${
                processingMode === 'hybrid'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Hybrid AI
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {!isKioskMode && (
            <div className="hidden xl:flex items-center gap-2 text-slate-400 font-mono text-[11px]">
              <Shield className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {ragEnabled
                  ? `Hotel Trained: ${businessProfile.companyName}`
                  : processingMode === 'offline'
                    ? 'Zero-Network Local Processing'
                    : 'Local Audio · Cloud Reasoning'}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (autoSpeak && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
                setIsSpeaking(false);
              }
              setAutoSpeak(!autoSpeak);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 bg-[#07090E] border border-[#1E2636] rounded text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{autoSpeak ? 'Speech On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsKioskMode((k) => !k)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border transition-colors whitespace-nowrap shrink-0 ${
              isKioskMode
                ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-medium'
                : 'bg-[#07090E] border-[#1E2636] text-slate-300 hover:border-slate-600'
            }`}
          >
            {isKioskMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isKioskMode ? 'Exit Kiosk' : 'Kiosk Mode'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace (or Full-Screen Kiosk View) */}
      <main
        className={`flex-1 w-full mx-auto p-4 lg:p-6 ${
          isKioskMode
            ? 'max-w-5xl flex flex-col gap-4'
            : 'max-w-[1440px] grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch'
        }`}
      >
        {/* Left / Main Column: 3D Receptionist Stage & Input Console */}
        <section
          className={`${
            isKioskMode ? 'flex-1 flex flex-col gap-4' : 'lg:col-span-7 flex flex-col gap-4 min-h-0'
          }`}
        >
          <ThreeHumanAvatarStage
            receptionistName={personality.companionName || 'Elena'}
            companyName={businessProfile.companyName}
            receptionistTitle={businessProfile.receptionistTitle}
            emotionTag={emotionTag}
            pipelineStage={pipelineStage}
            isListening={isMicActive}
            isThinking={isThinking}
            isSpeaking={isSpeaking}
            visemeTimeline={visemeTimeline}
            speechDurationMs={speechDurationMs}
            speechStartedAt={speechStartedAt}
            onTapAvatar={handleTapAvatar}
            isKioskMode={isKioskMode}
          />

          {/* Live Reservation Confirmed Banner */}
          {latestBooking && (
            <div className="px-4 py-3 bg-emerald-500/10 border border-emerald-500/40 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-emerald-100">
                <CalendarCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <span className="font-semibold">Reservation Confirmed ({latestBooking.confirmationCode})</span>
                  <span className="text-emerald-200/80 ml-2">
                    {latestBooking.guestName} · {latestBooking.roomType} · {latestBooking.checkInDate} to{' '}
                    {latestBooking.checkOutDate} (${latestBooking.totalEstimate})
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {!isKioskMode && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('bookings')}
                    className="text-cyan-300 hover:text-cyan-200 underline"
                  >
                    View Bookings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLatestBooking(null)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Kiosk Live Spoken Caption */}
          {isKioskMode && lastCompanionReply && (
            <div className="px-5 py-3.5 bg-[#0B0E17] border border-[#1E2636] rounded-lg">
              <div className="text-[11px] font-mono text-cyan-400 mb-1">
                [{emotionTag}] · {businessProfile.companyName}
              </div>
              <p className="text-base text-slate-100 leading-relaxed">
                {lastCompanionReply.text}
              </p>
            </div>
          )}

          {/* Error Notice */}
          {errorBanner && (
            <div className="px-4 py-2.5 bg-rose-500/10 border border-rose-500/40 rounded text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
              <span className="flex-1 min-w-[200px] leading-relaxed">{errorBanner}</span>
              <div className="flex items-center gap-3 shrink-0">
                {isQuotaError && processingMode !== 'offline' && (
                  <button
                    type="button"
                    onClick={() => {
                      setProcessingMode('offline');
                      setIsQuotaError(false);
                      setErrorBanner(null);
                    }}
                    className="px-2.5 py-1 bg-cyan-500 text-slate-950 font-medium rounded hover:bg-cyan-400 transition-colors"
                  >
                    Switch to Offline Local Mode
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setErrorBanner(null);
                    setIsQuotaError(false);
                  }}
                  className="text-rose-300 hover:text-white underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Voice Interim & Multilingual Input Bar */}
          <div className="bg-[#0B0E17] border border-[#1E2636] rounded-lg p-4 flex flex-col gap-3">
            {(isMicActive || interimTranscript) && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#07090E] border border-[#1E2636] rounded text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-cyan-400 shrink-0">
                    {prosody.speaking ? 'Voice Detected' : 'Listening'}
                  </span>
                  <span className="text-slate-300 truncate">
                    {interimTranscript || 'Speak naturally in your preferred language...'}
                  </span>
                </div>
                <div className="w-20 h-1.5 bg-[#1E2636] rounded overflow-hidden shrink-0">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-75"
                    style={{ width: `${Math.min(100, Math.round(prosody.rms * 360))}%` }}
                  />
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(inputText);
              }}
              className="flex items-center gap-2.5"
            >
              {isKioskMode && (
                <button
                  type="button"
                  onClick={isMicActive ? stopMicrophone : startMicrophone}
                  className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    isMicActive
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-500/50'
                      : 'bg-[#111622] text-cyan-300 border border-cyan-500/40'
                  }`}
                >
                  {isMicActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isMicActive ? 'Listening' : 'Speak'}</span>
                </button>
              )}
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={`Ask ${businessProfile.companyName} desk or book a room...`}
                className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-[#07090E] border border-[#1E2636] rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isThinking}
                className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 rounded transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>{isThinking ? 'Thinking' : 'Send'}</span>
              </button>
            </form>

            {/* Quick Prompts */}
            <div className="flex flex-wrap items-center gap-2">
              {activeSamplePrompts.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => void sendMessage(sample.text)}
                  className="px-2.5 py-1 text-xs bg-[#111622] border border-[#1E2636] hover:border-cyan-500/40 text-slate-400 hover:text-slate-200 rounded transition-colors whitespace-nowrap shrink-0"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Column: Precision Tabbed Inspector (Hidden in Kiosk Mode) */}
        {!isKioskMode && (
          <aside className="lg:col-span-5 bg-[#0B0E17] border border-[#1E2636] rounded-lg flex flex-col min-h-[540px] max-h-[760px]">
            <div className="flex items-center border-b border-[#1E2636] px-2 pt-2 gap-1 overflow-x-auto">
              {(
                [
                  { id: 'dialogue', label: 'Dialogue' },
                  { id: 'bookings', label: activeReservationsCount > 0 ? `Bookings (${activeReservationsCount})` : 'Bookings' },
                  { id: 'knowledge', label: 'Train Hotel' },
                  { id: 'emotion', label: 'Emotion' },
                  { id: 'personality', label: 'Personality' },
                  { id: 'privacy', label: 'Offline Voice' },
                  { id: 'pipeline', label: 'Pipeline' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-t transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    activeTab === tab.id
                      ? 'text-cyan-300 border-cyan-400 bg-[#111622]'
                      : 'text-slate-400 border-transparent hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              {activeTab === 'dialogue' && (
                <div className="flex flex-col h-full">
                  <div className="flex items-center justify-between px-5 py-3 border-b border-[#1E2636] text-xs text-slate-400">
                    <span className="font-mono tabular-nums">{messages.length} turns stored locally</span>
                    <button
                      type="button"
                      onClick={() => setMessages([])}
                      className="flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Chat</span>
                    </button>
                  </div>

                  <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
                    {messages.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 text-slate-500">
                        <p className="text-sm text-slate-300 font-medium">Front Desk Ready</p>
                        <p className="text-xs mt-1 max-w-xs leading-relaxed">
                          Ask about room availability, hotel amenities, or request a reservation in any language.
                        </p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isUser = msg.role === 'user';
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col gap-1.5 pb-4 border-b border-[#1E2636]/70 last:border-b-0 ${
                              isUser ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                              <span className={isUser ? 'text-slate-300' : 'text-cyan-400'}>
                                {isUser ? 'Guest' : personality.companionName || 'Elena'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{msg.languageCode.toUpperCase()}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {msg.processingSource === 'local_offline' ? 'Local' : 'Hybrid AI'}
                              </span>
                              {msg.expression && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="capitalize">{msg.expression}</span>
                                </>
                              )}
                            </div>

                            <div
                              className={`max-w-[92%] text-sm leading-relaxed px-3.5 py-2.5 rounded-md ${
                                isUser
                                  ? 'bg-[#141A28] text-slate-100 border border-[#232D42]'
                                  : 'bg-[#07090E] text-slate-200 border border-[#1E2636]'
                              }`}
                            >
                              {msg.text}
                            </div>

                            {!isUser && (
                              <button
                                type="button"
                                onClick={() => void speakResponse(msg.text, msg.languageCode)}
                                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300 transition-colors"
                              >
                                <Volume2 className="w-3 h-3" />
                                <span>Replay Voice</span>
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                    {isThinking && (
                      <div className="text-xs font-mono text-cyan-400">
                        {personality.companionName || 'Elena'} is checking hotel records...
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'bookings' && (
                <ReservationsPanel
                  hotelName={businessProfile.companyName}
                  rooms={activeHotelRooms}
                  reservations={reservations}
                  onCreateReservation={handleManualCreateReservation}
                  onCancelReservation={(id) =>
                    setReservations((prev) =>
                      prev.map((r) => (r.id === id ? { ...r, status: 'cancelled' } : r))
                    )
                  }
                  onDeleteReservation={(id) =>
                    setReservations((prev) => prev.filter((r) => r.id !== id))
                  }
                />
              )}

              {activeTab === 'knowledge' && (
                <KnowledgeRagPanel
                  ragEnabled={ragEnabled}
                  onToggleRag={setRagEnabled}
                  activeProfile={businessProfile}
                  onSelectPresetProfile={handleSelectBusinessProfile}
                  onUpdateDocument={handleUpdateBusinessDoc}
                  onTrainHotel={handleTrainHotel}
                  onIndexEmbeddings={handleIndexEmbeddings}
                  isIndexing={isIndexingEmbeddings}
                  hasVectorEmbeddings={businessProfile.chunks.some(
                    (c) => c.embedding && c.embedding.length > 0
                  )}
                  lastRetrieved={lastRetrieved}
                />
              )}

              {activeTab === 'emotion' && (
                <EmotionTrackerPanel
                  currentEmotion={currentEmotion}
                  history={emotionHistory}
                  prosody={prosody}
                  isMicActive={isMicActive}
                  onLogManualCheckIn={handleLogManualMood}
                />
              )}

              {activeTab === 'personality' && (
                <PersonalityPanel
                  traits={personality}
                  onChange={setPersonality}
                  onReset={() => setPersonality(DEFAULT_PERSONALITY)}
                />
              )}

              {activeTab === 'privacy' && (
                <OfflineVoicePanel
                  processingMode={processingMode}
                  onChangeProcessingMode={setProcessingMode}
                  voiceEngine={voiceEngine}
                  onChangeVoiceEngine={setVoiceEngine}
                  speechRecognitionMode={speechRecognitionMode}
                  isMicActive={isMicActive}
                  onStartMic={startMicrophone}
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
                />
              )}

              {activeTab === 'pipeline' && (
                <HardwarePipelinePanel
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
                />
              )}
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
