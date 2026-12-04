import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeftRight,
  Bone,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Maximize2,
  Move,
  Package,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Sword,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  BoneSocketAttachment3D,
  BoneSocketSlotPreset,
  GameObjectData,
  ProjectVariable,
  SceneData,
} from '../../engine/core/types';
import { getDescendantIds } from '../../engine/core/sceneGraph';
import type { PrefabDefinition, ProjectAssetMeta } from '../../project/models/project';
import { buildModularGeometry } from '../../engine/three3d/geometryBuilders';
import { loadModel3DFromBlob } from '../../engine/three3d/modelLoader';
import { detectSoftwareWebGL, ResourceDisposer } from '../../engine/three3d/resourceDisposer';
import {
  extractUnpackedNodeVisual,
  safeScaleComponent3D,
} from '../../engine/three3d/glbSceneUnpacker';
import {
  attachChildToBoneCompensated,
  BONE_SOCKET_PRESETS,
  detachFromBoneCompensator,
  findBoneObjectInRoot,
  matchBonePresetToNames,
  resolveBoneSocketScale,
} from '../../engine/three3d/boneSocketUtils';
import {
  buildEquipmentTemplatePreviewGroup,
  EQUIPMENT_TEMPLATES,
  type EquipmentTemplateId,
} from '../../engine/three3d/equipmentTemplates';

export type BoneSocketSourceSpec =
  | { kind: 'scene_object'; objectId: string }
  | { kind: 'asset_model'; assetId: string }
  | { kind: 'prefab'; prefabId: string }
  | { kind: 'equipment_template'; templateId: EquipmentTemplateId }
  | {
      kind: 'modular_shape';
      shape: 'box' | 'cylinder' | 'sphere';
      label: string;
      isSword?: boolean;
    };

export interface BoneSocketApplyPayload {
  mode: 'attach_this_to_parent' | 'attach_to_this';
  parentSpec: BoneSocketSourceSpec;
  childSpec: BoneSocketSourceSpec;
  boneSocket: BoneSocketAttachment3D;
  createToggleMechanic?: {
    key: string;
    variableName: string;
    activeValue: string;
  };
}

