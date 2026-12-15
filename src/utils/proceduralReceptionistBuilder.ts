import * as THREE from 'three';

export interface ProceduralReceptionistRig {
  avatarRoot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  leftUpperLid: THREE.Mesh;
  rightUpperLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  leftCheek: THREE.Mesh;
  rightCheek: THREE.Mesh;
  cheekMat: THREE.MeshStandardMaterial;
  mouthGroup: THREE.Group;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
  mouthCavity: THREE.Mesh;
  upperTeeth: THREE.Mesh;
  browBaseY: number;
  browBaseRotZ: number;
  cheekBaseY: number;
  lidOpenRotX: number;
  dispose: () => void;
}

function createSkinTextures(): {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  if (actx) {
    // Soft warm animated-portrait peach skin tone
    const baseGrad = actx.createLinearGradient(0, 0, 0, size);
    baseGrad.addColorStop(0, '#F4C9B2');
    baseGrad.addColorStop(0.52, '#EFBFAA');
    baseGrad.addColorStop(1, '#E4AD92');
    actx.fillStyle = baseGrad;
    actx.fillRect(0, 0, size, size);

    // Rosy peach cheek & nose warmth (UV center near 0.5, 0.5)
    const addFlush = (cx: number, cy: number, r: number, rgba: string) => {
      const g = actx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      g.addColorStop(0, rgba);
      g.addColorStop(1, 'rgba(235, 155, 140, 0)');
      actx.fillStyle = g;
      actx.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    addFlush(size * 0.41, size * 0.56, size * 0.085, 'rgba(232, 128, 114, 0.28)');
    addFlush(size * 0.59, size * 0.56, size * 0.085, 'rgba(232, 128, 114, 0.28)');
    addFlush(size * 0.5, size * 0.52, size * 0.052, 'rgba(234, 146, 130, 0.22)');

    // Delicate faint nose & upper-cheek freckles
    const freckleOffsets = [
      [0.488, 0.505],
      [0.502, 0.498],
      [0.514, 0.508],
      [0.472, 0.525],
      [0.464, 0.534],
      [0.528, 0.524],
      [0.537, 0.533],
      [0.495, 0.518],
    ];
    actx.fillStyle = 'rgba(165, 96, 70, 0.34)';
    for (const [fx, fy] of freckleOffsets) {
      actx.beginPath();
      actx.arc(fx * size, fy * size, 1.35, 0, Math.PI * 2);
      actx.fill();
    }
  }

  if (rctx) {
    rctx.fillStyle = '#8C8C8C';
    rctx.fillRect(0, 0, size, size);
    const tZone = rctx.createRadialGradient(size * 0.5, size * 0.5, 18, size * 0.5, size * 0.5, 165);
    tZone.addColorStop(0, '#727272');
    tZone.addColorStop(1, '#949494');
    rctx.fillStyle = tZone;
    rctx.fillRect(0, 0, size, size);
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return { albedoMap, roughnessMap };
}

function createIrisTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Clean off-white sclera with delicate peripheral shadow
    const scleraGrad = ctx.createRadialGradient(128, 128, 36, 128, 128, 128);
    scleraGrad.addColorStop(0, '#FAFBFD');
    scleraGrad.addColorStop(0.65, '#F0F3F7');
    scleraGrad.addColorStop(1, '#DCE2EC');
    ctx.fillStyle = scleraGrad;
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;

    // Equirectangular sphere correction: scale X by 0.5 so angular width == angular height
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(0.5, 1.0);

    // Warm golden-amber & chestnut-hazel iris (angular radius ~31 deg -> ry = 44px)
    const irisR = 44;
    const irisGrad = ctx.createRadialGradient(0, 0, 14, 0, 0, irisR);
    irisGrad.addColorStop(0, '#1B110B');
    irisGrad.addColorStop(0.38, '#7A542B');
    irisGrad.addColorStop(0.72, '#5E3D1E');
    irisGrad.addColorStop(0.92, '#2B1A0E');
    irisGrad.addColorStop(1, '#1A100A');

    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(0, 0, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Fine golden-hazel iris stroma lines
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(205, 158, 96, 0.28)' : 'rgba(128, 86, 44, 0.24)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.lineTo(Math.cos(a) * (irisR - 4), Math.sin(a) * (irisR - 4));
      ctx.stroke();
    }

    // Large expressive dark pupil
    ctx.fillStyle = '#070607';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();

    // Dual crisp studio catchlights
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.arc(15, -15, 7.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(-13, 13, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHairTextures(): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  if (actx && bctx) {
    // Warm chestnut-taupe brunette matching the sculpted studio character
    actx.fillStyle = '#6A5145';
    actx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    const palette = ['#4A352C', '#5D453B', '#765B4E', '#8A6D5F', '#553E34'];
    for (let i = 0; i < 1100; i++) {
      const x = (((Math.sin(i * 19.13) * 43758.54) % 1) + 1) % 1;
      const px = x * size;
      actx.strokeStyle = palette[i % palette.length];
      actx.lineWidth = 1.1 + (i % 3) * 0.75;
      actx.globalAlpha = 0.62;
      actx.beginPath();
      actx.moveTo(px, 0);
      actx.bezierCurveTo(
        px + Math.sin(i) * 3.5,
        size * 0.33,
        px - Math.cos(i) * 3.5,
        size * 0.66,
        px,
        size
      );
      actx.stroke();

      const shade = 75 + (i % 8) * 20;
      bctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      bctx.lineWidth = 1.5;
      bctx.globalAlpha = 0.55;
      bctx.beginPath();
      bctx.moveTo(px, 0);
      bctx.lineTo(px, size);
      bctx.stroke();
    }
    actx.globalAlpha = 1;
    bctx.globalAlpha = 1;
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(2, 1);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1);

  return { albedoMap, bumpMap };
}

function createBlazerTextures(): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  if (actx && bctx) {
    // Sleek cool slate-dove grey suiting fabric
    actx.fillStyle = '#8B929B';
    actx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 3) {
      actx.fillStyle = y % 6 === 0 ? 'rgba(110, 118, 128, 0.16)' : 'rgba(205, 212, 222, 0.12)';
      actx.fillRect(0, y, size, 1);
      bctx.fillStyle = y % 6 === 0 ? '#747474' : '#8B8B8B';
      bctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 3) {
      actx.fillStyle = x % 6 === 0 ? 'rgba(110, 118, 128, 0.12)' : 'rgba(205, 212, 222, 0.10)';
      actx.fillRect(x, 0, 1, size);
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(5, 5);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5, 5);

  return { albedoMap, bumpMap };
}

function createShirtTextures(): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  if (actx && bctx) {
    actx.fillStyle = '#F7F8FB';
    actx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 4) {
      actx.fillStyle = y % 8 === 0 ? 'rgba(225, 232, 240, 0.25)' : 'rgba(255, 255, 255, 0.25)';
      actx.fillRect(0, y, size, 1);
      bctx.fillStyle = y % 8 === 0 ? '#767676' : '#8A8A8A';
      bctx.fillRect(0, y, size, 1);
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(5, 5);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5, 5);

  return { albedoMap, bumpMap };
}

function createStylizedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.415, 72, 56);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);

    // Appealing animated character proportions: soft rounded upper cheeks, gentle chin taper
    v.x *= 0.93;
    v.y *= 1.07;
    v.z *= 0.95;

    if (v.y < -0.02) {
      const jawT = Math.min(1, (-0.02 - v.y) / 0.41);
      const smoothJaw = jawT * jawT * (3 - 2 * jawT);
      v.x *= 1 - smoothJaw * 0.36;
      v.z *= 1 - smoothJaw * (v.z > 0 ? 0.13 : 0.25);

      const chinFocus = Math.exp(-((v.x * v.x) / 0.015 + ((v.y + 0.34) ** 2) / 0.009));
      if (v.z > 0) {
        v.z += chinFocus * 0.028;
      }
    }

    if (v.z > 0.06) {
      // Soft apple cheeks
      const cheekL = Math.exp(-(((v.x + 0.19) ** 2) / 0.017 + ((v.y + 0.025) ** 2) / 0.014));
      const cheekR = Math.exp(-(((v.x - 0.19) ** 2) / 0.017 + ((v.y + 0.025) ** 2) / 0.014));
      v.z += (cheekL + cheekR) * 0.026;
      v.x += (cheekR - cheekL) * 0.018;

      // Larger sculpted eye sockets for expressive stylized eyes
      const eyeL = Math.exp(-(((v.x + 0.142) ** 2) / 0.0072 + ((v.y - 0.048) ** 2) / 0.0052));
      const eyeR = Math.exp(-(((v.x - 0.142) ** 2) / 0.0072 + ((v.y - 0.048) ** 2) / 0.0052));
      v.z -= (eyeL + eyeR) * 0.056;

      // Cute rounded Pixar-style button nose
      const bridgeProfile =
        Math.exp(-((v.x * v.x) / 0.0018)) *
        Math.exp(-(((v.y - 0.012) ** 2) / 0.009)) *
        (v.y < 0.1 && v.y > -0.07 ? 1 : 0.15);
      const tipProfile = Math.exp(-((v.x * v.x) / 0.0024 + ((v.y + 0.045) ** 2) / 0.002));
      const wingL = Math.exp(-(((v.x + 0.044) ** 2) / 0.0007 + ((v.y + 0.054) ** 2) / 0.0009));
      const wingR = Math.exp(-(((v.x - 0.044) ** 2) / 0.0007 + ((v.y + 0.054) ** 2) / 0.0009));

      v.z += bridgeProfile * 0.042 + tipProfile * 0.068 + (wingL + wingR) * 0.022;

      // Soft brow arch
      const browArchL = Math.exp(-(((v.x + 0.142) ** 2) / 0.009 + ((v.y - 0.148) ** 2) / 0.0024));
      const browArchR = Math.exp(-(((v.x - 0.142) ** 2) / 0.009 + ((v.y - 0.148) ** 2) / 0.0024));
      v.z += (browArchL + browArchR) * 0.015;

      // Recessed mouth pocket so animated smile/teeth never clip face skin
      const mouthPocket = Math.exp(-((v.x * v.x) / 0.0052 + ((v.y + 0.155) ** 2) / 0.0014));
      v.z -= mouthPocket * 0.04;
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geo.computeVertexNormals();
  return geo;
}

