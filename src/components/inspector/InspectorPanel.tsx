import React, { useEffect, useMemo, useState } from 'react';
import {
  Bone,
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  Droplets,
  Eraser,
  Film,
  Gauge,
  Layers,
  Link2,
  Mountain,
  Paintbrush,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Sun,
  Trash2,
  Upload,
  Waves,
  Wifi,
} from 'lucide-react';
import { buildNavMeshFromScene } from '../../engine/ai3d/navmesh';
import { SYNTH_PRESETS } from '../../engine/audio/audioEngine';
import {
  BEHAVIOR_CATEGORIES,
  getBehaviorEntry,
  searchBehaviors,
  type BehaviorCategory,
} from '../../engine/components/behaviorRegistry';
import {
  BEHAVIOR_DEFINITIONS,
  getBehaviorLabel,
  type BehaviorType,
} from '../../engine/components/behaviorTypes';
import { KeyCaptureField } from '../common/KeyCaptureField';
import { NumericInput } from '../common/NumericInput';
import { ImagePointsModal } from '../editor/ImagePointsModal';
import { AnimationStateMachineModal } from '../three3d/AnimationStateMachineModal';
import {
  BoneSocketStudioModal,
  type BoneSocketApplyPayload,
  type BoneSocketSourceSpec,
} from '../three3d/BoneSocketStudioModal';
import { SoftBodyStudioModal } from '../three3d/SoftBodyStudioModal';
import { UvMaterialEditorModal } from '../three3d/UvMaterialEditorModal';
import { normalizeSoftBodyKind } from '../../engine/physics/softBodyPhysics';
import { extractModelBoneNames } from '../../engine/three3d/modelLoader';
import { buildEquipmentTemplateSceneObjects } from '../../engine/three3d/equipmentTemplates';
import { syncPhysicsColliderWithScale } from '../../engine/three3d/multiTransform';
import {
  getSpeciesPreset,
  resolveWindFoliageConfig,
  scatterVegetationInstances,
  VEGETATION_SPECIES_LIST,
} from '../../engine/vegetation';
import {
  COLLISION_LAYERS,
  OBJECT_TYPE_LABELS,
  SCENE_CONTEXT_LABELS,
  SCENE_KIND_LABELS,
  type ArchetypeId,
  type Collider2D,
  type CollisionLayer,
  type FootprintMode3D,
  type FootprintTrailConfig,
  type GameObjectData,
  type Mesh3DShape,
  type NavMeshObjectRole,
  type ObjectOptimizationConfig,
  type ObjectScriptBinding,
  type ParallaxLayer2D,
  type Physics3DProperties,
  type ProjectVariable,
  type SceneContextType,
  type SceneData,
  type SceneKind,
  type SceneLightingConfig,
  type ScenePerformanceProfile,
  type SceneTransitionType,
  type SmartCamera2DMode,
  type SmartCameraMode,
  type SoftBodyAnchorPreset,
  type SoftBodyConfig,
  type SpriteAnimationConfig,
  type SpriteFitMode,
  type TextureSamplingMode,
  type TileBrushMode,
  type TileCollisionKind,
  type UvProjectionMode,
  type Vehicle4WConfig,
  type VehicleKind3D,
} from '../../engine/core/types';
import {
  generatePbrAssetBlobsFromImage,
  PBR_MATERIAL_PRESETS,
} from '../../engine/three3d/pbrGenerator';
import {
  ARCHETYPE_RECIPES,
  applyArchetypeToScene,
} from '../../engine/wiring/archetypes';
import { createGameObject } from '../../engine/objects/factory';
import {
  PLATFORMER_PROFILES,
  resolvePlatformerConfig,
  resolveTopDownConfig,
  type MovementProfileId,
} from '../../engine/physics/characterController2d';
import {
  createDefaultColliderForObject,
  createDefaultPolygonColliderForObject,
} from '../../engine/physics/collision2d';
import { getDescendantIds, reparentObject } from '../../engine/core/sceneGraph';
import { computeSmartColliderRectsFromBlob } from '../../engine/physics/smartAlphaCollider';
import {
  extractScriptParamsSchema,
  validateScriptSyntax,
} from '../../engine/scripting/scriptRuntime';
import {
  expandTerrainData,
  generateProceduralTerrain,
} from '../../engine/three3d/terrainSystem';
import {
  applyWaterPresetConfig,
  WATER_PRESETS,
} from '../../engine/three3d/waterEffects';
import { ensureWaterSwimFsmStates } from '../../engine/runtime/animFsmEvaluator';
import {
  computeSelectionCentroid3D,
  resolveMultiTransformTargetIds,
  translateObjects3DRelative,
} from '../../engine/three3d/multiTransform';
import type {
  NexusScriptAsset,
  PrefabDefinition,
  ProjectAssetMeta,
  ProjectMode,
} from '../../project/models/project';
import { clamp, roundTo } from '../../utils/format';
import { createId } from '../../utils/id';
import { UISkinInspector } from './UISkinInspector';
import { applySkinToUIObjects } from '../../engine/ui/skin';

interface InspectorPanelProps {
  scene: SceneData;
  scenes?: SceneData[];
  selectedObjects: GameObjectData[];
  assets: ProjectAssetMeta[];
  assetBlobs?: Map<string, Blob>;
  prefabs?: PrefabDefinition[];
  scripts?: NexusScriptAsset[];
  variables?: ProjectVariable[];
  projectMode?: ProjectMode;
  onUpdateObject: (id: string, updater: (obj: GameObjectData) => GameObjectData) => void;
  onUpdateScene: (updater: (scene: SceneData) => SceneData) => void;
  onActivateTileBrush?: () => void;
  onImportFiles?: (files: File[]) => Promise<ProjectAssetMeta[] | void>;
  onCreateAsset?: (meta: ProjectAssetMeta, blob: Blob) => Promise<void> | void;
  onCreateVariable?: (variable: ProjectVariable) => void;
  onOpenVehicleWizard?: () => void;
  onGroupSelected?: (ids: string[]) => void;
}

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const InspectorSection: React.FC<SectionProps> = ({
  title,
  defaultOpen = true,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    setOpen(defaultOpen);
  }, [title, defaultOpen]);
  return (
    <section className="border-b border-[#2b2b33]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 bg-[#1e1e23] px-3 py-2 text-left text-[11px] font-semibold text-zinc-200 hover:bg-[#24242b]"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
        )}
        <span>{title}</span>
      </button>
      {open && <div className="space-y-2.5 px-3 py-3">{children}</div>}
    </section>
  );
};

interface NumberInputRowProps {
  id: string;
  label: string;
  badge?: string;
  badgeColor?: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (val: number) => void;
}

