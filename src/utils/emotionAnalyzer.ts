import type {
  EmotionReading,
  MovementCue,
  ProsodyMetrics,
  RobotExpression,
  UserEmotion,
} from '../types/companion';

const LEXICON: Record<
  UserEmotion,
  { words: string[]; valence: number; arousal: number }
> = {
  joy: {
    words: [
      'happy', 'glad', 'great', 'awesome', 'love', 'wonderful', 'amazing', 'fantastic',
      'smile', 'good', 'thank', 'thanks', 'feliz', 'alegre', 'genial', 'gracias',
      'heureux', 'merci', 'super', 'glücklich', 'danke', '嬉しい', 'ありがとう',
      '开心', '谢谢', '행복', '감사', 'obrigado', 'felice', 'grazie', 'asante', 'furaha',
      'mutlu', 'teşekkür', 'teşekkürler', 'harika', 'süper', 'memnun',
    ],
    valence: 0.78,
    arousal: 0.65,
  },
  excitement: {
    words: [
      'excited', 'thrilled', 'wow', 'incredible', 'cannot wait', "can't wait", 'hype',
      'epic', 'yay', 'emocionado', 'increíble', 'incroyable', 'begeistert', 'すごい',
      '太棒了', '대박', 'uau', 'incredibile', 'heyecanlı', 'muhteşem',
    ],
    valence: 0.82,
    arousal: 0.9,
  },
  curiosity: {
    words: [
      'why', 'how', 'what', 'when', 'where', 'explain', 'wonder', 'curious', 'tell me',
      'qué', 'cómo', 'por qué', 'pourquoi', 'comment', 'warum', 'wie', 'なぜ', 'どうして',
      '为什么', '怎么', '왜', '어떻게', 'porque', 'como', 'perché', 'kwa nini', 'vipi',
      'neden', 'nasıl', 'ne zaman', 'nerede', 'merak',
    ],
    valence: 0.35,
    arousal: 0.58,
  },
  calm: {
    words: [
      'calm', 'peaceful', 'relaxed', 'quiet', 'breathe', 'chill', 'serene', 'okay',
      'fine', 'tranquilo', 'calma', 'calme', 'ruhig', '落ち着く', '平静', '차분',
      'calmo', 'shanti', 'tulivu', 'sakin', 'rahat', 'huzurlu',
    ],
    valence: 0.45,
    arousal: 0.22,
  },
  stress: {
    words: [
      'stressed', 'anxious', 'overwhelmed', 'nervous', 'worried', 'busy', 'pressure',
      'panic', 'tired', 'exhausted', 'estresado', 'ansioso', 'nervioso', 'stressé',
      'inquiet', 'gestresst', 'nervös', '不安', '疲れた', '紧张', '压力', '불안', '피곤',
      'stresli', 'yorgun', 'endişeli', 'gergin',
    ],
    valence: -0.55,
    arousal: 0.8,
  },
  sadness: {
    words: [
      'sad', 'down', 'lonely', 'hurt', 'cry', 'depressed', 'miss', 'blue', 'sorry',
      'unhappy', 'triste', 'solo', 'traurig', '悲しい', '寂しい', '难过', '슬퍼',
      'tristeza', 'huzuni', 'üzgün', 'yalnız', 'kırgın',
    ],
    valence: -0.72,
    arousal: 0.28,
  },
  frustration: {
    words: [
      'angry', 'mad', 'annoyed', 'frustrated', 'hate', 'broken', 'stupid', 'ugh',
      'annoying', 'enojado', 'frustrado', 'fâché', 'wütend', 'むかつく', '生气',
      '화나', 'irritado', 'arrabbiato', 'kızgın', 'sinirli', 'bıktım',
    ],
    valence: -0.68,
    arousal: 0.85,
  },
  neutral: {
    words: ['hello', 'hi', 'hey', 'hola', 'bonjour', 'hallo', 'こんにちは', '你好', '안녕', 'merhaba', 'selam'],
    valence: 0.12,
    arousal: 0.4,
  },
};

export function detectLanguageHeuristic(text: string): string {
  const clean = text.trim();
  if (!clean) return 'en';

  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(clean)) return 'ja';
  if (/[\u4E00-\u9FFF]/.test(clean)) return 'zh';
  if (/[\uAC00-\uD7AF]/.test(clean)) return 'ko';
  if (/[\u0600-\u06FF]/.test(clean)) return 'ar';
  if (/[\u0900-\u097F]/.test(clean)) return 'hi';

  const lower = ` ${clean.toLowerCase()} `;
  if (
    /[ğüşöçıİĞÜŞÖÇ]/.test(clean) ||
    /\b(merhaba|selam|teşekkürler|teşekkür|nasılsınız|nasıl|günaydın|iyi günler|lütfen|rezervasyon|oda|fiyat)\b/.test(lower)
  ) {
    return 'tr';
  }
  if (/[ñ¿¡]/.test(lower) || /\b(hola|gracias|por qué|cómo|estoy|buenos días)\b/.test(lower)) {
    return 'es';
  }
  if (/[çœ]/.test(lower) || /\b(bonjour|merci|pourquoi|comment|je suis|salut)\b/.test(lower)) {
    return 'fr';
  }
  if (/[äöü]/.test(lower) && !/[ğışç]/.test(clean) || /ß/.test(lower) || /\b(hallo|danke|warum|wie geht|ich bin|guten tag)\b/.test(lower)) {
    return 'de';
  }
  if (/\b(olá|obrigado|como você|por que|tudo bem|bom dia)\b/.test(lower)) {
    return 'pt';
  }
  if (/\b(ciao|grazie|come stai|perché|buongiorno)\b/.test(lower)) {
    return 'it';
  }
  if (/\b(habari|asante|jambo|shikamoo|kwa nini|vipi)\b/.test(lower)) {
    return 'sw';
  }
  return 'en';
}

