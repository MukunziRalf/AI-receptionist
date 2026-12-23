import * as THREE from 'three';

import type { VoiceGender } from '../types/companion';

export interface PortraitLandmarks {
  leftEye: { x: number; y: number };
  rightEye: { x: number; y: number };
  mouth: { x: number; y: number };
  mouthWidth: number;
  eyeRadius: number;
  // Optional exact normalized half-radii (width/height units) for pixel-exact alignment
  leftEyeRx?: number;
  leftEyeRy?: number;
  rightEyeRx?: number;
  rightEyeRy?: number;
  mouthHeight?: number;
}

export interface PortraitCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ReceptionistPresetId = 'elena' | 'vanessa' | 'chris' | 'tonny';

export interface ReceptionistPreset {
  id: ReceptionistPresetId;
  name: string;
  roleLabel: string;
  gender: VoiceGender;
  defaultVoice: string;
  imageUrl: string;
  thumbnailClassName: string;
  removeCheckerboard: boolean;
  cropRect?: PortraitCropRect;
  isCircularBadge?: boolean;
  isRobot?: boolean;
  fitMaxWidth?: number;
  landmarks: PortraitLandmarks;
}

export const DEFAULT_STUDIO_PORTRAIT_URL = '/assets/aistudio/image_79e10efc.png';

// Exact pixel-verified landmarks for /assets/aistudio/image_79e10efc.png (740x740)
export const STUDIO_PORTRAIT_LANDMARKS: PortraitLandmarks = {
  leftEye: { x: 0.41, y: 0.332 },
  rightEye: { x: 0.57, y: 0.332 },
  mouth: { x: 0.491, y: 0.448 },
  mouthWidth: 0.152,
  mouthHeight: 0.046,
  eyeRadius: 0.041,
  leftEyeRx: 0.041,
  leftEyeRy: 0.032,
  rightEyeRx: 0.041,
  rightEyeRy: 0.032,
};

// Exact pixel-verified landmarks for Vanessa after cropping bezel (cropRect: x=0.24, y=0.14, w=0.52, h=0.86 -> 499x445)
export const VANESSA_PORTRAIT_LANDMARKS: PortraitLandmarks = {
  leftEye: { x: 0.431, y: 0.439 },
  rightEye: { x: 0.557, y: 0.439 },
  mouth: { x: 0.493, y: 0.585 },
  mouthWidth: 0.106,
  mouthHeight: 0.038,
  eyeRadius: 0.034,
  leftEyeRx: 0.033,
  leftEyeRy: 0.02,
  rightEyeRx: 0.034,
  rightEyeRy: 0.02,
};

// Exact pixel-verified landmarks for Chris humanoid robot behind RECEPTION desk (740x415 full scene)
export const CHRIS_PORTRAIT_LANDMARKS: PortraitLandmarks = {
  leftEye: { x: 0.406, y: 0.284 },
  rightEye: { x: 0.47, y: 0.286 },
  mouth: { x: 0.435, y: 0.383 },
  mouthWidth: 0.048,
  mouthHeight: 0.026,
  eyeRadius: 0.026,
  leftEyeRx: 0.029,
  leftEyeRy: 0.052,
  rightEyeRx: 0.023,
  rightEyeRy: 0.047,
};

// Exact pixel-verified landmarks for Tonny circular badge portrait (1920x1920)
export const TONNY_PORTRAIT_LANDMARKS: PortraitLandmarks = {
  leftEye: { x: 0.404, y: 0.428 },
  rightEye: { x: 0.589, y: 0.43 },
  mouth: { x: 0.493, y: 0.612 },
  mouthWidth: 0.194,
  mouthHeight: 0.068,
  eyeRadius: 0.048,
  leftEyeRx: 0.048,
  leftEyeRy: 0.02,
  rightEyeRx: 0.048,
  rightEyeRy: 0.02,
};

