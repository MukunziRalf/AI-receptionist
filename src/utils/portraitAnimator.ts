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
  leftEye: { x: 0.41, y: 0.328 },
  rightEye: { x: 0.574, y: 0.329 },
  mouth: { x: 0.488, y: 0.449 },
  mouthWidth: 0.142,
  eyeRadius: 0.048,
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
    // Feathered curved upper eyelid matching sampled portrait skin tone
    const grad = ctx.createRadialGradient(64, 42, 10, 64, 48, 58);
    grad.addColorStop(0, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0.98)`);
    grad.addColorStop(0.68, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0.92)`);
    grad.addColorStop(1, `rgba(${skinColor.r}, ${skinColor.g}, ${skinColor.b}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(64, 48, 56, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dark lash crease along lower edge when closed
    ctx.strokeStyle = 'rgba(28, 18, 16, 0.72)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(22, 62);
    ctx.quadraticCurveTo(64, 72, 106, 62);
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
    el.crossOrigin = 'anonymous';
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
  }

  let currentLandmarks: PortraitLandmarks = { ...options.landmarks };

  // Sample skin & lip tones directly from the portrait for seamless blending
  const leftSkin = sampleAverageRgb(
    ctx,
    currentLandmarks.leftEye.x,
    currentLandmarks.leftEye.y - currentLandmarks.eyeRadius * 1.15,
    cw,
    ch
  );
  const rightSkin = sampleAverageRgb(
    ctx,
    currentLandmarks.rightEye.x,
    currentLandmarks.rightEye.y - currentLandmarks.eyeRadius * 1.15,
    cw,
    ch
  );
  const lipRgb = sampleAverageRgb(
    ctx,
    currentLandmarks.mouth.x,
    currentLandmarks.mouth.y + 0.018,
    cw,
    ch
  );

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  const portraitTex = new THREE.CanvasTexture(canvas);
  portraitTex.colorSpace = THREE.SRGBColorSpace;
  portraitTex.anisotropy = maxAniso;

  const leftLidTex = createEyelidTexture(leftSkin);
  const rightLidTex = createEyelidTexture(rightSkin);
  const mouthOverlayTex = createMouthOverlayTexture(lipRgb);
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
    roughness: 0.62,
    metalness: 0.02,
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
    const eyeW = currentLandmarks.eyeRadius * 2.15 * planeWidth;
    const eyeH = currentLandmarks.eyeRadius * 1.45 * planeHeight;

    const lp = landmarkToLocal(currentLandmarks.leftEye.x, currentLandmarks.leftEye.y, 0.018);
    leftLid.position.set(lp.x, lp.y + eyeH * 0.25, lp.z);
    leftLid.scale.set(eyeW, eyeH, 1);

    const rp = landmarkToLocal(currentLandmarks.rightEye.x, currentLandmarks.rightEye.y, 0.018);
    rightLid.position.set(rp.x, rp.y + eyeH * 0.25, rp.z);
    rightLid.scale.set(eyeW, eyeH, 1);

    leftCatch.position.set(lp.x + 0.014, lp.y + 0.014, lp.z + 0.004);
    rightCatch.position.set(rp.x + 0.014, rp.y + 0.014, rp.z + 0.004);

    const mp = landmarkToLocal(currentLandmarks.mouth.x, currentLandmarks.mouth.y, 0.016);
    const mw = currentLandmarks.mouthWidth * planeWidth;
    mouthMesh.position.set(mp.x, mp.y, mp.z);
    mouthMesh.scale.set(mw, mw * 0.55, 1);
  };

  syncAccessoryPositions();

  const setLandmarks = (landmarks: PortraitLandmarks) => {
    currentLandmarks = { ...landmarks };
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
    // Organic breathing & subtle 3D head parallax rotation
    headPivot.position.y = Math.sin(elapsed * 1.35) * 0.012;
    headPivot.rotation.set(headX * 0.42, headY * 0.52, headZ * 0.48);

    // Smooth eyelid descent & opacity during blink
    const eyeH = currentLandmarks.eyeRadius * 1.5 * planeHeight;
    const eyeW = currentLandmarks.eyeRadius * 2.15 * planeWidth;
    const lp = landmarkToLocal(currentLandmarks.leftEye.x, currentLandmarks.leftEye.y, 0.018);
    const rp = landmarkToLocal(currentLandmarks.rightEye.x, currentLandmarks.rightEye.y, 0.018);

    const blinkVis = Math.max(0, Math.min(1, blinkAmount));
    leftLidMat.opacity = blinkVis * 0.96;
    rightLidMat.opacity = blinkVis * 0.96;
    const lidScaleY = eyeH * (0.25 + blinkVis * 0.92);
    const lidShiftY = eyeH * 0.36 * (1 - blinkVis);
    leftLid.scale.set(eyeW, lidScaleY, 1);
    rightLid.scale.set(eyeW, lidScaleY, 1);
    leftLid.position.set(lp.x, lp.y + lidShiftY, lp.z);
    rightLid.position.set(rp.x, rp.y + lidShiftY, rp.z);

    // Eye catchlights follow pointer gaze & fade out when blinking
    catchMat.opacity = (1 - blinkVis) * 0.55;
    leftCatch.position.set(lp.x + 0.012 + eyeX * 0.016, lp.y + 0.012 + eyeY * 0.012, lp.z + 0.005);
    rightCatch.position.set(rp.x + 0.012 + eyeX * 0.016, rp.y + 0.012 + eyeY * 0.012, rp.z + 0.005);

    // Real-time vertex jaw, cheek & brow micro-deformation on the portrait mesh
    const mx = currentLandmarks.mouth.x;
    const my = currentLandmarks.mouth.y;
    const mHalfW = currentLandmarks.mouthWidth * 0.72;
    const jawDelta = jawOpen * 0.068;
    const smileDelta = (smile - 0.3) * 0.018;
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

      // Gentle cheek & mouth-corner lift for [SMILE] / soften for [EMPATHETIC]
      if (Math.abs(smileDelta) > 0.001 && imgY >= my - 0.07 && imgY <= my + 0.05) {
        const cornerDist = Math.min(
          ((u - (mx - mHalfW * 0.9)) / 0.06) ** 2,
          ((u - (mx + mHalfW * 0.9)) / 0.06) ** 2
        );
        const cyDist = ((imgY - my) / 0.05) ** 2;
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
