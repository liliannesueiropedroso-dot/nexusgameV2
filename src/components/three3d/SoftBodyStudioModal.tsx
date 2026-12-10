import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Anchor,
  Bone,
  Check,
  Grid,
  Pause,
  Play,
  RotateCcw,
  Wind,
  X,
} from 'lucide-react';
import type {
  GameObjectData,
  SoftBodyAnchorPreset,
  SoftBodyConfig,
  SoftBodyShapePreset,
} from '../../engine/core/types';
import type { ProjectAssetMeta } from '../../project/models/project';
import { buildModularGeometry } from '../../engine/three3d/geometryBuilders';
import { loadModel3DFromBlob } from '../../engine/three3d/modelLoader';
import { detectSoftwareWebGL, ResourceDisposer } from '../../engine/three3d/resourceDisposer';
import { safeScaleComponent3D } from '../../engine/three3d/glbSceneUnpacker';
import {
  createSoftBodySimulation,
  impulseSoftBodyWind,
  normalizeSoftBodyKind,
  stepSoftBodySimulation,
  type SoftBodyObstacleCollider,
  type SoftBodySimulationState,
} from '../../engine/physics/softBodyPhysics';
import {
  bindObjectToSoftBodyDeformer,
  disposeSoftBodyDeformer,
  measureRootSoftBodyBounds,
  syncObjectToSoftBodyDeformer,
  type SoftBodyMeshDeformerHandle,
} from '../../engine/three3d/softBodyMeshDeformer';

interface SoftBodyStudioModalProps {
  open: boolean;
  onClose: () => void;
  targetObject: GameObjectData;
  assets: ProjectAssetMeta[];
  assetBlobs: Map<string, Blob>;
  onSave: (nextSoftBody: SoftBodyConfig) => void;
}

interface PresetDef {
  id: SoftBodyShapePreset;
  label: string;
  desc: string;
  patch: Partial<SoftBodyConfig>;
}

const CLOTH_PRESETS: PresetDef[] = [
  {
    id: 'flag',
    label: 'Bandera al viento',
    desc: 'Fija el borde izquierdo como mástil y ondea con el viento',
    patch: {
      kind: 'cloth',
      anchorPreset: 'left_edge',
      windStrength: 16,
      windDirDeg: 15,
      gravity: -8,
      stiffness: 0.92,
      damping: 0.97,
      subdivisions: 12,
    },
  },
  {
    id: 'hanging_cloth',
    label: 'Cortina / Estandarte',
    desc: 'Ancla todo el borde superior y cae con pliegues naturales',
    patch: {
      kind: 'cloth',
      anchorPreset: 'top_edge',
      windStrength: 4.5,
      windDirDeg: 25,
      gravity: -18,
      stiffness: 0.9,
      damping: 0.97,
      subdivisions: 12,
    },
  },
  {
    id: 'clothesline',
    label: 'Tendedera (2 pinzas)',
    desc: 'Sujeta las dos esquinas superiores dejando colgar el centro',
    patch: {
      kind: 'cloth',
      anchorPreset: 'top_corners',
      windStrength: 7,
      windDirDeg: 18,
      gravity: -18,
      stiffness: 0.88,
      damping: 0.97,
      subdivisions: 12,
    },
  },
  {
    id: 'tarp',
    label: 'Lona 4 esquinas',
    desc: 'Fija las 4 esquinas como toldo o red tensa que se abomba',
    patch: {
      kind: 'cloth',
      anchorPreset: 'four_corners',
      windStrength: 6,
      windDirDeg: 35,
      gravity: -15,
      stiffness: 0.86,
      damping: 0.97,
      subdivisions: 12,
    },
  },
];

const ROPE_PRESETS: PresetDef[] = [
  {
    id: 'hanging_rope',
    label: 'Soga colgante',
    desc: 'Fija un extremo y deja oscilar la cuerda libremente',
    patch: {
      kind: 'rope',
      anchorPreset: 'start',
      windStrength: 2.5,
      gravity: -18,
      stiffness: 0.94,
      damping: 0.975,
      subdivisions: 14,
    },
  },
  {
    id: 'catenary_rope',
    label: 'Entre 2 postes',
    desc: 'Catenaria tensa anclada en inicio y fin (cables, puentes)',
    patch: {
      kind: 'rope',
      anchorPreset: 'both',
      windStrength: 2.0,
      gravity: -16,
      stiffness: 0.92,
      damping: 0.975,
      subdivisions: 14,
    },
  },
  {
    id: 'heavy_chain',
    label: 'Cadena pesada',
    desc: 'Mayor peso por eslabón y articulación flexible sin torsión',
    patch: {
      kind: 'chain',
      anchorPreset: 'start',
      windStrength: 1.0,
      gravity: -28,
      stiffness: 0.98,
      damping: 0.982,
      subdivisions: 14,
    },
  },
];