export const RECEPTIONIST_PRESETS: ReceptionistPreset[] = [
  {
    id: 'elena',
    name: 'Elena',
    roleLabel: 'Lead Concierge',
    gender: 'female',
    defaultVoice: 'Kore',
    imageUrl: DEFAULT_STUDIO_PORTRAIT_URL,
    thumbnailClassName: 'object-cover object-top',
    removeCheckerboard: true,
    landmarks: STUDIO_PORTRAIT_LANDMARKS,
  },
  {
    id: 'vanessa',
    name: 'Vanessa',
    roleLabel: 'Front Desk Host',
    gender: 'female',
    defaultVoice: 'Aoede',
    imageUrl: '/assets/aistudio/vanessa_d0327321.webp',
    thumbnailClassName: 'object-cover object-[50%_46%] scale-[1.95]',
    removeCheckerboard: false,
    cropRect: { x: 0.24, y: 0.14, w: 0.52, h: 0.86 },
    landmarks: VANESSA_PORTRAIT_LANDMARKS,
  },
  {
    id: 'chris',
    name: 'Chris',
    roleLabel: 'Robot Concierge',
    gender: 'male',
    defaultVoice: 'Puck',
    imageUrl: '/assets/aistudio/chris_71be25a0.jpg',
    thumbnailClassName: 'object-cover object-[42%_22%]',
    removeCheckerboard: false,
    isRobot: true,
    fitMaxWidth: 3.05,
    landmarks: CHRIS_PORTRAIT_LANDMARKS,
  },
  {
    id: 'tonny',
    name: 'Tonny',
    roleLabel: 'Guest Services Lead',
    gender: 'male',
    defaultVoice: 'Charon',
    imageUrl: '/assets/aistudio/tonny_0f9f01b6.webp',
    thumbnailClassName: 'object-cover object-center',
    removeCheckerboard: false,
    isCircularBadge: true,
    landmarks: TONNY_PORTRAIT_LANDMARKS,
  },
];

export function getReceptionistPreset(id?: string | null): ReceptionistPreset {
  return RECEPTIONIST_PRESETS.find((p) => p.id === id) || RECEPTIONIST_PRESETS[0];
}

// Standard centered bust-shot defaults (Imagen / Nano Banana front-facing portrait)
export const STANDARD_PORTRAIT_LANDMARKS: PortraitLandmarks = {
  leftEye: { x: 0.425, y: 0.34 },
  rightEye: { x: 0.575, y: 0.34 },
  mouth: { x: 0.5, y: 0.485 },
  mouthWidth: 0.125,
  eyeRadius: 0.038,
};

export interface PortraitRig {
  rootGroup: THREE.Group;
  update: (params: {
    jawOpen: number;
    mouthWidth: number;
    smile: number;
    blinkAmount: number;
    headX: number;
    headY: number;
    headZ: number;
    eyeX: number;
    eyeY: number;
    browHeight: number;
    elapsed: number;
  }) => void;
  setLandmarks: (landmarks: PortraitLandmarks) => void;
  dispose: () => void;
}

/**
 * Flood-fills neutral grey/white checkerboard pixels starting from the outer frame
 * so subjects with baked transparency grids blend cleanly on the studio dark backdrop.
 */
function stripCheckerboardBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const total = width * height;
  const visited = new Uint8Array(total);
  const mask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const isNeutralBgPixel = (idx: number): boolean => {
    const p = idx * 4;
    const a = data[p + 3];
    if (a < 25) return true;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Checkerboard squares are near-neutral greys/whites >= 186 luminance
    return maxC - minC <= 14 && lum >= 186;
  };

  const enqueue = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isNeutralBgPixel(idx)) {
      mask[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  // Seed outer perimeter + lower corners (avoid seeding white shirt hem center-bottom)
  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    if (x < width * 0.16 || x > width * 0.84) {
      enqueue(x, height - 1);
    }
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  // Soft 2px edge feathering to prevent crisp aliasing halo
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (mask[idx]) {
        data[idx * 4 + 3] = 0;
        continue;
      }
      let bgNeighbors = 0;
      if (mask[idx - 1]) bgNeighbors++;
      if (mask[idx + 1]) bgNeighbors++;
      if (mask[idx - width]) bgNeighbors++;
      if (mask[idx + width]) bgNeighbors++;
      if (bgNeighbors > 0) {
        const factor = Math.max(0.25, 1 - bgNeighbors * 0.22);
        data[idx * 4 + 3] = Math.round(data[idx * 4 + 3] * factor);
      }
    }
  }

  // Clear outer 1px border row/cols marked in mask
  for (let idx = 0; idx < total; idx++) {
    if (mask[idx]) data[idx * 4 + 3] = 0;
  }

  ctx.putImageData(imgData, 0, 0);
}

