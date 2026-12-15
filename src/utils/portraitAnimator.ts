import * as THREE from 'three';

export interface PortraitLandmarks {
  leftEye: { x: number; y: number };
  rightEye: { x: number; y: number };
  mouth: { x: number; y: number };
  mouthWidth: number;
  eyeRadius: number;
}

export const DEFAULT_STUDIO_PORTRAIT_URL = '/assets/aistudio/image_79e10efc.png';

// Exact pixel-verified landmarks for /assets/aistudio/image_79e10efc.png (740x740)
export const STUDIO_PORTRAIT_LANDMARKS: PortraitLandmarks = {
  leftEye: { x: 0.412, y: 0.328 },
  rightEye: { x: 0.575, y: 0.328 },
  mouth: { x: 0.496, y: 0.452 },
  mouthWidth: 0.142,
  eyeRadius: 0.044,
};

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

function createEyelidTexture(skinColor: { r: number; g: number; b: number }): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 96);
    // Feathered curved eyelid centered directly over the iris/sclera
    const grad = ctx.createRadialGradient(64, 48, 14, 64, 48, 56);
    grad.addColorStop(0, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 1)`);
    grad.addColorStop(0.68, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0.94)`);
    grad.addColorStop(1, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(64, 48, 54, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft closed lash curve across the lower eye crease
    ctx.strokeStyle = 'rgba(28, 18, 16, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(22, 54);
    ctx.quadraticCurveTo(64, 66, 106, 54);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMouthOverlayTexture(lipColor: { r: number; g: number; b: number }): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 192, 128);

    // Outer lip-color feather so mouth opening blends organically with portrait lips
    const outerGrad = ctx.createRadialGradient(96, 64, 18, 96, 64, 76);
    outerGrad.addColorStop(0, `rgba(${lipColor.r}, ${lipColor.g}, ${lipColor.b}, 0.95)`);
    outerGrad.addColorStop(0.65, `rgba(${lipColor.r}, ${lipColor.g}, ${lipColor.b}, 0.7)`);
    outerGrad.addColorStop(1, `rgba(${lipColor.r}, ${lipColor.g}, ${lipColor.b}, 0)`);
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.ellipse(96, 64, 74, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft inner oral cavity
    const innerGrad = ctx.createRadialGradient(96, 64, 8, 96, 64, 52);
    innerGrad.addColorStop(0, 'rgba(34, 10, 14, 0.98)');
    innerGrad.addColorStop(0.75, 'rgba(62, 18, 24, 0.94)');
    innerGrad.addColorStop(1, 'rgba(95, 32, 36, 0)');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.ellipse(96, 64, 56, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clean upper teeth arc inside upper portion of cavity
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(96, 64, 52, 26, 0, 0, Math.PI * 2);
    ctx.clip();
    const teethGrad = ctx.createLinearGradient(0, 38, 0, 58);
    teethGrad.addColorStop(0, 'rgba(248, 249, 252, 0.95)');
    teethGrad.addColorStop(1, 'rgba(225, 228, 236, 0.78)');
    ctx.fillStyle = teethGrad;
    ctx.beginPath();
    ctx.ellipse(96, 44, 40, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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
  }
): Promise<PortraitRig> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (/^https?:\/\//i.test(imageSrc) && !imageSrc.startsWith(window.location.origin)) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load portrait image.'));
    el.src = imageSrc;
  });

  const maxSide = 896;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 740, img.naturalHeight || 740));
  const cw = Math.max(128, Math.round((img.naturalWidth || 740) * scale));
  const ch = Math.max(128, Math.round((img.naturalHeight || 740) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, 0, 0, cw, ch);

  if (options.removeCheckerboard) {
    stripCheckerboardBackground(ctx, cw, ch);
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
    // Sample warm under-eye cheek + bridge of nose so eyelids match true facial skin tone
    const bridgeX = (lm.leftEye.x + lm.rightEye.x) * 0.5;
    const bridgeY = (lm.leftEye.y + lm.rightEye.y) * 0.5 + 0.02;
    const bridgeSkin = sampleAverageRgb(ctx, bridgeX, bridgeY, cw, ch, 4);
    const underLeft = sampleAverageRgb(
      ctx,
      lm.leftEye.x,
      lm.leftEye.y + lm.eyeRadius * 0.95,
      cw,
      ch,
      4
    );
    const underRight = sampleAverageRgb(
      ctx,
      lm.rightEye.x,
      lm.rightEye.y + lm.eyeRadius * 0.95,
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
    const lipRgb = sampleAverageRgb(ctx, lm.mouth.x, lm.mouth.y + 0.015, cw, ch, 3);
    return { leftSkin, rightSkin, lipRgb };
  };

  const initialTones = sampleSkinAndLipTones(currentLandmarks);

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  const portraitTex = new THREE.CanvasTexture(canvas);
  portraitTex.colorSpace = THREE.SRGBColorSpace;
  portraitTex.anisotropy = maxAniso;

  let leftLidTex = createEyelidTexture(initialTones.leftSkin);
  let rightLidTex = createEyelidTexture(initialTones.rightSkin);
  let mouthOverlayTex = createMouthOverlayTexture(initialTones.lipRgb);
  const catchlightTex = createCatchlightTexture();

  // Compute aspect-correct portrait plane dimensions
  const aspect = cw / ch;
  const planeHeight = 2.02;
  const planeWidth = planeHeight * aspect;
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

  const syncAccessoryPositions = () => {
    const eyeW = currentLandmarks.eyeRadius * 1.95 * planeWidth;
    const eyeH = currentLandmarks.eyeRadius * 1.18 * planeHeight;

    const lp = landmarkToLocal(currentLandmarks.leftEye.x, currentLandmarks.leftEye.y, 0.018);
    leftLid.position.set(lp.x, lp.y + eyeH * 0.25, lp.z);
    leftLid.scale.set(eyeW, eyeH, 1);

    const rp = landmarkToLocal(currentLandmarks.rightEye.x, currentLandmarks.rightEye.y, 0.018);
    rightLid.position.set(rp.x, rp.y + eyeH * 0.25, rp.z);
    rightLid.scale.set(eyeW, eyeH, 1);

    leftCatch.position.set(lp.x + 0.012, lp.y + 0.01, lp.z + 0.004);
    rightCatch.position.set(rp.x + 0.012, rp.y + 0.01, rp.z + 0.004);

    const mp = landmarkToLocal(currentLandmarks.mouth.x, currentLandmarks.mouth.y, 0.016);
    const mw = currentLandmarks.mouthWidth * planeWidth;
    mouthMesh.position.set(mp.x, mp.y, mp.z);
    mouthMesh.scale.set(mw, mw * 0.55, 1);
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
    const nextLeftTex = createEyelidTexture(nextTones.leftSkin);
    const nextRightTex = createEyelidTexture(nextTones.rightSkin);
    const nextMouthTex = createMouthOverlayTexture(nextTones.lipRgb);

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

    // Smooth eyelid descent directly over the iris (never above the eye onto the forehead)
    const eyeH = currentLandmarks.eyeRadius * 1.18 * planeHeight;
    const eyeW = currentLandmarks.eyeRadius * 1.95 * planeWidth;
    const lp = landmarkToLocal(currentLandmarks.leftEye.x, currentLandmarks.leftEye.y, 0.018);
    const rp = landmarkToLocal(currentLandmarks.rightEye.x, currentLandmarks.rightEye.y, 0.018);

    const blinkVis = Math.max(0, Math.min(1, blinkAmount));
    leftLidMat.opacity = blinkVis < 0.04 ? 0 : Math.min(1, blinkVis * 1.15);
    rightLidMat.opacity = blinkVis < 0.04 ? 0 : Math.min(1, blinkVis * 1.15);
    const lidScaleY = eyeH * (0.06 + blinkVis * 1.02);
    // Upper edge stays at upper lashline (eyeCenter + eyeH*0.42), expanding downward over the iris
    const lidCenterOffset = eyeH * 0.42 - lidScaleY * 0.45;
    leftLid.scale.set(eyeW, lidScaleY, 1);
    rightLid.scale.set(eyeW, lidScaleY, 1);
    leftLid.position.set(lp.x, lp.y + lidCenterOffset, lp.z);
    rightLid.position.set(rp.x, rp.y + lidCenterOffset, rp.z);

    // Eye catchlights follow pointer gaze & fade out when blinking
    catchMat.opacity = (1 - blinkVis) * 0.48;
    leftCatch.position.set(lp.x + 0.01 + eyeX * 0.014, lp.y + 0.008 + eyeY * 0.01, lp.z + 0.005);
    rightCatch.position.set(rp.x + 0.01 + eyeX * 0.014, rp.y + 0.008 + eyeY * 0.01, rp.z + 0.005);

    // Real-time vertex jaw, cheek & brow micro-deformation on the portrait mesh
    const mx = currentLandmarks.mouth.x;
    const my = currentLandmarks.mouth.y;
    const mHalfW = currentLandmarks.mouthWidth * 0.72;
    const jawDelta = jawOpen * 0.068;
    const smileDelta = (smile - 0.3) * 0.022;
    const browDelta = browHeight * 0.32;

    for (let i = 0; i < vertexCount; i++) {
      const bx = basePositions[i * 3];
      const by = basePositions[i * 3 + 1];
      const bz = basePositions[i * 3 + 2];
      const u = uvAttr.getX(i);
      const imgY = 1 - uvAttr.getY(i);

      let dy = 0;
      let dz = 0;

      // Elastic lower-lip & chin descent during speech
      if (jawDelta > 0.002 && imgY >= my - 0.01 && imgY <= my + 0.16) {
        const rx = (u - mx) / (mHalfW * 1.65);
        const ry = (imgY - (my + 0.045)) / 0.085;
        const w = Math.exp(-(rx * rx + ry * ry) * 1.4);
        dy -= jawDelta * w;
        dz -= jawDelta * 0.18 * w;
      }

      // Gentle cheek & mouth-corner lift for [SMILE]/[LAUGH] / soften for [EMPATHETIC]
      if (Math.abs(smileDelta) > 0.001 && imgY >= my - 0.075 && imgY <= my + 0.055) {
        const cornerDist = Math.min(
          ((u - (mx - mHalfW * 0.9)) / 0.065) ** 2,
          ((u - (mx + mHalfW * 0.9)) / 0.065) ** 2
        );
        const cyDist = ((imgY - my) / 0.055) ** 2;
        const sw = Math.exp(-(cornerDist + cyDist));
        dy += smileDelta * sw;
      }

      // Subtle brow arch elevation for [SURPRISED] / expressive emphasis
      if (Math.abs(browDelta) > 0.0005 && imgY >= 0.21 && imgY <= 0.31) {
        const bLx = (u - currentLandmarks.leftEye.x) / 0.065;
        const bRx = (u - currentLandmarks.rightEye.x) / 0.065;
        const bY = (imgY - 0.265) / 0.035;
        const bw = Math.exp(-(bLx * bLx + bY * bY)) + Math.exp(-(bRx * bRx + bY * bY));
        dy += browDelta * bw;
      }

      posAttr.setXYZ(i, bx, by + dy, bz + dz);
    }
    posAttr.needsUpdate = true;

    // Synchronize smooth oral cavity overlay with lip deformation
    const mp = landmarkToLocal(mx, my, 0.016);
    const mw = currentLandmarks.mouthWidth * planeWidth * (0.9 + (mouthWidth - 1) * 0.45);
    const mh = mw * (0.14 + jawOpen * 0.62);
    mouthMesh.position.set(mp.x, mp.y - jawOpen * 0.022, mp.z);
    mouthMesh.scale.set(mw, mh, 1);
    // Keep neutral portrait lips untouched when silent; blend in smoothly as mouth opens
    mouthMat.opacity = Math.min(0.95, Math.max(0, (jawOpen - 0.035) * 4.5));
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
