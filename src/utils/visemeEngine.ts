export type VisemeCode = 'REST' | 'AA' | 'EE' | 'OH' | 'OO' | 'BMP' | 'FV' | 'TH';

export interface VisemeFrame {
  code: VisemeCode;
  jawOpen: number;    // 0..1
  mouthWidth: number; // 0.6..1.35
  lipRound: number;   // 0..1
}

export const VISEME_SHAPES: Record<VisemeCode, Omit<VisemeFrame, 'code'>> = {
  REST: { jawOpen: 0.0, mouthWidth: 1.0, lipRound: 0.0 },
  AA: { jawOpen: 0.78, mouthWidth: 1.08, lipRound: 0.15 },
  EE: { jawOpen: 0.35, mouthWidth: 1.28, lipRound: 0.0 },
  OH: { jawOpen: 0.62, mouthWidth: 0.76, lipRound: 0.78 },
  OO: { jawOpen: 0.38, mouthWidth: 0.62, lipRound: 0.95 },
  BMP: { jawOpen: 0.02, mouthWidth: 0.96, lipRound: 0.05 },
  FV: { jawOpen: 0.16, mouthWidth: 1.06, lipRound: 0.08 },
  TH: { jawOpen: 0.25, mouthWidth: 1.04, lipRound: 0.1 },
};

function charPairToViseme(pair: string, ch: string): VisemeCode {
  if (pair === 'th' || pair === 'dh' || pair === 'sh' || pair === 'ch') return 'TH';
  if (pair === 'oo' || pair === 'ou' || pair === 'qu') return 'OO';
  if (pair === 'ee' || pair === 'ea' || pair === 'ie') return 'EE';
  if (pair === 'oh' || pair === 'oa' || pair === 'aw') return 'OH';

  if (ch === 'b' || ch === 'm' || ch === 'p') return 'BMP';
  if (ch === 'f' || ch === 'v') return 'FV';
  if (ch === 'o' || ch === 'u' || ch === 'w') return 'OO';
  if (ch === 'e' || ch === 'i' || ch === 'y') return 'EE';
  if (ch === 'a') return 'AA';
  if (ch === ' ' || ch === '.' || ch === ',' || ch === '!' || ch === '?') return 'REST';
  return 'TH';
}

export function textToVisemeTimeline(text: string): VisemeCode[] {
  const lower = text.toLowerCase();
  const timeline: VisemeCode[] = [];
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    const pair = lower.slice(i, i + 2);
    const code = charPairToViseme(pair, ch);
    timeline.push(code);
    if (pair === 'th' || pair === 'oo' || pair === 'ee' || pair === 'oh' || pair === 'sh' || pair === 'ch') {
      i++;
    }
  }
  return timeline.length > 0 ? timeline : ['REST'];
}

export function sampleVisemeAtProgress(
  timeline: VisemeCode[],
  progress01: number,
  isSpeaking: boolean
): VisemeFrame {
  if (!isSpeaking || timeline.length === 0) {
    return { code: 'REST', ...VISEME_SHAPES.REST };
  }
  const clamped = Math.max(0, Math.min(0.999, progress01));
  const idx = Math.floor(clamped * timeline.length);
  const code = timeline[idx] || 'REST';
  return { code, ...VISEME_SHAPES[code] };
}

export type ReceptionistEmotionTag =
  | 'SMILE'
  | 'WARM_NOD'
  | 'LAUGH'
  | 'EMPATHETIC'
  | 'SURPRISED'
  | 'NEUTRAL';

export type AvatarExpressionEmotion =
  | 'smile'
  | 'warm_nod'
  | 'laugh'
  | 'empathetic'
  | 'surprised'
  | 'neutral';

export function mapSetExpressionToTag(emotion: string): ReceptionistEmotionTag {
  const norm = emotion.trim().toLowerCase();
  if (norm === 'laugh' || norm === 'chuckle') return 'LAUGH';
  if (norm === 'warm_nod' || norm === 'nod') return 'WARM_NOD';
  if (norm === 'smile' || norm === 'happy' || norm === 'warm') return 'SMILE';
  if (norm === 'empathetic' || norm === 'apologetic' || norm === 'concerned') return 'EMPATHETIC';
  if (norm === 'surprised' || norm === 'curious') return 'SURPRISED';
  return 'NEUTRAL';
}

export function parseAndStripEmotionTag(rawText: string): {
  tag: ReceptionistEmotionTag;
  cleanText: string;
} {
  const match = rawText
    .trim()
    .match(/^\[(SMILE|WARM_NOD|LAUGH|EMPATHETIC|SURPRISED|NEUTRAL|HAPPY|APOLOGETIC|THINKING)\]\s*/i);
  if (!match) {
    return { tag: 'NEUTRAL', cleanText: rawText.trim() };
  }
  const token = match[1].toUpperCase();
  let tag: ReceptionistEmotionTag = 'NEUTRAL';
  if (token === 'SMILE' || token === 'HAPPY') tag = 'SMILE';
  else if (token === 'WARM_NOD') tag = 'WARM_NOD';
  else if (token === 'LAUGH') tag = 'LAUGH';
  else if (token === 'EMPATHETIC' || token === 'APOLOGETIC') tag = 'EMPATHETIC';
  else if (token === 'SURPRISED' || token === 'THINKING') tag = 'SURPRISED';

  return {
    tag,
    cleanText: rawText.trim().slice(match[0].length).trim(),
  };
}