function buildInitialDraft(targetObject: GameObjectData): SoftBodyConfig {
  const existing = targetObject.softBody;
  const normKind = normalizeSoftBodyKind(
    existing?.kind ?? (targetObject.mesh3d?.shape === 'plane' ? 'cloth' : 'rope')
  );
  return {
    enabled: true,
    kind: normKind,
    segments: existing?.segments ?? existing?.subdivisions ?? 10,
    subdivisions: existing?.subdivisions ?? existing?.segments ?? (normKind === 'cloth' ? 12 : 14),
    length: existing?.length ?? 4,
    stiffness: existing?.stiffness ?? (normKind === 'chain' ? 0.98 : 0.9),
    damping: existing?.damping ?? 0.97,
    gravity: existing?.gravity ?? (normKind === 'chain' ? -24 : -18),
    anchorStart: existing?.anchorStart ?? true,
    anchorEnd: existing?.anchorEnd ?? false,
    anchorPreset:
      existing?.anchorPreset ??
      (normKind === 'cloth' ? 'top_edge' : existing?.anchorEnd ? 'both' : 'start'),
    customAnchors: existing?.customAnchors ?? [
      { u: 0, v: 0 },
      { u: 1, v: 0 },
    ],
    deformAxis: existing?.deformAxis ?? 'auto',
    shapePreset: existing?.shapePreset,
    applyToOriginalMesh: true,
    particleCount: existing?.particleCount ?? 18,
    radius: existing?.radius ?? 0.14,
    color: existing?.color ?? targetObject.mesh3d?.color ?? (normKind === 'cloth' ? '#e11d48' : '#d97706'),
    cols: existing?.cols ?? 10,
    rows: existing?.rows ?? 8,
    windStrength: existing?.windStrength ?? (normKind === 'cloth' ? 8 : 2),
    windDirDeg: existing?.windDirDeg ?? 25,
    useDynamicSkeleton: Boolean(existing?.useDynamicSkeleton),
    textureAssetId: existing?.textureAssetId ?? targetObject.mesh3d?.textureAssetId ?? null,
    modelAssetId: existing?.modelAssetId ?? null,
    collisionMode: existing?.collisionMode ?? 'selected',
    collisionTargetIds: existing?.collisionTargetIds ?? [],
  };
}

