import type {
  AudioBusSettings,
  DataTableDef,
  DialogueGraph,
  GameObjectData,
  I18nConfig,
  ProjectVariable,
  SceneContextType,
  SceneData,
  SceneKind,
  TouchControlsConfig,
} from '../../engine/core/types';
import type { ForgePersistedState } from '../../forge/model/forgeTypes';

export const NEXUS_PROJECT_FORMAT = 'nexus-project' as const;
export const NEXUS_FORMAT_VERSION = '1.0.0' as const;
export const NEXUS_ENGINE_PHASE = 'phase-2-2d-engine' as const;

export type StageOrientation = 'horizontal' | 'vertical';

export type ProjectMode = '2d' | '3d';

export type ProjectTemplateId =
  | 'empty_single'
  | 'platformer_multiscene'
  | 'topdown_adventure'
  | 'rpg_quests'
  | 'rhythm_beat'
  | 'tycoon_idle'
  | 'roguelike_dungeon'
  | 'tower_defense'
  | 'arena_3d'
  | 'platformer_3d'
  | 'open_world_3d'
  | 'voxel_builder_3d';

export type ResolutionPresetId =
  | '1280x720'
  | '1920x1080'
  | '720x1280'
  | '1080x1920'
  | 'custom';

export interface ResolutionPreset {
  id: ResolutionPresetId;
  label: string;
  width: number;
  height: number;
  orientation: StageOrientation;
}

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { id: '1280x720', label: '1280 × 720 (HD Horizontal)', width: 1280, height: 720, orientation: 'horizontal' },
  { id: '1920x1080', label: '1920 × 1080 (Full HD Horizontal)', width: 1920, height: 1080, orientation: 'horizontal' },
  { id: '720x1280', label: '720 × 1280 (HD Vertical)', width: 720, height: 1280, orientation: 'vertical' },
  { id: '1080x1920', label: '1080 × 1920 (Full HD Vertical)', width: 1080, height: 1920, orientation: 'vertical' },
  { id: 'custom', label: 'Personalizada', width: 1280, height: 720, orientation: 'horizontal' },
];

export type AssetFormat =
  | 'png'
  | 'jpg'
  | 'jpeg'
  | 'webp'
  | 'svg'
  | 'wav'
  | 'mp3'
  | 'ogg'
  | 'm4a'
  | 'aac'
  | 'flac'
  | 'webm'
  | 'glb'
  | 'gltf'
  | 'fbx';
export type AssetKind = 'image' | 'audio' | 'model3d';

export type ScriptAssetKind = 'script' | 'interface';

export interface NexusScriptAsset {
  id: string;
  name: string;
  kind: ScriptAssetKind;
  description?: string;
  /** Código JS (para kind==='script') o HTML (para kind==='interface') */
  code: string;
  /** CSS aislado (para kind==='interface') */
  css?: string;
  /** Código JS interactivo asociado al widget (para kind==='interface') */
  js?: string;
  targetScope?: 'object' | 'scene';
  /** Modo de seguridad del script: 'safe_sandbox' (por defecto) o 'trusted_js' */
  securityMode?: 'safe_sandbox' | 'trusted_js';
  updatedAt: number;
}

export interface ProjectFolder {
  id: string;
  name: string;
  parentId: string | null;
  category?: 'assets' | 'scenes' | 'prefabs' | 'general';
}

export interface PrefabDefinition {
  id: string;
  name: string;
  folderId?: string | null;
  rootObjectId: string;
  objects: GameObjectData[];
  createdAt: number;
}

export interface ProjectAssetMeta {
  id: string;
  name: string;
  filename: string;
  mimeType: string;
  format: AssetFormat;
  kind?: AssetKind;
  folderId?: string | null;
  tags?: string[];
  size: number;
  width: number;
  height: number;
  thumbnailDataUrl: string;
  createdAt: number;
}

export interface ProjectSettings {
  width: number;
  height: number;
  orientation: StageOrientation;
  backgroundColor: string;
  touchControls?: TouchControlsConfig;
}

