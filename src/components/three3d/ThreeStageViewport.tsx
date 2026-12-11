import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  BoxSelect,
  Brush,
  Camera,
  Combine,
  Compass,
  Droplets,
  Eraser,
  Eye,
  Fence,
  Focus,
  FolderPlus,
  Grid3X3,
  Lightbulb,
  Maximize2,
  Minimize2,
  Mountain,
  Move,
  Paintbrush,
  RotateCw,
  Route,
  Scan,
  Scissors,
  Sparkles,
  Sprout,
  Ungroup,
  Wrench,
} from 'lucide-react';
import { buildNavMeshFromScene } from '../../engine/ai3d/navmesh';
import {
  buildObjectMap,
  getDescendantIds,
  getWorldTransform3D,
} from '../../engine/core/sceneGraph';
import type {
  DataTableDef,
  EditorTool,
  GameObjectData,
  GameObjectType,
  I18nConfig,
  Mesh3DProperties,
  Mesh3DShape,
  ProjectVariable,
  SceneData,
  SplinePathData,
  StageResolution,
} from '../../engine/core/types';
import type { NexusScriptAsset } from '../../project/models/project';
import { createGameObject } from '../../engine/objects/factory';
import {
  createSoftBodySimulation,
  getBoatPontoonLocalOffsets,
  stepSoftBodySimulation,
  syncSoftBodyPinnedOrigin,
  type SoftBodySimulationState,
} from '../../engine/physics/softBodyPhysics';
import {
  bindObjectToSoftBodyDeformer,
  disposeSoftBodyDeformer,
  measureRootSoftBodyBounds,
  syncObjectToSoftBodyDeformer,
  type SoftBodyMeshDeformerHandle,
} from '../../engine/three3d/softBodyMeshDeformer';
import { buildWorldTrimeshData, extractWorldTrimeshFromObject3D } from '../../engine/physics3d/trimeshCollider';
import { performCsgOperation } from '../../engine/three3d/csgOperations';
import { buildModularGeometry } from '../../engine/three3d/geometryBuilders';
import {
  applyGroupPivotTransformDelta,
  applyWireframeModeToObjectRoot,
  captureMultiTransformSnapshot,
  computeBox3WithoutSkeletonHelpers,
  computeCameraViewPresetPose,
  computeFocusCameraPose,
  doesBox3IntersectScreenRect,
  hasCameraRotatedAwayFromDirection,
  resolveMultiTransformTargetIds,
  syncPhysicsColliderWithScale,
  type CameraViewPreset3D,
  type MultiTransformSnapshot,
} from '../../engine/three3d/multiTransform';
import {
  applyTerrainSculptBrush,
  buildSceneWaterDepthTexture,
  computeDayNightLighting,
  computeMagneticFenceSnap,
  createSkyDomeMesh,
  createWaterSurfaceMesh,
  groundHeightAt,
} from '../../engine/three3d/terrainSystem';
import { ensureWaterSwimFsmStates } from '../../engine/runtime/animFsmEvaluator';
import {
  applyVegetationWindShader,
  createUnifiedVegetationField,
  createVegetationWindUniforms,
  eraseVegetationInstances,
  getSpeciesPreset,
  resolveWindFoliageConfig,
  scatterVegetationInstances,
  VEGETATION_SPECIES_LIST,
  type VegetationFieldHandle,
} from '../../engine/vegetation';
import {
  carveRiverAlongSpline,
  resampleSpline3D,
  sculptRoadAlongSpline,
} from '../../engine/three3d/splineTerrain';
import {
  evaluateCameraCarouselPose,
  evaluateCameraRailPose,
} from '../../engine/animation/sequencer';
import {
  detectSoftwareWebGL,
  ResourceDisposer,
} from '../../engine/three3d/resourceDisposer';
import { loadModel3DFromBlob } from '../../engine/three3d/modelLoader';
import {
  extractUnpackedNodeVisual,
  safeCloneObject3D,
  safeScaleComponent3D,
} from '../../engine/three3d/glbSceneUnpacker';
import {
  applyUvTransformToMaterial,
  applyUvTransformToTexture,
  generateUvProjectionForGeometry,
} from '../../engine/three3d/uvMapping';
import {
  attachChildToBoneCompensated,
  findBoneObjectInRoot,
} from '../../engine/three3d/boneSocketUtils';
import { createId } from '../../utils/id';
import { extractEditorPreviewWidgetsFromScripts } from '../../engine/scripting/widgetHtmlUtils';
import { DynamicWidgetsOverlayLayer, UIWidgetOverlayLayer } from '../widgets/UIWidgetOverlayLayer';

interface ThreeStageViewportProps {
  scene: SceneData;
  stage: StageResolution;
  selectedIds: string[];
  activeTool: EditorTool;
  assetBlobs: Map<string, Blob>;
  fitRequestTick: number;
  focusRequestTick?: number;
  scripts?: NexusScriptAsset[];
  variables?: ProjectVariable[];
  dataTables?: DataTableDef[];
  i18n?: I18nConfig;
  onSelectTool: (tool: EditorTool) => void;
  onSelectObjects: (ids: string[]) => void;
  onPreviewObjectsChange: (objects: GameObjectData[]) => void;
  onCommitObjectsChange: (objects: GameObjectData[]) => void;
  onUpdateScene: (updater: (scene: SceneData) => SceneData) => void;
  onGroupSelected?: (ids: string[]) => void;
  onUngroupFolder?: (folderId: string) => void;
  onNotify?: (type: 'info' | 'success' | 'error', text: string) => void;
  paused?: boolean;
}

const DEFAULT_T3D = {
  x: 0,
  y: 0.5,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  sx: 1,
  sy: 1,
  sz: 1,
};

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _groundHit = new THREE.Vector3();

type ViewportBrushMode =
  | 'gizmo'
  | 'box_select'
  | 'sculpt_raise'
  | 'sculpt_lower'
  | 'sculpt_smooth'
  | 'sculpt_flatten'
  | 'sculpt_paint'
  | 'scatter'
  | 'scatter_erase'
  | 'fence'
  | 'spline_draw';

interface FaceHandleDragState {
  objectId: string;
  axis: 'x' | 'y' | 'z';
  sign: 1 | -1;
  baseHalf: number;
  initPos: THREE.Vector3;
  initScale: THREE.Vector3;
  initQuat: THREE.Quaternion;
  worldAxisDir: THREE.Vector3;
  startTOnAxis: number;
  initialObjects: GameObjectData[];
  changed: boolean;
}

function closestParamOnAxisToRay(
  axisOrigin: THREE.Vector3,
  axisDir: THREE.Vector3,
  ray: THREE.Ray
): number {
  const w0 = _vec3.copy(axisOrigin).sub(ray.origin);
  const b = axisDir.dot(ray.direction);
  const denom = 1 - b * b;
  if (Math.abs(denom) < 1e-4) {
    return -axisDir.dot(w0);
  }
  const d = axisDir.dot(w0);
  const e = ray.direction.dot(w0);
  return (b * e - d) / denom;
}

function computeLocalVisualBounds(group: THREE.Object3D, obj: GameObjectData): { min: THREE.Vector3; max: THREE.Vector3 } {
  const mCfg = obj.mesh3d;
  if (mCfg?.shape === 'terrain' && mCfg.terrainData) {
    const td = mCfg.terrainData;
    let minH = -0.5;
    let maxH = 0.5;
    for (let i = 0; i < td.heights.length; i++) {
      if (td.heights[i] < minH) minH = td.heights[i];
      if (td.heights[i] > maxH) maxH = td.heights[i];
    }
    return {
      min: new THREE.Vector3(-td.width * 0.5, minH - 0.1, -td.depth * 0.5),
      max: new THREE.Vector3(td.width * 0.5, maxH + 0.1, td.depth * 0.5),
    };
  }
  if (mCfg?.shape === 'water' && mCfg.waterConfig) {
    const wc = mCfg.waterConfig;
    if (wc.preset === 'waterfall') {
      return {
        min: new THREE.Vector3(-wc.width * 0.5, -wc.depth * 0.5, -0.75),
        max: new THREE.Vector3(wc.width * 0.5, wc.depth * 0.5, 0.75),
      };
    }
    return {
      min: new THREE.Vector3(-wc.width * 0.5, -0.25, -wc.depth * 0.5),
      max: new THREE.Vector3(wc.width * 0.5, 0.25, wc.depth * 0.5),
    };
  }
  const savedPos = group.position.clone();
  const savedQuat = group.quaternion.clone();
  const savedScale = group.scale.clone();
  group.position.set(0, 0, 0);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  group.traverse((child) => {
    if ((child as THREE.SkeletonHelper).isSkeletonHelper) return;
    if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
      box.expandByObject(child);
    }
  });
  group.position.copy(savedPos);
  group.quaternion.copy(savedQuat);
  group.scale.copy(savedScale);
  group.updateMatrixWorld(true);
  if (box.isEmpty()) {
    return { min: new THREE.Vector3(-0.5, -0.5, -0.5), max: new THREE.Vector3(0.5, 0.5, 0.5) };
  }
  return { min: box.min.clone(), max: box.max.clone() };
}

function mapToolToTransformMode(tool: EditorTool): 'translate' | 'rotate' | 'scale' {
  if (tool === 'rotate') return 'rotate';
  if (tool === 'scale') return 'scale';
  return 'translate';
}

