export type RobotExpression =
  | 'neutral'
  | 'happy'
  | 'curious'
  | 'empathetic'
  | 'thoughtful'
  | 'excited'
  | 'playful'
  | 'calm';

export type MovementCue =
  | 'idle'
  | 'nod'
  | 'tilt_left'
  | 'tilt_right'
  | 'lean_in'
  | 'bounce'
  | 'sway'
  | 'pulse';

export type UserEmotion =
  | 'joy'
  | 'curiosity'
  | 'calm'
  | 'stress'
  | 'sadness'
  | 'frustration'
  | 'excitement'
  | 'neutral';

export type ProcessingMode = 'hybrid' | 'offline';
export type VoiceOutputEngine = 'local' | 'cloud' | 'gemini_live';
export type VoiceGender = 'female' | 'male';
export type AvatarMode = 'studio_portrait' | 'custom_portrait' | 'procedural_3d' | 'custom_glb';

export interface PrebuiltVoiceOption {
  id: string;
  label: string;
  gender: VoiceGender;
  tone: string;
}

export const PREBUILT_VOICES: PrebuiltVoiceOption[] = [
  { id: 'Kore', label: 'Kore', gender: 'female', tone: 'Warm & poised lady concierge' },
  { id: 'Aoede', label: 'Aoede', gender: 'female', tone: 'Bright & expressive lady host' },
  { id: 'Leda', label: 'Leda', gender: 'female', tone: 'Gentle & refined calm voice' },
  { id: 'Zephyr', label: 'Zephyr', gender: 'female', tone: 'Clear & upbeat hospitality' },
  { id: 'Achernar', label: 'Achernar', gender: 'female', tone: 'Soft & soothing soprano' },
  { id: 'Callirrhoe', label: 'Callirrhoe', gender: 'female', tone: 'Friendly & natural guest desk' },
  { id: 'Despina', label: 'Despina', gender: 'female', tone: 'Smooth & inviting tone' },
  { id: 'Erinome', label: 'Erinome', gender: 'female', tone: 'Crisp & articulate concierge' },
  { id: 'Puck', label: 'Puck', gender: 'male', tone: 'Friendly & energetic host' },
  { id: 'Charon', label: 'Charon', gender: 'male', tone: 'Calm & reassuring baritone' },
  { id: 'Fenrir', label: 'Fenrir', gender: 'male', tone: 'Deep & assured executive' },
  { id: 'Orus', label: 'Orus', gender: 'male', tone: 'Crisp & courteous desk lead' },
];

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  speechLocale: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'auto', name: 'Auto-Detect', nativeName: 'Auto', speechLocale: 'en-US' },
  { code: 'en', name: 'English', nativeName: 'English', speechLocale: 'en-US' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', speechLocale: 'es-ES' },
  { code: 'fr', name: 'French', nativeName: 'Français', speechLocale: 'fr-FR' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', speechLocale: 'de-DE' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', speechLocale: 'ja-JP' },
  { code: 'zh', name: 'Mandarin', nativeName: '中文', speechLocale: 'zh-CN' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', speechLocale: 'ko-KR' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', speechLocale: 'pt-BR' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', speechLocale: 'it-IT' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', speechLocale: 'tr-TR' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLocale: 'hi-IN' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', speechLocale: 'ar-SA' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', speechLocale: 'sw-KE' },
];

export interface PersonalityTraits {
  companionName: string;
  presetId: string;
  warmth: number; // 0-100
  curiosity: number; // 0-100
  humor: number; // 0-100
  expressiveness: number; // 0-100
  conciseness: number; // 0-100
  customDirective: string;
}

export interface PersonalityPreset {
  id: string;
  label: string;
  summary: string;
  traits: Omit<PersonalityTraits, 'companionName' | 'customDirective'>;
}

export type PipelineStage =
  | 'idle'
  | 'input_stt'
  | 'brain_llm'
  | 'voice_tts'
  | 'output_servo';

