import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PipelineStage } from '../types/companion';
import {
  sampleVisemeAtProgress,
  type ReceptionistEmotionTag,
  type VisemeCode,
} from '../utils/visemeEngine';
import { visemeAndEmotionToArkit } from '../utils/arkitBlendshapes';
import {
  loadCustomAvatarFiles,
  type MorphTargetMeshEntry,
} from '../utils/avatarModelLoader';

interface ThreeHumanAvatarStageProps {
  receptionistName: string;
  companyName: string;
  receptionistTitle: string;
  emotionTag: ReceptionistEmotionTag;
  pipelineStage: PipelineStage;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  visemeTimeline: VisemeCode[];
  speechDurationMs: number;
  speechStartedAt: number;
  externalArkitFrame?: Record<string, number> | null;
  customAvatarFiles?: File[] | null;
  onAvatarModelLoaded?: (morphTargetCount: number) => void;
  onAvatarModelError?: (errorMsg: string) => void;
  currentVisemeLabel?: string;
  onTapAvatar: () => void;
  isKioskMode?: boolean;
  customerFacing?: boolean;
}

function createIrisTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Sclera base
    ctx.fillStyle = '#F4F6F9';
    ctx.fillRect(0, 0, 256, 256);

    // Iris radial fibers centered at (128, 128)
    const cx = 128;
    const cy = 128;
    const grad = ctx.createRadialGradient(cx, cy, 14, cx, cy, 60);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.28, '#1E3A5F');
    grad.addColorStop(0.7, '#2B5B84');
    grad.addColorStop(1, '#102136');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#05070B';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();

    // Crisp catchlight
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx + 15, cy - 16, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const ThreeHumanAvatarStage: React.FC<ThreeHumanAvatarStageProps> = ({
  receptionistName,
  companyName,
  receptionistTitle,
  emotionTag,
  pipelineStage,
  isListening,
  isThinking,
  isSpeaking,
  visemeTimeline,
  speechDurationMs,
  speechStartedAt,
  externalArkitFrame = null,
  customAvatarFiles = null,
  onAvatarModelLoaded,
  onAvatarModelError,
  onTapAvatar,
  isKioskMode = false,
  customerFacing = false,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const customRootRef = useRef<THREE.Group | null>(null);
  const builtInRootRef = useRef<THREE.Group | null>(null);
  const morphMeshesRef = useRef<MorphTargetMeshEntry[]>([]);
  const loadedFilesRef = useRef<File[] | null>(null);

  // Mutable refs so React prop updates never re-initialize the WebGL context
  const stateRef = useRef({
    emotionTag,
    isListening,
    isThinking,
    isSpeaking,
    visemeTimeline,
    speechDurationMs,
    speechStartedAt,
    externalArkitFrame,
    gazeX: 0,
    gazeY: 0,
  });

  stateRef.current = {
    ...stateRef.current,
    emotionTag,
    isListening,
    isThinking,
    isSpeaking,
    visemeTimeline,
    speechDurationMs,
    speechStartedAt,
    externalArkitFrame,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL cleanly via WebGL2 probe
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090D16');
    scene.fog = new THREE.Fog('#090D16', 5, 14);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 30);
    camera.position.set(0, 0.28, 3.05);
    camera.lookAt(0, 0.18, 0);

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#C7D9F2', '#1B2230', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF5E8', 1.85);
    keyLight.position.set(2.2, 3.0, 2.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#93C5FD', 0.65);
    fillLight.position.set(-2.5, 1.4, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.9);
    rimLight.position.set(0, 2.2, -2.5);
    scene.add(rimLight);

    // Materials (varied roughness & metalness across adjacent components)
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: '#E5B49A',
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.06,
      clearcoatRoughness: 0.65,
      sheen: 0.25,
      sheenColor: new THREE.Color('#FDE2D4'),
    });

    const cheekMat = new THREE.MeshStandardMaterial({
      color: '#E09283',
      roughness: 0.55,
      metalness: 0.0,
      transparent: true,
      opacity: 0.28,
    });

    const hairMat = new THREE.MeshStandardMaterial({
      color: '#1F2430',
      roughness: 0.62,
      metalness: 0.08,
    });

    const blazerMat = new THREE.MeshStandardMaterial({
      color: '#172033',
      roughness: 0.78,
      metalness: 0.06,
    });

    const shirtMat = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      roughness: 0.7,
      metalness: 0.02,
    });

    const badgeMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      roughness: 0.22,
      metalness: 0.85,
      emissive: new THREE.Color('#0284C7'),
      emissiveIntensity: 0.35,
    });

    const lipMat = new THREE.MeshStandardMaterial({
      color: '#B86B6B',
      roughness: 0.35,
      metalness: 0.05,
    });

    const mouthCavityMat = new THREE.MeshBasicMaterial({ color: '#240F14' });
    const teethMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.25 });

    const irisTex = createIrisTexture();
    const eyeMat = new THREE.MeshStandardMaterial({
      map: irisTex,
      roughness: 0.12,
      metalness: 0.05,
    });

    // Composite Multi-Part Humanoid Bust Hierarchy
    const avatarRoot = new THREE.Group();
    scene.add(avatarRoot);
    builtInRootRef.current = avatarRoot;

    // Container for Hyper3D ChatAvatar / GLB Mesh
    const customContainer = new THREE.Group();
    customContainer.visible = false;
    scene.add(customContainer);
    customRootRef.current = customContainer;

    // 1. Torso / Tailored Receptionist Shoulders
    const torsoGroup = new THREE.Group();
    avatarRoot.add(torsoGroup);

    const shouldersGeo = new THREE.CapsuleGeometry(0.46, 0.52, 12, 24);
    const shoulders = new THREE.Mesh(shouldersGeo, blazerMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.set(0, -0.78, -0.04);
    shoulders.scale.set(0.75, 1.0, 0.58);
    torsoGroup.add(shoulders);

    const chestGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.65, 28);
    const chest = new THREE.Mesh(chestGeo, blazerMat);
    chest.position.set(0, -1.02, -0.02);
    chest.scale.set(1.15, 1.0, 0.65);
    torsoGroup.add(chest);

    const shirtVGeo = new THREE.ConeGeometry(0.18, 0.42, 16);
    const shirtV = new THREE.Mesh(shirtVGeo, shirtMat);
    shirtV.rotation.z = Math.PI;
    shirtV.position.set(0, -0.72, 0.2);
    shirtV.scale.set(1.0, 1.0, 0.35);
    torsoGroup.add(shirtV);

    // Receptionist Nameplate Pin
    const pinGeo = new THREE.BoxGeometry(0.16, 0.05, 0.02);
    const pin = new THREE.Mesh(pinGeo, badgeMat);
    pin.position.set(-0.26, -0.76, 0.23);
    pin.rotation.z = 0.05;
    torsoGroup.add(pin);

    // Neck
    const neckGeo = new THREE.CylinderGeometry(0.145, 0.17, 0.42, 24);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, -0.44, -0.02);
    torsoGroup.add(neck);

    // 2. Articulated Head Group
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.14, 0);
    avatarRoot.add(headGroup);

    // Cranium + Sculpted Jawline
    const craniumGeo = new THREE.SphereGeometry(0.42, 32, 28);
    const cranium = new THREE.Mesh(craniumGeo, skinMat);
    cranium.scale.set(0.92, 1.12, 0.96);
    cranium.position.set(0, 0.06, 0);
    headGroup.add(cranium);

    const jawBaseGeo = new THREE.SphereGeometry(0.32, 28, 22);
    const jawBase = new THREE.Mesh(jawBaseGeo, skinMat);
    jawBase.scale.set(0.86, 0.9, 0.88);
    jawBase.position.set(0, -0.14, 0.04);
    headGroup.add(jawBase);

    // Hair Crown & Side Locks
    const hairTopGeo = new THREE.SphereGeometry(0.445, 30, 24, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
    hairTop.scale.set(0.95, 1.12, 1.02);
    hairTop.position.set(0, 0.1, -0.03);
    hairTop.rotation.x = -0.18;
    headGroup.add(hairTop);

    const hairBackGeo = new THREE.SphereGeometry(0.43, 24, 20);
    const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
    hairBack.scale.set(0.92, 1.02, 0.78);
    hairBack.position.set(0, 0.06, -0.14);
    headGroup.add(hairBack);

    // Ears
    const earGeo = new THREE.SphereGeometry(0.08, 16, 14);
    const leftEar = new THREE.Mesh(earGeo, skinMat);
    leftEar.scale.set(0.45, 1.15, 0.65);
    leftEar.position.set(-0.39, 0.02, -0.02);
    headGroup.add(leftEar);

    const rightEar = new THREE.Mesh(earGeo, skinMat);
    rightEar.scale.set(0.45, 1.15, 0.65);
    rightEar.position.set(0.39, 0.02, -0.02);
    headGroup.add(rightEar);

    // Sculpted Nose Bridge + Tip
    const noseBridgeGeo = new THREE.CapsuleGeometry(0.032, 0.13, 8, 12);
    const noseBridge = new THREE.Mesh(noseBridgeGeo, skinMat);
    noseBridge.position.set(0, 0.02, 0.39);
    noseBridge.rotation.x = -0.22;
    headGroup.add(noseBridge);

    const noseTipGeo = new THREE.SphereGeometry(0.042, 16, 14);
    const noseTip = new THREE.Mesh(noseTipGeo, skinMat);
    noseTip.position.set(0, -0.04, 0.41);
    headGroup.add(noseTip);

    // Cheek Lift Pads
    const cheekGeo = new THREE.SphereGeometry(0.085, 16, 14);
    const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
    leftCheek.scale.set(1.2, 0.7, 0.45);
    leftCheek.position.set(-0.19, -0.08, 0.33);
    headGroup.add(leftCheek);

    const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
    rightCheek.scale.set(1.2, 0.7, 0.45);
    rightCheek.position.set(0.19, -0.08, 0.33);
    headGroup.add(rightCheek);

    // Eyes (with Iris Texture) & Articulated Eyelids
    const eyeGeo = new THREE.SphereGeometry(0.058, 22, 20);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.14, 0.1, 0.35);
    leftEye.rotation.y = -Math.PI / 2;
    headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.14, 0.1, 0.35);
    rightEye.rotation.y = -Math.PI / 2;
    headGroup.add(rightEye);

    const lidGeo = new THREE.SphereGeometry(0.064, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const leftUpperLid = new THREE.Mesh(lidGeo, skinMat);
    leftUpperLid.position.copy(leftEye.position);
    leftUpperLid.rotation.x = -0.45;
    headGroup.add(leftUpperLid);

    const rightUpperLid = new THREE.Mesh(lidGeo, skinMat);
    rightUpperLid.position.copy(rightEye.position);
    rightUpperLid.rotation.x = -0.45;
    headGroup.add(rightUpperLid);

    // Articulated Eyebrows
    const browGeo = new THREE.CapsuleGeometry(0.014, 0.095, 6, 10);
    const leftBrow = new THREE.Mesh(browGeo, hairMat);
    leftBrow.rotation.z = Math.PI / 2 + 0.08;
    leftBrow.position.set(-0.145, 0.195, 0.375);
    headGroup.add(leftBrow);

    const rightBrow = new THREE.Mesh(browGeo, hairMat);
    rightBrow.rotation.z = Math.PI / 2 - 0.08;
    rightBrow.position.set(0.145, 0.195, 0.375);
    headGroup.add(rightBrow);

    // Articulated Mouth & Viseme Lip-Sync Rig
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.175, 0.365);
    headGroup.add(mouthGroup);

    const cavityGeo = new THREE.SphereGeometry(0.065, 16, 12);
    const mouthCavity = new THREE.Mesh(cavityGeo, mouthCavityMat);
    mouthCavity.scale.set(1.25, 0.15, 0.5);
    mouthCavity.position.set(0, 0, -0.015);
    mouthGroup.add(mouthCavity);

    const teethGeo = new THREE.BoxGeometry(0.09, 0.018, 0.02);
    const upperTeeth = new THREE.Mesh(teethGeo, teethMat);
    upperTeeth.position.set(0, 0.015, 0.005);
    mouthGroup.add(upperTeeth);

    const upperLipGeo = new THREE.CapsuleGeometry(0.016, 0.105, 8, 12);
    const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
    upperLip.rotation.z = Math.PI / 2;
    upperLip.position.set(0, 0.016, 0.018);
    mouthGroup.add(upperLip);

    const lowerLipGeo = new THREE.CapsuleGeometry(0.018, 0.095, 8, 12);
    const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
    lowerLip.rotation.z = Math.PI / 2;
    lowerLip.position.set(0, -0.016, 0.016);
    mouthGroup.add(lowerLip);

    // Grounded Contact Plane
    const shadowPlaneGeo = new THREE.CircleGeometry(1.4, 32);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      color: '#03050A',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.3;
    scene.add(shadowPlane);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Pointer Eye-Contact Tracking
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      stateRef.current.gazeX = Math.max(-1, Math.min(1, nx));
      stateRef.current.gazeY = Math.max(-1, Math.min(1, ny));
    };
    container.addEventListener('pointermove', handlePointerMove);

    // Animation State & Smooth Dampers
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    let blinkTimer = 2.8;
    let blinkAmount = 0;
    let curJawOpen = 0;
    let curMouthWidth = 1;
    let curSmile = 0;
    let curBrowHeight = 0;
    let curBrowTilt = 0;
    let curHeadX = 0;
    let curHeadY = 0;
    let curHeadZ = 0;
    let curEyeX = 0;
    let curEyeY = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const st = stateRef.current;

      // Natural autonomous blink cycle
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkTimer = 2.6 + Math.random() * 2.8;
      }
      const targetBlink = blinkTimer > 2.48 ? 1 : 0;
      blinkAmount = THREE.MathUtils.damp(blinkAmount, targetBlink, 22, dt);

      // Emotion Tag -> Blendshape Targets
      let targetSmile = 0.15;
      let targetBrowH = 0;
      let targetBrowTilt = 0;
      if (st.emotionTag === 'SMILE') {
        targetSmile = 0.95;
        targetBrowH = 0.016;
        targetBrowTilt = 0.05;
      } else if (st.emotionTag === 'EMPATHETIC') {
        targetSmile = -0.15;
        targetBrowH = 0.012;
        targetBrowTilt = -0.18;
      } else if (st.emotionTag === 'SURPRISED') {
        targetSmile = 0.1;
        targetBrowH = 0.036;
        targetBrowTilt = 0.1;
      }

      // Thinking / Listening / Speaking Head Kinematics
      let targetHeadY = st.gazeX * 0.16 + Math.sin(elapsed * 0.65) * 0.035;
      let targetHeadX = -st.gazeY * 0.08 + Math.sin(elapsed * 0.9) * 0.018;
      let targetHeadZ = 0;
      let targetEyeX = st.gazeX * 0.28;
      let targetEyeY = -st.gazeY * 0.18;

      if (st.isThinking) {
        targetHeadY = 0.18;
        targetHeadX = -0.09;
        targetHeadZ = -0.07;
        targetEyeX = 0.25;
        targetEyeY = 0.16;
      } else if (st.isListening) {
        targetHeadX = 0.05 + Math.sin(elapsed * 2.2) * 0.025;
        targetHeadZ = 0.03;
      } else if (st.isSpeaking) {
        targetHeadX = Math.sin(elapsed * 3.1) * 0.035;
        targetHeadY = st.gazeX * 0.1 + Math.sin(elapsed * 1.4) * 0.04;
      }

      // Phoneme-to-Viseme OR Live Audio2Face ARKit Frame Driving
      const ext = st.externalArkitFrame;
      let targetJaw = 0;
      let targetWidth = 1.0;

      if (ext && typeof ext.JawOpen === 'number') {
        targetJaw = Math.min(0.95, Math.max(0, ext.JawOpen));
        const pucker = ext.MouthPucker ?? 0;
        const funnel = ext.MouthFunnel ?? 0;
        const extSmile = ((ext.MouthSmileLeft ?? 0) + (ext.MouthSmileRight ?? 0)) * 0.5;
        targetWidth = Math.max(0.55, 1.0 - pucker * 0.45 - funnel * 0.25 + extSmile * 0.2);
        if (typeof ext.MouthSmileLeft === 'number') {
          targetSmile = extSmile * 1.25 - (ext.MouthFrownLeft ?? 0) * 0.8;
        }
        if (typeof ext.BrowInnerUp === 'number') {
          targetBrowH = ext.BrowInnerUp * 0.04;
        }
        if (typeof ext.EyeBlinkLeft === 'number' && ext.EyeBlinkLeft > 0.2) {
          blinkAmount = Math.max(blinkAmount, ext.EyeBlinkLeft);
        }
      } else {
        const elapsedSpeech = Date.now() - st.speechStartedAt;
        const progress01 =
          st.speechDurationMs > 0 ? (elapsedSpeech % st.speechDurationMs) / st.speechDurationMs : 0;
        const viseme = sampleVisemeAtProgress(st.visemeTimeline, progress01, st.isSpeaking);
        targetJaw =
          st.emotionTag === 'SURPRISED' && !st.isSpeaking ? 0.35 : viseme.jawOpen;
        targetWidth = viseme.mouthWidth;
      }

      curJawOpen = THREE.MathUtils.damp(curJawOpen, targetJaw, 24, dt);
      curMouthWidth = THREE.MathUtils.damp(curMouthWidth, targetWidth, 20, dt);
      curSmile = THREE.MathUtils.damp(curSmile, targetSmile, 8, dt);
      curBrowHeight = THREE.MathUtils.damp(curBrowHeight, targetBrowH, 10, dt);
      curBrowTilt = THREE.MathUtils.damp(curBrowTilt, targetBrowTilt, 10, dt);

      curHeadX = THREE.MathUtils.damp(curHeadX, targetHeadX, 6, dt);
      curHeadY = THREE.MathUtils.damp(curHeadY, targetHeadY, 6, dt);
      curHeadZ = THREE.MathUtils.damp(curHeadZ, targetHeadZ, 6, dt);
      curEyeX = THREE.MathUtils.damp(curEyeX, targetEyeX, 12, dt);
      curEyeY = THREE.MathUtils.damp(curEyeY, targetEyeY, 12, dt);

      // Apply transforms cleanly to Built-in Bust OR Custom ChatAvatar / Image-to-3D Mesh
      if (customContainer.visible) {
        const hasMorphs = morphMeshesRef.current.length > 0;
        const speechBounce = !hasMorphs && st.isSpeaking ? curJawOpen * 0.025 : 0;
        const speechNod = !hasMorphs && st.isSpeaking ? Math.sin(elapsed * 8.5) * curJawOpen * 0.06 : 0;

        customContainer.position.y = Math.sin(elapsed * 1.3) * 0.01 + speechBounce;
        customContainer.rotation.set(
          curHeadX * 0.75 + speechNod,
          curHeadY * 0.75,
          curHeadZ * 0.75
        );

        if (hasMorphs) {
          const arkitWeights: Record<string, number> = ext
            ? ext
            : (visemeAndEmotionToArkit(
                { jawOpen: curJawOpen, mouthWidth: curMouthWidth },
                st.emotionTag,
                st.isSpeaking,
                blinkAmount
              ) as unknown as Record<string, number>);

          for (const entry of morphMeshesRef.current) {
            const influences = entry.mesh.morphTargetInfluences;
            if (!influences) continue;
            for (const [key, val] of Object.entries(arkitWeights)) {
              const idx = entry.lowerDict[key.toLowerCase()];
              if (idx !== undefined && typeof val === 'number') {
                influences[idx] = THREE.MathUtils.damp(influences[idx] ?? 0, val, 20, dt);
              }
            }
            // Ensure gentle autonomous blink even if external stream omits EyeBlink
            if (!ext) {
              const bLeft = entry.lowerDict['eyeblinkleft'];
              const bRight = entry.lowerDict['eyeblinkright'];
              if (bLeft !== undefined) influences[bLeft] = blinkAmount;
              if (bRight !== undefined) influences[bRight] = blinkAmount;
            }
          }
        }
      }

      if (!customContainer.visible && avatarRoot.visible) {
        torsoGroup.position.y = Math.sin(elapsed * 1.3) * 0.012;
        headGroup.position.y = 0.14 + Math.sin(elapsed * 1.3) * 0.014;
        headGroup.rotation.set(curHeadX, curHeadY, curHeadZ);

        leftEye.rotation.set(curEyeY, -Math.PI / 2 + curEyeX, 0);
        rightEye.rotation.set(curEyeY, -Math.PI / 2 + curEyeX, 0);

        const lidRot = -0.45 + blinkAmount * 1.45;
        leftUpperLid.rotation.x = lidRot;
        rightUpperLid.rotation.x = lidRot;

        leftBrow.position.y = 0.195 + curBrowHeight;
        rightBrow.position.y = 0.195 + curBrowHeight;
        leftBrow.rotation.z = Math.PI / 2 + 0.08 - curBrowTilt;
        rightBrow.rotation.z = Math.PI / 2 - 0.08 + curBrowTilt;

        leftCheek.position.y = -0.08 + curSmile * 0.022;
        rightCheek.position.y = -0.08 + curSmile * 0.022;
        cheekMat.opacity = 0.22 + Math.max(0, curSmile) * 0.28;

        // Apply Viseme Lip & Jaw Shapes
        mouthGroup.scale.x = curMouthWidth + Math.max(0, curSmile) * 0.16;
        upperLip.position.y = 0.014 + curJawOpen * 0.014 + curSmile * 0.008;
        lowerLip.position.y = -0.014 - curJawOpen * 0.055 + curSmile * 0.004;
        mouthCavity.scale.y = 0.12 + curJawOpen * 0.95;
        mouthCavity.position.y = -curJawOpen * 0.018;
        upperTeeth.visible = curJawOpen > 0.12 || curSmile > 0.4;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
      irisTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      customRootRef.current = null;
      builtInRootRef.current = null;
      morphMeshesRef.current = [];
    };
  }, []);

  // Load or clear Hyper3D ChatAvatar (.glb / .gltf / .fbx / .zip) model dynamically without recreating WebGLRenderer
  useEffect(() => {
    const customContainer = customRootRef.current;
    const builtInRoot = builtInRootRef.current;
    const renderer = rendererRef.current;
    if (!customContainer || !builtInRoot || !renderer) return;

    const disposeMaterialTextures = (mat: THREE.Material) => {
      const candidate = mat as unknown as Record<string, unknown>;
      for (const value of Object.values(candidate)) {
        if (value && typeof value === 'object' && 'isTexture' in value) {
          (value as THREE.Texture).dispose();
        }
      }
      mat.dispose();
    };

    const clearCustom = () => {
      morphMeshesRef.current = [];
      while (customContainer.children.length > 0) {
        const child = customContainer.children[0];
        customContainer.remove(child);
        child.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry.dispose();
            if (Array.isArray(m.material)) {
              m.material.forEach(disposeMaterialTextures);
            } else if (m.material) {
              disposeMaterialTextures(m.material);
            }
          }
        });
      }
      customContainer.visible = false;
      builtInRoot.visible = true;
    };

    if (!customAvatarFiles || customAvatarFiles.length === 0) {
      loadedFilesRef.current = null;
      clearCustom();
      return;
    }

    if (loadedFilesRef.current === customAvatarFiles) return;
    loadedFilesRef.current = customAvatarFiles;

    let cancelled = false;

    void loadCustomAvatarFiles(customAvatarFiles, renderer)
      .then((loaded) => {
        if (cancelled) return;
        clearCustom();

        const root = loaded.scene;
        const box = new THREE.Box3().setFromObject(root);
        if (!box.isEmpty()) {
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 1.45 / maxDim;
          root.scale.setScalar(scale);
          root.position.set(
            -center.x * scale,
            0.16 - center.y * scale,
            -center.z * scale
          );
        }

        morphMeshesRef.current = loaded.morphMeshes;
        customContainer.add(root);
        customContainer.visible = true;
        builtInRoot.visible = false;
        onAvatarModelLoaded?.(loaded.morphCount);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        clearCustom();
        const detail =
          err instanceof Error && err.message
            ? err.message
            : 'Failed to parse 3D avatar file.';
        onAvatarModelError?.(detail);
      });

    return () => {
      cancelled = true;
    };
  }, [customAvatarFiles, onAvatarModelLoaded, onAvatarModelError]);

  const emotionLabel =
    emotionTag === 'SMILE'
      ? 'Smiling'
      : emotionTag === 'EMPATHETIC'
        ? 'Empathetic'
        : emotionTag === 'SURPRISED'
          ? 'Attentive / Surprised'
          : 'Neutral';

  const stageLabel =
    pipelineStage === 'brain_llm'
      ? 'Thinking (RAG + LLM)'
      : pipelineStage === 'voice_tts'
        ? 'Generating Voice'
        : pipelineStage === 'output_servo' || isSpeaking
          ? 'Speaking (Lip-Sync)'
          : isListening
            ? 'Listening'
            : 'Idle (Eye Contact)';

  const customerStageLabel = isSpeaking
    ? 'Speaking'
    : isThinking
      ? 'One moment...'
      : isListening
        ? 'Listening...'
        : 'Ready to assist';

  return (
    <div
      className={`relative flex flex-col justify-between bg-[#090D16] border border-[#1E2636] rounded-lg overflow-hidden select-none ${
        isKioskMode ? 'h-full min-h-[520px]' : ''
      }`}
    >
      {/* Static Top HUD Bar (No backdrop-filter over WebGL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-[#1E2636] bg-[#0B0E17]">
        {customerFacing ? (
          <>
            <div className="flex items-center gap-2.5 text-sm text-slate-200">
              <span className="font-display font-medium text-slate-100">{receptionistName}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-400 text-xs">{receptionistTitle}</span>
            </div>
            <div className="text-xs font-medium">
              <span
                className={
                  isSpeaking
                    ? 'text-emerald-300'
                    : isThinking
                      ? 'text-amber-300'
                      : isListening
                        ? 'text-cyan-300'
                        : 'text-slate-400'
                }
              >
                {customerStageLabel}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2.5 text-xs font-mono text-slate-400">
              <span className="text-slate-100 font-medium">{receptionistName}</span>
              <span aria-hidden="true">·</span>
              <span>{receptionistTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300">{companyName}</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="text-slate-300">[{emotionTag}] {emotionLabel}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span
                className={
                  isSpeaking
                    ? 'text-emerald-400'
                    : isThinking
                      ? 'text-amber-400'
                      : isListening
                        ? 'text-cyan-400'
                        : 'text-slate-400'
                }
              >
                {stageLabel}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Dedicated Isolated WebGL Mount Container */}
      <div
        ref={mountRef}
        onClick={onTapAvatar}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onTapAvatar();
          }
        }}
        aria-label={`3D Human Receptionist ${receptionistName} for ${companyName}`}
        className={`w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400 ${
          isKioskMode
            ? 'flex-1 min-h-[420px]'
            : customerFacing
              ? 'h-[400px] sm:h-[440px] lg:h-[470px]'
              : 'h-[370px]'
        }`}
      />
    </div>
  );
};