export const ThreeStageViewport: React.FC<ThreeStageViewportProps> = ({
  scene,
  stage,
  selectedIds,
  activeTool,
  assetBlobs,
  fitRequestTick,
  focusRequestTick,
  scripts,
  variables,
  dataTables,
  i18n,
  onSelectTool,
  onSelectObjects,
  onPreviewObjectsChange,
  onCommitObjectsChange,
  onUpdateScene,
  onGroupSelected,
  onUngroupFolder,
  onNotify,
  paused = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 1280, height: 720 });
  const initialVarsMap = useMemo(() => {
    const m = new Map<string, unknown>([
      ['puntos', 0],
      ['salud', 100],
    ]);
    for (const v of variables ?? []) {
      m.set(v.name, v.initialValue);
    }
    return m;
  }, [variables]);
  const scriptPreviewWidgets = useMemo(
    () => extractEditorPreviewWidgetsFromScripts(scene, scripts, variables),
    [scene, scripts, variables]
  );
  const [showGrid, setShowGrid] = useState(true);
  const [showNavMesh, setShowNavMesh] = useState(true);
  const [showColliders, setShowColliders] = useState(false);
  const [showPhysicsGizmos, setShowPhysicsGizmos] = useState(false);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [cameraViewPreset, setCameraViewPreset] = useState<CameraViewPreset3D>('free');
  const [editColliderZone, setEditColliderZone] = useState(false);
  const [faceScaleEnabled, setFaceScaleEnabled] = useState(true);
  const [brushMode, setBrushMode] = useState<ViewportBrushMode>('gizmo');
  const [brushRadius, setBrushRadius] = useState(4);
  const [paintChannel, setPaintChannel] = useState<0 | 1 | 2 | 3>(0);
  const [scatterSpeciesId, setScatterSpeciesId] = useState<string>('tall_grass');
  const [scatterDensity, setScatterDensity] = useState<number>(16);

  const selectedGrassSpeciesId = useMemo(() => {
    if (selectedIds.length === 0) return null;
    const primary = scene.objects.find((o) => o.id === selectedIds[0]);
    if (primary?.type === 'mesh_3d' && primary.mesh3d?.shape === 'grass_field') {
      return resolveWindFoliageConfig(primary.mesh3d.foliageConfig).speciesId;
    }
    return null;
  }, [scene.objects, selectedIds]);

  useEffect(() => {
    if (selectedGrassSpeciesId) {
      setScatterSpeciesId(selectedGrassSpeciesId);
    }
  }, [selectedGrassSpeciesId]);
  const [activeSplineId, setActiveSplineId] = useState<string | null>(null);
  const [splineWidth, setSplineWidth] = useState<number>(4.5);
  const [glbLoadRevision, setGlbLoadRevision] = useState(0);
  const [marqueeRect, setMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const isDraggingGizmoRef = useRef(false);
  const justFinishedDragRef = useRef(false);
  const presetViewDirRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const faceDragRef = useRef<FaceHandleDragState | null>(null);
  const marqueeDragRef = useRef<{
    startX: number;
    startY: number;
    additive: boolean;
    returnToGizmo: boolean;
  } | null>(null);

  // Referencias imperativas de la escena Three.js
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    threeScene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    orbit: OrbitControls;
    transformControls: TransformControls;
    gridHelper: THREE.GridHelper;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    ambientLight: THREE.AmbientLight;
    objectsRoot: THREE.Group;
    collidersRoot: THREE.Group;
    faceHandlesRoot: THREE.Group;
    facePickables: THREE.Object3D[];
    navMeshVisual: THREE.InstancedMesh | null;
    disposer: ResourceDisposer;
    objectMap: Map<string, THREE.Object3D>;
    pickables: THREE.Object3D[];
    glbCache: Map<string, { scene: THREE.Group; clipNames: string[]; disposer: ResourceDisposer }>;
    texCache: Map<string, THREE.Texture>;
    defaultEnvTex: THREE.Texture;
    animatedUniforms: Array<{ uTime: { value: number } }>;
    foliageHandles: VegetationFieldHandle[];
    clothPreviewSims: Array<{
      deformer: SoftBodyMeshDeformerHandle;
      sim: SoftBodySimulationState;
    }>;
    skyMesh: THREE.Mesh | null;
    isSoftwareGl: boolean;
    requestRender: () => void;
  } | null>(null);

  const latestRef = useRef({
    scene,
    selectedIds,
    activeTool,
    assetBlobs,
    showGrid,
    showNavMesh,
    showColliders,
    showPhysicsGizmos,
    editColliderZone,
    faceScaleEnabled,
    brushMode,
    brushRadius,
    paintChannel,
    scatterSpeciesId,
    scatterDensity,
    activeSplineId,
    splineWidth,
    onSelectObjects,
    onPreviewObjectsChange,
    onCommitObjectsChange,
    onUpdateScene,
    onNotify,
    paused,
  });
  latestRef.current = {
    scene,
    selectedIds,
    activeTool,
    assetBlobs,
    showGrid,
    showNavMesh,
    showColliders,
    showPhysicsGizmos,
    editColliderZone,
    faceScaleEnabled,
    brushMode,
    brushRadius,
    paintChannel,
    scatterSpeciesId,
    scatterDensity,
    activeSplineId,
    splineWidth,
    onSelectObjects,
    onPreviewObjectsChange,
    onCommitObjectsChange,
    onUpdateScene,
    onNotify,
    paused,
  };

  // Inicialización única del WebGLRenderer y controles 3D
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = detectSoftwareWebGL(renderer);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = host.getBoundingClientRect();
    let lastVpW = Math.max(100, Math.round(rect.width || 960));
    let lastVpH = Math.max(100, Math.round(rect.height || 540));
    renderer.setSize(lastVpW, lastVpH);
    setViewportSize({ width: lastVpW, height: lastVpH });
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color(scene.backgroundColor || '#131722');

    // Entorno HDRI procedural obligatorio para reflejos PBR reales
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    threeScene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(55, lastVpW / lastVpH, 0.04, 500);
    camera.position.set(12, 9.5, 13.5);
    camera.lookAt(0, 0.5, 0);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.rotateSpeed = 0.95;
    orbit.panSpeed = 0.9;
    orbit.zoomSpeed = 1.05;
    orbit.minDistance = 0.08;
    orbit.maxDistance = 320;
    orbit.target.set(0, 0.5, 0);

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode(mapToolToTransformMode(latestRef.current.activeTool));
    threeScene.add(transformControls.getHelper());

    // Rig de iluminación base con contraste cálido/frío + Rebote inteligente
    const hemiLight = new THREE.HemisphereLight('#a5c9ff', '#3d342d', 0.85);
    threeScene.add(hemiLight);

    const ambientLight = new THREE.AmbientLight('#dbeafe', 0.25);
    threeScene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight('#fff1d6', 2.0);
    sunLight.position.set(14, 22, 10);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 80;
    sunLight.shadow.camera.left = -22;
    sunLight.shadow.camera.right = 22;
    sunLight.shadow.camera.top = 22;
    sunLight.shadow.camera.bottom = -22;
    sunLight.shadow.bias = -0.0005;
    threeScene.add(sunLight);

    const gridHelper = new THREE.GridHelper(60, 60, '#3b82f6', '#283044');
    gridHelper.position.y = 0.005;
    threeScene.add(gridHelper);

    const objectsRoot = new THREE.Group();
    threeScene.add(objectsRoot);

    const collidersRoot = new THREE.Group();
    threeScene.add(collidersRoot);

    const faceHandlesRoot = new THREE.Group();
    threeScene.add(faceHandlesRoot);

    const disposer = new ResourceDisposer();
    const glbCache = new Map<string, { scene: THREE.Group; clipNames: string[]; disposer: ResourceDisposer }>();
    const texCache = new Map<string, THREE.Texture>();

    let mounted = true;
    let frameId = 0;
    let pollTimeoutId = 0;
    let renderBusy = false;
    let renderDirty = false;

    const afterDraw = (done: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        pollTimeoutId = window.setTimeout(done, 45);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!mounted) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          pollTimeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          pollTimeoutId = window.setTimeout(done, 35);
        }
      };
      pollTimeoutId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (!mounted || latestRef.current.paused || (typeof document !== 'undefined' && document.hidden)) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (!mounted || latestRef.current.paused) {
          renderBusy = false;
          return;
        }
        renderDirty = false;
        orbit.update();
        if (threeRef.current?.skyMesh && threeRef.current.skyMesh.visible) {
          threeRef.current.skyMesh.position.copy(camera.position);
        }
        renderer.render(threeScene, camera);
        const finish = () => {
          renderBusy = false;
          if (renderDirty && mounted) requestRender();
        };
        if (isSoftwareGl) afterDraw(finish);
        else finish();
      });
    };

    const handleOrbitChange = () => {
      if (
        presetViewDirRef.current &&
        hasCameraRotatedAwayFromDirection(
          presetViewDirRef.current,
          camera.position,
          orbit.target
        )
      ) {
        presetViewDirRef.current = null;
        setCameraViewPreset('free');
      }
      if (threeRef.current?.foliageHandles?.length) {
        for (const fh of threeRef.current.foliageHandles) {
          fh.update(shaderTime, 0, camera.position, null);
        }
      }
      requestRender();
    };
    orbit.addEventListener('change', handleOrbitChange);

    // Sincronización TransformControls <-> Objetos Nexus
    let dragBaseline: GameObjectData[] | null = null;
    let finishDragTimeout = 0;

    const applyTransformTargetFromProxy = (attached: THREE.Object3D, commit: boolean) => {
      const colliderTargetId = attached.userData?.nexusColliderTargetId as string | undefined;
      if (colliderTargetId) {
        const objPosArr = attached.userData.objPos as [number, number, number];
        const objQuatArr = attached.userData.objQuat as [number, number, number, number];
        const initHeArr = attached.userData.initHe as [number, number, number];
        const objPos = new THREE.Vector3(...objPosArr);
        const invQuat = new THREE.Quaternion(...objQuatArr).invert();
        const localOff = attached.position.clone().sub(objPos).applyQuaternion(invQuat);
        const nextHe = {
          x: Number(Math.max(0.05, initHeArr[0] * Math.abs(attached.scale.x)).toFixed(3)),
          y: Number(Math.max(0.05, initHeArr[1] * Math.abs(attached.scale.y)).toFixed(3)),
          z: Number(Math.max(0.05, initHeArr[2] * Math.abs(attached.scale.z)).toFixed(3)),
        };
        const nextRad = Number(Math.max(0.1, Math.max(nextHe.x, nextHe.y, nextHe.z)).toFixed(3));
        const nextObjects = latestRef.current.scene.objects.map((o) =>
          o.id === colliderTargetId
            ? {
                ...o,
                physics3d: {
                  enabled: o.physics3d?.enabled ?? true,
                  bodyType: o.physics3d?.bodyType ?? 'static',
                  shape: o.physics3d?.shape ?? 'box',
                  isTrigger: o.physics3d?.isTrigger,
                  cameraCollision: o.physics3d?.cameraCollision,
                  mass: o.physics3d?.mass ?? 1,
                  gravityScale: o.physics3d?.gravityScale ?? 1,
                  restitution: o.physics3d?.restitution ?? 0.1,
                  friction: o.physics3d?.friction ?? 0.6,
                  offset: {
                    x: Number(localOff.x.toFixed(3)),
                    y: Number(localOff.y.toFixed(3)),
                    z: Number(localOff.z.toFixed(3)),
                  },
                  halfExtents: nextHe,
                  radius: o.physics3d?.shape === 'sphere' ? nextRad : o.physics3d?.radius,
                },
              }
            : o
        );
        if (commit) latestRef.current.onCommitObjectsChange(nextObjects);
        else latestRef.current.onPreviewObjectsChange(nextObjects);
        return;
      }

      const groupPivotMeta = attached.userData?.nexusGroupPivot as
        | { snapshot: MultiTransformSnapshot }
        | undefined;
      if (groupPivotMeta) {
        const nextObjects = applyGroupPivotTransformDelta({
          objects: latestRef.current.scene.objects,
          snapshot: groupPivotMeta.snapshot,
          pivotPos: {
            x: attached.position.x,
            y: attached.position.y,
            z: attached.position.z,
          },
          pivotQuat: {
            x: attached.quaternion.x,
            y: attached.quaternion.y,
            z: attached.quaternion.z,
            w: attached.quaternion.w,
          },
          pivotScale: {
            x: Math.max(0.05, attached.scale.x),
            y: Math.max(0.05, attached.scale.y),
            z: Math.max(0.05, attached.scale.z),
          },
        });
        const ctx = threeRef.current;
        if (ctx) {
          const targetSet = new Set(groupPivotMeta.snapshot.targetIds);
          for (const nextObj of nextObjects) {
            if (!targetSet.has(nextObj.id) || !nextObj.transform3d) continue;
            const node = ctx.objectMap.get(nextObj.id);
            if (!node) continue;
            const nt = nextObj.transform3d;
            node.position.set(nt.x, nt.y, nt.z);
            node.rotation.set(
              THREE.MathUtils.degToRad(nt.rx),
              THREE.MathUtils.degToRad(nt.ry),
              THREE.MathUtils.degToRad(nt.rz),
              nextObj.vehicle?.enabled ? 'YXZ' : 'XYZ'
            );
            node.scale.set(
              Math.max(0.05, nt.sx),
              Math.max(0.05, nt.sy),
              Math.max(0.05, nt.sz)
            );
          }
        }
        if (commit) latestRef.current.onCommitObjectsChange(nextObjects);
        else latestRef.current.onPreviewObjectsChange(nextObjects);
        return;
      }

      const targetId = attached.userData?.nexusObjectId as string | undefined;
      if (!targetId) return;
      const nextObjects = latestRef.current.scene.objects.map((o) => {
        if (o.id !== targetId) return o;
        if (o.boneSocket?.boneName && o.parentId) {
          const baseT = o.transform3d ?? DEFAULT_T3D;
          const bScX = safeScaleComponent3D(baseT.sx);
          const bScY = safeScaleComponent3D(baseT.sy);
          const bScZ = safeScaleComponent3D(baseT.sz);
          return {
            ...o,
            boneSocket: {
              ...o.boneSocket,
              offsetX: Number(attached.position.x.toFixed(3)),
              offsetY: Number(attached.position.y.toFixed(3)),
              offsetZ: Number(attached.position.z.toFixed(3)),
              rotX: Number(THREE.MathUtils.radToDeg(attached.rotation.x).toFixed(1)),
              rotY: Number(THREE.MathUtils.radToDeg(attached.rotation.y).toFixed(1)),
              rotZ: Number(THREE.MathUtils.radToDeg(attached.rotation.z).toFixed(1)),
              scaleX: Number((Math.max(0.01, Math.abs(attached.scale.x)) / Math.abs(bScX)).toFixed(3)),
              scaleY: Number((Math.max(0.01, Math.abs(attached.scale.y)) / Math.abs(bScY)).toFixed(3)),
              scaleZ: Number((Math.max(0.01, Math.abs(attached.scale.z)) / Math.abs(bScZ)).toFixed(3)),
            },
          };
        }
        const nextT3d = {
          x: Number(attached.position.x.toFixed(3)),
          y: Number(attached.position.y.toFixed(3)),
          z: Number(attached.position.z.toFixed(3)),
          rx: Number(THREE.MathUtils.radToDeg(attached.rotation.x).toFixed(1)),
          ry: Number(THREE.MathUtils.radToDeg(attached.rotation.y).toFixed(1)),
          rz: Number(THREE.MathUtils.radToDeg(attached.rotation.z).toFixed(1)),
          sx: Number(Math.max(0.05, attached.scale.x).toFixed(3)),
          sy: Number(Math.max(0.05, attached.scale.y).toFixed(3)),
          sz: Number(Math.max(0.05, attached.scale.z).toFixed(3)),
        };
        const nextPhysics = syncPhysicsColliderWithScale(o, nextT3d);
        return {
          ...o,
          transform3d: nextT3d,
          ...(nextPhysics ? { physics3d: nextPhysics } : {}),
        };
      });
      if (commit) latestRef.current.onCommitObjectsChange(nextObjects);
      else latestRef.current.onPreviewObjectsChange(nextObjects);
    };

    transformControls.addEventListener('dragging-changed', (ev) => {
      const active = Boolean((ev as { value?: boolean }).value);
      orbit.enabled = !active;
      isDraggingGizmoRef.current = active;

      if (active) {
        clearTimeout(finishDragTimeout);
        justFinishedDragRef.current = false;
        dragBaseline = structuredClone(latestRef.current.scene.objects);
      } else {
        justFinishedDragRef.current = true;
        clearTimeout(finishDragTimeout);
        finishDragTimeout = window.setTimeout(() => {
          justFinishedDragRef.current = false;
        }, 90);

        if (dragBaseline) {
          const attached = transformControls.object;
          if (attached) {
            applyTransformTargetFromProxy(attached, true);
          }
          dragBaseline = null;
        }
      }
      requestRender();
    });

    transformControls.addEventListener('change', () => {
      if (!isDraggingGizmoRef.current) {
        requestRender();
        return;
      }
      const attached = transformControls.object;
      if (attached) {
        applyTransformTargetFromProxy(attached, false);
      }
      requestRender();
    });

    // Raycast de selección o aplicación de pincel 3D (Esculpir, Pintar, Scatter, Valla Magnética)
    let pointerDownPos = { x: 0, y: 0 };
    let isBrushPainting = false;
    let brushWorkingObjects: GameObjectData[] | null = null;
    let lastFencePos: { x: number; z: number } | null = null;

    const raycastWorldPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const ctx = threeRef.current;
      if (!ctx) return null;
      const r = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      _ndc.y = -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);
      const hits = _raycaster.intersectObjects(ctx.pickables, true);
      if (hits.length > 0) return hits[0].point.clone();
      if (_raycaster.ray.intersectPlane(_groundPlane, _groundHit)) {
        return _groundHit.clone();
      }
      return null;
    };

    const applyBrushStrokeAt = (pt: THREE.Vector3, mode: ViewportBrushMode, isInitialClick: boolean) => {
      const curState = latestRef.current;
      const currentList = brushWorkingObjects ?? curState.scene.objects;

      if (
        mode === 'sculpt_raise' ||
        mode === 'sculpt_lower' ||
        mode === 'sculpt_smooth' ||
        mode === 'sculpt_flatten' ||
        mode === 'sculpt_paint'
      ) {
        const terrainObj = currentList.find(
          (o) => o.type === 'mesh_3d' && o.mesh3d?.shape === 'terrain'
        );
        if (!terrainObj) {
          if (isInitialClick) {
            const newTerrain = createGameObject('mesh_3d', currentList, {
              name: 'Terreno_Procedural',
              shape3d: 'terrain',
              x3d: 0,
              y3d: 0,
              z3d: 0,
            });
            const updated = [...currentList, newTerrain];
            brushWorkingObjects = updated;
            curState.onCommitObjectsChange(updated);
            curState.onSelectObjects([newTerrain.id]);
            curState.onNotify?.('info', 'Se creó Terreno_Procedural automáticamente. Vuelve a pasar el pincel para esculpirlo.');
          }
          return;
        }
        const tMode =
          mode === 'sculpt_raise'
            ? 'raise'
            : mode === 'sculpt_lower'
              ? 'lower'
              : mode === 'sculpt_smooth'
                ? 'smooth'
                : mode === 'sculpt_flatten'
                  ? 'flatten'
                  : 'paint';
        const nextTerrain = applyTerrainSculptBrush(
          terrainObj,
          pt.x,
          pt.z,
          tMode,
          curState.brushRadius,
          tMode === 'paint' ? 0.65 : 0.42,
          curState.paintChannel
        );
        if (!nextTerrain) return;
        const updated = currentList.map((o) =>
          o.id === terrainObj.id && o.mesh3d
            ? { ...o, mesh3d: { ...o.mesh3d, terrainData: nextTerrain } }
            : o
        );
        brushWorkingObjects = updated;
        curState.onPreviewObjectsChange(updated);
        return;
      }

      if (mode === 'scatter' || mode === 'scatter_erase') {
        if (
          !isInitialClick &&
          lastFencePos &&
          Math.hypot(pt.x - lastFencePos.x, pt.z - lastFencePos.z) < Math.max(0.85, curState.brushRadius * 0.45)
        ) {
          return;
        }
        lastFencePos = { x: pt.x, z: pt.z };

        if (mode === 'scatter_erase') {
          const eraseRadius = Math.max(0.8, curState.brushRadius);
          let changed = false;
          const selectedSet = new Set(curState.selectedIds);
          const hasSelectedGrass = currentList.some(
            (o) => selectedSet.has(o.id) && o.type === 'mesh_3d' && o.mesh3d?.shape === 'grass_field'
          );
          const updated = currentList.map((o) => {
            if (o.type !== 'mesh_3d' || o.mesh3d?.shape !== 'grass_field' || !o.mesh3d.foliageConfig) {
              return o;
            }
            if (hasSelectedGrass && !selectedSet.has(o.id)) return o;
            const prevInst = o.mesh3d.foliageConfig.instances ?? [];
            const nextInst = eraseVegetationInstances(prevInst, pt.x, pt.z, eraseRadius);
            if (nextInst.length === prevInst.length) return o;
            changed = true;
            return {
              ...o,
              mesh3d: {
                ...o.mesh3d,
                foliageConfig: {
                  ...o.mesh3d.foliageConfig,
                  instances: nextInst,
                },
              },
            };
          });
          if (changed) {
            brushWorkingObjects = updated;
            if (isInitialClick) curState.onCommitObjectsChange(updated);
            else curState.onPreviewObjectsChange(updated);
          }
          return;
        }

        const preset = getSpeciesPreset(curState.scatterSpeciesId);
        const selectedGrass = currentList.find(
          (o) =>
            curState.selectedIds.includes(o.id) &&
            o.type === 'mesh_3d' &&
            o.mesh3d?.shape === 'grass_field' &&
            (o.mesh3d.foliageConfig?.speciesId ?? o.mesh3d.foliageConfig?.kind) === preset.id
        );
        let foliageObj =
          selectedGrass ??
          currentList.find(
            (o) =>
              o.type === 'mesh_3d' &&
              o.mesh3d?.shape === 'grass_field' &&
              (o.mesh3d.foliageConfig?.speciesId ?? o.mesh3d.foliageConfig?.kind) === preset.id
          );
        let working = currentList;
        if (!foliageObj) {
          foliageObj = createGameObject('mesh_3d', currentList, {
            name: preset.kind === 'tree' ? `Bosque_${preset.id}` : `Vegetacion_${preset.id}`,
            shape3d: 'grass_field',
            x3d: 0,
            y3d: 0,
            z3d: 0,
          });
          if (foliageObj.mesh3d) {
            foliageObj.mesh3d.foliageConfig = {
              kind: preset.kind,
              speciesId: preset.id,
              seed: 4219,
              colorBase: preset.colorBase,
              colorTip: preset.colorTip,
              windStrength: preset.wind.strength,
              windSpeed: preset.wind.speed,
              windDirDeg: preset.wind.dirDeg,
              gustStrength: preset.wind.gustStrength,
              gustFreq: preset.wind.gustFreq,
              stiffness: preset.wind.stiffness,
              gustResponse: preset.wind.gustResponse,
              shakeVsBend: preset.wind.shakeVsBend,
              interactionRadius: preset.interactionRadius,
              trampleRecoverySec: preset.wind.trampleRecoverySec,
              alignToNormal: preset.alignToNormal,
              avoidRoads: preset.placement.avoidRoads,
              avoidWater: preset.placement.avoidWater,
              maxSlopeDeg: preset.placement.maxSlopeDeg,
              lodNear: preset.lodNear,
              lodMid: preset.lodMid,
              lodFar: preset.lodFar,
              trunkCollider: preset.trunkCollider,
              trunkColliderRadius: preset.trunkColliderRadius,
              trunk: preset.trunk ? { ...preset.trunk } : undefined,
              branches: preset.branches ? { ...preset.branches } : undefined,
              leaves: preset.leaves ? { ...preset.leaves } : undefined,
              instances: [],
            };
          }
          working = [...currentList, foliageObj];
        }
        const existingCfg = foliageObj.mesh3d?.foliageConfig;
        const resolvedCfg = resolveWindFoliageConfig(existingCfg);
        const existingInst = existingCfg?.instances ?? [];
        const strokeDensity =
          preset.kind === 'tree'
            ? Math.max(1, Math.min(8, Math.round(curState.scatterDensity * 0.2)))
            : Math.max(2, curState.scatterDensity);
        const nextInst = scatterVegetationInstances(
          { ...curState.scene, objects: working },
          existingInst,
          pt.x,
          pt.z,
          Math.max(1.2, curState.brushRadius),
          strokeDensity,
          resolvedCfg
        );
        const updated = working.map((o) =>
          o.id === foliageObj!.id && o.mesh3d
            ? {
                ...o,
                mesh3d: {
                  ...o.mesh3d,
                  foliageConfig: {
                    ...(o.mesh3d.foliageConfig ?? resolvedCfg),
                    instances: nextInst,
                  },
                },
              }
            : o
        );
        brushWorkingObjects = updated;
        if (isInitialClick) curState.onCommitObjectsChange(updated);
        else curState.onPreviewObjectsChange(updated);
        return;
      }

      if (mode === 'fence') {
        if (
          !isInitialClick &&
          lastFencePos &&
          Math.hypot(pt.x - lastFencePos.x, pt.z - lastFencePos.z) < 2.2
        ) {
          return;
        }
        const snap = computeMagneticFenceSnap(
          { ...curState.scene, objects: currentList },
          pt.x,
          pt.z,
          2.4,
          2.8
        );
        const fence = createGameObject('mesh_3d', currentList, {
          name: 'Valla',
          shape3d: 'box',
          x3d: snap.x,
          y3d: snap.y,
          z3d: snap.z,
        });
        fence.tags = ['valla'];
        if (fence.mesh3d) fence.mesh3d.color = '#92400e';
        if (fence.transform3d) {
          fence.transform3d.sx = 2.4;
          fence.transform3d.sy = 1.1;
          fence.transform3d.sz = 0.25;
          fence.transform3d.ry = snap.ry;
        }
        lastFencePos = { x: snap.x, z: snap.z };
        const updated = [...currentList, fence];
        brushWorkingObjects = updated;
        curState.onCommitObjectsChange(updated);
        return;
      }

      if (mode === 'spline_draw' && isInitialClick) {
        const curSplines = curState.scene.splines3d ?? [];
        let targetId = curState.activeSplineId;
        if (!targetId || !curSplines.some((sp) => sp.id === targetId)) {
          targetId = curSplines[0]?.id ?? null;
        }
        const newPt = {
          x: Number(pt.x.toFixed(2)),
          y: Number(pt.y.toFixed(2)),
          z: Number(pt.z.toFixed(2)),
        };
        if (!targetId) {
          const newSpline: SplinePathData = {
            id: createId('spline'),
            name: `Ruta_Spline_${curSplines.length + 1}`,
            kind: 'road',
            closed: false,
            width: curState.splineWidth || 4.5,
            points: [newPt],
          };
          setActiveSplineId(newSpline.id);
          curState.onUpdateScene((s) => ({
            ...s,
            splines3d: [...(s.splines3d ?? []), newSpline],
          }));
        } else {
          curState.onUpdateScene((s) => ({
            ...s,
            splines3d: (s.splines3d ?? []).map((sp) =>
              sp.id === targetId
                ? { ...sp, points: [...sp.points, newPt] }
                : sp
            ),
          }));
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      const ctx = threeRef.current;
      const mode = latestRef.current.brushMode;

      // Comprobar primero si se pulsó una cara del sistema Roblox "Escalar por Caras"
      if (
        e.button === 0 &&
        mode === 'gizmo' &&
        latestRef.current.activeTool !== 'pan' &&
        ctx &&
        ctx.facePickables.length > 0
      ) {
        const r = renderer.domElement.getBoundingClientRect();
        _ndc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        _ndc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
        _raycaster.setFromCamera(_ndc, camera);
        const faceHits = _raycaster.intersectObjects(ctx.facePickables, false);
        if (faceHits.length > 0) {
          const meta = faceHits[0].object.userData?.nexusFaceHandle as
            | { objectId: string; axis: 'x' | 'y' | 'z'; sign: 1 | -1; baseHalf: number }
            | undefined;
          const targetObj = meta
            ? latestRef.current.scene.objects.find((o) => o.id === meta.objectId)
            : undefined;
          const objNode = meta ? ctx.objectMap.get(meta.objectId) : undefined;
          if (meta && targetObj && objNode && targetObj.transform3d) {
            e.stopPropagation();
            e.stopImmediatePropagation();
            const t = targetObj.transform3d;
            const initQuat = new THREE.Quaternion().setFromEuler(
              new THREE.Euler(
                THREE.MathUtils.degToRad(t.rx),
                THREE.MathUtils.degToRad(t.ry),
                THREE.MathUtils.degToRad(t.rz)
              )
            );
            const localAxis = new THREE.Vector3(
              meta.axis === 'x' ? 1 : 0,
              meta.axis === 'y' ? 1 : 0,
              meta.axis === 'z' ? 1 : 0
            );
            const worldAxisDir = localAxis.applyQuaternion(initQuat).normalize();
            const initPos = new THREE.Vector3(t.x, t.y, t.z);
            const startTOnAxis = closestParamOnAxisToRay(initPos, worldAxisDir, _raycaster.ray);
            isDraggingGizmoRef.current = true;
            orbit.enabled = false;
            faceDragRef.current = {
              objectId: meta.objectId,
              axis: meta.axis,
              sign: meta.sign,
              baseHalf: Math.max(0.1, meta.baseHalf),
              initPos,
              initScale: new THREE.Vector3(
                Math.max(0.05, t.sx),
                Math.max(0.05, t.sy),
                Math.max(0.05, t.sz)
              ),
              initQuat,
              worldAxisDir,
              startTOnAxis,
              initialObjects: structuredClone(latestRef.current.scene.objects),
              changed: false,
            };
            requestRender();
            return;
          }
        }
      }

      if (
        e.button === 0 &&
        (mode === 'box_select' || (mode === 'gizmo' && e.shiftKey && e.altKey))
      ) {
        const r = renderer.domElement.getBoundingClientRect();
        const startX = e.clientX - r.left;
        const startY = e.clientY - r.top;
        e.stopPropagation();
        e.stopImmediatePropagation();
        orbit.enabled = false;
        marqueeDragRef.current = {
          startX,
          startY,
          additive: e.shiftKey || e.ctrlKey || e.metaKey,
          returnToGizmo: mode === 'box_select',
        };
        setMarqueeRect({ left: startX, top: startY, width: 0, height: 0 });
        return;
      }

      if (e.button === 0 && mode !== 'gizmo') {
        isBrushPainting = true;
        brushWorkingObjects = null;
        lastFencePos = null;
        const pt = raycastWorldPoint(e.clientX, e.clientY);
        if (pt) applyBrushStrokeAt(pt, mode, true);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const mDrag = marqueeDragRef.current;
      if (mDrag) {
        const r = renderer.domElement.getBoundingClientRect();
        const curX = Math.max(0, Math.min(r.width, e.clientX - r.left));
        const curY = Math.max(0, Math.min(r.height, e.clientY - r.top));
        setMarqueeRect({
          left: Math.min(mDrag.startX, curX),
          top: Math.min(mDrag.startY, curY),
          width: Math.abs(curX - mDrag.startX),
          height: Math.abs(curY - mDrag.startY),
        });
        return;
      }

      const fDrag = faceDragRef.current;
      const ctx = threeRef.current;
      if (fDrag && ctx) {
        const r = renderer.domElement.getBoundingClientRect();
        _ndc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        _ndc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
        _raycaster.setFromCamera(_ndc, camera);
        const curT = closestParamOnAxisToRay(fDrag.initPos, fDrag.worldAxisDir, _raycaster.ray);
        const deltaWorld = (curT - fDrag.startTOnAxis) * fDrag.sign;
        const fullScaleDenom = Math.max(0.1, fDrag.baseHalf * 2);
        const initS = fDrag.initScale[fDrag.axis];
        const nextS = Number(Math.max(0.08, initS + deltaWorld / fullScaleDenom).toFixed(3));
        const actualDeltaWorld = (nextS - initS) * fullScaleDenom;
        const nextPos = fDrag.initPos
          .clone()
          .addScaledVector(fDrag.worldAxisDir, fDrag.sign * actualDeltaWorld * 0.5);
        fDrag.changed = true;

        const grp = ctx.objectMap.get(fDrag.objectId);
        if (grp) {
          grp.position.copy(nextPos);
          grp.scale[fDrag.axis] = nextS;
        }
        const previewObjects = fDrag.initialObjects.map((o) => {
          if (o.id !== fDrag.objectId || !o.transform3d) return o;
          const nextT3d = {
            ...o.transform3d,
            x: Number(nextPos.x.toFixed(3)),
            y: Number(nextPos.y.toFixed(3)),
            z: Number(nextPos.z.toFixed(3)),
            [fDrag.axis === 'x' ? 'sx' : fDrag.axis === 'y' ? 'sy' : 'sz']: nextS,
          };
          const nextPhysics = syncPhysicsColliderWithScale(o, nextT3d);
          return {
            ...o,
            transform3d: nextT3d,
            ...(nextPhysics ? { physics3d: nextPhysics } : {}),
          };
        });
        latestRef.current.onPreviewObjectsChange(previewObjects);
        requestRender();
        return;
      }

      if (!isBrushPainting) return;
      const mode = latestRef.current.brushMode;
      if (mode === 'gizmo' || mode === 'box_select') return;
      const pt = raycastWorldPoint(e.clientX, e.clientY);
      if (pt) applyBrushStrokeAt(pt, mode, false);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (marqueeDragRef.current) {
        const mDrag = marqueeDragRef.current;
        marqueeDragRef.current = null;
        setMarqueeRect(null);
        orbit.enabled = true;
        const ctx = threeRef.current;
        const r = renderer.domElement.getBoundingClientRect();
        const curX = Math.max(0, Math.min(r.width, e.clientX - r.left));
        const curY = Math.max(0, Math.min(r.height, e.clientY - r.top));
        const left = Math.min(mDrag.startX, curX);
        const right = Math.max(mDrag.startX, curX);
        const top = Math.min(mDrag.startY, curY);
        const bottom = Math.max(mDrag.startY, curY);

        if (ctx && Math.hypot(curX - mDrag.startX, curY - mDrag.startY) >= 6) {
          camera.updateMatrixWorld();
          const boxIds: string[] = [];
          const tmpBox = new THREE.Box3();
          for (const node of ctx.pickables) {
            const oid = node.userData?.nexusObjectId as string | undefined;
            if (!oid) continue;
            const obj = latestRef.current.scene.objects.find((o) => o.id === oid);
            if (!obj || !obj.visible || obj.locked) continue;
            node.updateWorldMatrix(true, true);
            tmpBox.makeEmpty().setFromObject(node);
            if (tmpBox.isEmpty()) {
              const wp = new THREE.Vector3();
              node.getWorldPosition(wp);
              tmpBox.setFromCenterAndSize(wp, new THREE.Vector3(0.6, 0.6, 0.6));
            }
            if (
              doesBox3IntersectScreenRect(tmpBox, camera, r.width, r.height, {
                left,
                top,
                right,
                bottom,
              })
            ) {
              boxIds.push(oid);
            }
          }
          const prevSel = latestRef.current.selectedIds;
          const nextSel = mDrag.additive
            ? Array.from(new Set([...prevSel, ...boxIds]))
            : boxIds;
          latestRef.current.onSelectObjects(nextSel);
          if (mDrag.returnToGizmo) {
            setBrushMode('gizmo');
          }
          requestRender();
          return;
        }
        if (mDrag.returnToGizmo) {
          setBrushMode('gizmo');
        }
      }

      if (faceDragRef.current) {
        const finished = faceDragRef.current;
        faceDragRef.current = null;
        isDraggingGizmoRef.current = false;
        orbit.enabled = true;
        justFinishedDragRef.current = true;
        clearTimeout(finishDragTimeout);
        finishDragTimeout = window.setTimeout(() => {
          justFinishedDragRef.current = false;
        }, 90);
        if (finished.changed) {
          latestRef.current.onCommitObjectsChange(latestRef.current.scene.objects);
        }
        requestRender();
        return;
      }

      if (isBrushPainting) {
        isBrushPainting = false;
        if (brushWorkingObjects && latestRef.current.brushMode !== 'fence') {
          latestRef.current.onCommitObjectsChange(brushWorkingObjects);
        }
        brushWorkingObjects = null;
        return;
      }

      if (latestRef.current.brushMode !== 'gizmo' && latestRef.current.brushMode !== 'box_select') {
        return;
      }

      const isMultiModifier = e.shiftKey || e.ctrlKey || e.metaKey;
      if (
        e.button !== 0 ||
        isDraggingGizmoRef.current ||
        justFinishedDragRef.current ||
        (!isMultiModifier && transformControls.axis !== null)
      ) {
        return;
      }
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) {
        return;
      }
      const ctx = threeRef.current;
      if (!ctx) return;
      const r = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      _ndc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);
      const hits = _raycaster.intersectObjects(ctx.pickables, true);
      if (hits.length === 0) {
        if (!isMultiModifier) {
          latestRef.current.onSelectObjects([]);
        }
        return;
      }
      let cur: THREE.Object3D | null = hits[0].object;
      let hitId: string | undefined;
      while (cur) {
        if (cur.userData?.nexusObjectId) {
          hitId = String(cur.userData.nexusObjectId);
          break;
        }
        cur = cur.parent;
      }
      if (!hitId) return;

      const prevSel = latestRef.current.selectedIds;
      if (isMultiModifier) {
        if (prevSel.includes(hitId)) {
          latestRef.current.onSelectObjects(prevSel.filter((id) => id !== hitId));
        } else {
          latestRef.current.onSelectObjects([...prevSel, hitId]);
        }
      } else {
        latestRef.current.onSelectObjects([hitId]);
      }
    };

    const unlockOrbitOnLostPointer = () => {
      if (marqueeDragRef.current) {
        marqueeDragRef.current = null;
        setMarqueeRect(null);
      }
      if (faceDragRef.current) {
        const finished = faceDragRef.current;
        faceDragRef.current = null;
        if (finished.changed) {
          latestRef.current.onCommitObjectsChange(latestRef.current.scene.objects);
        }
      }
      if (isDraggingGizmoRef.current) {
        isDraggingGizmoRef.current = false;
      }
      isBrushPainting = false;
      brushWorkingObjects = null;
      if (!orbit.enabled) {
        orbit.enabled = true;
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointerup', unlockOrbitOnLostPointer);
    window.addEventListener('pointercancel', unlockOrbitOnLostPointer);
    window.addEventListener('blur', unlockOrbitOnLostPointer);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.round(entry.contentRect.width));
        const h = Math.max(100, Math.round(entry.contentRect.height));
        if (w === lastVpW && h === lastVpH) continue;
        lastVpW = w;
        lastVpH = h;
        setViewportSize({ width: w, height: h });
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        orbit.update();
        renderer.render(threeScene, camera);
      }
    });
    ro.observe(host);

    threeRef.current = {
      renderer,
      threeScene,
      camera,
      orbit,
      transformControls,
      gridHelper,
      sunLight,
      hemiLight,
      ambientLight,
      objectsRoot,
      collidersRoot,
      faceHandlesRoot,
      facePickables: [],
      navMeshVisual: null,
      disposer,
      objectMap: new Map(),
      pickables: [],
      glbCache,
      texCache,
      defaultEnvTex: envTex,
      animatedUniforms: [],
      foliageHandles: [],
      clothPreviewSims: [],
      skyMesh: null,
      isSoftwareGl,
      requestRender,
    };

    if (!isSoftwareGl) {
      renderer.compile(threeScene, camera);
    }
    requestRender();

    // Animar agua/nubes/vegetación/telas suavemente en GPU/Verlet real
    let shaderTime = 0;
    const shaderTimerId = window.setInterval(() => {
      const ctx = threeRef.current;
      if (
        !ctx ||
        ctx.isSoftwareGl ||
        latestRef.current.paused ||
        (typeof document !== 'undefined' && document.hidden) ||
        (ctx.animatedUniforms.length === 0 && ctx.foliageHandles.length === 0 && ctx.clothPreviewSims.length === 0) ||
        isDraggingGizmoRef.current
      ) {
        return;
      }
      shaderTime += 0.033;
      for (const u of ctx.animatedUniforms) {
        u.uTime.value = shaderTime;
      }
      for (const fh of ctx.foliageHandles) {
        fh.update(shaderTime, 0.033, camera.position, null, camera);
      }
      for (const cp of ctx.clothPreviewSims) {
        stepSoftBodySimulation(cp.sim, 0.016, (wx, wz) => groundHeightAt(latestRef.current.scene, wx, wz));
        syncObjectToSoftBodyDeformer(cp.deformer, cp.sim);
      }
      ctx.requestRender();
    }, 33);

    return () => {
      mounted = false;
      clearInterval(shaderTimerId);
      cancelAnimationFrame(frameId);
      clearTimeout(pollTimeoutId);
      clearTimeout(finishDragTimeout);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointerup', unlockOrbitOnLostPointer);
      window.removeEventListener('pointercancel', unlockOrbitOnLostPointer);
      window.removeEventListener('blur', unlockOrbitOnLostPointer);
      orbit.removeEventListener('change', handleOrbitChange);
      orbit.dispose();
      transformControls.dispose();
      if (threeRef.current) {
        for (const cp of threeRef.current.clothPreviewSims) {
          disposeSoftBodyDeformer(cp.deformer);
        }
        threeRef.current.clothPreviewSims = [];
      }
      disposer.disposeAll(renderer);
      for (const entry of glbCache.values()) {
        entry.disposer.disposeAll(renderer);
      }
      glbCache.clear();
      for (const tex of texCache.values()) tex.dispose();
      texCache.clear();
      envTex.dispose();
      renderer.dispose();
      threeRef.current = null;
    };
  }, []);

  // Reconstruir objetos 3D, iluminación, NavMesh, colisiones y gizmo de TransformControls
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    // Evitar reconstruir la escena y desmontar el gizmo mientras el usuario arrastra un eje X/Y/Z
    if (isDraggingGizmoRef.current) return;

    const {
      threeScene,
      objectsRoot,
      collidersRoot,
      faceHandlesRoot,
      disposer,
      transformControls,
      gridHelper,
      sunLight,
      hemiLight,
      ambientLight,
      glbCache,
      texCache,
      requestRender,
    } = ctx;

    // Fondo, Niebla, Domo de Cielo Día/Noche e Iluminación inteligente con rebote
    const bgColor = scene.backgroundColor || '#131722';
    threeScene.background = new THREE.Color(bgColor);
    threeScene.environment = ctx.defaultEnvTex;

    ctx.animatedUniforms = [];
    ctx.foliageHandles = [];
    for (const cp of ctx.clothPreviewSims) {
      disposeSoftBodyDeformer(cp.deformer);
    }
    ctx.clothPreviewSims = [];
    ctx.skyMesh = null;

    const lCfg = scene.lighting;
    if (lCfg) {
      if (lCfg.skyDomeAssetId) {
        const skyBlob = assetBlobs.get(lCfg.skyDomeAssetId);
        if (skyBlob) {
          const cachedSky = texCache.get(`sky_${lCfg.skyDomeAssetId}`);
          if (cachedSky) {
            threeScene.background = cachedSky;
            threeScene.environment = cachedSky;
          } else {
            const url = URL.createObjectURL(skyBlob);
            const loader = new THREE.TextureLoader();
            loader.load(url, (skyTex) => {
              skyTex.mapping = THREE.EquirectangularReflectionMapping;
              skyTex.colorSpace = THREE.SRGBColorSpace;
              texCache.set(`sky_${lCfg.skyDomeAssetId}`, skyTex);
              threeScene.background = skyTex;
              threeScene.environment = skyTex;
              URL.revokeObjectURL(url);
              requestRender();
            });
          }
        }
      }
      if (lCfg.dayNightEnabled) {
        const dn = computeDayNightLighting(lCfg);
        ambientLight.color.set(dn.ambientColor);
        ambientLight.intensity = dn.ambientIntensity;
        hemiLight.color.set(dn.zenithColor);
        hemiLight.groundColor.set(lCfg.groundColor);
        hemiLight.intensity = lCfg.smartBounce ? Math.max(0.45, lCfg.bounceIntensity * 1.15) : 0.4;
        sunLight.color.set(dn.sunColor);
        sunLight.intensity = dn.sunIntensity;
        sunLight.position.set(...dn.sunPosition);
        threeScene.fog = lCfg.fogEnabled
          ? new THREE.Fog(dn.fogColor, lCfg.fogNear, lCfg.fogFar)
          : null;
      } else {
        ambientLight.color.set(lCfg.ambientColor);
        ambientLight.intensity = lCfg.ambientIntensity;
        hemiLight.color.set(lCfg.skyColor);
        hemiLight.groundColor.set(lCfg.groundColor);
        hemiLight.intensity = lCfg.smartBounce ? Math.max(0.4, lCfg.bounceIntensity * 1.15) : 0.35;
        sunLight.color.set(lCfg.sunColor);
        sunLight.intensity = lCfg.sunIntensity;
        sunLight.position.set(14, 22, 10);
        threeScene.fog = lCfg.fogEnabled
          ? new THREE.Fog(lCfg.fogColor || bgColor, lCfg.fogNear, lCfg.fogFar)
          : null;
      }
    } else {
      ambientLight.color.set('#dbeafe');
      ambientLight.intensity = 0.25;
      hemiLight.color.set('#a5c9ff');
      hemiLight.groundColor.set('#3d342d');
      hemiLight.intensity = 0.85;
      sunLight.color.set('#fff1d6');
      sunLight.intensity = 2.0;
      sunLight.position.set(14, 22, 10);
      threeScene.fog = new THREE.Fog(bgColor, 38, 120);
    }

    gridHelper.visible = showGrid && scene.gridVisible !== false;

    // Limpiar instancias previas sin destruir texturas/GLBs cacheados
    transformControls.detach();
    while (objectsRoot.children.length > 0) {
      objectsRoot.remove(objectsRoot.children[0]);
    }
    while (collidersRoot.children.length > 0) {
      collidersRoot.remove(collidersRoot.children[0]);
    }
    while (faceHandlesRoot.children.length > 0) {
      faceHandlesRoot.remove(faceHandlesRoot.children[0]);
    }
    ctx.facePickables = [];
    if (ctx.navMeshVisual) {
      threeScene.remove(ctx.navMeshVisual);
      ctx.navMeshVisual = null;
    }
    disposer.disposeAll(ctx.renderer);
    // Liberar entradas glbCache huérfanas tras eliminar nodos o cambiar de escena
    const usedGlbCacheKeys = new Set<string>();
    for (const scObj of scene.objects) {
      if (scObj.type !== 'mesh_3d' || !scObj.mesh3d) continue;
      if (scObj.mesh3d.shape === 'glb' && scObj.mesh3d.glbAssetId) {
        const modeSuffix = scObj.mesh3d.glbNodePath ? 'raw' : 'norm1';
        usedGlbCacheKeys.add(`${scObj.mesh3d.glbAssetId}:${modeSuffix}`);
      }
      if (scObj.mesh3d.foliageConfig?.modelAssetId) {
        usedGlbCacheKeys.add(`${scObj.mesh3d.foliageConfig.modelAssetId}:norm1`);
      }
    }
    for (const [cacheKey, cacheEntry] of glbCache.entries()) {
      if (!usedGlbCacheKeys.has(cacheKey)) {
        cacheEntry.disposer.disposeAll(ctx.renderer);
        glbCache.delete(cacheKey);
      }
    }
    ctx.objectMap.clear();
    ctx.pickables = [];

    if (lCfg?.dayNightEnabled) {
      const dn = computeDayNightLighting(lCfg);
      const skyRes = createSkyDomeMesh(dn.zenithColor, dn.horizonColor, {
        cloudsEnabled: lCfg.cloudsEnabled !== false,
        cloudDensity: lCfg.cloudDensity ?? 0.55,
        cloudSpeed: lCfg.cloudSpeed ?? 0.006,
        cloudScale: lCfg.cloudScale ?? 1.0,
        cloudOpacity: lCfg.cloudOpacity ?? 0.55,
        cloudTint: lCfg.cloudTint ?? '#f8fafc',
        sunPosition: dn.sunPosition,
        duskWeight: dn.duskWeight,
      });
      skyRes.mesh.visible = !lCfg.skyDomeAssetId;
      disposer.trackGeometry(skyRes.mesh.geometry);
      disposer.trackMaterial(skyRes.mesh.material);
      objectsRoot.add(skyRes.mesh);
      ctx.animatedUniforms.push(skyRes.uniforms);
      ctx.skyMesh = skyRes.mesh;
    }

    const obstaclePositions: THREE.Vector3[] = [];
    for (const o of scene.objects) {
      if (
        o.visible &&
        o.type === 'mesh_3d' &&
        o.mesh3d?.shape !== 'water' &&
        o.mesh3d?.shape !== 'terrain' &&
        o.mesh3d?.shape !== 'grass_field' &&
        o.mesh3d?.shape !== 'plane' &&
        o.transform3d
      ) {
        obstaclePositions.push(new THREE.Vector3(o.transform3d.x, o.transform3d.y, o.transform3d.z));
      }
    }

    const texLoader = new THREE.TextureLoader();
    const resolveTexture = (assetId?: string | null, isColor = true): THREE.Texture | null => {
      if (!assetId) return null;
      const cacheKey = `${assetId}_${isColor ? 'srgb' : 'lin'}`;
      const existing = texCache.get(cacheKey);
      if (existing) return existing;
      const blob = assetBlobs.get(assetId);
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      const tex = texLoader.load(url, (loadedTex) => {
        URL.revokeObjectURL(url);
        const pending = loadedTex.userData?.__uvPendingClones as THREE.Texture[] | undefined;
        if (Array.isArray(pending)) {
          for (const cl of pending) {
            cl.image = loadedTex.image;
            cl.needsUpdate = true;
          }
          loadedTex.userData.__uvPendingClones = [];
        }
        requestRender();
      });
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
      texCache.set(cacheKey, tex);
      return tex;
    };

    const highlightedIdSet = new Set<string>(selectedIds);
    for (const sid of selectedIds) {
      const selObj = scene.objects.find((o) => o.id === sid);
      if (selObj?.type === 'container') {
        const desc = getDescendantIds(scene.objects, sid);
        desc.forEach((did) => highlightedIdSet.add(did));
      }
    }
    const isMultiSelectionVisual = selectedIds.length > 1 || highlightedIdSet.size > 1;
    const selectionHighlightColor = isMultiSelectionVisual ? '#f59e0b' : '#38bdf8';
    const pendingSkeletonHelpers: THREE.Object3D[] = [];

    // Construir cada objeto 3D de la escena
    for (const obj of scene.objects) {
      if (!obj.visible) continue;
      if (obj.type === 'ui_widget') continue;

      const t = obj.transform3d ?? DEFAULT_T3D;

      if (obj.type === 'mesh_3d') {
        const mCfg = obj.mesh3d ?? {
          shape: 'box',
          color: '#3b82f6',
          metalness: 0.25,
          roughness: 0.55,
          castShadow: true,
          receiveShadow: true,
        };

        const group = new THREE.Group();
        group.position.set(t.x, t.y, t.z);
        group.rotation.set(
          THREE.MathUtils.degToRad(t.rx),
          THREE.MathUtils.degToRad(t.ry),
          THREE.MathUtils.degToRad(t.rz),
          obj.vehicle?.enabled ? 'YXZ' : 'XYZ'
        );
        group.scale.set(
          safeScaleComponent3D(t.sx),
          safeScaleComponent3D(t.sy),
          safeScaleComponent3D(t.sz)
        );
        group.userData = { nexusObjectId: obj.id };

        if (mCfg.shape === 'water') {
          const wCfg = mCfg.waterConfig ?? {
            width: 24,
            depth: 24,
            flowX: 0.6,
            flowZ: 0.2,
            waveAmplitude: 0.14,
            waveSpeed: 1.8,
            shallowColor: '#38bdf8',
            deepColor: '#0c4a6e',
            foamIntensity: 0.85,
          };
          const waterFoamTex = resolveTexture(wCfg.foamTextureAssetId, true);
          const waterNormalTex = resolveTexture(wCfg.normalTextureAssetId, false);
          const waterFallTex = resolveTexture(wCfg.waterfallTextureAssetId, true);
          const waterDepthTex = buildSceneWaterDepthTexture(scene, obj);
          if (waterDepthTex) disposer.trackTexture(waterDepthTex);
          const waterRes = createWaterSurfaceMesh(wCfg, obstaclePositions, {
            foamTexture: waterFoamTex,
            normalTexture: waterNormalTex,
            waterfallTexture: waterFallTex,
            depthTexture: waterDepthTex,
            waterWorldPos: { x: t.x, z: t.z },
          });
          disposer.trackGeometry(waterRes.mesh.geometry);
          disposer.trackMaterial(waterRes.mesh.material);
          group.add(waterRes.mesh);
          ctx.animatedUniforms.push(waterRes.uniforms);
        } else if (mCfg.shape === 'grass_field') {
          const fCfg = mCfg.foliageConfig ?? {
            kind: 'tall_grass',
            speciesId: 'tall_grass',
            instances: [],
            windStrength: 0.42,
            windSpeed: 2.5,
            interactionRadius: 1.9,
            colorBase: '#15803d',
            colorTip: '#86efac',
          };
          const leafTex = resolveTexture(fCfg.leaves?.assetId ?? fCfg.assetId, true);
          const barkTex = resolveTexture(fCfg.trunk?.assetId, true);
          const mountUnifiedVegetation = () => {
            const vegHandle = createUnifiedVegetationField(fCfg, {
              leafTexture: leafTex,
              barkTexture: barkTex,
              alignToNormalScene: scene,
              castShadow: mCfg.castShadow,
              receiveShadow: mCfg.receiveShadow,
              isSoftwareGl: ctx.isSoftwareGl,
            });
            for (const g of vegHandle.disposableGeometries) disposer.trackGeometry(g);
            for (const m of vegHandle.disposableMaterials) disposer.trackMaterial(m);
            vegHandle.update(0, 0, ctx.camera.position, null, ctx.camera);
            group.add(vegHandle.mesh);
            ctx.foliageHandles.push(vegHandle);
          };

          if (fCfg.modelAssetId && fCfg.instances.length > 0) {
            const scatterKey = `${fCfg.modelAssetId}:norm1`;
            const cachedScatter = glbCache.get(scatterKey);
            if (cachedScatter) {
              let protoMesh: THREE.Mesh | null = null;
              cachedScatter.scene.traverse((ch) => {
                if (!protoMesh && (ch as THREE.Mesh).isMesh) protoMesh = ch as THREE.Mesh;
              });
              if (protoMesh) {
                const srcMesh = protoMesh as THREE.Mesh;
                const srcGeo = srcMesh.geometry;
                const rawSrcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
                const resolvedGlbCfg = resolveWindFoliageConfig(fCfg);
                const isTreeScatter = resolvedGlbCfg.kind === 'tree';
                if (!srcGeo.boundingBox) srcGeo.computeBoundingBox();
                const glbBb = srcGeo.boundingBox;
                const glbBaseY = glbBb ? glbBb.min.y : 0;
                const glbRefH = glbBb ? Math.max(0.25, glbBb.max.y - glbBb.min.y) : 1.0;
                const glbPosAttr = srcGeo.getAttribute('position');
                const glbLeafMask = srcGeo.getAttribute('aLeafMask')
                  ? null
                  : new THREE.BufferAttribute(new Float32Array(glbPosAttr ? glbPosAttr.count : 0), 1);
                const glbUniforms = !isTreeScatter
                  ? createVegetationWindUniforms(resolvedGlbCfg, {
                      baseY: glbBaseY,
                      refHeight: glbRefH,
                      trunkAnchorFrac: 0.0,
                    })
                  : null;
                const glbMat =
                  !isTreeScatter && glbUniforms && rawSrcMat
                    ? (() => {
                        const cloned = rawSrcMat.clone();
                        applyVegetationWindShader(cloned, glbUniforms, `ed_glb_${obj.id}`);
                        return disposer.trackMaterial(cloned);
                      })()
                    : rawSrcMat;

                const CHUNK_SZ = 18;
                const chunkMap = new Map<string, typeof fCfg.instances>();
                for (const inst of fCfg.instances) {
                  const ck = `${Math.floor(inst.x / CHUNK_SZ)}_${Math.floor(inst.z / CHUNK_SZ)}`;
                  const arr = chunkMap.get(ck);
                  if (arr) arr.push(inst);
                  else chunkMap.set(ck, [inst]);
                }
                const dummyMat = new THREE.Matrix4();
                const qTilt = new THREE.Quaternion();
                const qSpin = new THREE.Quaternion();
                const qTotal = new THREE.Quaternion();
                const upVec = new THREE.Vector3(0, 1, 0);
                const normVec = new THREE.Vector3(0, 1, 0);
                const posVec = new THREE.Vector3();
                const scVec = new THREE.Vector3();
                const farD = Math.max(20, fCfg.lodFar ?? 95);
                const scatterChunks: Array<{ instMesh: THREE.InstancedMesh; center: THREE.Vector3; radius: number }> = [];

                for (const chunkInsts of chunkMap.values()) {
                  const cGeom = new THREE.BufferGeometry();
                  cGeom.index = srcGeo.index;
                  cGeom.attributes = { ...srcGeo.attributes };
                  if (glbLeafMask) cGeom.setAttribute('aLeafMask', glbLeafMask);
                  const varArr = new Float32Array(chunkInsts.length);
                  for (let vi = 0; vi < chunkInsts.length; vi++) {
                    varArr[vi] = ((chunkInsts[vi].seed ?? vi * 17) % 997) / 997;
                  }
                  cGeom.setAttribute('aVariant', new THREE.InstancedBufferAttribute(varArr, 1));
                  disposer.trackGeometry(cGeom);

                  const instMesh = new THREE.InstancedMesh(cGeom, glbMat, chunkInsts.length);
                  instMesh.castShadow = mCfg.castShadow && !ctx.isSoftwareGl;
                  instMesh.receiveShadow = mCfg.receiveShadow && !ctx.isSoftwareGl;
                  instMesh.frustumCulled = true;
                  let minX = Infinity, minY = Infinity, minZ = Infinity;
                  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
                  chunkInsts.forEach((inst, idx) => {
                    posVec.set(inst.x, inst.y, inst.z);
                    qSpin.setFromAxisAngle(upVec, inst.rotY ?? 0);
                    if (fCfg.alignToNormal !== false) {
                      const hL = groundHeightAt(scene, inst.x - 0.35, inst.z);
                      const hR = groundHeightAt(scene, inst.x + 0.35, inst.z);
                      const hD = groundHeightAt(scene, inst.x, inst.z - 0.35);
                      const hU = groundHeightAt(scene, inst.x, inst.z + 0.35);
                      normVec.set(hL - hR, 0.7, hD - hU).normalize();
                      qTilt.setFromUnitVectors(upVec, normVec);
                      qTotal.multiplyQuaternions(qTilt, qSpin);
                    } else {
                      qTotal.copy(qSpin);
                    }
                    const s = Math.max(0.2, inst.scale ?? 1);
                    scVec.set(s, s, s);
                    dummyMat.compose(posVec, qTotal, scVec);
                    instMesh.setMatrixAt(idx, dummyMat);
                    const pad = s * 1.5;
                    if (inst.x - pad < minX) minX = inst.x - pad;
                    if (inst.y - 0.5 < minY) minY = inst.y - 0.5;
                    if (inst.z - pad < minZ) minZ = inst.z - pad;
                    if (inst.x + pad > maxX) maxX = inst.x + pad;
                    if (inst.y + s * 3 > maxY) maxY = inst.y + s * 3;
                    if (inst.z + pad > maxZ) maxZ = inst.z + pad;
                  });
                  instMesh.instanceMatrix.needsUpdate = true;
                  const cCenter = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
                  const cRad = Math.max(2, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
                  instMesh.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
                  instMesh.boundingSphere = new THREE.Sphere(cCenter.clone(), cRad);
                  group.add(instMesh);
                  scatterChunks.push({ instMesh, center: cCenter, radius: cRad });
                }

                const cProj = new THREE.Matrix4();
                const cFrust = new THREE.Frustum();
                const cSph = new THREE.Sphere();
                const glbHandle: VegetationFieldHandle = {
                  mesh: group,
                  uniforms: glbUniforms ?? ({} as VegetationFieldHandle['uniforms']),
                  uniformsList: glbUniforms ? [glbUniforms] : [],
                  disposableGeometries: [],
                  disposableMaterials: [],
                  resolvedConfig: resolvedGlbCfg,
                  trampleTracker: null as unknown as VegetationFieldHandle['trampleTracker'],
                  getCullingStats: () => ({
                    totalInstances: fCfg.instances.length,
                    visibleInstances: scatterChunks.reduce((acc, c) => acc + (c.instMesh.visible ? c.instMesh.count : 0), 0),
                    totalChunks: scatterChunks.length,
                    visibleChunks: scatterChunks.filter((c) => c.instMesh.visible).length,
                  }),
                  update: (t: number, _dt: number, camPos?: { x: number; y: number; z: number } | null, playerPos?: { x: number; y: number; z: number } | ReadonlyArray<{ x: number; y: number; z: number; radius?: number }> | null, cam?: THREE.Camera | null) => {
                    if (glbUniforms) {
                      glbUniforms.uTime.value = t;
                      const primaryP = Array.isArray(playerPos) ? playerPos[0] : playerPos;
                      if (primaryP) glbUniforms.uPlayerPos.value.set(primaryP.x, primaryP.y, primaryP.z);
                    }
                    if (cam) {
                      cam.updateMatrixWorld();
                      cProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
                      cFrust.setFromProjectionMatrix(cProj);
                    }
                    group.updateMatrixWorld(true);
                    for (const scCh of scatterChunks) {
                      cSph.center.copy(scCh.center).applyMatrix4(group.matrixWorld);
                      cSph.radius = scCh.radius;
                      let vis = true;
                      if (camPos && Math.hypot(cSph.center.x - camPos.x, cSph.center.y - camPos.y, cSph.center.z - camPos.z) > farD + cSph.radius) {
                        vis = false;
                      }
                      if (vis && cam && !cFrust.intersectsSphere(cSph)) {
                        vis = false;
                      }
                      scCh.instMesh.visible = vis;
                    }
                  },
                };
                glbHandle.update(0, 0, ctx.camera.position, null, ctx.camera);
                ctx.foliageHandles.push(glbHandle);
              } else {
                mountUnifiedVegetation();
              }
            } else {
              mountUnifiedVegetation();
              const blob = assetBlobs.get(fCfg.modelAssetId);
              if (blob) {
                const targetKey = scatterKey;
                void loadModel3DFromBlob(blob, undefined, { normalizeSize: 1.0 }).then((loaded) => {
                  const entryDisposer = new ResourceDisposer();
                  entryDisposer.trackObject3D(loaded.root);
                  glbCache.set(targetKey, { scene: loaded.root, clipNames: loaded.clipNames, disposer: entryDisposer });
                  setGlbLoadRevision((r) => r + 1);
                }).catch(() => {});
              }
            }
          } else {
            mountUnifiedVegetation();
          }
        } else if (mCfg.shape === 'glb' && mCfg.glbAssetId) {
          const isUnpackedNode = Boolean(mCfg.glbNodePath);
          const cacheKey = `${mCfg.glbAssetId}:${isUnpackedNode ? 'raw' : 'norm1'}`;
          const cached = glbCache.get(cacheKey);
          if (cached) {
            if (isUnpackedNode) {
              const resolveOptUvTex = (aid?: string | null, isColor = true) => {
                const base = resolveTexture(aid, isColor);
                if (!base) return null;
                return mCfg.uvTransform ? applyUvTransformToTexture(base, mCfg.uvTransform, disposer) : base;
              };
              const mapTex = resolveOptUvTex(mCfg.textureAssetId, true);
              const normalTex = mCfg.normalMapEnabled === false ? null : resolveOptUvTex(mCfg.normalAssetId, false);
              const roughTex = mCfg.roughnessMapEnabled === false ? null : resolveOptUvTex(mCfg.roughnessAssetId, false);
              const metalTex = mCfg.metalnessMapEnabled === false ? null : resolveOptUvTex(mCfg.metalnessAssetId, false);
              const aoTex = mCfg.aoMapEnabled === false ? null : resolveOptUvTex(mCfg.aoAssetId, false);
              const emissiveTex = mCfg.emissiveMapEnabled === false ? null : resolveOptUvTex(mCfg.emissiveAssetId, true);

              const pieceGroup = extractUnpackedNodeVisual(
                cached.scene,
                mCfg,
                obj.opacity,
                {
                  textureMap: mapTex,
                  normalMap: normalTex,
                  roughnessMap: roughTex,
                  metalnessMap: metalTex,
                  aoMap: aoTex,
                  emissiveMap: emissiveTex,
                },
                ctx.isSoftwareGl,
                disposer
              );
              if (pieceGroup) {
                group.add(pieceGroup);
              }
            } else {
              const clone = safeCloneObject3D(cached.scene);
              let meshCount = 0;
              let boneCount = 0;
              clone.traverse((child) => {
                if ((child as THREE.Bone).isBone) boneCount++;
                const cm = child as THREE.Mesh;
                if (cm.isMesh) {
                  meshCount++;
                  cm.castShadow = mCfg.castShadow && !ctx.isSoftwareGl;
                  cm.receiveShadow = mCfg.receiveShadow && !ctx.isSoftwareGl;
                  if (cm.material) {
                    const clonedMat = Array.isArray(cm.material)
                      ? cm.material.map((mm) => mm.clone())
                      : cm.material.clone();
                    disposer.trackMaterial(clonedMat);
                    const tweakOne = (mm: THREE.Material) => {
                      const sm = mm as THREE.MeshStandardMaterial;
                      if ('normalMap' in sm) {
                        if (mCfg.normalMapEnabled === false) sm.normalMap = null;
                        if (sm.normalScale && typeof mCfg.normalScale === 'number') {
                          sm.normalScale.set(mCfg.normalScale, mCfg.normalScale);
                        }
                      }
                      if ('roughnessMap' in sm && mCfg.roughnessMapEnabled === false) sm.roughnessMap = null;
                      if ('metalnessMap' in sm && mCfg.metalnessMapEnabled === false) sm.metalnessMap = null;
                      if ('aoMap' in sm) {
                        if (mCfg.aoMapEnabled === false) sm.aoMap = null;
                        else if (typeof mCfg.aoIntensity === 'number') sm.aoMapIntensity = mCfg.aoIntensity;
                      }
                      if ('emissiveMap' in sm && mCfg.emissiveMapEnabled === false) sm.emissiveMap = null;
                      sm.needsUpdate = true;
                    };
                    if (Array.isArray(clonedMat)) clonedMat.forEach(tweakOne);
                    else tweakOne(clonedMat);
                    if (mCfg.uvTransform) {
                      applyUvTransformToMaterial(clonedMat, mCfg.uvTransform, disposer);
                    }
                    cm.material = clonedMat;
                  }
                  if (mCfg.uvTransform?.projection && mCfg.uvTransform.projection !== 'mesh_uv' && cm.geometry) {
                    const nextGeom = cm.geometry.clone();
                    generateUvProjectionForGeometry(nextGeom, mCfg.uvTransform.projection);
                    disposer.trackGeometry(nextGeom);
                    cm.geometry = nextGeom;
                  }
                }
              });
              group.add(clone);
              const showBonesOnSocketChild = scene.objects.some(
                (ch) =>
                  ch.parentId === obj.id &&
                  highlightedIdSet.has(ch.id) &&
                  Boolean(ch.boneSocket?.boneName)
              );
              if (boneCount > 0 && (meshCount === 0 || showBonesOnSocketChild)) {
                pendingSkeletonHelpers.push(clone);
              }
            }
          } else {
            const placeholderGeom = disposer.trackGeometry(new THREE.BoxGeometry(1, 1, 1));
            const placeholderMat = disposer.trackMaterial(
              new THREE.MeshStandardMaterial({
                color: mCfg.color || '#8b5cf6',
                wireframe: true,
              })
            );
            group.add(new THREE.Mesh(placeholderGeom, placeholderMat));

            const blob = assetBlobs.get(mCfg.glbAssetId);
            if (blob) {
              void loadModel3DFromBlob(blob, undefined, {
                normalizeSize: isUnpackedNode ? false : 1.0,
              })
                .then((loaded) => {
                  const entryDisposer = new ResourceDisposer();
                  entryDisposer.trackObject3D(loaded.root);
                  glbCache.set(cacheKey, {
                    scene: loaded.root,
                    clipNames: loaded.clipNames,
                    disposer: entryDisposer,
                  });
                  if (
                    loaded.clipNames.length > 0 &&
                    (!mCfg.clipNames || mCfg.clipNames.length === 0)
                  ) {
                    const updated = latestRef.current.scene.objects.map((cand) =>
                      cand.id === obj.id && cand.mesh3d
                        ? { ...cand, mesh3d: { ...cand.mesh3d, clipNames: loaded.clipNames } }
                        : cand
                    );
                    latestRef.current.onPreviewObjectsChange(updated);
                  }
                  setGlbLoadRevision((r) => r + 1);
                })
                .catch(() => {});
            }
          }
        } else {
          const isTerrain = mCfg.shape === 'terrain';
          const geom = disposer.trackGeometry(buildModularGeometry(mCfg));
          if (!isTerrain && mCfg.uvTransform?.projection && mCfg.uvTransform.projection !== 'mesh_uv') {
            generateUvProjectionForGeometry(geom, mCfg.uvTransform.projection);
          }
          const wrapUv = (tex: THREE.Texture | null) =>
            tex && mCfg.uvTransform ? applyUvTransformToTexture(tex, mCfg.uvTransform, disposer) : tex;
          const mapTex = wrapUv(resolveTexture(mCfg.textureAssetId, true));
          const normalTex = mCfg.normalMapEnabled === false ? null : wrapUv(resolveTexture(mCfg.normalAssetId, false));
          const roughTex = mCfg.roughnessMapEnabled === false ? null : wrapUv(resolveTexture(mCfg.roughnessAssetId, false));
          const metalTex = mCfg.metalnessMapEnabled === false ? null : wrapUv(resolveTexture(mCfg.metalnessAssetId, false));
          const aoTex = mCfg.aoMapEnabled === false ? null : wrapUv(resolveTexture(mCfg.aoAssetId, false));
          const emissiveTex = mCfg.emissiveMapEnabled === false ? null : wrapUv(resolveTexture(mCfg.emissiveAssetId, true));
          const ns = typeof mCfg.normalScale === 'number' ? mCfg.normalScale : 1;
          const aoInt = typeof mCfg.aoIntensity === 'number' ? mCfg.aoIntensity : 0.9;

          if (aoTex && geom.attributes.uv && !geom.attributes.uv2) {
            geom.setAttribute('uv2', geom.attributes.uv);
          }

          const cc = mCfg.clearcoat ?? 0;
          const trans = ctx.isSoftwareGl ? 0 : (mCfg.transmission ?? 0);
          const usePhysical = cc > 0 || trans > 0;
          const baseParams = {
            color: mapTex || isTerrain ? '#ffffff' : mCfg.color || '#3b82f6',
            vertexColors: isTerrain,
            metalness: isTerrain ? 0.04 : mCfg.metalness ?? 0.2,
            roughness: isTerrain ? 0.88 : mCfg.roughness ?? 0.6,
            emissive: new THREE.Color(mCfg.emissive || '#000000'),
            emissiveIntensity: mCfg.emissiveIntensity ?? 0,
            emissiveMap: emissiveTex,
            map: mapTex,
            normalMap: normalTex,
            normalScale: new THREE.Vector2(ns, ns),
            roughnessMap: roughTex,
            metalnessMap: metalTex,
            aoMap: aoTex,
            aoMapIntensity: aoTex ? aoInt : 0,
            envMapIntensity: 1.15,
            transparent: obj.opacity < 1 || trans > 0,
            opacity: obj.opacity,
          };

          const mat = disposer.trackMaterial(
            usePhysical
              ? new THREE.MeshPhysicalMaterial({
                  ...baseParams,
                  clearcoat: cc,
                  clearcoatRoughness: mCfg.clearcoatRoughness ?? 0.12,
                  transmission: trans,
                  ior: 1.48,
                })
              : new THREE.MeshStandardMaterial(baseParams)
          );
          const mesh = new THREE.Mesh(geom, mat);
          mesh.castShadow = mCfg.castShadow && !ctx.isSoftwareGl;
          mesh.receiveShadow = mCfg.receiveShadow && !ctx.isSoftwareGl;
          group.add(mesh);
        }

        // Borde visual dinámico ajustado a las dimensiones reales (terreno, agua, GLB o primitiva)
        if (highlightedIdSet.has(obj.id)) {
          const lb = computeLocalVisualBounds(group, obj);
          const bw = Math.max(0.15, lb.max.x - lb.min.x) + 0.04;
          const bh = Math.max(0.15, lb.max.y - lb.min.y) + 0.04;
          const bd = Math.max(0.15, lb.max.z - lb.min.z) + 0.04;
          const cx = (lb.min.x + lb.max.x) * 0.5;
          const cy = (lb.min.y + lb.max.y) * 0.5;
          const cz = (lb.min.z + lb.max.z) * 0.5;
          const selBox = disposer.trackGeometry(new THREE.BoxGeometry(bw, bh, bd));
          const selEdges = disposer.trackGeometry(new THREE.EdgesGeometry(selBox));
          const selMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: selectionHighlightColor })
          );
          const selWire = new THREE.LineSegments(selEdges, selMat);
          selWire.position.set(cx, cy, cz);
          group.add(selWire);
        }

        objectsRoot.add(group);
        ctx.objectMap.set(obj.id, group);
        ctx.pickables.push(group);
      } else if (obj.type === 'light_3d') {
        const lc = obj.light3d ?? {
          lightType: 'point',
          color: '#fde68a',
          intensity: 3.5,
          distance: 18,
          decay: 1.5,
          angleDeg: 45,
          penumbra: 0.3,
          castShadow: false,
        };
        const holder = new THREE.Group();
        holder.position.set(t.x, t.y, t.z);
        holder.rotation.set(
          THREE.MathUtils.degToRad(t.rx),
          THREE.MathUtils.degToRad(t.ry),
          THREE.MathUtils.degToRad(t.rz)
        );
        holder.userData = { nexusObjectId: obj.id };

        if (lc.lightType === 'spot') {
          const spot = new THREE.SpotLight(
            lc.color,
            lc.intensity,
            lc.distance,
            THREE.MathUtils.degToRad(lc.angleDeg),
            lc.penumbra,
            lc.decay
          );
          spot.castShadow = lc.castShadow && !ctx.isSoftwareGl;
          spot.target.position.set(0, -1, 0);
          holder.add(spot);
          holder.add(spot.target);

          // Cono alámbrico direccional visible en el visor 3D (vértice en el foco, base hacia -Y)
          const coneLen = Math.min(12, Math.max(2.2, lc.distance * 0.45));
          const halfAngleRad = THREE.MathUtils.degToRad(Math.max(4, Math.min(82, lc.angleDeg)));
          const coneRadius = Math.max(0.25, Math.tan(halfAngleRad) * coneLen);
          const coneGeom = disposer.trackGeometry(new THREE.ConeGeometry(coneRadius, coneLen, 16, 1, true));
          coneGeom.translate(0, -coneLen * 0.5, 0);
          const coneWire = disposer.trackGeometry(new THREE.WireframeGeometry(coneGeom));
          const coneMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({
              color: lc.color || '#fde68a',
              transparent: true,
              opacity: selectedIds.includes(obj.id) ? 0.92 : 0.6,
            })
          );
          holder.add(new THREE.LineSegments(coneWire, coneMat));

          // Rayo central de dirección
          const rayGeom = disposer.trackGeometry(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(0, 0, 0),
              new THREE.Vector3(0, -coneLen * 1.15, 0),
            ])
          );
          holder.add(new THREE.Line(rayGeom, coneMat));
        } else if (lc.lightType === 'directional') {
          const dir = new THREE.DirectionalLight(lc.color, lc.intensity);
          dir.target.position.set(0, -1, 0);
          holder.add(dir);
          holder.add(dir.target);

          const dirRayGeom = disposer.trackGeometry(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(0, 0, 0),
              new THREE.Vector3(0, -3.2, 0),
              new THREE.Vector3(-0.35, -2.5, 0),
              new THREE.Vector3(0, -3.2, 0),
              new THREE.Vector3(0.35, -2.5, 0),
            ])
          );
          const dirMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: lc.color || '#fde68a' })
          );
          holder.add(new THREE.LineSegments(dirRayGeom, dirMat));
        } else {
          const pt = new THREE.PointLight(lc.color, lc.intensity, lc.distance, lc.decay);
          holder.add(pt);
        }

        const bulbGeom = disposer.trackGeometry(new THREE.OctahedronGeometry(0.32, 0));
        const bulbMat = disposer.trackMaterial(
          new THREE.MeshBasicMaterial({ color: lc.color, wireframe: true })
        );
        holder.add(new THREE.Mesh(bulbGeom, bulbMat));

        if (highlightedIdSet.has(obj.id)) {
          const selBox = disposer.trackGeometry(new THREE.BoxGeometry(0.85, 0.85, 0.85));
          const selEdges = disposer.trackGeometry(new THREE.EdgesGeometry(selBox));
          const selMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: selectionHighlightColor })
          );
          holder.add(new THREE.LineSegments(selEdges, selMat));
        }

        objectsRoot.add(holder);
        ctx.objectMap.set(obj.id, holder);
        ctx.pickables.push(holder);
      } else if (obj.type === 'camera_3d') {
        const holder = new THREE.Group();
        holder.position.set(t.x, t.y, t.z);
        holder.rotation.set(
          THREE.MathUtils.degToRad(t.rx),
          THREE.MathUtils.degToRad(t.ry),
          THREE.MathUtils.degToRad(t.rz)
        );
        holder.userData = { nexusObjectId: obj.id };

        const camGeom = disposer.trackGeometry(new THREE.ConeGeometry(0.4, 0.75, 4));
        camGeom.rotateX(Math.PI / 2);
        const camMat = disposer.trackMaterial(
          new THREE.MeshBasicMaterial({
            color: obj.camera3d?.isMainCamera ? '#22d3ee' : '#94a3b8',
            wireframe: true,
          })
        );
        holder.add(new THREE.Mesh(camGeom, camMat));
        if (highlightedIdSet.has(obj.id)) {
          const selBox = disposer.trackGeometry(new THREE.BoxGeometry(0.95, 0.95, 1.05));
          const selEdges = disposer.trackGeometry(new THREE.EdgesGeometry(selBox));
          const selMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: selectionHighlightColor })
          );
          holder.add(new THREE.LineSegments(selEdges, selMat));
        }
        objectsRoot.add(holder);
        ctx.objectMap.set(obj.id, holder);
        ctx.pickables.push(holder);
      } else if (obj.type === 'container') {
        const folderGroup = new THREE.Group();
        folderGroup.position.set(t.x, t.y, t.z);
        folderGroup.rotation.set(
          THREE.MathUtils.degToRad(t.rx),
          THREE.MathUtils.degToRad(t.ry),
          THREE.MathUtils.degToRad(t.rz),
          obj.vehicle?.enabled ? 'YXZ' : 'XYZ'
        );
        folderGroup.scale.set(
          safeScaleComponent3D(t.sx),
          safeScaleComponent3D(t.sy),
          safeScaleComponent3D(t.sz)
        );
        folderGroup.userData = { nexusObjectId: obj.id };
        objectsRoot.add(folderGroup);
        ctx.objectMap.set(obj.id, folderGroup);
      }
    }

    // Jerarquía Padre-Hijo 3D real dentro del visor + anclaje visual a BoneSocket en editor
    for (const obj of scene.objects) {
      if (!obj.parentId || obj.parentId === obj.id) continue;
      const childNode = ctx.objectMap.get(obj.id);
      const parentNode = ctx.objectMap.get(obj.parentId);
      if (childNode && parentNode) {
        if (obj.boneSocket?.boneName) {
          const foundBone = findBoneObjectInRoot(parentNode, obj.boneSocket.boneName);
          if (foundBone) {
            const compGroup = attachChildToBoneCompensated(
              parentNode,
              foundBone,
              childNode,
              obj.transform3d ?? DEFAULT_T3D,
              obj.boneSocket
            );
            if (highlightedIdSet.has(obj.id)) {
              const anchorGeo = disposer.trackGeometry(new THREE.SphereGeometry(0.05, 10, 8));
              const anchorMat = disposer.trackMaterial(
                new THREE.MeshBasicMaterial({ color: '#22d3ee', depthTest: false })
              );
              const anchorMarker = new THREE.Mesh(anchorGeo, anchorMat);
              compGroup.add(anchorMarker);
            }
            continue;
          }
        }
        parentNode.add(childNode);
      }
    }

    // Actualizar matrices mundiales tras armar jerarquía antes de crear SoftBody/SkeletonHelpers y colisionadores
    objectsRoot.updateMatrixWorld(true);
    for (const skelRoot of pendingSkeletonHelpers) {
      const skelHelper = new THREE.SkeletonHelper(skelRoot);
      disposer.trackGeometry(skelHelper.geometry);
      disposer.trackMaterial(skelHelper.material);
      collidersRoot.add(skelHelper);
    }

    // Vincular simulación Soft-Body directamente sobre la malla real (primitiva, GLB o contenedor)
    const sbWorldPos = new THREE.Vector3();
    const sbWorldQuat = new THREE.Quaternion();
    const sbWorldEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const sbRigidMat = new THREE.Matrix4();
    const sbUnitScale = new THREE.Vector3(1, 1, 1);
    for (const obj of scene.objects) {
      if (!obj.visible || !obj.softBody?.enabled) continue;
      if (obj.type !== 'mesh_3d' && obj.type !== 'container') continue;
      const ownerNode = ctx.objectMap.get(obj.id);
      if (!ownerNode) continue;

      let hasMeshChild = false;
      ownerNode.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) hasMeshChild = true;
      });
      if (!hasMeshChild) {
        const isCloth = obj.softBody.kind === 'cloth' || obj.softBody.kind === 'gel';
        const fbGeo = disposer.trackGeometry(
          isCloth
            ? new THREE.PlaneGeometry(Math.max(1, obj.softBody.length || 4), Math.max(1, (obj.softBody.length || 4) * 0.75), 1, 1)
            : new THREE.CylinderGeometry(obj.softBody.radius ?? 0.1, obj.softBody.radius ?? 0.1, Math.max(1, obj.softBody.length || 4), 10, 1)
        );
        const fbMat = disposer.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: obj.softBody.color || '#d97706',
            roughness: 0.65,
            side: isCloth ? THREE.DoubleSide : THREE.FrontSide,
          })
        );
        ownerNode.add(new THREE.Mesh(fbGeo, fbMat));
      }

      if (obj.softBody.textureAssetId && (obj.type === 'container' || !obj.mesh3d?.textureAssetId)) {
        const sbTex = resolveTexture(obj.softBody.textureAssetId, true);
        if (sbTex) {
          ownerNode.traverse((ch) => {
            const m = ch as THREE.Mesh;
            if (!m.isMesh || !m.material) return;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mm of mats) {
              const sm = mm as THREE.MeshStandardMaterial;
              if ('map' in sm) {
                sm.map = sbTex;
                sm.color.set('#ffffff');
                sm.needsUpdate = true;
              }
            }
          });
        }
      }

      const bounds = measureRootSoftBodyBounds(ownerNode);
      ownerNode.getWorldPosition(sbWorldPos);
      ownerNode.getWorldQuaternion(sbWorldQuat);
      sbWorldEuler.setFromQuaternion(sbWorldQuat, 'YXZ');
      sbRigidMat.compose(sbWorldPos, sbWorldQuat, sbUnitScale);

      const sb = createSoftBodySimulation(obj.softBody, sbWorldPos.x, sbWorldPos.y, sbWorldPos.z, bounds);
      syncSoftBodyPinnedOrigin(
        sb,
        sbWorldPos.x,
        sbWorldPos.y,
        sbWorldPos.z,
        THREE.MathUtils.radToDeg(sbWorldEuler.y),
        sbRigidMat.elements
      );
      for (let wi = 0; wi < 14; wi++) {
        stepSoftBodySimulation(sb, 0.016, (wx, wz) => groundHeightAt(scene, wx, wz));
      }

      const deformer = bindObjectToSoftBodyDeformer(ownerNode, sb, obj.softBody, bounds, {
        showSkeletonHelper: Boolean(obj.softBody.useDynamicSkeleton),
        showAnchorMarkers: highlightedIdSet.has(obj.id),
      });
      syncObjectToSoftBodyDeformer(deformer, sb);

      if (deformer.skeletonRoot) objectsRoot.add(deformer.skeletonRoot);
      if (deformer.skeletonHelper) objectsRoot.add(deformer.skeletonHelper);
      if (deformer.anchorMarkersGroup) objectsRoot.add(deformer.anchorMarkersGroup);

      ctx.clothPreviewSims.push({ deformer, sim: sb });
    }

    // Visualización de colisionadores 3D inteligentes (`mesh_exact`) y estándar (`box`/`sphere`/`capsule`)
    let colliderEditProxy: THREE.Object3D | null = null;
    if (showColliders) {
      const sceneObjMap = buildObjectMap(scene.objects);
      for (const obj of scene.objects) {
        if (!obj.visible || (obj.type !== 'mesh_3d' && !(obj.type === 'container' && obj.physics3d?.enabled)) || obj.physics3d?.enabled === false) continue;
        const localT = obj.transform3d ?? DEFAULT_T3D;
        const t = obj.parentId ? getWorldTransform3D(obj, sceneObjMap) : localT;
        const shape = obj.physics3d?.shape ?? 'box';
        const isExactShape =
          shape === 'mesh_exact' ||
          obj.mesh3d?.shape === 'arch' ||
          obj.mesh3d?.shape === 'stairs';
        if (isExactShape) {
          let tri = buildWorldTrimeshData({ ...obj, transform3d: t });
          if (!tri && obj.mesh3d?.shape === 'glb') {
            const grp = ctx.objectMap.get(obj.id);
            if (grp) {
              grp.updateWorldMatrix(true, true);
              tri = extractWorldTrimeshFromObject3D(grp);
            }
          }
          if (tri && tri.triangles.length >= 9) {
            const wireGeom = disposer.trackGeometry(new THREE.BufferGeometry());
            wireGeom.setAttribute('position', new THREE.BufferAttribute(tri.triangles, 3));
            const wireMat = disposer.trackMaterial(
              new THREE.MeshBasicMaterial({
                color: '#06b6d4',
                wireframe: true,
                transparent: true,
                opacity: 0.72,
              })
            );
            collidersRoot.add(new THREE.Mesh(wireGeom, wireMat));
          }
        } else {
          const he = obj.physics3d?.halfExtents ?? {
            x: Math.max(0.2, Math.abs(t.sx) * 0.5),
            y: Math.max(0.1, Math.abs(t.sy) * 0.5),
            z: Math.max(0.2, Math.abs(t.sz) * 0.5),
          };
          const radSph = obj.physics3d?.radius ?? Math.max(he.x, he.y, he.z);
          const capRad = Math.max(0.04, Math.min(he.x, he.z));
          const colGeom = disposer.trackGeometry(
            shape === 'sphere'
              ? new THREE.SphereGeometry(radSph, 12, 8)
              : shape === 'capsule'
                ? new THREE.CapsuleGeometry(capRad, Math.max(0.01, he.y * 2 - capRad * 2), 6, 12)
                : new THREE.BoxGeometry(he.x * 2, he.y * 2, he.z * 2)
          );
          const colEdges = disposer.trackGeometry(new THREE.EdgesGeometry(colGeom));
          const colMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({
              color: obj.physics3d?.isTrigger ? '#f59e0b' : '#22c55e',
            })
          );
          const wire = new THREE.LineSegments(colEdges, colMat);
          const objQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              THREE.MathUtils.degToRad(t.rx),
              THREE.MathUtils.degToRad(t.ry),
              THREE.MathUtils.degToRad(t.rz),
              obj.vehicle?.enabled ? 'YXZ' : 'XYZ'
            )
          );
          const off = obj.physics3d?.offset ?? { x: 0, y: 0, z: 0 };
          const worldOff = new THREE.Vector3(off.x, off.y, off.z).applyQuaternion(objQuat);
          wire.position.set(t.x + worldOff.x, t.y + worldOff.y, t.z + worldOff.z);
          wire.quaternion.copy(objQuat);
          collidersRoot.add(wire);

          if (editColliderZone && selectedIds.length === 1 && selectedIds[0] === obj.id) {
            const proxy = new THREE.Group();
            proxy.position.copy(wire.position);
            proxy.quaternion.copy(objQuat);
            proxy.scale.set(1, 1, 1);
            proxy.userData = {
              nexusColliderTargetId: obj.id,
              objPos: [t.x, t.y, t.z],
              objQuat: [objQuat.x, objQuat.y, objQuat.z, objQuat.w],
              initHe: [he.x, he.y, he.z],
              initRadius: radSph,
            };
            collidersRoot.add(proxy);
            colliderEditProxy = proxy;
          }
        }
      }
    }

    // Visualización de Cono de Visión IA 3D en el editor
    for (const obj of scene.objects) {
      if (!obj.visible) continue;
      const aiComp = obj.components.find(
        (c) => c.enabled && (c.type === 'chase_player' || c.type === 'ai.enemy_chaser')
      );
      const hasAi = Boolean(obj.aiAgent?.enabled || aiComp);
      if (!hasAi) continue;
      const isSelected = selectedIds.includes(obj.id);
      if (!isSelected && obj.aiAgent?.showVisionCone === false && !showColliders) continue;
      const t = obj.transform3d ?? DEFAULT_T3D;
      const fovDeg = Math.max(
        15,
        Math.min(360, Number(obj.aiAgent?.visionFovDeg ?? aiComp?.config?.visionFovDeg ?? 110))
      );
      const range = Math.max(
        2,
        Math.min(120, Number(obj.aiAgent?.visionRange ?? aiComp?.config?.visionRange ?? aiComp?.config?.detectRadius ?? 24))
      );
      const halfRad = THREE.MathUtils.degToRad(fovDeg * 0.5);
      const pts: THREE.Vector3[] = [];
      const steps = fovDeg >= 355 ? 24 : 12;
      for (let i = 0; i <= steps; i++) {
        const a = -halfRad + (i / steps) * (halfRad * 2);
        const px = Math.sin(a) * range;
        const pz = Math.cos(a) * range;
        if (i === 0 && fovDeg < 355) {
          pts.push(new THREE.Vector3(0, 0, 0), new THREE.Vector3(px, 0, pz));
        }
        if (i < steps) {
          const na = -halfRad + ((i + 1) / steps) * (halfRad * 2);
          pts.push(
            new THREE.Vector3(px, 0, pz),
            new THREE.Vector3(Math.sin(na) * range, 0, Math.cos(na) * range)
          );
        }
        if (i === steps && fovDeg < 355) {
          pts.push(new THREE.Vector3(0, 0, 0), new THREE.Vector3(px, 0, pz));
        }
      }
      const coneGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(pts));
      const coneMat = disposer.trackMaterial(
        new THREE.LineBasicMaterial({
          color: isSelected ? '#f59e0b' : '#d97706',
          transparent: true,
          opacity: isSelected ? 0.92 : 0.45,
        })
      );
      const coneWire = new THREE.LineSegments(coneGeo, coneMat);
      coneWire.position.set(t.x, t.y + 0.12, t.z);
      coneWire.rotation.set(0, THREE.MathUtils.degToRad(t.ry), 0);
      collidersRoot.add(coneWire);
    }

    // Depurador Visual de Físicas (Gizmos): malla alámbrica de tamaño de rueda, amortiguadores, pontones y vectores
    {
      const sphGeo = disposer.trackGeometry(new THREE.SphereGeometry(0.14, 10, 8));
      for (const obj of scene.objects) {
        if (!obj.visible || !obj.vehicle?.enabled) continue;
        const vCfg = obj.vehicle;
        const partSet = new Set(
          [
            obj.id,
            vCfg.parts?.wheelFL,
            vCfg.parts?.wheelFR,
            vCfg.parts?.wheelRL,
            vCfg.parts?.wheelRR,
            vCfg.parts?.propellerId,
            vCfg.parts?.cameraId,
          ].filter(Boolean) as string[]
        );
        const isVehOrPartSelected =
          selectedIds.some((sid) => partSet.has(sid)) ||
          scene.objects.some((ch) => ch.parentId === obj.id && selectedIds.includes(ch.id));
        if (!showPhysicsGizmos && !isVehOrPartSelected) continue;

        const t = obj.transform3d ?? DEFAULT_T3D;
        const kind = vCfg.vehicleKind ?? 'car';
        const q = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            THREE.MathUtils.degToRad(t.rx),
            THREE.MathUtils.degToRad(t.ry),
            THREE.MathUtils.degToRad(t.rz),
            'YXZ'
          )
        );
        const pos = new THREE.Vector3(t.x, t.y, t.z);

        if (showPhysicsGizmos) {
          // Vector dirección hacia adelante (+Z local) con punta de flecha
          const fwdDir = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
          const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(q).normalize();
          const arrowStart = pos.clone().add(new THREE.Vector3(0, 0.28, 0));
          const arrowTip = arrowStart.clone().addScaledVector(fwdDir, 3.6);
          const arrowWingL = arrowTip.clone().addScaledVector(fwdDir, -0.55).addScaledVector(rightDir, -0.38);
          const arrowWingR = arrowTip.clone().addScaledVector(fwdDir, -0.55).addScaledVector(rightDir, 0.38);
          const arrowPts = [arrowStart, arrowTip, arrowTip, arrowWingL, arrowTip, arrowWingR];
          const arrowGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(arrowPts));
          const arrowMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: '#facc15', depthTest: false, transparent: true, opacity: 0.96 })
          );
          const arrowLine = new THREE.LineSegments(arrowGeo, arrowMat);
          arrowLine.renderOrder = 998;
          collidersRoot.add(arrowLine);
        }

        if (kind === 'car' || kind === 'moto') {
          const hw = kind === 'moto' ? 0 : (vCfg.trackWidth || 1.92) * 0.5;
          const hl = (vCfg.wheelBase || 2.5) * 0.5;
          const rest = Math.max(0.2, vCfg.suspensionRestLen || 0.65);
          const wheelR = Math.max(0.18, vCfg.wheelRadius || 0.42);
          const wheelW = Math.max(0.12, vCfg.wheelWidth ?? (kind === 'moto' ? 0.22 : 0.3));
          const partIds = [vCfg.parts?.wheelFL, vCfg.parts?.wheelFR, vCfg.parts?.wheelRL, vCfg.parts?.wheelRR];
          const defaultOffsets =
            kind === 'moto'
              ? [new THREE.Vector3(0, -(rest * 0.85), hl), new THREE.Vector3(0, -(rest * 0.85), -hl)]
              : [
                  new THREE.Vector3(-hw, -(rest * 0.85), hl),
                  new THREE.Vector3(hw, -(rest * 0.85), hl),
                  new THREE.Vector3(-hw, -(rest * 0.85), -hl),
                  new THREE.Vector3(hw, -(rest * 0.85), -hl),
                ];
          const wheelOffsets = defaultOffsets.map((defOff, wi) => {
            const pid = kind === 'moto' ? (wi === 0 ? partIds[0] : partIds[2]) : partIds[wi];
            const pObj = pid ? scene.objects.find((cand) => cand.id === pid) : undefined;
            if (pObj?.transform3d) {
              return new THREE.Vector3(pObj.transform3d.x, pObj.transform3d.y, pObj.transform3d.z);
            }
            return defOff;
          });

          const wheelCylGeo = disposer.trackGeometry(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18));
          wheelCylGeo.rotateZ(Math.PI / 2);
          const wheelEdgesGeo = disposer.trackGeometry(new THREE.EdgesGeometry(wheelCylGeo, 12));
          const wheelWireMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: '#22d3ee', depthTest: false, transparent: true, opacity: 0.96 })
          );
          const contactRingGeo = disposer.trackGeometry(new THREE.RingGeometry(wheelR * 0.35, wheelR * 0.52, 16));
          contactRingGeo.rotateX(-Math.PI / 2);
          const contactMat = disposer.trackMaterial(
            new THREE.MeshBasicMaterial({ color: '#34d399', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.85 })
          );

          const suspPts: THREE.Vector3[] = [];
          for (const wo of wheelOffsets) {
            const topW = new THREE.Vector3(wo.x, 0, wo.z).applyQuaternion(q).add(pos);
            const hubW = wo.clone().applyQuaternion(q).add(pos);
            const botW = wo.clone().add(new THREE.Vector3(0, -wheelR, 0)).applyQuaternion(q).add(pos);
            suspPts.push(topW, hubW);

            const wheelCage = new THREE.LineSegments(wheelEdgesGeo, wheelWireMat);
            wheelCage.position.copy(hubW);
            wheelCage.quaternion.copy(q);
            wheelCage.renderOrder = 999;
            collidersRoot.add(wheelCage);

            const ringMesh = new THREE.Mesh(contactRingGeo, contactMat);
            ringMesh.position.copy(botW);
            ringMesh.quaternion.copy(q);
            ringMesh.renderOrder = 998;
            collidersRoot.add(ringMesh);
          }
          const suspGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(suspPts));
          const suspMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: '#34d399', depthTest: false, transparent: true, opacity: 0.95 })
          );
          const suspLines = new THREE.LineSegments(suspGeo, suspMat);
          suspLines.renderOrder = 998;
          collidersRoot.add(suspLines);
        } else if (showPhysicsGizmos && kind === 'boat') {
          const pontoons = getBoatPontoonLocalOffsets(vCfg.boatSize ?? 'speedboat', vCfg.trackWidth, vCfg.wheelBase);
          const pMat = disposer.trackMaterial(
            new THREE.MeshBasicMaterial({ color: '#38bdf8', depthTest: false, transparent: true, opacity: 0.95 })
          );
          for (const pOff of pontoons) {
            const wp = new THREE.Vector3(pOff.ox, -0.25, pOff.oz).applyQuaternion(q).add(pos);
            const pm = new THREE.Mesh(sphGeo, pMat);
            pm.position.copy(wp);
            pm.renderOrder = 998;
            collidersRoot.add(pm);
          }
          const linkedWater =
            scene.objects.find((o) => o.id === vCfg.waterObjectId) ??
            scene.objects.find((o) => o.type === 'mesh_3d' && o.mesh3d?.shape === 'water');
          if (linkedWater) {
            const wt = linkedWater.transform3d ?? DEFAULT_T3D;
            const planeWireGeo = disposer.trackGeometry(
              new THREE.EdgesGeometry(new THREE.BoxGeometry(5.5, 0.04, 5.5))
            );
            const planeWireMat = disposer.trackMaterial(
              new THREE.LineBasicMaterial({ color: '#0ea5e9', depthTest: false, transparent: true, opacity: 0.9 })
            );
            const pw = new THREE.LineSegments(planeWireGeo, planeWireMat);
            pw.position.set(pos.x, wt.y, pos.z);
            pw.renderOrder = 998;
            collidersRoot.add(pw);
          }
        } else if (kind === 'spaceship' && vCfg.localGravityBox?.enabled) {
          const gb = vCfg.localGravityBox;
          const gbGeo = disposer.trackGeometry(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(gb.sx, gb.sy, gb.sz))
          );
          const gbMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({ color: '#c084fc', depthTest: false, transparent: true, opacity: 0.92 })
          );
          const gbWire = new THREE.LineSegments(gbGeo, gbMat);
          gbWire.position.copy(pos);
          gbWire.quaternion.copy(q);
          gbWire.renderOrder = 998;
          collidersRoot.add(gbWire);
        }
      }
    }

    // Gizmo visual en escena para orientación y separación de Huellas 2.0 en objetos seleccionados
    for (const obj of scene.objects) {
      if (!obj.visible || !obj.footprintTrail?.enabled || !selectedIds.includes(obj.id)) continue;
      const node = ctx.objectMap.get(obj.id);
      if (!node) continue;
      const fp = obj.footprintTrail;
      const t = obj.transform3d ?? DEFAULT_T3D;
      const box = computeBox3WithoutSkeletonHelpers(node);
      const cx = (box.min.x + box.max.x) * 0.5 || t.x;
      const cz = (box.min.z + box.max.z) * 0.5 || t.z;
      const baseY = (Number.isFinite(box.min.y) ? box.min.y : t.y) + 0.04;

      const fpMode = fp.mode ?? 'biped';
      const headRad = THREE.MathUtils.degToRad(t.ry);
      const decalRad = THREE.MathUtils.degToRad(t.ry + (fp.yawOffsetDeg ?? 0));
      const arrowLen = Math.max(0.85, (fp.size ?? 0.42) * 2.2);
      const dFx = Math.sin(decalRad);
      const dFz = Math.cos(decalRad);
      const dRx = Math.cos(decalRad);
      const dRz = -Math.sin(decalRad);
      const tipX = cx + dFx * arrowLen;
      const tipZ = cz + dFz * arrowLen;
      const headBack = 0.24;
      const arrowPts = [
        new THREE.Vector3(cx, baseY, cz),
        new THREE.Vector3(tipX, baseY, tipZ),
        new THREE.Vector3(tipX, baseY, tipZ),
        new THREE.Vector3(tipX - dFx * headBack + dRx * 0.14, baseY, tipZ - dFz * headBack + dRz * 0.14),
        new THREE.Vector3(tipX, baseY, tipZ),
        new THREE.Vector3(tipX - dFx * headBack - dRx * 0.14, baseY, tipZ - dFz * headBack - dRz * 0.14),
      ];
      const arrowGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(arrowPts));
      const arrowMat = disposer.trackMaterial(
        new THREE.LineBasicMaterial({ color: '#38bdf8', depthTest: false, transparent: true, opacity: 0.95 })
      );
      const arrowLine = new THREE.LineSegments(arrowGeo, arrowMat);
      arrowLine.renderOrder = 999;
      collidersRoot.add(arrowLine);

      const stanceW = Math.max(
        0.05,
        fp.stanceWidth ?? (fpMode === 'vehicle' ? 1.55 : fpMode === 'quadruped' ? 0.56 : 0.36)
      );
      const wheelB = Math.max(0.2, fp.wheelBase ?? (fpMode === 'vehicle' ? 2.3 : 1.25));
      const halfW = stanceW * 0.5;
      const halfB = wheelB * 0.5;
      const hFx = Math.sin(headRad);
      const hFz = Math.cos(headRad);
      const hRx = Math.cos(headRad);
      const hRz = -Math.sin(headRad);
      const padOffsets: Array<[number, number]> =
        fpMode === 'vehicle'
          ? stanceW <= 0.16
            ? [[0, halfB], [0, -halfB]]
            : [[-halfW, halfB], [halfW, halfB], [-halfW, -halfB], [halfW, -halfB]]
          : fpMode === 'quadruped'
            ? [[-halfW, halfB], [halfW, halfB], [-halfW, -halfB], [halfW, -halfB]]
            : [[-halfW, 0], [halfW, 0]];
      const padSz = Math.max(0.14, fp.size ?? 0.42);
      const padGeo = disposer.trackGeometry(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(padSz * 0.72, 0.02, padSz * 1.15))
      );
      const padMat = disposer.trackMaterial(
        new THREE.LineBasicMaterial({ color: '#7dd3fc', depthTest: false, transparent: true, opacity: 0.85 })
      );
      for (const [lat, fwd] of padOffsets) {
        const pm = new THREE.LineSegments(padGeo, padMat);
        pm.position.set(cx + hRx * lat + hFx * fwd, baseY, cz + hRz * lat + hFz * fwd);
        pm.rotation.set(0, decalRad, 0);
        pm.renderOrder = 998;
        collidersRoot.add(pm);
      }
    }

    // Visualización de Curvas Splines 3D en el editor
    const splines = scene.splines3d ?? [];
    if (splines.length > 0) {
      const ptGeo = disposer.trackGeometry(new THREE.SphereGeometry(0.22, 10, 8));
      for (const sp of splines) {
        const isActiveSp = sp.id === activeSplineId || brushMode === 'spline_draw';
        const ptMat = disposer.trackMaterial(
          new THREE.MeshBasicMaterial({ color: isActiveSp ? '#f59e0b' : '#94a3b8' })
        );
        for (const p of sp.points) {
          const dot = new THREE.Mesh(ptGeo, ptMat);
          dot.position.set(p.x, p.y + 0.12, p.z);
          collidersRoot.add(dot);
        }
        if (sp.points.length >= 2) {
          const sampled = resampleSpline3D(sp.points, sp.closed, 0.65);
          const linePts = sampled.map((s) => new THREE.Vector3(s.x, s.y + 0.15, s.z));
          const curveGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(linePts));
          const curveMat = disposer.trackMaterial(
            new THREE.LineBasicMaterial({
              color: isActiveSp ? '#fbbf24' : '#38bdf8',
              transparent: true,
              opacity: isActiveSp ? 0.95 : 0.65,
            })
          );
          collidersRoot.add(new THREE.Line(curveGeo, curveMat));
        }
      }
    }

    // Visualización de Pistas del Secuenciador (Carruseles orbitales + Rieles de cámara 3D)
    const seqs = scene.sequences ?? [];
    if (seqs.length > 0) {
      const resolveObjWorld3D = (id: string) => {
        const found = scene.objects.find((o) => o.id === id);
        if (!found) return null;
        return found.transform3d
          ? { x: found.transform3d.x, y: found.transform3d.y, z: found.transform3d.z }
          : { x: 0, y: 0, z: 0 };
      };
      const nodeGeo = disposer.trackGeometry(new THREE.SphereGeometry(0.24, 10, 8));
      for (const seq of seqs) {
        for (const tr of seq.tracks) {
          if (!tr.enabled || tr.muted) continue;
          if (tr.kind === 'camera_carousel' && tr.carousel) {
            const pts: THREE.Vector3[] = [];
            const steps = 40;
            for (let si = 0; si <= steps; si++) {
              const p = evaluateCameraCarouselPose(tr.carousel, si / steps, resolveObjWorld3D);
              pts.push(new THREE.Vector3(p.posX, p.posY, p.posZ));
            }
            const cGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(pts));
            const cMat = disposer.trackMaterial(
              new THREE.LineBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.85 })
            );
            collidersRoot.add(new THREE.Line(cGeo, cMat));
            const startP = pts[0];
            if (startP) {
              const marker = new THREE.Mesh(
                nodeGeo,
                disposer.trackMaterial(new THREE.MeshBasicMaterial({ color: '#06b6d4' }))
              );
              marker.position.copy(startP);
              collidersRoot.add(marker);
            }
          } else if (tr.kind === 'camera_rail' && tr.rail) {
            const pts: THREE.Vector3[] = [];
            const steps = 36;
            for (let si = 0; si <= steps; si++) {
              const p = evaluateCameraRailPose(tr.rail, scene.splines3d, si / steps, resolveObjWorld3D);
              pts.push(new THREE.Vector3(p.posX, p.posY, p.posZ));
            }
            if (pts.length >= 2) {
              const rGeo = disposer.trackGeometry(new THREE.BufferGeometry().setFromPoints(pts));
              const rMat = disposer.trackMaterial(
                new THREE.LineBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0.9 })
              );
              collidersRoot.add(new THREE.Line(rGeo, rMat));
            }
            for (const rp of tr.rail.points ?? []) {
              const node = new THREE.Mesh(
                nodeGeo,
                disposer.trackMaterial(new THREE.MeshBasicMaterial({ color: '#f472b6' }))
              );
              node.position.set(rp.x, rp.y, rp.z);
              collidersRoot.add(node);
            }
          }
        }
      }
    }

    // Visualización de NavMesh mediante un único InstancedMesh
    if (showNavMesh && scene.navMesh) {
      const nav = scene.navMesh;
      let count = 0;
      for (let i = 0; i < nav.walkable.length; i++) {
        if (nav.walkable[i] === 1) count++;
      }
      if (count > 0) {
        const cellGeom = disposer.trackGeometry(
          new THREE.PlaneGeometry(nav.cellSize * 0.86, nav.cellSize * 0.86)
        );
        cellGeom.rotateX(-Math.PI / 2);
        const cellMat = disposer.trackMaterial(
          new THREE.MeshBasicMaterial({
            color: '#06b6d4',
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          })
        );
        const inst = new THREE.InstancedMesh(cellGeom, cellMat, count);
        let idx = 0;
        _scale.set(1, 1, 1);
        _quat.identity();
        for (let r = 0; r < nav.rows; r++) {
          for (let c = 0; c < nav.cols; c++) {
            const cellIdx = r * nav.cols + c;
            if (nav.walkable[cellIdx] !== 1) continue;
            _vec3.set(
              nav.originX + (c + 0.5) * nav.cellSize,
              (nav.heights[cellIdx] ?? 0) + 0.03,
              nav.originZ + (r + 0.5) * nav.cellSize
            );
            _mat4.compose(_vec3, _quat, _scale);
            inst.setMatrixAt(idx++, _mat4);
          }
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        threeScene.add(inst);
        ctx.navMeshVisual = inst;
      }
    }

    // Adjuntar gizmo TransformControls (único o pivote mediano multi-objeto estilo Blender) o Handles "Por Caras"
    const effectiveTargetIds = resolveMultiTransformTargetIds(scene.objects, selectedIds);
    if (brushMode === 'gizmo') {
      if (effectiveTargetIds.length === 1) {
        const primary = scene.objects.find((o) => o.id === effectiveTargetIds[0]);
        const obj3d = primary && !primary.locked ? ctx.objectMap.get(primary.id) : undefined;
        if (colliderEditProxy) {
          transformControls.attach(colliderEditProxy);
        } else if (
          primary &&
          obj3d &&
          activeTool === 'scale' &&
          faceScaleEnabled &&
          primary.type === 'mesh_3d' &&
          primary.mesh3d?.shape !== 'terrain' &&
          primary.mesh3d?.shape !== 'water' &&
          primary.mesh3d?.shape !== 'grass_field'
        ) {
          // Ocultar TransformControls genérico y dibujar los 6 tiradores por cara (+X/-X/+Y/-Y/+Z/-Z)
          const t = primary.transform3d ?? DEFAULT_T3D;
          const lb = computeLocalVisualBounds(obj3d, primary);
          const halfLocalX = Math.max(0.1, (lb.max.x - lb.min.x) * 0.5);
          const halfLocalY = Math.max(0.1, (lb.max.y - lb.min.y) * 0.5);
          const halfLocalZ = Math.max(0.1, (lb.max.z - lb.min.z) * 0.5);
          const localCenter = new THREE.Vector3(
            (lb.min.x + lb.max.x) * 0.5,
            (lb.min.y + lb.max.y) * 0.5,
            (lb.min.z + lb.max.z) * 0.5
          );
          const objQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              THREE.MathUtils.degToRad(t.rx),
              THREE.MathUtils.degToRad(t.ry),
              THREE.MathUtils.degToRad(t.rz)
            )
          );
          const objPos = new THREE.Vector3(t.x, t.y, t.z);
          const faces: Array<{
            axis: 'x' | 'y' | 'z';
            sign: 1 | -1;
            baseHalf: number;
            localOffset: THREE.Vector3;
            color: string;
          }> = [
            { axis: 'x', sign: 1, baseHalf: halfLocalX, localOffset: new THREE.Vector3(halfLocalX * Math.max(0.05, t.sx), 0, 0), color: '#ef4444' },
            { axis: 'x', sign: -1, baseHalf: halfLocalX, localOffset: new THREE.Vector3(-halfLocalX * Math.max(0.05, t.sx), 0, 0), color: '#ef4444' },
            { axis: 'y', sign: 1, baseHalf: halfLocalY, localOffset: new THREE.Vector3(0, halfLocalY * Math.max(0.05, t.sy), 0), color: '#22c55e' },
            { axis: 'y', sign: -1, baseHalf: halfLocalY, localOffset: new THREE.Vector3(0, -halfLocalY * Math.max(0.05, t.sy), 0), color: '#22c55e' },
            { axis: 'z', sign: 1, baseHalf: halfLocalZ, localOffset: new THREE.Vector3(0, 0, halfLocalZ * Math.max(0.05, t.sz)), color: '#3b82f6' },
            { axis: 'z', sign: -1, baseHalf: halfLocalZ, localOffset: new THREE.Vector3(0, 0, -halfLocalZ * Math.max(0.05, t.sz)), color: '#3b82f6' },
          ];
          const handleGeo = disposer.trackGeometry(new THREE.BoxGeometry(0.24, 0.24, 0.24));
          for (const f of faces) {
            const mat = disposer.trackMaterial(
              new THREE.MeshBasicMaterial({ color: f.color, depthTest: false })
            );
            const mesh = new THREE.Mesh(handleGeo, mat);
            mesh.renderOrder = 999;
            const worldHandlePos = localCenter
              .clone()
              .multiply(new THREE.Vector3(Math.max(0.05, t.sx), Math.max(0.05, t.sy), Math.max(0.05, t.sz)))
              .add(f.localOffset)
              .applyQuaternion(objQuat)
              .add(objPos);
            mesh.position.copy(worldHandlePos);
            mesh.quaternion.copy(objQuat);
            mesh.userData = {
              nexusFaceHandle: {
                objectId: primary.id,
                axis: f.axis,
                sign: f.sign,
                baseHalf: f.baseHalf,
              },
            };
            faceHandlesRoot.add(mesh);
            ctx.facePickables.push(mesh);
          }
        } else if (obj3d) {
          transformControls.attach(obj3d);
        }
      } else if (effectiveTargetIds.length > 1) {
        const snapshot = captureMultiTransformSnapshot(scene.objects, effectiveTargetIds);
        const groupPivot = new THREE.Group();
        groupPivot.position.set(snapshot.centroid.x, snapshot.centroid.y, snapshot.centroid.z);
        groupPivot.quaternion.identity();
        groupPivot.scale.set(1, 1, 1);
        groupPivot.userData = { nexusGroupPivot: { snapshot } };

        const pivotGeo = disposer.trackGeometry(new THREE.OctahedronGeometry(0.28, 0));
        const pivotMat = disposer.trackMaterial(
          new THREE.MeshBasicMaterial({
            color: '#f59e0b',
            wireframe: true,
            depthTest: false,
          })
        );
        const pivotMarker = new THREE.Mesh(pivotGeo, pivotMat);
        pivotMarker.renderOrder = 999;
        groupPivot.add(pivotMarker);

        collidersRoot.add(groupPivot);
        transformControls.attach(groupPivot);
      }
    }

    requestRender();
  }, [scene, selectedIds, assetBlobs, glbLoadRevision, showGrid, showNavMesh, showColliders, showPhysicsGizmos, activeSplineId, editColliderZone, activeTool, faceScaleEnabled, brushMode, paused]);

  // Aplicar modo Alambre (Wireframe) instantáneamente sobre los modelos y terreno sin reconstruir escena
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    const skip = ctx.skyMesh ? new Set<THREE.Object3D>([ctx.skyMesh]) : undefined;
    applyWireframeModeToObjectRoot(ctx.objectsRoot, wireframeMode, skip);
    ctx.requestRender();
  }, [wireframeMode, scene, glbLoadRevision]);

  // Cambiar modo de TransformControls / OrbitControls según herramienta o pincel activo
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    const isPanTool = activeTool === 'pan';
    if (editColliderZone && activeTool === 'rotate') {
      ctx.transformControls.setMode('translate');
    } else {
      ctx.transformControls.setMode(mapToolToTransformMode(activeTool));
    }
    ctx.transformControls.enabled = brushMode === 'gizmo' && !isPanTool;
    ctx.transformControls.getHelper().visible = brushMode === 'gizmo' && !isPanTool;
    ctx.faceHandlesRoot.visible = brushMode === 'gizmo' && !isPanTool;
    if (!isDraggingGizmoRef.current && !faceDragRef.current && !marqueeDragRef.current) {
      ctx.orbit.enabled = true;
    }
    ctx.orbit.mouseButtons.LEFT =
      brushMode === 'gizmo' ? THREE.MOUSE.ROTATE : (null as unknown as THREE.MOUSE);
    ctx.orbit.mouseButtons.RIGHT =
      brushMode === 'gizmo' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    ctx.orbit.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
    ctx.requestRender();
  }, [activeTool, brushMode, editColliderZone]);

  const applyCameraViewPreset = (preset: CameraViewPreset3D) => {
    const ctx = threeRef.current;
    if (!ctx) return;
    const nextPos = computeCameraViewPresetPose(
      preset,
      ctx.orbit.target,
      ctx.camera.position
    );
    ctx.camera.position.set(nextPos.x, nextPos.y, nextPos.z);
    if (preset === 'free') {
      presetViewDirRef.current = null;
      setCameraViewPreset('free');
    } else {
      presetViewDirRef.current = {
        x: nextPos.x - ctx.orbit.target.x,
        y: nextPos.y - ctx.orbit.target.y,
        z: nextPos.z - ctx.orbit.target.z,
      };
      setCameraViewPreset(preset);
    }
    const prevDamp = ctx.orbit.enableDamping;
    ctx.orbit.enableDamping = false;
    ctx.orbit.update();
    ctx.orbit.enableDamping = prevDamp;
    ctx.requestRender();
  };

  const focusOnSelection = () => {
    const ctx = threeRef.current;
    if (!ctx) return;
    const curScene = latestRef.current.scene;
    const curSelected = latestRef.current.selectedIds;
    if (curSelected.length === 0) {
      ctx.camera.position.set(12, 9.5, 13.5);
      ctx.orbit.target.set(0, 0.5, 0);
      ctx.orbit.update();
      ctx.requestRender();
      return;
    }
    const expandIds = new Set<string>();
    for (const id of curSelected) {
      expandIds.add(id);
      for (const d of getDescendantIds(curScene.objects, id)) {
        expandIds.add(d);
      }
    }
    const worldBox = new THREE.Box3();
    const tempBox = new THREE.Box3();
    for (const id of expandIds) {
      const node = ctx.objectMap.get(id);
      if (!node) continue;
      computeBox3WithoutSkeletonHelpers(node, tempBox);
      if (!tempBox.isEmpty()) {
        worldBox.union(tempBox);
      }
    }
    if (worldBox.isEmpty()) {
      const oMap = buildObjectMap(curScene.objects);
      for (const id of curSelected) {
        const obj = oMap.get(id);
        if (!obj) continue;
        const wt = getWorldTransform3D(obj, oMap);
        worldBox.expandByPoint(new THREE.Vector3(wt.x, wt.y, wt.z));
      }
    }
    if (worldBox.isEmpty()) return;
    const pose = computeFocusCameraPose(
      worldBox.min,
      worldBox.max,
      ctx.camera.position,
      ctx.orbit.target,
      ctx.camera.fov
    );
    ctx.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    ctx.orbit.target.set(pose.target.x, pose.target.y, pose.target.z);
    ctx.orbit.update();
    ctx.requestRender();
  };

  const focusRef = useRef(focusOnSelection);
  focusRef.current = focusOnSelection;

  // Atajo rápido estilo Blender: B para Selección por Caja, F para Enfocar objeto, Escape para volver a Gizmo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setBrushMode((m) => (m === 'box_select' ? 'gizmo' : 'box_select'));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        focusRef.current();
      } else if (e.key === 'Escape' && brushMode === 'box_select') {
        setBrushMode('gizmo');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [brushMode]);

  // Encuadrar cámara cuando el usuario pulsa "Ajustar" o "Enfocar"
  useEffect(() => {
    if (fitRequestTick === 0) return;
    if (latestRef.current.selectedIds.length > 0) {
      focusRef.current();
      return;
    }
    const ctx = threeRef.current;
    if (!ctx) return;
    ctx.camera.position.set(12, 9.5, 13.5);
    ctx.orbit.target.set(0, 0.5, 0);
    ctx.orbit.update();
    ctx.requestRender();
  }, [fitRequestTick]);

  useEffect(() => {
    if (!focusRequestTick) return;
    focusRef.current();
  }, [focusRequestTick]);

  // Creador modular rápido 3D
  const handleAddModular = (
    type: GameObjectType,
    shape3d?: Mesh3DShape,
    presetName?: string
  ) => {
    const count = scene.objects.length;
    const isWorldLayer = shape3d === 'plane' || shape3d === 'terrain' || shape3d === 'water' || shape3d === 'grass_field';
    const offset = isWorldLayer ? 0 : ((count % 5) - 2) * 1.4;
    const baseY =
      shape3d === 'terrain' || shape3d === 'grass_field' || shape3d === 'plane'
        ? 0
        : shape3d === 'water'
          ? -0.25
          : type === 'light_3d'
            ? 4
            : type === 'camera_3d'
              ? 2.5
              : groundHeightAt(scene, offset, 0) + (shape3d === 'glb' ? 0.5 : 1.0);
    const created = createGameObject(type, scene.objects, {
      name: presetName,
      shape3d,
      x3d: offset,
      y3d: Number(baseY.toFixed(3)),
      z3d: 0,
    });
    if (presetName === 'Valla') {
      created.tags = ['valla'];
      if (created.mesh3d) created.mesh3d.color = '#92400e';
      if (created.transform3d) {
        created.transform3d.sx = 2.4;
        created.transform3d.sy = 1.1;
        created.transform3d.sz = 0.25;
      }
    }
    onUpdateScene((s) => ({
      ...s,
      objects: [...s.objects, created],
    }));
    onSelectObjects([created.id]);
    setBrushMode('gizmo');
  };

  // Operaciones booleanas CSG reales (Unir / Perforar) preservando orden de selección
  const NON_SOLID_CSG_SHAPES = new Set(['glb', 'terrain', 'water', 'grass_field']);
  const objectsById = new Map(scene.objects.map((o) => [o.id, o]));
  const selectedOrderedObjects = selectedIds
    .map((id) => objectsById.get(id))
    .filter((o): o is GameObjectData => Boolean(o));
  const selectedMeshes = selectedOrderedObjects.filter(
    (o) =>
      o.type === 'mesh_3d' &&
      o.mesh3d &&
      !NON_SOLID_CSG_SHAPES.has(o.mesh3d.shape)
  );
  const selectedNonSolidMeshes = selectedOrderedObjects.filter(
    (o) =>
      o.type !== 'mesh_3d' ||
      !o.mesh3d ||
      NON_SOLID_CSG_SHAPES.has(o.mesh3d.shape)
  );

  const handleRunCsg = (mode: 'union' | 'subtract') => {
    if (selectedNonSolidMeshes.length > 0 && selectedMeshes.length < 2) {
      onNotify?.(
        'info',
        'Solo las mallas sólidas cerradas (Cubo, Esfera, Cilindro, Rampa, Escaleras, Arco o CSG) son compatibles con CSG.'
      );
      return;
    }
    if (selectedMeshes.length < 2) {
      onNotify?.(
        'info',
        'Selecciona 2 o más mallas 3D (usa Shift+clic) para aplicar Unión o Perforación CSG.'
      );
      return;
    }
    try {
      const [baseObj, ...toolObjects] = selectedMeshes;
      const result = performCsgOperation(baseObj, toolObjects, mode, scene.objects);
      const removeSet = new Set(selectedMeshes.map((m) => m.id));
      const newObj = createGameObject('mesh_3d', scene.objects, {
        name: `${baseObj.name}_${mode === 'union' ? 'CSG_Union' : 'CSG_Corte'}`,
        shape3d: 'csg',
        x3d: result.center.x,
        y3d: result.center.y,
        z3d: result.center.z,
      });
      newObj.parentId = null;
      newObj.mesh3d = {
        ...baseObj.mesh3d!,
        shape: 'csg',
        csgGeometryJson: result.geometryJson,
      };
      newObj.transform3d = {
        x: Number(result.center.x.toFixed(3)),
        y: Number(result.center.y.toFixed(3)),
        z: Number(result.center.z.toFixed(3)),
        rx: 0,
        ry: 0,
        rz: 0,
        sx: 1,
        sy: 1,
        sz: 1,
      };
      newObj.physics3d = baseObj.physics3d ? structuredClone(baseObj.physics3d) : undefined;

      onCommitObjectsChange([
        ...scene.objects.filter((o) => !removeSet.has(o.id)),
        newObj,
      ]);
      onSelectObjects([newObj.id]);
      onNotify?.(
        'success',
        `Operación CSG (${mode === 'union' ? 'Unión' : 'Perforación'}) completada (${result.vertexCount} vértices).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error en operación CSG.';
      onNotify?.('error', msg);
    }
  };

  const handleBakeNavMesh = () => {
    const nav = buildNavMeshFromScene(scene, { cellSize: 1.2, maxSlopeDeg: 45 });
    const walkableCells = nav.walkable.reduce((acc, v) => acc + (v === 1 ? 1 : 0), 0);
    onUpdateScene((s) => ({ ...s, navMesh: nav }));
    setShowNavMesh(true);
    onNotify?.(
      'success',
      `Mapa IA (NavMesh) generado: ${walkableCells} celdas transitables (${nav.cols}×${nav.rows}).`
    );
  };

  const activeSpline =
    (scene.splines3d ?? []).find((s) => s.id === activeSplineId) ??
    (scene.splines3d ?? [])[0] ??
    null;

  const ensureTerrainForSpline = (): { objects: GameObjectData[]; terrainObj: GameObjectData } => {
    const existing = scene.objects.find(
      (o) => o.type === 'mesh_3d' && o.mesh3d?.shape === 'terrain'
    );
    if (existing) return { objects: scene.objects, terrainObj: existing };
    const created = createGameObject('mesh_3d', scene.objects, {
      name: 'Terreno_Procedural',
      shape3d: 'terrain',
      x3d: 0,
      y3d: 0,
      z3d: 0,
    });
    return { objects: [...scene.objects, created], terrainObj: created };
  };

  const handleSculptRoadFromSpline = () => {
    if (!activeSpline || activeSpline.points.length < 2) {
      onNotify?.('info', 'Coloca al menos 2 puntos sobre el escenario con la herramienta Spline 3D.');
      return;
    }
    const { objects: baseList, terrainObj } = ensureTerrainForSpline();
    const nextTd = sculptRoadAlongSpline(terrainObj, activeSpline, {
      halfWidth: Math.max(0.9, splineWidth * 0.5),
      roadChannel: 1,
    });
    if (!nextTd) return;
    onUpdateScene((s) => ({
      ...s,
      objects: baseList.map((o) =>
        o.id === terrainObj.id && o.mesh3d
          ? { ...o, mesh3d: { ...o.mesh3d, terrainData: nextTd } }
          : o
      ),
    }));
    onNotify?.('success', `Carretera esculpida y pintada sobre el terreno a lo largo de "${activeSpline.name}".`);
  };

  const handleCarveRiverFromSpline = () => {
    if (!activeSpline || activeSpline.points.length < 2) {
      onNotify?.('info', 'Coloca al menos 2 puntos sobre el escenario con la herramienta Spline 3D.');
      return;
    }
    const { objects: baseList, terrainObj } = ensureTerrainForSpline();
    const res = carveRiverAlongSpline(terrainObj, activeSpline, {
      halfWidth: Math.max(1.2, splineWidth * 0.55),
      depth: 2.2,
    });
    if (!res) return;
    const riverWater = createGameObject('mesh_3d', baseList, {
      name: `Rio_${activeSpline.name}`,
      shape3d: 'water',
      x3d: res.waterTransform.x,
      y3d: res.waterTransform.y,
      z3d: res.waterTransform.z,
    });
    riverWater.mesh3d = {
      ...riverWater.mesh3d!,
      shape: 'water',
      waterConfig: { preset: 'river', ...res.waterConfig },
    };
    onUpdateScene((s) => ({
      ...s,
      objects: [
        ...baseList.map((o) => {
          let nextObj = o;
          if (o.id === terrainObj.id && o.mesh3d) {
            nextObj = { ...o, mesh3d: { ...o.mesh3d, terrainData: res.terrainData } };
          }
          if (nextObj.animStateMachine) {
            const fsmRes = ensureWaterSwimFsmStates(
              nextObj.animStateMachine,
              nextObj.mesh3d?.clipNames ?? [],
              createId
            );
            if (fsmRes.changed) {
              nextObj = { ...nextObj, animStateMachine: fsmRes.config };
            }
          }
          return nextObj;
        }),
        riverWater,
      ],
    }));
    onSelectObjects([riverWater.id]);
    onNotify?.('success', `Cauce excavado y lleno de agua ("${riverWater.name}") creado.`);
  };

  const handleCreateNewSpline = () => {
    const cur = scene.splines3d ?? [];
    const created: SplinePathData = {
      id: createId('spline'),
      name: `Ruta_Spline_${cur.length + 1}`,
      kind: 'road',
      closed: false,
      width: splineWidth,
      points: [],
    };
    setActiveSplineId(created.id);
    onUpdateScene((s) => ({
      ...s,
      splines3d: [...(s.splines3d ?? []), created],
    }));
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`relative flex-1 overflow-hidden bg-[#0e1118] select-none ${
        brushMode === 'box_select' ? 'cursor-crosshair' : ''
      }`}
    >
      {/* Contenedor aislado para WebGLRenderer */}
      <div
        ref={hostRef}
        data-testid="nexus-3d-stage-host"
        data-camera-preset={cameraViewPreset}
        data-wireframe={wireframeMode ? '1' : '0'}
        className="h-full w-full"
      />

      {marqueeRect && (
        <div
          aria-hidden="true"
          data-testid="nexus-3d-marquee"
          className="pointer-events-none absolute z-20 border border-amber-400 bg-amber-400/15"
          style={{
            left: `${marqueeRect.left}px`,
            top: `${marqueeRect.top}px`,
            width: `${marqueeRect.width}px`,
            height: `${marqueeRect.height}px`,
          }}
        />
      )}

      {/* Superposición editable de Interfaces HTML/CSS/JS sobre el 3D */}
      <UIWidgetOverlayLayer
        mode="editor"
        projectMode="3d"
        objects={scene.objects}
        stage={stage}
        viewportWidth={viewportSize.width}
        viewportHeight={viewportSize.height}
        selectedIds={selectedIds}
        variables={initialVarsMap}
        dataTables={dataTables}
        i18n={i18n}
        onSelectObject={(id, additive) => {
          if (additive) {
            onSelectObjects(
              selectedIds.includes(id)
                ? selectedIds.filter((s) => s !== id)
                : [...selectedIds, id]
            );
          } else {
            onSelectObjects([id]);
          }
        }}
        onMoveWidget={(id, nextX, nextY, commit) => {
          const updated = scene.objects.map((o) =>
            o.id === id ? { ...o, transform: { ...o.transform, x: nextX, y: nextY } } : o
          );
          if (commit) onCommitObjectsChange(updated);
          else onPreviewObjectsChange(updated);
        }}
      />

      <DynamicWidgetsOverlayLayer
        mode="editor"
        widgets={scriptPreviewWidgets}
        stage={stage}
        viewportWidth={viewportSize.width}
        viewportHeight={viewportSize.height}
        variables={initialVarsMap}
        dataTables={dataTables}
        i18n={i18n}
      />

      {/* Barra superior compacta del Constructor Modular 3D + CSG + NavMesh (sin backdrop-blur) */}
      <div className="absolute left-3 right-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-[#32384a] bg-[#151822]/95 px-2 py-1 shadow-lg">
          <span className="px-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
            Constructor 3D
          </span>
          {(
            [
              ['box', 'Cubo'],
              ['ramp', 'Rampa'],
              ['stairs', 'Escalera'],
              ['cylinder', 'Cilindro'],
              ['arch', 'Arco'],
              ['plane', 'Plano'],
              ['sphere', 'Esfera'],
            ] as Array<[Mesh3DShape, string]>
          ).map(([shape, label]) => (
            <button
              key={shape}
              type="button"
              onClick={() => handleAddModular('mesh_3d', shape, label)}
              className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-sky-500/60 hover:bg-[#272e40]"
            >
              <Box className="h-3 w-3 text-sky-400" />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleAddModular('mesh_3d', 'terrain', 'Terreno')}
            className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-emerald-200 hover:border-emerald-500/60"
          >
            <Mountain className="h-3 w-3 text-emerald-400" />
            <span>Terreno</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddModular('mesh_3d', 'water', 'Agua')}
            className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-cyan-200 hover:border-cyan-500/60"
          >
            <Droplets className="h-3 w-3 text-cyan-400" />
            <span>Agua</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddModular('mesh_3d', 'grass_field', 'Hierba')}
            className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-lime-200 hover:border-lime-500/60"
          >
            <Sprout className="h-3 w-3 text-lime-400" />
            <span>Hierba</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddModular('mesh_3d', 'box', 'Valla')}
            className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-amber-200 hover:border-amber-500/60"
          >
            <Fence className="h-3 w-3 text-amber-400" />
            <span>Valla</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddModular('light_3d', undefined, 'Luz_3D')}
            className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-amber-200 hover:border-amber-500/60"
          >
            <Lightbulb className="h-3 w-3 text-amber-400" />
            <span>Luz 3D</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddModular('camera_3d', undefined, 'Camara_3D')}
            className="inline-flex items-center gap-1 rounded border border-[#2c3142] bg-[#1e2330] px-2 py-1 text-[11px] font-medium text-cyan-200 hover:border-cyan-500/60"
          >
            <Camera className="h-3 w-3 text-cyan-400" />
            <span>Cámara 3D</span>
          </button>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-[#32384a] bg-[#151822]/95 px-2 py-1 shadow-lg">
          {onGroupSelected && (
            <button
              type="button"
              onClick={() => onGroupSelected(selectedIds)}
              disabled={selectedIds.length < 2}
              title="Agrupar selección en carpeta 3D (Ctrl+G)"
              className="inline-flex items-center gap-1 rounded bg-amber-600/85 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
            >
              <FolderPlus className="h-3 w-3" />
              <span>Agrupar</span>
            </button>
          )}
          {onUngroupFolder &&
            selectedIds.length === 1 &&
            scene.objects.find((o) => o.id === selectedIds[0])?.type === 'container' && (
              <button
                type="button"
                onClick={() => onUngroupFolder(selectedIds[0])}
                title="Desagrupar carpeta manteniendo posición 3D (Ctrl+Shift+G)"
                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <Ungroup className="h-3 w-3" />
                <span>Desagrupar</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => handleRunCsg('union')}
            disabled={selectedIds.length < 2}
            title="Unir las mallas 3D seleccionadas (Shift+clic)"
            className="inline-flex items-center gap-1 rounded bg-indigo-600/85 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            <Combine className="h-3 w-3" />
            <span>Unir CSG</span>
          </button>
          <button
            type="button"
            onClick={() => handleRunCsg('subtract')}
            disabled={selectedIds.length < 2}
            title="Perforar la 1ª malla usando las siguientes seleccionadas"
            className="inline-flex items-center gap-1 rounded bg-rose-600/85 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
          >
            <Scissors className="h-3 w-3" />
            <span>Perforar CSG</span>
          </button>
          <span className="mx-0.5 h-4 w-px bg-[#303647]" aria-hidden="true" />
          <button
            type="button"
            onClick={handleBakeNavMesh}
            title={
              scene.navMesh
                ? 'Recalcula las zonas transitables tras añadir obstáculos, rampas o terreno nuevo'
                : 'Genera el primer Mapa IA (NavMesh) para navegación de enemigos'
            }
            className="inline-flex items-center gap-1 rounded bg-cyan-600/85 px-2 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
          >
            <Compass className="h-3 w-3" />
            <span>{scene.navMesh ? 'Actualizar Mapa IA' : 'Crear Mapa IA'}</span>
          </button>
        </div>
      </div>

      {/* Barra inferior compacta de Gizmo, Selección por Caja, Pinceles de Terreno/Scatter/Valla, Rejilla y NavMesh */}
      <div className="absolute bottom-3 left-3 right-3 z-30 flex flex-wrap items-center gap-1 rounded-md border border-[#32384a] bg-[#151822]/95 px-2 py-1 shadow-lg">
        {(
          [
            ['move', 'Mover (W)', Move],
            ['rotate', 'Rotar (E)', RotateCw],
            ['scale', 'Escalar (S)', Maximize2],
          ] as const
        ).map(([toolId, label, Icon]) => (
          <button
            key={toolId}
            type="button"
            onClick={() => {
              setBrushMode('gizmo');
              onSelectTool(toolId);
            }}
            title={label}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              brushMode === 'gizmo' && (activeTool === toolId || (activeTool === 'select' && toolId === 'move'))
                ? 'bg-blue-600/30 text-blue-300'
                : 'text-zinc-400 hover:bg-[#232838] hover:text-zinc-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{label.split(' ')[0]}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setBrushMode((m) => (m === 'box_select' ? 'gizmo' : 'box_select'))}
          aria-pressed={brushMode === 'box_select'}
          title="Selección por Caja estilo Blender (B) · Arrastra para seleccionar varios objetos (Shift añade)"
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
            brushMode === 'box_select'
              ? 'bg-amber-600/35 text-amber-200 ring-1 ring-amber-500/60'
              : 'text-zinc-400 hover:bg-[#232838] hover:text-zinc-100'
          }`}
        >
          <BoxSelect className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Caja (B)</span>
        </button>

        <button
          type="button"
          onClick={focusOnSelection}
          disabled={selectedIds.length === 0}
          title="Enfocar y acercar la cámara al objeto seleccionado (Tecla F)"
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-600/20 disabled:opacity-40"
        >
          <Focus className="h-3.5 w-3.5" />
          <span>Enfocar (F)</span>
        </button>

        {activeTool === 'scale' && (
          <button
            type="button"
            onClick={() => setFaceScaleEnabled((v) => !v)}
            aria-pressed={faceScaleEnabled}
            title="Escalar estirando cara a cara (estilo Roblox) sin deformar el lado opuesto"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              faceScaleEnabled ? 'bg-sky-600/30 text-sky-200 ring-1 ring-sky-500/50' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <span>Por Caras</span>
          </button>
        )}

        <span className="mx-0.5 h-4 w-px bg-[#303647]" aria-hidden="true" />

        {(
          [
            ['sculpt_raise', 'Elevar terreno', Mountain],
            ['sculpt_lower', 'Bajar terreno', Mountain],
            ['sculpt_smooth', 'Suavizar terreno', Brush],
            ['sculpt_flatten', 'Aplanar terreno', Minimize2],
            ['sculpt_paint', 'Pintar textura', Paintbrush],
            ['scatter', 'Esparcir vegetación', Sprout],
            ['scatter_erase', 'Borrar vegetación', Eraser],
            ['fence', 'Valla magnética', Fence],
            ['spline_draw', 'Spline 3D', Route],
          ] as Array<[ViewportBrushMode, string, typeof Mountain]>
        ).map(([bMode, bLabel, BIcon]) => (
          <button
            key={bMode}
            type="button"
            onClick={() => setBrushMode(brushMode === bMode ? 'gizmo' : bMode)}
            aria-pressed={brushMode === bMode}
            title={bLabel}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              brushMode === bMode
                ? bMode === 'scatter_erase'
                  ? 'bg-rose-600/30 text-rose-200 ring-1 ring-rose-500/60'
                  : 'bg-emerald-600/30 text-emerald-200 ring-1 ring-emerald-500/60'
                : 'text-zinc-400 hover:bg-[#232838] hover:text-zinc-100'
            }`}
          >
            <BIcon className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{bLabel}</span>
          </button>
        ))}

        {brushMode !== 'gizmo' && brushMode !== 'box_select' && brushMode !== 'spline_draw' && (
          <div className="flex flex-wrap items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-200">
            <label className="flex items-center gap-1">
              <span>Radio</span>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                aria-label="Radio del pincel 3D"
                value={brushRadius}
                onChange={(e) => setBrushRadius(Number(e.target.value))}
                className="w-16 accent-emerald-400"
              />
              <span className="font-mono w-5">{brushRadius}</span>
            </label>
            {brushMode === 'sculpt_paint' && (
              <select
                aria-label="Textura de pincel"
                value={paintChannel}
                onChange={(e) => setPaintChannel(Number(e.target.value) as 0 | 1 | 2 | 3)}
                className="rounded border border-[#32384a] bg-[#141722] px-1.5 py-0.5 text-[11px] text-zinc-100"
              >
                <option value={0}>Hierba</option>
                <option value={1}>Tierra</option>
                <option value={2}>Roca</option>
                <option value={3}>Arena</option>
              </select>
            )}
            {(brushMode === 'scatter' || brushMode === 'scatter_erase') && (
              <>
                {brushMode === 'scatter' && (
                  <>
                    <select
                      aria-label="Especie del pincel de vegetación"
                      value={scatterSpeciesId}
                      onChange={(e) => setScatterSpeciesId(e.target.value)}
                      className="rounded border border-[#32384a] bg-[#141722] px-1.5 py-0.5 text-[11px] text-zinc-100"
                    >
                      {VEGETATION_SPECIES_LIST.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.kind === 'tree' ? '🌳' : sp.kind === 'reed' ? '🌾' : sp.kind === 'flower' ? '🌸' : '🌿'} {sp.name}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1">
                      <span>Dens.</span>
                      <input
                        type="range"
                        min={2}
                        max={36}
                        step={2}
                        aria-label="Densidad de siembra"
                        value={scatterDensity}
                        onChange={(e) => setScatterDensity(Number(e.target.value))}
                        className="w-14 accent-lime-400"
                      />
                      <span className="font-mono w-5">{scatterDensity}</span>
                    </label>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setBrushMode(brushMode === 'scatter_erase' ? 'scatter' : 'scatter_erase')}
                  className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                    brushMode === 'scatter_erase'
                      ? 'bg-emerald-600/30 text-emerald-100'
                      : 'bg-rose-600/25 text-rose-200'
                  }`}
                >
                  {brushMode === 'scatter_erase' ? 'Volver a Sembrar' : 'Modo Borrador'}
                </button>
              </>
            )}
          </div>
        )}

        {brushMode === 'spline_draw' && (
          <div className="flex flex-wrap items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-100">
            <select
              aria-label="Curva Spline 3D activa"
              value={activeSpline?.id ?? ''}
              onChange={(e) => setActiveSplineId(e.target.value || null)}
              className="rounded border border-[#32384a] bg-[#141722] px-1.5 py-0.5 text-[11px] text-zinc-100"
            >
              {(scene.splines3d ?? []).length === 0 && <option value="">Haz clic para trazar</option>}
              {(scene.splines3d ?? []).map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.points.length} pts)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCreateNewSpline}
              className="rounded bg-[#222636] px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-[#2d3347]"
            >
              + Nueva Ruta
            </button>
            {activeSpline && activeSpline.points.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateScene((s) => ({
                    ...s,
                    splines3d: (s.splines3d ?? []).map((sp) =>
                      sp.id === activeSpline.id
                        ? { ...sp, points: sp.points.slice(0, -1) }
                        : sp
                    ),
                  }))
                }
                className="rounded bg-[#222636] px-1.5 py-0.5 text-[10px] text-zinc-200 hover:bg-[#2d3347]"
              >
                Deshacer Punto
              </button>
            )}
            {activeSpline && activeSpline.points.length >= 3 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateScene((s) => ({
                    ...s,
                    splines3d: (s.splines3d ?? []).map((sp) =>
                      sp.id === activeSpline.id ? { ...sp, closed: !sp.closed } : sp
                    ),
                  }))
                }
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  activeSpline.closed ? 'bg-amber-600/40 text-amber-100' : 'bg-[#222636] text-zinc-300'
                }`}
              >
                {activeSpline.closed ? 'Bucle Cerrado' : 'Cerrar Bucle'}
              </button>
            )}
            <label className="flex items-center gap-1 text-[10px]">
              <span>Ancho</span>
              <input
                type="range"
                min={2}
                max={14}
                step={0.5}
                aria-label="Ancho de ruta Spline"
                value={splineWidth}
                onChange={(e) => setSplineWidth(Number(e.target.value))}
                className="w-12 accent-amber-400"
              />
            </label>
            <button
              type="button"
              onClick={handleSculptRoadFromSpline}
              className="rounded bg-amber-600/85 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-500"
            >
              Aplanar Carretera
            </button>
            <button
              type="button"
              onClick={handleCarveRiverFromSpline}
              className="rounded bg-cyan-600/85 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500"
            >
              Excavar Río + Agua
            </button>
          </div>
        )}

        <span className="mx-0.5 h-4 w-px bg-[#303647]" aria-hidden="true" />

        <div
          className="inline-flex items-center rounded border border-[#2f3548] bg-[#10131d] p-0.5"
          role="group"
          aria-label="Vistas rápidas del editor 3D"
        >
          <button
            type="button"
            onClick={() => applyCameraViewPreset('free')}
            aria-pressed={cameraViewPreset === 'free'}
            title="Vista 3D normal (cualquier rotación con el ratón vuelve aquí automáticamente)"
            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
              cameraViewPreset === 'free'
                ? 'bg-sky-600/35 text-sky-200'
                : 'text-zinc-400 hover:bg-[#1e2332] hover:text-zinc-100'
            }`}
          >
            3D
          </button>
          <button
            type="button"
            onClick={() => applyCameraViewPreset('top')}
            aria-pressed={cameraViewPreset === 'top'}
            title="Vista desde arriba (planta). Al rotar vuelve a vista 3D normal"
            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
              cameraViewPreset === 'top'
                ? 'bg-sky-600/35 text-sky-200 ring-1 ring-sky-500/50'
                : 'text-zinc-400 hover:bg-[#1e2332] hover:text-zinc-100'
            }`}
          >
            Arriba
          </button>
          <button
            type="button"
            onClick={() => applyCameraViewPreset('side')}
            aria-pressed={cameraViewPreset === 'side'}
            title="Vista lateral. Al rotar vuelve a vista 3D normal"
            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
              cameraViewPreset === 'side'
                ? 'bg-sky-600/35 text-sky-200 ring-1 ring-sky-500/50'
                : 'text-zinc-400 hover:bg-[#1e2332] hover:text-zinc-100'
            }`}
          >
            Lateral
          </button>
        </div>

        <button
          type="button"
          onClick={() => setWireframeMode((w) => !w)}
          aria-pressed={wireframeMode}
          title="Modo Alambre / Malla: inspecciona la topología y polígonos para optimizar el mapa 3D"
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
            wireframeMode
              ? 'bg-amber-600/30 text-amber-200 ring-1 ring-amber-500/60'
              : 'text-zinc-400 hover:bg-[#232838] hover:text-zinc-100'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          <span>Alambre</span>
        </button>

        <button
          type="button"
          onClick={() => setShowGrid((g) => !g)}
          aria-pressed={showGrid}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
            showGrid ? 'bg-blue-600/25 text-blue-300' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Grid3X3 className="h-3.5 w-3.5" />
          <span>Rejilla</span>
        </button>

        <button
          type="button"
          onClick={() => setShowColliders((c) => {
            const next = !c;
            if (!next) setEditColliderZone(false);
            return next;
          })}
          aria-pressed={showColliders}
          title="Visualizar colisionadores 3D (verde: caja/esfera, cian: malla exacta)"
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
            showColliders ? 'bg-emerald-600/25 text-emerald-300' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Scan className="h-3.5 w-3.5" />
          <span>Colisiones</span>
        </button>

        <button
          type="button"
          onClick={() => setShowPhysicsGizmos((v) => !v)}
          aria-pressed={showPhysicsGizmos}
          title="Depurador Visual de Físicas: líneas de amortiguadores, pontones de agua, vectores y caja de gravedad espacial"
          className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
            showPhysicsGizmos ? 'bg-purple-600/30 text-purple-200 ring-1 ring-purple-500/50' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          <span>Físicas</span>
        </button>

        {showColliders && (
          <button
            type="button"
            onClick={() => setEditColliderZone((e) => !e)}
            aria-pressed={editColliderZone}
            title="Editar posición y tamaño del colisionador del objeto seleccionado con el gizmo 3D"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              editColliderZone
                ? 'bg-amber-600/30 text-amber-200 ring-1 ring-amber-500/50'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <span>Editar Zona</span>
          </button>
        )}

        {scene.navMesh && (
          <button
            type="button"
            onClick={() => setShowNavMesh((n) => !n)}
            aria-pressed={showNavMesh}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
              showNavMesh ? 'bg-cyan-600/25 text-cyan-300' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Ver NavMesh</span>
          </button>
        )}

        <span className="hidden 2xl:inline-flex items-center gap-1 px-2 text-[10px] text-zinc-400">
          <Sparkles className="h-3 w-3 text-amber-400" />
          <span>
            {brushMode === 'gizmo'
              ? 'Clic izq: seleccionar · F: enfocar · Ctrl/Shift+clic: múltiple · B: caja · Ctrl+G: agrupar'
              : brushMode === 'box_select'
                ? 'Arrastra un rectángulo para seleccionar varios objetos (Shift añade, Esc cancela)'
                : 'Clic izq / arrastrar: aplicar pincel · Clic derecho: orbitar cámara'}
          </span>
        </span>
      </div>
    </div>
  );
};