function createTaperedStrandMesh(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusMid: number,
  radiusEnd: number,
  flattenZ: number,
  material: THREE.Material,
  tubularSegments = 40,
  radialSegments = 16
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position;
  const ringCount = radialSegments + 1;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const offset = new THREE.Vector3();

  for (let tIdx = 0; tIdx <= tubularSegments; tIdx++) {
    const t = tIdx / tubularSegments;
    curve.getPointAt(t, center);
    const radius =
      t < 0.45
        ? THREE.MathUtils.lerp(radiusStart, radiusMid, t / 0.45)
        : THREE.MathUtils.lerp(radiusMid, radiusEnd, (t - 0.45) / 0.55);

    for (let rIdx = 0; rIdx < ringCount; rIdx++) {
      const idx = tIdx * ringCount + rIdx;
      vertex.fromBufferAttribute(pos, idx);
      offset.subVectors(vertex, center);
      offset.multiplyScalar(radius);
      offset.z *= flattenZ;
      vertex.copy(center).add(offset);
      pos.setXYZ(idx, vertex.x, vertex.y, vertex.z);
    }
  }

  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Parametric tailored V-neck blazer torso geometry with a crisp open front V-cut
 * revealing the white collared shirt underneath, and meeting smoothly at the waist button.
 */
function createOpenBlazerTorsoGeometry(): THREE.BufferGeometry {
  const rows = 44;
  const cols = 56;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const profileAtY = (t: number): { y: number; rx: number; rz: number } => {
    // t = 0 (bottom hem y=-1.34) -> t = 1 (shoulder/neck collar y=-0.52)
    const y = THREE.MathUtils.lerp(-1.34, -0.52, t);
    let r = 0.41;
    if (t < 0.25) {
      // Hem flare to tailored waist
      r = THREE.MathUtils.lerp(0.41, 0.355, t / 0.25);
    } else if (t < 0.62) {
      // Waist up to chest/bust
      const k = (t - 0.25) / 0.37;
      r = THREE.MathUtils.lerp(0.355, 0.445, Math.sin((k * Math.PI) / 2));
    } else if (t < 0.86) {
      // Upper chest to shoulders
      const k = (t - 0.62) / 0.24;
      r = THREE.MathUtils.lerp(0.445, 0.395, k);
    } else {
      // Shoulder curve inward toward neck collar
      const k = (t - 0.86) / 0.14;
      r = THREE.MathUtils.lerp(0.395, 0.175, k * k * (3 - 2 * k));
    }
    return { y, rx: r * 1.18, rz: r * 0.66 };
  };

  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const { y, rx, rz } = profileAtY(t);

    // Above y = -1.04 (t ~ 0.365), front V-opening spreads cleanly from 0 rad to ~0.92 rad
    const vStartY = -1.05;
    let gapHalfAngle = 0;
    if (y > vStartY) {
      const vt = Math.min(1, (y - vStartY) / (-0.52 - vStartY));
      gapHalfAngle = 0.03 + vt * 0.82;
    }

    const angleStart = gapHalfAngle;
    const angleEnd = Math.PI * 2 - gapHalfAngle;

    for (let col = 0; col <= cols; col++) {
      const u = col / cols;
      const phi = THREE.MathUtils.lerp(angleStart, angleEnd, u);

      let x = rx * Math.sin(phi);
      let z = rz * Math.cos(phi);

      // Subtle bust contour on front upper torso
      if (z > 0.04 && y < -0.64 && y > -1.03) {
        const bustL = Math.exp(-(((x + 0.155) ** 2) / 0.028 + ((y + 0.85) ** 2) / 0.024));
        const bustR = Math.exp(-(((x - 0.155) ** 2) / 0.028 + ((y + 0.85) ** 2) / 0.024));
        z += (bustL + bustR) * 0.048;
      }

      // Slight raised tailored seam lip right along the open V-cut
      if (y > vStartY && (col === 0 || col === cols)) {
        z += 0.008;
      }

      positions.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const stride = cols + 1;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = (row + 1) * stride + col;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildProceduralReceptionist(renderer: THREE.WebGLRenderer): ProceduralReceptionistRig {
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  const skinTex = createSkinTextures();
  skinTex.albedoMap.anisotropy = maxAnisotropy;
  skinTex.roughnessMap.anisotropy = maxAnisotropy;

  const irisTex = createIrisTexture();
  irisTex.anisotropy = maxAnisotropy;

  const hairTex = createHairTextures();
  hairTex.albedoMap.anisotropy = maxAnisotropy;
  hairTex.bumpMap.anisotropy = maxAnisotropy;

  const blazerTex = createBlazerTextures();
  blazerTex.albedoMap.anisotropy = maxAnisotropy;
  blazerTex.bumpMap.anisotropy = maxAnisotropy;

  const shirtTex = createShirtTextures();
  shirtTex.albedoMap.anisotropy = maxAnisotropy;
  shirtTex.bumpMap.anisotropy = maxAnisotropy;

  // PBR Materials
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinTex.albedoMap,
    roughnessMap: skinTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
    clearcoat: 0.04,
    clearcoatRoughness: 0.65,
    sheen: 0.45,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color('#FFD9C6'),
  });

  const cheekMat = new THREE.MeshStandardMaterial({
    color: '#E58B7D',
    roughness: 0.65,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });

  const hairMat = new THREE.MeshPhysicalMaterial({
    map: hairTex.albedoMap,
    bumpMap: hairTex.bumpMap,
    bumpScale: 0.008,
    roughness: 0.42,
    metalness: 0.03,
    sheen: 0.55,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color('#C4A494'),
    anisotropy: 0.78,
    anisotropyRotation: Math.PI / 2,
    clearcoat: 0.08,
    clearcoatRoughness: 0.48,
  });

  const browMat = new THREE.MeshStandardMaterial({
    color: '#5C3D2E',
    roughness: 0.58,
    metalness: 0.02,
  });

  const lashMat = new THREE.MeshStandardMaterial({
    color: '#171212',
    roughness: 0.4,
    metalness: 0.04,
  });

  const blazerMat = new THREE.MeshPhysicalMaterial({
    map: blazerTex.albedoMap,
    bumpMap: blazerTex.bumpMap,
    bumpScale: 0.004,
    color: '#FFFFFF',
    roughness: 0.56,
    metalness: 0.04,
    sheen: 0.48,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#E2E8F0'),
    side: THREE.DoubleSide,
  });

  const shirtMat = new THREE.MeshPhysicalMaterial({
    map: shirtTex.albedoMap,
    bumpMap: shirtTex.bumpMap,
    bumpScale: 0.003,
    color: '#FFFFFF',
    roughness: 0.64,
    metalness: 0.0,
    sheen: 0.42,
    sheenRoughness: 0.52,
    sheenColor: new THREE.Color('#FFFFFF'),
    side: THREE.DoubleSide,
  });

  const pearlButtonMat = new THREE.MeshPhysicalMaterial({
    color: '#F1F5F9',
    roughness: 0.2,
    metalness: 0.04,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    iridescence: 0.45,
    iridescenceIOR: 1.35,
  });

  const pearlEarringMat = new THREE.MeshPhysicalMaterial({
    color: '#F8F6F2',
    roughness: 0.15,
    metalness: 0.03,
    clearcoat: 0.95,
    iridescence: 0.5,
  });

  const lipMat = new THREE.MeshPhysicalMaterial({
    color: '#D4736A',
    roughness: 0.3,
    metalness: 0.02,
    clearcoat: 0.3,
    clearcoatRoughness: 0.35,
  });

  const mouthCavityMat = new THREE.MeshBasicMaterial({ color: '#331117' });
  const teethMat = new THREE.MeshPhysicalMaterial({
    color: '#FAFBFD',
    roughness: 0.18,
    clearcoat: 0.4,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    map: irisTex,
    roughness: 0.1,
    metalness: 0.02,
  });

  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: '#FFFFFF',
    roughness: 0.03,
    metalness: 0.0,
    transparent: true,
    opacity: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
  });

  const avatarRoot = new THREE.Group();

  // 1. Torso: Slender Neck + Crisp White Collared Shirt + Tailored Cool-Grey Blazer + White Cuffs
  const torsoGroup = new THREE.Group();
  avatarRoot.add(torsoGroup);

  // Smooth Slender Neck
  const neckPoints = [
    new THREE.Vector2(0.01, -0.78),
    new THREE.Vector2(0.24, -0.73),
    new THREE.Vector2(0.16, -0.58),
    new THREE.Vector2(0.118, -0.47),
    new THREE.Vector2(0.112, -0.32),
    new THREE.Vector2(0.125, -0.16),
    new THREE.Vector2(0.01, -0.14),
  ];
  const neckGeo = new THREE.LatheGeometry(neckPoints, 48);
  neckGeo.scale(0.94, 1, 0.88);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.castShadow = true;
  neck.receiveShadow = true;
  torsoGroup.add(neck);

  // Inner Crisp White Shirt Front (visible inside the blazer's open V-neckline)
  const shirtProfile = [
    new THREE.Vector2(0.01, -1.26),
    new THREE.Vector2(0.36, -1.22),
    new THREE.Vector2(0.34, -1.03),
    new THREE.Vector2(0.405, -0.84),
    new THREE.Vector2(0.41, -0.71),
    new THREE.Vector2(0.32, -0.59),
    new THREE.Vector2(0.165, -0.53),
    new THREE.Vector2(0.01, -0.53),
  ];
  const innerShirtGeo = new THREE.LatheGeometry(shirtProfile, 48);
  innerShirtGeo.scale(1.14, 1.0, 0.62);
  // Subtle V-neck skin notch at upper chest so neck/collarbone transition looks natural
  const sPos = innerShirtGeo.attributes.position;
  const sv = new THREE.Vector3();
  for (let i = 0; i < sPos.count; i++) {
    sv.fromBufferAttribute(sPos, i);
    if (sv.z > 0.04 && sv.y > -0.66 && Math.abs(sv.x) < 0.075) {
      const notch = (1 - Math.abs(sv.x) / 0.075) * Math.max(0, (sv.y + 0.66) / 0.14);
      sv.z -= notch * 0.05;
      sv.y -= notch * 0.025;
    }
    sPos.setXYZ(i, sv.x, sv.y, sv.z);
  }
  innerShirtGeo.computeVertexNormals();
  const innerShirt = new THREE.Mesh(innerShirtGeo, shirtMat);
  innerShirt.castShadow = true;
  innerShirt.receiveShadow = true;
  torsoGroup.add(innerShirt);

  // Inner White Shirt Collar Stand & Crisp Pointed Wings
  const shirtCollarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.082, -0.56, 0.105),
    new THREE.Vector3(-0.145, -0.505, -0.01),
    new THREE.Vector3(0, -0.475, -0.135),
    new THREE.Vector3(0.145, -0.505, -0.01),
    new THREE.Vector3(0.082, -0.56, 0.105),
  ]);
  const shirtCollar = new THREE.Mesh(
    new THREE.TubeGeometry(shirtCollarCurve, 32, 0.022, 12, false),
    shirtMat
  );
  shirtCollar.castShadow = true;
  torsoGroup.add(shirtCollar);

  // Subtle White Center Shirt Placket + Small White Buttons inside V-Opening
  const shirtPlacket = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.42, 0.01), shirtMat);
  shirtPlacket.position.set(0, -0.82, 0.256);
  shirtPlacket.rotation.x = 0.06;
  torsoGroup.add(shirtPlacket);

  const smallBtnGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.006, 16);
  smallBtnGeo.rotateX(Math.PI / 2);
  [-0.75, -0.87].forEach((by, idx) => {
    const sb = new THREE.Mesh(smallBtnGeo, pearlButtonMat);
    sb.position.set(0, by, idx === 0 ? 0.256 : 0.264);
    torsoGroup.add(sb);
  });

  // Outer Tailored Cool-Grey Blazer Torso (with clean V-neck cut)
  const blazerTorsoGeo = createOpenBlazerTorsoGeometry();
  const blazerTorso = new THREE.Mesh(blazerTorsoGeo, blazerMat);
  blazerTorso.castShadow = true;
  blazerTorso.receiveShadow = true;
  torsoGroup.add(blazerTorso);

  // Prominent Single Waist Button where the Blazer Closes
  const jacketButtonGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.012, 24);
  jacketButtonGeo.rotateX(Math.PI / 2);
  const jacketButton = new THREE.Mesh(jacketButtonGeo, pearlButtonMat);
  jacketButton.position.set(-0.01, -1.11, 0.242);
  torsoGroup.add(jacketButton);

  // Tailored Blazer Back Collar + Beveled Notched Lapels (Left & Right)
  const blazerNeckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.14, -0.535, 0.075),
    new THREE.Vector3(-0.175, -0.51, -0.04),
    new THREE.Vector3(0, -0.485, -0.155),
    new THREE.Vector3(0.175, -0.51, -0.04),
    new THREE.Vector3(0.14, -0.535, 0.075),
  ]);
  const blazerBackCollar = new THREE.Mesh(
    new THREE.TubeGeometry(blazerNeckCurve, 32, 0.028, 12, false),
    blazerMat
  );
  blazerBackCollar.castShadow = true;
  torsoGroup.add(blazerBackCollar);

  const buildNotchedLapel = (side: -1 | 1) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    // Upper collar notch
    shape.lineTo(side * 0.145, -0.025);
    shape.lineTo(side * 0.125, -0.068);
    shape.lineTo(side * 0.088, -0.064);
    // Outer notched lapel point curving down to V-closure
    shape.lineTo(side * 0.175, -0.115);
    shape.quadraticCurveTo(side * 0.13, -0.34, side * 0.012, -0.515);
    shape.lineTo(0, -0.515);
    shape.quadraticCurveTo(side * 0.025, -0.25, 0, 0);

    const lapelGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 3,
      curveSegments: 16,
    });
    const lapel = new THREE.Mesh(lapelGeo, blazerMat);
    lapel.position.set(side * 0.125, -0.535, 0.165);
    lapel.rotation.x = -0.22;
    lapel.rotation.y = side * -0.44;
    lapel.rotation.z = side * 0.19;
    lapel.castShadow = true;
    lapel.receiveShadow = true;
    torsoGroup.add(lapel);
  };
  buildNotchedLapel(-1);
  buildNotchedLapel(1);

  // Tailored 3/4 Grey Blazer Sleeves + Rolled White Cuffs + White Inner Forearms
  const buildSleeveAndCuff = (side: -1 | 1) => {
    const sleevePoints = [
      new THREE.Vector3(side * 0.41, -0.635, -0.01),
      new THREE.Vector3(side * 0.515, -0.74, 0.0),
      new THREE.Vector3(side * 0.56, -0.94, 0.015),
      new THREE.Vector3(side * 0.575, -1.11, 0.03),
    ];
    const greySleeve = createTaperedStrandMesh(
      sleevePoints,
      0.132,
      0.112,
      0.095,
      0.9,
      blazerMat,
      28,
      24
    );
    torsoGroup.add(greySleeve);

    // Rolled crisp white cuff ring
    const cuffGeo = new THREE.TorusGeometry(0.095, 0.026, 16, 28);
    const cuff = new THREE.Mesh(cuffGeo, shirtMat);
    cuff.position.set(side * 0.576, -1.11, 0.03);
    cuff.rotation.x = Math.PI / 2 - 0.08;
    cuff.rotation.y = side * -0.08;
    cuff.scale.set(1.05, 0.92, 1.15);
    cuff.castShadow = true;
    torsoGroup.add(cuff);

    // Lower white inner sleeve below rolled cuff
    const lowerArmPoints = [
      new THREE.Vector3(side * 0.575, -1.11, 0.03),
      new THREE.Vector3(side * 0.578, -1.24, 0.04),
      new THREE.Vector3(side * 0.58, -1.34, 0.045),
    ];
    const lowerWhiteSleeve = createTaperedStrandMesh(
      lowerArmPoints,
      0.084,
      0.08,
      0.075,
      0.92,
      shirtMat,
      16,
      20
    );
    torsoGroup.add(lowerWhiteSleeve);
  };
  buildSleeveAndCuff(-1);
  buildSleeveAndCuff(1);

  // 2. Articulated Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.16, 0);
  avatarRoot.add(headGroup);

  const headGeo = createStylizedHeadGeometry();
  const sculptedHead = new THREE.Mesh(headGeo, skinMat);
  sculptedHead.castShadow = true;
  sculptedHead.receiveShadow = true;
  headGroup.add(sculptedHead);

  // Rounded Ears + Sculptural Pearl Cabochon Earrings
  const earGeo = new THREE.SphereGeometry(0.076, 20, 16);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.scale.set(0.42, 1.08, 0.58);
  leftEar.position.set(-0.372, -0.008, -0.015);
  leftEar.rotation.z = 0.12;
  headGroup.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.scale.set(0.42, 1.08, 0.58);
  rightEar.position.set(0.372, -0.008, -0.015);
  rightEar.rotation.z = -0.12;
  headGroup.add(rightEar);

  const earringGeo = new THREE.SphereGeometry(0.034, 20, 16);
  const leftEarring = new THREE.Mesh(earringGeo, pearlEarringMat);
  leftEarring.scale.set(0.58, 1.08, 0.85);
  leftEarring.position.set(-0.378, -0.088, 0.005);
  leftEarring.rotation.y = 0.22;
  headGroup.add(leftEarring);

  const rightEarring = new THREE.Mesh(earringGeo, pearlEarringMat);
  rightEarring.scale.set(0.58, 1.08, 0.85);
  rightEarring.position.set(0.378, -0.088, 0.005);
  rightEarring.rotation.y = -0.22;
  headGroup.add(rightEarring);

  // 3. Signature Sleek Updo Hairstyle (Side-Swept Bangs + Twisted High Bun)
  // Snug base hair cap with open forehead & side part at x = +0.085 (viewer's right)
  const hairCrownGeo = new THREE.SphereGeometry(0.428, 64, 48, 0, Math.PI * 2, 0, Math.PI * 0.59);
  const hcPos = hairCrownGeo.attributes.position;
  const hv = new THREE.Vector3();
  for (let i = 0; i < hcPos.count; i++) {
    hv.fromBufferAttribute(hcPos, i);
    hv.x *= 0.96;
    hv.y *= 1.1;
    hv.z *= 0.99;

    // Carve clean arched forehead hairline so eyes, brows & ears remain unobstructed
    if (hv.z > -0.04) {
      const frontBlend = Math.min(1, (hv.z + 0.04) / 0.3);
      const minHairlineY = THREE.MathUtils.lerp(0.075, 0.245, Math.exp(-((hv.x * hv.x) / 0.06)));
      const liftedY = Math.max(hv.y, minHairlineY);
      hv.y = THREE.MathUtils.lerp(hv.y, liftedY, frontBlend * 0.95);
    }

    // Smooth side part crease at x = +0.085
    if (hv.y > 0.25 && hv.z > -0.05) {
      const partDip = Math.exp(-(((hv.x - 0.085) ** 2) / 0.002));
      hv.y -= partDip * 0.018;
    }
    hcPos.setXYZ(i, hv.x, hv.y, hv.z);
  }
  hairCrownGeo.computeVertexNormals();
  const hairCrown = new THREE.Mesh(hairCrownGeo, hairMat);
  hairCrown.position.set(0, 0.025, -0.015);
  hairCrown.castShadow = true;
  hairCrown.receiveShadow = true;
  headGroup.add(hairCrown);

  // Sleek Back Hair Shell tucked neatly to the nape
  const hairBackCapGeo = new THREE.SphereGeometry(0.402, 48, 36);
  hairBackCapGeo.scale(0.95, 1.0, 0.78);
  const hairBackCap = new THREE.Mesh(hairBackCapGeo, hairMat);
  hairBackCap.position.set(0, 0.04, -0.115);
  hairBackCap.castShadow = true;
  hairBackCap.receiveShadow = true;
  headGroup.add(hairBackCap);

  // Thick Sculpted Side-Swept Fringe (sweeping from part x = +0.085 across to left temple)
  const sweptBangs: Array<{ pts: THREE.Vector3[]; r0: number; r1: number; r2: number }> = [
    {
      pts: [
        new THREE.Vector3(0.08, 0.39, 0.17),
        new THREE.Vector3(-0.08, 0.34, 0.28),
        new THREE.Vector3(-0.27, 0.24, 0.25),
        new THREE.Vector3(-0.37, 0.10, 0.11),
        new THREE.Vector3(-0.34, 0.04, -0.06),
      ],
      r0: 0.062,
      r1: 0.078,
      r2: 0.042,
    },
    {
      pts: [
        new THREE.Vector3(0.06, 0.43, 0.07),
        new THREE.Vector3(-0.14, 0.38, 0.20),
        new THREE.Vector3(-0.32, 0.25, 0.16),
        new THREE.Vector3(-0.39, 0.09, 0.02),
        new THREE.Vector3(-0.35, 0.03, -0.14),
      ],
      r0: 0.068,
      r1: 0.082,
      r2: 0.045,
    },
    {
      pts: [
        new THREE.Vector3(0.04, 0.45, -0.04),
        new THREE.Vector3(-0.18, 0.39, 0.09),
        new THREE.Vector3(-0.35, 0.23, 0.04),
        new THREE.Vector3(-0.38, 0.07, -0.09),
        new THREE.Vector3(-0.28, 0.02, -0.24),
      ],
      r0: 0.065,
      r1: 0.078,
      r2: 0.042,
    },
    // Soft wave on viewer's right temple curving gracefully behind right ear
    {
      pts: [
        new THREE.Vector3(0.09, 0.37, 0.18),
        new THREE.Vector3(0.24, 0.32, 0.23),
        new THREE.Vector3(0.36, 0.20, 0.15),
        new THREE.Vector3(0.38, 0.09, -0.01),
        new THREE.Vector3(0.31, 0.04, -0.17),
      ],
      r0: 0.056,
      r1: 0.074,
      r2: 0.044,
    },
    {
      pts: [
        new THREE.Vector3(0.11, 0.41, 0.05),
        new THREE.Vector3(0.28, 0.33, 0.10),
        new THREE.Vector3(0.38, 0.18, 0.01),
        new THREE.Vector3(0.37, 0.06, -0.14),
      ],
      r0: 0.058,
      r1: 0.072,
      r2: 0.042,
    },
  ];

  for (const strand of sweptBangs) {
    headGroup.add(
      createTaperedStrandMesh(strand.pts, strand.r0, strand.r1, strand.r2, 0.65, hairMat)
    );
  }

  // Sculpted Twisted Updo Bun on Top-Back-Right Crown
  const bunGroup = new THREE.Group();
  bunGroup.position.set(0.095, 0.415, -0.13);
  bunGroup.rotation.set(0.22, -0.18, -0.22);
  headGroup.add(bunGroup);

  const bunCoreGeo = new THREE.SphereGeometry(0.195, 36, 28);
  bunCoreGeo.scale(1.12, 0.88, 1.02);
  const bunCore = new THREE.Mesh(bunCoreGeo, hairMat);
  bunCore.castShadow = true;
  bunCore.receiveShadow = true;
  bunGroup.add(bunCore);

  // Two interlocking twisted hair coils wrapping the bun silhouette
  const bunCoil1 = createTaperedStrandMesh(
    [
      new THREE.Vector3(-0.18, -0.05, 0.08),
      new THREE.Vector3(-0.08, 0.14, 0.14),
      new THREE.Vector3(0.12, 0.15, 0.08),
      new THREE.Vector3(0.21, 0.01, -0.04),
      new THREE.Vector3(0.12, -0.11, -0.14),
    ],
    0.055,
    0.078,
    0.05,
    0.78,
    hairMat
  );
  bunGroup.add(bunCoil1);

  const bunCoil2 = createTaperedStrandMesh(
    [
      new THREE.Vector3(-0.15, 0.09, -0.06),
      new THREE.Vector3(-0.02, 0.18, -0.02),
      new THREE.Vector3(0.16, 0.09, 0.10),
      new THREE.Vector3(0.18, -0.07, 0.08),
    ],
    0.05,
    0.072,
    0.046,
    0.8,
    hairMat
  );
  bunGroup.add(bunCoil2);

  // Soft Cheek Blush Pads
  const cheekGeo = new THREE.SphereGeometry(0.082, 20, 16);
  const cheekBaseY = -0.055;
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.scale.set(1.25, 0.72, 0.35);
  leftCheek.position.set(-0.19, cheekBaseY, 0.305);
  headGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
  rightCheek.scale.set(1.25, 0.72, 0.35);
  rightCheek.position.set(0.19, cheekBaseY, 0.305);
  headGroup.add(rightCheek);

  // 4. Large Expressive Animated-Style Eyes, Glossy Cornea, Eyelids & Winged Eyelashes
  const eyeGeo = new THREE.SphereGeometry(0.069, 32, 26);
  const corneaGeo = new THREE.SphereGeometry(0.0715, 28, 22);

  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.142, 0.048, 0.31);
  leftEye.rotation.y = -Math.PI / 2;
  leftEye.add(new THREE.Mesh(corneaGeo, corneaMat));
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.142, 0.048, 0.31);
  rightEye.rotation.y = -Math.PI / 2;
  rightEye.add(new THREE.Mesh(corneaGeo, corneaMat));
  headGroup.add(rightEye);

  const lidOpenRotX = -0.58;
  const lidGeo = new THREE.SphereGeometry(0.0745, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);

  const createLashArc = (side: -1 | 1) => {
    const group = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.06, -0.005, 0.042),
      new THREE.Vector3(0, 0.011, 0.075),
      new THREE.Vector3(0.06, -0.002, 0.042),
    ]);
    const lash = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0055, 8, false), lashMat);
    group.add(lash);

    // Subtle dainty outer corner lash flicks
    const flickX = side * 0.056;
    const flick1 = createTaperedStrandMesh(
      [
        new THREE.Vector3(flickX * 0.9, 0.002, 0.048),
        new THREE.Vector3(flickX * 1.15, 0.016, 0.048),
      ],
      0.0038,
      0.0025,
      0.0008,
      0.8,
      lashMat,
      8,
      6
    );
    const flick2 = createTaperedStrandMesh(
      [
        new THREE.Vector3(flickX * 0.78, 0.006, 0.056),
        new THREE.Vector3(flickX * 1.02, 0.022, 0.055),
      ],
      0.0034,
      0.002,
      0.0007,
      0.8,
      lashMat,
      8,
      6
    );
    group.add(flick1, flick2);
    return group;
  };

  const leftUpperLid = new THREE.Mesh(lidGeo, skinMat);
  leftUpperLid.position.copy(leftEye.position);
  leftUpperLid.rotation.x = lidOpenRotX;
  leftUpperLid.add(createLashArc(-1));
  headGroup.add(leftUpperLid);

  const rightUpperLid = new THREE.Mesh(lidGeo, skinMat);
  rightUpperLid.position.copy(rightEye.position);
  rightUpperLid.rotation.x = lidOpenRotX;
  rightUpperLid.add(createLashArc(1));
  headGroup.add(rightUpperLid);

  // Soft lower eyelid rim
  const lowerLidGeo = new THREE.SphereGeometry(0.073, 22, 10, 0, Math.PI * 2, Math.PI * 0.64, Math.PI * 0.36);
  const leftLowerLid = new THREE.Mesh(lowerLidGeo, skinMat);
  leftLowerLid.position.copy(leftEye.position);
  leftLowerLid.rotation.x = 0.28;
  headGroup.add(leftLowerLid);

  const rightLowerLid = new THREE.Mesh(lowerLidGeo, skinMat);
  rightLowerLid.position.copy(rightEye.position);
  rightLowerLid.rotation.x = 0.28;
  headGroup.add(rightLowerLid);

  // Expressive Arched Chestnut-Brown Eyebrows
  const browBaseY = 0.165;
  const browBaseRotZ = 0.06;
  const buildBrow = (side: -1 | 1) => {
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-side * 0.055, -0.009, -0.004),
      new THREE.Vector3(-side * 0.012, 0.01, 0.008),
      new THREE.Vector3(side * 0.028, 0.014, 0.002),
      new THREE.Vector3(side * 0.065, -0.006, -0.016),
    ]);
    return createTaperedStrandMesh(
      browCurve.getPoints(4),
      0.0115,
      0.0095,
      0.0045,
      0.75,
      browMat
    );
  };

  const leftBrow = buildBrow(-1);
  leftBrow.position.set(-0.142, browBaseY, 0.348);
  leftBrow.rotation.z = browBaseRotZ;
  headGroup.add(leftBrow);

  const rightBrow = buildBrow(1);
  rightBrow.position.set(0.142, browBaseY, 0.348);
  rightBrow.rotation.z = -browBaseRotZ;
  headGroup.add(rightBrow);

  // 5. Warm Smiling Cupid's-Bow Mouth & Viseme Rig
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.155, 0.354);
  headGroup.add(mouthGroup);

  const cavityGeo = new THREE.SphereGeometry(0.062, 18, 12);
  const mouthCavity = new THREE.Mesh(cavityGeo, mouthCavityMat);
  mouthCavity.scale.set(1.25, 0.16, 0.45);
  mouthCavity.position.set(0, 0, -0.008);
  mouthGroup.add(mouthCavity);

  const teethGeo = new THREE.BoxGeometry(0.088, 0.017, 0.016);
  const upperTeeth = new THREE.Mesh(teethGeo, teethMat);
  upperTeeth.position.set(0, 0.012, 0.004);
  mouthGroup.add(upperTeeth);

  const upperLipPoints = [
    new THREE.Vector3(-0.072, 0.004, -0.018),
    new THREE.Vector3(-0.028, 0.008, 0.006),
    new THREE.Vector3(0, 0.003, 0.011),
    new THREE.Vector3(0.028, 0.008, 0.006),
    new THREE.Vector3(0.072, 0.004, -0.018),
  ];
  const upperLip = createTaperedStrandMesh(upperLipPoints, 0.0045, 0.011, 0.0045, 0.85, lipMat);
  upperLip.position.set(0, 0.012, 0.011);
  mouthGroup.add(upperLip);

  const lowerLipPoints = [
    new THREE.Vector3(-0.068, 0.008, -0.016),
    new THREE.Vector3(-0.028, -0.006, 0.007),
    new THREE.Vector3(0, -0.011, 0.011),
    new THREE.Vector3(0.028, -0.006, 0.007),
    new THREE.Vector3(0.068, 0.008, -0.016),
  ];
  const lowerLip = createTaperedStrandMesh(lowerLipPoints, 0.0045, 0.014, 0.0045, 0.9, lipMat);
  lowerLip.position.set(0, -0.012, 0.009);
  mouthGroup.add(lowerLip);

  const dispose = () => {
    skinTex.albedoMap.dispose();
    skinTex.roughnessMap.dispose();
    irisTex.dispose();
    hairTex.albedoMap.dispose();
    hairTex.bumpMap.dispose();
    blazerTex.albedoMap.dispose();
    blazerTex.bumpMap.dispose();
    shirtTex.albedoMap.dispose();
    shirtTex.bumpMap.dispose();
  };

  return {
    avatarRoot,
    torsoGroup,
    headGroup,
    leftEye,
    rightEye,
    leftUpperLid,
    rightUpperLid,
    leftBrow,
    rightBrow,
    leftCheek,
    rightCheek,
    cheekMat,
    mouthGroup,
    upperLip,
    lowerLip,
    mouthCavity,
    upperTeeth,
    browBaseY,
    browBaseRotZ,
    cheekBaseY,
    lidOpenRotX,
    dispose,
  };
}
