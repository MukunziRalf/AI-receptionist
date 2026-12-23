import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Crosshair,
  Download,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Plug,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Unplug,
  User,
} from 'lucide-react';
import type { AvatarMode } from '../types/companion';
import { CORE_ARKIT_CHANNELS, type ArkitBlendshapeFrame } from '../utils/arkitBlendshapes';
import type { PortraitLandmarks, ReceptionistPresetId } from '../utils/portraitAnimator';
import { ReceptionistSelector } from './ReceptionistSelector';

export interface PythonBackendHealth {
  connected: boolean;
  whisperModel?: string;
  llmProvider?: string;
  elevenLabsConfigured?: boolean;
  audio2FaceReachable?: boolean;
  audio2FaceTarget?: string;
  liveLinkTarget?: string;
  liveLinkSubject?: string;
  indexedChunks?: number;
  error?: string | null;
}

interface PythonBundleFile {
  path: string;
  content: string;
}

interface Audio2FacePanelProps {
  pythonServerUrl: string;
  onChangePythonUrl: (url: string) => void;
  usePythonPipeline: boolean;
  onToggleUsePython: (enabled: boolean) => void;
  pythonStatus: PythonBackendHealth;
  isConnectingPython: boolean;
  onConnectAndSyncPython: () => Promise<void>;
  onDisconnectPython: () => void;
  arkitFrame: ArkitBlendshapeFrame;
  a2fLastMode: string | null;
  hotelName: string;
  avatarMode: AvatarMode;
  onChangeAvatarMode: (mode: AvatarMode) => void;
  selectedReceptionistId: ReceptionistPresetId;
  onSelectReceptionist: (id: ReceptionistPresetId) => void;
  portraitImageUrl: string | null;
  portraitLandmarks: PortraitLandmarks;
  portraitStripBg: boolean;
  isDetectingPortrait?: boolean;
  onUploadPortraitFile: (file: File) => void;
  onChangePortraitLandmarks: (landmarks: PortraitLandmarks) => void;
  onAutoDetectPortrait?: () => void;
  onTogglePortraitStripBg: (strip: boolean) => void;
  onResetPortrait: () => void;
  customAvatarName: string | null;
  customAvatarMorphCount: number;
  customAvatarError: string | null;
  onUploadChatAvatarFiles: (files: File[]) => void;
  onClearChatAvatarGlb: () => void;
}

type LandmarkPlacementTarget = 'leftEye' | 'rightEye' | 'mouth';