export const SoftBodyStudioModal: React.FC<SoftBodyStudioModalProps> = ({
  open,
  onClose,
  targetObject,
  assets,
  assetBlobs,
  onSave,
}) => {
  const [draft, setDraft] = useState<SoftBodyConfig>(() => buildInitialDraft(targetObject));
  const [playing, setPlaying] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showBones, setShowBones] = useState(true);
  const [showAnchors, setShowAnchors] = useState(true);
  const [showObstacle, setShowObstacle] = useState(false);
  const [resetTick, setResetTick] = useState(0);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<{
    draft: SoftBodyConfig;
    playing: boolean;
    wireframe: boolean;
    showBones: boolean;
    showAnchors: boolean;
    showObstacle: boolean;
    sim: SoftBodySimulationState | null;
    deformer: SoftBodyMeshDeformerHandle | null;
    previewRoot: THREE.Group | null;
    obstacleMesh: THREE.Mesh | null;
    obstacleCollider: SoftBodyObstacleCollider | null;
    requestRender: (() => void) | null;
    isSoftwareGl: boolean;
  }>({
    draft,
    playing,
    wireframe,
    showBones,
    showAnchors,
    showObstacle,
    sim: null,
    deformer: null,
    previewRoot: null,
    obstacleMesh: null,
    obstacleCollider: null,
    requestRender: null,
    isSoftwareGl: false,
  });

  stateRef.current.draft = draft;
  stateRef.current.playing = playing;
  stateRef.current.wireframe = wireframe;
  stateRef.current.showBones = showBones;
  stateRef.current.showAnchors = showAnchors;
  stateRef.current.showObstacle = showObstacle;

  const imageAssets = useMemo(
    () => assets.filter((a) => !a.kind || a.kind === 'image'),
    [assets]
  );

  useEffect(() => {
    if (!open) return;
    setDraft(buildInitialDraft(targetObject));
    setPlaying(true);
  }, [open, targetObject.id]);

  // WebGL studio renderer lifecycle (mounts once per open)
  const rebuildObjectFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open || !canvasHostRef.current) return;
    const host = canvasHostRef.current;
    let mounted = true;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const isSoft = detectSoftwareWebGL(renderer);
    stateRef.current.isSoftwareGl = isSoft;
    renderer.setPixelRatio(isSoft ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const rect = host.getBoundingClientRect();
    const initW = Math.max(320, Math.round(rect.width || 720));
    const initH = Math.max(240, Math.round(rect.height || 520));
    renderer.setSize(initW, initH);
    host.appendChild(renderer.domElement);

    const threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color('#0f131d');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    threeScene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(45, initW / initH, 0.1, 250);
    camera.position.set(4.5, 3.2, 6.2);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoft;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 0.2, 0);
    orbit.update();

    const hemi = new THREE.HemisphereLight('#a5c9ff', '#2c2620', 0.8);
    const sun = new THREE.DirectionalLight('#fff2db', 2.0);
    sun.position.set(6, 10, 7);
    const rim = new THREE.DirectionalLight('#60a5fa', 0.65);
    rim.position.set(-5, 3, -6);
    threeScene.add(hemi, sun, rim);

    const grid = new THREE.GridHelper(16, 16, '#334155', '#1e293b');
    grid.position.y = -2.2;
    threeScene.add(grid);

    const stageRoot = new THREE.Group();
    threeScene.add(stageRoot);

    let disposer = new ResourceDisposer();
    const texLoader = new THREE.TextureLoader();
    let cachedGlbProto: THREE.Group | null = null;
    let glbChecked = false;

    const rebuildSubject = () => {
      if (!mounted) return;
      if (stateRef.current.deformer) {
        disposeSoftBodyDeformer(stateRef.current.deformer);
        stateRef.current.deformer = null;
      }
      while (stageRoot.children.length > 0) {
        stageRoot.remove(stageRoot.children[0]);
      }
      disposer.disposeAll(renderer);
      disposer = new ResourceDisposer();

      const cfg = stateRef.current.draft;
      const mCfg = targetObject.mesh3d;
      const t3 = targetObject.transform3d ?? {
        x: 0,
        y: 0,
        z: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        sx: cfg.kind === 'cloth' ? 3 : 1,
        sy: cfg.kind === 'cloth' ? 2.4 : 3.5,
        sz: cfg.kind === 'cloth' ? 0.12 : 1,
      };

      const ownerRoot = new THREE.Group();
      ownerRoot.scale.set(
        safeScaleComponent3D(t3.sx || 1),
        safeScaleComponent3D(t3.sy || 1),
        safeScaleComponent3D(t3.sz || 1)
      );

      let customTex: THREE.Texture | null = null;
      if (cfg.textureAssetId && assetBlobs.has(cfg.textureAssetId)) {
        const b = assetBlobs.get(cfg.textureAssetId)!;
        const u = URL.createObjectURL(b);
        customTex = texLoader.load(u, () => {
          URL.revokeObjectURL(u);
          requestRender();
        });
        customTex.colorSpace = THREE.SRGBColorSpace;
        customTex.wrapS = THREE.RepeatWrapping;
        customTex.wrapT = THREE.RepeatWrapping;
        disposer.trackTexture(customTex);
      }

      if (mCfg?.shape === 'glb' && mCfg.glbAssetId && cachedGlbProto) {
        const clone = cachedGlbProto.clone(true);
        clone.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (m.isMesh && m.geometry) {
            const gClone = m.geometry.clone();
            disposer.trackGeometry(gClone);
            m.geometry = gClone;
            if (m.material) {
              const matClone = Array.isArray(m.material)
                ? m.material.map((mm) => mm.clone())
                : m.material.clone();
              disposer.trackMaterial(matClone);
              if (customTex && !Array.isArray(matClone) && 'map' in matClone) {
                (matClone as THREE.MeshStandardMaterial).map = customTex;
                (matClone as THREE.MeshStandardMaterial).color.set('#ffffff');
                matClone.needsUpdate = true;
              }
              m.material = matClone;
            }
          }
        });
        ownerRoot.add(clone);
      } else {
        const fallbackShape =
          mCfg?.shape && mCfg.shape !== 'glb' && mCfg.shape !== 'water' && mCfg.shape !== 'terrain' && mCfg.shape !== 'grass_field'
            ? mCfg.shape
            : cfg.kind === 'cloth'
              ? 'plane'
              : 'cylinder';
        const geom = disposer.trackGeometry(
          buildModularGeometry({
            ...(mCfg ?? {
              shape: fallbackShape,
              color: cfg.color || '#e11d48',
              metalness: 0.15,
              roughness: 0.65,
              castShadow: true,
              receiveShadow: true,
            }),
            shape: fallbackShape,
          })
        );
        const mat = disposer.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: customTex ? '#ffffff' : cfg.color || mCfg?.color || '#e11d48',
            map: customTex ?? null,
            metalness: mCfg?.metalness ?? 0.15,
            roughness: mCfg?.roughness ?? 0.68,
            side: normalizeSoftBodyKind(cfg.kind) === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
            wireframe: stateRef.current.wireframe,
          })
        );
        const mesh = new THREE.Mesh(geom, mat);
        ownerRoot.add(mesh);
      }

      stageRoot.add(ownerRoot);
      const localBounds = measureRootSoftBodyBounds(ownerRoot);
      const spanMax = Math.max(
        1.5,
        localBounds.maxX - localBounds.minX,
        localBounds.maxY - localBounds.minY,
        localBounds.maxZ - localBounds.minZ
      );
      const midY = 0.5 * (localBounds.minY + localBounds.maxY);
      grid.position.y = Math.min(-1.2, localBounds.minY - 0.8);
      orbit.target.set(
        0.5 * (localBounds.minX + localBounds.maxX),
        midY,
        0.5 * (localBounds.minZ + localBounds.maxZ)
      );
      if (camera.position.length() < 0.5) {
        camera.position.set(spanMax * 1.15, midY + spanMax * 0.45, spanMax * 1.45);
      }
      orbit.update();

      const sim = createSoftBodySimulation(cfg, 0, 0, 0, localBounds);
      const obsR = Math.max(0.32, Math.min(0.85, spanMax * 0.22));
      const obsPos = new THREE.Vector3(
        0.5 * (localBounds.minX + localBounds.maxX),
        midY - spanMax * 0.12,
        0.5 * (localBounds.minZ + localBounds.maxZ) + obsR * 0.55
      );
      const obsGeo = disposer.trackGeometry(new THREE.SphereGeometry(obsR, 18, 14));
      const obsMat = disposer.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          roughness: 0.45,
          metalness: 0.15,
          transparent: true,
          opacity: 0.85,
        })
      );
      const obsMesh = new THREE.Mesh(obsGeo, obsMat);
      obsMesh.position.copy(obsPos);
      obsMesh.visible = stateRef.current.showObstacle;
      stageRoot.add(obsMesh);
      const obsCol: SoftBodyObstacleCollider = {
        id: 'studio_obstacle',
        shape: 'sphere',
        x: obsPos.x,
        y: obsPos.y,
        z: obsPos.z,
        hx: obsR,
        hy: obsR,
        hz: obsR,
        radius: obsR,
        halfHeight: obsR,
      };
      // Pre-asentamiento breve para que se note la caída/viento al abrir
      const activeObs = stateRef.current.showObstacle ? [obsCol] : undefined;
      for (let i = 0; i < (isSoft ? 10 : 14); i++) {
        stepSoftBodySimulation(sim, 0.016, () => grid.position.y, undefined, activeObs);
      }
      const deformer = bindObjectToSoftBodyDeformer(ownerRoot, sim, cfg, localBounds, {
        showSkeletonHelper: Boolean(cfg.useDynamicSkeleton) || stateRef.current.showBones,
        showAnchorMarkers: stateRef.current.showAnchors,
        wireframe: stateRef.current.wireframe,
      });
      for (const g of deformer.disposableGeometries) disposer.trackGeometry(g);
      if (deformer.skeletonHelper) {
        deformer.skeletonHelper.visible = stateRef.current.showBones && Boolean(cfg.useDynamicSkeleton || stateRef.current.showBones);
        stageRoot.add(deformer.skeletonHelper);
      }
      if (deformer.skeletonRoot) {
        stageRoot.add(deformer.skeletonRoot);
      }
      if (deformer.anchorMarkersGroup) {
        deformer.anchorMarkersGroup.visible = stateRef.current.showAnchors;
        stageRoot.add(deformer.anchorMarkersGroup);
      }
      syncObjectToSoftBodyDeformer(deformer, sim);

      stateRef.current.sim = sim;
      stateRef.current.deformer = deformer;
      stateRef.current.previewRoot = ownerRoot;
      stateRef.current.obstacleMesh = obsMesh;
      stateRef.current.obstacleCollider = obsCol;
      requestRender();
    };

    rebuildObjectFnRef.current = rebuildSubject;

    let dirty = true;
    let rafId = 0;
    const renderOnce = () => {
      dirty = false;
      orbit.update();
      renderer.render(threeScene, camera);
    };
    const requestRender = () => {
      dirty = true;
      if (!rafId && mounted) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (!mounted) return;
          if (dirty) renderOnce();
        });
      }
    };
    stateRef.current.requestRender = requestRender;

    // Cargar GLB si el objeto seleccionado es un modelo GLB
    if (targetObject.mesh3d?.shape === 'glb' && targetObject.mesh3d.glbAssetId && !glbChecked) {
      glbChecked = true;
      const blob = assetBlobs.get(targetObject.mesh3d.glbAssetId);
      if (blob) {
        void loadModel3DFromBlob(blob, undefined, { normalizeSize: 1.0 })
          .then((loaded) => {
            if (!mounted) return;
            cachedGlbProto = loaded.root;
            rebuildSubject();
          })
          .catch(() => {});
      }
    }

    rebuildSubject();

    // Intervalo de simulación física (respetando Software WebGL)
    const timerId = window.setInterval(() => {
      if (!mounted) return;
      const st = stateRef.current;
      if (!st.playing || !st.sim || !st.deformer) return;
      const obsList = st.showObstacle && st.obstacleCollider ? [st.obstacleCollider] : undefined;
      stepSoftBodySimulation(st.sim, isSoft ? 0.025 : 0.016, () => grid.position.y, undefined, obsList);
      syncObjectToSoftBodyDeformer(st.deformer, st.sim);
      requestRender();
    }, isSoft ? 120 : 28);

    const onOrbitChange = () => requestRender();
    orbit.addEventListener('change', onOrbitChange);

    const ro = new ResizeObserver((entries) => {
      const ent = entries[0];
      if (!ent || !mounted) return;
      const w = Math.max(200, Math.round(ent.contentRect.width));
      const h = Math.max(180, Math.round(ent.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(host);

    return () => {
      mounted = false;
      clearInterval(timerId);
      cancelAnimationFrame(rafId);
      ro.disconnect();
      orbit.removeEventListener('change', onOrbitChange);
      orbit.dispose();
      if (stateRef.current.deformer) {
        disposeSoftBodyDeformer(stateRef.current.deformer);
        stateRef.current.deformer = null;
      }
      disposer.disposeAll(renderer);
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      stateRef.current.requestRender = null;
      rebuildObjectFnRef.current = null;
    };
  }, [open, targetObject.id]);

  // Reconstruir deformador cuando cambian parámetros topológicos o resets
  useEffect(() => {
    if (!open || !rebuildObjectFnRef.current) return;
    rebuildObjectFnRef.current();
  }, [
    open,
    draft.kind,
    draft.subdivisions,
    draft.deformAxis,
    draft.anchorPreset,
    draft.customAnchors,
    draft.textureAssetId,
    draft.color,
    draft.useDynamicSkeleton,
    resetTick,
  ]);

  // Sincronizar parámetros físicos dinámicos al vuelo sin reiniciar sim
  useEffect(() => {
    const st = stateRef.current;
    if (st.sim) {
      st.sim.gravity = draft.gravity;
      st.sim.damping = draft.damping;
      st.sim.windStrength = draft.windStrength ?? 0;
      st.sim.windDirDeg = draft.windDirDeg ?? 25;
      for (const c of st.sim.constraints) {
        c.stiffness = Math.max(0.1, Math.min(1, draft.stiffness));
      }
    }
    if (st.deformer) {
      for (const bm of st.deformer.boundMeshes) {
        const mats = Array.isArray(bm.mesh.material) ? bm.mesh.material : [bm.mesh.material];
        for (const m of mats) {
          const sm = m as THREE.MeshStandardMaterial;
          if ('wireframe' in sm) sm.wireframe = wireframe;
        }
      }
      if (st.deformer.skeletonHelper) st.deformer.skeletonHelper.visible = showBones;
      if (st.deformer.anchorMarkersGroup) st.deformer.anchorMarkersGroup.visible = showAnchors;
    }
    if (st.obstacleMesh) st.obstacleMesh.visible = showObstacle;
    st.requestRender?.();
  }, [draft.gravity, draft.damping, draft.stiffness, draft.windStrength, draft.windDirDeg, wireframe, showBones, showAnchors, showObstacle]);

  if (!open) return null;

  const normKind = normalizeSoftBodyKind(draft.kind);
  const presets = normKind === 'cloth' ? CLOTH_PRESETS : ROPE_PRESETS;
  const patchDraft = (p: Partial<SoftBodyConfig>) =>
    setDraft((prev) => ({ ...prev, ...p }));

  const toggleCustomAnchor = (u: number, v: number) => {
    const cur = draft.customAnchors ?? [];
    const exists = cur.some((pt) => Math.abs(pt.u - u) < 0.08 && Math.abs(pt.v - v) < 0.08);
    const next = exists
      ? cur.filter((pt) => !(Math.abs(pt.u - u) < 0.08 && Math.abs(pt.v - v) < 0.08))
      : [...cur, { u, v }];
    patchDraft({ anchorPreset: 'custom', customAnchors: next });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Estudio Visual de Telas, Sogas y Cadenas Soft-Body"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[88vh] max-h-[820px] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#32323c] bg-[#16181f] text-zinc-100 shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-[#2c2f3b] bg-[#1b1e28] px-5 py-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              Estudio Visual Soft-Body sobre Malla Real · {targetObject.name}
            </h2>
            <p className="text-[11px] text-zinc-400">
              Subdivide y deforma directamente tu objeto 3D seleccionado con físicas Verlet reales y anclajes visuales.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar estudio soft-body"
            className="rounded-lg border border-[#323542] bg-[#222530] p-1.5 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo principal */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_360px]">
          {/* Visor 3D en vivo */}
          <div className="relative flex min-h-[300px] flex-col border-b border-[#2c2f3b] bg-[#0f131d] lg:border-r lg:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232734] bg-[#141721] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded border border-[#343846] bg-[#202430] px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-[#2a2f3f]"
                >
                  {playing ? <Pause className="h-3.5 w-3.5 text-amber-400" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
                  <span>{playing ? 'Pausar' : 'Simular'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stateRef.current.sim) {
                      const rad = ((draft.windDirDeg ?? 25) * Math.PI) / 180;
                      impulseSoftBodyWind(
                        stateRef.current.sim,
                        Math.cos(rad) * 0.45,
                        0.18,
                        Math.sin(rad) * 0.45
                      );
                      stateRef.current.requestRender?.();
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <Wind className="h-3.5 w-3.5" />
                  <span>Sacudir / Ráfaga</span>
                </button>
                <button
                  type="button"
                  onClick={() => setResetTick((t) => t + 1)}
                  className="inline-flex items-center gap-1 rounded border border-[#343846] bg-[#202430] px-2 py-1 text-xs text-zinc-300 hover:text-white"
                  title="Reiniciar pose de la malla"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reiniciar</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWireframe((w) => !w)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                    wireframe ? 'border-amber-400/60 bg-amber-500/20 text-amber-200' : 'border-[#343846] bg-[#202430] text-zinc-300'
                  }`}
                >
                  <Grid className="h-3 w-3" />
                  <span>Alambre</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBones((b) => !b)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                    showBones ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200' : 'border-[#343846] bg-[#202430] text-zinc-300'
                  }`}
                >
                  <Bone className="h-3 w-3" />
                  <span>Huesos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAnchors((a) => !a)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                    showAnchors ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200' : 'border-[#343846] bg-[#202430] text-zinc-300'
                  }`}
                >
                  <Anchor className="h-3 w-3" />
                  <span>Anclas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowObstacle((o) => !o)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                    showObstacle ? 'border-sky-400/60 bg-sky-500/20 text-sky-200' : 'border-[#343846] bg-[#202430] text-zinc-300'
                  }`}
                >
                  <span>Obstáculo prueba</span>
                </button>
              </div>
            </div>
            <div ref={canvasHostRef} data-testid="softbody-studio-canvas" className="min-h-0 flex-1 w-full" />
            <div className="border-t border-[#232734] bg-[#141721] px-3 py-1.5 text-[10px] text-zinc-400 flex items-center justify-between">
              <span>Arrastra para orbitar · Rueda para zoom · Puntos verdes = vértices fijados</span>
              <span className="font-mono text-zinc-300">
                Subdivisiones: {draft.subdivisions ?? 12} · Modo: {normKind.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Controles derechos */}
          <div className="flex min-h-0 flex-col overflow-y-auto p-4 space-y-4">
            {/* Tipo de cuerpo blando */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-300">Comportamiento de Deformación</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'cloth' as const, label: 'Tela / Bandera' },
                  { id: 'rope' as const, label: 'Soga / Cable' },
                  { id: 'chain' as const, label: 'Cadena' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      patchDraft({
                        kind: opt.id,
                        anchorPreset: opt.id === 'cloth' ? 'top_edge' : 'start',
                        gravity: opt.id === 'chain' ? -26 : -18,
                        stiffness: opt.id === 'chain' ? 0.98 : 0.9,
                        windStrength: opt.id === 'cloth' ? 8 : 2,
                      })
                    }
                    className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition ${
                      normKind === opt.id
                        ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                        : 'border-[#323542] bg-[#1e212b] text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Presets rápidos */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-300">Plantillas Rápidas</div>
              <div className="grid grid-cols-2 gap-1.5">
                {presets.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    title={pr.desc}
                    onClick={() => patchDraft({ ...pr.patch, shapePreset: pr.id })}
                    className={`rounded-md border px-2 py-1.5 text-left text-[11px] transition ${
                      draft.shapePreset === pr.id
                        ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                        : 'border-[#323542] bg-[#1c1f28] text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    <div className="font-semibold">{pr.label}</div>
                    <div className="line-clamp-1 text-[9.5px] text-zinc-400">{pr.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Subdivisiones y eje */}
            <div className="space-y-2 rounded-lg border border-[#2c303d] bg-[#1b1e28] p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-zinc-200">Subdivisiones reales de la malla</span>
                <span className="font-mono text-amber-300">{draft.subdivisions ?? 12}×</span>
              </div>
              <input
                type="range"
                aria-label="Subdivisiones de malla soft-body"
                min={4}
                max={22}
                step={1}
                value={draft.subdivisions ?? 12}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  patchDraft({ subdivisions: v, segments: v, cols: v, rows: Math.max(4, Math.round(v * 0.85)) });
                }}
                className="w-full accent-rose-500"
              />
              <p className="text-[10px] text-zinc-400">
                Subdivide planos, cubos, cilindros o modelos GLB automáticamente para doblarse con suavidad.
              </p>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label htmlFor="sb-st-axis" className="block text-[10px] text-zinc-400">Eje de deformación</label>
                  <select
                    id="sb-st-axis"
                    value={draft.deformAxis ?? 'auto'}
                    onChange={(e) => patchDraft({ deformAxis: e.target.value as SoftBodyConfig['deformAxis'] })}
                    className="w-full rounded border border-[#323542] bg-[#14161e] px-2 py-1 text-[11px] text-zinc-100"
                  >
                    <option value="auto">Automático (según forma)</option>
                    <option value="x">Eje X (Horizontal)</option>
                    <option value="y">Eje Y (Vertical)</option>
                    <option value="z">Eje Z (Profundidad)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sb-st-anchor" className="block text-[10px] text-zinc-400">Modo de Anclaje</label>
                  <select
                    id="sb-st-anchor"
                    value={draft.anchorPreset ?? (normKind === 'cloth' ? 'top_edge' : 'start')}
                    onChange={(e) => patchDraft({ anchorPreset: e.target.value as SoftBodyAnchorPreset })}
                    className="w-full rounded border border-[#323542] bg-[#14161e] px-2 py-1 text-[11px] text-zinc-100"
                  >
                    {normKind === 'cloth' ? (
                      <>
                        <option value="top_edge">Borde superior completo</option>
                        <option value="left_edge">Borde izquierdo (Mástil)</option>
                        <option value="top_corners">2 esquinas superiores</option>
                        <option value="four_corners">4 esquinas</option>
                        <option value="center">Centro fijado</option>
                        <option value="custom">Puntos personalizados</option>
                      </>
                    ) : (
                      <>
                        <option value="start">Punta inicial (colgando)</option>
                        <option value="end">Punta final</option>
                        <option value="both">Ambos extremos (puente/cable)</option>
                        <option value="center">Centro fijado</option>
                        <option value="custom">Puntos personalizados</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {draft.anchorPreset === 'custom' && (
                <div className="mt-2 rounded border border-cyan-500/30 bg-cyan-950/20 p-2">
                  <div className="mb-1 text-[10px] font-semibold text-cyan-200">
                    Haz clic en los puntos para clavar / soltar anclas:
                  </div>
                  <div
                    className={`grid gap-1.5 ${
                      normKind === 'cloth' ? 'grid-cols-5' : 'grid-cols-5'
                    }`}
                  >
                    {(normKind === 'cloth' ? [0, 0.5, 1] : [0]).map((v) =>
                      [0, 0.25, 0.5, 0.75, 1].map((u) => {
                        const active = (draft.customAnchors ?? []).some(
                          (pt) => Math.abs(pt.u - u) < 0.08 && Math.abs(pt.v - v) < 0.08
                        );
                        return (
                          <button
                            key={`${u}-${v}`}
                            type="button"
                            onClick={() => toggleCustomAnchor(u, v)}
                            className={`h-6 rounded border text-[9px] font-mono transition ${
                              active
                                ? 'border-emerald-400 bg-emerald-500/30 text-emerald-100'
                                : 'border-[#333846] bg-[#161922] text-zinc-400 hover:border-zinc-500'
                            }`}
                          >
                            {active ? 'PIN' : `${Math.round(u * 100)}%`}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Parámetros Físicos y Viento */}
            <div className="space-y-2 rounded-lg border border-[#2c303d] bg-[#1b1e28] p-3">
              <div className="text-[11px] font-semibold text-zinc-200">Física y Viento</div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Rigidez ({draft.stiffness.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.02}
                    value={draft.stiffness}
                    onChange={(e) => patchDraft({ stiffness: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Gravedad ({draft.gravity})</span>
                  <input
                    type="range"
                    min={-35}
                    max={5}
                    step={1}
                    value={draft.gravity}
                    onChange={(e) => patchDraft({ gravity: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Fuerza Viento ({draft.windStrength ?? 8})</span>
                  <input
                    type="range"
                    min={0}
                    max={35}
                    step={0.5}
                    value={draft.windStrength ?? 8}
                    onChange={(e) => patchDraft({ windStrength: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Dirección Viento ({draft.windDirDeg ?? 25}°)</span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={5}
                    value={draft.windDirDeg ?? 25}
                    onChange={(e) => patchDraft({ windDirDeg: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label htmlFor="sb-st-color" className="block text-[10px] text-zinc-400">Color base</label>
                  <input
                    id="sb-st-color"
                    type="color"
                    value={draft.color ?? '#e11d48'}
                    onChange={(e) => patchDraft({ color: e.target.value })}
                    className="h-7 w-full rounded border border-[#323542] bg-[#14161e] p-0.5"
                  />
                </div>
                <div>
                  <label htmlFor="sb-st-tex" className="block text-[10px] text-zinc-400">Textura PNG (opcional)</label>
                  <select
                    id="sb-st-tex"
                    value={draft.textureAssetId ?? ''}
                    onChange={(e) => patchDraft({ textureAssetId: e.target.value || null })}
                    className="w-full rounded border border-[#323542] bg-[#14161e] px-2 py-1 text-[11px] text-zinc-100"
                  >
                    <option value="">Material actual / Color</option>
                    {imageAssets.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 text-[11px] text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.useDynamicSkeleton)}
                  onChange={(e) => patchDraft({ useDynamicSkeleton: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Generar esqueleto de huesos dinámicos siguiendo la física</span>
              </label>
            </div>
          </div>
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between border-t border-[#2c2f3b] bg-[#1b1e28] px-5 py-3">
          <span className="text-[11px] text-zinc-400">
            Se aplicará directamente sobre la geometría de <strong>{targetObject.name}</strong> en Editor, Vista Previa y HTML5 Exportado.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#343846] bg-[#222530] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-[#2c303d]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({ ...draft, enabled: true, applyToOriginalMesh: true });
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Aplicar Soft-Body</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
