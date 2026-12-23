import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AvatarMode, PipelineStage } from '../types/companion';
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
import { buildProceduralReceptionist } from '../utils/proceduralReceptionistBuilder';
import {
  buildPortraitRig,
  DEFAULT_STUDIO_PORTRAIT_URL,
  STUDIO_PORTRAIT_LANDMARKS,
  type PortraitLandmarks,
  type PortraitRig,
  type ReceptionistPreset,
} from '../utils/portraitAnimator';

interface ThreeHumanAvatarStageProps {
  receptionistName: string;
  companyName: string;
  receptionistTitle: string;
  emotionTag: ReceptionistEmotionTag;
  expressionIntensity?: number;
  pipelineStage: PipelineStage;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  visemeTimeline: VisemeCode[];
  speechDurationMs: number;
  speechStartedAt: number;
  liveAudioJawOpen?: number;
  isAudioDriven?: boolean;
  externalArkitFrame?: Record<string, number> | null;
  avatarMode?: AvatarMode;
  receptionistPreset?: ReceptionistPreset;
  portraitImageUrl?: string | null;
  portraitLandmarks?: PortraitLandmarks;
  portraitStripBg?: boolean;
  isHydratingPortrait?: boolean;
  customAvatarFiles?: File[] | null;
  onAvatarModelLoaded?: (morphTargetCount: number) => void;
  onAvatarModelError?: (errorMsg: string) => void;
  currentVisemeLabel?: string;
  onTapAvatar: () => void;
  isKioskMode?: boolean;
  customerFacing?: boolean;
}


