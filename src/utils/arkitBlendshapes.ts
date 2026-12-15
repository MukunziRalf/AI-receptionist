import type { ReceptionistEmotionTag, VisemeFrame } from './visemeEngine';

export interface ArkitBlendshapeFrame {
  JawOpen: number;
  MouthFunnel: number;
  MouthPucker: number;
  MouthSmileLeft: number;
  MouthSmileRight: number;
  MouthFrownLeft: number;
  MouthFrownRight: number;
  BrowInnerUp: number;
  BrowOuterUpLeft: number;
  CheekSquintLeft: number;
  EyeBlinkLeft: number;
  EyeBlinkRight: number;
}

export const CORE_ARKIT_CHANNELS: Array<{ key: keyof ArkitBlendshapeFrame; label: string }> = [
  { key: 'JawOpen', label: 'JawOpen' },
  { key: 'MouthSmileLeft', label: 'MouthSmileL/R' },
  { key: 'MouthFunnel', label: 'MouthFunnel' },
  { key: 'MouthPucker', label: 'MouthPucker' },
  { key: 'BrowInnerUp', label: 'BrowInnerUp' },
  { key: 'CheekSquintLeft', label: 'CheekSquint' },
  { key: 'EyeBlinkLeft', label: 'EyeBlinkL/R' },
];

export function visemeAndEmotionToArkit(
  viseme: Pick<VisemeFrame, 'jawOpen' | 'mouthWidth'>,
  emotionTag: ReceptionistEmotionTag,
  isSpeaking: boolean,
  blinkAmount: number,
  intensity = 0.85
): ArkitBlendshapeFrame {
  const scale = Math.max(0.2, Math.min(1.1, intensity));
  const rawSmile =
    emotionTag === 'LAUGH'
      ? 0.92
      : emotionTag === 'SMILE'
        ? 0.68
        : emotionTag === 'WARM_NOD'
          ? 0.56
          : emotionTag === 'SURPRISED'
            ? 0.18
            : emotionTag === 'EMPATHETIC'
              ? 0.0
              : 0.12;
  const smileBase = Math.min(1, rawSmile * (0.45 + scale * 0.65));
  const frownBase = emotionTag === 'EMPATHETIC' ? 0.32 * scale : 0.0;
  const browInner =
    emotionTag === 'SURPRISED'
      ? 0.58 * scale
      : emotionTag === 'EMPATHETIC'
        ? 0.42 * scale
        : emotionTag === 'LAUGH' || emotionTag === 'SMILE'
          ? 0.18 * scale
          : 0.06;

  const jawOpen =
    emotionTag === 'SURPRISED' && !isSpeaking
      ? 0.34
      : emotionTag === 'LAUGH' && !isSpeaking
        ? 0.24 * scale
        : Math.min(0.95, Math.max(0, viseme.jawOpen * 1.15));

  const funnel = isSpeaking ? Math.max(0, (1.05 - viseme.mouthWidth) * 0.85) : 0;
  const pucker = isSpeaking && viseme.mouthWidth < 0.72 ? (0.72 - viseme.mouthWidth) * 1.8 : 0;

  return {
    JawOpen: Number(jawOpen.toFixed(3)),
    MouthFunnel: Number(Math.min(1, funnel).toFixed(3)),
    MouthPucker: Number(Math.min(1, pucker).toFixed(3)),
    MouthSmileLeft: Number(smileBase.toFixed(3)),
    MouthSmileRight: Number(smileBase.toFixed(3)),
    MouthFrownLeft: Number(frownBase.toFixed(3)),
    MouthFrownRight: Number(frownBase.toFixed(3)),
    BrowInnerUp: Number(browInner.toFixed(3)),
    BrowOuterUpLeft: Number((emotionTag === 'SURPRISED' ? 0.5 * scale : smileBase * 0.28).toFixed(3)),
    CheekSquintLeft: Number((smileBase * 0.72).toFixed(3)),
    EyeBlinkLeft: Number(Math.min(1, Math.max(0, blinkAmount)).toFixed(3)),
    EyeBlinkRight: Number(Math.min(1, Math.max(0, blinkAmount)).toFixed(3)),
  };
}