export interface ProjectSecurityConfig {
  scriptMode: 'safe_sandbox' | 'trusted_js';
  allowUnsafeWidgets?: boolean;
  maxScriptMsPerFrame?: number;
}

export interface CommandBarHistoryEntry {
  id: string;
  timestamp: number;
  mode: 'dsl' | 'json';
  summary: string;
  commandText: string;
  affectedCount: number;
  favorite?: boolean;
}

export type PluginPermission =
  | 'scene:read'
  | 'scene:write'
  | 'ui:toolbar'
  | 'runtime:update'
  | 'commands';

export type NexusPluginScope = 'both' | 'editor' | 'runtime';

export interface NexusPluginPackage {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  entry: string;
  code: string;
  enabled: boolean;
  scope: NexusPluginScope;
  permissions: PluginPermission[];
  source: 'zip' | 'editor' | 'template';
  installedAt: number;
  updatedAt: number;
}

export interface NexusProject {
  id: string;
  formatVersion: string;
  mode?: ProjectMode;
  name: string;
  createdAt: number;
  updatedAt: number;
  settings: ProjectSettings;
  activeSceneId: string;
  initialSceneId?: string;
  scenes: SceneData[];
  assets: ProjectAssetMeta[];
  scripts?: NexusScriptAsset[];
  plugins?: NexusPluginPackage[];
  folders?: ProjectFolder[];
  prefabs?: PrefabDefinition[];
  variables?: ProjectVariable[];
  audioBuses?: AudioBusSettings;
  dialogues?: DialogueGraph[];
  dataTables?: DataTableDef[];
  i18n?: I18nConfig;
  security?: ProjectSecurityConfig;
  saveSlots?: import('../../engine/core/types').ProjectSaveSlot[];
  commandHistory?: CommandBarHistoryEntry[];
  seed?: number;
  forge?: ForgePersistedState;
}

export interface NexusProjectSummary {
  id: string;
  mode?: ProjectMode;
  name: string;
  updatedAt: number;
  createdAt: number;
  width: number;
  height: number;
  orientation: StageOrientation;
  backgroundColor: string;
  sceneCount: number;
  objectCount: number;
  assetCount: number;
  corrupted?: boolean;
}

/**
 * Documento raíz serializado en `project.json` dentro de paquetes `.zip` exportados.
 */
export interface ExportedProjectManifest {
  format: typeof NEXUS_PROJECT_FORMAT;
  formatVersion: string;
  enginePhase: string;
  exportedAt: string;
  project: {
    id: string;
    mode?: ProjectMode;
    name: string;
    createdAt: number;
    updatedAt: number;
    settings: ProjectSettings;
    activeSceneId: string;
    initialSceneId?: string;
    scenes: SceneData[];
    scripts?: NexusScriptAsset[];
    plugins?: NexusPluginPackage[];
    folders?: ProjectFolder[];
    prefabs?: PrefabDefinition[];
    variables?: ProjectVariable[];
    audioBuses?: AudioBusSettings;
    dialogues?: DialogueGraph[];
    dataTables?: DataTableDef[];
    i18n?: I18nConfig;
    security?: ProjectSecurityConfig;
    saveSlots?: import('../../engine/core/types').ProjectSaveSlot[];
    commandHistory?: CommandBarHistoryEntry[];
    seed?: number;
    forge?: ForgePersistedState;
  };
  assets: Array<ProjectAssetMeta & { path: string }>;
}

export function isValidProjectRecord(project: unknown): project is NexusProject {
  if (!project || typeof project !== 'object') return false;
  const p = project as Partial<NexusProject>;
  if (typeof p.id !== 'string' || !p.id.trim()) return false;
  if (!p.settings || typeof p.settings !== 'object') return false;
  if (!Array.isArray(p.scenes) || p.scenes.length === 0) return false;
  return p.scenes.every(
    (s) => Boolean(s) && typeof s === 'object' && typeof s.id === 'string' && Array.isArray(s.objects)
  );
}