export function analyzeTextEmotionLocal(
  text: string,
  prosody?: ProsodyMetrics | null
): EmotionReading {
  const lower = text.toLowerCase();
  const scores: Record<UserEmotion, number> = {
    joy: 0,
    excitement: 0,
    curiosity: 0,
    calm: 0,
    stress: 0,
    sadness: 0,
    frustration: 0,
    neutral: 0.35,
  };

  (Object.keys(LEXICON) as UserEmotion[]).forEach((emotion) => {
    for (const word of LEXICON[emotion].words) {
      if (lower.includes(word)) {
        scores[emotion] += 1.0;
      }
    }
  });

  if (text.includes('?')) scores.curiosity += 0.9;
  if (text.includes('!')) {
    scores.excitement += 0.45;
    scores.joy += 0.25;
  }

  // Blend in live acoustic prosody if user was speaking
  if (prosody && prosody.pitchHz > 60) {
    if (prosody.rms > 0.22 && prosody.pitchVariance > 25) {
      scores.excitement += 0.5;
    }
    if (prosody.pitchHz > 210 && prosody.spectralCentroid > 0.52) {
      scores.stress += 0.35;
    }
    if (prosody.rms < 0.12 && prosody.pitchVariance < 15) {
      scores.calm += 0.4;
    }
  }

  let topEmotion: UserEmotion = 'neutral';
  let topScore = -1;
  (Object.keys(scores) as UserEmotion[]).forEach((emotion) => {
    if (scores[emotion] > topScore) {
      topScore = scores[emotion];
      topEmotion = emotion;
    }
  });

  const base = LEXICON[topEmotion];
  const confidence = Math.min(0.95, Math.max(0.45, 0.45 + topScore * 0.2));

  const notes: Record<UserEmotion, string> = {
    joy: 'Warm, positive tone detected locally.',
    excitement: 'High energy and enthusiasm detected.',
    curiosity: 'Inquisitive phrasing detected.',
    calm: 'Steady, composed vocal & text tone.',
    stress: 'Elevated tension or urgency noticed.',
    sadness: 'Low-energy or subdued emotional tone.',
    frustration: 'Sharp tension or frustration cues.',
    neutral: 'Balanced conversational baseline.',
  };

  return {
    id: `emo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    emotion: topEmotion,
    confidence,
    valence: base.valence,
    arousal: base.arousal,
    source: 'text_analysis',
    note: notes[topEmotion],
  };
}

export function analyzeProsodyEmotionLocal(prosody: ProsodyMetrics): EmotionReading {
  let emotion: UserEmotion = 'neutral';
  let valence = 0.08;
  let arousal = Math.min(1, Math.max(0.1, prosody.rms * 2.5));
  let note = 'Balanced voice tone.';

  if (prosody.rms > 0.22 && prosody.pitchVariance > 28) {
    if (prosody.spectralCentroid > 0.56 && prosody.pitchHz > 205) {
      emotion = 'stress';
      valence = -0.35;
      arousal = 0.82;
      note = 'Elevated pitch and vocal tension detected.';
    } else {
      emotion = 'excitement';
      valence = 0.68;
      arousal = 0.85;
      note = 'Animated pitch modulation and strong vocal energy.';
    }
  } else if (prosody.pitchVariance > 18 && prosody.rms > 0.1) {
    emotion = 'curiosity';
    valence = 0.38;
    arousal = 0.58;
    note = 'Rising cadence and engaged vocal inflection.';
  } else if (prosody.rms < 0.09 && prosody.pitchHz > 0 && prosody.pitchHz < 145) {
    emotion = 'calm';
    valence = 0.35;
    arousal = 0.24;
    note = 'Steady, relaxed vocal pace and soft volume.';
  }

  return {
    id: `pro-${Date.now()}`,
    timestamp: Date.now(),
    emotion,
    confidence: 0.68,
    valence,
    arousal,
    source: 'voice_prosody',
    note,
  };
}

export function mapEmotionToRobotReaction(userEmotion: UserEmotion): {
  expression: RobotExpression;
  movement: MovementCue;
} {
  switch (userEmotion) {
    case 'joy':
      return { expression: 'happy', movement: 'bounce' };
    case 'excitement':
      return { expression: 'excited', movement: 'pulse' };
    case 'curiosity':
      return { expression: 'curious', movement: 'tilt_right' };
    case 'calm':
      return { expression: 'calm', movement: 'sway' };
    case 'stress':
    case 'sadness':
    case 'frustration':
      return { expression: 'empathetic', movement: 'lean_in' };
    default:
      return { expression: 'neutral', movement: 'nod' };
  }
}