export const ThreeHumanAvatarStage: React.FC<ThreeHumanAvatarStageProps> = ({
  receptionistName,
  companyName,
  receptionistTitle,
  emotionTag,
  expressionIntensity = 0.85,
  pipelineStage,
  isListening,
  isThinking,
  isSpeaking,
  visemeTimeline,
  speechDurationMs,
  speechStartedAt,
  liveAudioJawOpen = 0,
  isAudioDriven = false,
  externalArkitFrame = null,
  avatarMode = 'studio_portrait',
  receptionistPreset,
  portraitImageUrl = null,
  portraitLandmarks = STUDIO_PORTRAIT_LANDMARKS,
  portraitStripBg = true,
  isHydratingPortrait = false,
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
  const portraitContainerRef = useRef<THREE.Group | null>(null);
  const portraitRigRef = useRef<PortraitRig | null>(null);
  const morphMeshesRef = useRef<MorphTargetMeshEntry[]>([]);
  const loadedFilesRef = useRef<File[] | null>(null);

  // Mutable refs so React prop updates never re-initialize the WebGL context
  const stateRef = useRef({
    emotionTag,
    expressionIntensity,
    isListening,
    isThinking,
    isSpeaking,
    visemeTimeline,
    speechDurationMs,
    speechStartedAt,
    liveAudioJawOpen,
    isAudioDriven,
    externalArkitFrame,
    avatarMode,
    gazeX: 0,
    gazeY: 0,
  });

  stateRef.current = {
    ...stateRef.current,
    emotionTag,
    expressionIntensity,
    isListening,
    isThinking,
    isSpeaking,
    visemeTimeline,
    speechDurationMs,
    speechStartedAt,
    liveAudioJawOpen,
    isAudioDriven,
    externalArkitFrame,
    avatarMode,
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
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#211B18');
    scene.fog = new THREE.Fog('#211B18', 6.5, 16);

    // Soft-focus Photorealistic Warm Hotel Lobby Architectural Backdrop
    const lobbyCanvas = document.createElement('canvas');
    lobbyCanvas.width = 1024;
    lobbyCanvas.height = 640;
    const lctx = lobbyCanvas.getContext('2d');
    if (lctx) {
      // Warm sunlit marble & walnut lobby gradient
      const bgGrad = lctx.createLinearGradient(0, 0, 0, 640);
      bgGrad.addColorStop(0, '#2C231D');
      bgGrad.addColorStop(0.42, '#4A382B');
      bgGrad.addColorStop(0.76, '#362921');
      bgGrad.addColorStop(1, '#1E1714');
      lctx.fillStyle = bgGrad;
      lctx.fillRect(0, 0, 1024, 640);

      // Soft warm daylight halo behind receptionist
      const halo = lctx.createRadialGradient(512, 260, 30, 512, 280, 420);
      halo.addColorStop(0, 'rgba(255, 232, 198, 0.34)');
      halo.addColorStop(0.5, 'rgba(218, 172, 126, 0.14)');
      halo.addColorStop(1, 'rgba(30, 23, 20, 0)');
      lctx.fillStyle = halo;
      lctx.fillRect(0, 0, 1024, 640);

      // Architectural marble lobby columns & sunlit atrium panels (blurred depth cues)
      lctx.fillStyle = 'rgba(255, 240, 220, 0.06)';
      lctx.fillRect(95, 40, 110, 480);
      lctx.fillRect(820, 40, 110, 480);
      lctx.fillStyle = 'rgba(24, 18, 14, 0.24)';
      lctx.fillRect(215, 20, 45, 520);
      lctx.fillRect(765, 20, 45, 520);

      // Soft out-of-focus chandelier & wall-sconce bokeh lights
      const bokehLights = [
        { x: 165, y: 120, r: 42, a: 0.22 },
        { x: 240, y: 155, r: 28, a: 0.16 },
        { x: 855, y: 125, r: 44, a: 0.22 },
        { x: 785, y: 160, r: 26, a: 0.15 },
        { x: 350, y: 85, r: 22, a: 0.14 },
        { x: 675, y: 88, r: 22, a: 0.14 },
        { x: 512, y: 70, r: 58, a: 0.18 },
      ];
      for (const b of bokehLights) {
        const bg = lctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r);
        bg.addColorStop(0, `rgba(255, 236, 190, ${b.a})`);
        bg.addColorStop(0.55, `rgba(255, 205, 140, ${b.a * 0.45})`);
        bg.addColorStop(1, 'rgba(255, 205, 140, 0)');
        lctx.fillStyle = bg;
        lctx.beginPath();
        lctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        lctx.fill();
      }

      // Subtle travertine concierge desk horizon at bottom edge
      const deskGrad = lctx.createLinearGradient(0, 500, 0, 640);
      deskGrad.addColorStop(0, 'rgba(72, 56, 44, 0)');
      deskGrad.addColorStop(0.45, 'rgba(88, 68, 52, 0.55)');
      deskGrad.addColorStop(1, 'rgba(38, 28, 22, 0.92)');
      lctx.fillStyle = deskGrad;
      lctx.fillRect(0, 500, 1024, 140);
    }

    const lobbyTex = new THREE.CanvasTexture(lobbyCanvas);
    lobbyTex.colorSpace = THREE.SRGBColorSpace;
    const backdropGeo = new THREE.PlaneGeometry(8.6, 5.4);
    const backdropMat = new THREE.MeshBasicMaterial({
      map: lobbyTex,
      depthWrite: false,
    });
    const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
    backdropMesh.position.set(0, -0.05, -2.5);
    scene.add(backdropMesh);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    camera.position.set(0, -0.05, 3.45);
    camera.lookAt(0, -0.15, 0);

    // 3-Point Balanced Warm Portrait Studio Lighting Rig (preserves true portrait colors)
    const hemiLight = new THREE.HemisphereLight('#FFF5EA', '#362A22', 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF9F0', 1.08);
    keyLight.position.set(2.1, 2.8, 2.9);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#F2E4D4', 0.48);
    fillLight.position.set(-2.4, 1.3, 2.1);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFE8C8', 0.65);
    rimLight.position.set(-0.4, 2.4, -2.4);
    scene.add(rimLight);

    // Sculpted Lifelike Procedural Receptionist (Smooth Hair & Tailored Collared Shirt)
    const rig = buildProceduralReceptionist(renderer);
    const {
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
    } = rig;
    avatarRoot.visible = stateRef.current.avatarMode === 'procedural_3d';
    scene.add(avatarRoot);
    builtInRootRef.current = avatarRoot;

    // Container for Hyper3D ChatAvatar / GLB Mesh
    const customContainer = new THREE.Group();
    customContainer.visible = false;
    scene.add(customContainer);
    customRootRef.current = customContainer;

    // Container for 2.5D Animated Portrait Mesh
    const portraitContainer = new THREE.Group();
    portraitContainer.visible = false;
    scene.add(portraitContainer);
    portraitContainerRef.current = portraitContainer;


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

      // Natural crisp 140ms autonomous blink cycle every 2.8 - 5.4s
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkTimer = 2.8 + Math.random() * 2.6;
      }
      const targetBlink = blinkTimer < 0.14 ? 1 : 0;
      blinkAmount = THREE.MathUtils.damp(blinkAmount, targetBlink, 26, dt);

      // Emotion Tag -> Blendshape Targets (scaled by expressionIntensity from set_expression tool)
      const emoScale = Math.max(0.25, Math.min(1.15, st.expressionIntensity ?? 0.85));
      let targetSmile = 0.34;
      let targetBrowH = 0;
      let targetBrowTilt = 0;
      if (st.emotionTag === 'LAUGH') {
        targetSmile = 1.24 * emoScale;
        targetBrowH = 0.024 * emoScale;
        targetBrowTilt = 0.08;
      } else if (st.emotionTag === 'SMILE') {
        targetSmile = 0.98 * emoScale;
        targetBrowH = 0.018 * emoScale;
        targetBrowTilt = 0.05;
      } else if (st.emotionTag === 'WARM_NOD') {
        targetSmile = 0.82 * emoScale;
        targetBrowH = 0.014 * emoScale;
        targetBrowTilt = 0.04;
      } else if (st.emotionTag === 'EMPATHETIC') {
        targetSmile = -0.15 * emoScale;
        targetBrowH = 0.014 * emoScale;
        targetBrowTilt = -0.18 * emoScale;
      } else if (st.emotionTag === 'SURPRISED') {
        targetSmile = 0.1;
        targetBrowH = 0.038 * emoScale;
        targetBrowTilt = 0.1;
      }

      // Thinking / Listening / Speaking Head Kinematics + Continuous Gentle Idle Nodding
      let targetHeadY = st.gazeX * 0.16 + Math.sin(elapsed * 0.65) * 0.035;
      let targetHeadX = -st.gazeY * 0.08 + Math.sin(elapsed * 0.9) * 0.022;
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
        targetHeadX = 0.05 + Math.sin(elapsed * 2.2) * 0.032;
        targetHeadZ = 0.03;
      } else if (st.isSpeaking) {
        targetHeadX = Math.sin(elapsed * 3.1) * 0.035;
        targetHeadY = st.gazeX * 0.1 + Math.sin(elapsed * 1.4) * 0.04;
      } else if (st.emotionTag === 'WARM_NOD') {
        targetHeadX += Math.sin(elapsed * 3.8) * 0.045;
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
      } else if (st.isSpeaking && st.isAudioDriven) {
        targetJaw = Math.min(0.95, Math.max(0, st.liveAudioJawOpen));
        targetWidth = 0.9 + Math.sin(elapsed * 10.5) * 0.12 + targetJaw * 0.14;
      } else if (st.isSpeaking && st.liveAudioJawOpen > 0.02) {
        targetJaw = Math.min(0.92, Math.max(0.05, st.liveAudioJawOpen));
        targetWidth = 0.88 + Math.sin(elapsed * 11.5) * 0.14 + targetJaw * 0.15;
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
                blinkAmount,
                st.expressionIntensity ?? 0.85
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

      if (portraitContainer.visible && portraitRigRef.current) {
        portraitRigRef.current.update({
          jawOpen: curJawOpen,
          mouthWidth: curMouthWidth,
          smile: curSmile,
          blinkAmount,
          headX: curHeadX,
          headY: curHeadY,
          headZ: curHeadZ,
          eyeX: curEyeX,
          eyeY: curEyeY,
          browHeight: curBrowHeight,
          elapsed,
        });
      }

      if (!customContainer.visible && !portraitContainer.visible && avatarRoot.visible) {
        torsoGroup.position.y = Math.sin(elapsed * 1.3) * 0.011;
        headGroup.position.y = 0.16 + Math.sin(elapsed * 1.3) * 0.013;
        headGroup.rotation.set(curHeadX, curHeadY, curHeadZ);

        leftEye.rotation.set(curEyeY, -Math.PI / 2 + curEyeX, 0);
        rightEye.rotation.set(curEyeY, -Math.PI / 2 + curEyeX, 0);

        const lidRot = lidOpenRotX + blinkAmount * 1.48;
        leftUpperLid.rotation.x = lidRot;
        rightUpperLid.rotation.x = lidRot;

        leftBrow.position.y = browBaseY + curBrowHeight;
        rightBrow.position.y = browBaseY + curBrowHeight;
        leftBrow.rotation.z = browBaseRotZ - curBrowTilt;
        rightBrow.rotation.z = -browBaseRotZ + curBrowTilt;

        leftCheek.position.y = cheekBaseY + curSmile * 0.018;
        rightCheek.position.y = cheekBaseY + curSmile * 0.018;
        cheekMat.opacity = 0.1 + Math.max(0, curSmile) * 0.16;

        // Apply Viseme Lip & Jaw Shapes
        mouthGroup.scale.x = curMouthWidth + Math.max(0, curSmile) * 0.18;
        upperLip.position.y = 0.012 + curJawOpen * 0.014 + curSmile * 0.008;
        lowerLip.position.y = -0.012 - curJawOpen * 0.055 + curSmile * 0.004;
        mouthCavity.scale.y = 0.06 + curJawOpen * 0.95;
        mouthCavity.position.y = -curJawOpen * 0.018;
        upperTeeth.visible = curJawOpen > 0.08 || curSmile > 0.25;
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
      portraitRigRef.current?.dispose();
      portraitRigRef.current = null;
      lobbyTex.dispose();
      rig.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      customRootRef.current = null;
      builtInRootRef.current = null;
      portraitContainerRef.current = null;
      morphMeshesRef.current = [];
    };
  }, []);

  // Load or update 2.5D Animated Portrait Rig when avatarMode or portrait source changes
  useEffect(() => {
    const portraitContainer = portraitContainerRef.current;
    const customContainer = customRootRef.current;
    const builtInRoot = builtInRootRef.current;
    const renderer = rendererRef.current;
    if (!portraitContainer || !customContainer || !builtInRoot || !renderer) return;

    const wantPortrait =
      avatarMode === 'studio_portrait' || avatarMode === 'custom_portrait';

    if (!wantPortrait) {
      portraitContainer.visible = false;
      if (avatarMode === 'procedural_3d') {
        customContainer.visible = false;
        builtInRoot.visible = true;
      }
      return;
    }

    // Never flash the 3D procedural avatar while portrait texture is loading or hydrating
    builtInRoot.visible = false;
    customContainer.visible = false;

    if (avatarMode === 'custom_portrait' && isHydratingPortrait) {
      return;
    }

    const usingCustomPhoto = avatarMode === 'custom_portrait' && Boolean(portraitImageUrl);
    const src = usingCustomPhoto
      ? portraitImageUrl!
      : receptionistPreset?.imageUrl || DEFAULT_STUDIO_PORTRAIT_URL;

    let cancelled = false;

    const clearPortrait = () => {
      if (portraitRigRef.current) {
        portraitContainer.remove(portraitRigRef.current.rootGroup);
        portraitRigRef.current.dispose();
        portraitRigRef.current = null;
      }
    };

    void buildPortraitRig(src, renderer, {
      removeCheckerboard: usingCustomPhoto
        ? portraitStripBg
        : (receptionistPreset?.removeCheckerboard ?? true),
      landmarks: usingCustomPhoto
        ? portraitLandmarks
        : (receptionistPreset?.landmarks ?? STUDIO_PORTRAIT_LANDMARKS),
      cropRect: usingCustomPhoto ? undefined : receptionistPreset?.cropRect,
      isCircularBadge: usingCustomPhoto ? false : receptionistPreset?.isCircularBadge,
      isRobot: usingCustomPhoto ? false : receptionistPreset?.isRobot,
      fitMaxWidth: usingCustomPhoto ? undefined : receptionistPreset?.fitMaxWidth,
    })
      .then((newRig) => {
        if (cancelled) {
          newRig.dispose();
          return;
        }
        clearPortrait();
        portraitRigRef.current = newRig;
        portraitContainer.add(newRig.rootGroup);
        portraitContainer.visible = true;
        customContainer.visible = false;
        builtInRoot.visible = false;
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        clearPortrait();
        portraitContainer.visible = false;
        builtInRoot.visible = true;
        onAvatarModelError?.(
          err instanceof Error ? err.message : 'Unable to initialize animated portrait.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    avatarMode,
    receptionistPreset?.id,
    receptionistPreset?.imageUrl,
    receptionistPreset?.removeCheckerboard,
    receptionistPreset?.isCircularBadge,
    receptionistPreset?.isRobot,
    receptionistPreset?.fitMaxWidth,
    portraitImageUrl,
    portraitStripBg,
    isHydratingPortrait,
    onAvatarModelError,
  ]);

  // Update portrait landmarks smoothly without rebuilding textures
  useEffect(() => {
    if (avatarMode === 'custom_portrait' && portraitRigRef.current) {
      portraitRigRef.current.setLandmarks(portraitLandmarks);
    }
  }, [avatarMode, portraitLandmarks]);

  // Load or clear Hyper3D ChatAvatar / GLB Mesh dynamically without recreating WebGLRenderer
  useEffect(() => {
    const customContainer = customRootRef.current;
    const builtInRoot = builtInRootRef.current;
    const portraitContainer = portraitContainerRef.current;
    const renderer = rendererRef.current;
    if (!customContainer || !builtInRoot || !portraitContainer || !renderer) return;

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
      if (avatarMode === 'procedural_3d' || avatarMode === 'custom_glb') {
        builtInRoot.visible = true;
      }
    };

    if (avatarMode !== 'custom_glb' || !customAvatarFiles || customAvatarFiles.length === 0) {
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
        portraitContainer.visible = false;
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
  }, [avatarMode, customAvatarFiles, onAvatarModelLoaded, onAvatarModelError]);

  const emotionLabel =
    emotionTag === 'LAUGH'
      ? 'Laughing'
      : emotionTag === 'WARM_NOD'
        ? 'Warm Nod'
        : emotionTag === 'SMILE'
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