export interface ServoFrame {
  yawDeg: number;   // -35 to +35
  pitchDeg: number; // -25 to +25
  jawPct: number;   // 0 to 100
  browDeg: number;  // -20 to +20
  timestamp: number;
}

export interface PipelineTimings {
  sttLastMs: number | null;
  llmLastMs: number | null;
  ttsLastMs: number | null;
}

export interface HotelRoomType {
  id: string;
  name: string;
  ratePerNight: number;
  maxGuests: number;
  beds: string;
  amenities: string;
}

export interface HotelReservation {
  id: string;
  confirmationCode: string;
  hotelName: string;
  guestName: string;
  roomType: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  guests: number;
  ratePerNight: number;
  totalEstimate: number;
  specialRequests?: string;
  status: 'confirmed' | 'cancelled';
  bookedVia: 'ai_receptionist' | 'desk_form';
  createdAt: number;
}

export const PERSONALITY_PRESETS: PersonalityPreset[] = [
  {
    id: 'concierge',
    label: 'Hospitality Concierge',
    summary: 'Warm, poised hotel receptionist focused on guest comfort and seamless bookings',
    traits: {
      presetId: 'concierge',
      warmth: 92,
      curiosity: 75,
      humor: 45,
      expressiveness: 84,
      conciseness: 72,
    },
  },
  {
    id: 'empathetic',
    label: 'Empathetic Guide',
    summary: 'Warm, attentive, emotionally perceptive listener',
    traits: {
      presetId: 'empathetic',
      warmth: 90,
      curiosity: 70,
      humor: 35,
      expressiveness: 80,
      conciseness: 60,
    },
  },
  {
    id: 'scientist',
    label: 'Curious Scientist',
    summary: 'Analytical, inquisitive, precise explanations',
    traits: {
      presetId: 'scientist',
      warmth: 55,
      curiosity: 95,
      humor: 30,
      expressiveness: 65,
      conciseness: 75,
    },
  },
  {
    id: 'witty',
    label: 'Witty Partner',
    summary: 'Playful banter, quick observations, upbeat energy',
    traits: {
      presetId: 'witty',
      warmth: 75,
      curiosity: 80,
      humor: 92,
      expressiveness: 90,
      conciseness: 70,
    },
  },
  {
    id: 'zen',
    label: 'Zen Minimalist',
    summary: 'Grounded, unhurried, serene clarity',
    traits: {
      presetId: 'zen',
      warmth: 72,
      curiosity: 45,
      humor: 15,
      expressiveness: 40,
      conciseness: 90,
    },
  },
  {
    id: 'coach',
    label: 'Energetic Coach',
    summary: 'Motivating, direct, momentum-focused',
    traits: {
      presetId: 'coach',
      warmth: 80,
      curiosity: 65,
      humor: 50,
      expressiveness: 92,
      conciseness: 82,
    },
  },
];

export interface ProsodyMetrics {
  volumeDb: number; // -60 to 0
  rms: number; // 0 to 1
  pitchHz: number; // 0 if unvoiced
  pitchVariance: number;
  spectralCentroid: number; // 0 to 1 normalized
  cadenceHz: number; // syllable modulation rate
  speaking: boolean;
}

export interface EmotionReading {
  id: string;
  timestamp: number;
  emotion: UserEmotion;
  confidence: number; // 0 to 1
  valence: number; // -1 to 1
  arousal: number; // 0 to 1
  source: 'voice_prosody' | 'text_analysis' | 'hybrid_ai' | 'local_nlu';
  note: string;
}

export interface CompanionMessage {
  id: string;
  role: 'user' | 'companion';
  text: string;
  languageCode: string;
  timestamp: number;
  expression?: RobotExpression;
  movement?: MovementCue;
  userEmotion?: UserEmotion;
  processingSource: 'cloud_gemini' | 'local_offline';
}

export interface TrainedVoiceCommand {
  id: string;
  phrase: string;
  action: 'greet' | 'status' | 'calm' | 'joke' | 'emotion_check' | 'custom_query';
  customPrompt?: string;
  frames: number[][]; // Normalized 12-band spectral energy frames captured locally
  createdAt: number;
}