const NumberField: React.FC<NumberInputRowProps> = ({
  id,
  label,
  badge,
  badgeColor,
  value,
  step = 1,
  min,
  max,
  onChange,
}) => {
  const displayValue = Number.isFinite(value) ? roundTo(value, 2) : 0;

  return (
    <div className="flex items-center overflow-hidden rounded border border-[#32323c] bg-[#141416] focus-within:border-blue-500">
      {badge ? (
        <label
          htmlFor={id}
          className={`flex w-6 shrink-0 items-center justify-center py-1 text-[10px] font-bold text-white select-none ${
            badgeColor ?? 'bg-[#2a2a32]'
          }`}
          title={label}
        >
          {badge}
        </label>
      ) : (
        <label
          htmlFor={id}
          className="px-2 py-1 text-[11px] text-zinc-400 select-none whitespace-nowrap"
        >
          {label}
        </label>
      )}
      <NumericInput
        id={id}
        step={step}
        min={min}
        max={max}
        precision={2}
        aria-label={label}
        value={displayValue}
        onChange={onChange}
        className="w-full min-w-0 bg-transparent px-2 py-1 font-mono text-xs tabular-nums text-zinc-100 focus:outline-none"
      />
    </div>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  scene,
  scenes = [],
  selectedObjects,
  assets,
  assetBlobs,
  prefabs = [],
  scripts = [],
  variables = [],
  projectMode = '2d',
  onUpdateObject,
  onUpdateScene,
  onActivateTileBrush,
  onImportFiles,
  onCreateAsset,
  onCreateVariable,
  onOpenVehicleWizard,
  onGroupSelected,
}) => {
  const [behaviorToAdd, setBehaviorToAdd] = useState<BehaviorType>('player_platformer');
  const [behaviorCategory, setBehaviorCategory] = useState<BehaviorCategory | 'Todas'>('Todas');
  const [behaviorQuery, setBehaviorQuery] = useState('');
  const [scriptToAdd, setScriptToAdd] = useState<string>('');
  const [sceneScriptToAdd, setSceneScriptToAdd] = useState<string>('');
  const [animModalOpen, setAnimModalOpen] = useState(false);
  const [boneStudioOpen, setBoneStudioOpen] = useState(false);
  const [softBodyStudioOpen, setSoftBodyStudioOpen] = useState(false);
  const [uvEditorOpen, setUvEditorOpen] = useState(false);
  const [spriteAnimModalOpen, setSpriteAnimModalOpen] = useState(false);
  const [imagePointsModalOpen, setImagePointsModalOpen] = useState(false);
  const [parentBoneNames, setParentBoneNames] = useState<string[]>([]);
  const [selectedArchetype, setSelectedArchetype] = useState<ArchetypeId>('collectible');
  const [archetypeNotice, setArchetypeNotice] = useState<string | null>(null);
  const [generatingPbrMaps, setGeneratingPbrMaps] = useState(false);
  const [pbrNotice, setPbrNotice] = useState<string | null>(null);
  const [pbrGenStrength, setPbrGenStrength] = useState(2.4);
  const [pbrGenRoughBase, setPbrGenRoughBase] = useState(0.55);
  const [pbrGenMetalBase, setPbrGenMetalBase] = useState(0.35);
  const [pbrGenAoStrength, setPbrGenAoStrength] = useState(1.2);
  const [waterObjToAdd, setWaterObjToAdd] = useState<string>('');
  const [vegActorToAdd, setVegActorToAdd] = useState<string>('');
  const [sbObjToAdd, setSbObjToAdd] = useState<string>('');
  const [polyDrawStatus, setPolyDrawStatus] = useState<{
    active: boolean;
    objectId: string;
    colliderId: string;
  }>({ active: false, objectId: '', colliderId: '' });
  const [multiDelta3d, setMultiDelta3d] = useState<{ dx: number; dy: number; dz: number }>({
    dx: 0,
    dy: 0,
    dz: 0,
  });

  useEffect(() => {
    const handler = (ev: Event) => {
      const d = (ev as CustomEvent<{ active: boolean; objectId: string; colliderId: string }>).detail;
      if (d) setPolyDrawStatus(d);
    };
    window.addEventListener('nexus:poly-draw-status', handler);
    return () => window.removeEventListener('nexus:poly-draw-status', handler);
  }, []);

  const singleObj = selectedObjects.length === 1 ? selectedObjects[0] : null;
  const parentObjForBones = singleObj?.parentId
    ? scene.objects.find((o) => o.id === singleObj.parentId) ?? null
    : null;
  const parentModelAssetId = useMemo(() => {
    if (!parentObjForBones) return null;
    if (parentObjForBones.mesh3d?.glbAssetId) return parentObjForBones.mesh3d.glbAssetId;
    const descSet = new Set(getDescendantIds(scene.objects, parentObjForBones.id));
    const descGlb = scene.objects.find(
      (o) => descSet.has(o.id) && o.mesh3d?.shape === 'glb' && Boolean(o.mesh3d.glbAssetId)
    );
    return descGlb?.mesh3d?.glbAssetId ?? null;
  }, [parentObjForBones, scene.objects]);

  useEffect(() => {
    let active = true;
    if (projectMode !== '3d' || !parentModelAssetId || !assetBlobs) {
      setParentBoneNames([]);
      return;
    }
    const blob = assetBlobs.get(parentModelAssetId);
    if (!blob) {
      setParentBoneNames([]);
      return;
    }
    const meta = assets.find((a) => a.id === parentModelAssetId);
    void extractModelBoneNames(blob, meta?.format || meta?.filename).then((names) => {
      if (active) setParentBoneNames(names);
    });
    return () => {
      active = false;
    };
  }, [projectMode, parentModelAssetId, assetBlobs, assets]);

  const stopEditableKeyLeak = (e: React.KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    ) {
      e.stopPropagation();
    }
  };
  const imageAssets = assets.filter((a) => (a.kind ?? 'image') === 'image');
  const model3dAssets = assets.filter((a) => a.kind === 'model3d');
  const codeScripts = scripts.filter((s) => s.kind === 'script');
  const resolvedSceneScriptId = codeScripts.some((c) => c.id === sceneScriptToAdd)
    ? sceneScriptToAdd
    : codeScripts[0]?.id ?? '';
  const resolvedObjScriptId = codeScripts.some((c) => c.id === scriptToAdd)
    ? scriptToAdd
    : codeScripts[0]?.id ?? '';
  const filteredBehaviors = searchBehaviors(behaviorQuery, behaviorCategory);
  const selectedBehaviorEntry =
    filteredBehaviors.find((b) => b.type === behaviorToAdd) ??
    filteredBehaviors[0] ??
    null;

  if (selectedObjects.length === 0) {
    const camCfg = scene.cameraConfig ?? {};
    return (
      <div
        className="flex h-full flex-col bg-[#1a1a1e] overflow-y-auto"
        onKeyDown={stopEditableKeyLeak}
      >
        <div className="border-b border-[#2e2e36] bg-[#16161a] px-3 py-2.5 text-xs font-semibold text-zinc-200">
          Inspector · Escena
        </div>

        <InspectorSection title="Propiedades de escena">
          <div className="space-y-1">
            <label htmlFor="scene-name" className="block text-[11px] text-zinc-400">
              Nombre de la escena
            </label>
            <input
              id="scene-name"
              type="text"
              value={scene.name}
              onChange={(e) =>
                onUpdateScene((s) => ({ ...s, name: e.target.value }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="scene-kind" className="block text-[11px] text-zinc-400">
              Rol / Tipo de escena
            </label>
            <select
              id="scene-kind"
              value={scene.kind ?? 'level'}
              onChange={(e) =>
                onUpdateScene((s) => ({ ...s, kind: e.target.value as SceneKind }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            >
              {(Object.keys(SCENE_KIND_LABELS) as SceneKind[]).map((k) => (
                <option key={k} value={k}>
                  {SCENE_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          {scenes.length > 1 && (
            <div className="space-y-1">
              <label htmlFor="scene-next" className="block text-[11px] text-zinc-400">
                Siguiente escena / nivel (nextLevel)
              </label>
              <select
                id="scene-next"
                value={scene.nextSceneId ?? ''}
                onChange={(e) =>
                  onUpdateScene((s) => ({
                    ...s,
                    nextSceneId: e.target.value || null,
                  }))
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Automático (siguiente en orden)</option>
                {scenes
                  .filter((sc) => sc.id !== scene.id)
                  .map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="scene-bg" className="block text-[11px] text-zinc-400">
              Color de fondo
            </label>
            <div className="flex items-center gap-2">
              <input
                id="scene-bg"
                type="color"
                value={scene.backgroundColor}
                onChange={(e) =>
                  onUpdateScene((s) => ({ ...s, backgroundColor: e.target.value }))
                }
                className="h-7 w-9 cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
              <input
                type="text"
                aria-label="Color hexadecimal de escena"
                value={scene.backgroundColor}
                onChange={(e) =>
                  onUpdateScene((s) => ({ ...s, backgroundColor: e.target.value }))
                }
                className="flex-1 rounded border border-[#32323c] bg-[#141416] px-2.5 py-1 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={scene.gridVisible}
                onChange={(e) =>
                  onUpdateScene((s) => ({ ...s, gridVisible: e.target.checked }))
                }
                className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
              />
              <span>Mostrar cuadrícula</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={scene.snapToGrid}
                onChange={(e) =>
                  onUpdateScene((s) => ({ ...s, snapToGrid: e.target.checked }))
                }
                className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
              />
              <span>Ajustar a rejilla</span>
            </label>
          </div>

          <NumberField
            id="scene-grid-size"
            label="Tamaño rejilla (px)"
            value={scene.gridSize}
            min={8}
            max={256}
            step={8}
            onChange={(val) =>
              onUpdateScene((s) => ({ ...s, gridSize: Math.max(8, Math.round(val)) }))
            }
          />

          <div className="space-y-1 pt-1">
            <label htmlFor="scene-perf-profile" className="block text-[11px] text-zinc-400">
              Perfil de rendimiento (60 FPS)
            </label>
            <select
              id="scene-perf-profile"
              value={scene.performanceProfile ?? 'balanced_60'}
              onChange={(e) =>
                onUpdateScene((s) => ({
                  ...s,
                  performanceProfile: e.target.value as ScenePerformanceProfile,
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="balanced_60">Equilibrado 60 FPS (Recomendado)</option>
              <option value="ultra_fast">Ultra Rápido (Móvil / Gama baja)</option>
              <option value="high_quality">Alta Calidad (DPR 2x / Sombras HD)</option>
            </select>
          </div>

          {projectMode !== '3d' && (
            <label
              className="flex items-center gap-2 pt-1 text-xs text-zinc-300 cursor-pointer"
              title="Ordena automáticamente sprites y objetos por su posición Y inferior (pies) para dar profundidad real Top-Down o Isométrica."
            >
              <input
                type="checkbox"
                checked={Boolean(scene.ySortEnabled)}
                onChange={(e) =>
                  onUpdateScene((s) => ({ ...s, ySortEnabled: e.target.checked }))
                }
                className="rounded border-zinc-600 bg-[#141416] accent-cyan-500"
              />
              <span>Orden Y automático (Y-Sort profundidad 2D)</span>
            </label>
          )}
        </InspectorSection>

        {projectMode !== '3d' && (() => {
          const camMode: SmartCamera2DMode =
            camCfg.mode2d ?? (camCfg.followObjectId ? 'follow_smooth' : 'fixed');
          const curMinX = Number(camCfg.worldMinX ?? 0) || 0;
          const curMinY = Number(camCfg.worldMinY ?? 0) || 0;
          const curW = Math.max(1280 + Math.abs(curMinX), Number(camCfg.worldWidth ?? 1280) || 1280);
          const curH = Math.max(720 + Math.abs(curMinY), Number(camCfg.worldHeight ?? 720) || 720);
          const patchCam = (patch: Partial<NonNullable<SceneData['cameraConfig']>>) =>
            onUpdateScene((s) => ({
              ...s,
              cameraConfig: { ...s.cameraConfig, ...patch },
            }));
          return (
          <InspectorSection title="Cámara 2D Inteligente y Nivel Expandible" defaultOpen={true}>
            <div className="space-y-1">
              <label htmlFor="cam-mode-2d" className="block text-[11px] text-zinc-400">
                Modo de cámara 2D
              </label>
              <select
                id="cam-mode-2d"
                value={camMode}
                onChange={(e) => {
                  const nextMode = e.target.value as SmartCamera2DMode;
                  patchCam({
                    mode2d: nextMode,
                    isometricGrid: nextMode === 'follow_isometric' ? true : camCfg.isometricGrid,
                  });
                }}
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="fixed">Fija en escenario</option>
                <option value="follow_smooth">Seguimiento suave (Plataformas / Top-Down)</option>
                <option value="follow_side">Vista Lateral (Side-Scroller + Look-Ahead)</option>
                <option value="follow_isometric">Vista Isométrica 2D (Seguimiento + Rejilla Iso)</option>
                <option value="deadzone">Zona Muerta (Deadzone)</option>
                <option value="room_snap">Salto por Habitaciones (Room Snap)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="cam-follow" className="block text-[11px] text-zinc-400">
                Seguir objeto en ejecución
              </label>
              <select
                id="cam-follow"
                value={camCfg.followObjectId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  patchCam({
                    followObjectId: nextId,
                    mode2d: nextId
                      ? camMode === 'fixed'
                        ? 'follow_smooth'
                        : camMode
                      : 'fixed',
                  });
                }}
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Cámara fija / Sin objetivo</option>
                {scene.objects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                id="cam-zoom-2d"
                label="Zoom runtime"
                value={camCfg.zoom2d ?? camCfg.zoom ?? 1}
                min={0.25}
                max={4}
                step={0.05}
                onChange={(zoom2d) => patchCam({ zoom2d: Math.max(0.25, Math.min(4, zoom2d)) })}
              />
              <NumberField
                id="cam-lerp"
                label="Suavizado (Lerp)"
                value={camCfg.lerp ?? 0.14}
                min={0.02}
                max={1}
                step={0.02}
                onChange={(lerp) => patchCam({ lerp })}
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                id="cam-offset-x"
                label="Desfase X"
                value={camCfg.offsetX ?? 0}
                min={-1200}
                max={1200}
                onChange={(offsetX) => patchCam({ offsetX })}
              />
              <NumberField
                id="cam-offset-y"
                label="Desfase Y"
                value={camCfg.offsetY ?? 0}
                min={-1200}
                max={1200}
                onChange={(offsetY) => patchCam({ offsetY })}
              />
            </div>

            {camMode !== 'fixed' && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField
                    id="cam-dz-w"
                    label="Zona muerta X"
                    value={camCfg.deadzoneW ?? 60}
                    min={0}
                    max={600}
                    onChange={(deadzoneW) => patchCam({ deadzoneW })}
                  />
                  <NumberField
                    id="cam-dz-h"
                    label="Zona muerta Y"
                    value={camCfg.deadzoneH ?? 40}
                    min={0}
                    max={600}
                    onChange={(deadzoneH) => patchCam({ deadzoneH })}
                  />
                </div>

                {(camMode === 'follow_side' || camMode === 'follow_isometric') && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumberField
                      id="cam-look-x"
                      label="Anticipación X"
                      value={camCfg.lookAheadX ?? (camMode === 'follow_side' ? 110 : 45)}
                      min={0}
                      max={400}
                      onChange={(lookAheadX) => patchCam({ lookAheadX })}
                    />
                    <NumberField
                      id="cam-look-y"
                      label="Anticipación Y"
                      value={camCfg.lookAheadY ?? (camMode === 'follow_side' ? 24 : 30)}
                      min={0}
                      max={400}
                      onChange={(lookAheadY) => patchCam({ lookAheadY })}
                    />
                  </div>
                )}
              </>
            )}

            <div className="space-y-1.5 rounded border border-[#2d2d37] bg-[#141418] p-2">
              <div className="text-[11px] font-semibold text-emerald-300">
                Nivel / Mundo 2D Expandible (Horizontal y Vertical)
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(camCfg.clampToBounds)}
                  onChange={(e) => patchCam({ clampToBounds: e.target.checked })}
                  className="rounded border-zinc-600 bg-[#141416] accent-emerald-500"
                />
                <span>Limitar cámara al mundo expandible</span>
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <NumberField
                  id="cam-world-min-x"
                  label="Inicio Izq (minX)"
                  value={curMinX}
                  min={-20000}
                  max={0}
                  step={160}
                  onChange={(worldMinX) => {
                    const safeMinX = Math.min(0, worldMinX);
                    patchCam({
                      worldMinX: safeMinX,
                      worldWidth: Math.max(curW, 1280 + Math.abs(safeMinX)),
                    });
                  }}
                />
                <NumberField
                  id="cam-world-min-y"
                  label="Inicio Arriba (minY)"
                  value={curMinY}
                  min={-20000}
                  max={0}
                  step={120}
                  onChange={(worldMinY) => {
                    const safeMinY = Math.min(0, worldMinY);
                    patchCam({
                      worldMinY: safeMinY,
                      worldHeight: Math.max(curH, 720 + Math.abs(safeMinY)),
                    });
                  }}
                />
                <NumberField
                  id="cam-world-w"
                  label="Ancho Total (W)"
                  value={curW}
                  min={640}
                  max={40000}
                  step={160}
                  onChange={(worldWidth) => patchCam({ worldWidth })}
                />
                <NumberField
                  id="cam-world-h"
                  label="Alto Total (H)"
                  value={curH}
                  min={360}
                  max={40000}
                  step={120}
                  onChange={(worldHeight) => patchCam({ worldHeight })}
                />
              </div>

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    patchCam({
                      clampToBounds: true,
                      worldMinX: curMinX - 1280,
                      worldWidth: curW + 1280,
                    })
                  }
                  className="rounded border border-emerald-500/35 bg-emerald-600/15 px-1.5 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-600/25"
                >
                  ← Izq +1280
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchCam({
                      clampToBounds: true,
                      worldWidth: Math.min(40000, curW + 1280),
                    })
                  }
                  className="rounded border border-emerald-500/35 bg-emerald-600/15 px-1.5 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-600/25"
                >
                  → Der +1280
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchCam({
                      clampToBounds: true,
                      worldMinY: curMinY - 720,
                      worldHeight: curH + 720,
                    })
                  }
                  className="rounded border border-emerald-500/35 bg-emerald-600/15 px-1.5 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-600/25"
                >
                  ↑ Arriba +720
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchCam({
                      clampToBounds: true,
                      worldHeight: Math.min(40000, curH + 720),
                    })
                  }
                  className="rounded border border-emerald-500/35 bg-emerald-600/15 px-1.5 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-600/25"
                >
                  ↓ Abajo +720
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  patchCam({
                    worldMinX: 0,
                    worldMinY: 0,
                    worldWidth: 1280,
                    worldHeight: 720,
                  })
                }
                className="w-full rounded border border-[#343440] bg-[#1b1b22] px-2 py-1 text-[10px] text-zinc-300 hover:bg-[#24242d]"
              >
                Restablecer límites a 1 pantalla
              </button>
            </div>

            <div className="space-y-1.5 border-t border-[#2d2d37] pt-1.5">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(camCfg.isometricGrid)}
                  onChange={(e) => patchCam({ isometricGrid: e.target.checked })}
                  className="rounded border-zinc-600 bg-[#141416] accent-cyan-500"
                />
                <span>Rejilla Isométrica 2D (Diamante 2:1)</span>
              </label>
              {camCfg.isometricGrid && (
                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField
                    id="cam-iso-w"
                    label="Celda Iso W"
                    value={camCfg.isoTileWidth ?? Math.max(32, scene.gridSize * 2)}
                    min={24}
                    max={512}
                    onChange={(isoTileWidth) => patchCam({ isoTileWidth })}
                  />
                  <NumberField
                    id="cam-iso-h"
                    label="Celda Iso H"
                    value={camCfg.isoTileHeight ?? Math.max(16, scene.gridSize)}
                    min={12}
                    max={256}
                    onChange={(isoTileHeight) => patchCam({ isoTileHeight })}
                  />
                </div>
              )}
            </div>
          </InspectorSection>
          );
        })()}

        {projectMode !== '3d' && (
          <InspectorSection title="Capas Parallax 2D (Fondo Multicapa)" defaultOpen={false}>
            <p className="text-[10px] text-zinc-400 leading-relaxed">
              Añade cielos, nubes o montañas repetidas que se desplazan a distinta velocidad respecto a la cámara y auto-desplazamiento continuo.
            </p>
            <div className="space-y-2">
              {(scene.parallaxLayers ?? []).map((layer, idx) => (
                <div
                  key={layer.id}
                  className="space-y-1.5 rounded border border-[#2d2d38] bg-[#141418] p-2"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <input
                      type="text"
                      value={layer.name}
                      onChange={(e) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, name: e.target.value } : l
                          ),
                        }))
                      }
                      className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#101014] px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 focus:border-cyan-500 focus:outline-none"
                    />
                    <label className="flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={layer.visible !== false}
                        onChange={(e) =>
                          onUpdateScene((s) => ({
                            ...s,
                            parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                              l.id === layer.id ? { ...l, visible: e.target.checked } : l
                            ),
                          }))
                        }
                        className="accent-cyan-500"
                      />
                      Ver
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).filter((l) => l.id !== layer.id),
                        }))
                      }
                      className="rounded p-1 text-red-400 hover:bg-red-500/15"
                      title="Eliminar capa parallax"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <select
                    value={layer.assetId ?? ''}
                    onChange={(e) =>
                      onUpdateScene((s) => ({
                        ...s,
                        parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                          l.id === layer.id ? { ...l, assetId: e.target.value || null } : l
                        ),
                      }))
                    }
                    className="w-full rounded border border-[#32323c] bg-[#101014] px-2 py-1 text-[11px] text-zinc-100 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="">Selecciona imagen de fondo...</option>
                    {imageAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.width}×{a.height})
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-3 gap-1">
                    <NumberField
                      id={`px-fx-${idx}`}
                      label="Factor X"
                      value={layer.factorX}
                      min={0}
                      max={2}
                      step={0.05}
                      onChange={(factorX) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, factorX } : l
                          ),
                        }))
                      }
                    />
                    <NumberField
                      id={`px-fy-${idx}`}
                      label="Factor Y"
                      value={layer.factorY}
                      min={0}
                      max={2}
                      step={0.05}
                      onChange={(factorY) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, factorY } : l
                          ),
                        }))
                      }
                    />
                    <NumberField
                      id={`px-sc-${idx}`}
                      label="Escala"
                      value={layer.scale}
                      min={0.1}
                      max={10}
                      step={0.1}
                      onChange={(scale) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, scale: Math.max(0.1, scale) } : l
                          ),
                        }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    <NumberField
                      id={`px-asx-${idx}`}
                      label="Auto X px/s"
                      value={layer.autoScrollX ?? 0}
                      min={-500}
                      max={500}
                      step={5}
                      onChange={(autoScrollX) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, autoScrollX } : l
                          ),
                        }))
                      }
                    />
                    <NumberField
                      id={`px-oy-${idx}`}
                      label="Desfase Y"
                      value={layer.offsetY ?? 0}
                      min={-4000}
                      max={4000}
                      step={10}
                      onChange={(offsetY) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, offsetY } : l
                          ),
                        }))
                      }
                    />
                    <NumberField
                      id={`px-op-${idx}`}
                      label="Opacidad"
                      value={layer.opacity ?? 1}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(opacity) =>
                        onUpdateScene((s) => ({
                          ...s,
                          parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                            l.id === layer.id ? { ...l, opacity: clamp(opacity, 0, 1) } : l
                          ),
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-zinc-300">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={layer.repeatX !== false}
                        onChange={(e) =>
                          onUpdateScene((s) => ({
                            ...s,
                            parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                              l.id === layer.id ? { ...l, repeatX: e.target.checked } : l
                            ),
                          }))
                        }
                        className="accent-cyan-500"
                      />
                      <span>Repetir X</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={layer.repeatY !== false}
                        onChange={(e) =>
                          onUpdateScene((s) => ({
                            ...s,
                            parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                              l.id === layer.id ? { ...l, repeatY: e.target.checked } : l
                            ),
                          }))
                        }
                        className="accent-cyan-500"
                      />
                      <span>Repetir Y</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <span>Z:</span>
                      <NumericInput
                        value={layer.zIndex ?? idx}
                        step={1}
                        onChange={(zIndex) =>
                          onUpdateScene((s) => ({
                            ...s,
                            parallaxLayers: (s.parallaxLayers ?? []).map((l) =>
                              l.id === layer.id ? { ...l, zIndex: Math.round(zIndex) } : l
                            ),
                          }))
                        }
                        className="w-12 rounded border border-[#32323c] bg-[#101014] px-1 py-0.5 text-right font-mono text-[10px] text-zinc-100"
                      />
                    </div>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() => {
                  const nextIndex = (scene.parallaxLayers ?? []).length;
                  const newLayer: ParallaxLayer2D = {
                    id: `plx_${Date.now().toString(36)}_${nextIndex}`,
                    name: `Capa Parallax ${nextIndex + 1}`,
                    assetId: imageAssets[0]?.id ?? null,
                    factorX: Math.max(0.05, Number((0.15 + nextIndex * 0.2).toFixed(2))),
                    factorY: 0.05,
                    autoScrollX: 0,
                    autoScrollY: 0,
                    offsetX: 0,
                    offsetY: 0,
                    scale: 1,
                    opacity: 1,
                    repeatX: true,
                    repeatY: true,
                    zIndex: nextIndex,
                    visible: true,
                  };
                  onUpdateScene((s) => ({
                    ...s,
                    parallaxLayers: [...(s.parallaxLayers ?? []), newLayer],
                  }));
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-600/15 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-600/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir Capa Parallax
              </button>
            </div>
          </InspectorSection>
        )}

        <InspectorSection title="Contexto de Escena y Multijugador" defaultOpen={false}>
          {(() => {
            const mp = scene.multiplayer ?? {
              enabled: false,
              roomId: 'sala_global',
              maxPlayers: 16,
              syncRateHz: 12,
              autoShard: true,
              serverUrl: '',
            };
            const patchMp = (patch: Partial<NonNullable<SceneData['multiplayer']>>) =>
              onUpdateScene((s) => ({
                ...s,
                multiplayer: {
                  enabled: s.multiplayer?.enabled ?? false,
                  roomId: s.multiplayer?.roomId ?? 'sala_global',
                  maxPlayers: s.multiplayer?.maxPlayers ?? 16,
                  syncRateHz: s.multiplayer?.syncRateHz ?? 12,
                  autoShard: s.multiplayer?.autoShard ?? true,
                  serverUrl: s.multiplayer?.serverUrl ?? '',
                  ...patch,
                },
              }));

            return (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label htmlFor="scene-context-type" className="block text-[11px] text-zinc-400">
                    Contexto de ejecución aislado
                  </label>
                  <select
                    id="scene-context-type"
                    value={scene.sceneContext ?? 'gameplay'}
                    onChange={(e) =>
                      onUpdateScene((s) => ({
                        ...s,
                        sceneContext: e.target.value as SceneContextType,
                      }))
                    }
                    className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                  >
                    {(Object.keys(SCENE_CONTEXT_LABELS) as SceneContextType[]).map((ctxKey) => (
                      <option key={ctxKey} value={ctxKey}>
                        {SCENE_CONTEXT_LABELS[ctxKey]}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-zinc-500 leading-snug">
                    Aísla controles de menú, pausa o inventario para que no activen físicas ni muevan al jugador.
                  </p>
                </div>

                <div className="rounded border border-sky-500/30 bg-sky-950/20 p-2 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-sky-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(mp.enabled)}
                      onChange={(e) => patchMp({ enabled: e.target.checked })}
                      className="rounded border-zinc-600 bg-[#141416] accent-sky-500"
                    />
                    <Wifi className="h-3.5 w-3.5 text-sky-400" />
                    <span>Multijugador en Tiempo Real (WebSocket)</span>
                  </label>

                  {mp.enabled && (
                    <div className="space-y-1.5 pt-1">
                      <div className="space-y-0.5">
                        <label htmlFor="mp-room-id" className="block text-[10px] text-zinc-400">
                          ID de sala / instancia
                        </label>
                        <input
                          id="mp-room-id"
                          type="text"
                          value={mp.roomId}
                          onChange={(e) => patchMp({ roomId: e.target.value })}
                          className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs font-mono text-zinc-100"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <NumberField
                          id="mp-max-players"
                          label="Máx. jugadores"
                          value={mp.maxPlayers ?? 16}
                          min={2}
                          max={32}
                          onChange={(maxPlayers) => patchMp({ maxPlayers })}
                        />
                        <NumberField
                          id="mp-sync-hz"
                          label="Sync Hz"
                          value={mp.syncRateHz ?? 12}
                          min={2}
                          max={30}
                          onChange={(syncRateHz) => patchMp({ syncRateHz })}
                        />
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={mp.autoShard !== false}
                          onChange={(e) => patchMp({ autoShard: e.target.checked })}
                          className="accent-sky-500"
                        />
                        <span>Auto-sharding si la sala se llena</span>
                      </label>
                      <div className="space-y-0.5">
                        <label htmlFor="mp-server-url" className="block text-[10px] text-zinc-400">
                          Servidor WS personalizado (vacío = mismo origen)
                        </label>
                        <input
                          id="mp-server-url"
                          type="text"
                          placeholder="wss://mi-servidor.com/ws/multiplayer"
                          value={mp.serverUrl ?? ''}
                          onChange={(e) => patchMp({ serverUrl: e.target.value })}
                          className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] font-mono text-zinc-100 placeholder:text-zinc-600"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </InspectorSection>

        <InspectorSection title="Música de fondo de la escena" defaultOpen={true}>
          {(() => {
            const audioList = assets.filter((a) => a.kind === 'audio');
            const bgm = scene.backgroundMusic ?? {
              assetId: null,
              volume: 0.8,
              loop: true,
              autoPlay: true,
              keepPlayingIfSameTrack: true,
            };
            const patchBgm = (patch: Partial<NonNullable<SceneData['backgroundMusic']>>) => {
              onUpdateScene((s) => ({
                ...s,
                backgroundMusic: {
                  assetId: s.backgroundMusic?.assetId ?? null,
                  volume: s.backgroundMusic?.volume ?? 0.8,
                  loop: s.backgroundMusic?.loop ?? true,
                  autoPlay: s.backgroundMusic?.autoPlay ?? true,
                  keepPlayingIfSameTrack: s.backgroundMusic?.keepPlayingIfSameTrack ?? true,
                  ...patch,
                },
              }));
            };
            return (
              <div className="space-y-2">
                <div className="space-y-1">
                  <label htmlFor="scene-bgm-asset" className="block text-[11px] text-zinc-400">
                    Pista musical (importada desde PC)
                  </label>
                  <select
                    id="scene-bgm-asset"
                    value={bgm.assetId ?? ''}
                    onChange={(e) => patchBgm({ assetId: e.target.value || null })}
                    className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="">Sin música de fondo</option>
                    {audioList.map((a) => (
                      <option key={a.id} value={a.id}>
                        🎵 {a.name} ({a.format.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  {audioList.length === 0 && (
                    <p className="text-[10px] text-zinc-500">
                      Importa un MP3, WAV o OGG usando "+ Audio" en Recursos o en la pestaña Audio inferior.
                    </p>
                  )}
                </div>

                <NumberField
                  id="scene-bgm-vol"
                  label="Volumen"
                  value={bgm.volume ?? 0.8}
                  min={0}
                  max={1.5}
                  step={0.05}
                  onChange={(volume) => patchBgm({ volume })}
                />

                <div className="space-y-1 text-xs text-zinc-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bgm.loop !== false}
                      onChange={(e) => patchBgm({ loop: e.target.checked })}
                      className="accent-sky-500"
                    />
                    <span>Repetir en bucle</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bgm.autoPlay !== false}
                      onChange={(e) => patchBgm({ autoPlay: e.target.checked })}
                      className="accent-sky-500"
                    />
                    <span>Iniciar al cargar escena</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-zinc-400">
                    <input
                      type="checkbox"
                      checked={bgm.keepPlayingIfSameTrack !== false}
                      onChange={(e) => patchBgm({ keepPlayingIfSameTrack: e.target.checked })}
                      className="accent-sky-500"
                    />
                    <span>No reiniciar si otra escena usa la misma pista</span>
                  </label>
                </div>
              </div>
            );
          })()}
        </InspectorSection>

        <InspectorSection title="Iluminación Inteligente y Rebote" defaultOpen={projectMode === '3d'}>
          {(() => {
            const lighting: SceneLightingConfig = scene.lighting ?? {
              ambientColor: '#b7c7e8',
              ambientIntensity: 0.48,
              smartBounce: true,
              bounceIntensity: 0.65,
              skyColor: '#8cb8ff',
              groundColor: '#2d2722',
              sunColor: '#fff5dd',
              sunIntensity: 1.45,
              fogEnabled: projectMode === '3d',
              fogColor: scene.backgroundColor || '#131622',
              fogNear: 20,
              fogFar: 90,
            };
            const patchLighting = (patch: Partial<SceneLightingConfig>) => {
              onUpdateScene((s) => ({
                ...s,
                lighting: {
                  ...lighting,
                  ...patch,
                },
              }));
            };
            return (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <span className="mb-1 flex items-center gap-1 text-[10px] text-zinc-400">
                      <Sun className="h-3 w-3 text-amber-300" /> Sol
                    </span>
                    <input
                      type="color"
                      aria-label="Color de luz solar"
                      value={lighting.sunColor}
                      onChange={(e) => patchLighting({ sunColor: e.target.value })}
                      className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] text-zinc-400">Cielo (Rebote)</span>
                    <input
                      type="color"
                      aria-label="Color cielo rebote"
                      value={lighting.skyColor}
                      onChange={(e) => patchLighting({ skyColor: e.target.value })}
                      className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] text-zinc-400">Suelo (Rebote)</span>
                    <input
                      type="color"
                      aria-label="Color suelo rebote"
                      value={lighting.groundColor}
                      onChange={(e) => patchLighting({ groundColor: e.target.value })}
                      className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField
                    id="scene-light-sun-int"
                    label="Int. Sol"
                    value={lighting.sunIntensity}
                    min={0}
                    max={5}
                    step={0.1}
                    onChange={(sunIntensity) => patchLighting({ sunIntensity })}
                  />
                  <NumberField
                    id="scene-light-amb-int"
                    label="Int. Amb."
                    value={lighting.ambientIntensity}
                    min={0}
                    max={3}
                    step={0.05}
                    onChange={(ambientIntensity) => patchLighting({ ambientIntensity })}
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lighting.smartBounce}
                    onChange={(e) => patchLighting({ smartBounce: e.target.checked })}
                    className="accent-amber-500"
                  />
                  <span>Rebote de luz inteligente (GI aproximada)</span>
                </label>

                {lighting.smartBounce && (
                  <NumberField
                    id="scene-light-bounce-int"
                    label="Intensidad de rebote"
                    value={lighting.bounceIntensity}
                    min={0}
                    max={2}
                    step={0.05}
                    onChange={(bounceIntensity) => patchLighting({ bounceIntensity })}
                  />
                )}

                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lighting.fogEnabled}
                    onChange={(e) => patchLighting({ fogEnabled: e.target.checked })}
                    className="accent-sky-500"
                  />
                  <span>Niebla atmosférica (Fog 3D)</span>
                </label>

                {lighting.fogEnabled && (
                  <div className="grid grid-cols-3 gap-1.5 items-center">
                    <input
                      type="color"
                      aria-label="Color de niebla"
                      value={lighting.fogColor}
                      onChange={(e) => patchLighting({ fogColor: e.target.value })}
                      className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                    />
                    <NumberField
                      id="scene-fog-near"
                      label="Cerca"
                      value={lighting.fogNear}
                      min={1}
                      max={200}
                      onChange={(fogNear) => patchLighting({ fogNear })}
                    />
                    <NumberField
                      id="scene-fog-far"
                      label="Lejos"
                      value={lighting.fogFar}
                      min={5}
                      max={400}
                      onChange={(fogFar) => patchLighting({ fogFar })}
                    />
                  </div>
                )}

                {projectMode === '3d' && (
                  <div className="space-y-2 border-t border-[#2a2a33] pt-2">
                    <label className="flex items-center gap-2 text-xs text-sky-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(lighting.dayNightEnabled)}
                        onChange={(e) =>
                          patchLighting({
                            dayNightEnabled: e.target.checked,
                            timeOfDay: lighting.timeOfDay ?? 12.5,
                            cloudsEnabled: lighting.cloudsEnabled ?? true,
                          })
                        }
                        className="accent-sky-500"
                      />
                      <span>Domo de Cielo y Ciclo Día/Noche 3D</span>
                    </label>
                    {lighting.dayNightEnabled && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="text-zinc-400">Hora</span>
                          <input
                            type="range"
                            min={0}
                            max={24}
                            step={0.25}
                            aria-label="Hora del día"
                            value={lighting.timeOfDay ?? 12.5}
                            onChange={(e) => patchLighting({ timeOfDay: Number(e.target.value) })}
                            className="flex-1 accent-amber-400"
                          />
                          <span className="w-11 text-right font-mono text-amber-200">
                            {Math.floor(lighting.timeOfDay ?? 12.5)
                              .toString()
                              .padStart(2, '0')}
                            :
                            {Math.round(((lighting.timeOfDay ?? 12.5) % 1) * 60)
                              .toString()
                              .padStart(2, '0')}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 items-center">
                          <NumberField
                            id="scene-day-speed"
                            label="Vel. ciclo (h/s)"
                            value={lighting.dayCycleSpeed ?? 0}
                            min={0}
                            max={4}
                            step={0.01}
                            onChange={(dayCycleSpeed) => patchLighting({ dayCycleSpeed })}
                          />
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={lighting.cloudsEnabled !== false}
                              onChange={(e) => patchLighting({ cloudsEnabled: e.target.checked })}
                              className="accent-sky-500"
                            />
                            <span>Nubes 3D</span>
                          </label>
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          {(lighting.dayCycleSpeed ?? 0) <= 0.001
                            ? 'Ciclo pausado (hora fija)'
                            : `Ciclo 24h completo: ${(24 / (lighting.dayCycleSpeed ?? 0.04) / 60).toFixed(1)} min (${Math.round(24 / (lighting.dayCycleSpeed ?? 0.04))} s)`}
                        </div>
                        {lighting.cloudsEnabled !== false && (
                          <div className="space-y-1.5 rounded border border-sky-500/25 bg-sky-500/5 p-1.5">
                            <div className="text-[10px] font-semibold text-sky-300">
                              Personalización de Nubes
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <NumberField
                                id="sky-cloud-speed"
                                label="Vel. nubes"
                                value={lighting.cloudSpeed ?? 0.006}
                                min={0}
                                max={0.06}
                                step={0.002}
                                onChange={(cloudSpeed) => patchLighting({ cloudSpeed })}
                              />
                              <NumberField
                                id="sky-cloud-density"
                                label="Densidad"
                                value={lighting.cloudDensity ?? 0.55}
                                min={0}
                                max={1}
                                step={0.05}
                                onChange={(cloudDensity) => patchLighting({ cloudDensity })}
                              />
                              <NumberField
                                id="sky-cloud-scale"
                                label="Escala"
                                value={lighting.cloudScale ?? 1.0}
                                min={0.4}
                                max={2.8}
                                step={0.1}
                                onChange={(cloudScale) => patchLighting({ cloudScale })}
                              />
                              <NumberField
                                id="sky-cloud-opacity"
                                label="Opacidad"
                                value={lighting.cloudOpacity ?? 0.55}
                                min={0}
                                max={1}
                                step={0.05}
                                onChange={(cloudOpacity) => patchLighting({ cloudOpacity })}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-zinc-300">
                              <span>Color de nubes</span>
                              <input
                                type="color"
                                aria-label="Color de nubes"
                                value={lighting.cloudTint ?? '#f8fafc'}
                                onChange={(e) => patchLighting({ cloudTint: e.target.value })}
                                className="h-6 w-12 rounded border border-[#32323c] bg-[#141416] p-0.5"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-1 pt-1">
                      <label htmlFor="scene-skydome-asset" className="block text-[10px] text-zinc-400">
                        SkyDome 360° Equirectangular (HDRI / Imagen)
                      </label>
                      <select
                        id="scene-skydome-asset"
                        value={lighting.skyDomeAssetId ?? ''}
                        onChange={(e) => patchLighting({ skyDomeAssetId: e.target.value || null })}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                      >
                        <option value="">(Usar color o cielo procedural)</option>
                        {imageAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            🌐 {a.name} ({a.width}×{a.height})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </InspectorSection>

        {projectMode === '3d' && (
          <InspectorSection title="Mundo 3D, Naturaleza y NavMesh IA" defaultOpen>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateScene((s) => ({
                    ...s,
                    objects: [
                      ...s.objects,
                      createGameObject('mesh_3d', s.objects, {
                        name: 'Terreno_Procedural',
                        shape3d: 'terrain',
                        x3d: 0,
                        y3d: 0,
                        z3d: 0,
                      }),
                    ],
                  }))
                }
                className="inline-flex items-center justify-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-600/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-600/25"
              >
                <Mountain className="h-3.5 w-3.5" />
                <span>+ Terreno Procedural (Esculpible)</span>
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScene((s) => {
                      const nextWater = createGameObject('mesh_3d', s.objects, {
                        name: 'Oceano_Playa',
                        shape3d: 'water',
                        x3d: 0,
                        y3d: -0.25,
                        z3d: 0,
                      });
                      const updatedObjs = s.objects.map((o) => {
                        if (!o.animStateMachine) return o;
                        const fsmRes = ensureWaterSwimFsmStates(
                          o.animStateMachine,
                          o.mesh3d?.clipNames ?? [],
                          createId
                        );
                        return fsmRes.changed ? { ...o, animStateMachine: fsmRes.config } : o;
                      });
                      return {
                        ...s,
                        objects: [...updatedObjs, nextWater],
                      };
                    })
                  }
                  className="inline-flex items-center justify-center gap-1 rounded border border-cyan-500/40 bg-cyan-600/15 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-600/25"
                >
                  <Droplets className="h-3.5 w-3.5" />
                  <span>+ Agua / Océano</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScene((s) => {
                      const wfObj = createGameObject('mesh_3d', s.objects, {
                        name: 'Cascada_3D',
                        shape3d: 'water',
                        x3d: 0,
                        y3d: 5.5,
                        z3d: -6,
                      });
                      wfObj.mesh3d = {
                        ...wfObj.mesh3d!,
                        waterConfig: applyWaterPresetConfig('waterfall', wfObj.mesh3d?.waterConfig, false),
                      };
                      const updatedObjs = s.objects.map((o) => {
                        if (!o.animStateMachine) return o;
                        const fsmRes = ensureWaterSwimFsmStates(
                          o.animStateMachine,
                          o.mesh3d?.clipNames ?? [],
                          createId
                        );
                        return fsmRes.changed ? { ...o, animStateMachine: fsmRes.config } : o;
                      });
                      return {
                        ...s,
                        objects: [...updatedObjs, wfObj],
                      };
                    })
                  }
                  className="inline-flex items-center justify-center gap-1 rounded border border-sky-500/40 bg-sky-600/15 px-2 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-600/25"
                >
                  <Waves className="h-3.5 w-3.5" />
                  <span>+ Cascada</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateScene((s) => ({
                    ...s,
                    objects: [
                      ...s.objects,
                      createGameObject('mesh_3d', s.objects, {
                        name: 'Hierba_Viento',
                        shape3d: 'grass_field',
                        x3d: 0,
                        y3d: 0,
                        z3d: 0,
                      }),
                    ],
                  }))
                }
                className="inline-flex items-center justify-center gap-1 rounded border border-lime-500/40 bg-lime-600/15 px-2 py-1 text-[11px] font-medium text-lime-200 hover:bg-lime-600/25"
              >
                <Sprout className="h-3.5 w-3.5" />
                <span>+ Hierba Viento</span>
              </button>
            </div>

            <div className="space-y-1.5 rounded border border-[#2f2f38] bg-[#151519] p-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-cyan-300">Mapa IA (NavMesh)</span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {scene.navMesh
                    ? `${scene.navMesh.cols}×${scene.navMesh.rows} celdas`
                    : 'Sin hornear'}
                </span>
              </div>
              {scene.navMesh &&
                scene.objects.some((o) => o.type === 'mesh_3d' && o.aiAgent?.enabled) &&
                scene.navMesh.walkable.every((w) => w === 0) && (
                  <p className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
                    El NavMesh actual no tiene celdas transitables. Marca el suelo como "Terreno transitable" y pulsa Actualizar.
                  </p>
                )}
              <button
                type="button"
                onClick={() => {
                  const nav = buildNavMeshFromScene(scene, { cellSize: 1.2, maxSlopeDeg: 45 });
                  onUpdateScene((s) => ({ ...s, navMesh: nav }));
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{scene.navMesh ? 'Actualizar Mapa IA (NavMesh)' : 'Crear Mapa IA (NavMesh)'}</span>
              </button>
            </div>
          </InspectorSection>
        )}

        <InspectorSection
          title={`Scripts JS de Escena (${scene.scriptIds?.length ?? 0})`}
          defaultOpen={(scene.scriptIds?.length ?? 0) > 0 || codeScripts.length > 0}
        >
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Script para escena"
              value={resolvedSceneScriptId}
              onChange={(e) => setSceneScriptToAdd(e.target.value)}
              className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            >
              {codeScripts.length === 0 ? (
                <option value="">Crea scripts en Código e Interfaces...</option>
              ) : (
                codeScripts.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={codeScripts.length === 0}
              onClick={() => {
                const chosen = resolvedSceneScriptId;
                if (!chosen) return;
                onUpdateScene((s) => {
                  const prevIds = s.scriptIds ?? [];
                  if (prevIds.includes(chosen)) return s;
                  return { ...s, scriptIds: [...prevIds, chosen] };
                });
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Adjuntar</span>
            </button>
          </div>
          {(scene.scriptIds ?? []).length > 0 && (
            <div className="space-y-1">
              {(scene.scriptIds ?? []).map((sid) => {
                const sc = codeScripts.find((c) => c.id === sid);
                const syn = sc ? validateScriptSyntax(sc.code) : { valid: false, error: 'Script no encontrado' };
                return (
                  <div
                    key={sid}
                    className="flex items-center justify-between gap-1.5 rounded border border-[#2f2f38] bg-[#151519] px-2 py-1 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="truncate font-mono text-sky-300">
                        {sc?.name ?? sid}
                      </span>
                      {!syn.valid && (
                        <span
                          title={syn.error}
                          className="rounded bg-red-500/20 px-1 py-0.5 text-[9px] font-semibold text-red-300 shrink-0"
                        >
                          Error
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateScene((s) => ({
                          ...s,
                          scriptIds: (s.scriptIds ?? []).filter((id) => id !== sid),
                        }))
                      }
                      className="rounded p-0.5 text-zinc-500 hover:text-red-400"
                      aria-label="Quitar script de escena"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </InspectorSection>

        <div className="px-3 py-4 text-[11px] text-zinc-500 leading-relaxed">
          Selecciona un objeto en el escenario o en el árbol de escena para inspeccionar y modificar sus propiedades, colisionadores, scripts JS y comportamientos.
        </div>
      </div>
    );
  }

  if (selectedObjects.length > 1) {
    const selIds = selectedObjects.map((o) => o.id);
    const targetIds3d = resolveMultiTransformTargetIds(scene.objects, selIds);
    const centroid3d =
      projectMode === '3d' && targetIds3d.length > 0
        ? computeSelectionCentroid3D(scene.objects, targetIds3d)
        : null;

    return (
      <div className="flex h-full flex-col bg-[#1a1a1e] overflow-y-auto">
        <div className="border-b border-[#2e2e36] bg-[#16161a] px-3 py-2.5 text-xs font-semibold text-zinc-200">
          Inspector · Selección múltiple ({selectedObjects.length})
        </div>
        <div className="space-y-3 p-3 text-xs text-zinc-300">
          <div className="rounded border border-[#2d2d37] bg-[#141418] p-2.5 space-y-1.5">
            <p className="font-medium text-zinc-100">
              {selectedObjects.length} objetos seleccionados
            </p>
            <div className="flex flex-wrap gap-1">
              {selectedObjects.slice(0, 8).map((so) => (
                <span
                  key={so.id}
                  className="rounded border border-[#343440] bg-[#1e1e26] px-1.5 py-0.5 text-[10px] text-zinc-200"
                >
                  {so.name}
                </span>
              ))}
              {selectedObjects.length > 8 && (
                <span className="rounded border border-[#343440] bg-[#1e1e26] px-1.5 py-0.5 text-[10px] text-zinc-400">
                  +{selectedObjects.length - 8} más
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed pt-1">
              Mueve, rota o escala toda la selección junta desde el gizmo central, duplícala (Ctrl+D) o agrúpala en una carpeta (Ctrl+G).
            </p>
          </div>

          {projectMode === '3d' && centroid3d && (
            <div className="rounded border border-amber-500/30 bg-amber-950/15 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-amber-200">Pivote Mediano 3D</span>
                <span className="font-mono text-[10px] text-amber-100/80">
                  {centroid3d.x.toFixed(2)}, {centroid3d.y.toFixed(2)}, {centroid3d.z.toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <NumberField
                  id="multi-dx"
                  label="ΔX"
                  badge="ΔX"
                  badgeColor="bg-red-600/80"
                  step={0.5}
                  value={multiDelta3d.dx}
                  onChange={(dx) => setMultiDelta3d((d) => ({ ...d, dx }))}
                />
                <NumberField
                  id="multi-dy"
                  label="ΔY"
                  badge="ΔY"
                  badgeColor="bg-emerald-600/80"
                  step={0.5}
                  value={multiDelta3d.dy}
                  onChange={(dy) => setMultiDelta3d((d) => ({ ...d, dy }))}
                />
                <NumberField
                  id="multi-dz"
                  label="ΔZ"
                  badge="ΔZ"
                  badgeColor="bg-blue-600/80"
                  step={0.5}
                  value={multiDelta3d.dz}
                  onChange={(dz) => setMultiDelta3d((d) => ({ ...d, dz }))}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (
                    multiDelta3d.dx === 0 &&
                    multiDelta3d.dy === 0 &&
                    multiDelta3d.dz === 0
                  ) {
                    return;
                  }
                  onUpdateScene((s) => ({
                    ...s,
                    objects: translateObjects3DRelative(s.objects, selIds, multiDelta3d),
                  }));
                  setMultiDelta3d({ dx: 0, dy: 0, dz: 0 });
                }}
                className="w-full rounded bg-amber-600/85 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-500"
              >
                Desplazar selección juntos
              </button>
            </div>
          )}

          {onGroupSelected && (
            <button
              type="button"
              onClick={() => onGroupSelected(selIds)}
              className="w-full rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              Agrupar selección en Carpeta (Ctrl+G)
            </button>
          )}
        </div>
      </div>
    );
  }

  const obj = selectedObjects[0];
  const updateTransform = (patch: Partial<GameObjectData['transform']>) => {
    onUpdateObject(obj.id, (prev) => ({
      ...prev,
      transform: {
        ...prev.transform,
        ...patch,
      },
    }));
  };

  const handleResetTransform = () => {
    updateTransform({
      x: Math.round(obj.transform.x),
      y: Math.round(obj.transform.y),
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    });
  };

  return (
    <div
      key={obj.id}
      className="flex h-full flex-col bg-[#1a1a1e] overflow-y-auto"
      onKeyDown={stopEditableKeyLeak}
    >
      <div className="border-b border-[#2e2e36] bg-[#16161a] px-3 py-2.5 text-xs font-semibold text-zinc-200">
        Inspector
      </div>

      {/* Propiedades generales */}
      <InspectorSection title="Propiedades generales">
        <div className="grid grid-cols-[72px_1fr] items-center gap-2">
          <label htmlFor="insp-name" className="text-[11px] text-zinc-400">
            Nombre
          </label>
          <input
            id="insp-name"
            type="text"
            value={obj.name}
            onChange={(e) =>
              onUpdateObject(obj.id, (prev) => ({ ...prev, name: e.target.value }))
            }
            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-[72px_1fr] items-center gap-2">
          <span className="text-[11px] text-zinc-400">Tipo</span>
          <div className="rounded border border-[#2a2a33] bg-[#16161a] px-2 py-1 text-xs text-zinc-300">
            {OBJECT_TYPE_LABELS[obj.type]}
          </div>
        </div>

        <div className="grid grid-cols-[72px_1fr] items-center gap-2">
          <label htmlFor="insp-layer" className="text-[11px] text-zinc-400">
            Capa
          </label>
          <select
            id="insp-layer"
            value={obj.layer ?? 'Default'}
            onChange={(e) =>
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                layer: e.target.value as CollisionLayer,
              }))
            }
            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
          >
            {COLLISION_LAYERS.map((layer) => (
              <option key={layer} value={layer}>
                {layer}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-[72px_1fr] items-center gap-2">
          <label htmlFor="insp-parent" className="text-[11px] text-zinc-400">
            Padre
          </label>
          <select
            id="insp-parent"
            value={obj.parentId ?? ''}
            onChange={(e) => {
              const nextParentId = e.target.value || null;
              onUpdateScene((s) => ({
                ...s,
                objects: reparentObject(s.objects, obj.id, nextParentId, {
                  preserveWorldTransform: true,
                  allowAnyParent: true,
                }),
              }));
            }}
            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Ninguno (Raíz de escena)</option>
            {scene.objects
              .filter((o) => o.id !== obj.id)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({OBJECT_TYPE_LABELS[o.type]})
                </option>
              ))}
          </select>
        </div>

        {obj.parentId && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  transform: { ...prev.transform, x: 0, y: 0 },
                  ...(prev.transform3d
                    ? { transform3d: { ...prev.transform3d, x: 0, y: 0, z: 0 } }
                    : {}),
                }))
              }
              title="Alinear el objeto hijo justo en el centro del padre (0,0,0 local)"
              className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25"
            >
              Centrar en el padre (0,0,0)
            </button>
          </div>
        )}

        <div className="grid grid-cols-[72px_1fr] items-center gap-2">
          <label htmlFor="insp-tags" className="text-[11px] text-zinc-400">
            Etiquetas
          </label>
          <input
            id="insp-tags"
            type="text"
            placeholder="Enemy, Moneda, Peligro..."
            value={(obj.tags ?? []).join(', ')}
            onChange={(e) => {
              const tags = e.target.value
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean);
              onUpdateObject(obj.id, (prev) => ({ ...prev, tags }));
            }}
            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <label
            className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer"
            title="Si desactivas Visible, el objeto hiberna sin consumir física, scripts, IA ni GPU hasta que una mecánica o script (nexus.show) lo muestre."
          >
            <input
              type="checkbox"
              checked={obj.visible}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({ ...prev, visible: e.target.checked }))
              }
              className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
            />
            <span>{obj.visible ? 'Visible al iniciar' : 'Oculto (hibernado)'}</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={obj.locked}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({ ...prev, locked: e.target.checked }))
              }
              className="rounded border-zinc-600 bg-[#141416] accent-amber-500"
            />
            <span>Bloqueado</span>
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="insp-opacity" className="text-zinc-400">
              Opacidad
            </label>
            <span className="font-mono tabular-nums text-zinc-200">
              {Math.round(obj.opacity * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="insp-opacity"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={obj.opacity}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  opacity: clamp(Number(e.target.value), 0, 1),
                }))
              }
              className="flex-1 accent-blue-500"
            />
            <NumericInput
              aria-label="Opacidad numérica"
              min={0}
              max={1}
              step={0.05}
              precision={2}
              value={roundTo(obj.opacity, 2)}
              onChange={(v) => {
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  opacity: clamp(v, 0, 1),
                }));
              }}
              className="w-14 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-right font-mono text-xs tabular-nums text-zinc-100 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      </InspectorSection>

      {/* Transformaciones */}
      <InspectorSection title="Transformaciones">
        <div className="space-y-1">
          <div className="text-[11px] text-zinc-400">Posición</div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              id="insp-pos-x"
              label="Posición X"
              badge="X"
              badgeColor="bg-red-700/80"
              value={obj.transform.x}
              onChange={(x) => updateTransform({ x })}
            />
            <NumberField
              id="insp-pos-y"
              label="Posición Y"
              badge="Y"
              badgeColor="bg-emerald-700/80"
              value={obj.transform.y}
              onChange={(y) => updateTransform({ y })}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-zinc-400">Rotación (°)</div>
          <NumberField
            id="insp-rotation"
            label="Rotación"
            badge="°"
            badgeColor="bg-sky-700/80"
            value={obj.transform.rotation}
            step={1}
            onChange={(rotation) => updateTransform({ rotation })}
          />
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-zinc-400">Escala</div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              id="insp-scale-x"
              label="Escala X"
              badge="X"
              badgeColor="bg-red-700/80"
              value={obj.transform.scaleX}
              step={0.1}
              onChange={(scaleX) => updateTransform({ scaleX })}
            />
            <NumberField
              id="insp-scale-y"
              label="Escala Y"
              badge="Y"
              badgeColor="bg-emerald-700/80"
              value={obj.transform.scaleY}
              step={0.1}
              onChange={(scaleY) => updateTransform({ scaleY })}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-zinc-400">Dimensiones base</div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              id="insp-width"
              label="Ancho"
              badge="W"
              value={obj.transform.width}
              min={1}
              onChange={(width) => updateTransform({ width: Math.max(1, width) })}
            />
            <NumberField
              id="insp-height"
              label="Alto"
              badge="H"
              value={obj.transform.height}
              min={1}
              onChange={(height) => updateTransform({ height: Math.max(1, height) })}
            />
          </div>
        </div>

        <div className="space-y-1.5 rounded border border-[#2d2d37] bg-[#141418] p-2">
          <label
            className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer"
            title="Ordena este objeto dinámicamente delante/detrás de otros según la posición Y de sus pies."
          >
            <input
              type="checkbox"
              checked={obj.ySort ?? Boolean(scene.ySortEnabled && obj.type !== 'tilemap' && obj.type !== 'light_2d')}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({ ...prev, ySort: e.target.checked }))
              }
              className="rounded border-zinc-600 bg-[#141416] accent-cyan-500"
            />
            <span>Orden Y por profundidad (Y-Sort)</span>
          </label>
          {(obj.ySort || scene.ySortEnabled) && (
            <NumberField
              id="insp-ysort-offset"
              label="Desfase Y (pies)"
              value={obj.ySortOffset ?? 0}
              min={-500}
              max={500}
              step={2}
              onChange={(ySortOffset) =>
                onUpdateObject(obj.id, (prev) => ({ ...prev, ySortOffset }))
              }
            />
          )}
        </div>

        <button
          type="button"
          onClick={handleResetTransform}
          className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#32323c] bg-[#222228] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-[#2c2c34]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restablecer transformaciones
        </button>
      </InspectorSection>

      {/* Propiedades específicas de Sprite + Ajuste de imagen (sin recorte inesperado) */}
      {obj.type === 'sprite' && obj.sprite && (() => {
        const currentAsset = obj.sprite.assetId
          ? assets.find((a) => a.id === obj.sprite!.assetId)
          : undefined;
        const fitMode = obj.sprite.fitMode ?? 'contain';
        const sampling = obj.sprite.sampling ?? 'linear';
        const aspectLocked = obj.sprite.aspectLocked ?? true;

        return (
          <InspectorSection title="Sprite e Imagen">
            <div className="space-y-1">
              <label htmlFor="insp-sprite-asset" className="block text-[11px] text-zinc-400">
                Recurso de imagen
              </label>
              <select
                id="insp-sprite-asset"
                value={obj.sprite.assetId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  const matched = assets.find((a) => a.id === nextId);
                  onUpdateObject(obj.id, (prev) => {
                    const prevW = prev.transform.width;
                    const prevH = prev.transform.height;
                    let nextTransform = prev.transform;
                    if (matched) {
                      const hadDefaultSize = !prev.sprite?.assetId && prevW === 128 && prevH === 128;
                      if (hadDefaultSize) {
                        nextTransform = {
                          ...prev.transform,
                          width: matched.width,
                          height: matched.height,
                        };
                      } else if (prev.sprite?.aspectLocked !== false) {
                        // Preservar escala visual sin recortar ni deformar
                        const ratio = matched.height / Math.max(1, matched.width);
                        nextTransform = {
                          ...prev.transform,
                          height: Math.max(8, Math.round(prevW * ratio)),
                        };
                      }
                    }
                    return {
                      ...prev,
                      transform: nextTransform,
                      sprite: {
                        ...prev.sprite!,
                        assetId: nextId,
                        fitMode: prev.sprite?.fitMode ?? 'contain',
                      },
                    };
                  });
                }}
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Sin recurso asignado</option>
                {imageAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.width}×{a.height})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <div className="space-y-1">
                <label htmlFor="insp-sprite-fit" className="block text-[11px] text-zinc-400">
                  Modo de ajuste
                </label>
                <select
                  id="insp-sprite-fit"
                  value={fitMode}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: {
                        ...prev.sprite!,
                        fitMode: e.target.value as SpriteFitMode,
                      },
                    }))
                  }
                  className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="contain">Contener (sin corte)</option>
                  <option value="original">Tamaño original</option>
                  <option value="cover">Cubrir (Cover)</option>
                  <option value="stretch">Estirar (Stretch)</option>
                  <option value="crop">Recortar región</option>
                  <option value="tile">Repetir (Mosaico)</option>
                  <option value="nine_slice">9-Slice (Panel escalable)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="insp-sprite-sampling" className="block text-[11px] text-zinc-400">
                  Filtrado textura
                </label>
                <select
                  id="insp-sprite-sampling"
                  value={sampling}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: {
                        ...prev.sprite!,
                        sampling: e.target.value as TextureSamplingMode,
                      },
                    }))
                  }
                  className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="linear">Suave (Linear)</option>
                  <option value="nearest">Pixel Art (Nearest)</option>
                </select>
              </div>
            </div>

            {fitMode === 'crop' && (
              <div className="grid grid-cols-2 gap-1.5 rounded border border-[#2d2d37] bg-[#15151a] p-2">
                <NumberField
                  id="insp-crop-x"
                  label="X"
                  value={obj.sprite.cropRect?.x ?? 0}
                  min={0}
                  onChange={(x) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: {
                        ...prev.sprite!,
                        cropRect: {
                          x,
                          y: prev.sprite!.cropRect?.y ?? 0,
                          width: prev.sprite!.cropRect?.width ?? 64,
                          height: prev.sprite!.cropRect?.height ?? 64,
                        },
                      },
                    }))
                  }
                />
                <NumberField
                  id="insp-crop-y"
                  label="Y"
                  value={obj.sprite.cropRect?.y ?? 0}
                  min={0}
                  onChange={(y) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: {
                        ...prev.sprite!,
                        cropRect: {
                          x: prev.sprite!.cropRect?.x ?? 0,
                          y,
                          width: prev.sprite!.cropRect?.width ?? 64,
                          height: prev.sprite!.cropRect?.height ?? 64,
                        },
                      },
                    }))
                  }
                />
                <NumberField
                  id="insp-crop-w"
                  label="W"
                  value={obj.sprite.cropRect?.width ?? 64}
                  min={1}
                  onChange={(width) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: {
                        ...prev.sprite!,
                        cropRect: {
                          x: prev.sprite!.cropRect?.x ?? 0,
                          y: prev.sprite!.cropRect?.y ?? 0,
                          width,
                          height: prev.sprite!.cropRect?.height ?? 64,
                        },
                      },
                    }))
                  }
                />
                <NumberField
                  id="insp-crop-h"
                  label="H"
                  value={obj.sprite.cropRect?.height ?? 64}
                  min={1}
                  onChange={(height) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: {
                        ...prev.sprite!,
                        cropRect: {
                          x: prev.sprite!.cropRect?.x ?? 0,
                          y: prev.sprite!.cropRect?.y ?? 0,
                          width: prev.sprite!.cropRect?.width ?? 64,
                          height,
                        },
                      },
                    }))
                  }
                />
              </div>
            )}

            {fitMode === 'nine_slice' && (() => {
              const ns = obj.sprite!.nineSlice ?? { left: 16, top: 16, right: 16, bottom: 16 };
              const patchNs = (patch: Partial<typeof ns>) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  sprite: {
                    ...prev.sprite!,
                    nineSlice: { ...ns, ...patch },
                  },
                }));
              return (
                <div className="space-y-1 rounded border border-[#2d2d37] bg-[#15151a] p-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                    Márgenes 9-Slice (px sin deformar bordes)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumberField id="insp-ns-l" label="Izq" value={ns.left} min={1} max={512} onChange={(left) => patchNs({ left })} />
                    <NumberField id="insp-ns-r" label="Der" value={ns.right} min={1} max={512} onChange={(right) => patchNs({ right })} />
                    <NumberField id="insp-ns-t" label="Sup" value={ns.top} min={1} max={512} onChange={(top) => patchNs({ top })} />
                    <NumberField id="insp-ns-b" label="Inf" value={ns.bottom} min={1} max={512} onChange={(bottom) => patchNs({ bottom })} />
                  </div>
                </div>
              );
            })()}

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={aspectLocked}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    sprite: { ...prev.sprite!, aspectLocked: e.target.checked },
                  }))
                }
                className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
              />
              <span>Mantener relación de aspecto al cambiar imagen</span>
            </label>

            {currentAsset && (
              <button
                type="button"
                onClick={() =>
                  updateTransform({
                    width: currentAsset.width,
                    height: currentAsset.height,
                  })
                }
                className="w-full rounded border border-[#32323c] bg-[#222228] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-[#2c2c34]"
              >
                Restaurar tamaño original ({currentAsset.width}×{currentAsset.height})
              </button>
            )}

            <div className="space-y-1">
              <label htmlFor="insp-sprite-tint" className="block text-[11px] text-zinc-400">
                Tinte de color
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="insp-sprite-tint"
                  type="color"
                  value={obj.sprite.tint}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: { ...prev.sprite!, tint: e.target.value },
                    }))
                  }
                  className="h-7 w-9 cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                />
                <input
                  type="text"
                  aria-label="Tinte hexadecimal"
                  value={obj.sprite.tint}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: { ...prev.sprite!, tint: e.target.value },
                    }))
                  }
                  className="flex-1 rounded border border-[#32323c] bg-[#141416] px-2 py-1 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={obj.sprite.flipX}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: { ...prev.sprite!, flipX: e.target.checked },
                    }))
                  }
                  className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                />
                <span>Voltear X</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={obj.sprite.flipY}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      sprite: { ...prev.sprite!, flipY: e.target.checked },
                    }))
                  }
                  className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                />
                <span>Voltear Y</span>
              </label>
            </div>

            <div className="border-t border-[#2a2a33] pt-2">
              <button
                type="button"
                onClick={() => setImagePointsModalOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
              >
                <span>🎯 Puntos de Imagen Visual ({obj.sprite.imagePoints?.length ?? 0})</span>
              </button>
              <ImagePointsModal
                open={imagePointsModalOpen}
                objectName={obj.name}
                imageUrl={currentAsset?.thumbnailDataUrl ?? null}
                imageWidth={currentAsset?.width ?? obj.transform.width}
                imageHeight={currentAsset?.height ?? obj.transform.height}
                points={obj.sprite.imagePoints ?? []}
                onClose={() => setImagePointsModalOpen(false)}
                onSave={(imagePoints) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    sprite: { ...prev.sprite!, imagePoints },
                  }))
                }
              />
            </div>
          </InspectorSection>
        );
      })()}

      {obj.type === 'sprite' && obj.sprite && (() => {
        const anim: SpriteAnimationConfig = obj.sprite.animation ?? {
          enabled: false,
          cols: 1,
          rows: 1,
          frameCount: 1,
          fps: 8,
          loop: true,
          playing: true,
        };
        const spriteAsset = obj.sprite.assetId
          ? assets.find((a) => a.id === obj.sprite!.assetId)
          : undefined;
        const patchAnim = (patch: Partial<SpriteAnimationConfig>) => {
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            sprite: {
              ...prev.sprite!,
              animation: {
                ...(prev.sprite!.animation ?? anim),
                ...patch,
              },
            },
          }));
        };
        return (
          <InspectorSection title="Animación (Spritesheet)" defaultOpen={anim.enabled}>
            <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={anim.enabled}
                onChange={(e) => patchAnim({ enabled: e.target.checked })}
                className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
              />
              <span>Activar animación por cuadrícula</span>
            </label>

            {anim.enabled && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField
                    id="insp-anim-cols"
                    label="Cols"
                    value={anim.cols}
                    min={1}
                    max={64}
                    onChange={(cols) => {
                      const safeCols = Math.max(1, Math.round(cols));
                      patchAnim({
                        cols: safeCols,
                        frameCount: Math.max(1, safeCols * anim.rows),
                      });
                    }}
                  />
                  <NumberField
                    id="insp-anim-rows"
                    label="Filas"
                    value={anim.rows}
                    min={1}
                    max={64}
                    onChange={(rows) => {
                      const safeRows = Math.max(1, Math.round(rows));
                      patchAnim({
                        rows: safeRows,
                        frameCount: Math.max(1, anim.cols * safeRows),
                      });
                    }}
                  />
                  <NumberField
                    id="insp-anim-frames"
                    label="Frames"
                    value={anim.frameCount}
                    min={1}
                    max={Math.max(1, anim.cols * anim.rows)}
                    onChange={(frameCount) =>
                      patchAnim({ frameCount: Math.max(1, Math.round(frameCount)) })
                    }
                  />
                  <NumberField
                    id="insp-anim-fps"
                    label="FPS"
                    value={anim.fps}
                    min={1}
                    max={60}
                    onChange={(fps) => patchAnim({ fps: Math.max(1, Math.round(fps)) })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={anim.loop}
                      onChange={(e) => patchAnim({ loop: e.target.checked })}
                      className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                    />
                    <span>Bucle</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={anim.playing}
                      onChange={(e) => patchAnim({ playing: e.target.checked })}
                      className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                    />
                    <span>Reproducir</span>
                  </label>
                </div>

                <label className="flex items-center gap-2 rounded border border-[#2d2d37] bg-[#141418] px-2 py-1.5 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(anim.linkToMovement)}
                    onChange={(e) => patchAnim({ linkToMovement: e.target.checked })}
                    className="rounded border-zinc-600 bg-[#141416] accent-emerald-500"
                  />
                  <span>Vincular reproducción al movimiento (idle / walk)</span>
                </label>

                {spriteAsset && (
                  <button
                    type="button"
                    onClick={() => {
                      const fw = Math.max(8, Math.round(spriteAsset.width / Math.max(1, anim.cols)));
                      const fh = Math.max(8, Math.round(spriteAsset.height / Math.max(1, anim.rows)));
                      updateTransform({ width: fw, height: fh });
                    }}
                    className="w-full rounded border border-[#32323c] bg-[#222228] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-[#2c2c34]"
                  >
                    Ajustar tamaño al fotograma ({Math.round(spriteAsset.width / Math.max(1, anim.cols))}×
                    {Math.round(spriteAsset.height / Math.max(1, anim.rows))})
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => setSpriteAnimModalOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-purple-500/40 bg-purple-600/15 px-2.5 py-1.5 text-xs font-medium text-purple-200 hover:bg-purple-600/25"
            >
              <Film className="h-3.5 w-3.5" />
              <span>Máquina de Estados 2D ({obj.animStateMachine?.states.length ?? 0} estados)</span>
            </button>

            <AnimationStateMachineModal
              open={spriteAnimModalOpen}
              mode="2d"
              objectName={obj.name}
              clipNames={['idle', 'walk', 'run', 'jump', 'fall', 'attack']}
              assets={assets}
              assetBlobs={assetBlobs}
              config={
                obj.animStateMachine ?? {
                  initialStateId: 'st_idle2d',
                  states: [
                    {
                      id: 'st_idle2d',
                      name: 'Idle',
                      clipName: 'idle',
                      timeScale: 1,
                      loopMode: 'LoopRepeat',
                      x: 60,
                      y: 135,
                      assetId: obj.sprite?.assetId ?? null,
                      cols: anim.cols,
                      rows: anim.rows,
                      startFrame: 0,
                      frameCount: Math.max(1, Math.min(4, anim.frameCount)),
                    },
                    {
                      id: 'st_walk2d',
                      name: 'Walk',
                      clipName: 'walk',
                      timeScale: 1,
                      loopMode: 'LoopRepeat',
                      x: 370,
                      y: 135,
                      assetId: obj.sprite?.assetId ?? null,
                      cols: anim.cols,
                      rows: anim.rows,
                      startFrame: 0,
                      frameCount: anim.frameCount,
                    },
                  ],
                  transitions: [
                    {
                      id: createId('tr2d'),
                      fromStateId: 'st_idle2d',
                      toStateId: 'st_walk2d',
                      conditionExpr: 'speed > 0.1',
                      blendDuration: 0.05,
                    },
                    {
                      id: createId('tr2d'),
                      fromStateId: 'st_walk2d',
                      toStateId: 'st_idle2d',
                      conditionExpr: 'speed <= 0.1',
                      blendDuration: 0.05,
                    },
                  ],
                }
              }
              onClose={() => setSpriteAnimModalOpen(false)}
              onSave={(nextCfg) => {
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  animStateMachine: nextCfg,
                }));
                setSpriteAnimModalOpen(false);
              }}
            />
          </InspectorSection>
        );
      })()}

      {obj.type === 'rectangle' && obj.rectangle && (
        <InspectorSection title="Rectángulo">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="insp-rect-fill" className="mb-1 block text-[11px] text-zinc-400">
                Relleno
              </label>
              <input
                id="insp-rect-fill"
                type="color"
                value={obj.rectangle.fillColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    rectangle: { ...prev.rectangle!, fillColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <label htmlFor="insp-rect-stroke" className="mb-1 block text-[11px] text-zinc-400">
                Borde
              </label>
              <input
                id="insp-rect-stroke"
                type="color"
                value={obj.rectangle.strokeColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    rectangle: { ...prev.rectangle!, strokeColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="insp-rect-sw"
              label="Grosor"
              value={obj.rectangle.strokeWidth}
              min={0}
              max={32}
              onChange={(strokeWidth) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  rectangle: { ...prev.rectangle!, strokeWidth },
                }))
              }
            />
            <NumberField
              id="insp-rect-rad"
              label="Radio"
              value={obj.rectangle.cornerRadius}
              min={0}
              max={200}
              onChange={(cornerRadius) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  rectangle: { ...prev.rectangle!, cornerRadius },
                }))
              }
            />
          </div>
        </InspectorSection>
      )}

      {obj.type === 'circle' && obj.circle && (
        <InspectorSection title="Círculo">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="insp-circ-fill" className="mb-1 block text-[11px] text-zinc-400">
                Relleno
              </label>
              <input
                id="insp-circ-fill"
                type="color"
                value={obj.circle.fillColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    circle: { ...prev.circle!, fillColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <label htmlFor="insp-circ-stroke" className="mb-1 block text-[11px] text-zinc-400">
                Borde
              </label>
              <input
                id="insp-circ-stroke"
                type="color"
                value={obj.circle.strokeColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    circle: { ...prev.circle!, strokeColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>

          <NumberField
            id="insp-circ-sw"
            label="Grosor de borde"
            value={obj.circle.strokeWidth}
            min={0}
            max={32}
            onChange={(strokeWidth) =>
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                circle: { ...prev.circle!, strokeWidth },
              }))
            }
          />
        </InspectorSection>
      )}

      {obj.type === 'text' && obj.text && (
        <InspectorSection title="Texto y Enlace de Variable">
          <div className="space-y-1">
            <label htmlFor="insp-text-content" className="block text-[11px] text-zinc-400">
              Contenido (usa {'{puntos}'} o {'{value}'})
            </label>
            <textarea
              id="insp-text-content"
              rows={2}
              value={obj.text.text}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  text: { ...prev.text!, text: e.target.value },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="insp-text-bind" className="block text-[11px] text-zinc-400">
              Variable enlazada (opcional)
            </label>
            <input
              id="insp-text-bind"
              type="text"
              placeholder="Ej. puntos, salud, tiempo"
              value={obj.text.bindVariable ?? ''}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  text: { ...prev.text!, bindVariable: e.target.value || undefined },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="insp-text-size"
              label="Tamaño"
              value={obj.text.fontSize}
              min={8}
              max={256}
              onChange={(fontSize) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  text: { ...prev.text!, fontSize },
                }))
              }
            />
            <div>
              <label htmlFor="insp-text-color" className="sr-only">
                Color del texto
              </label>
              <input
                id="insp-text-color"
                type="color"
                value={obj.text.color}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    text: { ...prev.text!, color: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Peso de fuente"
              value={obj.text.fontWeight}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  text: {
                    ...prev.text!,
                    fontWeight: e.target.value as 'normal' | 'bold',
                  },
                }))
              }
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="normal">Normal</option>
              <option value="bold">Negrita</option>
            </select>

            <select
              aria-label="Alineación del texto"
              value={obj.text.align}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  text: {
                    ...prev.text!,
                    align: e.target.value as 'left' | 'center' | 'right',
                  },
                }))
              }
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="left">Izquierda</option>
              <option value="center">Centro</option>
              <option value="right">Derecha</option>
            </select>
          </div>
        </InspectorSection>
      )}

      {obj.type === 'ui_button' && obj.uiButton && (
        <InspectorSection title="Botón UI Interactivo">
          <div className="space-y-1">
            <label htmlFor="insp-btn-text" className="block text-[11px] text-zinc-400">
              Texto del botón
            </label>
            <input
              id="insp-btn-text"
              type="text"
              value={obj.uiButton.text}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiButton: { ...prev.uiButton!, text: e.target.value },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <span className="block text-[10px] text-zinc-400 mb-0.5">Fondo</span>
              <input
                type="color"
                aria-label="Color fondo botón"
                value={obj.uiButton.bgColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiButton: { ...prev.uiButton!, bgColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="block text-[10px] text-zinc-400 mb-0.5">Hover</span>
              <input
                type="color"
                aria-label="Color hover botón"
                value={obj.uiButton.hoverColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiButton: { ...prev.uiButton!, hoverColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="block text-[10px] text-zinc-400 mb-0.5">Texto</span>
              <input
                type="color"
                aria-label="Color texto botón"
                value={obj.uiButton.textColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiButton: { ...prev.uiButton!, textColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              id="insp-btn-fs"
              label="Fuente"
              value={obj.uiButton.fontSize}
              min={8}
              max={96}
              onChange={(fontSize) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiButton: { ...prev.uiButton!, fontSize },
                }))
              }
            />
            <NumberField
              id="insp-btn-rad"
              label="Radio"
              value={obj.uiButton.borderRadius}
              min={0}
              max={64}
              onChange={(borderRadius) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiButton: { ...prev.uiButton!, borderRadius },
                }))
              }
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="insp-btn-action" className="block text-[11px] text-zinc-400">
              Acción rápida al hacer clic
            </label>
            <select
              id="insp-btn-action"
              value={obj.uiButton.onClickAction ?? 'none'}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiButton: {
                    ...prev.uiButton!,
                    onClickAction: e.target.value as NonNullable<
                      GameObjectData['uiButton']
                    >['onClickAction'],
                  },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="none">Usar regla de Mecánicas (ui.click)</option>
              <option value="load_scene">Ir a escena / nivel</option>
              <option value="overlay_scene">Abrir panel superpuesto (Overlay)</option>
              <option value="pop_scene">Cerrar panel actual (Volver)</option>
              <option value="restart_scene">Reiniciar escena actual</option>
              <option value="next_level">Siguiente nivel</option>
              <option value="emit_event">Emitir evento personalizado</option>
            </select>
          </div>

          {(obj.uiButton.onClickAction === 'load_scene' ||
            obj.uiButton.onClickAction === 'overlay_scene') && (
            <div className="space-y-1.5">
              <select
                aria-label="Escena destino del botón"
                value={obj.uiButton.targetSceneId ?? ''}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiButton: { ...prev.uiButton!, targetSceneId: e.target.value },
                  }))
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="">Seleccionar escena destino...</option>
                {scenes.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Transición"
                value={obj.uiButton.transition ?? 'fadeBlack'}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiButton: {
                      ...prev.uiButton!,
                      transition: e.target.value as SceneTransitionType,
                    },
                  }))
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="fadeBlack">Fundido negro</option>
                <option value="fadeWhite">Fundido blanco</option>
                <option value="none">Instantánea</option>
              </select>
            </div>
          )}

          {obj.uiButton.onClickAction === 'emit_event' && (
            <input
              type="text"
              placeholder="Nombre del evento (ej. abrir_tienda)"
              value={obj.uiButton.eventName ?? ''}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiButton: { ...prev.uiButton!, eventName: e.target.value },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            />
          )}

          <div className="space-y-1.5 border-t border-[#2a2a33] pt-2">
            <label htmlFor="insp-btn-snd-asset" className="block text-[11px] text-zinc-400">
              Sonido al pulsar (PC o integrado)
            </label>
            <select
              id="insp-btn-snd-asset"
              value={obj.uiButton.clickSoundAssetId ?? ''}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiButton: {
                    ...prev.uiButton!,
                    clickSoundAssetId: e.target.value || null,
                  },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Usar efecto integrado por defecto</option>
              {assets
                .filter((a) => a.kind === 'audio')
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    🔊 {a.name} ({a.format.toUpperCase()})
                  </option>
                ))}
            </select>
            {!obj.uiButton.clickSoundAssetId && (
              <select
                aria-label="Efecto integrado al pulsar"
                value={obj.uiButton.clickSoundPreset ?? 'coin'}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiButton: {
                      ...prev.uiButton!,
                      clickSoundPreset: e.target.value,
                    },
                  }))
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="none">Silencio (sin sonido)</option>
                {SYNTH_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <UISkinInspector
            skin={obj.uiButton.skin}
            assets={assets}
            elementLabel="Botón"
            elementRect={{ width: obj.transform.width, height: obj.transform.height }}
            onImportFiles={onImportFiles}
            onApplyToScene={(scope, nextSkin, visual) =>
              onUpdateScene((prevScene) => ({
                ...prevScene,
                objects: applySkinToUIObjects(prevScene.objects, scope, nextSkin, visual),
              }))
            }
            onChange={(skin) =>
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                uiButton: { ...prev.uiButton!, skin },
              }))
            }
          />
        </InspectorSection>
      )}

      {obj.type === 'ui_panel' && obj.uiPanel && (
        <InspectorSection title="Panel UI">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Fondo</span>
              <input
                type="color"
                aria-label="Fondo panel"
                value={obj.uiPanel.bgColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiPanel: { ...prev.uiPanel!, bgColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Borde</span>
              <input
                type="color"
                aria-label="Borde panel"
                value={obj.uiPanel.borderColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiPanel: { ...prev.uiPanel!, borderColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              id="insp-panel-bw"
              label="Grosor"
              value={obj.uiPanel.borderWidth}
              min={0}
              max={24}
              onChange={(borderWidth) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiPanel: { ...prev.uiPanel!, borderWidth },
                }))
              }
            />
            <NumberField
              id="insp-panel-rad"
              label="Radio"
              value={obj.uiPanel.borderRadius}
              min={0}
              max={64}
              onChange={(borderRadius) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiPanel: { ...prev.uiPanel!, borderRadius },
                }))
              }
            />
          </div>

          <UISkinInspector
            skin={obj.uiPanel.skin}
            assets={assets}
            elementLabel="Panel"
            elementRect={{ width: obj.transform.width, height: obj.transform.height }}
            onImportFiles={onImportFiles}
            onApplyToScene={(scope, nextSkin, visual) =>
              onUpdateScene((prevScene) => ({
                ...prevScene,
                objects: applySkinToUIObjects(prevScene.objects, scope, nextSkin, visual),
              }))
            }
            onChange={(skin) =>
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                uiPanel: { ...prev.uiPanel!, skin },
              }))
            }
          />
        </InspectorSection>
      )}

      {obj.type === 'ui_progress_bar' && obj.uiProgressBar && (
        <InspectorSection title="Barra de Progreso / Vida">
          <div className="grid grid-cols-2 gap-1.5">
            <div className="space-y-1">
              <label htmlFor="insp-bar-var" className="block text-[11px] text-zinc-400">
                Variable
              </label>
              <input
                id="insp-bar-var"
                type="text"
                value={obj.uiProgressBar.variable}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiProgressBar: { ...prev.uiProgressBar!, variable: e.target.value },
                  }))
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 font-mono text-xs text-zinc-100"
              />
            </div>
            <div className="space-y-1">
              <span className="block text-[11px] text-zinc-400">Máximo</span>
              <NumberField
                id="insp-bar-max"
                label="Máx"
                value={obj.uiProgressBar.maxValue}
                min={1}
                onChange={(maxValue) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiProgressBar: { ...prev.uiProgressBar!, maxValue },
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Relleno</span>
              <input
                type="color"
                aria-label="Color relleno barra"
                value={obj.uiProgressBar.fillColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiProgressBar: { ...prev.uiProgressBar!, fillColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Fondo</span>
              <input
                type="color"
                aria-label="Color fondo barra"
                value={obj.uiProgressBar.bgColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiProgressBar: { ...prev.uiProgressBar!, bgColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={obj.uiProgressBar.showLabel}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiProgressBar: { ...prev.uiProgressBar!, showLabel: e.target.checked },
                }))
              }
              className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
            />
            <span>Mostrar etiqueta numérica</span>
          </label>

          <UISkinInspector
            skin={obj.uiProgressBar.skin}
            assets={assets}
            elementLabel="Barra"
            elementRect={{ width: obj.transform.width, height: obj.transform.height }}
            onImportFiles={onImportFiles}
            onApplyToScene={(scope, nextSkin, visual) =>
              onUpdateScene((prevScene) => ({
                ...prevScene,
                objects: applySkinToUIObjects(prevScene.objects, scope, nextSkin, visual),
              }))
            }
            onChange={(skin) =>
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                uiProgressBar: { ...prev.uiProgressBar!, skin },
              }))
            }
          />
        </InspectorSection>
      )}

      {obj.type === 'ui_leaderboard' && obj.uiLeaderboard && (
        <InspectorSection title="Tabla de Clasificación (Ranking UI)">
          <div className="space-y-1">
            <label htmlFor="insp-lb-title" className="block text-[11px] text-zinc-400">
              Título del Ranking
            </label>
            <input
              id="insp-lb-title"
              type="text"
              value={obj.uiLeaderboard.title}
              onChange={(e) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiLeaderboard: { ...prev.uiLeaderboard!, title: e.target.value },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              id="insp-lb-max"
              label="Máx filas"
              value={obj.uiLeaderboard.maxEntries}
              min={1}
              max={15}
              onChange={(maxEntries) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  uiLeaderboard: { ...prev.uiLeaderboard!, maxEntries },
                }))
              }
            />
            <div className="space-y-0.5">
              <input
                type="text"
                aria-label="Variable Ranking"
                placeholder="puntos"
                value={obj.uiLeaderboard.variable ?? 'puntos'}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiLeaderboard: { ...prev.uiLeaderboard!, variable: e.target.value },
                  }))
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 font-mono text-xs text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Fondo</span>
              <input
                type="color"
                aria-label="Color fondo ranking"
                value={obj.uiLeaderboard.bgColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiLeaderboard: { ...prev.uiLeaderboard!, bgColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Borde</span>
              <input
                type="color"
                aria-label="Color borde ranking"
                value={obj.uiLeaderboard.borderColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiLeaderboard: { ...prev.uiLeaderboard!, borderColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Texto</span>
              <input
                type="color"
                aria-label="Color texto ranking"
                value={obj.uiLeaderboard.textColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiLeaderboard: { ...prev.uiLeaderboard!, textColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Acento</span>
              <input
                type="color"
                aria-label="Color acento ranking"
                value={obj.uiLeaderboard.accentColor}
                onChange={(e) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    uiLeaderboard: { ...prev.uiLeaderboard!, accentColor: e.target.value },
                  }))
                }
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>
        </InspectorSection>
      )}

      {obj.type === 'ui_widget' && obj.uiWidget && (() => {
        const w = obj.uiWidget;
        const patchWidget = (patch: Partial<NonNullable<GameObjectData['uiWidget']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            uiWidget: { ...prev.uiWidget!, ...patch },
          }));
        return (
          <InspectorSection title="Interfaz HTML / CSS / JS (Widget)">
            <div className="grid grid-cols-2 gap-1.5 text-xs text-zinc-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={w.interactive}
                  onChange={(e) => patchWidget({ interactive: e.target.checked })}
                  className="accent-sky-500"
                />
                <span>Interactiva</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={w.visibleAtStart}
                  onChange={(e) => patchWidget({ visibleAtStart: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Visible al iniciar</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer col-span-2">
                <input
                  type="checkbox"
                  checked={Boolean(w.fixedToScreen)}
                  onChange={(e) => patchWidget({ fixedToScreen: e.target.checked })}
                  className="accent-blue-500"
                />
                <span>Fija en pantalla (HUD)</span>
              </label>
            </div>

            <NumberField
              id="insp-uiw-z"
              label="Z-Index"
              value={w.zIndex ?? 20}
              min={0}
              max={500}
              onChange={(zIndex) => patchWidget({ zIndex })}
            />

            <div className="space-y-1">
              <label className="block text-[10px] text-zinc-400">HTML de la Interfaz</label>
              <textarea
                rows={4}
                aria-label="HTML del widget"
                value={w.html}
                onChange={(e) => patchWidget({ html: e.target.value })}
                className="w-full rounded border border-[#32323c] bg-[#141416] p-1.5 font-mono text-[11px] text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] text-zinc-400">CSS Aislado</label>
              <textarea
                rows={3}
                aria-label="CSS del widget"
                value={w.css}
                onChange={(e) => patchWidget({ css: e.target.value })}
                className="w-full rounded border border-[#32323c] bg-[#141416] p-1.5 font-mono text-[11px] text-sky-200 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] text-zinc-400">JS del Widget (mountWidget)</label>
              <textarea
                rows={3}
                aria-label="JS del widget"
                value={w.js}
                onChange={(e) => patchWidget({ js: e.target.value })}
                className="w-full rounded border border-[#32323c] bg-[#141416] p-1.5 font-mono text-[11px] text-emerald-200 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </InspectorSection>
        );
      })()}

      {obj.type === 'light_2d' && obj.light2d && (() => {
        const l2 = obj.light2d;
        const patchL2 = (patch: Partial<NonNullable<GameObjectData['light2d']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            light2d: { ...prev.light2d!, ...patch },
          }));
        return (
          <InspectorSection title="Luz 2D Dinámica">
            <div className="grid grid-cols-2 gap-1.5 items-center">
              <select
                aria-label="Tipo de luz 2D"
                value={l2.kind}
                onChange={(e) => patchL2({ kind: e.target.value as 'point' | 'spot' })}
                className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="point">Puntual (Radial)</option>
                <option value="spot">Foco (Cono)</option>
              </select>
              <input
                type="color"
                aria-label="Color luz 2D"
                value={l2.color}
                onChange={(e) => patchL2({ color: e.target.value })}
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                id="insp-l2-int"
                label="Intensidad"
                value={l2.intensity}
                min={0}
                max={1000}
                step={0.1}
                onChange={(intensity) => patchL2({ intensity })}
              />
              <NumberField
                id="insp-l2-rad"
                label="Radio"
                value={l2.radius}
                min={10}
                max={5000}
                onChange={(radius) => patchL2({ radius })}
              />
              <NumberField
                id="insp-l2-soft"
                label="Suavidad"
                value={l2.softness}
                min={0}
                max={1}
                step={0.05}
                onChange={(softness) => patchL2({ softness })}
              />
              {l2.kind === 'spot' && (
                <>
                  <NumberField
                    id="insp-l2-ang"
                    label="Ángulo °"
                    value={l2.angleDeg}
                    min={5}
                    max={175}
                    onChange={(angleDeg) => patchL2({ angleDeg })}
                  />
                  <NumberField
                    id="insp-l2-dir"
                    label="Dirección °"
                    value={l2.directionDeg}
                    min={-360}
                    max={360}
                    onChange={(directionDeg) => patchL2({ directionDeg })}
                  />
                </>
              )}
            </div>
            <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(l2.castShadows)}
                onChange={(e) => patchL2({ castShadows: e.target.checked })}
                className="accent-amber-500"
              />
              Proyectar sombras reales (castShadows)
            </label>
          </InspectorSection>
        );
      })()}

      {(obj.type === 'mesh_3d' ||
        obj.type === 'light_3d' ||
        obj.type === 'camera_3d' ||
        (obj.type === 'container' && Boolean(obj.transform3d))) && (() => {
        const t3 = obj.transform3d ?? { x: 0, y: 0.5, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
        const patchT3 = (patch: Partial<NonNullable<GameObjectData['transform3d']>>) =>
          onUpdateObject(obj.id, (prev) => {
            const baseT3 = prev.transform3d ?? t3;
            const nextT3 = { ...baseT3, ...patch };
            const nextPhysics = syncPhysicsColliderWithScale(prev, nextT3);
            return {
              ...prev,
              transform3d: nextT3,
              ...(nextPhysics ? { physics3d: nextPhysics } : {}),
            };
          });
        return (
          <InspectorSection title="Transformación 3D (X / Y / Z)">
            <div className="space-y-1.5">
              <div className="text-[10px] text-zinc-400">Posición 3D</div>
              <div className="grid grid-cols-3 gap-1">
                <NumberField id="t3-px" label="X" badge="X" badgeColor="bg-red-700/80" value={t3.x} step={0.25} onChange={(x) => patchT3({ x })} />
                <NumberField id="t3-py" label="Y" badge="Y" badgeColor="bg-emerald-700/80" value={t3.y} step={0.25} onChange={(y) => patchT3({ y })} />
                <NumberField id="t3-pz" label="Z" badge="Z" badgeColor="bg-blue-700/80" value={t3.z} step={0.25} onChange={(z) => patchT3({ z })} />
              </div>
              <div className="text-[10px] text-zinc-400">Rotación (°)</div>
              <div className="grid grid-cols-3 gap-1">
                <NumberField id="t3-rx" label="RX" badge="X" value={t3.rx} step={5} onChange={(rx) => patchT3({ rx })} />
                <NumberField id="t3-ry" label="RY" badge="Y" value={t3.ry} step={5} onChange={(ry) => patchT3({ ry })} />
                <NumberField id="t3-rz" label="RZ" badge="Z" value={t3.rz} step={5} onChange={(rz) => patchT3({ rz })} />
              </div>
              <div className="text-[10px] text-zinc-400">Escala 3D</div>
              <div className="grid grid-cols-3 gap-1">
                <NumberField id="t3-sx" label="SX" badge="X" value={t3.sx} step={0.1} min={0.001} onChange={(sx) => patchT3({ sx })} />
                <NumberField id="t3-sy" label="SY" badge="Y" value={t3.sy} step={0.1} min={0.001} onChange={(sy) => patchT3({ sy })} />
                <NumberField id="t3-sz" label="SZ" badge="Z" value={t3.sz} step={0.1} min={0.001} onChange={(sz) => patchT3({ sz })} />
              </div>

              <button
                type="button"
                onClick={() => setBoneStudioOpen(true)}
                className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <Bone className="h-3.5 w-3.5 text-amber-400" />
                <span>Visor Interactivo de Anclaje a Huesos</span>
              </button>

              {obj.parentId && (() => {
                const bs = obj.boneSocket ?? {
                  parentObjectId: obj.parentId,
                  boneName: '',
                  offsetX: 0,
                  offsetY: 0,
                  offsetZ: 0,
                  rotX: 0,
                  rotY: 0,
                  rotZ: 0,
                };
                const patchBs = (p: Partial<typeof bs>) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    boneSocket: { ...bs, parentObjectId: obj.parentId!, ...p },
                  }));
                return (
                  <div className="mt-2 space-y-1.5 rounded border border-violet-500/35 bg-violet-500/5 p-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-violet-300">
                      <span>🦴 Anclaje a Hueso del Padre (Bone Socket)</span>
                      {bs.boneName && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateObject(obj.id, (prev) => ({ ...prev, boneSocket: undefined }))
                          }
                          className="text-[9.5px] text-zinc-400 hover:text-red-300"
                        >
                          Desvincular
                        </button>
                      )}
                    </div>
                    {parentBoneNames.length > 0 ? (
                      <select
                        aria-label="Hueso del modelo padre"
                        value={bs.boneName}
                        onChange={(e) => patchBs({ boneName: e.target.value })}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                      >
                        <option value="">(Seguir centro del padre sin hueso)</option>
                        {parentBoneNames.map((bn) => (
                          <option key={bn} value={bn}>
                            🦴 {bn}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        aria-label="Nombre del hueso del padre"
                        placeholder="Ej. mixamorigRightHand, RightHand..."
                        value={bs.boneName}
                        onChange={(e) => patchBs({ boneName: e.target.value })}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 font-mono text-[11px] text-zinc-100"
                      />
                    )}
                    {bs.boneName && (
                      <>
                        <div className="grid grid-cols-3 gap-1">
                          <NumberField id="bs-ox" label="OX" value={bs.offsetX} step={0.05} onChange={(offsetX) => patchBs({ offsetX })} />
                          <NumberField id="bs-oy" label="OY" value={bs.offsetY} step={0.05} onChange={(offsetY) => patchBs({ offsetY })} />
                          <NumberField id="bs-oz" label="OZ" value={bs.offsetZ} step={0.05} onChange={(offsetZ) => patchBs({ offsetZ })} />
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <NumberField id="bs-rx" label="RX" value={bs.rotX ?? 0} step={5} onChange={(rotX) => patchBs({ rotX })} />
                          <NumberField id="bs-ry" label="RY" value={bs.rotY ?? 0} step={5} onChange={(rotY) => patchBs({ rotY })} />
                          <NumberField id="bs-rz" label="RZ" value={bs.rotZ ?? 0} step={5} onChange={(rotZ) => patchBs({ rotZ })} />
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <NumberField id="bs-sx" label="Esc X" value={bs.scaleX ?? 1} step={0.05} min={0.01} onChange={(scaleX) => patchBs({ scaleX })} />
                          <NumberField id="bs-sy" label="Esc Y" value={bs.scaleY ?? 1} step={0.05} min={0.01} onChange={(scaleY) => patchBs({ scaleY })} />
                          <NumberField id="bs-sz" label="Esc Z" value={bs.scaleZ ?? 1} step={0.05} min={0.01} onChange={(scaleZ) => patchBs({ scaleZ })} />
                        </div>
                        {bs.visibilityCondition?.enabled && (
                          <div className="flex items-center justify-between rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-200">
                            <span>
                              Visible si: <strong>{bs.visibilityCondition.variableName}</strong>{' '}
                              {bs.visibilityCondition.operator} {bs.visibilityCondition.value}
                            </span>
                            <button
                              type="button"
                              onClick={() => patchBs({ visibilityCondition: undefined })}
                              className="text-zinc-400 hover:text-red-300"
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}

              {assetBlobs && (
                <BoneSocketStudioModal
                  open={boneStudioOpen}
                  onClose={() => setBoneStudioOpen(false)}
                  scene={scene}
                  targetObject={obj}
                  assets={assets}
                  assetBlobs={assetBlobs}
                  prefabs={prefabs}
                  variables={variables}
                  onImportFiles={onImportFiles}
                  onApplyBoneSocket={(payload: BoneSocketApplyPayload) => {
                    const resolveSourceToObjectId = (
                      spec: BoneSocketSourceSpec,
                      currentObjects: GameObjectData[]
                    ): { objectId: string; objects: GameObjectData[]; label: string } => {
                      if (spec.kind === 'scene_object') {
                        const existing = currentObjects.find((o) => o.id === spec.objectId);
                        return {
                          objectId: spec.objectId,
                          objects: currentObjects,
                          label: existing?.name ?? obj.name,
                        };
                      }
                      if (spec.kind === 'asset_model') {
                        const meta = assets.find((a) => a.id === spec.assetId);
                        const created = createGameObject('mesh_3d', currentObjects, {
                          name: meta?.name || 'Modelo_Anclado',
                          shape3d: 'glb',
                          x3d: obj.transform3d?.x ?? 0,
                          y3d: obj.transform3d?.y ?? 0.5,
                          z3d: obj.transform3d?.z ?? 0,
                        });
                        if (created.mesh3d) {
                          created.mesh3d.glbAssetId = spec.assetId;
                        }
                        return {
                          objectId: created.id,
                          objects: [...currentObjects, created],
                          label: created.name,
                        };
                      }
                      if (spec.kind === 'equipment_template') {
                        const res = buildEquipmentTemplateSceneObjects(
                          spec.templateId,
                          currentObjects,
                          {
                            x: obj.transform3d?.x ?? 0,
                            y: (obj.transform3d?.y ?? 0) + 0.9,
                            z: obj.transform3d?.z ?? 0,
                          }
                        );
                        return {
                          objectId: res.rootObject.id,
                          objects: [...currentObjects, ...res.createdObjects],
                          label: res.rootObject.name,
                        };
                      }
                      if (spec.kind === 'prefab') {
                        const pf = prefabs.find((p) => p.id === spec.prefabId);
                        if (pf && pf.objects.length > 0) {
                          const idMap = new Map<string, string>();
                          for (const o of pf.objects) idMap.set(o.id, createId('obj'));
                          const rootNewId = idMap.get(pf.rootObjectId) ?? idMap.get(pf.objects[0].id)!;
                          const spawned = pf.objects.map((src) => {
                            const clone = structuredClone(src);
                            clone.id = idMap.get(src.id)!;
                            clone.prefabId = pf.id;
                            if (src.id === pf.rootObjectId) {
                              clone.parentId = null;
                            } else if (clone.parentId && idMap.has(clone.parentId)) {
                              clone.parentId = idMap.get(clone.parentId)!;
                            } else {
                              clone.parentId = rootNewId;
                            }
                            if (clone.boneSocket?.parentObjectId && idMap.has(clone.boneSocket.parentObjectId)) {
                              clone.boneSocket = {
                                ...clone.boneSocket,
                                parentObjectId: idMap.get(clone.boneSocket.parentObjectId)!,
                              };
                            }
                            return clone;
                          });
                          return {
                            objectId: rootNewId,
                            objects: [...currentObjects, ...spawned],
                            label: pf.name,
                          };
                        }
                      }
                      const mod = createGameObject('mesh_3d', currentObjects, {
                        name: spec.kind === 'modular_shape' ? spec.label : 'Accesorio',
                        shape3d: spec.kind === 'modular_shape' ? spec.shape : 'box',
                        x3d: obj.transform3d?.x ?? 0,
                        y3d: obj.transform3d?.y ?? 0.5,
                        z3d: obj.transform3d?.z ?? 0,
                      });
                      if (spec.kind === 'modular_shape' && spec.isSword && mod.mesh3d && mod.transform3d) {
                        mod.mesh3d.color = '#e2e8f0';
                        mod.mesh3d.metalness = 0.85;
                        mod.mesh3d.roughness = 0.22;
                        mod.transform3d.sx = 0.08;
                        mod.transform3d.sy = 0.72;
                        mod.transform3d.sz = 0.04;
                      }
                      return {
                        objectId: mod.id,
                        objects: [...currentObjects, mod],
                        label: mod.name,
                      };
                    };

                    onUpdateScene((prevScene) => {
                      const parentRes = resolveSourceToObjectId(
                        payload.parentSpec,
                        prevScene.objects
                      );
                      const childRes = resolveSourceToObjectId(
                        payload.childSpec,
                        parentRes.objects
                      );
                      let nextObjs = childRes.objects;
                      const currentChild = nextObjs.find((o) => o.id === childRes.objectId);
                      if (currentChild && currentChild.parentId !== parentRes.objectId) {
                        nextObjs = reparentObject(nextObjs, childRes.objectId, parentRes.objectId, {
                          preserveWorldTransform: false,
                          allowAnyParent: true,
                        });
                      }
                      const finalSocket = {
                        ...payload.boneSocket,
                        parentObjectId: parentRes.objectId,
                      };
                      nextObjs = nextObjs.map((o) =>
                        o.id === childRes.objectId ? { ...o, boneSocket: finalSocket } : o
                      );
                      let nextMechanics = prevScene.mechanics ?? [];
                      if (payload.createToggleMechanic) {
                        const { key, variableName, activeValue } = payload.createToggleMechanic;
                        nextMechanics = [
                          ...nextMechanics,
                          {
                            id: createId('mech'),
                            name: `Equipar "${childRes.label}" [${key}]`,
                            enabled: true,
                            priority: 10,
                            ownerObjectId: childRes.objectId,
                            trigger: {
                              event: 'input.pressed',
                              key,
                            },
                            conditions: [],
                            actions: [
                              {
                                id: createId('act'),
                                type: 'variable.set',
                                parameters: {
                                  variable: variableName,
                                  value:
                                    activeValue === 'true'
                                      ? true
                                      : activeValue === 'false'
                                        ? false
                                        : activeValue,
                                },
                              },
                            ],
                          },
                        ];
                      }
                      return {
                        ...prevScene,
                        objects: nextObjs,
                        mechanics: nextMechanics,
                      };
                    });
                    if (
                      payload.createToggleMechanic &&
                      onCreateVariable &&
                      !variables.some(
                        (v) => v.name === payload.createToggleMechanic!.variableName
                      )
                    ) {
                      onCreateVariable({
                        id: createId('var'),
                        name: payload.createToggleMechanic.variableName,
                        scope: 'global',
                        type:
                          payload.createToggleMechanic.activeValue === 'true' ||
                          payload.createToggleMechanic.activeValue === 'false'
                            ? 'boolean'
                            : 'string',
                        initialValue: false,
                      });
                    }
                  }}
                />
              )}
            </div>
          </InspectorSection>
        );
      })()}

      {obj.type === 'mesh_3d' && obj.mesh3d && (() => {
        const m3 = obj.mesh3d;
        const patchM3 = (patch: Partial<NonNullable<GameObjectData['mesh3d']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            mesh3d: { ...prev.mesh3d!, ...patch },
          }));
        const phy3 = obj.physics3d ?? {
          enabled: false,
          bodyType: 'static' as const,
          shape: 'box' as const,
          mass: 1,
          gravityScale: 1,
          restitution: 0.1,
          friction: 0.6,
        };
        const patchPhy3 = (patch: Partial<NonNullable<GameObjectData['physics3d']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            physics3d: { ...phy3, ...patch },
          }));
        const ai = obj.aiAgent ?? {
          enabled: false,
          speed: 3.8,
          acceleration: 12,
          avoidanceRadius: 1.2,
          stoppingDistance: 1.2,
          mode: 'chase' as const,
          targetObjectId: null,
          targetX: 0,
          targetY: 0,
          targetZ: 0,
        };
        const patchAi = (patch: Partial<NonNullable<GameObjectData['aiAgent']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            aiAgent: { ...ai, ...patch },
          }));
        const defaultAnimConfig = obj.animStateMachine ?? {
          initialStateId: 'st_idle',
          states: [
            { id: 'st_idle', name: 'Idle', clipName: m3.clipNames?.[0] ?? 'Idle', timeScale: 1, loopMode: 'LoopRepeat' as const, x: 60, y: 135 },
            { id: 'st_run', name: 'Run', clipName: m3.clipNames?.[1] ?? 'Run', timeScale: 1, loopMode: 'LoopRepeat' as const, x: 370, y: 135 },
          ],
          transitions: [
            { id: createId('tr'), fromStateId: 'st_idle', toStateId: 'st_run', conditionExpr: 'speed > 0.1', blendDuration: 0.25 },
            { id: createId('tr'), fromStateId: 'st_run', toStateId: 'st_idle', conditionExpr: 'speed <= 0.1', blendDuration: 0.25 },
          ],
        };

        return (
          <>
            <InspectorSection title="Malla y Material PBR 3D">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateObject(obj.id, (prev) => {
                      const tags = Array.from(new Set([...(prev.tags ?? []), 'Player']));
                      const hasCtrl = prev.components.some(
                        (c) => c.type === 'player_3d' || c.type === 'player_platformer'
                      );
                      return {
                        ...prev,
                        tags,
                        physics3d: {
                          enabled: true,
                          bodyType: 'dynamic',
                          shape: 'capsule',
                          mass: prev.physics3d?.mass ?? 1,
                          gravityScale: prev.physics3d?.gravityScale ?? 1,
                          restitution: 0.05,
                          friction: 0.6,
                        },
                        components: hasCtrl
                          ? prev.components
                          : [
                              ...prev.components,
                              {
                                id: createId('comp'),
                                type: 'player_3d',
                                enabled: true,
                                config: { speed: 6.5, sprintSpeed: 10, jumpForce: 9.5, gravity: 24 },
                              },
                            ],
                      };
                    })
                  }
                  className="rounded border border-emerald-500/45 bg-emerald-600/20 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600/35"
                >
                  Como Jugador
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      tags: Array.from(new Set([...(prev.tags ?? []), 'Enemy'])),
                      physics3d: {
                        enabled: true,
                        bodyType: 'dynamic',
                        shape: 'capsule',
                        mass: prev.physics3d?.mass ?? 1,
                        gravityScale: prev.physics3d?.gravityScale ?? 1,
                        restitution: 0.05,
                        friction: 0.6,
                      },
                      aiAgent: {
                        ...(prev.aiAgent ?? {
                          acceleration: 12,
                          avoidanceRadius: 1.2,
                          stoppingDistance: 1.2,
                          targetObjectId: null,
                          targetX: 0,
                          targetY: 0,
                          targetZ: 0,
                        }),
                        enabled: true,
                        mode: 'chase',
                        speed: prev.aiAgent?.speed ?? 4.2,
                      },
                    }))
                  }
                  className="rounded border border-rose-500/45 bg-rose-600/20 px-2 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-600/35"
                >
                  Como Enemigo IA
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 items-center">
                <select
                  aria-label="Forma 3D"
                  value={m3.shape}
                  disabled={m3.shape === 'csg'}
                  onChange={(e) => {
                    const nextShape = e.target.value as Mesh3DShape;
                    const patch: Partial<NonNullable<GameObjectData['mesh3d']>> = { shape: nextShape };
                    if (nextShape === 'terrain' && !m3.terrainData) {
                      patch.terrainData = generateProceduralTerrain({ width: 48, depth: 48, segments: 40 });
                    } else if (nextShape === 'water' && !m3.waterConfig) {
                      patch.waterConfig = {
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
                    } else if (nextShape === 'grass_field' && !m3.foliageConfig) {
                      patch.foliageConfig = {
                        kind: 'tall_grass',
                        speciesId: 'tall_grass',
                        seed: 4219,
                        colorBase: '#15803d',
                        colorTip: '#86efac',
                        windStrength: 0.42,
                        windSpeed: 2.5,
                        windDirDeg: 35,
                        gustStrength: 0.34,
                        gustFreq: 1.35,
                        stiffness: 0.85,
                        gustResponse: 1.25,
                        shakeVsBend: 0.25,
                        interactionRadius: 1.9,
                        trampleRecoverySec: 2.6,
                        avoidRoads: true,
                        avoidWater: true,
                        maxSlopeDeg: 40,
                        instances: [],
                      };
                    }
                    patchM3(patch);
                  }}
                  className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                >
                  <option value="box">Caja modular</option>
                  <option value="ramp">Rampa</option>
                  <option value="stairs">Escalera</option>
                  <option value="cylinder">Cilindro</option>
                  <option value="arch">Arco</option>
                  <option value="plane">Plano / Suelo</option>
                  <option value="sphere">Esfera</option>
                  <option value="terrain">Terreno Procedural</option>
                  <option value="water">Agua / Río Reactivo</option>
                  <option value="grass_field">Hierba / Arbustos Viento</option>
                  <option value="glb">Modelo 3D (.glb / .gltf / .fbx)</option>
                  {m3.shape === 'csg' && <option value="csg">CSG Compuesta</option>}
                </select>
                <input
                  type="color"
                  aria-label="Color base PBR"
                  value={m3.color}
                  onChange={(e) => patchM3({ color: e.target.value })}
                  className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                />
              </div>

              {m3.shape === 'terrain' && (() => {
                const td = m3.terrainData ?? generateProceduralTerrain();
                const regen = (patch: Partial<typeof td>) => {
                  const nextParams = { ...td, ...patch };
                  patchM3({
                    terrainData: {
                      ...generateProceduralTerrain({
                        width: nextParams.width,
                        depth: nextParams.depth,
                        segments: nextParams.segments,
                        seed: nextParams.seed,
                        amplitude: nextParams.amplitude,
                        frequency: nextParams.frequency,
                        octaves: nextParams.octaves,
                      }),
                      infiniteHorizon: td.infiniteHorizon,
                      horizonColor: td.horizonColor,
                    },
                  });
                };
                return (
                  <div className="space-y-1.5 rounded border border-emerald-500/30 bg-emerald-500/5 p-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                      <span>Terreno Procedural</span>
                      <span className="font-mono text-zinc-300">{td.width}×{td.depth}m</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumberField id="ter-seed" label="Semilla" value={td.seed} step={1} onChange={(seed) => regen({ seed })} />
                      <NumberField id="ter-amp" label="Altura" value={td.amplitude} min={0} max={25} step={0.5} onChange={(amplitude) => regen({ amplitude })} />
                      <NumberField id="ter-freq" label="Frec." value={td.frequency} min={0.01} max={0.4} step={0.01} onChange={(frequency) => regen({ frequency })} />
                      <NumberField id="ter-oct" label="Octavas" value={td.octaves} min={1} max={6} step={1} onChange={(octaves) => regen({ octaves })} />
                    </div>
                    <div className="space-y-1 border-t border-emerald-500/20 pt-1.5">
                      <span className="block text-[10px] text-emerald-200/90">
                        Expandir Mundo (conserva relieve esculpido)
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {[64, 96, 128, 160].map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() =>
                              patchM3({
                                terrainData: expandTerrainData(
                                  td,
                                  sz,
                                  sz,
                                  Math.min(96, Math.round(sz * 0.75))
                                ),
                              })
                            }
                            className="rounded border border-emerald-500/35 bg-[#141b17] py-1 font-mono text-[10px] text-emerald-200 hover:bg-emerald-600/25"
                          >
                            {sz}m
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center gap-2 pt-0.5 text-[11px] text-zinc-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(td.infiniteHorizon)}
                          onChange={(e) =>
                            patchM3({
                              terrainData: { ...td, infiniteHorizon: e.target.checked },
                            })
                          }
                          className="accent-emerald-500"
                        />
                        <span>Horizonte infinito (plano lejano)</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => regen({ seed: td.seed + 1 })}
                      className="w-full rounded bg-emerald-600/80 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      Nueva semilla aleatoria
                    </button>
                  </div>
                );
              })()}

              {m3.shape === 'water' && (() => {
                const wc = m3.waterConfig ?? applyWaterPresetConfig('ocean_beach');
                const patchWater = (p: Partial<typeof wc>) => patchM3({ waterConfig: { ...wc, ...p } });
                const handleUploadTex = async (
                  field:
                    | 'foamTextureAssetId'
                    | 'rippleTextureAssetId'
                    | 'splashTextureAssetId'
                    | 'normalTextureAssetId'
                    | 'waterfallTextureAssetId',
                  files: FileList | null
                ) => {
                  if (!files || files.length === 0 || !onImportFiles) return;
                  const imported = await onImportFiles(Array.from(files));
                  const first = Array.isArray(imported) ? imported[0] : null;
                  if (first?.id) {
                    patchWater({ [field]: first.id });
                  }
                };
                const renderTexPicker = (
                  id: string,
                  label: string,
                  fallbackLabel: string,
                  field:
                    | 'foamTextureAssetId'
                    | 'rippleTextureAssetId'
                    | 'splashTextureAssetId'
                    | 'normalTextureAssetId'
                    | 'waterfallTextureAssetId'
                ) => (
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label htmlFor={id} className="block text-[9px] text-zinc-400">
                        {label}
                      </label>
                      {onImportFiles && (
                        <label
                          className="inline-flex items-center gap-0.5 rounded bg-cyan-600/30 px-1 py-0.5 text-[8.5px] font-semibold text-cyan-200 hover:bg-cyan-500/40 cursor-pointer"
                          title="Subir imagen personalizada desde tu dispositivo"
                        >
                          <Upload className="h-2.5 w-2.5" />
                          <span>Subir</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => {
                              void handleUploadTex(field, e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <select
                      id={id}
                      value={(wc[field] as string | null | undefined) ?? ''}
                      onChange={(e) => patchWater({ [field]: e.target.value || null })}
                      className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[10px] text-zinc-100"
                    >
                      <option value="">{fallbackLabel}</option>
                      {imageAssets.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                );

                return (
                  <div className="space-y-2 rounded border border-cyan-500/30 bg-cyan-500/5 p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                        Agua Dinámica / Orilla / Cascada
                      </span>
                      <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200">
                        {WATER_PRESETS[(wc.preset && wc.preset !== 'custom' ? wc.preset : 'ocean_beach') as keyof typeof WATER_PRESETS]?.label ?? 'Personalizado'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[9.5px] text-zinc-400">Presets profesionales</div>
                      <div className="grid grid-cols-3 gap-1">
                        {Object.values(WATER_PRESETS).map((pr) => {
                          const isActive = wc.preset === pr.id;
                          return (
                            <button
                              key={pr.id}
                              type="button"
                              title={pr.description}
                              onClick={() => patchM3({ waterConfig: applyWaterPresetConfig(pr.id, wc, false) })}
                              className={`rounded border px-1.5 py-1 text-[9.5px] font-semibold transition-colors ${
                                isActive
                                  ? 'border-cyan-400 bg-cyan-500/25 text-white'
                                  : 'border-[#32323c] bg-[#141416] text-zinc-300 hover:border-cyan-500/50 hover:text-white'
                              }`}
                            >
                              {pr.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <NumberField id="wat-w" label="Ancho" value={wc.width} min={2} max={240} onChange={(width) => patchWater({ width })} />
                      <NumberField id="wat-d" label={wc.preset === 'waterfall' ? 'Alto caída' : 'Fondo'} value={wc.depth} min={2} max={240} onChange={(depth) => patchWater({ depth })} />
                      <NumberField id="wat-fx" label="Flujo X" value={wc.flowX} min={-5} max={5} step={0.1} onChange={(flowX) => patchWater({ flowX })} />
                      <NumberField id="wat-fz" label="Flujo Z" value={wc.flowZ} min={-5} max={5} step={0.1} onChange={(flowZ) => patchWater({ flowZ })} />
                      <NumberField id="wat-amp" label="Altura olas" value={wc.waveAmplitude} min={0} max={1.5} step={0.02} onChange={(waveAmplitude) => patchWater({ waveAmplitude })} />
                      <NumberField id="wat-wspd" label="Vel. olas" value={wc.waveSpeed} min={0.1} max={6} step={0.1} onChange={(waveSpeed) => patchWater({ waveSpeed })} />
                      <NumberField id="wat-foam" label="Espuma" value={wc.foamIntensity} min={0} max={2} step={0.05} onChange={(foamIntensity) => patchWater({ foamIntensity })} />
                      <NumberField id="wat-drag" label="Arrastre / Flote" value={wc.buoyancyDrag ?? 1.2} min={0.1} max={5} step={0.1} onChange={(buoyancyDrag) => patchWater({ buoyancyDrag })} />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 border-t border-cyan-500/20 pt-1.5">
                      <NumberField id="wat-shore-w" label="Espuma orilla" value={wc.shoreFoamWidth ?? 1.6} min={0} max={6} step={0.1} onChange={(shoreFoamWidth) => patchWater({ shoreFoamWidth })} />
                      <NumberField id="wat-shore-spd" label="Vel. rompiente" value={wc.shoreWaveSpeed ?? 1.4} min={0.1} max={5} step={0.1} onChange={(shoreWaveSpeed) => patchWater({ shoreWaveSpeed })} />
                      <NumberField id="wat-fscale" label="Escala espuma" value={wc.foamScale ?? 1.2} min={0.4} max={3.5} step={0.1} onChange={(foamScale) => patchWater({ foamScale })} />
                      <NumberField id="wat-caust" label="Cáusticas" value={wc.causticsIntensity ?? 0.8} min={0} max={2} step={0.05} onChange={(causticsIntensity) => patchWater({ causticsIntensity })} />
                      <NumberField id="wat-fres" label="Fresnel cielo" value={wc.fresnelIntensity ?? 0.9} min={0} max={2} step={0.05} onChange={(fresnelIntensity) => patchWater({ fresnelIntensity })} />
                      <NumberField id="wat-opac" label="Opacidad" value={wc.transparency ?? 0.84} min={0.25} max={1} step={0.02} onChange={(transparency) => patchWater({ transparency })} />
                    </div>

                    {wc.preset === 'waterfall' && (
                      <div className="grid grid-cols-2 gap-1.5 rounded border border-sky-500/30 bg-sky-500/10 p-1.5">
                        <NumberField id="wat-wf-curve" label="Curva caída" value={wc.waterfallCurve ?? 0.45} min={0.05} max={1.5} step={0.05} onChange={(waterfallCurve) => patchWater({ waterfallCurve })} />
                        <NumberField id="wat-wf-mist" label="Neblina base" value={wc.waterfallMistIntensity ?? 1.25} min={0} max={3} step={0.1} onChange={(waterfallMistIntensity) => patchWater({ waterfallMistIntensity })} />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5 items-center">
                      <div className="text-[10px] text-zinc-400">Colores Somero / Profundo</div>
                      <div className="grid grid-cols-2 gap-1">
                        <input type="color" aria-label="Color agua superficial" value={wc.shallowColor} onChange={(e) => patchWater({ shallowColor: e.target.value })} className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5" />
                        <input type="color" aria-label="Color agua profunda" value={wc.deepColor} onChange={(e) => patchWater({ deepColor: e.target.value })} className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-zinc-200 pt-0.5">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={wc.enableWakeTrail !== false}
                          onChange={(e) => patchWater({ enableWakeTrail: e.target.checked })}
                          className="accent-cyan-500"
                        />
                        <span>Estela y Ondas</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(wc.planarReflections)}
                          onChange={(e) => patchWater({ planarReflections: e.target.checked })}
                          className="accent-cyan-500"
                        />
                        <span>Reflejos WebGL</span>
                      </label>
                    </div>
                    <div className="space-y-1 border-t border-cyan-500/20 pt-1.5">
                      <div className="text-[10px] font-medium text-cyan-200">
                        Objetos que generan ondas y estelas
                      </div>
                      <div className="flex gap-1">
                        <select
                          aria-label="Objeto que interactúa con el agua"
                          value={waterObjToAdd}
                          onChange={(e) => setWaterObjToAdd(e.target.value)}
                          className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                        >
                          <option value="">Seleccionar barco / jugador...</option>
                          {scene.objects
                            .filter((cand) => cand.id !== obj.id && (cand.type === 'mesh_3d' || Boolean(cand.vehicle?.enabled)) && cand.mesh3d?.shape !== 'water' && cand.mesh3d?.shape !== 'terrain')
                            .map((cand) => (
                              <option key={cand.id} value={cand.id}>{cand.name}</option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const nextId = waterObjToAdd || scene.objects.find((cand) => cand.id !== obj.id && (cand.type === 'mesh_3d' || Boolean(cand.vehicle?.enabled)) && cand.mesh3d?.shape !== 'water' && cand.mesh3d?.shape !== 'terrain')?.id;
                            if (!nextId) return;
                            const prevList = wc.interactingEntities ?? [];
                            if (!prevList.includes(nextId)) {
                              patchWater({ interactingEntities: [...prevList, nextId] });
                            }
                            setWaterObjToAdd('');
                          }}
                          className="rounded bg-cyan-600/80 px-2 py-1 text-[10px] font-semibold text-white hover:bg-cyan-500"
                        >
                          + Añadir Objeto
                        </button>
                      </div>
                      {(wc.interactingEntities?.length ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {wc.interactingEntities!.map((eid) => {
                            const match = scene.objects.find((o) => o.id === eid);
                            return (
                              <span
                                key={eid}
                                className="inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-950/40 px-1.5 py-0.5 text-[10px] text-cyan-200"
                              >
                                <span>{match?.name ?? eid}</span>
                                <button
                                  type="button"
                                  aria-label={`Quitar ${match?.name ?? eid}`}
                                  onClick={() =>
                                    patchWater({
                                      interactingEntities: (wc.interactingEntities ?? []).filter((x) => x !== eid),
                                    })
                                  }
                                  className="text-cyan-400 hover:text-red-400"
                                >
                                  ×
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5 border-t border-cyan-500/20 pt-1.5">
                      <div className="text-[10px] font-medium text-cyan-200">
                        Texturas Personalizadas (Espuma, Orilla, Ripples y Cascada)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {renderTexPicker('wat-foam-tex', 'Textura Espuma', 'Procedural (espuma)', 'foamTextureAssetId')}
                        {renderTexPicker('wat-rip-tex', 'Textura Ondas/Ripples', 'Procedural (anillos)', 'rippleTextureAssetId')}
                        {renderTexPicker('wat-spl-tex', 'Textura Salpicadura', 'Procedural (gotas)', 'splashTextureAssetId')}
                        {renderTexPicker('wat-nrm-tex', 'Normal Map Agua', 'Procedural (micro-olas)', 'normalTextureAssetId')}
                        {wc.preset === 'waterfall' && renderTexPicker('wat-wf-tex', 'Textura Chorros Cascada', 'Procedural (cascada)', 'waterfallTextureAssetId')}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {m3.shape === 'grass_field' && (() => {
                const fc = m3.foliageConfig ?? {
                  kind: 'tall_grass' as const,
                  speciesId: 'tall_grass',
                  seed: 4219,
                  colorBase: '#15803d',
                  colorTip: '#86efac',
                  windStrength: 0.42,
                  windSpeed: 2.5,
                  interactionRadius: 1.9,
                  instances: [],
                };
                const rFc = resolveWindFoliageConfig(fc);
                const patchFol = (p: Partial<typeof fc>) => patchM3({ foliageConfig: { ...fc, ...p } });
                const applyPreset = (speciesId: string) => {
                  const pr = getSpeciesPreset(speciesId);
                  const nextFoliageConfig = {
                    ...fc,
                    speciesId: pr.id,
                    kind: pr.kind,
                    colorBase: pr.colorBase,
                    colorTip: pr.colorTip,
                    interactionRadius: pr.interactionRadius,
                    alignToNormal: pr.alignToNormal,
                    windStrength: pr.wind.strength,
                    windSpeed: pr.wind.speed,
                    windDirDeg: pr.wind.dirDeg,
                    gustStrength: pr.wind.gustStrength,
                    gustFreq: pr.wind.gustFreq,
                    stiffness: pr.wind.stiffness,
                    gustResponse: pr.wind.gustResponse,
                    shakeVsBend: pr.wind.shakeVsBend,
                    trampleRecoverySec: pr.wind.trampleRecoverySec,
                    avoidRoads: pr.placement.avoidRoads,
                    avoidWater: pr.placement.avoidWater,
                    maxSlopeDeg: pr.placement.maxSlopeDeg,
                    lodNear: pr.lodNear,
                    lodMid: pr.lodMid,
                    lodFar: pr.lodFar,
                    trunkCollider: pr.trunkCollider,
                    trunkColliderRadius: pr.trunkColliderRadius,
                    trunk: pr.trunk ? { ...pr.trunk } : undefined,
                    branches: pr.branches ? { ...pr.branches } : undefined,
                    leaves: pr.leaves ? { ...pr.leaves, assetId: fc.leaves?.assetId ?? fc.assetId ?? null } : undefined,
                  };
                  const shouldRescatter =
                    (rFc.kind !== pr.kind && (pr.kind === 'tree' || rFc.kind === 'tree')) ||
                    (pr.kind === 'tree' && fc.instances.length > 36);
                  if (shouldRescatter) {
                    const resolvedNext = resolveWindFoliageConfig(nextFoliageConfig);
                    nextFoliageConfig.instances = scatterVegetationInstances(
                      scene,
                      [],
                      obj.transform3d?.x ?? 0,
                      obj.transform3d?.z ?? 0,
                      pr.kind === 'tree' ? 22 : 14,
                      pr.kind === 'tree' ? 14 : 120,
                      resolvedNext,
                      resolvedNext.seed
                    );
                  }
                  patchM3({
                    foliageConfig: nextFoliageConfig,
                  });
                };
                const handleRegenerateSeed = (nextSeed: number) => {
                  const nextCfg = resolveWindFoliageConfig({ ...fc, seed: nextSeed });
                  const count =
                    rFc.kind === 'tree'
                      ? fc.instances.length > 36 || fc.instances.length === 0
                        ? 14
                        : Math.max(10, Math.min(32, fc.instances.length))
                      : Math.max(60, fc.instances.length > 0 ? fc.instances.length : 120);
                  const fresh = scatterVegetationInstances(
                    scene,
                    [],
                    obj.transform3d?.x ?? 0,
                    obj.transform3d?.z ?? 0,
                    rFc.kind === 'tree' ? 22 : 14,
                    count,
                    nextCfg,
                    nextSeed
                  );
                  patchFol({ seed: nextSeed, instances: fresh });
                };

                return (
                  <div className="space-y-2 rounded border border-lime-500/30 bg-lime-500/5 p-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-lime-300">
                      <span>Nexus Vegetation</span>
                      <span className="font-mono">{fc.instances.length} instancias</span>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Especie / Preset Bioma</label>
                      <select
                        aria-label="Especie de vegetación"
                        value={rFc.speciesId}
                        onChange={(e) => applyPreset(e.target.value)}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                      >
                        {VEGETATION_SPECIES_LIST.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.kind === 'tree' ? '🌳' : sp.kind === 'reed' ? '🌾' : sp.kind === 'flower' ? '🌸' : '🌿'} {sp.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-[1fr_auto_auto] items-end gap-1">
                      <NumberField
                        id="fol-seed"
                        label="Semilla (Seed)"
                        value={rFc.seed}
                        min={1}
                        max={999999}
                        step={1}
                        onChange={(seed) => patchFol({ seed: Math.max(1, Math.round(seed)) })}
                      />
                      <button
                        type="button"
                        onClick={() => handleRegenerateSeed(rFc.seed + 7)}
                        className="h-7 rounded border border-lime-500/40 bg-lime-500/15 px-2 text-[10px] font-semibold text-lime-200 hover:bg-lime-500/25"
                        title="Sembrar nuevamente respetando carreteras, agua y pendiente"
                      >
                        Regenerar
                      </button>
                      <button
                        type="button"
                        onClick={() => patchFol({ instances: [] })}
                        className="h-7 rounded border border-rose-500/40 bg-rose-500/15 px-2 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25"
                        title="Vaciar todas las instancias"
                      >
                        Limpiar
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                        <span>Color base</span>
                        <input type="color" aria-label="Color base vegetación" value={rFc.colorBase} onChange={(e) => patchFol({ colorBase: e.target.value })} className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5" />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                        <span>Color punta / copa</span>
                        <input type="color" aria-label="Color punta vegetación" value={rFc.colorTip} onChange={(e) => patchFol({ colorTip: e.target.value })} className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5" />
                      </label>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Tarjeta PNG de Hoja / Planta (Alpha)</label>
                      <select
                        aria-label="Textura PNG de hoja o planta"
                        value={fc.leaves?.assetId ?? fc.assetId ?? ''}
                        onChange={(e) => {
                          const aid = e.target.value || null;
                          patchFol({
                            assetId: aid,
                            leaves: { ...rFc.leaves, assetId: aid },
                          });
                        }}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                      >
                        <option value="">(Textura botánica procedural con alpha)</option>
                        {imageAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            🍃 {a.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {rFc.kind === 'tree' && (
                      <div className="space-y-1.5 rounded border border-emerald-500/25 bg-[#121614] p-2">
                        <div className="text-[10px] font-semibold text-emerald-300">
                          Árbol Procedural (Tronco + Ramas + 3 LOD)
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <NumberField id="tree-th" label="Altura tronco" value={rFc.trunk.height} min={1} max={14} step={0.2} onChange={(h) => patchFol({ trunk: { ...rFc.trunk, height: h } })} />
                          <NumberField id="tree-tr" label="Radio base" value={rFc.trunk.baseRadius} min={0.1} max={1.5} step={0.04} onChange={(r) => patchFol({ trunk: { ...rFc.trunk, baseRadius: r } })} />
                          <NumberField id="tree-tc" label="Curvatura" value={rFc.trunk.curve} min={0} max={2.5} step={0.05} onChange={(c) => patchFol({ trunk: { ...rFc.trunk, curve: c } })} />
                          <NumberField id="tree-bc" label="Ramas" value={rFc.branches.count} min={2} max={12} step={1} onChange={(cnt) => patchFol({ branches: { ...rFc.branches, count: Math.round(cnt) } })} />
                          <NumberField id="tree-bl" label="Niveles ramas" value={rFc.branches.levels} min={1} max={2} step={1} onChange={(lv) => patchFol({ branches: { ...rFc.branches, levels: Math.round(lv) } })} />
                          <NumberField id="tree-hang" label="Colgantes" value={rFc.branches.hangingFoliage ?? 0} min={0} max={1} step={0.1} onChange={(hf) => patchFol({ branches: { ...rFc.branches, hangingFoliage: hf } })} />
                          <NumberField id="tree-ls" label="Tamaño hojas" value={rFc.leaves.cardSize} min={0.5} max={4.5} step={0.1} onChange={(cs) => patchFol({ leaves: { ...rFc.leaves, cardSize: cs } })} />
                          <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                            <span>Color corteza</span>
                            <input type="color" aria-label="Color corteza tronco" value={rFc.trunk.color} onChange={(e) => patchFol({ trunk: { ...rFc.trunk, color: e.target.value } })} className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5" />
                          </label>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <NumberField id="tree-ln" label="LOD Cerca" value={rFc.lodNear} min={6} max={80} step={2} onChange={(lodNear) => patchFol({ lodNear })} />
                          <NumberField id="tree-lm" label="LOD Media" value={rFc.lodMid} min={14} max={150} step={2} onChange={(lodMid) => patchFol({ lodMid })} />
                          <NumberField id="tree-lf" label="LOD Lejos" value={rFc.lodFar} min={30} max={350} step={5} onChange={(lodFar) => patchFol({ lodFar })} />
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rFc.trunkCollider}
                              onChange={(e) => patchFol({ trunkCollider: e.target.checked })}
                              className="accent-emerald-500"
                            />
                            <span>Colisión en tronco</span>
                          </label>
                          <div className="w-24">
                            <NumberField id="tree-colr" label="Radio col." value={rFc.trunkColliderRadius} min={0.1} max={1.5} step={0.04} onChange={(trunkColliderRadius) => patchFol({ trunkColliderRadius })} />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5 rounded border border-sky-500/20 bg-[#12141a] p-2">
                      <div className="text-[10px] font-semibold text-sky-300">
                        Viento Direccional v2 y Pisoteo
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <NumberField id="fol-ws" label="Viento" value={rFc.windStrength} min={0} max={2} step={0.05} onChange={(windStrength) => patchFol({ windStrength })} />
                        <NumberField id="fol-wsp" label="Velocidad" value={rFc.windSpeed} min={0.2} max={8} step={0.1} onChange={(windSpeed) => patchFol({ windSpeed })} />
                        <NumberField id="fol-wdir" label="Dirección °" value={rFc.windDirDeg} min={0} max={360} step={5} onChange={(windDirDeg) => patchFol({ windDirDeg })} />
                        <NumberField id="fol-gust" label="Ráfagas" value={rFc.gustStrength} min={0} max={2} step={0.05} onChange={(gustStrength) => patchFol({ gustStrength })} />
                        <NumberField id="fol-stiff" label="Rigidez" value={rFc.stiffness} min={0.3} max={4} step={0.1} onChange={(stiffness) => patchFol({ stiffness })} />
                        <NumberField id="fol-svb" label="Temblor" value={rFc.shakeVsBend} min={0} max={1} step={0.05} onChange={(shakeVsBend) => patchFol({ shakeVsBend })} />
                        <NumberField id="fol-ir" label="Radio emp." value={rFc.interactionRadius} min={0} max={6} step={0.1} onChange={(interactionRadius) => patchFol({ interactionRadius })} />
                        <NumberField id="fol-tr" label="Recup. s" value={rFc.trampleRecoverySec} min={0} max={12} step={0.2} onChange={(trampleRecoverySec) => patchFol({ trampleRecoverySec })} />
                      </div>
                    </div>

                    {(() => {
                      const vegTargets = rFc.interactionTargetIds ?? [];
                      const vegCandidates = scene.objects.filter(
                        (cand) =>
                          cand.id !== obj.id &&
                          (cand.type === 'mesh_3d' || cand.type === 'container' || Boolean(cand.vehicle?.enabled)) &&
                          cand.mesh3d?.shape !== 'water' &&
                          cand.mesh3d?.shape !== 'grass_field' &&
                          cand.mesh3d?.shape !== 'terrain' &&
                          !vegTargets.includes(cand.id)
                      );
                      return (
                        <div className="space-y-1.5 rounded border border-emerald-500/25 bg-[#111715] p-2">
                          <label htmlFor="veg-interact-mode" className="block text-[10px] font-semibold text-emerald-300">
                            Personajes / Objetos que interactúan con esta vegetación
                          </label>
                          <select
                            id="veg-interact-mode"
                            value={rFc.interactionMode}
                            onChange={(e) =>
                              patchFol({
                                interactionMode: e.target.value as 'player_auto' | 'selected' | 'all_actors',
                              })
                            }
                            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                          >
                            <option value="player_auto">Jugador principal + añadidos (+)</option>
                            <option value="selected">Solo personajes/objetos elegidos (+)</option>
                            <option value="all_actors">Todos los actores dinámicos</option>
                          </select>
                          <div className="flex gap-1">
                            <select
                              aria-label="Seleccionar personaje u objeto para vegetación"
                              value={vegActorToAdd}
                              onChange={(e) => setVegActorToAdd(e.target.value)}
                              className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="">Elegir personaje / vehículo / objeto...</option>
                              {vegCandidates.map((cand) => (
                                <option key={cand.id} value={cand.id}>
                                  {cand.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              aria-label="Añadir objeto a vegetación"
                              onClick={() => {
                                const nextId = vegActorToAdd || vegCandidates[0]?.id;
                                if (!nextId) return;
                                if (!vegTargets.includes(nextId)) {
                                  patchFol({
                                    interactionTargetIds: [...vegTargets, nextId],
                                  });
                                }
                                setVegActorToAdd('');
                              }}
                              className="rounded bg-emerald-600/85 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                            >
                              + Añadir
                            </button>
                          </div>
                          {vegTargets.length > 0 ? (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {vegTargets.map((tid) => {
                                const match = scene.objects.find((x) => x.id === tid);
                                const lbl = match?.name ?? tid;
                                return (
                                  <span
                                    key={tid}
                                    className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] text-emerald-100"
                                  >
                                    <span className="max-w-[140px] truncate">{lbl}</span>
                                    <button
                                      type="button"
                                      aria-label={`Quitar interacción vegetación de ${lbl}`}
                                      onClick={() =>
                                        patchFol({
                                          interactionTargetIds: vegTargets.filter((x) => x !== tid),
                                        })
                                      }
                                      className="text-emerald-300 hover:text-white"
                                    >
                                      ×
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-[10px] text-zinc-400">
                              {rFc.interactionMode === 'selected'
                                ? 'Añade personajes u objetos con + para que aparten esta hierba.'
                                : 'Solo calculará el empuje con el jugador y los añadidos.'}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="space-y-1 rounded border border-amber-500/20 bg-[#161511] p-2">
                      <div className="text-[10px] font-semibold text-amber-300">
                        Máscara de Terreno (Splat / Agua / Pendiente)
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-zinc-300">
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input type="checkbox" checked={rFc.avoidRoads} onChange={(e) => patchFol({ avoidRoads: e.target.checked })} className="accent-amber-500" />
                          <span>Evitar caminos/roca</span>
                        </label>
                        {rFc.kind === 'reed' ? (
                          <span className="text-[10px] text-lime-300/90">Orilla de agua activa</span>
                        ) : (
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={rFc.avoidWater} onChange={(e) => patchFol({ avoidWater: e.target.checked })} className="accent-amber-500" />
                            <span>Evitar agua</span>
                          </label>
                        )}
                      </div>
                      <NumberField id="fol-slope" label="Pendiente máx (°)" value={rFc.maxSlopeDeg} min={5} max={85} step={1} onChange={(maxSlopeDeg) => patchFol({ maxSlopeDeg })} />
                    </div>

                    <select
                      aria-label="Modelo 3D para Scatter InstancedMesh"
                      value={fc.modelAssetId ?? ''}
                      onChange={(e) => patchFol({ modelAssetId: e.target.value || null })}
                      className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                    >
                      <option value="">(Vegetación procedural Nexus Vegetation)</option>
                      {model3dAssets.map((a) => (
                        <option key={a.id} value={a.id}>
                          🌲 {a.name} ({a.format.toUpperCase()})
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fc.alignToNormal !== false}
                        onChange={(e) => patchFol({ alignToNormal: e.target.checked })}
                        className="accent-lime-500"
                      />
                      <span>Alinear inclinación a la normal del terreno</span>
                    </label>
                  </div>
                );
              })()}

              {m3.glbNodePath && (
                <div className="space-y-1.5 rounded border border-violet-500/40 bg-violet-500/10 p-2 text-[11px]">
                  <div className="flex items-center justify-between text-violet-200 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-violet-300" />
                      Pieza GLB Desplegada
                    </span>
                    {m3.glbHasEmbeddedTexture && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] text-emerald-300">
                        Textura embebida
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[10px] text-zinc-400">
                    Nodo: {m3.glbNodeName || 'Mesh'} ({m3.glbNodePath})
                  </div>
                  {m3.glbBaselineColor && (
                    <button
                      type="button"
                      onClick={() =>
                        patchM3({
                          color: m3.glbBaselineColor!,
                          metalness: m3.glbBaselineMetalness ?? m3.metalness,
                          roughness: m3.glbBaselineRoughness ?? m3.roughness,
                          emissive: m3.glbBaselineEmissive ?? '#000000',
                          emissiveIntensity: m3.glbBaselineEmissiveIntensity ?? 0,
                        })
                      }
                      className="w-full rounded border border-violet-400/40 bg-[#181624] py-1 text-[10px] font-medium text-violet-200 hover:bg-violet-500/20"
                    >
                      Restaurar Material Original GLB
                    </button>
                  )}
                </div>
              )}

              {/* PBR Studio + Presets + Editor UV + Auto-Generador Sobel */}
              <div className="space-y-2 rounded border border-[#2c3140] bg-[#161820] p-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    PBR Studio (5 Ranuras + Barniz)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setUvEditorOpen(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-sky-500/50 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-sky-300" />
                  <span>Editor Visual UV / Textura (Escalar y Rotar)</span>
                </button>

                <div className="grid grid-cols-[1fr_auto] items-center gap-1.5 rounded border border-[#282d3b] bg-[#12141b] px-2 py-1 text-[10px]">
                  <select
                    aria-label="Proyección UV del modelo"
                    value={m3.uvTransform?.projection ?? 'mesh_uv'}
                    onChange={(e) =>
                      patchM3({
                        uvTransform: {
                          repeatX: m3.uvTransform?.repeatX ?? 1,
                          repeatY: m3.uvTransform?.repeatY ?? 1,
                          offsetX: m3.uvTransform?.offsetX ?? 0,
                          offsetY: m3.uvTransform?.offsetY ?? 0,
                          rotationDeg: m3.uvTransform?.rotationDeg ?? 0,
                          wrapMode: m3.uvTransform?.wrapMode ?? 'repeat',
                          projection: e.target.value as UvProjectionMode,
                        },
                      })
                    }
                    className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-[10.5px] text-zinc-200"
                  >
                    <option value="mesh_uv">UV: Original del Modelo</option>
                    <option value="box_triplanar">UV: Caja Auto (Triplanar)</option>
                    <option value="planar_xz">UV: Plano Superior (XZ)</option>
                    <option value="planar_xy">UV: Plano Frontal (XY)</option>
                    <option value="cylindrical">UV: Cilíndrico</option>
                  </select>
                  {m3.uvTransform && (
                    <button
                      type="button"
                      onClick={() => patchM3({ uvTransform: undefined })}
                      title="Restablecer escala/rotación UV"
                      className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-white"
                    >
                      Reset
                    </button>
                  )}
                </div>
                {m3.uvTransform && (
                  <div className="text-[10px] text-sky-300/80 font-mono">
                    Escala: {(m3.uvTransform.repeatX ?? 1).toFixed(2)}×
                    {(m3.uvTransform.repeatY ?? 1).toFixed(2)} · Rot:{' '}
                    {Math.round(m3.uvTransform.rotationDeg ?? 0)}°
                  </div>
                )}

                {/* Presets de Material PBR en 1 clic */}
                <div className="grid grid-cols-3 gap-1">
                  {PBR_MATERIAL_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.description}
                      onClick={() => patchM3(preset.patch)}
                      className={`rounded border px-1.5 py-1 text-[10px] font-medium truncate transition-colors ${
                        m3.materialPreset === preset.id
                          ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                          : 'border-[#2f3344] bg-[#1d202b] text-zinc-300 hover:border-sky-500/50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <NumberField
                    id="m3-metal"
                    label="Metálico"
                    value={m3.metalness}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(metalness) => patchM3({ metalness })}
                  />
                  <NumberField
                    id="m3-rough"
                    label="Rugosidad"
                    value={m3.roughness}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(roughness) => patchM3({ roughness })}
                  />
                  <NumberField
                    id="m3-cc"
                    label="Clearcoat"
                    value={m3.clearcoat ?? 0}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(clearcoat) => patchM3({ clearcoat })}
                  />
                  <NumberField
                    id="m3-trans"
                    label="Cristal"
                    value={m3.transmission ?? 0}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(transmission) => patchM3({ transmission })}
                  />
                  <NumberField
                    id="m3-emi-int"
                    label="Int. Emisiva"
                    value={m3.emissiveIntensity ?? 0}
                    min={0}
                    max={5}
                    step={0.1}
                    onChange={(emissiveIntensity) => patchM3({ emissiveIntensity })}
                  />
                  <input
                    type="color"
                    aria-label="Color emisivo"
                    value={m3.emissive ?? '#000000'}
                    onChange={(e) => patchM3({ emissive: e.target.value })}
                    className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] text-zinc-400">
                    Modelo 3D (.glb / .gltf / .fbx) — sustituye apariencia en el mismo lugar
                  </label>
                  <select
                    aria-label="Modelo 3D GLB o FBX"
                    value={m3.glbAssetId ?? ''}
                    onChange={(e) => {
                      const glbId = e.target.value || null;
                      patchM3({
                        glbAssetId: glbId,
                        shape: glbId ? 'glb' : (m3.shape === 'glb' ? 'box' : m3.shape),
                        clipNames: undefined,
                      });
                    }}
                    className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                  >
                    <option value="">(Usar forma modular estándar)</option>
                    {model3dAssets.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.format.toUpperCase()})</option>
                    ))}
                  </select>
                </div>

                {/* 5 ranuras de mapas PBR + Activación selectiva + Barras de intensidad */}
                <div className="space-y-1.5 rounded border border-[#2a2c38] bg-[#141418] p-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] font-medium text-zinc-300">
                      1. Albedo / Color Base
                    </label>
                    <select
                      aria-label="Textura Albedo 3D"
                      value={m3.textureAssetId ?? ''}
                      onChange={(e) => patchM3({ textureAssetId: e.target.value || null })}
                      className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                    >
                      <option value="">(Sin textura Albedo)</option>
                      {imageAssets.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>

                  {(
                    [
                      {
                        label: '2. Normal Map (Relieve)',
                        assetVal: m3.normalAssetId ?? '',
                        onAssetChange: (val: string | null) => patchM3({ normalAssetId: val, normalMapEnabled: true }),
                        enabled: m3.normalMapEnabled !== false,
                        onToggle: (v: boolean) => patchM3({ normalMapEnabled: v }),
                        sliderLabel: 'Intensidad',
                        sliderVal: m3.normalScale ?? 1,
                        min: 0,
                        max: 3,
                        step: 0.05,
                        onSlide: (v: number) => patchM3({ normalScale: v }),
                      },
                      {
                        label: '3. Roughness Map (Brillo)',
                        assetVal: m3.roughnessAssetId ?? '',
                        onAssetChange: (val: string | null) => patchM3({ roughnessAssetId: val, roughnessMapEnabled: true }),
                        enabled: m3.roughnessMapEnabled !== false,
                        onToggle: (v: boolean) => patchM3({ roughnessMapEnabled: v }),
                        sliderLabel: 'Factor',
                        sliderVal: m3.roughness ?? 0.65,
                        min: 0,
                        max: 1,
                        step: 0.02,
                        onSlide: (v: number) => patchM3({ roughness: v }),
                      },
                      {
                        label: '4. Metalness Map (Metal)',
                        assetVal: m3.metalnessAssetId ?? '',
                        onAssetChange: (val: string | null) => patchM3({ metalnessAssetId: val, metalnessMapEnabled: true }),
                        enabled: m3.metalnessMapEnabled !== false,
                        onToggle: (v: boolean) => patchM3({ metalnessMapEnabled: v }),
                        sliderLabel: 'Factor',
                        sliderVal: m3.metalness ?? 0.2,
                        min: 0,
                        max: 1,
                        step: 0.02,
                        onSlide: (v: number) => patchM3({ metalness: v }),
                      },
                      {
                        label: '5. Oclusión (AO)',
                        assetVal: m3.aoAssetId ?? '',
                        onAssetChange: (val: string | null) => patchM3({ aoAssetId: val, aoMapEnabled: true }),
                        enabled: m3.aoMapEnabled !== false,
                        onToggle: (v: boolean) => patchM3({ aoMapEnabled: v }),
                        sliderLabel: 'Fuerza AO',
                        sliderVal: m3.aoIntensity ?? 0.9,
                        min: 0,
                        max: 2,
                        step: 0.05,
                        onSlide: (v: number) => patchM3({ aoIntensity: v }),
                      },
                      {
                        label: '6. Emisivo Map (Luz)',
                        assetVal: m3.emissiveAssetId ?? '',
                        onAssetChange: (val: string | null) => patchM3({ emissiveAssetId: val, emissiveMapEnabled: true }),
                        enabled: m3.emissiveMapEnabled !== false,
                        onToggle: (v: boolean) => patchM3({ emissiveMapEnabled: v }),
                        sliderLabel: 'Emisión',
                        sliderVal: m3.emissiveIntensity ?? 0,
                        min: 0,
                        max: 5,
                        step: 0.1,
                        onSlide: (v: number) => patchM3({ emissiveIntensity: v }),
                      },
                    ]
                  ).map((slot) => (
                    <div
                      key={slot.label}
                      className={`rounded border px-2 py-1.5 space-y-1 transition-opacity ${
                        slot.enabled
                          ? 'border-[#2d3040] bg-[#181922]'
                          : 'border-[#252630] bg-[#141418] opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <label className="flex items-center gap-1.5 text-[10.5px] font-medium text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label={`Activar ${slot.label}`}
                            checked={slot.enabled}
                            onChange={(e) => slot.onToggle(e.target.checked)}
                            className="accent-amber-400"
                          />
                          <span>{slot.label}</span>
                        </label>
                        <select
                          aria-label={slot.label}
                          value={slot.assetVal}
                          onChange={(e) => slot.onAssetChange(e.target.value || null)}
                          className="max-w-[130px] rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-[10px] text-zinc-100"
                        >
                          <option value="">(Ninguno)</option>
                          {imageAssets.map((a) => (
                            <option key={a.id} value={a.id}>{a.name}</option>
                          ))}
                        </select>
                      </div>
                      <label className="flex items-center gap-2 text-[10px] text-zinc-400">
                        <span className="w-16 shrink-0">{slot.sliderLabel}</span>
                        <input
                          type="range"
                          aria-label={`${slot.sliderLabel} ${slot.label}`}
                          min={slot.min}
                          max={slot.max}
                          step={slot.step}
                          value={slot.sliderVal}
                          onChange={(e) => slot.onSlide(Number(e.target.value))}
                          className="h-1 flex-1 accent-amber-400 cursor-pointer"
                        />
                        <span className="w-8 text-right font-mono text-[10px] text-amber-300 tabular-nums">
                          {slot.sliderVal.toFixed(2)}
                        </span>
                      </label>
                    </div>
                  ))}
                </div>

                {/* Generador PBR Automático desde Color/Albedo (Normal + Roughness + Metalness + AO) */}
                {onCreateAsset && (
                  <div className="space-y-1.5 rounded border border-amber-500/30 bg-amber-500/5 p-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                      Generador PBR según Albedo
                    </div>
                    <div className="space-y-1 text-[10px] text-zinc-300">
                      <label className="flex items-center gap-2 min-w-0">
                        <span className="w-11 shrink-0 text-zinc-400">Normal</span>
                        <input
                          type="range"
                          min={0.5}
                          max={5}
                          step={0.1}
                          value={pbrGenStrength}
                          onChange={(e) => setPbrGenStrength(Number(e.target.value))}
                          className="h-1 flex-1 min-w-0 accent-amber-400 cursor-pointer"
                        />
                        <span className="w-8 shrink-0 text-right font-mono">{pbrGenStrength.toFixed(1)}</span>
                      </label>
                      <label className="flex items-center gap-2 min-w-0">
                        <span className="w-11 shrink-0 text-zinc-400">Rough</span>
                        <input
                          type="range"
                          min={0.1}
                          max={0.95}
                          step={0.05}
                          value={pbrGenRoughBase}
                          onChange={(e) => setPbrGenRoughBase(Number(e.target.value))}
                          className="h-1 flex-1 min-w-0 accent-amber-400 cursor-pointer"
                        />
                        <span className="w-8 shrink-0 text-right font-mono">{pbrGenRoughBase.toFixed(2)}</span>
                      </label>
                      <label className="flex items-center gap-2 min-w-0">
                        <span className="w-11 shrink-0 text-zinc-400">Metal</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={pbrGenMetalBase}
                          onChange={(e) => setPbrGenMetalBase(Number(e.target.value))}
                          className="h-1 flex-1 min-w-0 accent-amber-400 cursor-pointer"
                        />
                        <span className="w-8 shrink-0 text-right font-mono">{pbrGenMetalBase.toFixed(2)}</span>
                      </label>
                      <label className="flex items-center gap-2 min-w-0">
                        <span className="w-11 shrink-0 text-zinc-400">AO</span>
                        <input
                          type="range"
                          min={0.2}
                          max={2.5}
                          step={0.1}
                          value={pbrGenAoStrength}
                          onChange={(e) => setPbrGenAoStrength(Number(e.target.value))}
                          className="h-1 flex-1 min-w-0 accent-amber-400 cursor-pointer"
                        />
                        <span className="w-8 shrink-0 text-right font-mono">{pbrGenAoStrength.toFixed(1)}</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={generatingPbrMaps}
                      onClick={async () => {
                        const albedoId = m3.textureAssetId;
                        if (!albedoId) {
                          setPbrNotice('Asigna primero una textura en "1. Albedo / Color Base" para generar sus mapas PBR.');
                          return;
                        }
                        const blob = assetBlobs?.get(albedoId);
                        const srcMeta = imageAssets.find((a) => a.id === albedoId);
                        if (!blob) {
                          setPbrNotice('No se encontró la imagen en memoria.');
                          return;
                        }
                        try {
                          setGeneratingPbrMaps(true);
                          setPbrNotice(null);
                          const res = await generatePbrAssetBlobsFromImage(blob, srcMeta?.name || obj.name, {
                            strength: pbrGenStrength,
                            baseRoughness: pbrGenRoughBase,
                            baseMetalness: pbrGenMetalBase,
                            aoStrength: pbrGenAoStrength,
                          });
                          const normalId = createId('asset');
                          const roughId = createId('asset');
                          const metalId = createId('asset');
                          const aoId = createId('asset');
                          const toDataUrl = (b?: Blob) =>
                            b
                              ? new Promise<string>((resolve) => {
                                  const fr = new FileReader();
                                  fr.onload = () => resolve(String(fr.result || ''));
                                  fr.onerror = () => resolve('');
                                  fr.readAsDataURL(b);
                                })
                              : Promise.resolve('');
                          const [normalThumb, roughThumb, metalThumb, aoThumb] = await Promise.all([
                            toDataUrl(res.normalBlob),
                            toDataUrl(res.roughnessBlob),
                            toDataUrl(res.metalnessBlob),
                            toDataUrl(res.aoBlob),
                          ]);
                          const baseLabel = srcMeta?.name || obj.name;
                          const saves: Array<Promise<void>> = [];
                          if (res.normalBlob) {
                            saves.push(
                              Promise.resolve(
                                onCreateAsset(
                                  {
                                    id: normalId,
                                    name: `${baseLabel} Normal`,
                                    filename: res.normalFilename,
                                    kind: 'image',
                                    format: 'png',
                                    thumbnailDataUrl: normalThumb,
                                    mimeType: 'image/png',
                                    size: res.normalBlob.size,
                                    width: res.width,
                                    height: res.height,
                                    createdAt: Date.now(),
                                    tags: ['pbr', 'normal'],
                                  },
                                  res.normalBlob
                                )
                              )
                            );
                          }
                          if (res.roughnessBlob) {
                            saves.push(
                              Promise.resolve(
                                onCreateAsset(
                                  {
                                    id: roughId,
                                    name: `${baseLabel} Roughness`,
                                    filename: res.roughnessFilename,
                                    kind: 'image',
                                    format: 'png',
                                    thumbnailDataUrl: roughThumb,
                                    mimeType: 'image/png',
                                    size: res.roughnessBlob.size,
                                    width: res.width,
                                    height: res.height,
                                    createdAt: Date.now(),
                                    tags: ['pbr', 'roughness'],
                                  },
                                  res.roughnessBlob
                                )
                              )
                            );
                          }
                          if (res.metalnessBlob) {
                            saves.push(
                              Promise.resolve(
                                onCreateAsset(
                                  {
                                    id: metalId,
                                    name: `${baseLabel} Metalness`,
                                    filename: res.metalnessFilename,
                                    kind: 'image',
                                    format: 'png',
                                    thumbnailDataUrl: metalThumb,
                                    mimeType: 'image/png',
                                    size: res.metalnessBlob.size,
                                    width: res.width,
                                    height: res.height,
                                    createdAt: Date.now(),
                                    tags: ['pbr', 'metalness'],
                                  },
                                  res.metalnessBlob
                                )
                              )
                            );
                          }
                          if (res.aoBlob) {
                            saves.push(
                              Promise.resolve(
                                onCreateAsset(
                                  {
                                    id: aoId,
                                    name: `${baseLabel} AO`,
                                    filename: res.aoFilename,
                                    kind: 'image',
                                    format: 'png',
                                    thumbnailDataUrl: aoThumb,
                                    mimeType: 'image/png',
                                    size: res.aoBlob.size,
                                    width: res.width,
                                    height: res.height,
                                    createdAt: Date.now(),
                                    tags: ['pbr', 'ao'],
                                  },
                                  res.aoBlob
                                )
                              )
                            );
                          }
                          await Promise.all(saves);
                          patchM3({
                            normalAssetId: res.normalBlob ? normalId : m3.normalAssetId,
                            roughnessAssetId: res.roughnessBlob ? roughId : m3.roughnessAssetId,
                            metalnessAssetId: res.metalnessBlob ? metalId : m3.metalnessAssetId,
                            aoAssetId: res.aoBlob ? aoId : m3.aoAssetId,
                            normalMapEnabled: true,
                            roughnessMapEnabled: true,
                            metalnessMapEnabled: true,
                            aoMapEnabled: true,
                          });
                          setPbrNotice('Normal, Roughness, Metalness y AO generados. Activa/desactiva cada casilla y ajusta sus intensidades arriba.');
                        } catch (err) {
                          setPbrNotice(err instanceof Error ? err.message : 'Error al generar mapas PBR.');
                        } finally {
                          setGeneratingPbrMaps(false);
                        }
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      <span>{generatingPbrMaps ? 'Generando 4 mapas PBR...' : 'Generar Todos los Mapas PBR (Normal/Rough/Metal/AO)'}</span>
                    </button>
                  </div>
                )}
                {pbrNotice && (
                  <p className="text-[10px] text-emerald-300 leading-snug">{pbrNotice}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-xs text-zinc-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={m3.castShadow}
                    onChange={(e) => patchM3({ castShadow: e.target.checked })}
                    className="accent-blue-500"
                  />
                  <span>Proyecta sombra</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={m3.receiveShadow}
                    onChange={(e) => patchM3({ receiveShadow: e.target.checked })}
                    className="accent-blue-500"
                  />
                  <span>Recibe sombras</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => setAnimModalOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-purple-500/40 bg-purple-600/15 px-2.5 py-1.5 text-xs font-medium text-purple-200 hover:bg-purple-600/25"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Máquina de Animaciones 3D ({obj.animStateMachine?.states.length ?? 0} estados)</span>
              </button>

              {(obj.animStateMachine?.states.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1">
                  {obj.animStateMachine!.states.map((st) => {
                    const f = st.assetId ? assets.find((a) => a.id === st.assetId) : null;
                    return (
                      <span
                        key={st.id}
                        className="inline-flex items-center gap-1 rounded border border-purple-500/30 bg-[#1a1826] px-1.5 py-0.5 text-[10px] text-purple-200"
                      >
                        <strong>{st.name}</strong>
                        <span className="font-mono text-[9px] text-emerald-300">
                          {f ? `✓ ${f.filename || f.name}` : st.clipName}
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}

              <AnimationStateMachineModal
                open={animModalOpen}
                mode="3d"
                objectName={obj.name}
                clipNames={m3.clipNames && m3.clipNames.length > 0 ? m3.clipNames : ['Idle', 'Walk', 'Run', 'Jump']}
                assets={assets}
                assetBlobs={assetBlobs}
                onImportClipAsset={
                  onImportFiles
                    ? async (files) => {
                        const created = await onImportFiles(files);
                        return created && created[0] ? created[0].id : null;
                      }
                    : undefined
                }
                config={defaultAnimConfig}
                onClose={() => setAnimModalOpen(false)}
                onSave={(nextCfg) => {
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    animStateMachine: nextCfg,
                  }));
                  setAnimModalOpen(false);
                }}
              />

              {assetBlobs && (
                <UvMaterialEditorModal
                  open={uvEditorOpen}
                  onClose={() => setUvEditorOpen(false)}
                  targetObject={obj}
                  assets={assets}
                  assetBlobs={assetBlobs}
                  onImportFiles={
                    onImportFiles
                      ? (fl) => {
                          void onImportFiles(Array.from(fl));
                        }
                      : undefined
                  }
                  onApplyUvAndMaterial={(uvPatch) => {
                    patchM3(uvPatch);
                  }}
                />
              )}
            </InspectorSection>

            <InspectorSection
              title="Física 3D"
              defaultOpen={phy3.enabled || (phy3.cameraCollision ?? 'auto') !== 'auto'}
            >
              <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={phy3.enabled}
                  onChange={(e) => patchPhy3({ enabled: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Activar cuerpo físico 3D</span>
              </label>

              <div className="space-y-1 rounded border border-[#2a2a33] bg-[#141418] px-2 py-1.5">
                <label
                  htmlFor="phy3-cam-col"
                  className="flex items-center justify-between text-[11px] font-medium text-sky-300"
                >
                  <span>Colisión con cámara</span>
                  <span className="text-[10px] text-zinc-400">
                    {(phy3.cameraCollision ?? 'auto') === 'always'
                      ? 'Bloquea siempre'
                      : (phy3.cameraCollision ?? 'auto') === 'never'
                        ? 'Ignorada'
                        : 'Automática'}
                  </span>
                </label>
                <select
                  id="phy3-cam-col"
                  aria-label="Colisión con cámara"
                  value={phy3.cameraCollision ?? 'auto'}
                  onChange={(e) =>
                    patchPhy3({
                      cameraCollision: e.target.value as 'auto' | 'always' | 'never',
                    })
                  }
                  className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                >
                  <option value="auto">Automática (solo muros altos)</option>
                  <option value="always">Siempre bloquear cámara (Muro / Pared)</option>
                  <option value="never">Ignorar cámara (Atravesable)</option>
                </select>
              </div>

              {phy3.enabled && (() => {
                const t3Phy = obj.transform3d ?? { x: 0, y: 0.5, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
                const he = phy3.halfExtents ?? {
                  x: Math.max(0.1, Math.abs(t3Phy.sx) * 0.5),
                  y: Math.max(0.1, Math.abs(t3Phy.sy) * 0.5),
                  z: Math.max(0.1, Math.abs(t3Phy.sz) * 0.5),
                };
                const off = phy3.offset ?? { x: 0, y: 0, z: 0 };
                return (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => patchPhy3({ shape: 'mesh_exact', enabled: true })}
                    className={`w-full rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                      phy3.shape === 'mesh_exact'
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
                    }`}
                  >
                    {phy3.shape === 'mesh_exact'
                      ? '✓ Colisión Inteligente 3D (Malla Exacta activa)'
                      : '⚡ Colisión Inteligente 3D (Ajustar a Malla)'}
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Tipo cuerpo 3D"
                      value={phy3.bodyType}
                      onChange={(e) => patchPhy3({ bodyType: e.target.value as 'static' | 'dynamic' | 'kinematic' })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                    >
                      <option value="static">Estático (Suelo/Muro)</option>
                      <option value="dynamic">Dinámico (Gravedad)</option>
                      <option value="kinematic">Cinemático</option>
                    </select>
                    <select
                      aria-label="Forma colisionador 3D"
                      value={phy3.shape}
                      onChange={(e) =>
                        patchPhy3({ shape: e.target.value as Physics3DProperties['shape'] })
                      }
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                    >
                      <option value="box">Caja (OBB / AABB)</option>
                      <option value="sphere">Esfera</option>
                      <option value="capsule">Cápsula (Jugador)</option>
                      <option value="mesh_exact">Colisión Inteligente (Malla)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumberField id="phy3-mass" label="Masa" value={phy3.mass} min={0.1} max={10000} step={0.5} onChange={(mass) => patchPhy3({ mass })} />
                    <NumberField id="phy3-grav" label="Gravedad ×" value={phy3.gravityScale} min={0} max={20} step={0.1} onChange={(gravityScale) => patchPhy3({ gravityScale })} />
                    <NumberField id="phy3-rest" label="Rebote" value={phy3.restitution} min={0} max={1} step={0.05} onChange={(restitution) => patchPhy3({ restitution })} />
                    <NumberField id="phy3-fric" label="Fricción" value={phy3.friction} min={0} max={1} step={0.05} onChange={(friction) => patchPhy3({ friction })} />
                  </div>
                  {phy3.shape !== 'mesh_exact' && (
                    <div className="space-y-1.5 rounded border border-[#2a2a33] bg-[#141418] p-2">
                      <div className="flex items-center justify-between text-[10px] text-emerald-300">
                        <span className="font-semibold uppercase tracking-wide">Zona de colisión manual</span>
                        <button
                          type="button"
                          onClick={() =>
                            patchPhy3({
                              offset: { x: 0, y: 0, z: 0 },
                              halfExtents: {
                                x: Number(Math.max(0.2, Math.abs(t3Phy.sx) * 0.5).toFixed(2)),
                                y: Number(Math.max(0.1, Math.abs(t3Phy.sy) * 0.5).toFixed(2)),
                                z: Number(Math.max(0.2, Math.abs(t3Phy.sz) * 0.5).toFixed(2)),
                              },
                              radius: Number(Math.max(0.2, Math.max(Math.abs(t3Phy.sx), Math.abs(t3Phy.sz)) * 0.5).toFixed(2)),
                            })
                          }
                          className="rounded border border-emerald-500/30 px-1.5 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/15"
                        >
                          Auto-ajustar
                        </button>
                      </div>
                      <div className="text-[10px] text-zinc-400">Desfase (Offset X / Y / Z)</div>
                      <div className="grid grid-cols-3 gap-1">
                        <NumberField id="phy3-ox" label="OX" value={off.x} step={0.1} onChange={(x) => patchPhy3({ offset: { ...off, x } })} />
                        <NumberField id="phy3-oy" label="OY" value={off.y} step={0.1} onChange={(y) => patchPhy3({ offset: { ...off, y } })} />
                        <NumberField id="phy3-oz" label="OZ" value={off.z} step={0.1} onChange={(z) => patchPhy3({ offset: { ...off, z } })} />
                      </div>
                      {phy3.shape === 'sphere' ? (
                        <NumberField
                          id="phy3-rad"
                          label="Radio esfera"
                          value={phy3.radius ?? Math.max(he.x, he.y, he.z)}
                          min={0.1}
                          step={0.1}
                          onChange={(radius) => patchPhy3({ radius })}
                        />
                      ) : (
                        <>
                          <div className="text-[10px] text-zinc-400">Semiejes (Tamaño ÷ 2)</div>
                          <div className="grid grid-cols-3 gap-1">
                            <NumberField id="phy3-hx" label="HX" value={he.x} min={0.05} step={0.1} onChange={(x) => patchPhy3({ halfExtents: { ...he, x } })} />
                            <NumberField id="phy3-hy" label="HY" value={he.y} min={0.05} step={0.1} onChange={(y) => patchPhy3({ halfExtents: { ...he, y } })} />
                            <NumberField id="phy3-hz" label="HZ" value={he.z} min={0.05} step={0.1} onChange={(z) => patchPhy3({ halfExtents: { ...he, z } })} />
                          </div>
                        </>
                      )}
                      <p className="text-[10px] text-zinc-500">
                        Tip: Activa <strong>Colisiones</strong> y <strong>Editar Zona</strong> en el visor 3D para mover/escalar esta zona visualmente.
                      </p>
                    </div>
                  )}
                </div>
                );
              })()}
            </InspectorSection>

            <InspectorSection title="Agente IA (NavMesh A*)" defaultOpen={ai.enabled}>
              <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ai.enabled}
                  onChange={(e) => patchAi({ enabled: e.target.checked })}
                  className="accent-purple-500"
                />
                <span>Navegación espacial NavMesh IA</span>
              </label>

              {ai.enabled && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Modo de agente IA"
                      value={ai.mode}
                      onChange={(e) => patchAi({ mode: e.target.value as 'idle' | 'chase' | 'moveTo' })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                    >
                      <option value="idle">Quieto</option>
                      <option value="chase">Perseguir objetivo</option>
                      <option value="moveTo">Ir a coordenada (X,Z)</option>
                    </select>
                    <select
                      aria-label="Objetivo del agente IA"
                      value={ai.targetObjectId ?? ''}
                      onChange={(e) => patchAi({ targetObjectId: e.target.value || null })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                    >
                      <option value="">(Jugador / Objetivo)</option>
                      {scene.objects.filter((o) => o.id !== obj.id).map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumberField id="ai-spd" label="Vel." value={ai.speed} min={0.1} max={200} step={0.5} onChange={(speed) => patchAi({ speed })} />
                    <NumberField id="ai-stop" label="Dist. parada" value={ai.stoppingDistance} min={0.1} max={100} step={0.2} onChange={(stoppingDistance) => patchAi({ stoppingDistance })} />
                    <NumberField id="ai-avoid" label="Evasión" value={ai.avoidanceRadius} min={0.1} max={50} step={0.2} onChange={(avoidanceRadius) => patchAi({ avoidanceRadius })} />
                    <NumberField
                      id="ai-max-chase"
                      label="Alcance máx (0=∞)"
                      value={ai.maxChaseDistance ?? 0}
                      min={0}
                      max={5000}
                      step={1}
                      onChange={(v) => patchAi({ maxChaseDistance: v <= 0 ? undefined : v })}
                    />
                  </div>
                  <div className="space-y-1.5 rounded border border-purple-500/25 bg-[#14141a] p-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-purple-300">
                      Cono de Visión y Táctica IA
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumberField
                        id="ai-fov"
                        label="Cono visión °"
                        value={ai.visionFovDeg ?? 110}
                        min={15}
                        max={360}
                        step={5}
                        onChange={(visionFovDeg) => patchAi({ visionFovDeg })}
                      />
                      <NumberField
                        id="ai-vrange"
                        label="Rango vista (m)"
                        value={ai.visionRange ?? 24}
                        min={1}
                        max={500}
                        step={1}
                        onChange={(visionRange) => patchAi({ visionRange })}
                      />
                      <NumberField
                        id="ai-jump-h"
                        label="Salto ventana (m)"
                        value={ai.maxJumpHeight ?? 1.45}
                        min={0}
                        max={10}
                        step={0.1}
                        onChange={(maxJumpHeight) => patchAi({ maxJumpHeight })}
                      />
                      <NumberField
                        id="ai-flee"
                        label="Huir si HP ≤"
                        value={ai.fleeHealthRatio ?? 0.25}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(fleeHealthRatio) => patchAi({ fleeHealthRatio })}
                      />
                      <NumberField
                        id="ai-insist"
                        label="Insistir jug. ≤"
                        value={ai.insistDamageRatio ?? 0.35}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(insistDamageRatio) => patchAi({ insistDamageRatio })}
                      />
                    </div>
                    <div className="space-y-1 text-[11px] text-zinc-300">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ai.requireLineOfSight !== false}
                          onChange={(e) => patchAi({ requireLineOfSight: e.target.checked })}
                          className="accent-purple-500"
                        />
                        <span>Detectar por línea de visión (sin atravesar muros)</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ai.canJumpObstacles !== false}
                          onChange={(e) => patchAi({ canJumpObstacles: e.target.checked })}
                          className="accent-purple-500"
                        />
                        <span>Saltar ventanas / rodear muros altos</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ai.showVisionCone !== false}
                          onChange={(e) => patchAi({ showVisionCone: e.target.checked })}
                          className="accent-amber-500"
                        />
                        <span>Mostrar cono de visión en editor</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1 border-t border-[#2a2a33] pt-2">
                <label htmlFor="insp-navrole" className="block text-[10px] text-zinc-400">
                  Rol en Mapa IA (NavMesh)
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    id="insp-navrole"
                    value={obj.navRole ?? 'auto'}
                    onChange={(e) =>
                      onUpdateObject(obj.id, (prev) => ({
                        ...prev,
                        navRole: e.target.value as NavMeshObjectRole,
                      }))
                    }
                    className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                  >
                    <option value="auto">Automático (por tamaño)</option>
                    <option value="terrain">Terreno transitable</option>
                    <option value="obstacle">Obstáculo bloqueante</option>
                    <option value="ignore">Ignorar (solo visual)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const nav = buildNavMeshFromScene(scene, { cellSize: 1.2, maxSlopeDeg: 45 });
                      onUpdateScene((s) => ({ ...s, navMesh: nav }));
                    }}
                    title="Recalcular NavMesh con los roles actuales"
                    className="rounded bg-cyan-600/80 px-2 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
                  >
                    Hornear
                  </button>
                </div>
              </div>
            </InspectorSection>

            <InspectorSection title="Soft-Body (Tela / Soga / Cadena)" defaultOpen={Boolean(obj.softBody?.enabled)}>
              {(() => {
                const rawSb = obj.softBody;
                const normKind = normalizeSoftBodyKind(
                  rawSb?.kind ?? (obj.mesh3d?.shape === 'plane' ? 'cloth' : 'rope')
                );
                const sb: SoftBodyConfig = {
                  enabled: Boolean(rawSb?.enabled),
                  kind: normKind,
                  segments: rawSb?.segments ?? 10,
                  length: rawSb?.length ?? 4,
                  stiffness: rawSb?.stiffness ?? 0.9,
                  damping: rawSb?.damping ?? 0.97,
                  gravity: rawSb?.gravity ?? -18,
                  anchorStart: rawSb?.anchorStart ?? true,
                  anchorEnd: rawSb?.anchorEnd ?? false,
                  particleCount: rawSb?.particleCount ?? 18,
                  radius: rawSb?.radius ?? 0.16,
                  color: rawSb?.color ?? '#d97706',
                  cols: rawSb?.cols ?? 10,
                  rows: rawSb?.rows ?? 8,
                  windStrength: rawSb?.windStrength ?? 8,
                  windDirDeg: rawSb?.windDirDeg ?? 25,
                  useDynamicSkeleton: rawSb?.useDynamicSkeleton ?? false,
                  textureAssetId: rawSb?.textureAssetId ?? null,
                  modelAssetId: rawSb?.modelAssetId ?? null,
                  subdivisions: rawSb?.subdivisions ?? 10,
                  deformAxis: rawSb?.deformAxis ?? 'auto',
                  anchorPreset: rawSb?.anchorPreset ?? (normKind === 'cloth' ? 'top_edge' : 'start'),
                  customAnchors: rawSb?.customAnchors,
                  shapePreset: rawSb?.shapePreset ?? 'custom_mesh',
                  applyToOriginalMesh: rawSb?.applyToOriginalMesh ?? true,
                  collisionMode:
                    rawSb?.collisionMode ??
                    ((rawSb?.collisionTargetIds?.length ?? 0) > 0 ? 'selected' : 'all_solids'),
                  collisionTargetIds: rawSb?.collisionTargetIds ?? [],
                };
                const sbTargetIds = sb.collisionTargetIds ?? [];
                const sbColMode = sb.collisionMode ?? 'all_solids';
                const sbCandidates = scene.objects.filter(
                  (cand) =>
                    cand.id !== obj.id &&
                    (cand.type === 'mesh_3d' || cand.type === 'container' || Boolean(cand.vehicle?.enabled)) &&
                    cand.mesh3d?.shape !== 'water' &&
                    cand.mesh3d?.shape !== 'grass_field' &&
                    cand.mesh3d?.shape !== 'terrain' &&
                    !sbTargetIds.includes(cand.id)
                );
                const patchSb = (p: Partial<SoftBodyConfig>) =>
                  onUpdateObject(obj.id, (prev) => ({ ...prev, softBody: { ...sb, ...p } }));
                return (
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sb.enabled}
                        onChange={(e) => patchSb({ enabled: e.target.checked })}
                        className="accent-amber-500"
                      />
                      <span>Deformar malla real con física Verlet</span>
                    </label>
                    {sb.enabled && (
                      <>
                        <div className="rounded border border-amber-500/25 bg-amber-950/15 px-2 py-1.5 text-[10px] leading-relaxed text-amber-200">
                          Aplica física directamente sobre este plano, caja, cilindro o modelo GLB (subdivide y mueve sus vértices reales sin generar esferas).
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 items-center">
                          <select
                            aria-label="Tipo soft-body"
                            value={normKind}
                            onChange={(e) => {
                              const nextKind = e.target.value as 'cloth' | 'rope' | 'chain';
                              patchSb({
                                kind: nextKind,
                                anchorPreset: nextKind === 'cloth' ? 'top_edge' : 'start',
                              });
                            }}
                            className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                          >
                            <option value="cloth">Tela / Bandera</option>
                            <option value="rope">Soga / Cable</option>
                            <option value="chain">Cadena</option>
                          </select>
                          <input
                            type="color"
                            aria-label="Color soft-body"
                            value={sb.color ?? '#d97706'}
                            onChange={(e) => patchSb({ color: e.target.value })}
                            className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => setSoftBodyStudioOpen(true)}
                          className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/45 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
                          <span>Estudio Visual Soft-Body y Anclas 3D</span>
                        </button>

                        <div className="grid grid-cols-2 gap-1.5">
                          <NumberField
                            id="sb-subdiv"
                            label="Subdivisiones"
                            value={sb.subdivisions ?? 10}
                            min={4}
                            max={22}
                            onChange={(subdivisions) => {
                              const s = Math.max(4, Math.min(22, Math.round(subdivisions)));
                              patchSb({ subdivisions: s, segments: s, cols: s, rows: Math.max(4, Math.round(s * 0.8)) });
                            }}
                          />
                          <div>
                            <label htmlFor="sb-axis" className="block text-[10px] text-zinc-400">Eje deformación</label>
                            <select
                              id="sb-axis"
                              value={sb.deformAxis ?? 'auto'}
                              onChange={(e) => patchSb({ deformAxis: e.target.value as SoftBodyConfig['deformAxis'] })}
                              className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="auto">Auto (según malla)</option>
                              <option value="y">Eje Y (vertical)</option>
                              <option value="x">Eje X (horizontal)</option>
                              <option value="z">Eje Z (profundidad)</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="sb-anchor-preset" className="block text-[10px] text-zinc-400">
                            Puntos de anclaje fijos
                          </label>
                          <select
                            id="sb-anchor-preset"
                            value={sb.anchorPreset ?? (normKind === 'cloth' ? 'top_edge' : 'start')}
                            onChange={(e) => patchSb({ anchorPreset: e.target.value as SoftBodyAnchorPreset })}
                            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                          >
                            {normKind === 'cloth' ? (
                              <>
                                <option value="top_edge">Borde superior (cortina / capa)</option>
                                <option value="left_edge">Borde izquierdo (bandera en mástil)</option>
                                <option value="top_corners">2 esquinas superiores (tendedera)</option>
                                <option value="four_corners">4 esquinas (lona / toldo)</option>
                                <option value="center">Centro fijo</option>
                                <option value="custom">Personalizado (desde Estudio)</option>
                              </>
                            ) : (
                              <>
                                <option value="start">Anclar inicio</option>
                                <option value="end">Anclar extremo final</option>
                                <option value="both">Anclar ambos extremos (catenaria)</option>
                                <option value="center">Anclar centro</option>
                                <option value="custom">Personalizado (desde Estudio)</option>
                              </>
                            )}
                          </select>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <NumberField id="sb-stiff" label="Rigidez" value={sb.stiffness} min={0.1} max={1} step={0.05} onChange={(stiffness) => patchSb({ stiffness })} />
                          <NumberField id="sb-grav" label="Gravedad" value={sb.gravity} min={-40} max={10} step={1} onChange={(gravity) => patchSb({ gravity })} />
                          <NumberField id="sb-wind" label="Viento" value={sb.windStrength ?? 8} min={0} max={40} step={0.5} onChange={(windStrength) => patchSb({ windStrength })} />
                          <NumberField id="sb-dir" label="Dir. viento °" value={sb.windDirDeg ?? 25} min={0} max={360} step={5} onChange={(windDirDeg) => patchSb({ windDirDeg })} />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor="sb-cloth-tex" className="block text-[10px] text-zinc-400">
                            Textura PNG opcional
                          </label>
                          <select
                            id="sb-cloth-tex"
                            value={sb.textureAssetId ?? ''}
                            onChange={(e) => patchSb({ textureAssetId: e.target.value || null })}
                            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                          >
                            <option value="">Material original de la malla</option>
                            {imageAssets.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <label className="flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(sb.useDynamicSkeleton)}
                            onChange={(e) => patchSb({ useDynamicSkeleton: e.target.checked })}
                            className="accent-amber-500"
                          />
                          <span>Esqueleto dinámico (Bones siguen la deformación)</span>
                        </label>

                        <div className="space-y-1.5 rounded border border-[#2c2c38] bg-[#121216] p-2">
                          <label htmlFor="sb-col-mode" className="block text-[10px] font-semibold text-amber-300">
                            Colisión con objetos de la escena
                          </label>
                          <select
                            id="sb-col-mode"
                            value={sbColMode}
                            onChange={(e) =>
                              patchSb({
                                collisionMode: e.target.value as SoftBodyConfig['collisionMode'],
                              })
                            }
                            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                          >
                            <option value="selected">Suelo + objetos elegidos</option>
                            <option value="all_solids">Todos los sólidos del nivel</option>
                            <option value="floor_only">Solo suelo</option>
                          </select>
                          {sbColMode === 'selected' && (
                            <div className="space-y-1.5 pt-0.5">
                              <div className="flex gap-1">
                                <select
                                  aria-label="Seleccionar objeto con el que colisiona soft-body"
                                  value={sbObjToAdd}
                                  onChange={(e) => setSbObjToAdd(e.target.value)}
                                  className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Elegir objeto sólido o jugador...</option>
                                  {sbCandidates.map((cand) => (
                                    <option key={cand.id} value={cand.id}>
                                      {cand.name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  aria-label="Añadir objeto colisión soft-body"
                                  onClick={() => {
                                    const nextId = sbObjToAdd || sbCandidates[0]?.id;
                                    if (!nextId) return;
                                    if (!sbTargetIds.includes(nextId)) {
                                      patchSb({
                                        collisionMode: 'selected',
                                        collisionTargetIds: [...sbTargetIds, nextId],
                                      });
                                    }
                                    setSbObjToAdd('');
                                  }}
                                  className="rounded bg-amber-600/85 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-500"
                                >
                                  + Añadir
                                </button>
                              </div>
                              {sbTargetIds.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {sbTargetIds.map((tid) => {
                                    const tObj = scene.objects.find((x) => x.id === tid);
                                    const label = tObj?.name ?? tid;
                                    return (
                                      <span
                                        key={tid}
                                        className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-100"
                                      >
                                        <span className="max-w-[140px] truncate">{label}</span>
                                        <button
                                          type="button"
                                          aria-label={`Quitar colisión con ${label}`}
                                          onClick={() =>
                                            patchSb({
                                              collisionTargetIds: sbTargetIds.filter((x) => x !== tid),
                                            })
                                          }
                                          className="text-amber-300 hover:text-white"
                                        >
                                          ×
                                        </button>
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-[10px] text-zinc-400">
                                  Sin objetos añadidos: colisionará con el suelo y el jugador. Añade cajas, pilares o muebles con +.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    <SoftBodyStudioModal
                      open={softBodyStudioOpen}
                      onClose={() => setSoftBodyStudioOpen(false)}
                      targetObject={obj}
                      assets={assets}
                      assetBlobs={assetBlobs ?? new Map()}
                      onSave={(nextSb) =>
                        onUpdateObject(obj.id, (prev) => ({
                          ...prev,
                          softBody: nextSb,
                        }))
                      }
                    />
                  </div>
                );
              })()}
            </InspectorSection>

            <InspectorSection title="Huellas 3D (Humanoide / Animal / Vehículo)" defaultOpen={Boolean(obj.footprintTrail?.enabled)}>
              {(() => {
                const fp: FootprintTrailConfig = obj.footprintTrail ?? {
                  enabled: false,
                  mode: 'biped',
                  textureAssetId: null,
                  leftTextureAssetId: null,
                  rightTextureAssetId: null,
                  rearLeftTextureAssetId: null,
                  rearRightTextureAssetId: null,
                  color: '#334155',
                  size: 0.42,
                  strideDistance: 0.9,
                  lifetimeSec: 6,
                  maxDecals: 48,
                  surfaceFilter: 'all',
                  emitStepParticles: true,
                  particleColor: '#e2e8f0',
                  yawOffsetDeg: 0,
                  stanceWidth: 0.36,
                  wheelBase: 1.25,
                  alignToMovement: true,
                  allowedSurfaceObjectIds: [],
                };
                const mode: FootprintMode3D = fp.mode ?? 'biped';
                const yawOff = fp.yawOffsetDeg ?? 0;
                const defaultStance = mode === 'vehicle' ? 1.55 : mode === 'quadruped' ? 0.56 : 0.36;
                const defaultWheelBase = mode === 'vehicle' ? 2.3 : 1.25;
                const fpAllowedIds = fp.allowedSurfaceObjectIds ?? [];
                const fpSurfaceCandidates = scene.objects.filter(
                  (cand) =>
                    cand.id !== obj.id &&
                    cand.type === 'mesh_3d' &&
                    !cand.softBody?.enabled &&
                    cand.mesh3d?.shape !== 'water' &&
                    cand.mesh3d?.shape !== 'grass_field' &&
                    !fpAllowedIds.includes(cand.id)
                );
                const patchFp = (p: Partial<FootprintTrailConfig>) =>
                  onUpdateObject(obj.id, (prev) => ({ ...prev, footprintTrail: { ...fp, ...p } }));
                const updateDialFromPointer = (ev: React.PointerEvent<SVGSVGElement>) => {
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const cx = rect.left + rect.width * 0.5;
                  const cy = rect.top + rect.height * 0.5;
                  const dx = ev.clientX - cx;
                  const dy = ev.clientY - cy;
                  if (dx * dx + dy * dy < 16) return;
                  const deg = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
                  patchFp({ yawOffsetDeg: deg });
                };
                const rad = (yawOff * Math.PI) / 180;
                const tipX = 48 + Math.sin(rad) * 32;
                const tipY = 48 - Math.cos(rad) * 32;
                return (
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fp.enabled}
                        onChange={(e) => patchFp({ enabled: e.target.checked })}
                        className="accent-sky-400"
                      />
                      <span>Dejar rastro de huellas y polvo al moverse</span>
                    </label>
                    {fp.enabled && (
                      <div className="space-y-2 rounded border border-sky-500/25 bg-sky-950/15 p-2">
                        <div>
                          <label htmlFor="fp-mode" className="block text-[10px] text-zinc-400">
                            Tipo de locomoción
                          </label>
                          <select
                            id="fp-mode"
                            aria-label="Tipo de locomoción de huellas"
                            value={mode}
                            onChange={(e) => {
                              const nextMode = e.target.value as FootprintMode3D;
                              patchFp({
                                mode: nextMode,
                                stanceWidth: nextMode === 'vehicle' ? 1.55 : nextMode === 'quadruped' ? 0.56 : 0.36,
                                wheelBase: nextMode === 'vehicle' ? 2.3 : 1.25,
                                strideDistance: nextMode === 'vehicle' ? 0.52 : 0.9,
                              });
                            }}
                            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                          >
                            <option value="biped">Humanoide (Pie Izq. / Pie Der.)</option>
                            <option value="quadruped">Animal (4 patas alternadas)</option>
                            <option value="vehicle">Vehículo (Ruedas / Moto)</option>
                          </select>
                        </div>

                        {/* Dirección visual interactiva */}
                        <div className="rounded border border-[#2c2c38] bg-[#121216] p-2">
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1 text-[10px] font-semibold text-sky-300">
                              <Compass className="h-3 w-3" />
                              Orientación visual de huella
                            </span>
                            <span className="font-mono text-[10px] text-zinc-300">{yawOff}°</span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <svg
                              width="96"
                              height="96"
                              viewBox="0 0 96 96"
                              role="slider"
                              aria-label="Brújula de dirección de huella"
                              aria-valuemin={-180}
                              aria-valuemax={180}
                              aria-valuenow={yawOff}
                              onPointerDown={(e) => {
                                e.currentTarget.setPointerCapture(e.pointerId);
                                updateDialFromPointer(e);
                              }}
                              onPointerMove={(e) => {
                                if ((e.buttons & 1) === 1) updateDialFromPointer(e);
                              }}
                              className="shrink-0 cursor-crosshair select-none rounded bg-[#0c0c10]"
                            >
                              <circle cx="48" cy="48" r="40" fill="#141720" stroke="#2f3b52" strokeWidth="1.5" />
                              <line x1="48" y1="8" x2="48" y2="88" stroke="#242938" strokeWidth="1" />
                              <line x1="8" y1="48" x2="88" y2="48" stroke="#242938" strokeWidth="1" />
                              <text x="48" y="16" textAnchor="middle" fill="#7dd3fc" fontSize="8" fontWeight="bold">FWD</text>
                              <text x="82" y="51" textAnchor="middle" fill="#64748b" fontSize="7">+90</text>
                              <text x="14" y="51" textAnchor="middle" fill="#64748b" fontSize="7">-90</text>
                              <text x="48" y="85" textAnchor="middle" fill="#64748b" fontSize="7">180</text>
                              {/* Silueta rotada según ángulo */}
                              <g transform={`translate(48 48) rotate(${yawOff})`}>
                                {mode === 'vehicle' ? (
                                  <g fill="#38bdf8" fillOpacity="0.35" stroke="#38bdf8" strokeWidth="1.2">
                                    <rect x="-7" y="-13" width="14" height="26" rx="3" />
                                    <line x1="-5" y1="-6" x2="5" y2="-9" />
                                    <line x1="-5" y1="2" x2="5" y2="-1" />
                                    <line x1="-5" y1="10" x2="5" y2="7" />
                                  </g>
                                ) : mode === 'quadruped' ? (
                                  <g fill="#38bdf8" fillOpacity="0.55">
                                    <ellipse cx="0" cy="4" rx="7" ry="6" />
                                    <ellipse cx="-8" cy="-5" rx="2.8" ry="4" />
                                    <ellipse cx="-3" cy="-9" rx="2.8" ry="4" />
                                    <ellipse cx="3" cy="-9" rx="2.8" ry="4" />
                                    <ellipse cx="8" cy="-5" rx="2.8" ry="4" />
                                  </g>
                                ) : (
                                  <g fill="#38bdf8" fillOpacity="0.5">
                                    <ellipse cx="0" cy="-5" rx="6.5" ry="9" />
                                    <ellipse cx="0" cy="9" rx="5" ry="5" />
                                  </g>
                                )}
                              </g>
                              <line x1="48" y1="48" x2={tipX} y2={tipY} stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
                              <circle cx={tipX} cy={tipY} r="4" fill="#38bdf8" stroke="#0c0c10" strokeWidth="1.5" />
                            </svg>
                            <div className="flex-1 space-y-1.5">
                              <div className="grid grid-cols-2 gap-1">
                                {[0, 90, -90, 180].map((ang) => (
                                  <button
                                    key={ang}
                                    type="button"
                                    onClick={() => patchFp({ yawOffsetDeg: ang })}
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                      yawOff === ang
                                        ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                                        : 'border-[#30303b] bg-[#17171d] text-zinc-300 hover:bg-[#22222b]'
                                    }`}
                                  >
                                    {ang}°
                                  </button>
                                ))}
                              </div>
                              <NumberField
                                id="fp-yaw-off"
                                label="Giro °"
                                value={yawOff}
                                min={-180}
                                max={180}
                                step={5}
                                onChange={(yawOffsetDeg) => patchFp({ yawOffsetDeg })}
                              />
                              <label className="flex items-center gap-1.5 text-[10px] text-zinc-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={fp.alignToMovement !== false}
                                  onChange={(e) => patchFp({ alignToMovement: e.target.checked })}
                                  className="accent-sky-400"
                                />
                                <span>Alinear al movimiento</span>
                              </label>
                            </div>
                          </div>
                        </div>

                        {/* Texturas PNG por pie / pata / rueda */}
                        <div className="space-y-1.5 rounded border border-[#2c2c38] bg-[#121216] p-2">
                          <div className="text-[10px] font-semibold text-zinc-300">
                            {mode === 'biped'
                              ? 'Imágenes PNG de Pie Izquierdo y Derecho'
                              : mode === 'quadruped'
                                ? 'Imágenes PNG por Pata (4 patas)'
                                : 'Imágenes PNG de Rodadura / Neumático'}
                          </div>
                          {mode === 'biped' && (
                            <div className="grid grid-cols-1 gap-1.5">
                              <div>
                                <label htmlFor="fp-tex-l" className="block text-[10px] text-zinc-400">
                                  Pie Izquierdo (PNG)
                                </label>
                                <select
                                  id="fp-tex-l"
                                  value={fp.leftTextureAssetId ?? fp.textureAssetId ?? ''}
                                  onChange={(e) => patchFp({ leftTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Procedural (suela izquierda)</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="fp-tex-r" className="block text-[10px] text-zinc-400">
                                  Pie Derecho (PNG)
                                </label>
                                <select
                                  id="fp-tex-r"
                                  value={fp.rightTextureAssetId ?? fp.textureAssetId ?? ''}
                                  onChange={(e) => patchFp({ rightTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Procedural (suela derecha)</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                          {mode === 'quadruped' && (
                            <div className="grid grid-cols-2 gap-1.5">
                              <div>
                                <label htmlFor="fp-tex-fl" className="block text-[10px] text-zinc-400">Del. Izq.</label>
                                <select
                                  id="fp-tex-fl"
                                  value={fp.leftTextureAssetId ?? fp.textureAssetId ?? ''}
                                  onChange={(e) => patchFp({ leftTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Pata procedural</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="fp-tex-fr" className="block text-[10px] text-zinc-400">Del. Der.</label>
                                <select
                                  id="fp-tex-fr"
                                  value={fp.rightTextureAssetId ?? fp.textureAssetId ?? ''}
                                  onChange={(e) => patchFp({ rightTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Pata procedural</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="fp-tex-rl" className="block text-[10px] text-zinc-400">Tras. Izq.</label>
                                <select
                                  id="fp-tex-rl"
                                  value={fp.rearLeftTextureAssetId ?? ''}
                                  onChange={(e) => patchFp({ rearLeftTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Igual delantera</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="fp-tex-rr" className="block text-[10px] text-zinc-400">Tras. Der.</label>
                                <select
                                  id="fp-tex-rr"
                                  value={fp.rearRightTextureAssetId ?? ''}
                                  onChange={(e) => patchFp({ rearRightTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Igual delantera</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                          {mode === 'vehicle' && (
                            <div className="grid grid-cols-1 gap-1.5">
                              <div>
                                <label htmlFor="fp-tex-vf" className="block text-[10px] text-zinc-400">
                                  Neumático Delantero / Único (PNG)
                                </label>
                                <select
                                  id="fp-tex-vf"
                                  value={fp.leftTextureAssetId ?? fp.textureAssetId ?? ''}
                                  onChange={(e) => patchFp({ leftTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Procedural (dibujo neumático)</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="fp-tex-vr" className="block text-[10px] text-zinc-400">
                                  Neumático Trasero (opcional)
                                </label>
                                <select
                                  id="fp-tex-vr"
                                  value={fp.rearLeftTextureAssetId ?? ''}
                                  onChange={(e) => patchFp({ rearLeftTextureAssetId: e.target.value || null })}
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                                >
                                  <option value="">Igual neumático delantero</option>
                                  {imageAssets.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <NumberField
                            id="fp-stance"
                            label={mode === 'vehicle' ? 'Ancho ejes (m)' : 'Separación (m)'}
                            value={fp.stanceWidth ?? defaultStance}
                            min={0.05}
                            max={6}
                            step={0.05}
                            onChange={(stanceWidth) => patchFp({ stanceWidth })}
                          />
                          {(mode === 'quadruped' || mode === 'vehicle') && (
                            <NumberField
                              id="fp-wheelbase"
                              label="Largo ejes (m)"
                              value={fp.wheelBase ?? defaultWheelBase}
                              min={0.2}
                              max={10}
                              step={0.1}
                              onChange={(wheelBase) => patchFp({ wheelBase })}
                            />
                          )}
                          <NumberField id="fp-stride" label="Paso (m)" value={fp.strideDistance ?? (mode === 'vehicle' ? 0.52 : 0.9)} min={0.2} max={4} step={0.05} onChange={(strideDistance) => patchFp({ strideDistance })} />
                          <NumberField id="fp-size" label="Tamaño (m)" value={fp.size ?? 0.42} min={0.14} max={2.5} step={0.04} onChange={(size) => patchFp({ size })} />
                          <NumberField id="fp-life" label="Duración (s)" value={fp.lifetimeSec ?? 6} min={0.5} max={30} step={0.5} onChange={(lifetimeSec) => patchFp({ lifetimeSec })} />
                          <NumberField id="fp-max" label="Máx. huellas" value={fp.maxDecals ?? 48} min={8} max={200} step={4} onChange={(maxDecals) => patchFp({ maxDecals: Math.round(maxDecals) })} />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 items-end">
                          <div>
                            <label htmlFor="fp-surf" className="block text-[10px] text-zinc-400">Superficie</label>
                            <select
                              id="fp-surf"
                              value={fp.surfaceFilter ?? 'all'}
                              onChange={(e) => patchFp({ surfaceFilter: e.target.value as FootprintTrailConfig['surfaceFilter'] })}
                              className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="all">Todo suelo sólido</option>
                              <option value="snow">Solo Nieve / Hielo</option>
                              <option value="sand_dirt">Solo Arena / Tierra</option>
                              <option value="selected_objects">Solo superficies elegidas</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="fp-col" className="block text-[10px] text-zinc-400">Tinte huella</label>
                            <input
                              id="fp-col"
                              type="color"
                              value={fp.color ?? '#334155'}
                              onChange={(e) => patchFp({ color: e.target.value })}
                              className="h-7 w-full rounded border border-[#32323c] bg-[#141416] p-0.5"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5 rounded border border-[#2c2c38] bg-[#121216] p-2">
                          <div className="text-[10px] font-semibold text-sky-300">
                            Superficies / Objetos donde aparecen huellas
                          </div>
                          <select
                            aria-label="Añadir superficie u objeto donde aparecen huellas"
                            value=""
                            onChange={(e) => {
                              const nextId = e.target.value;
                              if (!nextId) return;
                              patchFp({
                                surfaceFilter: 'selected_objects',
                                allowedSurfaceObjectIds: [...fpAllowedIds, nextId],
                              });
                            }}
                            className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                          >
                            <option value="">+ Añadir superficie u objeto...</option>
                            {fpSurfaceCandidates.map((cand) => (
                              <option key={cand.id} value={cand.id}>
                                {cand.name}
                              </option>
                            ))}
                          </select>
                          {fpAllowedIds.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {fpAllowedIds.map((sid) => {
                                const sObj = scene.objects.find((x) => x.id === sid);
                                const label = sObj?.name ?? sid;
                                return (
                                  <span
                                    key={sid}
                                    className="inline-flex items-center gap-1 rounded border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-100"
                                  >
                                    <span className="max-w-[140px] truncate">{label}</span>
                                    <button
                                      type="button"
                                      aria-label={`Quitar superficie ${label}`}
                                      onClick={() =>
                                        patchFp({
                                          allowedSurfaceObjectIds: fpAllowedIds.filter((x) => x !== sid),
                                        })
                                      }
                                      className="text-sky-300 hover:text-white"
                                    >
                                      ×
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-[10px] text-zinc-400">
                              {fp.surfaceFilter === 'selected_objects'
                                ? 'Ninguna superficie elegida: añade terrenos o plataformas arriba.'
                                : 'Los objetos Soft-Body quedan excluidos automáticamente.'}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={fp.emitStepParticles !== false}
                              onChange={(e) => patchFp({ emitStepParticles: e.target.checked })}
                              className="accent-sky-400"
                            />
                            <span>Polvo / nieve al pisar</span>
                          </label>
                          {fp.emitStepParticles !== false && (
                            <input
                              type="color"
                              aria-label="Color polvo al pisar"
                              value={fp.particleColor ?? '#e2e8f0'}
                              onChange={(e) => patchFp({ particleColor: e.target.value })}
                              className="h-6 w-12 rounded border border-[#32323c] bg-[#141416] p-0.5"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </InspectorSection>
          </>
        );
      })()}

      {(obj.type === 'mesh_3d' || obj.type === 'container') && (() => {
        const phy3 = obj.physics3d ?? {
          enabled: false,
          bodyType: 'static' as const,
          shape: 'box' as const,
          mass: 1,
          gravityScale: 1,
          restitution: 0.1,
          friction: 0.6,
        };
        return (
          <>
            <InspectorSection title="Vehículo 3D Pro (Auto / Bote / Avión / Nave)" defaultOpen={Boolean(obj.vehicle?.enabled)}>
              {(() => {
                const veh: Vehicle4WConfig = obj.vehicle ?? {
                  enabled: false,
                  vehicleKind: 'car',
                  maxTorque: 26,
                  maxSpeed: 22,
                  maxSteerDeg: 32,
                  suspensionRestLen: 0.65,
                  suspensionStiffness: 36,
                  suspensionDamping: 4.8,
                  wheelRadius: 0.42,
                  wheelBase: 2.6,
                  trackWidth: 1.7,
                  driveType: 'awd',
                  gripFactor: 0.86,
                  physicsLodDistance: 140,
                };
                const patchVeh = (p: Partial<Vehicle4WConfig>) =>
                  onUpdateObject(obj.id, (prev) => ({
                    ...prev,
                    vehicle: { ...veh, ...p },
                    physics3d:
                      p.enabled === true
                        ? {
                            ...(prev.physics3d ?? phy3),
                            enabled: true,
                            bodyType: 'dynamic',
                            gravityScale: (p.vehicleKind ?? veh.vehicleKind) === 'spaceship' ? 0 : (prev.physics3d?.gravityScale ?? 1),
                          }
                        : prev.physics3d,
                  }));
                const kind = veh.vehicleKind ?? 'car';
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={veh.enabled}
                          onChange={(e) => patchVeh({ enabled: e.target.checked })}
                          className="accent-sky-500"
                        />
                        <span>Activar Vehículo Pro (WASD)</span>
                      </label>
                      {onOpenVehicleWizard && (
                        <button
                          type="button"
                          onClick={onOpenVehicleWizard}
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          Asistente
                        </button>
                      )}
                    </div>
                    {veh.enabled && (
                      <>
                        <select
                          aria-label="Modo de vehículo 3D"
                          value={kind}
                          onChange={(e) => {
                            const nextK = e.target.value as VehicleKind3D;
                            patchVeh({
                              vehicleKind: nextK,
                              mountStyle: nextK === 'moto' || nextK === 'horse' ? 'saddle' : veh.mountStyle,
                            });
                          }}
                          className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                        >
                          <option value="car">Auto 4 Ruedas + Suspensión</option>
                          <option value="moto">Moto / Bici (2 Ruedas + Montura)</option>
                          <option value="horse">Caballo / Montura (Galope + Salto)</option>
                          <option value="boat">Bote / Barco (Flotación en Olas)</option>
                          <option value="plane">Avión (Aerodinámica 6DOF)</option>
                          <option value="helicopter">Helicóptero (Rotor Y + Auto-Hover)</option>
                          <option value="spaceship">Nave Espacial (6DOF + Gravedad Local)</option>
                        </select>

                        <div className="grid grid-cols-2 gap-1.5">
                          <NumberField id="veh-spd" label="Velocidad Máx" value={veh.maxSpeed} min={4} max={120} onChange={(maxSpeed) => patchVeh({ maxSpeed })} />
                          <NumberField id="veh-trq" label="Aceleración" value={veh.maxTorque} min={4} max={100} onChange={(maxTorque) => patchVeh({ maxTorque })} />
                          <NumberField id="veh-susp" label="Amortiguadores" value={veh.suspensionStiffness} min={10} max={120} onChange={(suspensionStiffness) => patchVeh({ suspensionStiffness })} />
                          <NumberField id="veh-grip" label="Derrape (Grip)" value={veh.gripFactor ?? 0.86} min={0.1} max={1} step={0.05} onChange={(gripFactor) => patchVeh({ gripFactor })} />
                          <NumberField id="veh-str" label="Giro °" value={veh.maxSteerDeg} min={10} max={60} onChange={(maxSteerDeg) => patchVeh({ maxSteerDeg })} />
                          <NumberField id="veh-lod" label="LOD Físicas (m)" value={veh.physicsLodDistance ?? 140} min={20} max={600} step={10} onChange={(physicsLodDistance) => patchVeh({ physicsLodDistance })} />
                        </div>

                        {(kind === 'car' || kind === 'moto') && (
                          <div className="space-y-1.5 rounded border border-cyan-500/30 bg-cyan-500/5 p-2">
                            <div className="text-[10px] font-semibold text-cyan-300">
                              Dimensiones de Ruedas y Suspensión (Malla en escena)
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <NumberField
                                id="veh-wrad"
                                label="Radio Rueda (m)"
                                value={veh.wheelRadius ?? 0.42}
                                min={0.18}
                                max={2.5}
                                step={0.04}
                                onChange={(wheelRadius) => patchVeh({ wheelRadius })}
                              />
                              <NumberField
                                id="veh-wwid"
                                label="Ancho Rueda (m)"
                                value={veh.wheelWidth ?? (kind === 'moto' ? 0.22 : 0.3)}
                                min={0.12}
                                max={1.5}
                                step={0.02}
                                onChange={(wheelWidth) => patchVeh({ wheelWidth })}
                              />
                              <NumberField
                                id="veh-rest"
                                label="Suspensión (m)"
                                value={veh.suspensionRestLen ?? 0.65}
                                min={0.2}
                                max={2.0}
                                step={0.05}
                                onChange={(suspensionRestLen) => patchVeh({ suspensionRestLen })}
                              />
                              <NumberField
                                id="veh-wbase"
                                label="Dist. Ejes (m)"
                                value={veh.wheelBase ?? 2.5}
                                min={1.0}
                                max={8.0}
                                step={0.1}
                                onChange={(wheelBase) => patchVeh({ wheelBase })}
                              />
                              {kind === 'car' && (
                                <NumberField
                                  id="veh-track"
                                  label="Ancho Eje (m)"
                                  value={veh.trackWidth ?? 1.92}
                                  min={0.8}
                                  max={5.0}
                                  step={0.08}
                                  onChange={(trackWidth) => patchVeh({ trackWidth })}
                                />
                              )}
                            </div>
                            {veh.parts && (veh.parts.wheelFL || veh.parts.wheelFR || veh.parts.wheelRL || veh.parts.wheelRR) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const wRad = Math.max(0.18, veh.wheelRadius ?? 0.42);
                                  const wWid = Math.max(0.12, veh.wheelWidth ?? (kind === 'moto' ? 0.22 : 0.3));
                                  const rest = Math.max(0.2, veh.suspensionRestLen ?? 0.65);
                                  const hw = kind === 'moto' ? 0 : Math.max(0.8, veh.trackWidth ?? 1.92) * 0.5;
                                  const hl = Math.max(1.0, veh.wheelBase ?? 2.5) * 0.5;
                                  const wy = -(rest * 0.85);
                                  const defW = kind === 'moto' ? 0.22 : 0.3;
                                  const wheelSlots: Record<string, { x: number; z: number }> = {
                                    ...(veh.parts?.wheelFL ? { [veh.parts.wheelFL]: { x: -hw, z: hl } } : {}),
                                    ...(veh.parts?.wheelFR ? { [veh.parts.wheelFR]: { x: hw, z: hl } } : {}),
                                    ...(veh.parts?.wheelRL ? { [veh.parts.wheelRL]: { x: -hw, z: -hl } } : {}),
                                    ...(veh.parts?.wheelRR ? { [veh.parts.wheelRR]: { x: hw, z: -hl } } : {}),
                                  };
                                  onUpdateScene((prevScene) => ({
                                    ...prevScene,
                                    objects: prevScene.objects.map((cand) => {
                                      const slotPos = wheelSlots[cand.id];
                                      if (!slotPos || !cand.transform3d) return cand;
                                      const isGlb = cand.mesh3d?.shape === 'glb' && Boolean(cand.mesh3d.glbAssetId);
                                      return {
                                        ...cand,
                                        transform3d: {
                                          ...cand.transform3d,
                                          x: slotPos.x,
                                          y: wy,
                                          z: slotPos.z,
                                          sx: isGlb ? Math.max(0.14, (wRad * 2) * (wWid / defW)) : wRad * 2,
                                          sy: isGlb ? wRad * 2 : wWid,
                                          sz: wRad * 2,
                                        },
                                      };
                                    }),
                                  }));
                                }}
                                className="w-full rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
                              >
                                Ajustar ruedas hijas a este tamaño
                              </button>
                            )}
                          </div>
                        )}

                        {kind === 'boat' && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Tamaño del barco"
                              value={veh.boatSize ?? 'speedboat'}
                              onChange={(e) => patchVeh({ boatSize: e.target.value as 'speedboat' | 'medium' | 'ship' })}
                              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="speedboat">Lancha (4 pontones)</option>
                              <option value="medium">Mediano (6 pontones)</option>
                              <option value="ship">Barco Grande (12 pontones)</option>
                            </select>
                            <select
                              aria-label="Agua para flotar"
                              value={veh.waterObjectId ?? ''}
                              onChange={(e) => patchVeh({ waterObjectId: e.target.value || null })}
                              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="">Agua automática</option>
                              {scene.objects.filter((o) => o.type === 'mesh_3d' && o.mesh3d?.shape === 'water').map((w) => (
                                <option key={w.id} value={w.id}>{w.name}</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {kind === 'plane' && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label="Estilo de avión"
                              value={veh.planeStyle ?? 'fighter'}
                              onChange={(e) => patchVeh({ planeStyle: e.target.value as 'fighter' | 'airliner' })}
                              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="fighter">Caza Acrobático</option>
                              <option value="airliner">Pasajeros (Estable)</option>
                            </select>
                            <NumberField id="veh-lift" label="Sustentación" value={veh.liftFactor ?? 1.0} min={0.2} max={3} step={0.1} onChange={(liftFactor) => patchVeh({ liftFactor })} />
                          </div>
                        )}

                        {kind === 'spaceship' && (
                          <div className="space-y-1.5 rounded border border-purple-500/30 bg-purple-500/5 p-2">
                            <label className="flex items-center gap-1.5 text-[11px] text-purple-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(veh.localGravityBox?.enabled)}
                                onChange={(e) =>
                                  patchVeh({
                                    localGravityBox: {
                                      enabled: e.target.checked,
                                      sx: veh.localGravityBox?.sx ?? 5,
                                      sy: veh.localGravityBox?.sy ?? 2.2,
                                      sz: veh.localGravityBox?.sz ?? 10,
                                    },
                                  })
                                }
                                className="accent-purple-500"
                              />
                              <span>Gravedad Local Interior</span>
                            </label>
                            {veh.localGravityBox?.enabled && (
                              <div className="grid grid-cols-3 gap-1">
                                <NumberField id="lgb-x" label="Ancho" value={veh.localGravityBox.sx} min={1} max={40} onChange={(sx) => patchVeh({ localGravityBox: { ...veh.localGravityBox!, sx } })} />
                                <NumberField id="lgb-y" label="Alto" value={veh.localGravityBox.sy} min={1} max={20} onChange={(sy) => patchVeh({ localGravityBox: { ...veh.localGravityBox!, sy } })} />
                                <NumberField id="lgb-z" label="Largo" value={veh.localGravityBox.sz} min={1} max={60} onChange={(sz) => patchVeh({ localGravityBox: { ...veh.localGravityBox!, sz } })} />
                              </div>
                            )}
                          </div>
                        )}

                        <div className="space-y-1.5 rounded border border-[#2f323d] bg-[#141418] p-2">
                          <div className="grid grid-cols-2 gap-1.5 items-center">
                            <span className="text-[10px] font-medium text-zinc-300">Montura al subir (E)</span>
                            <select
                              aria-label="Estilo de montura del vehículo"
                              value={veh.mountStyle ?? (kind === 'moto' || kind === 'horse' ? 'saddle' : 'inside')}
                              onChange={(e) => patchVeh({ mountStyle: e.target.value as 'inside' | 'saddle' })}
                              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="inside">Dentro / Cabina (ocultar)</option>
                              <option value="saddle">Encima / Silla (visible)</option>
                            </select>
                          </div>
                          {(veh.mountStyle === 'saddle' || (!veh.mountStyle && (kind === 'moto' || kind === 'horse'))) && (
                            <div className="grid grid-cols-3 gap-1">
                              <NumberField
                                id="veh-seat-x"
                                label="Asiento X"
                                value={veh.seatOffset?.x ?? 0}
                                min={-4}
                                max={4}
                                step={0.1}
                                onChange={(x) => patchVeh({ seatOffset: { x, y: veh.seatOffset?.y ?? (kind === 'horse' ? 0.92 : 0.78), z: veh.seatOffset?.z ?? -0.1 } })}
                              />
                              <NumberField
                                id="veh-seat-y"
                                label="Asiento Y"
                                value={veh.seatOffset?.y ?? (kind === 'horse' ? 0.92 : 0.78)}
                                min={-2}
                                max={5}
                                step={0.1}
                                onChange={(y) => patchVeh({ seatOffset: { x: veh.seatOffset?.x ?? 0, y, z: veh.seatOffset?.z ?? -0.1 } })}
                              />
                              <NumberField
                                id="veh-seat-z"
                                label="Asiento Z"
                                value={veh.seatOffset?.z ?? (kind === 'horse' ? -0.06 : -0.14)}
                                min={-5}
                                max={5}
                                step={0.1}
                                onChange={(z) => patchVeh({ seatOffset: { x: veh.seatOffset?.x ?? 0, y: veh.seatOffset?.y ?? (kind === 'horse' ? 0.92 : 0.78), z } })}
                              />
                            </div>
                          )}
                          <label className="flex items-center gap-1.5 text-[10px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={veh.allowQuickEnterExit !== false}
                              onChange={(e) => patchVeh({ allowQuickEnterExit: e.target.checked })}
                              className="accent-emerald-500"
                            />
                            <span>Subir / Bajar automático con Tecla E</span>
                          </label>
                        </div>

                        {(scene.splines3d?.length ?? 0) > 0 && (
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">
                              Ruta de Patrulla Automática (Spline 3D)
                            </label>
                            <select
                              aria-label="Ruta Spline de patrulla"
                              value={veh.patrolSplineId ?? ''}
                              onChange={(e) => patchVeh({ patrolSplineId: e.target.value || null })}
                              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                            >
                              <option value="">Control manual (Sin piloto automático)</option>
                              {scene.splines3d!.map((sp) => (
                                <option key={sp.id} value={sp.id}>{sp.name} ({sp.points.length} pts)</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}
            </InspectorSection>

            {(scene.splines3d?.length ?? 0) > 0 && (
              <InspectorSection title="Seguir Ruta Spline 3D" defaultOpen={Boolean(obj.followSplineId)}>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Spline 3D a seguir"
                    value={obj.followSplineId ?? ''}
                    onChange={(e) =>
                      onUpdateObject(obj.id, (prev) => ({
                        ...prev,
                        followSplineId: e.target.value || null,
                      }))
                    }
                    className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                  >
                    <option value="">Ninguna ruta</option>
                    {scene.splines3d!.map((sp) => (
                      <option key={sp.id} value={sp.id}>{sp.name}</option>
                    ))}
                  </select>
                  <NumberField
                    id="m3-spl-spd"
                    label="Velocidad"
                    value={obj.followSplineSpeed ?? 6}
                    min={0.5}
                    max={60}
                    step={0.5}
                    onChange={(followSplineSpeed) =>
                      onUpdateObject(obj.id, (prev) => ({ ...prev, followSplineSpeed }))
                    }
                  />
                </div>
              </InspectorSection>
            )}
          </>
        );
      })()}

      {obj.type === 'light_3d' && obj.light3d && (() => {
        const l3 = obj.light3d;
        const patchL3 = (patch: Partial<NonNullable<GameObjectData['light3d']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            light3d: { ...prev.light3d!, ...patch },
          }));
        return (
          <InspectorSection title="Luz 3D">
            <div className="grid grid-cols-2 gap-1.5 items-center">
              <select
                aria-label="Tipo luz 3D"
                value={l3.lightType}
                onChange={(e) => patchL3({ lightType: e.target.value as 'point' | 'spot' | 'directional' })}
                className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="point">Puntual (Point)</option>
                <option value="spot">Foco (Spot)</option>
                <option value="directional">Direccional</option>
              </select>
              <input
                type="color"
                aria-label="Color luz 3D"
                value={l3.color}
                onChange={(e) => patchL3({ color: e.target.value })}
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <NumberField id="l3-int" label="Intensidad" value={l3.intensity} min={0} max={1000} step={0.25} onChange={(intensity) => patchL3({ intensity })} />
              <NumberField id="l3-dist" label="Alcance" value={l3.distance} min={1} max={5000} onChange={(distance) => patchL3({ distance })} />
              <NumberField id="l3-decay" label="Atenuación" value={l3.decay} min={0} max={3} step={0.1} onChange={(decay) => patchL3({ decay })} />
              {l3.lightType === 'spot' && (
                <NumberField id="l3-ang" label="Ángulo °" value={l3.angleDeg} min={5} max={85} onChange={(angleDeg) => patchL3({ angleDeg })} />
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={l3.castShadow}
                onChange={(e) => patchL3({ castShadow: e.target.checked })}
                className="accent-blue-500"
              />
              <span>Proyectar sombras reales</span>
            </label>
            {(l3.lightType === 'spot' || l3.lightType === 'directional') && (
              <p className="rounded border border-amber-500/25 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-200/90 leading-relaxed">
                Usa el gizmo <strong>Rotar (E)</strong> en el visor 3D o los valores <strong>Rotación RX / RY / RZ</strong> para apuntar la dirección del haz de luz.
              </p>
            )}
          </InspectorSection>
        );
      })()}

      {obj.type === 'camera_3d' && obj.camera3d && (() => {
        const c3 = obj.camera3d;
        const patchC3 = (patch: Partial<NonNullable<GameObjectData['camera3d']>>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            camera3d: { ...prev.camera3d!, ...patch },
          }));
        return (
          <InspectorSection title="Cámara Inteligente 3D">
            <label className="flex items-center gap-2 text-xs text-emerald-300 cursor-pointer">
              <input
                type="checkbox"
                checked={c3.isMainCamera}
                onChange={(e) => {
                  const checked = e.target.checked;
                  onUpdateScene((s) => ({
                    ...s,
                    activeCameraId: checked
                      ? obj.id
                      : s.activeCameraId === obj.id
                        ? null
                        : s.activeCameraId,
                    objects: s.objects.map((o) =>
                      o.id === obj.id && o.camera3d
                        ? { ...o, camera3d: { ...o.camera3d, isMainCamera: checked } }
                        : checked && o.type === 'camera_3d' && o.camera3d
                          ? { ...o, camera3d: { ...o.camera3d, isMainCamera: false } }
                          : o
                    ),
                  }));
                }}
                className="accent-emerald-500"
              />
              <span>Cámara principal al iniciar</span>
            </label>

            <select
              aria-label="Modo de cámara inteligente"
              value={c3.mode}
              onChange={(e) => patchC3({ mode: e.target.value as SmartCameraMode })}
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            >
              <option value="smooth_follow">Seguimiento suave + Look-ahead</option>
              <option value="third_person_orbit">Órbita 3ª persona (Anti-muros)</option>
              <option value="first_person">Primera Persona (FPS)</option>
              <option value="top_down">Cenital / Isométrica (Top-Down)</option>
              <option value="deadzone">Zona muerta (Deadzone)</option>
              <option value="fixed">Cámara fija</option>
            </select>

            <select
              aria-label="Objetivo de cámara"
              value={c3.targetObjectId ?? ''}
              onChange={(e) => patchC3({ targetObjectId: e.target.value || null })}
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            >
              <option value="">Seguir al Jugador automáticamente</option>
              {scene.objects.filter((o) => o.id !== obj.id).map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-1.5">
              <NumberField id="c3-damp" label="Suavizado" value={c3.dampingFactor} min={0.02} max={1} step={0.02} onChange={(dampingFactor) => patchC3({ dampingFactor })} />
              <NumberField id="c3-look" label="Anticipación" value={c3.lookAhead} min={0} max={8} step={0.2} onChange={(lookAhead) => patchC3({ lookAhead })} />
              <NumberField
                id="c3-dist"
                label="Distancia"
                value={c3.distance}
                min={1}
                max={60}
                step={0.5}
                onChange={(distance) =>
                  onUpdateObject(obj.id, (prev) => {
                    const prevC3 = prev.camera3d!;
                    if (prevC3.mode === 'smooth_follow' || prevC3.mode === 'deadzone') {
                      const len = Math.hypot(prevC3.offsetX, prevC3.offsetY, prevC3.offsetZ);
                      if (len > 0.001) {
                        const s = distance / len;
                        return {
                          ...prev,
                          camera3d: {
                            ...prevC3,
                            distance,
                            offsetX: Math.round(prevC3.offsetX * s * 100) / 100,
                            offsetY: Math.round(prevC3.offsetY * s * 100) / 100,
                            offsetZ: Math.round(prevC3.offsetZ * s * 100) / 100,
                          },
                        };
                      }
                    }
                    return { ...prev, camera3d: { ...prevC3, distance } };
                  })
                }
              />
              <NumberField id="c3-fov" label="FOV °" value={c3.fov} min={25} max={110} onChange={(fov) => patchC3({ fov })} />
              <NumberField
                id="c3-oy"
                label="Altura Y"
                value={c3.offsetY}
                min={0}
                max={35}
                step={0.5}
                onChange={(offsetY) =>
                  onUpdateObject(obj.id, (prev) => {
                    const prevC3 = prev.camera3d!;
                    if (prevC3.mode === 'smooth_follow' || prevC3.mode === 'deadzone') {
                      const nextDist = Math.round(Math.hypot(prevC3.offsetX, offsetY, prevC3.offsetZ) * 100) / 100;
                      return {
                        ...prev,
                        camera3d: {
                          ...prevC3,
                          offsetY,
                          distance: nextDist > 0 ? Math.max(1, nextDist) : prevC3.distance,
                        },
                      };
                    }
                    return { ...prev, camera3d: { ...prevC3, offsetY } };
                  })
                }
              />
              <NumberField
                id="c3-oz"
                label="Prof. Z"
                value={c3.offsetZ}
                min={1}
                max={45}
                step={0.5}
                onChange={(offsetZ) =>
                  onUpdateObject(obj.id, (prev) => {
                    const prevC3 = prev.camera3d!;
                    if (prevC3.mode === 'smooth_follow' || prevC3.mode === 'deadzone') {
                      const nextDist = Math.round(Math.hypot(prevC3.offsetX, prevC3.offsetY, offsetZ) * 100) / 100;
                      return {
                        ...prev,
                        camera3d: {
                          ...prevC3,
                          offsetZ,
                          distance: nextDist > 0 ? Math.max(1, nextDist) : prevC3.distance,
                        },
                      };
                    }
                    return { ...prev, camera3d: { ...prevC3, offsetZ } };
                  })
                }
              />
              <NumberField id="c3-shx" label="Hombro X" value={c3.shoulderOffsetX ?? 0} min={-4} max={4} step={0.1} onChange={(shoulderOffsetX) => patchC3({ shoulderOffsetX })} />
              <NumberField id="c3-shy" label="Hombro Y" value={c3.shoulderOffsetY ?? 0} min={-2} max={4} step={0.1} onChange={(shoulderOffsetY) => patchC3({ shoulderOffsetY })} />
              <NumberField id="c3-fkick" label="Sprint FOV +" value={c3.fovKick ?? 0} min={0} max={25} step={1} onChange={(fovKick) => patchC3({ fovKick })} />
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs text-zinc-300">
              <label className="flex items-center gap-1.5 cursor-pointer" title="Evita que la cámara traspase paredes y edificios">
                <input
                  type="checkbox"
                  checked={c3.collideWithWalls}
                  onChange={(e) => patchC3({ collideWithWalls: e.target.checked })}
                  className="accent-sky-500"
                />
                <span>Evitar muros (Anti-traspaso)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={c3.useBounds}
                  onChange={(e) => patchC3({ useBounds: e.target.checked })}
                  className="accent-sky-500"
                />
                <span>Límites de zona</span>
              </label>
              <label
                className="col-span-2 flex items-center gap-1.5 cursor-pointer"
                title="Raycast contra techos y paredes entre cámara y jugador para desvanecerlos gradualmente sin hacer desaparecer la casa"
              >
                <input
                  type="checkbox"
                  checked={c3.interiorFadeEnabled !== false}
                  onChange={(e) => patchC3({ interiorFadeEnabled: e.target.checked })}
                  className="accent-sky-500"
                />
                <span>Desvanecer techos/paredes en interiores (Raycast)</span>
              </label>
              {c3.interiorFadeEnabled !== false && (() => {
                const fadeVal = Math.max(0, Math.min(1, c3.interiorFadeOpacity ?? 0.25));
                const fadePct = Math.round(fadeVal * 100);
                const presetValues = ['0', '0.15', '0.25', '0.45', '0.7'];
                const matchedPreset = presetValues.find((p) => Math.abs(Number(p) - fadeVal) < 0.015) ?? 'custom';
                return (
                  <div className="col-span-2 rounded border border-[#2c2c36] bg-[#141418] p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="c3-interior-fade-preset" className="text-[11px] text-zinc-300">
                        Opacidad obstáculos
                      </label>
                      <select
                        id="c3-interior-fade-preset"
                        aria-label="Opacidad de obstáculos en interiores"
                        value={matchedPreset}
                        onChange={(e) => {
                          if (e.target.value !== 'custom') {
                            patchC3({ interiorFadeOpacity: Number(e.target.value) });
                          }
                        }}
                        className="rounded border border-[#32323c] bg-[#1b1b22] px-1.5 py-0.5 text-[11px] text-zinc-100"
                      >
                        <option value="0">Ninguna (0%)</option>
                        <option value="0.15">Muy tenue (15%)</option>
                        <option value="0.25">Media (25%)</option>
                        <option value="0.45">Translúcida (45%)</option>
                        <option value="0.7">Sutil (70%)</option>
                        {matchedPreset === 'custom' && <option value="custom">Personalizada ({fadePct}%)</option>}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="c3-interior-fade-range"
                        aria-label="Escala de opacidad en interiores"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={fadeVal}
                        onChange={(e) => patchC3({ interiorFadeOpacity: Number(e.target.value) })}
                        className="flex-1 accent-sky-500"
                      />
                      <span className="w-10 text-right font-mono text-[11px] text-sky-300">{fadePct}%</span>
                    </div>
                  </div>
                );
              })()}
              <label className="col-span-2 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(c3.invertY)}
                  onChange={(e) => patchC3({ invertY: e.target.checked })}
                  className="accent-sky-500"
                />
                <span>Invertir eje Y del ratón (estilo clásico)</span>
              </label>
            </div>

            {(scene.splines3d?.length ?? 0) > 0 && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#2c2c36]">
                <select
                  aria-label="Riel Spline 3D de cámara"
                  value={obj.followSplineId ?? ''}
                  onChange={(e) =>
                    onUpdateObject(obj.id, (prev) => ({
                      ...prev,
                      followSplineId: e.target.value || null,
                    }))
                  }
                  className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                >
                  <option value="">Sin riel Spline</option>
                  {scene.splines3d!.map((sp) => (
                    <option key={sp.id} value={sp.id}>{sp.name}</option>
                  ))}
                </select>
                <NumberField
                  id="cam-spl-spd"
                  label="Vel. Riel"
                  value={obj.followSplineSpeed ?? 5}
                  min={0.5}
                  max={50}
                  step={0.5}
                  onChange={(followSplineSpeed) =>
                    onUpdateObject(obj.id, (prev) => ({ ...prev, followSplineSpeed }))
                  }
                />
              </div>
            )}
          </InspectorSection>
        );
      })()}

      {obj.type === 'tilemap' && obj.tilemap && (() => {
        const tm = obj.tilemap;
        const tilesetAsset = tm.assetId
          ? assets.find((a) => a.id === tm.assetId)
          : undefined;
        const tsCols = Math.max(1, tm.tilesetCols);
        const tsRows = Math.max(1, tm.tilesetRows);
        const totalTiles = Math.min(32, tsCols * tsRows);
        const fallbackPalette = ['#3b82f6', '#10b981', '#f59e0b', '#64748b', '#ec4899', '#8b5cf6'];

        const patchTilemap = (patch: Partial<NonNullable<GameObjectData['tilemap']>>) => {
          onUpdateObject(obj.id, (prev) => {
            const currentTm = prev.tilemap!;
            const nextTm = { ...currentTm, ...patch };
            return {
              ...prev,
              transform: {
                ...prev.transform,
                width: Math.max(1, nextTm.cols * nextTm.tileWidth),
                height: Math.max(1, nextTm.rows * nextTm.tileHeight),
              },
              tilemap: nextTm,
            };
          });
        };

        return (
          <InspectorSection title="Mapa de Tiles y Paleta">
            <div className="flex gap-1.5">
              {onActivateTileBrush && (
                <button
                  type="button"
                  onClick={onActivateTileBrush}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  <Paintbrush className="h-3.5 w-3.5" />
                  <span>Pintar tiles (B)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => patchTilemap({ cells: {} })}
                title="Eliminar todas las celdas pintadas"
                className="inline-flex items-center justify-center gap-1 rounded border border-[#32323c] bg-[#222228] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-[#2c2c34]"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Vaciar</span>
              </button>
            </div>

            <div className="space-y-1">
              <label htmlFor="insp-tm-asset" className="block text-[11px] text-zinc-400">
                Recurso Tileset
              </label>
              <select
                id="insp-tm-asset"
                value={tm.assetId ?? ''}
                onChange={(e) => patchTilemap({ assetId: e.target.value || null })}
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Colores base (sin imagen)</option>
                {imageAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.width}×{a.height})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <NumberField
                id="insp-tm-tw"
                label="Ancho tile"
                value={tm.tileWidth}
                min={8}
                max={256}
                onChange={(tileWidth) =>
                  patchTilemap({ tileWidth: Math.max(8, Math.round(tileWidth)) })
                }
              />
              <NumberField
                id="insp-tm-th"
                label="Alto tile"
                value={tm.tileHeight}
                min={8}
                max={256}
                onChange={(tileHeight) =>
                  patchTilemap({ tileHeight: Math.max(8, Math.round(tileHeight)) })
                }
              />
              <NumberField
                id="insp-tm-cols"
                label="Cols mapa"
                value={tm.cols}
                min={1}
                max={150}
                onChange={(cols) => patchTilemap({ cols: Math.max(1, Math.round(cols)) })}
              />
              <NumberField
                id="insp-tm-rows"
                label="Filas mapa"
                value={tm.rows}
                min={1}
                max={150}
                onChange={(rows) => patchTilemap({ rows: Math.max(1, Math.round(rows)) })}
              />
              <NumberField
                id="insp-tm-tscols"
                label="Cols hoja"
                value={tm.tilesetCols}
                min={1}
                max={32}
                onChange={(tilesetCols) =>
                  patchTilemap({ tilesetCols: Math.max(1, Math.round(tilesetCols)) })
                }
              />
              <NumberField
                id="insp-tm-tsrows"
                label="Filas hoja"
                value={tm.tilesetRows}
                min={1}
                max={32}
                onChange={(tilesetRows) =>
                  patchTilemap({ tilesetRows: Math.max(1, Math.round(tilesetRows)) })
                }
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-zinc-400">Herramienta de Pincel</div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['single', 'Único'],
                    ['rect', 'Rectángulo'],
                    ['bucket', 'Cubo'],
                    ['autotile', 'Autotile'],
                  ] as Array<[TileBrushMode, string]>
                ).map(([mId, mLabel]) => {
                  const activeMode = (tm.brushMode ?? (tm.autotileEnabled ? 'autotile' : 'single')) === mId;
                  return (
                    <button
                      key={mId}
                      type="button"
                      onClick={() =>
                        patchTilemap({
                          brushMode: mId,
                          autotileEnabled: mId === 'autotile' ? true : tm.autotileEnabled,
                        })
                      }
                      className={`rounded border px-1.5 py-1 text-[10px] font-semibold ${
                        activeMode
                          ? 'border-blue-400 bg-blue-600/30 text-blue-200'
                          : 'border-[#32323c] bg-[#18181f] text-zinc-300 hover:bg-[#24242d]'
                      }`}
                    >
                      {mLabel}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5 items-center">
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(tm.autotileEnabled)}
                    onChange={(e) =>
                      patchTilemap({
                        autotileEnabled: e.target.checked,
                        brushMode: e.target.checked ? 'autotile' : 'single',
                      })
                    }
                    className="accent-blue-500"
                  />
                  <span>Autotile 4-bit</span>
                </label>
                <NumberField
                  id="insp-tm-atbase"
                  label="Base"
                  value={tm.autotileBaseTile ?? 0}
                  min={0}
                  max={64}
                  onChange={(autotileBaseTile) =>
                    patchTilemap({ autotileBaseTile: Math.max(0, Math.round(autotileBaseTile)) })
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Paleta de tiles</span>
                <span className="font-mono text-zinc-300">
                  #{tm.selectedTileIndex + 1} · {Object.keys(tm.cells).length} celdas
                </span>
              </div>
              <div
                className="grid gap-1 rounded border border-[#2c2c34] bg-[#141416] p-1.5"
                style={{ gridTemplateColumns: `repeat(${Math.min(6, tsCols)}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: totalTiles }, (_, idx) => {
                  const active = tm.selectedTileIndex === idx;
                  const c = idx % tsCols;
                  const r = Math.floor(idx / tsCols);
                  const posX = tsCols > 1 ? (c / (tsCols - 1)) * 100 : 0;
                  const posY = tsRows > 1 ? (r / (tsRows - 1)) * 100 : 0;
                  const fallbackColor = fallbackPalette[idx % fallbackPalette.length];
                  const tMeta = tm.tileTypes?.[String(idx)];
                  const colKind = tMeta?.collision ?? 'solid';

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => patchTilemap({ selectedTileIndex: idx })}
                      title={`Seleccionar tile #${idx + 1} (${colKind})`}
                      aria-label={`Tile ${idx + 1}`}
                      aria-pressed={active}
                      className={`relative aspect-square overflow-hidden rounded border transition-all ${
                        active
                          ? 'border-blue-400 ring-2 ring-blue-500/60'
                          : 'border-[#30303a] hover:border-zinc-500'
                      }`}
                      style={
                        tilesetAsset?.thumbnailDataUrl
                          ? {
                              backgroundImage: `url("${tilesetAsset.thumbnailDataUrl}")`,
                              backgroundSize: `${tsCols * 100}% ${tsRows * 100}%`,
                              backgroundPosition: `${posX}% ${posY}%`,
                              backgroundRepeat: 'no-repeat',
                            }
                          : { backgroundColor: fallbackColor }
                      }
                    >
                      {colKind !== 'solid' && (
                        <span
                          className={`absolute top-0.5 left-0.5 rounded px-1 text-[8px] font-bold ${
                            colKind === 'one_way'
                              ? 'bg-cyan-600/90 text-white'
                              : colKind === 'damage'
                                ? 'bg-red-600/90 text-white'
                                : 'bg-zinc-700/90 text-zinc-200'
                          }`}
                        >
                          {colKind === 'one_way' ? '1W' : colKind === 'damage' ? 'DMG' : 'DEC'}
                        </span>
                      )}
                      <span className="absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 font-mono text-[9px] text-zinc-200">
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Tipo de colisión para el tile seleccionado */}
              {(() => {
                const curIdxKey = String(tm.selectedTileIndex ?? 0);
                const curMeta = tm.tileTypes?.[curIdxKey] ?? { collision: 'solid' as TileCollisionKind, damagePerSec: 20 };
                return (
                  <div className="space-y-1.5 rounded border border-[#2c2c34] bg-[#16161c] p-2">
                    <div className="flex items-center justify-between text-[10.5px] text-zinc-300">
                      <span>Colisión del Tile #{(tm.selectedTileIndex ?? 0) + 1}</span>
                    </div>
                    <select
                      aria-label="Tipo de colisión del tile seleccionado"
                      value={curMeta.collision}
                      onChange={(e) =>
                        patchTilemap({
                          tileTypes: {
                            ...(tm.tileTypes ?? {}),
                            [curIdxKey]: {
                              ...curMeta,
                              collision: e.target.value as TileCollisionKind,
                            },
                          },
                        })
                      }
                      className="w-full rounded border border-[#32323c] bg-[#101014] px-2 py-1 text-xs text-zinc-100"
                    >
                      <option value="solid">Sólido (Bloquea en 4 direcciones)</option>
                      <option value="none">Decorado (Sin colisión)</option>
                      <option value="one_way">Plataforma 1 sentido (One-Way)</option>
                      <option value="damage">Daño / Lava (Resta HP al jugador)</option>
                    </select>
                    {curMeta.collision === 'damage' && (
                      <NumberField
                        id="insp-tm-dps"
                        label="Daño/s"
                        value={curMeta.damagePerSec ?? 20}
                        min={1}
                        max={500}
                        onChange={(damagePerSec) =>
                          patchTilemap({
                            tileTypes: {
                              ...(tm.tileTypes ?? {}),
                              [curIdxKey]: { ...curMeta, damagePerSec },
                            },
                          })
                        }
                      />
                    )}
                  </div>
                );
              })()}
            </div>
          </InspectorSection>
        );
      })()}

      {/* Colisionadores (Hitbox) y Cuerpo Rígido */}
      <InspectorSection
        title={`Colisionadores 2D (${obj.colliders?.length ?? 0})`}
        defaultOpen={(obj.colliders?.length ?? 0) > 0}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              const newCol = createDefaultColliderForObject(obj, false);
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                colliders: [...(prev.colliders ?? []), newCol],
              }));
            }}
            className="rounded border border-[#32323c] bg-[#222228] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-[#2c2c34]"
          >
            + Collider sólido
          </button>
          <button
            type="button"
            onClick={() => {
              const newCol = createDefaultColliderForObject(obj, true);
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                colliders: [...(prev.colliders ?? []), newCol],
              }));
            }}
            className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
          >
            + Sensor / Trigger
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const polyCol = createDefaultPolygonColliderForObject(obj, false);
            onUpdateObject(obj.id, (prev) => ({
              ...prev,
              colliders: [...(prev.colliders ?? []), polyCol],
            }));
            window.setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('nexus:poly-draw-mode', {
                  detail: { action: 'start', objectId: obj.id, colliderId: polyCol.id },
                })
              );
            }, 30);
          }}
          className="w-full rounded border border-cyan-500/45 bg-cyan-500/10 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20"
        >
          + Dibujar Polígono por Puntos en lienzo
        </button>

        {obj.type === 'sprite' && (
          <button
            type="button"
            onClick={async () => {
              const newCol = createDefaultColliderForObject(obj, false);
              newCol.shape = 'smart_alpha';
              newCol.alphaThreshold = 32;
              const blob = obj.sprite?.assetId ? assetBlobs?.get(obj.sprite.assetId) : undefined;
              if (blob) {
                try {
                  newCol.smartRects = await computeSmartColliderRectsFromBlob(blob, {
                    alphaThreshold: 32,
                    cropRect: obj.sprite?.cropRect,
                    animCols: obj.sprite?.animation?.cols,
                    animRows: obj.sprite?.animation?.rows,
                  });
                } catch {
                  // Fallback to normalized single rect on decode error
                }
              }
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                colliders: [...(prev.colliders ?? []), newCol],
              }));
            }}
            className="w-full rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20"
          >
            + Silueta PNG Inteligente (Sin transparencia)
          </button>
        )}

        {(obj.colliders ?? []).length === 0 ? (
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Usa collider automático ajustado al tamaño visual. Añade un collider manual, usa <strong>Silueta PNG Inteligente</strong> o activa <strong>Colisiones</strong> en el lienzo para arrastrar los tiradores de zona.
          </p>
        ) : (
          <div className="space-y-2">
            {(obj.colliders ?? []).map((col, idx) => {
              const updateCol = (patch: Partial<Collider2D>) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  colliders: (prev.colliders ?? []).map((c) =>
                    c.id === col.id ? { ...c, ...patch } : c
                  ),
                }));

              const recomputeSmartRects = async (threshold = col.alphaThreshold ?? 32) => {
                const blob = obj.sprite?.assetId ? assetBlobs?.get(obj.sprite.assetId) : undefined;
                if (!blob) return;
                try {
                  const rects = await computeSmartColliderRectsFromBlob(blob, {
                    alphaThreshold: threshold,
                    cropRect: obj.sprite?.cropRect,
                    animCols: obj.sprite?.animation?.cols,
                    animRows: obj.sprite?.animation?.rows,
                  });
                  updateCol({ smartRects: rects, alphaThreshold: threshold });
                } catch {
                  // Ignore decode failure gracefully
                }
              };

              return (
                <div
                  key={col.id}
                  className="rounded border border-[#2f2f38] bg-[#151519] p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-zinc-200">
                      Collider #{idx + 1} · {col.isSensor ? 'Sensor' : 'Físico'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateObject(obj.id, (prev) => ({
                          ...prev,
                          colliders: (prev.colliders ?? []).filter((c) => c.id !== col.id),
                        }))
                      }
                      aria-label="Eliminar collider"
                      className="rounded p-0.5 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Forma de collider"
                      value={col.shape}
                      onChange={async (e) => {
                        const nextShape = e.target.value as Collider2D['shape'];
                        if (nextShape === 'smart_alpha') {
                          const blob = obj.sprite?.assetId
                            ? assetBlobs?.get(obj.sprite.assetId)
                            : undefined;
                          let smartRects = col.smartRects;
                          if (blob && (!smartRects || smartRects.length === 0)) {
                            try {
                              smartRects = await computeSmartColliderRectsFromBlob(blob, {
                                alphaThreshold: col.alphaThreshold ?? 32,
                                cropRect: obj.sprite?.cropRect,
                                animCols: obj.sprite?.animation?.cols,
                                animRows: obj.sprite?.animation?.rows,
                              });
                            } catch {
                              // Keep existing rects
                            }
                          }
                          updateCol({
                            shape: nextShape,
                            alphaThreshold: col.alphaThreshold ?? 32,
                            smartRects,
                          });
                        } else if (nextShape === 'polygon') {
                          const starter =
                            col.points && col.points.length >= 3
                              ? col.points
                              : createDefaultPolygonColliderForObject(obj, col.isSensor).points;
                          updateCol({ shape: nextShape, points: starter });
                        } else {
                          updateCol({ shape: nextShape });
                        }
                      }}
                      className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
                    >
                      <option value="box">Caja (Box)</option>
                      <option value="circle">Círculo</option>
                      <option value="capsule">Cápsula</option>
                      <option value="polygon">Polígono por Puntos</option>
                      <option value="smart_alpha">Silueta PNG Inteligente</option>
                    </select>
                    <label className="flex items-center gap-1.5 rounded border border-[#2c2c34] bg-[#141416] px-2 py-1 text-[11px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={col.isSensor}
                        onChange={(e) => updateCol({ isSensor: e.target.checked })}
                        className="accent-amber-500"
                      />
                      <span>Es Sensor</span>
                    </label>
                  </div>

                  {col.shape === 'polygon' ? (
                    <div className="space-y-1.5 rounded border border-cyan-500/30 bg-cyan-500/5 p-1.5">
                      <div className="flex items-center justify-between text-[10px] text-cyan-200">
                        <span>Vértices cerrados (espacio local)</span>
                        <span className="font-mono font-semibold">{col.points?.length ?? 0} pts</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {polyDrawStatus.active &&
                        polyDrawStatus.objectId === obj.id &&
                        polyDrawStatus.colliderId === col.id ? (
                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('nexus:poly-draw-mode', {
                                  detail: { action: 'finish', objectId: obj.id, colliderId: col.id },
                                })
                              )
                            }
                            className="flex-1 rounded bg-cyan-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-cyan-500"
                          >
                            Terminar dibujo
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('nexus:poly-draw-mode', {
                                  detail: { action: 'start', objectId: obj.id, colliderId: col.id },
                                })
                              )
                            }
                            className="flex-1 rounded border border-cyan-500/45 bg-cyan-600/20 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-600/30"
                          >
                            Redibujar puntos en lienzo
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const reset = createDefaultPolygonColliderForObject(obj, col.isSensor);
                            updateCol({ points: reset.points, offsetX: 0, offsetY: 0 });
                          }}
                          className="rounded border border-[#32323c] bg-[#202027] px-2 py-1 text-[10px] text-zinc-300 hover:bg-[#2a2a33]"
                        >
                          Reset 4 pts
                        </button>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-snug">
                        Activa <strong>Colisiones</strong> abajo en el lienzo para arrastrar cualquier vértice del polígono.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <NumberField
                        id={`col-ox-${col.id}`}
                        label="Off X"
                        value={col.offsetX}
                        onChange={(offsetX) => updateCol({ offsetX })}
                      />
                      <NumberField
                        id={`col-oy-${col.id}`}
                        label="Off Y"
                        value={col.offsetY}
                        onChange={(offsetY) => updateCol({ offsetY })}
                      />
                      {col.shape === 'circle' ? (
                        <div className="col-span-2">
                          <NumberField
                            id={`col-rad-${col.id}`}
                            label="Radio"
                            value={col.radius}
                            min={2}
                            onChange={(radius) => updateCol({ radius })}
                          />
                        </div>
                      ) : (
                        <>
                          <NumberField
                            id={`col-w-${col.id}`}
                            label="Ancho"
                            value={col.width}
                            min={2}
                            onChange={(width) => updateCol({ width })}
                          />
                          <NumberField
                            id={`col-h-${col.id}`}
                            label="Alto"
                            value={col.height}
                            min={2}
                            onChange={(height) => updateCol({ height })}
                          />
                        </>
                      )}
                    </div>
                  )}

                  {col.shape === 'smart_alpha' && (
                    <div className="space-y-1.5 rounded border border-cyan-500/25 bg-cyan-500/5 p-1.5">
                      <div className="flex items-center justify-between text-[10px] text-cyan-200">
                        <span>Subcajas ajustadas a opacidad</span>
                        <span className="font-mono font-semibold">
                          {col.smartRects?.length ?? 0} piezas
                        </span>
                      </div>
                      <NumberField
                        id={`col-alpha-${col.id}`}
                        label="Umbral alfa"
                        value={col.alphaThreshold ?? 32}
                        min={1}
                        max={254}
                        step={5}
                        onChange={(val) => {
                          const alphaThreshold = Math.round(clamp(val, 1, 254));
                          updateCol({ alphaThreshold });
                          void recomputeSmartRects(alphaThreshold);
                        }}
                      />
                      <button
                        type="button"
                        disabled={!obj.sprite?.assetId}
                        onClick={() => void recomputeSmartRects(col.alphaThreshold ?? 32)}
                        className="w-full rounded border border-cyan-500/40 bg-cyan-600/20 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-600/30 disabled:opacity-40"
                      >
                        Recalcular silueta PNG
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      updateCol({
                        offsetX: (0.5 - obj.transform.anchorX) * obj.transform.width,
                        offsetY: (0.5 - obj.transform.anchorY) * obj.transform.height,
                        width: Math.max(8, Math.round(obj.transform.width)),
                        height: Math.max(8, Math.round(obj.transform.height)),
                        radius: Math.max(
                          4,
                          Math.round(Math.min(obj.transform.width, obj.transform.height) * 0.5)
                        ),
                      })
                    }
                    className="w-full rounded border border-[#32323c] bg-[#202027] px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-[#2a2a33]"
                  >
                    Sincronizar con tamaño visual
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </InspectorSection>

      {/* Arquetipos Inteligentes y Auto-Cableado */}
      <InspectorSection title="Arquetipo Inteligente / Auto-Cableado" defaultOpen={Boolean(obj.archetype)}>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Rol / Arquetipo actual</span>
            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
              {obj.archetype ? `${obj.archetype} (${obj.role ?? 'generic'})` : obj.role ?? 'manual'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Seleccionar arquetipo inteligente"
              value={selectedArchetype}
              onChange={(e) => setSelectedArchetype(e.target.value as ArchetypeId)}
              className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            >
              {ARCHETYPE_RECIPES.map((rec) => (
                <option key={rec.id} value={rec.id}>
                  {rec.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                onUpdateScene((s) => {
                  const res = applyArchetypeToScene(s, obj.id, selectedArchetype, projectMode);
                  setArchetypeNotice(
                    `+${res.addedBehaviors.length} comportamientos · ${res.createdLinks.length} cables nuevos`
                  );
                  return {
                    ...s,
                    objects: res.objects,
                    wiringLinks: res.wiringLinks,
                  };
                });
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 whitespace-nowrap"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Aplicar Arquetipo</span>
            </button>
          </div>

          {(() => {
            const rec = ARCHETYPE_RECIPES.find((r) => r.id === selectedArchetype);
            return rec ? (
              <p className="text-[10px] leading-snug text-zinc-400">{rec.description}</p>
            ) : null;
          })()}

          {archetypeNotice && (
            <div className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-300">
              {archetypeNotice}
            </div>
          )}
        </div>
      </InspectorSection>

      {/* Comportamientos jugables */}
      <InspectorSection title={`Comportamientos jugables (${BEHAVIOR_DEFINITIONS.length})`}>
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Filtrar categoría de comportamiento"
              value={behaviorCategory}
              onChange={(e) =>
                setBehaviorCategory(e.target.value as BehaviorCategory | 'Todas')
              }
              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="Todas">Todas las categorías</option>
              {BEHAVIOR_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Buscar comportamiento"
              placeholder="Buscar (ej. dash, torreta...)"
              value={behaviorQuery}
              onChange={(e) => setBehaviorQuery(e.target.value)}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Seleccionar comportamiento"
              value={selectedBehaviorEntry?.type ?? ''}
              onChange={(e) => setBehaviorToAdd(e.target.value as BehaviorType)}
              className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            >
              {filteredBehaviors.length === 0 ? (
                <option value="">Sin coincidencias</option>
              ) : (
                filteredBehaviors.map((b) => (
                  <option key={b.type} value={b.type}>
                    {b.label}{b.status === 'planned' ? ' (Próximamente)' : ''}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={!selectedBehaviorEntry}
              onClick={() => {
                if (!selectedBehaviorEntry) return;
                const bType = selectedBehaviorEntry.type;
                onUpdateObject(obj.id, (prev) => {
                  const needsDynamic3d =
                    prev.type === 'mesh_3d' &&
                    !prev.parentId &&
                    (bType === 'player_3d' ||
                      bType === 'player_platformer' ||
                      bType === 'player_topdown' ||
                      bType === 'movement.platformer_pro' ||
                      bType === 'movement.topdown_8dir' ||
                      bType === 'chase_player' ||
                      bType === 'ai.enemy_chaser');
                  return {
                    ...prev,
                    ...(needsDynamic3d
                      ? {
                          physics3d: {
                            enabled: true,
                            bodyType: 'dynamic' as const,
                            shape:
                              bType === 'player_3d'
                                ? ('capsule' as const)
                                : prev.physics3d?.shape ?? ('box' as const),
                            mass: prev.physics3d?.mass ?? 1,
                            gravityScale: prev.physics3d?.gravityScale ?? 1,
                            restitution: prev.physics3d?.restitution ?? 0.1,
                            friction: prev.physics3d?.friction ?? 0.6,
                          },
                        }
                      : {}),
                    components: [
                      ...prev.components,
                      {
                        id: createId('comp'),
                        type: bType,
                        enabled: true,
                        config: { ...selectedBehaviorEntry.defaultConfig },
                      },
                    ],
                  };
                });
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Añadir</span>
            </button>
          </div>

          {selectedBehaviorEntry && (
            <p className="text-[10px] leading-snug text-zinc-400">
              {selectedBehaviorEntry.description}
            </p>
          )}
        </div>

        {obj.components.length === 0 ? (
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Sin comportamientos. Añade uno para que este objeto sea jugable en Vista previa y al exportar HTML5.
          </p>
        ) : (
          <div className="space-y-2">
            {obj.components.map((comp) => {
              const patchCompConfig = (patch: Record<string, unknown>) => {
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  components: prev.components.map((c) =>
                    c.id === comp.id
                      ? { ...c, config: { ...c.config, ...patch } }
                      : c
                  ),
                }));
              };
              const updateCompConfig = (key: string, value: unknown) =>
                patchCompConfig({ [key]: value });
              const registryEntry = getBehaviorEntry(comp.type);

              return (
                <div
                  key={comp.id}
                  className="rounded border border-[#2f2f38] bg-[#151519] p-2 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-100 cursor-pointer truncate">
                      <input
                        type="checkbox"
                        checked={comp.enabled}
                        onChange={(e) =>
                          onUpdateObject(obj.id, (prev) => ({
                            ...prev,
                            components: prev.components.map((c) =>
                              c.id === comp.id ? { ...c, enabled: e.target.checked } : c
                            ),
                          }))
                        }
                        className="rounded border-zinc-600 bg-[#141416] accent-emerald-500"
                      />
                      <span className="truncate">{getBehaviorLabel(comp.type)}</span>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateObject(obj.id, (prev) => ({
                          ...prev,
                          components: prev.components.filter((c) => c.id !== comp.id),
                        }))
                      }
                      title="Quitar comportamiento"
                      aria-label={`Quitar ${getBehaviorLabel(comp.type)}`}
                      className="rounded p-1 text-zinc-500 hover:bg-[#2a2a33] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {(() => {
                    const compContexts = comp.contexts ?? registryEntry?.contexts ?? ['gameplay'];
                    const compInputs = comp.inputs ?? registryEntry?.inputs ?? [];
                    const compOutputs = comp.outputs ?? registryEntry?.outputs ?? [];
                    const sourceLabel = comp.source ?? 'manual';
                    const sceneLinks = scene.wiringLinks ?? [];
                    const compOutLinks = sceneLinks.filter(
                      (l) => l.sourceObjectId === obj.id && l.sourceBehavior === comp.type
                    );
                    const compInLinks = sceneLinks.filter(
                      (l) => l.targetObjectId === obj.id && l.targetBehavior === comp.type
                    );
                    return (
                      <div className="space-y-1 border-b border-[#25252d] pb-1.5 text-[10px]">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded bg-[#22222b] px-1.5 py-0.5 font-mono text-zinc-300">
                            Origen: {sourceLabel}
                          </span>
                          {compContexts.map((ctx) => (
                            <span
                              key={ctx}
                              className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300"
                            >
                              {ctx}
                            </span>
                          ))}
                        </div>
                        {(compInputs.length > 0 || compOutputs.length > 0) && (
                          <div className="flex flex-wrap gap-2 text-[9.5px] text-zinc-400">
                            {compInputs.length > 0 && (
                              <span>Entradas: {compInputs.join(', ')}</span>
                            )}
                            {compOutputs.length > 0 && (
                              <span>Salidas: {compOutputs.join(', ')}</span>
                            )}
                          </div>
                        )}
                        {(compOutLinks.length > 0 || compInLinks.length > 0) && (
                          <div className="space-y-0.5 pt-0.5">
                            {compOutLinks.map((lnk) => {
                              const tgtObj = scene.objects.find((o) => o.id === lnk.targetObjectId);
                              return (
                                <div
                                  key={lnk.id}
                                  className="flex items-center justify-between gap-1 rounded bg-indigo-950/40 px-1.5 py-0.5 text-[9.5px] text-indigo-200"
                                >
                                  <span className="truncate">
                                    → {lnk.signal} ➔ {tgtObj?.name ?? lnk.targetObjectId}.{lnk.targetBehavior}.{lnk.action}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateScene((s) => ({
                                        ...s,
                                        wiringLinks: (s.wiringLinks ?? []).filter((w) => w.id !== lnk.id),
                                      }))
                                    }
                                    title="Desconectar cable"
                                    className="text-zinc-400 hover:text-red-400 px-1 font-bold"
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                            {compInLinks.map((lnk) => {
                              const srcObj = scene.objects.find((o) => o.id === lnk.sourceObjectId);
                              return (
                                <div
                                  key={lnk.id}
                                  className="flex items-center justify-between gap-1 rounded bg-sky-950/40 px-1.5 py-0.5 text-[9.5px] text-sky-200"
                                >
                                  <span className="truncate">
                                    ← {srcObj?.name ?? lnk.sourceObjectId}.{lnk.sourceBehavior}.{lnk.signal} ➔ {lnk.action}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateScene((s) => ({
                                        ...s,
                                        wiringLinks: (s.wiringLinks ?? []).filter((w) => w.id !== lnk.id),
                                      }))
                                    }
                                    title="Desconectar cable"
                                    className="text-zinc-400 hover:text-red-400 px-1 font-bold"
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {comp.type === 'player_platformer' && (() => {
                    const cfg = resolvePlatformerConfig(comp.config);
                    return (
                      <div className="space-y-1.5">
                        <select
                          aria-label="Perfil de movimiento"
                          value={cfg.profile}
                          onChange={(e) => {
                            const nextProf = e.target.value as MovementProfileId;
                            if (nextProf !== 'personalizado' && PLATFORMER_PROFILES[nextProf]) {
                              patchCompConfig({
                                profile: nextProf,
                                ...PLATFORMER_PROFILES[nextProf],
                              });
                            } else {
                              updateCompConfig('profile', 'personalizado');
                            }
                          }}
                          className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                        >
                          <option value="preciso">Perfil: Preciso (Controlado)</option>
                          <option value="suave">Perfil: Suave</option>
                          <option value="arcade">Perfil: Arcade (Doble salto)</option>
                          <option value="realista">Perfil: Realista (Inercia)</option>
                          <option value="personalizado">Perfil: Personalizado</option>
                        </select>
                        <div className="grid grid-cols-2 gap-1.5">
                          <NumberField
                            id={`comp-maxspd-${comp.id}`}
                            label="Vel. máx"
                            value={cfg.maxSpeed}
                            min={20}
                            max={1500}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', maxSpeed: v, speed: v })
                            }
                          />
                          <NumberField
                            id={`comp-jump-${comp.id}`}
                            label="Salto"
                            value={cfg.jumpForce}
                            min={50}
                            max={2000}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', jumpForce: v })
                            }
                          />
                          <NumberField
                            id={`comp-accel-${comp.id}`}
                            label="Acel."
                            value={cfg.acceleration}
                            min={50}
                            max={10000}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', acceleration: v })
                            }
                          />
                          <NumberField
                            id={`comp-decel-${comp.id}`}
                            label="Frenado"
                            value={cfg.deceleration}
                            min={50}
                            max={10000}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', deceleration: v })
                            }
                          />
                          <NumberField
                            id={`comp-grav-${comp.id}`}
                            label="Gravedad"
                            value={cfg.gravity}
                            min={0}
                            max={5000}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', gravity: v })
                            }
                          />
                          <NumberField
                            id={`comp-air-${comp.id}`}
                            label="Ctrl aire"
                            value={cfg.airControl}
                            min={0}
                            max={1}
                            step={0.05}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', airControl: v })
                            }
                          />
                          <NumberField
                            id={`comp-coyote-${comp.id}`}
                            label="Coyote (s)"
                            value={cfg.coyoteTime}
                            min={0}
                            max={0.5}
                            step={0.02}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', coyoteTime: v })
                            }
                          />
                          <NumberField
                            id={`comp-jumps-${comp.id}`}
                            label="Saltos"
                            value={cfg.maxJumps}
                            min={1}
                            max={5}
                            onChange={(v) =>
                              patchCompConfig({ profile: 'personalizado', maxJumps: v })
                            }
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {comp.type === 'player_topdown' && (() => {
                    const cfg = resolveTopDownConfig(comp.config);
                    return (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="col-span-2">
                          <NumberField
                            id={`comp-tdspeed-${comp.id}`}
                            label="Vel. máxima"
                            value={cfg.maxSpeed}
                            min={20}
                            max={1500}
                            onChange={(v) => patchCompConfig({ maxSpeed: v, speed: v })}
                          />
                        </div>
                        <NumberField
                          id={`comp-tdaccel-${comp.id}`}
                          label="Acel."
                          value={cfg.acceleration}
                          min={50}
                          max={10000}
                          onChange={(v) => updateCompConfig('acceleration', v)}
                        />
                        <NumberField
                          id={`comp-tddecel-${comp.id}`}
                          label="Frenado"
                          value={cfg.deceleration}
                          min={50}
                          max={10000}
                          onChange={(v) => updateCompConfig('deceleration', v)}
                        />
                      </div>
                    );
                  })()}

                  {comp.type === 'goal_portal' && (
                    <div className="space-y-1.5">
                      <select
                        aria-label="Escena destino de meta"
                        value={String(comp.config.targetSceneId ?? '')}
                        onChange={(e) => updateCompConfig('targetSceneId', e.target.value)}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                      >
                        <option value="">Siguiente nivel automático</option>
                        {scenes.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            Ir a: {sc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Renderizador dinámico basado en esquema para los 65 comportamientos */}
                  {comp.type !== 'player_platformer' &&
                    comp.type !== 'player_topdown' &&
                    registryEntry &&
                    registryEntry.schema.length > 0 && (
                      <div className="space-y-1.5">
                        {registryEntry.schema.map((field) => {
                          if (comp.type === 'goal_portal' && field.key === 'targetSceneId') {
                            return null;
                          }
                          const rawVal = comp.config[field.key] ?? field.defaultValue;

                          if (field.type === 'boolean') {
                            return (
                              <label
                                key={field.key}
                                className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(rawVal)}
                                  onChange={(e) =>
                                    updateCompConfig(field.key, e.target.checked)
                                  }
                                  className="accent-emerald-500"
                                />
                                <span>{field.label}</span>
                              </label>
                            );
                          }

                          if (field.type === 'select') {
                            return (
                              <div key={field.key} className="space-y-0.5">
                                <label className="block text-[10px] text-zinc-400">
                                  {field.label}
                                </label>
                                <select
                                  aria-label={field.label}
                                  value={String(rawVal)}
                                  onChange={(e) =>
                                    updateCompConfig(field.key, e.target.value)
                                  }
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                                >
                                  {(field.options ?? []).map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          }

                          if (field.type === 'color') {
                            return (
                              <div
                                key={field.key}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="text-[11px] text-zinc-400">
                                  {field.label}
                                </span>
                                <input
                                  type="color"
                                  aria-label={field.label}
                                  value={String(rawVal || '#ffffff')}
                                  onChange={(e) =>
                                    updateCompConfig(field.key, e.target.value)
                                  }
                                  className="h-7 w-16 cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                                />
                              </div>
                            );
                          }

                          if (field.type === 'keyCode') {
                            return (
                              <div key={field.key} className="space-y-0.5">
                                <span className="block text-[10px] text-zinc-400">
                                  {field.label}
                                </span>
                                <KeyCaptureField
                                  ariaLabel={field.label}
                                  value={String(rawVal || 'Space')}
                                  onChange={(code) => updateCompConfig(field.key, code)}
                                />
                              </div>
                            );
                          }

                          if (field.type === 'audioAsset') {
                            const audioList = assets.filter((a) => a.kind === 'audio');
                            return (
                              <div key={field.key} className="space-y-0.5">
                                <label className="block text-[10px] text-zinc-400">
                                  {field.label}
                                </label>
                                <select
                                  aria-label={field.label}
                                  value={String(rawVal ?? '')}
                                  onChange={(e) =>
                                    updateCompConfig(field.key, e.target.value)
                                  }
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                                >
                                  <option value="">Ninguno / usar respaldo</option>
                                  {audioList.map((a) => (
                                    <option key={a.id} value={a.id}>
                                      🔊 {a.name} ({a.format.toUpperCase()})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          }

                          if (field.type === 'string') {
                            return (
                              <div key={field.key} className="space-y-0.5">
                                <label className="block text-[10px] text-zinc-400">
                                  {field.label}
                                </label>
                                <input
                                  type="text"
                                  aria-label={field.label}
                                  value={String(rawVal ?? '')}
                                  onChange={(e) =>
                                    updateCompConfig(field.key, e.target.value)
                                  }
                                  className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                                />
                              </div>
                            );
                          }

                          // 'number'
                          return (
                            <NumberField
                              key={field.key}
                              id={`comp-${comp.id}-${field.key}`}
                              label={field.label}
                              value={Number(rawVal ?? 0)}
                              min={field.min}
                              max={field.max}
                              step={field.step ?? 1}
                              onChange={(val) => updateCompConfig(field.key, val)}
                            />
                          );
                        })}
                      </div>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </InspectorSection>

      {/* Optimización Masiva (Frustum Culling, LOD y Distance Fade) */}
      {(obj.type === 'sprite' ||
        obj.type === 'tilemap' ||
        obj.type === 'mesh_3d' ||
        obj.type === 'rectangle' ||
        obj.type === 'circle') && (() => {
        const opt: ObjectOptimizationConfig = obj.optimization ?? {
          preset: 'custom',
          frustumCulling: true,
          lodEnabled: false,
          lodDistance: 32,
          fadeEnabled: false,
          fadeStart: projectMode === '3d' ? 25 : 420,
          fadeEnd: projectMode === '3d' ? 55 : 720,
        };
        const patchOpt = (patch: Partial<ObjectOptimizationConfig>) =>
          onUpdateObject(obj.id, (prev) => ({
            ...prev,
            optimization: { ...opt, ...patch },
          }));

        return (
          <InspectorSection title="Optimización Masiva (Frustum / LOD / Fade)" defaultOpen={false}>
            <div className="mb-2 rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-1.5 text-[10px] leading-relaxed text-emerald-200">
              Hibernación activa: cuando este objeto (o su grupo padre) está oculto, el motor suspende su física, colisiones, IA, partículas y renderizado hasta mostrarse por mecánica o script.
            </div>
            <div className="flex items-center gap-1">
              <Gauge className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <select
                aria-label="Perfil de optimización"
                value={opt.preset ?? 'custom'}
                onChange={(e) => {
                  const preset = e.target.value as 'mobile' | 'pc' | 'open_world' | 'custom';
                  if (preset === 'mobile') {
                    patchOpt({
                      preset,
                      frustumCulling: true,
                      lodEnabled: true,
                      lodDistance: projectMode === '3d' ? 22 : 380,
                      cullDistance: projectMode === '3d' ? 52 : 0,
                      fadeEnabled: true,
                      fadeStart: projectMode === '3d' ? 20 : 380,
                      fadeEnd: projectMode === '3d' ? 42 : 620,
                    });
                  } else if (preset === 'open_world') {
                    patchOpt({
                      preset,
                      frustumCulling: true,
                      lodEnabled: true,
                      lodDistance: projectMode === '3d' ? 28 : 480,
                      cullDistance: projectMode === '3d' ? 85 : 0,
                      fadeEnabled: true,
                      fadeStart: projectMode === '3d' ? 58 : 520,
                      fadeEnd: projectMode === '3d' ? 85 : 780,
                    });
                  } else if (preset === 'pc') {
                    patchOpt({
                      preset,
                      frustumCulling: true,
                      lodEnabled: false,
                      lodDistance: projectMode === '3d' ? 60 : 900,
                      cullDistance: projectMode === '3d' ? 140 : 0,
                      fadeEnabled: false,
                      fadeStart: projectMode === '3d' ? 50 : 750,
                      fadeEnd: projectMode === '3d' ? 95 : 1100,
                    });
                  } else {
                    patchOpt({ preset });
                  }
                }}
                className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="open_world">Perfil: Mundo Abierto (60 FPS)</option>
                <option value="mobile">Perfil: Móvil (Máximo FPS)</option>
                <option value="pc">Perfil: PC / Escritorio</option>
                <option value="custom">Perfil: Personalizado</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={opt.frustumCulling !== false}
                onChange={(e) => patchOpt({ preset: 'custom', frustumCulling: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>Frustum Culling (ocultar fuera de cámara)</span>
            </label>

            {projectMode === '3d' && (
              <>
                <NumberField
                  id={`opt-cull-${obj.id}`}
                  label="Dist. desaparición (m)"
                  value={opt.cullDistance ?? 0}
                  min={0}
                  max={1000}
                  step={5}
                  onChange={(cullDistance) => patchOpt({ preset: 'custom', cullDistance })}
                />
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(opt.lodEnabled)}
                    onChange={(e) => patchOpt({ preset: 'custom', lodEnabled: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>Activar LOD por distancia</span>
                </label>
                {opt.lodEnabled && (
                  <div className="space-y-1.5">
                    <NumberField
                      id={`opt-lod-${obj.id}`}
                      label="Dist. LOD (m)"
                      value={opt.lodDistance ?? 32}
                      min={2}
                      max={1000}
                      onChange={(lodDistance) => patchOpt({ preset: 'custom', lodDistance })}
                    />
                    <div>
                      <label htmlFor={`opt-lod-asset-${obj.id}`} className="mb-0.5 block text-[10px] text-zinc-400">
                        Malla LOD lejana (opcional)
                      </label>
                      <select
                        id={`opt-lod-asset-${obj.id}`}
                        value={opt.lodAssetId ?? ''}
                        onChange={(e) => patchOpt({ preset: 'custom', lodAssetId: e.target.value || null })}
                        className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-100"
                      >
                        <option value="">(Caja simple automática)</option>
                        {model3dAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.format.toUpperCase()})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(opt.fadeEnabled)}
                onChange={(e) => patchOpt({ preset: 'custom', fadeEnabled: e.target.checked })}
                className="accent-sky-500"
              />
              <span>Desvanecimiento por distancia (Distance Fade)</span>
            </label>

            {opt.fadeEnabled && (
              <div className="grid grid-cols-2 gap-1.5">
                <NumberField
                  id={`opt-fs-${obj.id}`}
                  label="Inicio fade"
                  value={opt.fadeStart ?? (projectMode === '3d' ? 25 : 420)}
                  min={1}
                  max={2000}
                  onChange={(fadeStart) => patchOpt({ preset: 'custom', fadeStart })}
                />
                <NumberField
                  id={`opt-fe-${obj.id}`}
                  label="Fin (Ocultar)"
                  value={opt.fadeEnd ?? (projectMode === '3d' ? 55 : 720)}
                  min={2}
                  max={2500}
                  onChange={(fadeEnd) => patchOpt({ preset: 'custom', fadeEnd })}
                />
              </div>
            )}
          </InspectorSection>
        );
      })()}

      {/* Scripts JS del Objeto con parámetros @param editables */}
      <InspectorSection
        title={`Scripts JS del Objeto (${obj.scriptBindings?.length ?? 0})`}
        defaultOpen={(obj.scriptBindings?.length ?? 0) > 0}
      >
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Seleccionar script JS para el objeto"
            value={resolvedObjScriptId}
            onChange={(e) => setScriptToAdd(e.target.value)}
            className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
          >
            {codeScripts.length === 0 ? (
              <option value="">Crea un script en Código e Interfaces...</option>
            ) : (
              codeScripts.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={codeScripts.length === 0}
            onClick={() => {
              const targetId = resolvedObjScriptId;
              if (!targetId) return;
              const scriptAsset = codeScripts.find((c) => c.id === targetId);
              const schema = scriptAsset ? extractScriptParamsSchema(scriptAsset) : [];
              const defaultParams: Record<string, unknown> = {};
              for (const field of schema) defaultParams[field.key] = field.defaultValue;
              const binding: ObjectScriptBinding = {
                id: createId('sb'),
                scriptId: targetId,
                enabled: true,
                params: defaultParams,
              };
              onUpdateObject(obj.id, (prev) => ({
                ...prev,
                scriptBindings: [...(prev.scriptBindings ?? []), binding],
              }));
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Adjuntar</span>
          </button>
        </div>

        {(obj.scriptBindings ?? []).length === 0 ? (
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Adjunta scripts JS personalizados (<code>onStart</code>, <code>onUpdate</code>, <code>onCollisionEnter</code>) con parámetros configurables aquí.
          </p>
        ) : (
          <div className="space-y-2">
            {(obj.scriptBindings ?? []).map((binding) => {
              const sc = codeScripts.find((c) => c.id === binding.scriptId);
              const syn = sc ? validateScriptSyntax(sc.code) : { valid: false, error: 'Script no encontrado' };
              const schema = sc ? extractScriptParamsSchema(sc) : [];
              const patchBinding = (patch: Partial<ObjectScriptBinding>) =>
                onUpdateObject(obj.id, (prev) => ({
                  ...prev,
                  scriptBindings: (prev.scriptBindings ?? []).map((b) =>
                    b.id === binding.id ? { ...b, ...patch } : b
                  ),
                }));

              return (
                <div
                  key={binding.id}
                  className="rounded border border-[#2f2f38] bg-[#151519] p-2 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-sky-300 cursor-pointer truncate">
                      <input
                        type="checkbox"
                        checked={binding.enabled}
                        onChange={(e) => patchBinding({ enabled: e.target.checked })}
                        className="accent-sky-500"
                      />
                      <span className="truncate font-mono">{sc?.name ?? binding.scriptId}</span>
                      {!syn.valid && (
                        <span
                          title={syn.error}
                          className="rounded bg-red-500/20 px-1 py-0.5 text-[9px] font-semibold text-red-300 shrink-0"
                        >
                          Error
                        </span>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateObject(obj.id, (prev) => ({
                          ...prev,
                          scriptBindings: (prev.scriptBindings ?? []).filter(
                            (b) => b.id !== binding.id
                          ),
                        }))
                      }
                      aria-label="Quitar script del objeto"
                      className="rounded p-1 text-zinc-500 hover:bg-[#2a2a33] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {schema.length > 0 && (
                    <div className="space-y-1.5">
                      {schema.map((param) => {
                        const val = binding.params?.[param.key] ?? param.defaultValue;
                        if (param.type === 'boolean') {
                          return (
                            <label
                              key={param.key}
                              className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={(e) =>
                                  patchBinding({
                                    params: { ...(binding.params ?? {}), [param.key]: e.target.checked },
                                  })
                                }
                                className="accent-emerald-500"
                              />
                              <span>{param.key}</span>
                            </label>
                          );
                        }
                        if (param.type === 'number') {
                          return (
                            <NumberField
                              key={param.key}
                              id={`sb-${binding.id}-${param.key}`}
                              label={param.key}
                              value={Number(val ?? 0)}
                              step={0.1}
                              onChange={(num) =>
                                patchBinding({
                                  params: { ...(binding.params ?? {}), [param.key]: num },
                                })
                              }
                            />
                          );
                        }
                        return (
                          <div key={param.key} className="space-y-0.5">
                            <label className="block text-[10px] text-zinc-400">{param.key}</label>
                            <input
                              type="text"
                              value={String(val ?? '')}
                              onChange={(e) =>
                                patchBinding({
                                  params: { ...(binding.params ?? {}), [param.key]: e.target.value },
                                })
                              }
                              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </InspectorSection>
    </div>
  );
};