export const Audio2FacePanel: React.FC<Audio2FacePanelProps> = ({
  pythonServerUrl,
  onChangePythonUrl,
  usePythonPipeline,
  onToggleUsePython,
  pythonStatus,
  isConnectingPython,
  onConnectAndSyncPython,
  onDisconnectPython,
  arkitFrame,
  a2fLastMode,
  hotelName,
  avatarMode,
  onChangeAvatarMode,
  selectedReceptionistId,
  onSelectReceptionist,
  portraitImageUrl,
  portraitLandmarks,
  portraitStripBg,
  isDetectingPortrait = false,
  onUploadPortraitFile,
  onChangePortraitLandmarks,
  onAutoDetectPortrait,
  onTogglePortraitStripBg,
  onResetPortrait,
  customAvatarName,
  customAvatarMorphCount,
  customAvatarError,
  onUploadChatAvatarFiles,
  onClearChatAvatarGlb,
}) => {
  const glbInputRef = useRef<HTMLInputElement>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);
  const [bundleFiles, setBundleFiles] = useState<PythonBundleFile[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('python_backend/main.py');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [showCodeBrowser, setShowCodeBrowser] = useState<boolean>(false);
  const [placementTarget, setPlacementTarget] = useState<LandmarkPlacementTarget>('leftEye');

  useEffect(() => {
    if (!showCodeBrowser || bundleFiles.length > 0) return;
    fetch('/api/python-bundle')
      .then((r) => r.json())
      .then((data: { files?: PythonBundleFile[] }) => {
        if (data.files && data.files.length > 0) {
          setBundleFiles(data.files);
          setSelectedFilePath(data.files[0].path);
        }
      })
      .catch(() => {
        // Ignore bundle preview load errors
      });
  }, [showCodeBrowser, bundleFiles.length]);

  const activeFile = bundleFiles.find((f) => f.path === selectedFilePath) || bundleFiles[0];

  const handleCopyFile = async (file: PythonBundleFile) => {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedPath(file.path);
      window.setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Ignore clipboard rejection
    }
  };

  const handleDownloadBundle = async () => {
    let filesToExport = bundleFiles;
    if (filesToExport.length === 0) {
      try {
        const res = await fetch('/api/python-bundle');
        const data = (await res.json()) as { files?: PythonBundleFile[] };
        filesToExport = data.files || [];
        setBundleFiles(filesToExport);
      } catch {
        return;
      }
    }
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), files: filesToExport }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'python-audio2face-backend.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClickPreview = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0.12, Math.min(0.88, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.12, Math.min(0.82, (e.clientY - rect.top) / rect.height));
    const rounded = { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) };

    if (placementTarget === 'leftEye') {
      onChangePortraitLandmarks({ ...portraitLandmarks, leftEye: rounded });
      setPlacementTarget('rightEye');
    } else if (placementTarget === 'rightEye') {
      onChangePortraitLandmarks({ ...portraitLandmarks, rightEye: rounded });
      setPlacementTarget('mouth');
    } else {
      onChangePortraitLandmarks({ ...portraitLandmarks, mouth: rounded });
    }
  };

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Receptionist Face & Portrait Studio */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <User className="w-4 h-4 text-cyan-400" />
            <span>Receptionist Visual Mode & Animated Portrait</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#07090E] border border-[#1E2636] rounded-md mb-3">
          {(
            [
              { id: 'studio_portrait', label: 'Concierge Portrait' },
              { id: 'custom_portrait', label: 'Upload Photo' },
              { id: 'procedural_3d', label: '3D Character' },
              { id: 'custom_glb', label: 'Custom .GLB' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeAvatarMode(tab.id)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                avatarMode === tab.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mb-3">
          <div className="text-[11px] font-medium text-slate-300 mb-2">
            Choose Receptionist
          </div>
          <ReceptionistSelector
            selectedId={selectedReceptionistId}
            avatarMode={avatarMode}
            onSelect={onSelectReceptionist}
          />
        </div>

        <p className="text-xs text-slate-400 leading-relaxed mb-3">
          Pick one of the built-in receptionists above, or upload any front-facing portrait photo. Eyes and mouth are auto-detected for blinking and lip-sync.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => portraitInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{portraitImageUrl ? 'Replace Portrait PNG/JPG' : 'Upload Portrait PNG/JPG'}</span>
          </button>
          <input
            ref={portraitInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadPortraitFile(file);
              e.target.value = '';
            }}
            className="hidden"
          />
          {portraitImageUrl && (
            <button
              type="button"
              onClick={onResetPortrait}
              className="flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Custom Photo</span>
            </button>
          )}
        </div>

        {avatarMode === 'custom_portrait' && portraitImageUrl && (
          <div className="mt-3 p-3 bg-[#07090E] border border-[#1E2636] rounded flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-200 font-medium">Organize Eyes & Mouth on Photo</span>
              <div className="flex items-center gap-3">
                {onAutoDetectPortrait && (
                  <button
                    type="button"
                    disabled={isDetectingPortrait}
                    onClick={onAutoDetectPortrait}
                    className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors disabled:opacity-60"
                  >
                    {isDetectingPortrait ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Crosshair className="w-3 h-3" />
                    )}
                    <span>{isDetectingPortrait ? 'Detecting Face...' : 'Auto-Detect Face'}</span>
                  </button>
                )}
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={portraitStripBg}
                    onChange={(e) => onTogglePortraitStripBg(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  <span>Strip Light/Grid Backdrop</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
              {/* Interactive Photo Target Preview */}
              <div className="sm:col-span-5 flex flex-col gap-1.5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleClickPreview}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onAutoDetectPortrait?.();
                    }
                  }}
                  title="Click directly on the Left Eye, Right Eye, or Mouth to position animation"
                  className="relative w-full aspect-square bg-[#111622] border border-[#1E2636] rounded overflow-hidden cursor-crosshair select-none"
                >
                  <img
                    src={portraitImageUrl}
                    alt="Portrait landmark guide"
                    className="w-full h-full object-fill pointer-events-none"
                  />
                  {/* Left Eye Overlay */}
                  <div
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 pointer-events-none transition-all ${
                      placementTarget === 'leftEye'
                        ? 'border-cyan-300 bg-cyan-400/25 shadow-[0_0_8px_rgba(34,211,238,0.8)]'
                        : 'border-cyan-400/80 bg-cyan-400/10'
                    }`}
                    style={{
                      left: `${portraitLandmarks.leftEye.x * 100}%`,
                      top: `${portraitLandmarks.leftEye.y * 100}%`,
                      width: `${portraitLandmarks.eyeRadius * 200}%`,
                      height: `${portraitLandmarks.eyeRadius * 145}%`,
                    }}
                  />
                  {/* Right Eye Overlay */}
                  <div
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 pointer-events-none transition-all ${
                      placementTarget === 'rightEye'
                        ? 'border-emerald-300 bg-emerald-400/25 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                        : 'border-emerald-400/80 bg-emerald-400/10'
                    }`}
                    style={{
                      left: `${portraitLandmarks.rightEye.x * 100}%`,
                      top: `${portraitLandmarks.rightEye.y * 100}%`,
                      width: `${portraitLandmarks.eyeRadius * 200}%`,
                      height: `${portraitLandmarks.eyeRadius * 145}%`,
                    }}
                  />
                  {/* Mouth Overlay */}
                  <div
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 pointer-events-none transition-all ${
                      placementTarget === 'mouth'
                        ? 'border-amber-300 bg-amber-400/25 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                        : 'border-amber-400/80 bg-amber-400/10'
                    }`}
                    style={{
                      left: `${portraitLandmarks.mouth.x * 100}%`,
                      top: `${portraitLandmarks.mouth.y * 100}%`,
                      width: `${portraitLandmarks.mouthWidth * 100}%`,
                      height: `${Math.max(5, portraitLandmarks.mouthWidth * 42)}%`,
                    }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 text-center">
                  Tap photo to place:{' '}
                  <strong className="text-slate-200">
                    {placementTarget === 'leftEye'
                      ? 'Left Eye'
                      : placementTarget === 'rightEye'
                        ? 'Right Eye'
                        : 'Mouth'}
                  </strong>
                </span>
              </div>

              {/* Target Buttons & Fine Sliders */}
              <div className="sm:col-span-7 flex flex-col gap-2.5 text-[11px]">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlacementTarget('leftEye')}
                    className={`px-2 py-1.5 rounded border text-center font-medium transition-colors ${
                      placementTarget === 'leftEye'
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#0B0E17] border-[#1E2636] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    1. Left Eye
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlacementTarget('rightEye')}
                    className={`px-2 py-1.5 rounded border text-center font-medium transition-colors ${
                      placementTarget === 'rightEye'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-[#0B0E17] border-[#1E2636] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    2. Right Eye
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlacementTarget('mouth')}
                    className={`px-2 py-1.5 rounded border text-center font-medium transition-colors ${
                      placementTarget === 'mouth'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0B0E17] border-[#1E2636] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    3. Mouth
                  </button>
                </div>

                <label className="flex flex-col gap-1 text-slate-400">
                  <span>
                    Eyes Vertical Position ({Math.round(portraitLandmarks.leftEye.y * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.16}
                    max={0.62}
                    step={0.005}
                    value={portraitLandmarks.leftEye.y}
                    onChange={(e) => {
                      const ny = Number(e.target.value);
                      const delta = ny - portraitLandmarks.leftEye.y;
                      onChangePortraitLandmarks({
                        ...portraitLandmarks,
                        leftEye: { ...portraitLandmarks.leftEye, y: ny },
                        rightEye: {
                          ...portraitLandmarks.rightEye,
                          y: Math.max(0.16, Math.min(0.62, portraitLandmarks.rightEye.y + delta)),
                        },
                      });
                    }}
                    className="accent-cyan-500"
                  />
                </label>

                <label className="flex flex-col gap-1 text-slate-400">
                  <span>
                    Mouth Vertical Position ({Math.round(portraitLandmarks.mouth.y * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.28}
                    max={0.78}
                    step={0.005}
                    value={portraitLandmarks.mouth.y}
                    onChange={(e) =>
                      onChangePortraitLandmarks({
                        ...portraitLandmarks,
                        mouth: { ...portraitLandmarks.mouth, y: Number(e.target.value) },
                      })
                    }
                    className="accent-amber-500"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1 text-slate-400">
                    <span>Eye Size ({Math.round(portraitLandmarks.eyeRadius * 1000) / 10}%)</span>
                    <input
                      type="range"
                      min={0.018}
                      max={0.065}
                      step={0.002}
                      value={portraitLandmarks.eyeRadius}
                      onChange={(e) =>
                        onChangePortraitLandmarks({
                          ...portraitLandmarks,
                          eyeRadius: Number(e.target.value),
                        })
                      }
                      className="accent-cyan-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-slate-400">
                    <span>Mouth Width ({Math.round(portraitLandmarks.mouthWidth * 100)}%)</span>
                    <input
                      type="range"
                      min={0.06}
                      max={0.22}
                      step={0.005}
                      value={portraitLandmarks.mouthWidth}
                      onChange={(e) =>
                        onChangePortraitLandmarks({
                          ...portraitLandmarks,
                          mouthWidth: Number(e.target.value),
                        })
                      }
                      className="accent-amber-500"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Hyper3D ChatAvatar (.glb) 3D Face Importer */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <span>Hyper3D ChatAvatar (.glb) Mesh</span>
          </div>
          {customAvatarName && (
            <button
              type="button"
              onClick={onClearChatAvatarGlb}
              className="flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Bust</span>
            </button>
          )}
        </div>
        <p className="text-xs text-slate-400 leading-relaxed mb-3">
          Export your photorealistic head from Hyper3D ChatAvatar as <span className="font-mono text-slate-200">.glb</span>, <span className="font-mono text-slate-200">.zip</span>, or <span className="font-mono text-slate-200">.fbx</span> (with ARKit blendshapes enabled) and load it here to animate its 52 facial morph targets live. Supports Draco, Meshopt, and KTX2 compression.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>{customAvatarName ? 'Replace ChatAvatar Mesh' : 'Load ChatAvatar (.glb / .zip / .fbx)'}</span>
          </button>
          <input
            ref={glbInputRef}
            type="file"
            multiple
            accept=".glb,.gltf,.fbx,.zip,.bin,.png,.jpg,.jpeg,.webp,.ktx2"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) onUploadChatAvatarFiles(files);
              e.target.value = '';
            }}
            className="hidden"
          />
          {customAvatarName && (
            <span
              className={`text-[11px] font-mono truncate ${
                customAvatarMorphCount > 0 ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {customAvatarName} ·{' '}
              {customAvatarMorphCount > 0
                ? `${customAvatarMorphCount} ARKit morphs`
                : 'Static Image-to-3D mesh (head animation active)'}
            </span>
          )}
        </div>

        {customAvatarError && (
          <div className="mt-2 px-3 py-2 bg-rose-500/10 border border-rose-500/40 rounded text-[11px] text-rose-200 leading-relaxed">
            {customAvatarError}
          </div>
        )}
      </div>

      {/* Python + Audio2Face Endpoint Connection */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Radio className="w-4 h-4 text-cyan-400" />
            <span>Custom Python + Audio2Face Bridge</span>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={usePythonPipeline}
              disabled={!pythonStatus.connected}
              onChange={(e) => onToggleUsePython(e.target.checked)}
              className="accent-cyan-500 rounded disabled:opacity-40"
            />
            <span>Route via Python</span>
          </label>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed mb-3">
          Connect your self-hosted FastAPI server running Faster-Whisper, LangChain + ChromaDB, ElevenLabs, and NVIDIA Audio2Face gRPC to drive MetaHuman LiveLink.
        </p>

        <div className="flex items-center gap-2 mb-2.5">
          <input
            type="url"
            value={pythonServerUrl}
            onChange={(e) => onChangePythonUrl(e.target.value)}
            placeholder="http://localhost:8000"
            aria-label="Python Backend URL"
            className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          {pythonStatus.connected ? (
            <>
              <button
                type="button"
                disabled={isConnectingPython}
                onClick={() => void onConnectAndSyncPython()}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync Hotel</span>
              </button>
              <button
                type="button"
                onClick={onDisconnectPython}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 rounded transition-colors shrink-0"
              >
                <Unplug className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isConnectingPython}
              onClick={() => void onConnectAndSyncPython()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 rounded transition-colors shrink-0"
            >
              <Plug className="w-3.5 h-3.5" />
              <span>{isConnectingPython ? 'Connecting...' : 'Connect & Sync'}</span>
            </button>
          )}
        </div>

        {pythonStatus.error && (
          <div className="px-3 py-2 bg-amber-500/10 border border-amber-500/35 rounded text-[11px] text-amber-200 leading-relaxed">
            {pythonStatus.error}
          </div>
        )}

        {/* Subsystem Readout Grid */}
        <div className="grid grid-cols-2 gap-2 mt-2.5">
          <div className="px-3 py-2 bg-[#07090E] border border-[#1E2636] rounded">
            <div className="text-[10px] font-mono text-slate-500">Whisper + LangChain</div>
            <div className="text-xs font-mono text-slate-200 mt-0.5 truncate">
              {pythonStatus.connected
                ? `${pythonStatus.whisperModel || 'base'} · ${pythonStatus.indexedChunks ?? 0} chunks`
                : 'Standby (Run local server)'}
            </div>
          </div>
          <div className="px-3 py-2 bg-[#07090E] border border-[#1E2636] rounded">
            <div className="text-[10px] font-mono text-slate-500">Audio2Face gRPC</div>
            <div className="text-xs font-mono text-slate-200 mt-0.5 truncate">
              {pythonStatus.connected
                ? pythonStatus.audio2FaceReachable
                  ? `Connected (${pythonStatus.audio2FaceTarget})`
                  : `Fallback ARKit (${pythonStatus.audio2FaceTarget})`
                : '127.0.0.1:50051'}
            </div>
          </div>
          <div className="px-3 py-2 bg-[#07090E] border border-[#1E2636] rounded">
            <div className="text-[10px] font-mono text-slate-500">MetaHuman LiveLink UDP</div>
            <div className="text-xs font-mono text-cyan-300 mt-0.5 truncate">
              {pythonStatus.connected
                ? `${pythonStatus.liveLinkTarget} (${pythonStatus.liveLinkSubject})`
                : '127.0.0.1:11111'}
            </div>
          </div>
          <div className="px-3 py-2 bg-[#07090E] border border-[#1E2636] rounded">
            <div className="text-[10px] font-mono text-slate-500">ElevenLabs Voice</div>
            <div className="text-xs font-mono text-slate-200 mt-0.5 truncate">
              {pythonStatus.connected
                ? pythonStatus.elevenLabsConfigured
                  ? 'PCM 16kHz Active'
                  : 'Set key in python_backend/.env'
                : 'Synced with ' + hotelName}
            </div>
          </div>
        </div>
      </div>

      {/* Live 52-Channel ARKit / Audio2Face Blendshape Telemetry */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-medium text-slate-200">
            ARKit Blendshape & LiveLink Stream
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            {a2fLastMode || (pythonStatus.connected ? 'WebSocket Live' : 'Viseme-to-ARKit Preview')}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {CORE_ARKIT_CHANNELS.map((ch) => {
            const val = arkitFrame[ch.key] ?? 0;
            const pct = Math.min(100, Math.max(0, Math.round(val * 100)));
            return (
              <div key={ch.key} className="flex items-center gap-3 text-xs">
                <span className="w-28 font-mono text-[11px] text-slate-400 shrink-0">
                  {ch.label}
                </span>
                <div className="flex-1 h-1.5 bg-[#07090E] border border-[#1E2636] rounded overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-75"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-10 text-right font-mono text-[11px] text-slate-200 tabular-nums">
                  {pct}%
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Full-Ownership Python Codebase Browser & Export */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Code2 className="w-4 h-4 text-cyan-400" />
            <span>Self-Hosted Python Backend Files</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadBundle()}
              className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#111622] border border-[#1E2636] hover:border-cyan-500/40 text-slate-200 rounded transition-colors"
            >
              <Download className="w-3 h-3" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCodeBrowser((s) => !s)}
              className="text-xs text-cyan-400 hover:text-cyan-300"
            >
              {showCodeBrowser ? 'Hide Code' : 'View Source'}
            </button>
          </div>
        </div>

        <div className="p-3 bg-[#07090E] border border-[#1E2636] rounded text-[11px] font-mono text-slate-300 leading-relaxed">
          <div>cd python_backend && pip install -r requirements.txt</div>
          <div className="text-slate-400">
            python -m grpc_tools.protoc -I./proto --python_out=./proto --grpc_python_out=./proto ./proto/audio2face.proto
          </div>
          <div className="text-cyan-300">uvicorn main:app --host 0.0.0.0 --port 8000</div>
        </div>

        {showCodeBrowser && bundleFiles.length > 0 && (
          <div className="mt-3 bg-[#07090E] border border-[#1E2636] rounded overflow-hidden">
            <div className="flex items-center gap-1 px-2 py-1.5 border-b border-[#1E2636] overflow-x-auto">
              {bundleFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedFilePath(f.path)}
                  className={`px-2 py-1 text-[11px] font-mono rounded whitespace-nowrap shrink-0 ${
                    activeFile?.path === f.path
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.path.replace('python_backend/', '')}
                </button>
              ))}
            </div>
            {activeFile && (
              <div>
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#1E2636] text-[11px] font-mono text-slate-400">
                  <span>{activeFile.path}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyFile(activeFile)}
                    className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
                  >
                    {copiedPath === activeFile.path ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedPath === activeFile.path ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-3 text-[11px] font-mono text-slate-300 max-h-64 overflow-auto leading-relaxed">
                  {activeFile.content}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