interface BoneSocketStudioModalProps {
  open: boolean;
  onClose: () => void;
  scene: SceneData;
  targetObject: GameObjectData;
  assets: ProjectAssetMeta[];
  assetBlobs: Map<string, Blob>;
  prefabs?: PrefabDefinition[];
  variables?: ProjectVariable[];
  onImportFiles?: (files: File[]) => Promise<ProjectAssetMeta[] | void>;
  onApplyBoneSocket: (payload: BoneSocketApplyPayload) => void;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface ResolvedGlbModelInfo {
  assetId: string;
  isUnpacked: boolean;
  scale: { sx: number; sy: number; sz: number };
}

function resolveGlbInfoForObject(
  objectId: string,
  objects: GameObjectData[]
): ResolvedGlbModelInfo | null {
  const obj = objects.find((o) => o.id === objectId);
  if (!obj) return null;
  const fallbackScale = {
    sx: obj.transform3d?.sx ?? 1,
    sy: obj.transform3d?.sy ?? 1,
    sz: obj.transform3d?.sz ?? 1,
  };
  if (obj.mesh3d?.shape === 'glb' && obj.mesh3d.glbAssetId) {
    return {
      assetId: obj.mesh3d.glbAssetId,
      isUnpacked: Boolean(obj.mesh3d.glbNodePath),
      scale: fallbackScale,
    };
  }
  const descIds = getDescendantIds(objects, objectId);
  const descSet = new Set(descIds);
  const glbDescendants = objects.filter(
    (ch) => descSet.has(ch.id) && ch.mesh3d?.shape === 'glb' && Boolean(ch.mesh3d.glbAssetId)
  );
  if (glbDescendants.length === 0) return null;
  const withClips = glbDescendants.find((d) => (d.mesh3d?.clipNames?.length ?? 0) > 0);
  const picked = withClips ?? glbDescendants[0];
  return {
    assetId: picked.mesh3d!.glbAssetId!,
    isUnpacked: true,
    scale: fallbackScale,
  };
}

function resolveGlbInfoForPrefab(prefab: PrefabDefinition): ResolvedGlbModelInfo | null {
  const root = prefab.objects.find((o) => o.id === prefab.rootObjectId) ?? prefab.objects[0];
  const withGlb =
    (root?.mesh3d?.shape === 'glb' && root.mesh3d.glbAssetId ? root : null) ??
    prefab.objects.find((o) => o.mesh3d?.shape === 'glb' && Boolean(o.mesh3d.glbAssetId));
  if (!withGlb?.mesh3d?.glbAssetId) return null;
  return {
    assetId: withGlb.mesh3d.glbAssetId,
    isUnpacked: Boolean(withGlb.mesh3d.glbNodePath),
    scale: {
      sx: root?.transform3d?.sx ?? 1,
      sy: root?.transform3d?.sy ?? 1,
      sz: root?.transform3d?.sz ?? 1,
    },
  };
}

function serializeSpecKey(spec: BoneSocketSourceSpec): string {
  switch (spec.kind) {
    case 'scene_object':
      return `scene:${spec.objectId}`;
    case 'asset_model':
      return `asset:${spec.assetId}`;
    case 'prefab':
      return `prefab:${spec.prefabId}`;
    case 'equipment_template':
      return `tpl:${spec.templateId}`;
    case 'modular_shape':
      return `mod:${spec.shape}:${spec.isSword ? 'sword' : 'std'}`;
  }
}

export const BoneSocketStudioModal: React.FC<BoneSocketStudioModalProps> = ({
  open,
  onClose,
  scene,
  targetObject,
  assets,
  assetBlobs,
  prefabs = [],
  variables = [],
  onImportFiles,
  onApplyBoneSocket,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const model3dAssets = useMemo(
    () => assets.filter((a) => a.kind === 'model3d'),
    [assets]
  );

  const targetModelInfo = useMemo(
    () => resolveGlbInfoForObject(targetObject.id, scene.objects),
    [targetObject.id, scene.objects]
  );

  const forbiddenIds = useMemo(
    () => new Set<string>([targetObject.id, ...getDescendantIds(scene.objects, targetObject.id)]),
    [scene.objects, targetObject.id]
  );

  const characterCandidates = useMemo(() => {
    return scene.objects.filter((o) => {
      if (forbiddenIds.has(o.id)) return false;
      if (o.type !== 'mesh_3d' && o.type !== 'container') return false;
      return Boolean(resolveGlbInfoForObject(o.id, scene.objects));
    });
  }, [scene.objects, forbiddenIds]);

  const attachableSceneCandidates = useMemo(() => {
    return scene.objects.filter((o) => {
      if (forbiddenIds.has(o.id)) return false;
      return o.type === 'mesh_3d' || o.type === 'container';
    });
  }, [scene.objects, forbiddenIds]);

  const skeletonPrefabs = useMemo(
    () => prefabs.filter((pf) => Boolean(resolveGlbInfoForPrefab(pf))),
    [prefabs]
  );

  const defaultMode: 'attach_this_to_parent' | 'attach_to_this' =
    targetModelInfo && !targetObject.boneSocket?.parentObjectId
      ? 'attach_to_this'
      : 'attach_this_to_parent';

  const [studioMode, setStudioMode] = useState<'attach_this_to_parent' | 'attach_to_this'>(
    defaultMode
  );

  const initialParentSpec = useMemo<BoneSocketSourceSpec>(() => {
    if (
      targetObject.boneSocket?.parentObjectId &&
      characterCandidates.some((c) => c.id === targetObject.boneSocket!.parentObjectId)
    ) {
      return { kind: 'scene_object', objectId: targetObject.boneSocket.parentObjectId };
    }
    if (targetObject.parentId && characterCandidates.some((c) => c.id === targetObject.parentId)) {
      return { kind: 'scene_object', objectId: targetObject.parentId };
    }
    if (characterCandidates[0]) {
      return { kind: 'scene_object', objectId: characterCandidates[0].id };
    }
    if (model3dAssets[0]) {
      return { kind: 'asset_model', assetId: model3dAssets[0].id };
    }
    if (skeletonPrefabs[0]) {
      return { kind: 'prefab', prefabId: skeletonPrefabs[0].id };
    }
    return { kind: 'scene_object', objectId: '' };
  }, [characterCandidates, model3dAssets, skeletonPrefabs, targetObject.boneSocket, targetObject.parentId]);

  const initialChildSpec = useMemo<BoneSocketSourceSpec>(() => {
    const existingBound = scene.objects.find(
      (o) =>
        !forbiddenIds.has(o.id) &&
        (o.parentId === targetObject.id || o.boneSocket?.parentObjectId === targetObject.id) &&
        (o.type === 'mesh_3d' || o.type === 'container')
    );
    if (existingBound) {
      return { kind: 'scene_object', objectId: existingBound.id };
    }
    if (prefabs[0]) {
      return { kind: 'prefab', prefabId: prefabs[0].id };
    }
    const nonGlbProp = attachableSceneCandidates.find((o) => o.mesh3d?.shape !== 'glb');
    if (nonGlbProp) {
      return { kind: 'scene_object', objectId: nonGlbProp.id };
    }
    const anotherAsset = model3dAssets.find((a) => a.id !== targetModelInfo?.assetId);
    if (anotherAsset) {
      return { kind: 'asset_model', assetId: anotherAsset.id };
    }
    if (attachableSceneCandidates[0]) {
      return { kind: 'scene_object', objectId: attachableSceneCandidates[0].id };
    }
    return { kind: 'equipment_template', templateId: 'sword' };
  }, [
    attachableSceneCandidates,
    forbiddenIds,
    model3dAssets,
    prefabs,
    scene.objects,
    targetModelInfo?.assetId,
    targetObject.id,
  ]);

  const [parentSpec, setParentSpec] = useState<BoneSocketSourceSpec>(initialParentSpec);
  const [childSpec, setChildSpec] = useState<BoneSocketSourceSpec>(initialChildSpec);

  const [slotPreset, setSlotPreset] = useState<BoneSocketSlotPreset>(
    targetObject.boneSocket?.slotPreset ?? 'custom'
  );
  const [boneName, setBoneName] = useState<string>(targetObject.boneSocket?.boneName ?? '');
  const [offsetX, setOffsetX] = useState<number>(targetObject.boneSocket?.offsetX ?? 0);
  const [offsetY, setOffsetY] = useState<number>(targetObject.boneSocket?.offsetY ?? 0);
  const [offsetZ, setOffsetZ] = useState<number>(targetObject.boneSocket?.offsetZ ?? 0);
  const [rotX, setRotX] = useState<number>(targetObject.boneSocket?.rotX ?? 0);
  const [rotY, setRotY] = useState<number>(targetObject.boneSocket?.rotY ?? 0);
  const [rotZ, setRotZ] = useState<number>(targetObject.boneSocket?.rotZ ?? 0);
  const [scaleX, setScaleX] = useState<number>(targetObject.boneSocket?.scaleX ?? 1);
  const [scaleY, setScaleY] = useState<number>(targetObject.boneSocket?.scaleY ?? 1);
  const [scaleZ, setScaleZ] = useState<number>(targetObject.boneSocket?.scaleZ ?? 1);

  const [condEnabled, setCondEnabled] = useState<boolean>(
    Boolean(targetObject.boneSocket?.visibilityCondition?.enabled)
  );
  const [condVar, setCondVar] = useState<string>(
    targetObject.boneSocket?.visibilityCondition?.variableName ?? 'arma_equipada'
  );
  const [condOp, setCondOp] = useState<'==' | '!=' | '>' | '>=' | '<' | '<='>(
    targetObject.boneSocket?.visibilityCondition?.operator ?? '=='
  );
  const [condVal, setCondVal] = useState<string>(
    String(targetObject.boneSocket?.visibilityCondition?.value ?? 'true')
  );
  const [createToggleRule, setCreateToggleRule] = useState<boolean>(false);
  const [toggleKey, setToggleKey] = useState<string>('1');

  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [showBones, setShowBones] = useState<boolean>(true);
  const [boneSearch, setBoneSearch] = useState<string>('');
  const [boneNames, setBoneNames] = useState<string[]>([]);
  const [clipNames, setClipNames] = useState<string[]>([]);
  const [activeClip, setActiveClip] = useState<string>('');
  const [isPlayingAnim, setIsPlayingAnim] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [webglError, setWebglError] = useState<boolean>(false);
  const [importingModel, setImportingModel] = useState<boolean>(false);

  // Reiniciar selección inicial al abrir el estudio
  useEffect(() => {
    if (!open) return;
    setStudioMode(defaultMode);
    setParentSpec(initialParentSpec);
    setChildSpec(initialChildSpec);
    if (defaultMode === 'attach_to_this' && initialChildSpec.kind === 'scene_object') {
      const childObj = scene.objects.find((o) => o.id === initialChildSpec.objectId);
      if (childObj?.boneSocket) {
        setSlotPreset(childObj.boneSocket.slotPreset ?? 'custom');
        setBoneName(childObj.boneSocket.boneName ?? '');
        setOffsetX(childObj.boneSocket.offsetX ?? 0);
        setOffsetY(childObj.boneSocket.offsetY ?? 0);
        setOffsetZ(childObj.boneSocket.offsetZ ?? 0);
        setRotX(childObj.boneSocket.rotX ?? 0);
        setRotY(childObj.boneSocket.rotY ?? 0);
        setRotZ(childObj.boneSocket.rotZ ?? 0);
        setScaleX(childObj.boneSocket.scaleX ?? 1);
        setScaleY(childObj.boneSocket.scaleY ?? 1);
        setScaleZ(childObj.boneSocket.scaleZ ?? 1);
        setCondEnabled(Boolean(childObj.boneSocket.visibilityCondition?.enabled));
        setCondVar(childObj.boneSocket.visibilityCondition?.variableName ?? 'arma_equipada');
        setCondOp(childObj.boneSocket.visibilityCondition?.operator ?? '==');
        setCondVal(String(childObj.boneSocket.visibilityCondition?.value ?? 'true'));
      }
    } else if (defaultMode === 'attach_this_to_parent') {
      setSlotPreset(targetObject.boneSocket?.slotPreset ?? 'custom');
      setBoneName(targetObject.boneSocket?.boneName ?? '');
      setOffsetX(targetObject.boneSocket?.offsetX ?? 0);
      setOffsetY(targetObject.boneSocket?.offsetY ?? 0);
      setOffsetZ(targetObject.boneSocket?.offsetZ ?? 0);
      setRotX(targetObject.boneSocket?.rotX ?? 0);
      setRotY(targetObject.boneSocket?.rotY ?? 0);
      setRotZ(targetObject.boneSocket?.rotZ ?? 0);
      setScaleX(targetObject.boneSocket?.scaleX ?? 1);
      setScaleY(targetObject.boneSocket?.scaleY ?? 1);
      setScaleZ(targetObject.boneSocket?.scaleZ ?? 1);
    }
  }, [open]);

  const activeParentSpec: BoneSocketSourceSpec =
    studioMode === 'attach_to_this'
      ? { kind: 'scene_object', objectId: targetObject.id }
      : parentSpec;

  const activeChildSpec: BoneSocketSourceSpec =
    studioMode === 'attach_to_this'
      ? childSpec
      : { kind: 'scene_object', objectId: targetObject.id };

  const parentKey = serializeSpecKey(activeParentSpec);
  const childKey = serializeSpecKey(activeChildSpec);

  const parentModelInfo = useMemo<ResolvedGlbModelInfo | null>(() => {
    if (activeParentSpec.kind === 'scene_object') {
      if (!activeParentSpec.objectId) return null;
      return resolveGlbInfoForObject(activeParentSpec.objectId, scene.objects);
    }
    if (activeParentSpec.kind === 'asset_model') {
      return {
        assetId: activeParentSpec.assetId,
        isUnpacked: false,
        scale: { sx: 1, sy: 1, sz: 1 },
      };
    }
    if (activeParentSpec.kind === 'prefab') {
      const pf = prefabs.find((p) => p.id === activeParentSpec.prefabId);
      return pf ? resolveGlbInfoForPrefab(pf) : null;
    }
    return null;
  }, [activeParentSpec, scene.objects, prefabs]);

  const childBaseScale = useMemo(() => {
    if (activeChildSpec.kind === 'scene_object') {
      const o = scene.objects.find((cand) => cand.id === activeChildSpec.objectId);
      return o?.transform3d ?? { sx: 1, sy: 1, sz: 1 };
    }
    if (activeChildSpec.kind === 'prefab') {
      const pf = prefabs.find((p) => p.id === activeChildSpec.prefabId);
      const r = pf?.objects.find((o) => o.id === pf.rootObjectId) ?? pf?.objects[0];
      return r?.transform3d ?? { sx: 1, sy: 1, sz: 1 };
    }
    return { sx: 1, sy: 1, sz: 1 };
  }, [activeChildSpec, scene.objects, prefabs]);

  const stateRef = useRef({
    boneName,
    offsetX,
    offsetY,
    offsetZ,
    rotX,
    rotY,
    rotZ,
    scaleX,
    scaleY,
    scaleZ,
    gizmoMode,
    showBones,
    activeClip,
    isPlayingAnim,
    childBaseScale,
    parentIdForLog:
      activeParentSpec.kind === 'scene_object' ? activeParentSpec.objectId : 'preview_parent',
    sceneObjects: scene.objects,
    assets,
    assetBlobs,
    prefabs,
    activeParentSpec,
    activeChildSpec,
    parentModelInfo,
    studioMode,
  });
  stateRef.current = {
    boneName,
    offsetX,
    offsetY,
    offsetZ,
    rotX,
    rotY,
    rotZ,
    scaleX,
    scaleY,
    scaleZ,
    gizmoMode,
    showBones,
    activeClip,
    isPlayingAnim,
    childBaseScale,
    parentIdForLog:
      activeParentSpec.kind === 'scene_object' ? activeParentSpec.objectId : 'preview_parent',
    sceneObjects: scene.objects,
    assets,
    assetBlobs,
    prefabs,
    activeParentSpec,
    activeChildSpec,
    parentModelInfo,
    studioMode,
  };

  const reattachBoneRef = useRef<((nextBone: string) => void) | null>(null);
  const syncTransformRef = useRef<(() => void) | null>(null);
  const setGizmoModeRef = useRef<((m: 'translate' | 'rotate' | 'scale') => void) | null>(null);
  const setAnimRef = useRef<((clip: string, play: boolean) => void) | null>(null);
  const loadParentRef = useRef<(() => Promise<void>) | null>(null);
  const loadChildRef = useRef<(() => Promise<void>) | null>(null);
  const focusBoneRef = useRef<(() => void) | null>(null);
  const focusCharacterRef = useRef<(() => void) | null>(null);

  // Efecto 1: Montar visor 3D WebGL UNA sola vez mientras el modal esté abierto
  useEffect(() => {
    if (!open) return;
    const host = hostRef.current;
    if (!host) return;

    const stageDisposer = new ResourceDisposer();
    let parentDisposer: ResourceDisposer | null = null;
    let childDisposer: ResourceDisposer | null = null;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'low-power',
      });
    } catch {
      setWebglError(true);
      return;
    }
    setWebglError(false);

    const isSoftware = detectSoftwareWebGL(renderer);
    let lastW = Math.max(320, Math.round(host.clientWidth));
    let lastH = Math.max(280, Math.round(host.clientHeight));

    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setSize(lastW, lastH);

    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    const threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color('#0b0f19');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    threeScene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(42, lastW / lastH, 0.03, 180);
    camera.position.set(1.5, 1.4, 2.2);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 0.08;
    orbit.maxDistance = 40;
    orbit.target.set(0, 0.6, 0);

    const gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setSize(0.75);
    gizmo.setSpace('local');
    gizmo.setMode(stateRef.current.gizmoMode);
    const gizmoHelper = gizmo.getHelper();
    threeScene.add(gizmoHelper);

    threeScene.add(new THREE.HemisphereLight('#bae6fd', '#1e293b', 1.2));
    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.05);
    keyLight.position.set(4, 7, 5);
    threeScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.95);
    rimLight.position.set(-5, 3, -4);
    threeScene.add(rimLight);

    const grid = new THREE.GridHelper(12, 24, '#334155', '#1e293b');
    threeScene.add(grid);

    const stageRoot = new THREE.Group();
    threeScene.add(stageRoot);

    const charWrapper = new THREE.Group();
    stageRoot.add(charWrapper);

    const boneMarkersGroup = new THREE.Group();
    threeScene.add(boneMarkersGroup);

    const markerGeo = stageDisposer.trackGeometry(new THREE.SphereGeometry(0.024, 12, 10));
    const markerDefaultMat = stageDisposer.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        depthTest: false,
        transparent: true,
        opacity: 0.85,
      })
    );
    const markerActiveMat = stageDisposer.trackMaterial(
      new THREE.MeshBasicMaterial({ color: '#22d3ee', depthTest: false })
    );

    // Cruz de referencia en origen del objeto equipado para localizarlo siempre al instante
    const originAxisGeo = stageDisposer.trackGeometry(new THREE.SphereGeometry(0.018, 8, 6));
    const originAxisMat = stageDisposer.trackMaterial(
      new THREE.MeshBasicMaterial({ color: '#38bdf8', depthTest: false })
    );

    let disposed = false;
    let parentSeq = 0;
    let childSeq = 0;
    let charRoot: THREE.Object3D | null = null;
    let skelHelper: THREE.SkeletonHelper | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    let currentAction: THREE.AnimationAction | null = null;
    const actionMap = new Map<string, THREE.AnimationAction>();
    const boneMarkerPairs: Array<{ bone: THREE.Object3D; marker: THREE.Mesh }> = [];
    const itemHolder = new THREE.Group();
    itemHolder.name = '__studioItemHolder__';
    stageRoot.add(itemHolder);

    const syncItemHolderTransform = () => {
      const s = stateRef.current;
      if (charRoot && itemHolder.parent?.userData?.isBoneRigCompensator) {
        const boneObj = s.boneName ? findBoneObjectInRoot(charRoot, s.boneName) : null;
        if (boneObj) {
          attachChildToBoneCompensated(
            charWrapper,
            boneObj,
            itemHolder,
            s.childBaseScale,
            {
              parentObjectId: s.parentIdForLog,
              boneName: s.boneName,
              offsetX: s.offsetX,
              offsetY: s.offsetY,
              offsetZ: s.offsetZ,
              rotX: s.rotX,
              rotY: s.rotY,
              rotZ: s.rotZ,
              scaleX: s.scaleX,
              scaleY: s.scaleY,
              scaleZ: s.scaleZ,
            }
          );
          return;
        }
      }
      itemHolder.position.set(s.offsetX, s.offsetY, s.offsetZ);
      itemHolder.rotation.set(
        THREE.MathUtils.degToRad(s.rotX),
        THREE.MathUtils.degToRad(s.rotY),
        THREE.MathUtils.degToRad(s.rotZ)
      );
      const bSc = resolveBoneSocketScale(s.childBaseScale, {
        parentObjectId: s.parentIdForLog,
        boneName: s.boneName,
        offsetX: s.offsetX,
        offsetY: s.offsetY,
        offsetZ: s.offsetZ,
        rotX: s.rotX,
        rotY: s.rotY,
        rotZ: s.rotZ,
        scaleX: s.scaleX,
        scaleY: s.scaleY,
        scaleZ: s.scaleZ,
      });
      itemHolder.scale.set(
        safeScaleComponent3D(bSc.x),
        safeScaleComponent3D(bSc.y),
        safeScaleComponent3D(bSc.z)
      );
    };

    const attachItemToBone = (nextBoneName: string) => {
      const s = stateRef.current;
      detachFromBoneCompensator(itemHolder);

      if (!charRoot) {
        stageRoot.add(itemHolder);
        syncItemHolderTransform();
        gizmo.attach(itemHolder);
        return;
      }

      const boneObj = nextBoneName ? findBoneObjectInRoot(charRoot, nextBoneName) : null;
      if (boneObj) {
        attachChildToBoneCompensated(
          charWrapper,
          boneObj,
          itemHolder,
          s.childBaseScale,
          {
            parentObjectId: s.parentIdForLog,
            boneName: nextBoneName,
            offsetX: s.offsetX,
            offsetY: s.offsetY,
            offsetZ: s.offsetZ,
            rotX: s.rotX,
            rotY: s.rotY,
            rotZ: s.rotZ,
            scaleX: s.scaleX,
            scaleY: s.scaleY,
            scaleZ: s.scaleZ,
          }
        );
      } else {
        charWrapper.add(itemHolder);
        syncItemHolderTransform();
      }
      gizmo.attach(itemHolder);
      boneMarkerPairs.forEach(({ bone, marker }) => {
        const isAct = bone === boneObj || (Boolean(nextBoneName) && bone.name === nextBoneName);
        marker.material = isAct ? markerActiveMat : markerDefaultMat;
        marker.scale.setScalar(isAct ? 1.55 : 1.0);
      });
    };

    let userAdjustedCamera = false;
    orbit.addEventListener('start', () => {
      userAdjustedCamera = true;
    });

    const frameCameraOnCharacter = (includeAttachments = true) => {
      stageRoot.updateMatrixWorld(true);
      const targetGroup = includeAttachments ? stageRoot : charWrapper;
      const worldBb = new THREE.Box3().setFromObject(targetGroup);
      const center = new THREE.Vector3(0, 0.75, 0);
      const size = new THREE.Vector3(1, 1.5, 1);
      if (!worldBb.isEmpty()) {
        worldBb.getCenter(center);
        worldBb.getSize(size);
      }
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const fitHeightDist = (size.y * 0.65) / Math.max(0.2, Math.tan(fovRad / 2));
      const fitWidthDist = (Math.max(size.x, size.z) * 0.75) / Math.max(0.2, Math.tan(fovRad / 2));
      const radius = Math.max(1.2, fitHeightDist, fitWidthDist, size.length() * 0.78);
      orbit.target.copy(center);
      camera.position.set(
        center.x + radius * 0.68,
        center.y + radius * 0.28,
        center.z + radius * 0.85
      );
      orbit.update();
    };

    const frameCameraOnActiveBone = () => {
      const s = stateRef.current;
      const boneObj =
        charRoot && s.boneName ? findBoneObjectInRoot(charRoot, s.boneName) : null;
      const targetPt = new THREE.Vector3(0, 0.7, 0);
      if (boneObj) {
        boneObj.updateMatrixWorld(true);
        boneObj.getWorldPosition(targetPt);
      } else {
        itemHolder.updateMatrixWorld(true);
        itemHolder.getWorldPosition(targetPt);
      }
      const dir = camera.position.clone().sub(orbit.target);
      if (dir.lengthSq() < 1e-4) dir.set(0.6, 0.35, 0.85);
      dir.normalize();
      orbit.target.copy(targetPt);
      camera.position.copy(targetPt).addScaledVector(dir, 0.72);
      orbit.update();
    };

    reattachBoneRef.current = attachItemToBone;
    syncTransformRef.current = syncItemHolderTransform;
    focusBoneRef.current = frameCameraOnActiveBone;
    focusCharacterRef.current = frameCameraOnCharacter;
    setGizmoModeRef.current = (m) => {
      gizmo.setMode(m);
    };
    setAnimRef.current = (clip, play) => {
      if (!mixer) return;
      if (!play || !clip) {
        if (currentAction) currentAction.paused = true;
        return;
      }
      const nextAct = actionMap.get(clip);
      if (nextAct) {
        if (currentAction && currentAction !== nextAct) currentAction.stop();
        nextAct.enabled = true;
        nextAct.paused = false;
        nextAct.reset().play();
        currentAction = nextAct;
      }
    };

    const onDraggingChanged = (ev: { value?: unknown }) => {
      orbit.enabled = !Boolean(ev.value);
    };
    const onGizmoChange = () => {
      setOffsetX(round3(itemHolder.position.x));
      setOffsetY(round3(itemHolder.position.y));
      setOffsetZ(round3(itemHolder.position.z));
      setRotX(round1(THREE.MathUtils.radToDeg(itemHolder.rotation.x)));
      setRotY(round1(THREE.MathUtils.radToDeg(itemHolder.rotation.y)));
      setRotZ(round1(THREE.MathUtils.radToDeg(itemHolder.rotation.z)));
      const bScale = stateRef.current.childBaseScale;
      const baseSx = Math.abs(bScale.sx) > 1e-4 ? bScale.sx : 1;
      const baseSy = Math.abs(bScale.sy) > 1e-4 ? bScale.sy : 1;
      const baseSz = Math.abs(bScale.sz) > 1e-4 ? bScale.sz : 1;
      setScaleX(round3(itemHolder.scale.x / baseSx));
      setScaleY(round3(itemHolder.scale.y / baseSy));
      setScaleZ(round3(itemHolder.scale.z / baseSz));
    };
    gizmo.addEventListener('dragging-changed', onDraggingChanged);
    gizmo.addEventListener('objectChange', onGizmoChange);

    // Construye un único nodo visual (GLB o malla modular) para pieza/arma
    const buildSingleNodeVisual = async (
      gObj: GameObjectData,
      localDisposer: ResourceDisposer,
      seqGuard: () => boolean
    ): Promise<THREE.Object3D | null> => {
      const m3 = gObj.mesh3d;
      if (!m3) return null;

      if (m3.shape === 'glb' && m3.glbAssetId) {
        const blob = stateRef.current.assetBlobs.get(m3.glbAssetId);
        const assetMeta = stateRef.current.assets.find((a) => a.id === m3.glbAssetId);
        if (blob) {
          try {
            const loaded = await loadModel3DFromBlob(blob, assetMeta?.format ?? assetMeta?.name, {
              normalizeSize: m3.glbNodePath ? false : 1.0,
            });
            if (seqGuard()) {
              localDisposer.trackObject3D(loaded.root);
              return null;
            }
            if (m3.glbNodePath) {
              const isolated = extractUnpackedNodeVisual(
                loaded.root,
                m3,
                gObj.opacity ?? 1,
                {},
                isSoftware,
                localDisposer
              );
              localDisposer.trackObject3D(loaded.root);
              if (isolated) {
                localDisposer.trackObject3D(isolated);
                return isolated;
              }
            }
            localDisposer.trackObject3D(loaded.root);
            return loaded.root;
          } catch {
            // fallback modular
          }
        }
      }

      const geom = localDisposer.trackGeometry(buildModularGeometry(m3));
      const mat = localDisposer.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: m3.color || '#38bdf8',
          metalness: m3.metalness ?? 0.35,
          roughness: m3.roughness ?? 0.45,
          emissive: new THREE.Color(m3.emissive ?? '#000000'),
          emissiveIntensity: m3.emissiveIntensity ?? 0,
          transparent: (gObj.opacity ?? 1) < 1,
          opacity: gObj.opacity ?? 1,
        })
      );
      if (m3.textureAssetId) {
        const texBlob = stateRef.current.assetBlobs.get(m3.textureAssetId);
        if (texBlob) {
          const url = URL.createObjectURL(texBlob);
          const loader = new THREE.TextureLoader();
          loader.load(
            url,
            (tex) => {
              URL.revokeObjectURL(url);
              if (seqGuard()) {
                tex.dispose();
                return;
              }
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              localDisposer.trackTexture(tex);
              mat.map = tex;
              mat.color.set('#ffffff');
              mat.needsUpdate = true;
            },
            undefined,
            () => URL.revokeObjectURL(url)
          );
        }
      }
      return new THREE.Mesh(geom, mat);
    };

    // Construye la jerarquía multi-pieza completa de un GameObject o Prefab (contenedores + todas sus piezas hijas)
    const buildVisualHierarchyFromObjects = async (
      rootObj: GameObjectData,
      pool: GameObjectData[],
      localDisposer: ResourceDisposer,
      seqGuard: () => boolean,
      adoptOrphans: boolean
    ): Promise<{ group: THREE.Group; partCount: number }> => {
      const rootVisual = new THREE.Group();
      rootVisual.name = rootObj.name || 'AttachmentRoot';
      const poolIds = new Set(pool.map((o) => o.id));
      const visited = new Set<string>();
      let partCount = 0;

      const mountSubtree = async (
        cur: GameObjectData,
        parentGroup: THREE.Group,
        isRootNode: boolean
      ) => {
        if (visited.has(cur.id) || seqGuard()) return;
        visited.add(cur.id);

        let nodeContainer: THREE.Group;
        if (isRootNode) {
          // La escala de rootObj ya la aplica itemHolder via childBaseScale; su posición/rotación vienen del socket.
          nodeContainer = parentGroup;
        } else {
          nodeContainer = new THREE.Group();
          nodeContainer.name = cur.name;
          const t = cur.transform3d ?? { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
          nodeContainer.position.set(t.x ?? 0, t.y ?? 0, t.z ?? 0);
          nodeContainer.rotation.set(
            THREE.MathUtils.degToRad(t.rx ?? 0),
            THREE.MathUtils.degToRad(t.ry ?? 0),
            THREE.MathUtils.degToRad(t.rz ?? 0)
          );
          nodeContainer.scale.set(
            safeScaleComponent3D(t.sx ?? 1),
            safeScaleComponent3D(t.sy ?? 1),
            safeScaleComponent3D(t.sz ?? 1)
          );
          parentGroup.add(nodeContainer);
        }

        if (cur.mesh3d) {
          const vis = await buildSingleNodeVisual(cur, localDisposer, seqGuard);
          if (seqGuard()) return;
          if (vis) {
            nodeContainer.add(vis);
            partCount++;
          }
        }

        const directChildren = pool.filter(
          (cand) =>
            !visited.has(cand.id) &&
            (cand.parentId === cur.id ||
              (adoptOrphans &&
                isRootNode &&
                cand.id !== rootObj.id &&
                (!cand.parentId || !poolIds.has(cand.parentId))))
        );
        for (const ch of directChildren) {
          await mountSubtree(ch, nodeContainer, false);
          if (seqGuard()) return;
        }
      };

      await mountSubtree(rootObj, rootVisual, true);
      if (partCount === 0 && !seqGuard()) {
        // Respaldo visible si es un contenedor vacío sin mallas hijas aún
        const phGeo = localDisposer.trackGeometry(new THREE.BoxGeometry(0.18, 0.65, 0.18));
        const phMat = localDisposer.trackMaterial(
          new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.35, roughness: 0.45 })
        );
        rootVisual.add(new THREE.Mesh(phGeo, phMat));
      }
      return { group: rootVisual, partCount };
    };

    const loadChildAttachment = async () => {
      const seq = ++childSeq;
      const isStale = () => disposed || seq !== childSeq;

      const prevChildDisposer = childDisposer;
      const nextChildDisposer = new ResourceDisposer();
      childDisposer = nextChildDisposer;

      while (itemHolder.children.length > 0) {
        itemHolder.remove(itemHolder.children[0]);
      }
      prevChildDisposer?.disposeAll();

      const s = stateRef.current;
      const spec = s.activeChildSpec;
      let builtGroup: THREE.Group | null = null;
      let infoLabel = '';

      if (spec.kind === 'equipment_template') {
        builtGroup = buildEquipmentTemplatePreviewGroup(spec.templateId, nextChildDisposer);
        const tpl = EQUIPMENT_TEMPLATES.find((t) => t.id === spec.templateId);
        infoLabel = tpl ? `${tpl.name} (${tpl.parts.length} piezas)` : 'Plantilla equipada';
      } else if (spec.kind === 'scene_object') {
        const gObj = s.sceneObjects.find((o) => o.id === spec.objectId);
        if (gObj) {
          const res = await buildVisualHierarchyFromObjects(
            gObj,
            s.sceneObjects,
            nextChildDisposer,
            isStale,
            false
          );
          if (isStale()) {
            nextChildDisposer.disposeAll();
            return;
          }
          builtGroup = res.group;
          infoLabel = `${gObj.name} (${Math.max(1, res.partCount)} pieza${res.partCount === 1 ? '' : 's'})`;
        }
      } else if (spec.kind === 'prefab') {
        const pf = s.prefabs.find((p) => p.id === spec.prefabId);
        if (pf && pf.objects.length > 0) {
          const root = pf.objects.find((o) => o.id === pf.rootObjectId) ?? pf.objects[0];
          const res = await buildVisualHierarchyFromObjects(
            root,
            pf.objects,
            nextChildDisposer,
            isStale,
            true
          );
          if (isStale()) {
            nextChildDisposer.disposeAll();
            return;
          }
          builtGroup = res.group;
          infoLabel = `Prefab "${pf.name}" (${Math.max(1, res.partCount)} pieza${res.partCount === 1 ? '' : 's'})`;
        }
      } else if (spec.kind === 'asset_model') {
        const blob = s.assetBlobs.get(spec.assetId);
        const assetMeta = s.assets.find((a) => a.id === spec.assetId);
        if (blob) {
          try {
            const loaded = await loadModel3DFromBlob(blob, assetMeta?.format ?? assetMeta?.name, {
              normalizeSize: 1.0,
            });
            if (isStale()) {
              nextChildDisposer.trackObject3D(loaded.root);
              nextChildDisposer.disposeAll();
              return;
            }
            nextChildDisposer.trackObject3D(loaded.root);
            const wrap = new THREE.Group();
            wrap.add(loaded.root);
            builtGroup = wrap;
            infoLabel = assetMeta?.name || 'Modelo 3D';
          } catch {
            // Fallback debajo
          }
        }
      } else if (spec.kind === 'modular_shape' && spec.isSword) {
        builtGroup = buildEquipmentTemplatePreviewGroup('sword', nextChildDisposer);
        infoLabel = 'Espada Modular';
      } else if (spec.kind === 'modular_shape') {
        const geom = nextChildDisposer.trackGeometry(
          buildModularGeometry({
            shape: spec.shape,
            color: '#38bdf8',
            metalness: 0.45,
            roughness: 0.35,
            castShadow: true,
            receiveShadow: true,
          })
        );
        const mat = nextChildDisposer.trackMaterial(
          new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.45, roughness: 0.35 })
        );
        const m = new THREE.Mesh(geom, mat);
        m.scale.setScalar(0.25);
        builtGroup = new THREE.Group();
        builtGroup.add(m);
        infoLabel = spec.label;
      }

      if (isStale()) {
        nextChildDisposer.disposeAll();
        return;
      }

      if (!builtGroup) {
        const geom = nextChildDisposer.trackGeometry(new THREE.BoxGeometry(0.18, 0.5, 0.18));
        const mat = nextChildDisposer.trackMaterial(
          new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.3, roughness: 0.5 })
        );
        builtGroup = new THREE.Group();
        builtGroup.add(new THREE.Mesh(geom, mat));
        infoLabel = 'Accesorio de respaldo';
      }

      // Marcador mínimo de pivote de anclaje
      const pivotDot = new THREE.Mesh(originAxisGeo, originAxisMat);
      itemHolder.add(builtGroup, pivotDot);
      attachItemToBone(stateRef.current.boneName);
      if (!userAdjustedCamera && charRoot) {
        frameCameraOnCharacter(true);
      }
      if (infoLabel) {
        setStatusMsg(`Equipado: ${infoLabel}. Arrastra el gizmo (W/E/S) o elige un hueso.`);
      }
    };

    const loadCharacter = async () => {
      const seq = ++parentSeq;
      const isStale = () => disposed || seq !== parentSeq;

      const prevParentDisposer = parentDisposer;
      const nextParentDisposer = new ResourceDisposer();
      parentDisposer = nextParentDisposer;

      detachFromBoneCompensator(itemHolder);
      stageRoot.add(itemHolder);
      if (skelHelper) {
        threeScene.remove(skelHelper);
        skelHelper.dispose();
        skelHelper = null;
      }
      if (mixer) {
        mixer.stopAllAction();
        mixer = null;
      }
      currentAction = null;
      actionMap.clear();
      boneMarkersGroup.clear();
      boneMarkerPairs.length = 0;
      charWrapper.clear();
      charWrapper.position.set(0, 0, 0);
      charWrapper.rotation.set(0, 0, 0);
      charWrapper.scale.set(1, 1, 1);
      charRoot = null;
      prevParentDisposer?.disposeAll();

      const info = stateRef.current.parentModelInfo;
      if (!info) {
        setStatusMsg(
          stateRef.current.studioMode === 'attach_to_this'
            ? 'Este objeto no tiene esqueleto GLB/FBX. Cambia al modo "Anclar ESTE objeto a otro".'
            : 'Selecciona un personaje en escena, un modelo 3D de la librería o un Prefab con esqueleto.'
        );
        setBoneNames([]);
        setClipNames([]);
        attachItemToBone('');
        return;
      }

      setStatusMsg('Cargando esqueleto del personaje...');
      const blob = stateRef.current.assetBlobs.get(info.assetId);
      const assetMeta = stateRef.current.assets.find((a) => a.id === info.assetId);
      if (!blob) {
        setStatusMsg('Archivo 3D del personaje no disponible en memoria.');
        return;
      }

      try {
        const loaded = await loadModel3DFromBlob(blob, assetMeta?.format ?? assetMeta?.name, {
          normalizeSize: info.isUnpacked ? false : 1.0,
        });
        if (isStale()) {
          nextParentDisposer.trackObject3D(loaded.root);
          nextParentDisposer.disposeAll();
          return;
        }
        nextParentDisposer.trackObject3D(loaded.root);
        charRoot = loaded.root;

        const pT = info.scale;
        charWrapper.scale.set(
          safeScaleComponent3D(pT.sx),
          safeScaleComponent3D(pT.sy),
          safeScaleComponent3D(pT.sz)
        );
        charRoot.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(charRoot);
        if (!bb.isEmpty()) {
          charWrapper.position.y = -bb.min.y * safeScaleComponent3D(pT.sy);
        }
        charWrapper.add(charRoot);
        frameCameraOnCharacter();

        const discoveredBones: THREE.Object3D[] = [];
        const boneNameSet = new Set<string>();
        charRoot.traverse((node) => {
          if ((node as THREE.Bone).isBone && node.name) {
            discoveredBones.push(node);
            boneNameSet.add(node.name);
          }
        });
        const sortedNames = Array.from(boneNameSet);
        setBoneNames(sortedNames);

        if (discoveredBones.length > 0) {
          skelHelper = new THREE.SkeletonHelper(charRoot);
          threeScene.add(skelHelper);
          discoveredBones.forEach((b) => {
            const marker = new THREE.Mesh(markerGeo, markerDefaultMat);
            marker.userData.boneName = b.name;
            marker.renderOrder = 10;
            boneMarkersGroup.add(marker);
            boneMarkerPairs.push({ bone: b, marker });
          });
        }

        if (loaded.animations.length > 0) {
          mixer = new THREE.AnimationMixer(charRoot);
          const names: string[] = [];
          loaded.animations.forEach((cl, idx) => {
            const cName = cl.name || `Clip_${idx + 1}`;
            names.push(cName);
            actionMap.set(cName, mixer!.clipAction(cl));
          });
          setClipNames(names);
          setActiveClip((prev) => prev || names[0] || '');
        } else {
          setClipNames([]);
        }

        let initialBone = stateRef.current.boneName;
        if (!initialBone || !sortedNames.includes(initialBone)) {
          initialBone =
            matchBonePresetToNames(sortedNames, 'right_hand') ?? sortedNames[0] ?? '';
          if (initialBone) setBoneName(initialBone);
        }
        attachItemToBone(initialBone);
        if (!userAdjustedCamera) {
          frameCameraOnCharacter(true);
        }
        setStatusMsg(
          sortedNames.length > 0
            ? `${sortedNames.length} huesos detectados. Haz clic en una esfera o usa Mover/Rotar/Escalar.`
            : 'Este modelo no contiene huesos (THREE.Bone).'
        );
      } catch {
        if (!isStale()) {
          setStatusMsg('No se pudo cargar la malla 3D del personaje.');
        }
      }
    };

    loadParentRef.current = loadCharacter;
    loadChildRef.current = loadChildAttachment;

    void loadCharacter();
    void loadChildAttachment();

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!stateRef.current.showBones || gizmo.dragging) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(boneMarkersGroup.children, false);
      if (hits.length > 0) {
        const picked = hits[0].object.userData.boneName as string | undefined;
        if (picked) {
          setSlotPreset('custom');
          setBoneName(picked);
          attachItemToBone(picked);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'w') {
        setGizmoMode('translate');
        gizmo.setMode('translate');
      } else if (k === 'e') {
        setGizmoMode('rotate');
        gizmo.setMode('rotate');
      } else if (k === 's') {
        setGizmoMode('scale');
        gizmo.setMode('scale');
      } else if (k === 'f') {
        frameCameraOnActiveBone();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const onResize = () => {
      if (!host || disposed) return;
      const w = Math.max(320, Math.round(host.clientWidth));
      const h = Math.max(280, Math.round(host.clientHeight));
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(threeScene, camera);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);

    const tmpPos = new THREE.Vector3();
    let lastTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (mixer && stateRef.current.isPlayingAnim) {
        mixer.update(dt);
      }

      if (skelHelper) skelHelper.visible = stateRef.current.showBones;
      boneMarkersGroup.visible = stateRef.current.showBones;
      if (stateRef.current.showBones) {
        for (const pair of boneMarkerPairs) {
          pair.bone.getWorldPosition(tmpPos);
          pair.marker.position.copy(tmpPos);
        }
      }

      orbit.update();
      renderer.render(threeScene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      gizmo.removeEventListener('dragging-changed', onDraggingChanged);
      gizmo.removeEventListener('objectChange', onGizmoChange);
      gizmo.detach();
      gizmo.dispose();
      orbit.dispose();
      if (mixer) mixer.stopAllAction();
      if (skelHelper) skelHelper.dispose();
      detachFromBoneCompensator(itemHolder);
      parentDisposer?.disposeAll();
      childDisposer?.disposeAll();
      stageDisposer.disposeAll();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      reattachBoneRef.current = null;
      syncTransformRef.current = null;
      loadParentRef.current = null;
      loadChildRef.current = null;
      focusBoneRef.current = null;
      focusCharacterRef.current = null;
    };
  }, [open]);

  // Efecto 2: Recargar SOLO el personaje cuando cambia el personaje padre
  useEffect(() => {
    if (!open) return;
    void loadParentRef.current?.();
  }, [open, studioMode, parentKey, parentModelInfo?.assetId]);

  // Efecto 3: Recargar SOLO el objeto/prefab/plantilla equipado sin destruir WebGL ni cámara
  useEffect(() => {
    if (!open) return;
    void loadChildRef.current?.();
  }, [open, studioMode, childKey]);

  useEffect(() => {
    syncTransformRef.current?.();
  }, [offsetX, offsetY, offsetZ, rotX, rotY, rotZ, scaleX, scaleY, scaleZ]);

  useEffect(() => {
    setGizmoModeRef.current?.(gizmoMode);
  }, [gizmoMode]);

  useEffect(() => {
    setAnimRef.current?.(activeClip, isPlayingAnim);
  }, [activeClip, isPlayingAnim]);

  if (!open) return null;

  const filteredBones = boneNames.filter((bn) =>
    bn.toLowerCase().includes(boneSearch.trim().toLowerCase())
  );

  const handleSelectPreset = (presetId: BoneSocketSlotPreset) => {
    setSlotPreset(presetId);
    const info = BONE_SOCKET_PRESETS.find((p) => p.id === presetId);
    const matched = matchBonePresetToNames(boneNames, presetId);
    if (matched) {
      setBoneName(matched);
      reattachBoneRef.current?.(matched);
    }
    if (info) {
      setOffsetX(info.defaultOffset.x);
      setOffsetY(info.defaultOffset.y);
      setOffsetZ(info.defaultOffset.z);
      setRotX(info.defaultRot.x);
      setRotY(info.defaultRot.y);
      setRotZ(info.defaultRot.z);
    }
  };

  const handlePickEquipmentTemplate = (templateId: EquipmentTemplateId) => {
    setChildSpec({ kind: 'equipment_template', templateId });
    const tpl = EQUIPMENT_TEMPLATES.find((t) => t.id === templateId);
    if (tpl && (!boneName || boneNames.length > 0 && !boneNames.includes(boneName))) {
      const matched = matchBonePresetToNames(boneNames, tpl.recommendedSlot);
      if (matched) {
        setSlotPreset(tpl.recommendedSlot);
        setBoneName(matched);
        reattachBoneRef.current?.(matched);
      }
    }
  };

  const handleResetSocketTransform = () => {
    setOffsetX(0);
    setOffsetY(0);
    setOffsetZ(0);
    setRotX(0);
    setRotY(0);
    setRotZ(0);
    setScaleX(1);
    setScaleY(1);
    setScaleZ(1);
  };

  const handleImportModelFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onImportFiles) return;
    setImportingModel(true);
    try {
      const created = await onImportFiles(Array.from(files));
      const newModel = created?.find((a) => a.kind === 'model3d');
      if (newModel) {
        const nextSpec: BoneSocketSourceSpec = { kind: 'asset_model', assetId: newModel.id };
        if (studioMode === 'attach_to_this') {
          setChildSpec(nextSpec);
        } else {
          setParentSpec(nextSpec);
          setBoneName('');
        }
      }
    } finally {
      setImportingModel(false);
    }
  };

  const hasValidParent =
    activeParentSpec.kind !== 'scene_object' || Boolean(activeParentSpec.objectId);
  const hasValidChild =
    activeChildSpec.kind !== 'scene_object' || Boolean(activeChildSpec.objectId);
  const canApply = hasValidParent && hasValidChild && Boolean(boneName.trim()) && Boolean(parentModelInfo);

  const handleConfirmApply = () => {
    if (!canApply) return;
    const finalSocket: BoneSocketAttachment3D = {
      parentObjectId:
        activeParentSpec.kind === 'scene_object' ? activeParentSpec.objectId : '',
      boneName: boneName.trim(),
      slotPreset,
      offsetX,
      offsetY,
      offsetZ,
      rotX,
      rotY,
      rotZ,
      scaleX,
      scaleY,
      scaleZ,
      visibilityCondition: condEnabled
        ? {
            enabled: true,
            variableName: condVar.trim() || 'arma_equipada',
            operator: condOp,
            value: condVal.trim() || 'true',
          }
        : undefined,
    };
    onApplyBoneSocket({
      mode: studioMode,
      parentSpec: activeParentSpec,
      childSpec: activeChildSpec,
      boneSocket: finalSocket,
      createToggleMechanic:
        condEnabled && createToggleRule
          ? {
              key: toggleKey || '1',
              variableName: condVar.trim() || 'arma_equipada',
              activeValue: condVal.trim() || 'true',
            }
          : undefined,
    });
    onClose();
  };

  const renderSourceSelector = (
    role: 'parent' | 'child',
    spec: BoneSocketSourceSpec,
    setSpec: (next: BoneSocketSourceSpec) => void
  ) => {
    const encodedValue = serializeSpecKey(spec);
    const sceneOpts = role === 'parent' ? characterCandidates : attachableSceneCandidates;
    const prefabOpts = role === 'parent' ? skeletonPrefabs : prefabs;

    const handleSelectChange = (raw: string) => {
      if (raw.startsWith('tpl:')) {
        const tid = raw.slice(4) as EquipmentTemplateId;
        handlePickEquipmentTemplate(tid);
      } else if (raw.startsWith('scene:')) {
        const objectId = raw.slice(6);
        setSpec({ kind: 'scene_object', objectId });
        if (role === 'parent') {
          setBoneName('');
        } else {
          const obj = scene.objects.find((o) => o.id === objectId);
          if (obj?.boneSocket && obj.boneSocket.parentObjectId === targetObject.id) {
            setSlotPreset(obj.boneSocket.slotPreset ?? 'custom');
            if (obj.boneSocket.boneName) setBoneName(obj.boneSocket.boneName);
            setOffsetX(obj.boneSocket.offsetX ?? 0);
            setOffsetY(obj.boneSocket.offsetY ?? 0);
            setOffsetZ(obj.boneSocket.offsetZ ?? 0);
            setRotX(obj.boneSocket.rotX ?? 0);
            setRotY(obj.boneSocket.rotY ?? 0);
            setRotZ(obj.boneSocket.rotZ ?? 0);
            setScaleX(obj.boneSocket.scaleX ?? 1);
            setScaleY(obj.boneSocket.scaleY ?? 1);
            setScaleZ(obj.boneSocket.scaleZ ?? 1);
          }
        }
      } else if (raw.startsWith('asset:')) {
        setSpec({ kind: 'asset_model', assetId: raw.slice(6) });
        if (role === 'parent') setBoneName('');
      } else if (raw.startsWith('prefab:')) {
        setSpec({ kind: 'prefab', prefabId: raw.slice(7) });
        if (role === 'parent') setBoneName('');
      } else if (raw === 'mod:box:sword') {
        setSpec({ kind: 'modular_shape', shape: 'box', label: 'Espada Modular', isSword: true });
      } else if (raw === 'mod:box:std') {
        setSpec({ kind: 'modular_shape', shape: 'box', label: 'Cubo Modular' });
      } else if (raw === 'mod:cylinder:std') {
        setSpec({ kind: 'modular_shape', shape: 'cylinder', label: 'Cilindro Modular' });
      } else if (raw === 'mod:sphere:std') {
        setSpec({ kind: 'modular_shape', shape: 'sphere', label: 'Esfera Modular' });
      }
    };

    const hasOptions =
      sceneOpts.length > 0 ||
      model3dAssets.length > 0 ||
      prefabOpts.length > 0 ||
      role === 'child';

    return (
      <div className="space-y-2">
        {!hasOptions ? (
          <p className="text-[11px] text-amber-300">
            Importa o selecciona un modelo 3D (GLB, GLTF o FBX) o un Prefab con esqueleto para anclar.
          </p>
        ) : (
          <select
            aria-label={role === 'parent' ? 'Personaje o esqueleto destino' : 'Objeto o arma a anclar'}
            value={encodedValue}
            onChange={(e) => handleSelectChange(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0d111a] px-2.5 py-1.5 text-xs text-white"
          >
            {prefabOpts.length > 0 && (
              <optgroup label="Prefabs del proyecto">
                {prefabOpts.map((pf) => (
                  <option key={pf.id} value={`prefab:${pf.id}`}>
                    Prefab: {pf.name}
                  </option>
                ))}
              </optgroup>
            )}
            {sceneOpts.length > 0 && (
              <optgroup label="Objetos creados en escena">
                {sceneOpts.map((c) => (
                  <option key={c.id} value={`scene:${c.id}`}>
                    {c.name} {c.mesh3d?.shape === 'glb' ? '(3D)' : c.type === 'container' ? '(Grupo)' : ''}
                  </option>
                ))}
              </optgroup>
            )}
            {role === 'child' && (
              <optgroup label="Plantillas de equipamiento listas">
                {EQUIPMENT_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={`tpl:${tpl.id}`}>
                    Plantilla: {tpl.name}
                  </option>
                ))}
              </optgroup>
            )}
            {model3dAssets.length > 0 && (
              <optgroup label="Modelos 3D en librería (GLB / GLTF / FBX)">
                {model3dAssets.map((a) => (
                  <option key={a.id} value={`asset:${a.id}`}>
                    {a.name} ({a.format.toUpperCase()})
                  </option>
                ))}
              </optgroup>
            )}
            {role === 'child' && (
              <optgroup label="Formas modulares simples">
                <option value="mod:box:std">Cubo / Escudo simple</option>
                <option value="mod:cylinder:std">Cilindro / Bastón simple</option>
                <option value="mod:sphere:std">Esfera / Orbe simple</option>
              </optgroup>
            )}
          </select>
        )}

        {role === 'child' && (
          <div className="space-y-1">
            <div className="text-[10px] font-medium text-slate-400">
              Plantillas rápidas de equipamiento:
            </div>
            <div className="grid grid-cols-3 gap-1">
              {EQUIPMENT_TEMPLATES.map((tpl) => {
                const isActive =
                  spec.kind === 'equipment_template' && spec.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handlePickEquipmentTemplate(tpl.id)}
                    className={`rounded border px-1.5 py-1 text-center text-[10px] font-medium transition ${
                      isActive
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700/80 bg-[#0d111a] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {tpl.defaultLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {onImportFiles && (
          <div className="flex items-center gap-1.5">
            <input
              ref={importInputRef}
              type="file"
              accept=".glb,.gltf,.fbx"
              className="hidden"
              onChange={(e) => {
                void handleImportModelFiles(e.target.files);
                e.currentTarget.value = '';
              }}
            />
            <button
              type="button"
              disabled={importingModel}
              onClick={() => importInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
            >
              <Upload className="h-3 w-3" />
              <span>{importingModel ? 'Importando...' : 'Importar .GLB / .GLTF / .FBX'}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3">
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#111622] text-slate-100 shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0d111a] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Bone className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Estudio Interactivo de Anclaje a Huesos —{' '}
                <span className="text-amber-400">{targetObject.name}</span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Haz clic en cualquier esfera de hueso, selecciona tu prefab o plantilla, y ajusta en metros reales con W/E/S.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar estudio de anclaje"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo: Visor 3D + Controles laterales */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Visor 3D */}
          <div className="relative flex-1 bg-[#0b0f19]">
            {webglError ? (
              <div className="flex h-full items-center justify-center p-6 text-center text-xs text-rose-300">
                No se pudo inicializar WebGL en este navegador para el visor 3D.
              </div>
            ) : (
              <div ref={hostRef} className="h-full w-full" data-testid="bone-studio-viewport" />
            )}

            {/* Barra de herramientas flotante superior */}
            <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0f172a] p-1.5">
              <button
                type="button"
                onClick={() => setGizmoMode('translate')}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  gizmoMode === 'translate'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="Mover en hueso (Tecla W)"
              >
                <Move className="h-3.5 w-3.5" />
                Mover (W)
              </button>
              <button
                type="button"
                onClick={() => setGizmoMode('rotate')}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  gizmoMode === 'rotate'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="Rotar en hueso (Tecla E)"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotar (E)
              </button>
              <button
                type="button"
                onClick={() => setGizmoMode('scale')}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  gizmoMode === 'scale'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
                title="Escalar objeto (Tecla S)"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Escalar (S)
              </button>
              <div className="mx-0.5 h-4 w-px bg-slate-700" />
              <button
                type="button"
                onClick={() => setShowBones((v) => !v)}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  showBones
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
              >
                {showBones ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Huesos
              </button>
              <button
                type="button"
                onClick={() => focusBoneRef.current?.()}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-cyan-300 hover:bg-slate-800"
                title="Acercar cámara al hueso activo (Tecla F)"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Enfocar Hueso
              </button>
              <button
                type="button"
                onClick={() => focusCharacterRef.current?.()}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                title="Ver cuerpo completo"
              >
                <User className="h-3.5 w-3.5" />
                Cuerpo
              </button>
              <button
                type="button"
                onClick={handleResetSocketTransform}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                title="Restablecer offset, rotación y escala del socket"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Centrar
              </button>
            </div>

            {/* Estado y barra inferior de animación */}
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <div className="pointer-events-auto rounded-lg border border-slate-800 bg-[#0f172a] px-2.5 py-1.5 text-[11px] text-slate-300">
                {statusMsg || 'Listo'}
              </div>
              {clipNames.length > 0 && (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0f172a] p-1.5">
                  <select
                    aria-label="Clip de animación de prueba"
                    value={activeClip}
                    onChange={(e) => {
                      setActiveClip(e.target.value);
                      setIsPlayingAnim(true);
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
                  >
                    {clipNames.map((cn) => (
                      <option key={cn} value={cn}>
                        {cn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setIsPlayingAnim((p) => !p)}
                    className="flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/30"
                  >
                    {isPlayingAnim ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {isPlayingAnim ? 'Pausar' : 'Probar Animación'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Panel derecho de configuración */}
          <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-800 bg-[#141a26] p-3.5 md:w-[375px]">
            {/* Selector de dirección de anclaje */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2">
              <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <ArrowLeftRight className="h-3 w-3 text-amber-400" />
                Modo de Anclaje
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!targetModelInfo}
                  onClick={() => {
                    setStudioMode('attach_to_this');
                    setBoneName('');
                  }}
                  title={
                    targetModelInfo
                      ? `Usar los huesos de ${targetObject.name} y equiparle un arma o modelo`
                      : `${targetObject.name} no tiene un modelo GLB/FBX con esqueleto`
                  }
                  className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                    studioMode === 'attach_to_this'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700/80 bg-[#0d111a] text-slate-300 hover:border-slate-600 disabled:opacity-40'
                  }`}
                >
                  <Sword className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Equipar a {targetObject.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudioMode('attach_this_to_parent');
                    setBoneName('');
                  }}
                  className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                    studioMode === 'attach_this_to_parent'
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700/80 bg-[#0d111a] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Anclar a otro esqueleto</span>
                </button>
              </div>
            </div>

            {/* 1. Selección de Arma/Objeto o Personaje destino */}
            {studioMode === 'attach_to_this' ? (
              <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                    <Package className="h-3.5 w-3.5" />
                    Objeto / Arma a Equipar
                  </label>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    Esqueleto: {targetObject.name}
                  </span>
                </div>
                {renderSourceSelector('child', childSpec, setChildSpec)}
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                  <User className="h-3.5 w-3.5 text-sky-400" />
                  Personaje / Esqueleto Destino
                </label>
                {renderSourceSelector('parent', parentSpec, setParentSpec)}
              </div>
            )}

            {/* 2. Slots rápidos + Selector de hueso */}
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                Punto de Anclaje (Hueso)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {BONE_SOCKET_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition ${
                      slotPreset === preset.id
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700/80 bg-[#0d111a] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  aria-label="Buscar hueso"
                  value={boneSearch}
                  onChange={(e) => setBoneSearch(e.target.value)}
                  placeholder="Buscar hueso (ej. RightHand, Spine2...)"
                  className="w-full rounded-lg border border-slate-700 bg-[#0d111a] py-1.5 pl-8 pr-2.5 text-[11px] text-slate-200 placeholder-slate-500"
                />
              </div>

              <div className="max-h-32 space-y-0.5 overflow-y-auto rounded-lg border border-slate-800 bg-[#0b0f17] p-1">
                {filteredBones.length === 0 ? (
                  <div className="px-2 py-2 text-[11px] text-slate-500">
                    {boneNames.length === 0 ? 'Sin huesos detectados' : 'Sin coincidencias'}
                  </div>
                ) : (
                  filteredBones.map((bn) => (
                    <button
                      key={bn}
                      type="button"
                      onClick={() => {
                        setSlotPreset('custom');
                        setBoneName(bn);
                        reattachBoneRef.current?.(bn);
                      }}
                      className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] ${
                        boneName === bn
                          ? 'bg-cyan-500/20 font-medium text-cyan-300'
                          : 'text-slate-300 hover:bg-slate-800/80'
                      }`}
                    >
                      <span className="truncate">{bn}</span>
                      {boneName === bn && <Check className="h-3 w-3 shrink-0" />}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* 3. Ajuste fino numérico (Offset / Rotación / Escala) */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                Ajuste Preciso en Mano / Cuerpo
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                {[
                  { label: 'Pos X', val: offsetX, set: setOffsetX, step: 0.01 },
                  { label: 'Pos Y', val: offsetY, set: setOffsetY, step: 0.01 },
                  { label: 'Pos Z', val: offsetZ, set: setOffsetZ, step: 0.01 },
                  { label: 'Rot X°', val: rotX, set: setRotX, step: 5 },
                  { label: 'Rot Y°', val: rotY, set: setRotY, step: 5 },
                  { label: 'Rot Z°', val: rotZ, set: setRotZ, step: 5 },
                  { label: 'Esc X', val: scaleX, set: setScaleX, step: 0.05 },
                  { label: 'Esc Y', val: scaleY, set: setScaleY, step: 0.05 },
                  { label: 'Esc Z', val: scaleZ, set: setScaleZ, step: 0.05 },
                ].map((f) => (
                  <label key={f.label} className="block">
                    <span className="text-slate-400">{f.label}</span>
                    <input
                      type="number"
                      step={f.step}
                      value={f.val}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) f.set(v);
                      }}
                      className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-1.5 py-1 text-[11px] text-white"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* 4. Aparición / Desaparición Condicional */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold text-emerald-300">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Mostrar / Ocultar por Condición
                </span>
                <input
                  type="checkbox"
                  checked={condEnabled}
                  onChange={(e) => setCondEnabled(e.target.checked)}
                  className="accent-emerald-500"
                />
              </label>

              {condEnabled && (
                <div className="space-y-2 pt-1 text-[11px]">
                  <div className="grid grid-cols-[1fr_64px_1fr] gap-1.5">
                    <div>
                      <span className="text-[10px] text-slate-400">Variable</span>
                      <input
                        list="nexus-socket-vars"
                        value={condVar}
                        onChange={(e) => setCondVar(e.target.value)}
                        placeholder="arma_equipada"
                        className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-2 py-1 text-[11px] text-white"
                      />
                      <datalist id="nexus-socket-vars">
                        {variables.map((v) => (
                          <option key={v.id} value={v.name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400">Op</span>
                      <select
                        value={condOp}
                        onChange={(e) =>
                          setCondOp(e.target.value as '==' | '!=' | '>' | '>=' | '<' | '<=')
                        }
                        className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-1 py-1 text-[11px] text-white"
                      >
                        <option value="==">==</option>
                        <option value="!=">!=</option>
                        <option value=">">&gt;</option>
                        <option value=">=">&gt;=</option>
                        <option value="<">&lt;</option>
                        <option value="<=">&lt;=</option>
                      </select>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400">Valor</span>
                      <input
                        value={condVal}
                        onChange={(e) => setCondVal(e.target.value)}
                        placeholder="true"
                        className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-2 py-1 text-[11px] text-white"
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700/70 bg-[#0d111a] px-2.5 py-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={createToggleRule}
                      onChange={(e) => setCreateToggleRule(e.target.checked)}
                      className="accent-sky-500"
                    />
                    <span className="flex-1">Crear regla automática al pulsar tecla</span>
                    <input
                      type="text"
                      maxLength={3}
                      value={toggleKey}
                      onChange={(e) => setToggleKey(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      className="w-10 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-center text-[11px] text-sky-300"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-[#0d111a] px-4 py-2.5">
          <span className="text-[11px] text-slate-400">
            Hueso activo:{' '}
            <strong className="text-cyan-300">{boneName || '(Ninguno seleccionado)'}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={handleConfirmApply}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" />
              Aplicar Anclaje al Esqueleto
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
