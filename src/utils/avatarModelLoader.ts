import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';

export interface MorphTargetMeshEntry {
  mesh: THREE.Mesh;
  lowerDict: Record<string, number>;
}

export interface LoadedAvatarResult {
  scene: THREE.Object3D;
  morphMeshes: MorphTargetMeshEntry[];
  morphCount: number;
  detectedFormat: string;
}

let sharedDracoLoader: DRACOLoader | null = null;
let sharedKtx2Loader: KTX2Loader | null = null;

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/three-decoders/draco/');
    sharedDracoLoader.preload();
  }
  return sharedDracoLoader;
}

function getKtx2Loader(renderer: THREE.WebGLRenderer): KTX2Loader {
  if (!sharedKtx2Loader) {
    sharedKtx2Loader = new KTX2Loader();
    sharedKtx2Loader.setTranscoderPath('/three-decoders/basis/');
  }
  sharedKtx2Loader.detectSupport(renderer);
  return sharedKtx2Loader;
}

function normalizeMorphKey(rawName: string): string[] {
  const candidates = new Set<string>();
  const lower = rawName.trim().toLowerCase();
  candidates.add(lower);

  // Strip common prefix patterns like "blendShape1.jawOpen", "Head:jawOpen", "ARKit__jawOpen"
  const afterDot = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : lower;
  const afterColon = afterDot.includes(':') ? afterDot.slice(afterDot.lastIndexOf(':') + 1) : afterDot;
  const afterDoubleUnderscore = afterColon.includes('__')
    ? afterColon.slice(afterColon.lastIndexOf('__') + 2)
    : afterColon;

  const baseVariants = [lower, afterDot, afterColon, afterDoubleUnderscore];
  for (const variant of baseVariants) {
    candidates.add(variant);
    const noUnderscores = variant.replace(/_/g, '');
    candidates.add(noUnderscores);

    // Handle _L / _R suffixes (e.g. eyeBlink_L -> eyeblinkleft)
    if (variant.endsWith('_l')) {
      candidates.add(variant.slice(0, -2).replace(/_/g, '') + 'left');
    } else if (variant.endsWith('_r')) {
      candidates.add(variant.slice(0, -2).replace(/_/g, '') + 'right');
    }
  }

  return Array.from(candidates);
}

function collectMorphMeshes(root: THREE.Object3D): {
  morphMeshes: MorphTargetMeshEntry[];
  morphCount: number;
} {
  let morphCount = 0;
  const collected: MorphTargetMeshEntry[] = [];

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Avoid premature frustum culling when morph targets or bones deform vertices
      mesh.frustumCulled = false;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat && 'envMapIntensity' in mat) {
          (mat as THREE.MeshStandardMaterial).envMapIntensity = Math.max(
            0.85,
            (mat as THREE.MeshStandardMaterial).envMapIntensity ?? 1
          );
        }
      }

      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        const lowerDict: Record<string, number> = {};
        const rawEntries = Object.entries(mesh.morphTargetDictionary);
        morphCount = Math.max(morphCount, rawEntries.length);

        for (const [name, index] of rawEntries) {
          for (const key of normalizeMorphKey(name)) {
            if (lowerDict[key] === undefined) {
              lowerDict[key] = index;
            }
          }
        }
        collected.push({ mesh, lowerDict });
      }
    }
  });

  return { morphMeshes: collected, morphCount };
}

function detectMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.ktx2')) return 'image/ktx2';
  if (lower.endsWith('.json') || lower.endsWith('.gltf')) return 'model/gltf+json';
  return 'application/octet-stream';
}

function isGlbMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  );
}

function isZipMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function isFbxMagic(bytes: Uint8Array): boolean {
  if (bytes.length < 20) return false;
  const head = new TextDecoder().decode(bytes.subarray(0, 20));
  return head.startsWith('Kaydara FBX Binary') || head.startsWith('; FBX');
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err || 'Unknown 3D parsing error');
}