function sampleAverageRgb(
  ctx: CanvasRenderingContext2D,
  nx: number,
  ny: number,
  width: number,
  height: number,
  radiusPx = 3
): { r: number; g: number; b: number } {
  const cx = Math.max(radiusPx, Math.min(width - 1 - radiusPx, Math.round(nx * width)));
  const cy = Math.max(radiusPx, Math.min(height - 1 - radiusPx, Math.round(ny * height)));
  const img = ctx.getImageData(cx - radiusPx, cy - radiusPx, radiusPx * 2 + 1, radiusPx * 2 + 1).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let i = 0; i < img.length; i += 4) {
    if (img[i + 3] > 180) {
      r += img[i];
      g += img[i + 1];
      b += img[i + 2];
      count++;
    }
  }
  if (count === 0) return { r: 224, g: 175, b: 152 };
  return {
    r: Math.round(r / count),
    g: Math.round(g / count),
    b: Math.round(b / count),
  };
}

function createEyelidTexture(
  skinColor: { r: number; g: number; b: number },
  isRobot = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 96);
    if (isRobot) {
      // Matte white-blue robot visor shutter matching Chris's head finish (solid core hides cyan ring cleanly)
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(64, 48, 59, 44, 0, 0, Math.PI * 2);
      const grad = ctx.createRadialGradient(64, 48, 34, 64, 48, 59);
      grad.addColorStop(0, 'rgba(218, 232, 240, 1)');
      grad.addColorStop(0.82, 'rgba(202, 220, 232, 0.98)');
      grad.addColorStop(1, 'rgba(190, 212, 226, 0)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Crisp glowing cyan closed-eye slit across exact center
      ctx.strokeStyle = 'rgba(0, 216, 255, 0.96)';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(20, 48);
      ctx.quadraticCurveTo(64, 54, 108, 48);
      ctx.stroke();
    } else {
      // Full-coverage feathered skin eyelid filling exact eye ellipse (rx=58/64, ry=42/48)
      const grad = ctx.createRadialGradient(64, 48, 28, 64, 48, 58);
      grad.addColorStop(0, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 1)`);
      grad.addColorStop(0.76, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0.96)`);
      grad.addColorStop(1, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0)`);

      ctx.save();
      ctx.scale(1, 42 / 58);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(64, 48 * (58 / 42), 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Natural closed lash curve sitting right across the closed eyelid seam
      ctx.strokeStyle = 'rgba(26, 17, 14, 0.82)';
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(16, 54);
      ctx.quadraticCurveTo(64, 68, 112, 54);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMouthOverlayTexture(
  lipColor: { r: number; g: number; b: number },
  isRobot = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 192, 128);

    if (isRobot) {
      // Dark crescent robotic vocalizer filling exact smile width (rx=84/96, ry=50/64)
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(96, 64, 84, 50, 0, 0, Math.PI * 2);
      const outer = ctx.createRadialGradient(96, 64, 30, 96, 64, 84);
      outer.addColorStop(0, 'rgba(12, 22, 34, 0.98)');
      outer.addColorStop(0.76, 'rgba(16, 30, 46, 0.94)');
      outer.addColorStop(1, 'rgba(16, 30, 46, 0)');
      ctx.fillStyle = outer;
      ctx.fill();
      ctx.restore();

      const glow = ctx.createLinearGradient(24, 64, 168, 64);
      glow.addColorStop(0, 'rgba(0, 210, 255, 0)');
      glow.addColorStop(0.25, 'rgba(0, 216, 255, 0.85)');
      glow.addColorStop(0.5, 'rgba(155, 246, 255, 1)');
      glow.addColorStop(0.75, 'rgba(0, 216, 255, 0.85)');
      glow.addColorStop(1, 'rgba(0, 210, 255, 0)');
      ctx.strokeStyle = glow;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(28, 64);
      ctx.quadraticCurveTo(96, 80, 164, 64);
      ctx.stroke();
    } else {
      // Outer lip-color feather matching full mouth width (rx=88/96, ry=56/64)
      ctx.save();
      ctx.scale(1, 56 / 88);
      const outerGrad = ctx.createRadialGradient(96, 64 * (88 / 56), 44, 96, 64 * (88 / 56), 88);
      outerGrad.addColorStop(0, `rgba(${lipColor.r}, ${lipColor.g}, ${lipColor.b}, 0.94)`);
      outerGrad.addColorStop(0.72, `rgba(${lipColor.r}, ${lipColor.g}, ${lipColor.b}, 0.65)`);
      outerGrad.addColorStop(1, `rgba(${lipColor.r}, ${lipColor.g}, ${lipColor.b}, 0)`);
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(96, 64 * (88 / 56), 88, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Inner dark oral cavity filling exact mouth corner-to-corner span (rx=76/96, ry=44/64)
      ctx.save();
      ctx.scale(1, 44 / 76);
      const innerGrad = ctx.createRadialGradient(96, 64 * (76 / 44), 22, 96, 64 * (76 / 44), 76);
      innerGrad.addColorStop(0, 'rgba(32, 10, 14, 0.98)');
      innerGrad.addColorStop(0.78, 'rgba(58, 16, 22, 0.94)');
      innerGrad.addColorStop(1, 'rgba(92, 30, 34, 0)');
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.arc(96, 64 * (76 / 44), 76, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Clean upper teeth arc clipped inside upper cavity
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(96, 64, 72, 40, 0, 0, Math.PI * 2);
      ctx.clip();
      const teethGrad = ctx.createLinearGradient(0, 26, 0, 56);
      teethGrad.addColorStop(0, 'rgba(250, 250, 252, 0.96)');
      teethGrad.addColorStop(1, 'rgba(224, 228, 236, 0.82)');
      ctx.fillStyle = teethGrad;
      ctx.beginPath();
      ctx.ellipse(96, 36, 56, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCatchlightTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 28);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    g.addColorStop(0.4, 'rgba(255, 255, 255, 0.45)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function buildPortraitRig(
  imageSrc: string,
  renderer: THREE.WebGLRenderer,
  options: {
    removeCheckerboard: boolean;
    landmarks: PortraitLandmarks;
    cropRect?: PortraitCropRect;
    isCircularBadge?: boolean;
    isRobot?: boolean;
    fitMaxWidth?: number;
  }
): Promise<PortraitRig> {
  const isRobot = Boolean(options.isRobot);
  const isCircularBadge = Boolean(options.isCircularBadge);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (/^https?:\/\//i.test(imageSrc) && !imageSrc.startsWith(window.location.origin)) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load portrait image.'));
    el.src = imageSrc;
  });

  const natW = img.naturalWidth || 740;
  const natH = img.naturalHeight || 740;
  const sx = options.cropRect ? Math.max(0, Math.round(options.cropRect.x * natW)) : 0;
  const sy = options.cropRect ? Math.max(0, Math.round(options.cropRect.y * natH)) : 0;
  const sw = options.cropRect
    ? Math.max(64, Math.min(natW - sx, Math.round(options.cropRect.w * natW)))
    : natW;
  const sh = options.cropRect
    ? Math.max(64, Math.min(natH - sy, Math.round(options.cropRect.h * natH)))
    : natH;

  const maxSide = 896;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const cw = Math.max(128, Math.round(sw * scale));
  const ch = Math.max(128, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);

  if (options.removeCheckerboard) {
    stripCheckerboardBackground(ctx, cw, ch);
  } else if (isCircularBadge) {
    // Clean anti-aliased circular clip so square outer corners never appear around badge portraits
    const imgData = ctx.getImageData(0, 0, cw, ch);
    const d = imgData.data;
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const outerR = Math.min(cw, ch) * 0.488;
    const featherR = outerR - 4;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist >= outerR) {
          d[(y * cw + x) * 4 + 3] = 0;
        } else if (dist > featherR) {
          const factor = (outerR - dist) / (outerR - featherR);
          const idx = (y * cw + x) * 4 + 3;
          d[idx] = Math.round(d[idx] * factor);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } else {
    // Subtle 2.5% outer edge feather so real photos blend cleanly without losing facial/shoulder detail
    const imgData = ctx.getImageData(0, 0, cw, ch);
    const d = imgData.data;
    const featherX = Math.max(4, Math.round(cw * 0.025));
    const featherY = Math.max(4, Math.round(ch * 0.02));
    for (let y = 0; y < ch; y++) {
      const topFade = y < featherY ? y / featherY : 1;
      for (let x = 0; x < cw; x++) {
        const leftFade = x < featherX ? x / featherX : 1;
        const rightFade = x > cw - 1 - featherX ? (cw - 1 - x) / featherX : 1;
        const alphaScale = Math.min(leftFade, rightFade, topFade);
        if (alphaScale < 1) {
          const idx = (y * cw + x) * 4 + 3;
          d[idx] = Math.round(d[idx] * alphaScale * alphaScale);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  let currentLandmarks: PortraitLandmarks = { ...options.landmarks };

  const sampleSkinAndLipTones = (lm: PortraitLandmarks) => {
    // Sample warm under-eye cheek + bridge of nose BELOW eyelashes so eyelids match true facial skin tone
    const lry = lm.leftEyeRy ?? lm.eyeRadius * 0.72;
    const rry = lm.rightEyeRy ?? lm.eyeRadius * 0.72;
    const bridgeX = (lm.leftEye.x + lm.rightEye.x) * 0.5;
    const bridgeY = (lm.leftEye.y + lm.rightEye.y) * 0.5 + lry * 0.8;
    const bridgeSkin = sampleAverageRgb(ctx, bridgeX, bridgeY, cw, ch, 4);
    const underLeft = sampleAverageRgb(
      ctx,
      lm.leftEye.x,
      Math.min(0.95, lm.leftEye.y + lry * 1.45),
      cw,
      ch,
      4
    );
    const underRight = sampleAverageRgb(
      ctx,
      lm.rightEye.x,
      Math.min(0.95, lm.rightEye.y + rry * 1.45),
      cw,
      ch,
      4
    );
    const leftSkin = {
      r: Math.round((underLeft.r * 0.65 + bridgeSkin.r * 0.35) * 0.96),
      g: Math.round((underLeft.g * 0.65 + bridgeSkin.g * 0.35) * 0.95),
      b: Math.round((underLeft.b * 0.65 + bridgeSkin.b * 0.35) * 0.94),
    };
    const rightSkin = {
      r: Math.round((underRight.r * 0.65 + bridgeSkin.r * 0.35) * 0.96),
      g: Math.round((underRight.g * 0.65 + bridgeSkin.g * 0.35) * 0.95),
      b: Math.round((underRight.b * 0.65 + bridgeSkin.b * 0.35) * 0.94),
    };
    const lipRgb = sampleAverageRgb(ctx, lm.mouth.x, lm.mouth.y + (lm.mouthHeight ?? 0.03) * 0.35, cw, ch, 3);
    return { leftSkin, rightSkin, lipRgb };
  };

  const initialTones = sampleSkinAndLipTones(currentLandmarks);

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  const portraitTex = new THREE.CanvasTexture(canvas);
  portraitTex.colorSpace = THREE.SRGBColorSpace;
  portraitTex.anisotropy = maxAniso;

  let leftLidTex = createEyelidTexture(initialTones.leftSkin, isRobot);
  let rightLidTex = createEyelidTexture(initialTones.rightSkin, isRobot);
  let mouthOverlayTex = createMouthOverlayTexture(initialTones.lipRgb, isRobot);
  const catchlightTex = createCatchlightTexture();

  // Compute aspect-correct portrait plane dimensions
  const aspect = cw / ch;
  let planeHeight = 2.02;
  let planeWidth = planeHeight * aspect;
  if (options.fitMaxWidth && planeWidth > options.fitMaxWidth) {
    planeWidth = options.fitMaxWidth;
    planeHeight = planeWidth / aspect;
  }
  const segX = 88;
  const segY = 88;

  const planeGeo = new THREE.PlaneGeometry(planeWidth, planeHeight, segX, segY);
  const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
  const uvAttr = planeGeo.attributes.uv as THREE.BufferAttribute;
  const vertexCount = posAttr.count;
  const basePositions = new Float32Array(vertexCount * 3);

  const computeDepthRelief = (u: number, imgY: number, lm: PortraitLandmarks): number => {
    const faceCenterX = (lm.leftEye.x + lm.rightEye.x) * 0.5;
    const faceCenterY = (lm.leftEye.y + lm.mouth.y) * 0.52;
    const dx = (u - faceCenterX) / 0.24;
    const dy = (imgY - faceCenterY) / 0.26;
    const headMask = Math.exp(-(dx * dx + dy * dy) * 1.15);

    const noseX = (u - faceCenterX) / 0.055;
    const noseY = (imgY - (lm.mouth.y - 0.055)) / 0.065;
    const noseBump = Math.exp(-(noseX * noseX + noseY * noseY)) * 0.065;

    const torsoY = Math.max(0, (imgY - 0.58) / 0.42);
    const torsoX = (u - 0.5) / 0.36;
    const torsoDepth = torsoY * Math.exp(-(torsoX * torsoX) * 0.9) * 0.14;

    return headMask * 0.18 + noseBump + torsoDepth;
  };

  for (let i = 0; i < vertexCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const u = uvAttr.getX(i);
    const imgY = 1 - uvAttr.getY(i);
    const z = computeDepthRelief(u, imgY, currentLandmarks);
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
    posAttr.setXYZ(i, x, y, z);
  }
  planeGeo.computeVertexNormals();

  const portraitMat = new THREE.MeshStandardMaterial({
    map: portraitTex,
    transparent: true,
    alphaTest: 0.04,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });

  const rootGroup = new THREE.Group();
  const headPivot = new THREE.Group();
  rootGroup.add(headPivot);

  const portraitMesh = new THREE.Mesh(planeGeo, portraitMat);
  portraitMesh.position.set(0, -0.05, 0);
  headPivot.add(portraitMesh);

  // Helper: map normalized image (nx, ny) onto the 3D relief plane coordinates
  const landmarkToLocal = (nx: number, ny: number, zOffset: number) => {
    const lx = (nx - 0.5) * planeWidth;
    const ly = (0.5 - ny) * planeHeight - 0.05;
    const lz = computeDepthRelief(nx, ny, currentLandmarks) + zOffset;
    return { x: lx, y: ly, z: lz };
  };

  // Blinking Eyelid Meshes
  const lidGeo = new THREE.PlaneGeometry(1, 1);
  const leftLidMat = new THREE.MeshBasicMaterial({
    map: leftLidTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const rightLidMat = new THREE.MeshBasicMaterial({
    map: rightLidTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const leftLid = new THREE.Mesh(lidGeo, leftLidMat);
  const rightLid = new THREE.Mesh(lidGeo, rightLidMat);
  headPivot.add(leftLid, rightLid);

  // Subtle Living Eye Catchlight Meshes
  const catchGeo = new THREE.PlaneGeometry(0.022, 0.022);
  const catchMat = new THREE.MeshBasicMaterial({
    map: catchlightTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const leftCatch = new THREE.Mesh(catchGeo, catchMat);
  const rightCatch = new THREE.Mesh(catchGeo, catchMat);
  headPivot.add(leftCatch, rightCatch);

  // Dynamic Speech Mouth Overlay Mesh
  const mouthGeo = new THREE.PlaneGeometry(1, 1);
  const mouthMat = new THREE.MeshBasicMaterial({
    map: mouthOverlayTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
  headPivot.add(mouthMesh);

  const getEyeBoxWorld = (lm: PortraitLandmarks) => {
    const lidRxFill = isRobot ? 59 / 64 : 58 / 64;
    const lidRyFill = isRobot ? 44 / 48 : 42 / 48;
    const lrx = lm.leftEyeRx ?? lm.eyeRadius;
    const lry = lm.leftEyeRy ?? lm.eyeRadius * 0.72;
    const rrx = lm.rightEyeRx ?? lm.eyeRadius;
    const rry = lm.rightEyeRy ?? lm.eyeRadius * 0.72;
    return {
      leftW: (lrx * 2 * planeWidth) / lidRxFill,
      leftH: (lry * 2 * planeHeight) / lidRyFill,
      rightW: (rrx * 2 * planeWidth) / lidRxFill,
      rightH: (rry * 2 * planeHeight) / lidRyFill,
      lrx,
      lry,
    };
  };

  const getMouthBoxWorld = (lm: PortraitLandmarks) => {
    const rxFill = isRobot ? 84 / 96 : 76 / 96;
    const ryFill = isRobot ? 50 / 64 : 44 / 64;
    const baseW = (lm.mouthWidth * planeWidth) / rxFill;
    const baseH = lm.mouthHeight
      ? (lm.mouthHeight * planeHeight) / ryFill
      : baseW * 0.34;
    return { baseW, baseH };
  };

  const syncAccessoryPositions = () => {
    const eyeBox = getEyeBoxWorld(currentLandmarks);
    const lp = landmarkToLocal(currentLandmarks.leftEye.x, currentLandmarks.leftEye.y, 0.018);
    leftLid.position.set(lp.x, lp.y, lp.z);
    leftLid.scale.set(eyeBox.leftW, eyeBox.leftH, 1);

    const rp = landmarkToLocal(currentLandmarks.rightEye.x, currentLandmarks.rightEye.y, 0.018);
    rightLid.position.set(rp.x, rp.y, rp.z);
    rightLid.scale.set(eyeBox.rightW, eyeBox.rightH, 1);

    leftCatch.position.set(lp.x + eyeBox.leftW * 0.08, lp.y + eyeBox.leftH * 0.1, lp.z + 0.004);
    rightCatch.position.set(rp.x + eyeBox.rightW * 0.08, rp.y + eyeBox.rightH * 0.1, rp.z + 0.004);

    const mp = landmarkToLocal(currentLandmarks.mouth.x, currentLandmarks.mouth.y, 0.016);
    const mouthBox = getMouthBoxWorld(currentLandmarks);
    mouthMesh.position.set(mp.x, mp.y, mp.z);
    mouthMesh.scale.set(mouthBox.baseW, mouthBox.baseH, 1);
  };

  syncAccessoryPositions();

  const setLandmarks = (landmarks: PortraitLandmarks) => {
    currentLandmarks = { ...landmarks };
    for (let i = 0; i < vertexCount; i++) {
      const u = uvAttr.getX(i);
      const imgY = 1 - uvAttr.getY(i);
      const z = computeDepthRelief(u, imgY, currentLandmarks);
      basePositions[i * 3 + 2] = z;
    }
    const nextTones = sampleSkinAndLipTones(currentLandmarks);
    const nextLeftTex = createEyelidTexture(nextTones.leftSkin, isRobot);
    const nextRightTex = createEyelidTexture(nextTones.rightSkin, isRobot);
    const nextMouthTex = createMouthOverlayTexture(nextTones.lipRgb, isRobot);

    leftLidMat.map = nextLeftTex;
    leftLidMat.needsUpdate = true;
    leftLidTex.dispose();
    leftLidTex = nextLeftTex;

    rightLidMat.map = nextRightTex;
    rightLidMat.needsUpdate = true;
    rightLidTex.dispose();
    rightLidTex = nextRightTex;

    mouthMat.map = nextMouthTex;
    mouthMat.needsUpdate = true;
    mouthOverlayTex.dispose();
    mouthOverlayTex = nextMouthTex;

    syncAccessoryPositions();
  };

  const update: PortraitRig['update'] = ({
    jawOpen,
    mouthWidth,
    smile,
    blinkAmount,
    headX,
    headY,
    headZ,
    eyeX,
    eyeY,
    browHeight,
    elapsed,
  }) => {
    // Organic breathing, gentle happy bounce when laughing/smiling, & subtle 3D head parallax rotation
    const happyBounce = smile > 1.02 ? Math.abs(Math.sin(elapsed * 9.5)) * 0.011 : 0;
    headPivot.position.y = Math.sin(elapsed * 1.35) * 0.012 + happyBounce;
    headPivot.rotation.set(headX * 0.42, headY * 0.52, headZ * 0.48);

    // Exact eyelid alignment directly over each eye opening (zero forehead or cheek bleed)
    const eyeBox = getEyeBoxWorld(currentLandmarks);
    const lp = landmarkToLocal(currentLandmarks.leftEye.x, currentLandmarks.leftEye.y, 0.018);
    const rp = landmarkToLocal(currentLandmarks.rightEye.x, currentLandmarks.rightEye.y, 0.018);

    const blinkVis = Math.max(0, Math.min(1, blinkAmount));
    const lidOpacity = blinkVis < 0.04 ? 0 : Math.min(1, blinkVis * 1.25);
    leftLidMat.opacity = lidOpacity;
    rightLidMat.opacity = lidOpacity;

    const lScaleY = eyeBox.leftH * (0.04 + blinkVis * 0.98);
    const rScaleY = eyeBox.rightH * (0.04 + blinkVis * 0.98);
    leftLid.scale.set(eyeBox.leftW, lScaleY, 1);
    rightLid.scale.set(eyeBox.rightW, rScaleY, 1);

    if (isRobot) {
      // Symmetrical robotic shutter blink centered directly on each glowing cyan ring
      leftLid.position.set(lp.x, lp.y, lp.z);
      rightLid.position.set(rp.x, rp.y, rp.z);
    } else {
      // Human upper eyelid descends from upper lashline cleanly to dead-center of the eye when fully closed
      leftLid.position.set(lp.x, lp.y + (eyeBox.leftH - lScaleY) * 0.5, lp.z);
      rightLid.position.set(rp.x, rp.y + (eyeBox.rightH - rScaleY) * 0.5, rp.z);
    }

    // Subtle iris catchlights for human portraits only (keep Chris's glowing robot eyes clean)
    catchMat.opacity = isRobot ? 0 : (1 - blinkVis) * 0.45;
    leftCatch.position.set(
      lp.x + eyeBox.leftW * 0.06 + eyeX * 0.012,
      lp.y + eyeBox.leftH * 0.08 + eyeY * 0.008,
      lp.z + 0.005
    );
    rightCatch.position.set(
      rp.x + eyeBox.rightW * 0.06 + eyeX * 0.012,
      rp.y + eyeBox.rightH * 0.08 + eyeY * 0.008,
      rp.z + 0.005
    );

    // Real-time vertex jaw, cheek & brow micro-deformation on the portrait mesh
    const mx = currentLandmarks.mouth.x;
    const my = currentLandmarks.mouth.y;
    const mHalfW = currentLandmarks.mouthWidth * 0.58;
    const jawDelta = isRobot ? jawOpen * 0.024 : jawOpen * 0.056;
    const smileDelta = isRobot ? 0 : (smile - 0.3) * 0.02;
    const browDelta = isRobot ? 0 : browHeight * 0.28;
    const avgEyeY = (currentLandmarks.leftEye.y + currentLandmarks.rightEye.y) * 0.5;
    const browCenterY = avgEyeY - Math.max(0.035, eyeBox.lry * 2.1);

    for (let i = 0; i < vertexCount; i++) {
      const bx = basePositions[i * 3];
      const by = basePositions[i * 3 + 1];
      const bz = basePositions[i * 3 + 2];
      const u = uvAttr.getX(i);
      const imgY = 1 - uvAttr.getY(i);

      let dy = 0;
      let dz = 0;

      // Elastic lower-lip & chin descent centered directly under the mouth
      if (jawDelta > 0.002 && imgY >= my - 0.008 && imgY <= my + 0.14) {
        const rx = (u - mx) / Math.max(0.035, mHalfW * 1.45);
        const ry = (imgY - (my + 0.038)) / 0.07;
        const w = Math.exp(-(rx * rx + ry * ry) * 1.5);
        dy -= jawDelta * w;
        dz -= jawDelta * 0.15 * w;
      }

      // Gentle cheek & mouth-corner lift for [SMILE]/[LAUGH]
      if (Math.abs(smileDelta) > 0.001 && imgY >= my - 0.07 && imgY <= my + 0.05) {
        const cornerDist = Math.min(
          ((u - (mx - mHalfW * 0.95)) / 0.055) ** 2,
          ((u - (mx + mHalfW * 0.95)) / 0.055) ** 2
        );
        const cyDist = ((imgY - my) / 0.05) ** 2;
        const sw = Math.exp(-(cornerDist + cyDist));
        dy += smileDelta * sw;
      }

      // Subtle brow arch elevation relative to each portrait's actual eye height
      if (Math.abs(browDelta) > 0.0005 && imgY >= browCenterY - 0.04 && imgY <= browCenterY + 0.04) {
        const bLx = (u - currentLandmarks.leftEye.x) / 0.055;
        const bRx = (u - currentLandmarks.rightEye.x) / 0.055;
        const bY = (imgY - browCenterY) / 0.03;
        const bw = Math.exp(-(bLx * bLx + bY * bY)) + Math.exp(-(bRx * bRx + bY * bY));
        dy += browDelta * bw;
      }

      posAttr.setXYZ(i, bx, by + dy, bz + dz);
    }
    posAttr.needsUpdate = true;

    // Exact mouth overlay locked corner-to-corner on each receptionist's actual lips
    const mp = landmarkToLocal(mx, my, 0.016);
    const mouthBox = getMouthBoxWorld(currentLandmarks);
    const mw = mouthBox.baseW * (0.94 + (mouthWidth - 1) * 0.22);
    const mh = isRobot
      ? mouthBox.baseH * (0.58 + jawOpen * 0.85)
      : mouthBox.baseH * (0.42 + jawOpen * 0.95);
    mouthMesh.position.set(mp.x, mp.y - jawOpen * mouthBox.baseH * 0.14, mp.z);
    mouthMesh.scale.set(mw, mh, 1);
    // Keep neutral portrait lips untouched when silent; blend in cleanly as mouth opens
    mouthMat.opacity = Math.min(0.96, Math.max(0, (jawOpen - 0.03) * 4.8));
  };

  const dispose = () => {
    planeGeo.dispose();
    portraitMat.dispose();
    portraitTex.dispose();
    lidGeo.dispose();
    leftLidMat.dispose();
    rightLidMat.dispose();
    leftLidTex.dispose();
    rightLidTex.dispose();
    catchGeo.dispose();
    catchMat.dispose();
    catchlightTex.dispose();
    mouthGeo.dispose();
    mouthMat.dispose();
    mouthOverlayTex.dispose();
  };

  return {
    rootGroup,
    update,
    setLandmarks,
    dispose,
  };
}