export function summarizeProject(project: NexusProject): NexusProjectSummary {
  const safeScenes = Array.isArray(project?.scenes) ? project.scenes : [];
  const safeAssets = Array.isArray(project?.assets) ? project.assets : [];
  const safeSettings =
    project?.settings && typeof project.settings === 'object' ? project.settings : null;
  const corrupted = !isValidProjectRecord(project);
  const objectCount = safeScenes.reduce(
    (acc, s) => acc + (s && Array.isArray(s.objects) ? s.objects.length : 0),
    0
  );
  return {
    id: typeof project?.id === 'string' ? project.id : 'unknown',
    mode: project?.mode === '3d' ? '3d' : '2d',
    name:
      typeof project?.name === 'string' && project.name.trim().length > 0
        ? project.name
        : 'Proyecto sin nombre',
    updatedAt: Number.isFinite(project?.updatedAt) ? project.updatedAt : Date.now(),
    createdAt: Number.isFinite(project?.createdAt) ? project.createdAt : Date.now(),
    width:
      safeSettings && Number.isFinite(safeSettings.width) && safeSettings.width > 0
        ? safeSettings.width
        : 1280,
    height:
      safeSettings && Number.isFinite(safeSettings.height) && safeSettings.height > 0
        ? safeSettings.height
        : 720,
    orientation: safeSettings?.orientation === 'vertical' ? 'vertical' : 'horizontal',
    backgroundColor:
      typeof safeSettings?.backgroundColor === 'string' && safeSettings.backgroundColor
        ? safeSettings.backgroundColor
        : '#18181b',
    sceneCount: safeScenes.length,
    objectCount,
    assetCount: safeAssets.length,
    corrupted,
  };
}

export function resolveSceneContextForKind(kind: SceneKind): SceneContextType {
  switch (kind) {
    case 'main_menu':
    case 'level_select':
    case 'game_over':
    case 'victory':
    case 'credits':
    case 'loading':
      return 'menu';
    case 'pause':
      return 'pause';
    case 'inventory':
    case 'shop':
      return 'inventory';
    case 'hud':
    case 'dialog':
      return 'ui';
    case 'level':
    case 'cutscene':
    case 'custom':
    default:
      return 'gameplay';
  }
}

export function createSceneForProject(params: {
  id: string;
  name: string;
  kind: SceneKind;
  backgroundColor: string;
  mode?: ProjectMode;
  sceneContext?: SceneContextType;
  existingScenes?: SceneData[];
}): SceneData {
  const {
    id,
    name,
    kind,
    backgroundColor,
    mode = '2d',
    sceneContext,
    existingScenes = [],
  } = params;
  const trimmedBase = name.trim() || `Escena_${String(existingScenes.length + 1).padStart(2, '0')}`;
  const existingNames = new Set(existingScenes.map((s) => s.name.trim().toLowerCase()));
  let uniqueName = trimmedBase;
  if (existingNames.has(uniqueName.toLowerCase())) {
    let suffix = 2;
    while (existingNames.has(`${trimmedBase}_${suffix}`.toLowerCase())) {
      suffix++;
    }
    uniqueName = `${trimmedBase}_${suffix}`;
  }

  const isGameplayScene = kind === 'level' || kind === 'cutscene' || kind === 'custom';
  const resolvedContext = sceneContext ?? resolveSceneContextForKind(kind);

  return {
    id,
    name: uniqueName,
    kind,
    sceneContext: resolvedContext,
    backgroundColor: mode === '3d' && (!backgroundColor || backgroundColor === '#18181b')
      ? '#131722'
      : backgroundColor || '#18181b',
    gridVisible: isGameplayScene,
    gridSize: 32,
    snapToGrid: false,
    ...(mode === '3d'
      ? {
          lighting: {
            ambientColor: '#b7c7e8',
            ambientIntensity: 0.48,
            smartBounce: true,
            bounceIntensity: 0.65,
            skyColor: '#8cb8ff',
            groundColor: '#2d2722',
            sunColor: '#fff5dd',
            sunIntensity: 1.45,
            fogEnabled: true,
            fogColor: '#131722',
            fogNear: 22,
            fogFar: 95,
          },
        }
      : {}),
    objects: [],
    mechanics: [],
  };
}