export async function loadCustomAvatarFiles(
  files: File[],
  renderer: THREE.WebGLRenderer
): Promise<LoadedAvatarResult> {
  if (!files || files.length === 0) {
    throw new Error('No 3D avatar file was selected.');
  }

  const createdBlobUrls: string[] = [];
  const assetUrlMap = new Map<string, string>();

  const registerAsset = (pathName: string, data: BlobPart, mime: string) => {
    const cleanPath = pathName.replace(/^\.\//, '').replace(/\\/g, '/').toLowerCase();
    const baseName = cleanPath.split('/').pop() || cleanPath;
    const blobUrl = URL.createObjectURL(new Blob([data], { type: mime }));
    createdBlobUrls.push(blobUrl);
    assetUrlMap.set(cleanPath, blobUrl);
    if (!assetUrlMap.has(baseName)) {
      assetUrlMap.set(baseName, blobUrl);
    }
  };

  let primaryBuffer: ArrayBuffer | null = null;
  let primaryName = '';

  try {
    const firstFile = files[0];
    const firstBuffer = await firstFile.arrayBuffer();
    const firstBytes = new Uint8Array(firstBuffer);

    // Handle .zip packages directly (e.g. Hyper3D ChatAvatar export archives)
    if (
      files.length === 1 &&
      (firstFile.name.toLowerCase().endsWith('.zip') || isZipMagic(firstBytes))
    ) {
      const entries = unzipSync(firstBytes);
      const modelCandidates: Array<{ name: string; bytes: Uint8Array; priority: number }> = [];

      for (const [entryPath, entryBytes] of Object.entries(entries)) {
        if (
          !entryBytes ||
          entryBytes.length === 0 ||
          entryPath.endsWith('/') ||
          entryPath.includes('__MACOSX') ||
          entryPath.split('/').pop()?.startsWith('._')
        ) {
          continue;
        }
        const lower = entryPath.toLowerCase();
        if (lower.endsWith('.glb')) {
          modelCandidates.push({ name: entryPath, bytes: entryBytes, priority: 1 });
        } else if (lower.endsWith('.gltf')) {
          modelCandidates.push({ name: entryPath, bytes: entryBytes, priority: 2 });
        } else if (lower.endsWith('.fbx')) {
          modelCandidates.push({ name: entryPath, bytes: entryBytes, priority: 3 });
        } else {
          registerAsset(entryPath, new Uint8Array(entryBytes), detectMimeType(entryPath));
        }
      }

      modelCandidates.sort((a, b) => a.priority - b.priority);
      const chosen = modelCandidates[0];
      if (!chosen) {
        throw new Error(
          'ZIP archive does not contain a .glb, .gltf, or .fbx 3D avatar file.'
        );
      }
      primaryName = chosen.name;
      primaryBuffer = chosen.bytes.slice().buffer;
    } else {
      // Single or multi-file selection (.glb, .gltf + .bin/textures, or .fbx)
      const scored = await Promise.all(
        files.map(async (f) => {
          const lower = f.name.toLowerCase();
          const priority = lower.endsWith('.glb')
            ? 1
            : lower.endsWith('.gltf')
              ? 2
              : lower.endsWith('.fbx')
                ? 3
                : 99;
          return { file: f, priority };
        })
      );
      scored.sort((a, b) => a.priority - b.priority);

      const primary = scored[0];
      if (!primary) {
        throw new Error('Please choose a .glb, .gltf, .fbx, or .zip avatar file.');
      }

      primaryName = primary.file.name;
      primaryBuffer =
        primary.file === firstFile ? firstBuffer : await primary.file.arrayBuffer();

      for (const item of scored.slice(1)) {
        const buf = await item.file.arrayBuffer();
        registerAsset(item.file.name, buf, detectMimeType(item.file.name));
      }
    }

    if (!primaryBuffer || primaryBuffer.byteLength < 12) {
      throw new Error('The uploaded 3D file appears empty or truncated.');
    }

    const bytes = new Uint8Array(primaryBuffer);
    const lowerName = primaryName.toLowerCase();

    // Check for accidental HTML/text downloads
    const leadingText = new TextDecoder()
      .decode(bytes.subarray(0, Math.min(128, bytes.length)))
      .trimStart();
    if (leadingText.startsWith('<') && !leadingText.startsWith('; FBX')) {
      throw new Error(
        'This file contains HTML/XML instead of a 3D avatar. Re-download the .glb or .zip export from Hyper3D ChatAvatar.'
      );
    }

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('/three-decoders/')) {
        return url;
      }
      const decoded = decodeURIComponent(url).replace(/^\.\//, '').replace(/\\/g, '/').toLowerCase();
      const base = decoded.split('/').pop() || decoded;
      return assetUrlMap.get(decoded) || assetUrlMap.get(base) || url;
    });

    // 1. FBX (.fbx)
    if (lowerName.endsWith('.fbx') || isFbxMagic(bytes)) {
      const fbxLoader = new FBXLoader(manager);
      const group = fbxLoader.parse(primaryBuffer, '');
      const { morphMeshes, morphCount } = collectMorphMeshes(group);
      return {
        scene: group,
        morphMeshes,
        morphCount,
        detectedFormat: 'FBX',
      };
    }

    // 2. Validate GLB version or external GLTF dependencies before parse
    let detectedFormat = 'GLB';
    if (isGlbMagic(bytes)) {
      const view = new DataView(primaryBuffer);
      const gltfVersion = view.getUint32(4, true);
      if (gltfVersion !== 2) {
        throw new Error(
          `Unsupported glTF binary version (${gltfVersion}). Please export glTF 2.0 (.glb).`
        );
      }
    } else if (leadingText.startsWith('{') || lowerName.endsWith('.gltf')) {
      detectedFormat = 'GLTF';
      try {
        const json = JSON.parse(new TextDecoder().decode(bytes)) as {
          asset?: { version?: string };
          buffers?: Array<{ uri?: string }>;
          images?: Array<{ uri?: string }>;
        };
        if (!json.asset?.version) {
          throw new Error('Missing glTF asset.version header.');
        }
        const missingExternal: string[] = [];
        for (const ref of [...(json.buffers || []), ...(json.images || [])]) {
          const uri = ref.uri;
          if (!uri || uri.startsWith('data:')) continue;
          const clean = decodeURIComponent(uri).replace(/^\.\//, '').replace(/\\/g, '/').toLowerCase();
          const base = clean.split('/').pop() || clean;
          if (!assetUrlMap.has(clean) && !assetUrlMap.has(base)) {
            missingExternal.push(uri);
          }
        }
        if (missingExternal.length > 0) {
          throw new Error(
            `This .gltf file references external file "${missingExternal[0]}". Export a single self-contained .glb, upload the .zip package, or select the .gltf + .bin + texture files together.`
          );
        }
      } catch (err) {
        if (err instanceof SyntaxError) {
          throw new Error('The selected .gltf file is not valid JSON.');
        }
        throw err;
      }
    } else {
      throw new Error(
        `Unrecognized 3D model header in "${primaryName}". Expected a glTF 2.0 (.glb / .gltf), .fbx, or .zip export from Hyper3D ChatAvatar.`
      );
    }

    // Wait for Meshopt WASM decoder to be ready
    await MeshoptDecoder.ready.catch(() => undefined);

    const gltfLoader = new GLTFLoader(manager);
    gltfLoader.setDRACOLoader(getDracoLoader());
    gltfLoader.setKTX2Loader(getKtx2Loader(renderer));
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    const gltf = await gltfLoader.parseAsync(primaryBuffer, '');
    const { morphMeshes, morphCount } = collectMorphMeshes(gltf.scene);

    return {
      scene: gltf.scene,
      morphMeshes,
      morphCount,
      detectedFormat,
    };
  } catch (err) {
    throw new Error(formatErrorMessage(err));
  } finally {
    // Allow async texture uploads a short window if needed, then revoke temporary blob URLs
    if (createdBlobUrls.length > 0) {
      window.setTimeout(() => {
        for (const url of createdBlobUrls) {
          URL.revokeObjectURL(url);
        }
      }, 4000);
    }
  }
}
