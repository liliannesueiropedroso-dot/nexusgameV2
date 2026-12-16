import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Play, SlidersHorizontal, Sparkles, Terminal } from 'lucide-react';
import { applyCommandPlan, planCommandBarInput } from '../../engine/commandbar/commandPlan';
import { importImageFiles } from '../../assets/importer/assetImporter';
import type { MechanicCatalogEntry } from '../../assistant/catalog/mechanicsCatalog';
import {
  analyzeProjectDiagnostics,
  type EngineDiagnostic,
} from '../../assistant/diagnostics/diagnosticAnalyzer';
import {
  duplicateObjectsByIds,
  groupObjectsInFolder,
  moveSiblingOrder,
  removeObjectsByIds,
  reparentObject,
  ungroupFolder,
  updateObjectById,
} from '../../engine/core/sceneGraph';
import type {
  AudioBusSettings,
  CameraState,
  DataTableDef,
  DialogueGraph,
  EditorTool,
  GameMechanic,
  GameObjectData,
  GameObjectType,
  I18nConfig,
  ProjectSaveSlot,
  ProjectVariable,
  SceneData,
  SceneKind,
} from '../../engine/core/types';
import { createGameObject } from '../../engine/objects/factory';
import { extractScriptParamsSchema } from '../../engine/scripting/scriptRuntime';
import { parseUiCanvasDesignFromHtml } from '../../engine/ui/uiCanvasDesignerModel';
import { unpackGlbBlobToSceneObjects } from '../../engine/three3d/glbSceneUnpacker';
import { compileProjectToHtml5Zip } from '../../export/html5/html5Compiler';
import type { Html5CompileOptions } from '../../export/html5/portalSdks';
import { publishProjectToPlayboost } from '../../export/html5/playboostPublisher';
import { exportProjectToZip, triggerBlobDownload } from '../../export/zipExporter';
import {
  canRedo,
  canUndo,
  createHistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from '../../history/historyManager';
import {
  createSceneForProject,
  type CommandBarHistoryEntry,
  type NexusPluginPackage,
  type NexusProject,
  type NexusScriptAsset,
  type PrefabDefinition,
  type ProjectAssetMeta,
  type ProjectFolder,
  type ProjectSettings,
} from '../../project/models/project';
import { runEditorPluginAction } from '../../plugins/pluginSystem';
import { executeMcpToolOnEditor } from '../../mcp/editorMcpExecutor';
import { useAutosave, type SaveStatus } from '../../storage/autosave/useAutosave';
import { nexusStorage } from '../../storage/indexeddb/nexusDb';
import { createId } from '../../utils/id';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { HelpModal } from '../common/HelpModal';
import { BottomDock, type DockTab } from '../dock/BottomDock';
import type { CommandBarDraftSignal } from '../dock/CommandBarPanel';
import { ExportModal } from '../export/ExportModal';
import { InspectorPanel } from '../inspector/InspectorPanel';
import { LeftSidebar } from '../panels/LeftSidebar';
import { PreviewModal } from '../preview/PreviewModal';
import { AnimationStateMachineModal } from '../three3d/AnimationStateMachineModal';
import { ThreeStageViewport } from '../three3d/ThreeStageViewport';
import { VehicleBuilderModal } from '../three3d/VehicleBuilderModal';
import type { VehicleWizardSpec } from '../../engine/three3d/vehiclePrefabs';
import { ProjectSettingsModal, type McpClientSettings } from '../toolbar/ProjectSettingsModal';
import { TopToolbar } from '../toolbar/TopToolbar';
import { applyForgePlanTransactionally, planForgeApplication } from '../../forge/compiler/compileToNexus';
import { ensureProjectForgeDocument } from '../../forge/persistence/forgePackage';
import { ForgeWorkspace } from '../../forge/ui/ForgeWorkspace';
import { BottomStatusBar } from './BottomStatusBar';
import { CanvasViewport } from './CanvasViewport';
import { SceneTabsBar, type CreateSceneOptions } from './SceneTabsBar';

interface EditorWorkspaceProps {
  initialProject: NexusProject;
  initialAssetBlobs: Map<string, Blob>;
  onBackToProjects: () => void;
  onNotify: (type: 'info' | 'success' | 'error', text: string) => void;
}

type RightTab = 'inspector' | 'assistant';

function isEditableTarget(target: EventTarget | null): boolean {
  const active =
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  const candidates = [target as HTMLElement | null, active];
  for (const el of candidates) {
    if (!el || typeof el.tagName !== 'string') continue;
    if (
      el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable ||
      Boolean(el.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]'))
    ) {
      return true;
    }
  }
  return false;
}

export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  initialProject,
  initialAssetBlobs,
  onBackToProjects,
  onNotify,
}) => {
  const [history, setHistory] = useState<HistoryState<NexusProject>>(() =>
    createHistoryState(initialProject)
  );
  // Estado transitorio durante arrastre fluido en el lienzo sin inundar el historial
  const [transientProject, setTransientProject] = useState<NexusProject | null>(null);
  const [assetBlobs, setAssetBlobs] = useState<Map<string, Blob>>(
    () => new Map(initialAssetBlobs)
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [camera, setCamera] = useState<CameraState>({ x: 40, y: 40, zoom: 0.75 });
  const [fitRequestTick, setFitRequestTick] = useState(0);
  const [focusRequestTick, setFocusRequestTick] = useState(0);
  const [pointerCoords, setPointerCoords] = useState<{ x: number; y: number } | null>(null);

  const [rightTab, setRightTab] = useState<RightTab>('inspector');
  const [workspaceView, setWorkspaceView] = useState<'scene' | 'forge'>('scene');
  const [dockOpen, setDockOpen] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>('mechanics');

  const [isDirty, setIsDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(initialProject.updatedAt);

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isVehicleWizardOpen, setIsVehicleWizardOpen] = useState(false);
  const [forgeVehicleTargetNodeId, setForgeVehicleTargetNodeId] = useState<string | null>(null);
  const [forgeAnimTargetNodeId, setForgeAnimTargetNodeId] = useState<string | null>(null);
  const [isCompilingHtml5, setIsCompilingHtml5] = useState(false);
  const [quickCmdText, setQuickCmdText] = useState('');
  const [quickCmdCopied, setQuickCmdCopied] = useState(false);
  const [externalCommandDraft, setExternalCommandDraft] = useState<CommandBarDraftSignal | null>(null);
  const quickCmdInputRef = useRef<HTMLInputElement | null>(null);

  const [localPlugins, setLocalPlugins] = useState<NexusPluginPackage[]>([]);
  const [mcpConfig, setMcpConfig] = useState<McpClientSettings>(() => {
    try {
      const raw = window.localStorage.getItem('nexus_mcp_config_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<McpClientSettings>;
        return {
          enabled: parsed.enabled !== false,
          token: typeof parsed.token === 'string' ? parsed.token : '',
          clientPreset: parsed.clientPreset ?? 'claude',
          customJson: typeof parsed.customJson === 'string' ? parsed.customJson : undefined,
          verifiedAt: typeof parsed.verifiedAt === 'number' ? parsed.verifiedAt : null,
        };
      }
    } catch {
      // Ignorar localStorage bloqueado
    }
    return {
      enabled: true,
      token: '',
      clientPreset: 'claude',
      verifiedAt: null,
    };
  });

  const project = transientProject ?? history.present;
  const activeScene = useMemo(
    () =>
      project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0],
    [project]
  );

  const mergedPlugins = useMemo(() => {
    const byId = new Map<string, NexusPluginPackage>();
    for (const p of localPlugins) byId.set(p.id, p);
    for (const p of project.plugins ?? []) byId.set(p.id, p);
    return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [localPlugins, project.plugins]);

  const selectedObjects = useMemo(() => {
    const set = new Set(selectedIds);
    return activeScene.objects.filter((o) => set.has(o.id));
  }, [activeScene.objects, selectedIds]);

  const diagnostics = useMemo(
    () => analyzeProjectDiagnostics(project, activeScene, project.assets),
    [project, activeScene]
  );

  const quickCmdPlan = useMemo(
    () =>
      quickCmdText.trim().length > 0
        ? planCommandBarInput(project, activeScene.id, selectedIds, quickCmdText)
        : null,
    [project, activeScene.id, selectedIds, quickCmdText]
  );

  const stage = useMemo(
    () => ({
      width: project.settings.width,
      height: project.settings.height,
    }),
    [project.settings.width, project.settings.height]
  );

  // Ref para evitar closures obsoletas en atajos de teclado y puente MCP SSE
  const actionsRef = useRef({
    project,
    activeScene,
    selectedIds,
    history,
    isPreviewOpen,
    isExportOpen,
    mergedPlugins,
  });
  actionsRef.current = {
    project,
    activeScene,
    selectedIds,
    history,
    isPreviewOpen,
    isExportOpen,
    mergedPlugins,
  };

  const commitProjectChange = useCallback((nextProject: NexusProject) => {
    setTransientProject(null);
    const nextHist = pushHistory(actionsRef.current.history, nextProject);
    actionsRef.current.history = nextHist;
    actionsRef.current.project = nextProject;
    setHistory(nextHist);
    setIsDirty(true);
    setSaveStatus('dirty');
  }, []);

  const updateActiveSceneCommitted = useCallback(
    (updater: (scene: SceneData) => SceneData) => {
      const current = actionsRef.current.history.present;
      const nextScenes = current.scenes.map((s) =>
        s.id === current.activeSceneId ? updater(s) : s
      );
      commitProjectChange({
        ...current,
        scenes: nextScenes,
      });
    },
    [commitProjectChange]
  );

  // Cargar plugins locales en IndexedDB al montar el editor
  useEffect(() => {
    let alive = true;
    nexusStorage
      .listLocalPlugins()
      .then((list) => {
        if (alive) setLocalPlugins(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Puente en tiempo real entre el editor y el servidor MCP HTTP/SSE (/api/mcp)
  // Seguro en modo offline / deploy estático sin backend Node (evita errores en consola)
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.location.protocol === 'file:' ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return;
    }

    const editorId = `ed_${createId('mcp')}`;
    let closed = false;
    let es: EventSource | null = null;
    let heartbeatId = 0;

    const syncConfigAndRegister = async (): Promise<boolean> => {
      try {
        const health = await fetch('/api/health', { cache: 'no-store' });
        const ct = health.headers.get('content-type') || '';
        if (!health.ok || !ct.includes('application/json')) {
          return false;
        }
        await fetch('/api/mcp/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: mcpConfig.enabled,
            token: mcpConfig.token,
            clientPreset: mcpConfig.clientPreset,
          }),
        });
      } catch {
        return false;
      }

      if (!mcpConfig.enabled || closed) return true;
      try {
        const cur = actionsRef.current.history.present;
        const sc = cur.scenes.find((s) => s.id === cur.activeSceneId) ?? cur.scenes[0];
        await fetch('/api/mcp/register-editor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            editorId,
            projectName: cur.name,
            mode: cur.mode ?? '2d',
            activeSceneId: sc.id,
            sceneCount: cur.scenes.length,
            objectCount: sc.objects.length,
            snapshot: {
              id: cur.id,
              name: cur.name,
              mode: cur.mode ?? '2d',
              activeSceneId: sc.id,
              sceneCount: cur.scenes.length,
              objectCount: sc.objects.length,
            },
          }),
        });
      } catch {
        // Reintentado en el siguiente heartbeat si el servidor está disponible
      }
      return true;
    };

    const onMcpToolCall = (evt: MessageEvent) => {
      if (closed || !evt.data) return;
      let payload: { callId?: string; tool?: string; args?: Record<string, unknown> };
      try {
        payload = JSON.parse(evt.data) as typeof payload;
      } catch {
        return;
      }
      if (!payload.callId || !payload.tool) return;

      const cur = actionsRef.current;
      const outcome = executeMcpToolOnEditor({
        tool: payload.tool,
        args: payload.args ?? {},
        project: cur.history.present,
        selectedIds: cur.selectedIds,
        plugins: cur.mergedPlugins,
      });

      if (outcome.ok && outcome.nextProject) {
        commitProjectChange(outcome.nextProject);
      }
      if (outcome.ok && outcome.nextSelectedIds !== undefined) {
        setSelectedIds(outcome.nextSelectedIds);
      }
      if (outcome.ok && outcome.switchToInspector) {
        setRightTab('inspector');
      }

      void fetch('/api/mcp/tool-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callId: payload.callId,
          ok: outcome.ok,
          result: outcome.result,
          error: outcome.error,
        }),
      }).catch(() => {});
    };

    void syncConfigAndRegister().then((backendAlive) => {
      if (!backendAlive || closed || !mcpConfig.enabled) return;
      es = new EventSource(`/api/mcp/events?editorId=${encodeURIComponent(editorId)}`);
      es.addEventListener('mcp_tool_call', onMcpToolCall as EventListener);
      es.onerror = () => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          es?.close();
          es = null;
        }
      };
      heartbeatId = window.setInterval(() => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        void syncConfigAndRegister();
      }, 12000);
    });

    return () => {
      closed = true;
      window.clearInterval(heartbeatId);
      if (es) {
        es.removeEventListener('mcp_tool_call', onMcpToolCall as EventListener);
        es.close();
      }
    };
  }, [mcpConfig.enabled, mcpConfig.token, mcpConfig.clientPreset, commitProjectChange]);

  const handleSaveMcpConfig = useCallback((next: McpClientSettings) => {
    setMcpConfig(next);
    try {
      window.localStorage.setItem('nexus_mcp_config_v1', JSON.stringify(next));
    } catch {
      // Ignorar localStorage restringido
    }
  }, []);

  const handleSavePlugin = useCallback(
    async (plugin: NexusPluginPackage) => {
      const saved = await nexusStorage.saveLocalPlugin(plugin);
      setLocalPlugins((prev) => {
        const filtered = prev.filter((p) => p.id !== saved.id);
        return [saved, ...filtered];
      });
      const current = actionsRef.current.history.present;
      const prevProjPlugins = current.plugins ?? [];
      commitProjectChange({
        ...current,
        plugins: [saved, ...prevProjPlugins.filter((p) => p.id !== saved.id)],
      });
    },
    [commitProjectChange]
  );

  const handleTogglePlugin = useCallback(
    async (pluginId: string, enabled: boolean) => {
      const target = actionsRef.current.mergedPlugins.find((p) => p.id === pluginId);
      if (!target) return;
      await handleSavePlugin({ ...target, enabled, updatedAt: Date.now() });
      onNotify('info', `Plugin "${target.name}" ${enabled ? 'activado' : 'desactivado'}.`);
    },
    [handleSavePlugin, onNotify]
  );

  const handleDeletePlugin = useCallback(
    async (pluginId: string) => {
      await nexusStorage.deleteLocalPlugin(pluginId).catch(() => {});
      setLocalPlugins((prev) => prev.filter((p) => p.id !== pluginId));
      const current = actionsRef.current.history.present;
      commitProjectChange({
        ...current,
        plugins: (current.plugins ?? []).filter((p) => p.id !== pluginId),
      });
      onNotify('info', 'Plugin eliminado.');
    },
    [commitProjectChange, onNotify]
  );

  const handleRunPluginTool = useCallback(
    (plugin: NexusPluginPackage, toolId: string) => {
      const cur = actionsRef.current;
      const exec = runEditorPluginAction(
        cur.history.present,
        cur.activeScene.id,
        cur.selectedIds,
        plugin,
        { kind: 'tool', toolId }
      );
      if (!exec.ok) {
        onNotify('error', exec.error || `Error al ejecutar "${plugin.name}".`);
        return;
      }
      commitProjectChange(exec.nextProject);
      setSelectedIds(exec.nextSelectedIds);
      const lastNote = exec.notifications[exec.notifications.length - 1];
      onNotify(
        lastNote?.type ?? 'success',
        lastNote?.text ?? `Herramienta de "${plugin.name}" ejecutada.`
      );
    },
    [commitProjectChange, onNotify]
  );

  const handleManualSave = useCallback(async () => {
    const current = actionsRef.current.project;
    setSaveStatus('saving');
    try {
      const saved = await nexusStorage.saveProject(current);
      setIsDirty(false);
      setSaveStatus('saved');
      setLastSavedAt(saved.updatedAt);
      onNotify('success', 'Proyecto guardado localmente en IndexedDB.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido al guardar.';
      setSaveStatus('error');
      onNotify('error', `No se pudo guardar el proyecto: ${msg}`);
    }
  }, [onNotify]);

  const handleAutosaveStatus = useCallback(
    (status: SaveStatus, savedAt?: number, errorMsg?: string) => {
      setSaveStatus(status);
      if (status === 'saved') {
        setIsDirty(false);
        if (savedAt) setLastSavedAt(savedAt);
      } else if (status === 'error' && errorMsg) {
        onNotify('error', `Error en autoguardado: ${errorMsg}`);
      }
    },
    [onNotify]
  );

  useAutosave(
    history.present,
    isDirty,
    !transientProject && !isPreviewOpen,
    handleAutosaveStatus
  );

  // Guardar inmediatamente si se cierra o recarga la pestaña con cambios pendientes
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;
  useEffect(() => {
    const flushUnsaved = () => {
      if (!dirtyRef.current) return;
      const toPersist = actionsRef.current.history.present;
      void nexusStorage
        .saveProject(toPersist)
        .then((saved) => {
          dirtyRef.current = false;
          setIsDirty(false);
          setSaveStatus('saved');
          setLastSavedAt(saved.updatedAt);
        })
        .catch(() => {
          // Silencioso al cerrar la página para no bloquear la salida
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushUnsaved();
      }
    };

    window.addEventListener('pagehide', flushUnsaved);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushUnsaved);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleUndo = useCallback(() => {
    setTransientProject(null);
    setHistory((prev) => {
      if (!canUndo(prev)) return prev;
      const next = undoHistory(prev);
      const restoredScene =
        next.present.scenes.find((s) => s.id === next.present.activeSceneId) ??
        next.present.scenes[0];
      const validIds = new Set(restoredScene.objects.map((o) => o.id));
      setSelectedIds((sel) => sel.filter((id) => validIds.has(id)));
      setIsDirty(true);
      setSaveStatus('dirty');
      return next;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setTransientProject(null);
    setHistory((prev) => {
      if (!canRedo(prev)) return prev;
      const next = redoHistory(prev);
      const restoredScene =
        next.present.scenes.find((s) => s.id === next.present.activeSceneId) ??
        next.present.scenes[0];
      const validIds = new Set(restoredScene.objects.map((o) => o.id));
      setSelectedIds((sel) => sel.filter((id) => validIds.has(id)));
      setIsDirty(true);
      setSaveStatus('dirty');
      return next;
    });
  }, []);

  const handleCreateObject = useCallback(
    (type: GameObjectType) => {
      const { activeScene: scene, project: proj } = actionsRef.current;
      const firstImg = proj.assets.find((a) => (a.kind ?? 'image') === 'image');
      const firstGlb = proj.assets.find((a) => a.kind === 'model3d');
      const defaultAssetId = type === 'sprite' && firstImg ? firstImg.id : null;
      const assetMeta = defaultAssetId ? firstImg : undefined;

      const created = createGameObject(type, scene.objects, {
        x: Math.round(proj.settings.width / 2),
        y: Math.round(proj.settings.height / 2),
        width: assetMeta?.width,
        height: assetMeta?.height,
        assetId: defaultAssetId,
      });

      if (type === 'mesh_3d' && created.mesh3d && firstGlb && !created.mesh3d.glbAssetId) {
        // Solo asigna GLB si no se eligió una forma modular explícita; el creador estándar crea una caja lista.
      }

      updateActiveSceneCommitted((s) => ({
        ...s,
        objects: [...s.objects, created],
      }));
      setSelectedIds([created.id]);
    },
    [updateActiveSceneCommitted]
  );

  const handleDuplicateSelected = useCallback(
    (explicitId?: string) => {
      const { activeScene: scene, selectedIds: sel } = actionsRef.current;
      const targetIds = explicitId ? [explicitId] : sel;
      if (targetIds.length === 0) return;

      const { objects: nextObjects, duplicatedIds } = duplicateObjectsByIds(
        scene.objects,
        targetIds
      );
      if (duplicatedIds.length === 0) return;

      updateActiveSceneCommitted((s) => ({ ...s, objects: nextObjects }));
      setSelectedIds(duplicatedIds);
    },
    [updateActiveSceneCommitted]
  );

  const handleDeleteSelected = useCallback(
    (explicitId?: string) => {
      const { activeScene: scene, selectedIds: sel } = actionsRef.current;
      const targetIds = explicitId ? [explicitId] : sel;
      if (targetIds.length === 0) return;

      const nextObjects = removeObjectsByIds(scene.objects, targetIds);
      const remainingSet = new Set(nextObjects.map((o) => o.id));
      updateActiveSceneCommitted((s) => ({ ...s, objects: nextObjects }));
      setSelectedIds((prev) => prev.filter((id) => remainingSet.has(id)));
    },
    [updateActiveSceneCommitted]
  );

  const handleSelectAll = useCallback(() => {
    const ids = actionsRef.current.activeScene.objects.map((o) => o.id);
    setSelectedIds(ids);
  }, []);

  const handleGroupSelectedObjects = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      let newFolderId: string | null = null;
      updateActiveSceneCommitted((s) => {
        const res = groupObjectsInFolder(s.objects, ids, 'Carpeta');
        newFolderId = res.folderId;
        return { ...s, objects: res.objects };
      });
      if (newFolderId) setSelectedIds([newFolderId]);
    },
    [updateActiveSceneCommitted]
  );

  const handleUngroupSelectedFolder = useCallback(
    (folderId: string) => {
      updateActiveSceneCommitted((s) => ({
        ...s,
        objects: ungroupFolder(s.objects, folderId),
      }));
    },
    [updateActiveSceneCommitted]
  );

  // Atajos globales del editor (deshabilitados al escribir en inputs, salvo Ctrl+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (actionsRef.current.isPreviewOpen || actionsRef.current.isExportOpen) return;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        quickCmdInputRef.current?.focus();
        quickCmdInputRef.current?.select();
        return;
      }

      if (isEditableTarget(e.target)) return;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleManualSave();
        return;
      }

      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }

      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        const sel = actionsRef.current.selectedIds;
        if (e.shiftKey && sel.length === 1) {
          const folder = actionsRef.current.activeScene.objects.find((o) => o.id === sel[0]);
          if (folder?.type === 'container') {
            handleUngroupSelectedFolder(folder.id);
          }
        } else if (sel.length >= 1) {
          handleGroupSelectedObjects(sel);
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (actionsRef.current.selectedIds.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (!mod) {
        const lower = e.key.toLowerCase();
        if (lower === 'v') setActiveTool('select');
        else if (lower === 'w') setActiveTool('move');
        else if (lower === 's') setActiveTool('scale');
        else if (lower === 'e') setActiveTool('rotate');
        else if (lower === 'h') setActiveTool('pan');
        else if (lower === 'b' && (actionsRef.current.project.mode ?? '2d') !== '3d') {
          setActiveTool('tilebrush');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleManualSave,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleSelectAll,
    handleGroupSelectedObjects,
    handleUngroupSelectedFolder,
  ]);

  // Gestión de recursos (importar imágenes/audio, añadir sprite, eliminar, limpiar)
  const handleImportFiles = useCallback(
    async (files: File[]): Promise<ProjectAssetMeta[]> => {
      const { imported, errors } = await importImageFiles(files);
      if (errors.length > 0) {
        onNotify('error', errors.join('\n'));
      }
      if (imported.length === 0) return [];

      const currentProj = actionsRef.current.history.present;
      try {
        for (const item of imported) {
          await nexusStorage.saveAssetBlob(
            currentProj.id,
            item.meta.id,
            item.blob,
            item.meta.mimeType
          );
        }

        setAssetBlobs((prev) => {
          const next = new Map(prev);
          for (const item of imported) {
            next.set(item.meta.id, item.blob);
          }
          return next;
        });

        const nextProject: NexusProject = {
          ...currentProj,
          assets: [...currentProj.assets, ...imported.map((i) => i.meta)],
        };
        commitProjectChange(nextProject);
        await nexusStorage.saveProject(nextProject);
        setIsDirty(false);
        setSaveStatus('saved');

        onNotify(
          'success',
          `${imported.length} ${imported.length === 1 ? 'recurso importado' : 'recursos importados'} correctamente.`
        );
        return imported.map((i) => i.meta);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al guardar recursos';
        onNotify('error', msg);
        return [];
      }
    },
    [commitProjectChange, onNotify]
  );

  const handleUnpackGlbAssetToScene = useCallback(
    async (assetId: string) => {
      const currentProj = actionsRef.current.history.present;
      const asset = currentProj.assets.find((a) => a.id === assetId);
      const blob = assetBlobs.get(assetId);
      if (!asset || !blob) {
        onNotify('error', 'No se encontró el archivo GLB/GLTF en memoria para desplegar.');
        return;
      }
      const scene =
        currentProj.scenes.find((s) => s.id === currentProj.activeSceneId) ??
        currentProj.scenes[0];
      if (!scene) return;
      try {
        const res = await unpackGlbBlobToSceneObjects(
          blob,
          asset.filename || asset.format,
          asset.id,
          asset.name,
          scene.objects
        );
        if (res.createdObjects.length === 0) {
          onNotify('info', `"${asset.name}" no contiene nodos desplegables.`);
          return;
        }
        updateActiveSceneCommitted((s) => ({
          ...s,
          objects: [...s.objects, ...res.createdObjects],
        }));
        if (res.rootId) setSelectedIds([res.rootId]);
        onNotify(
          'success',
          `Escena GLB "${asset.name}" desplegada: ${res.stats.totalObjects} nodos (${res.stats.meshes} mallas, ${res.stats.groups} grupos, ${res.stats.lights} luces, ${res.stats.cameras} cámaras).`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al desplegar escena GLB/GLTF';
        onNotify('error', msg);
      }
    },
    [assetBlobs, onNotify, updateActiveSceneCommitted]
  );

  const handleImportAndUnpackGlbFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const assetFiles = files.filter((f) => !/\.bin$/i.test(f.name));
      const { imported, errors } = await importImageFiles(assetFiles);
      if (errors.length > 0) {
        onNotify('error', errors.join('\n'));
      }
      if (imported.length === 0) return;

      const currentProj = actionsRef.current.history.present;
      const activeSc =
        currentProj.scenes.find((s) => s.id === currentProj.activeSceneId) ??
        currentProj.scenes[0];

      try {
        for (const item of imported) {
          await nexusStorage.saveAssetBlob(
            currentProj.id,
            item.meta.id,
            item.blob,
            item.meta.mimeType
          );
        }

        setAssetBlobs((prev) => {
          const next = new Map(prev);
          for (const item of imported) {
            next.set(item.meta.id, item.blob);
          }
          return next;
        });

        const modelItems = imported.filter(
          (i) =>
            i.meta.kind === 'model3d' &&
            (i.meta.format === 'glb' || i.meta.format === 'gltf')
        );

        let cumulativeObjects = [...(activeSc?.objects ?? [])];
        const unpackedRootIds: string[] = [];
        let totalUnpacked = 0;

        for (const mItem of modelItems) {
          const res = await unpackGlbBlobToSceneObjects(
            mItem.blob,
            mItem.meta.filename || mItem.meta.format,
            mItem.meta.id,
            mItem.meta.name,
            cumulativeObjects,
            files
          );
          if (res.createdObjects.length > 0) {
            cumulativeObjects = [...cumulativeObjects, ...res.createdObjects];
            totalUnpacked += res.createdObjects.length;
            if (res.rootId) unpackedRootIds.push(res.rootId);
          }
        }

        const nextScenes = activeSc
          ? currentProj.scenes.map((s) =>
              s.id === activeSc.id ? { ...s, objects: cumulativeObjects } : s
            )
          : currentProj.scenes;

        const nextProject: NexusProject = {
          ...currentProj,
          assets: [...currentProj.assets, ...imported.map((i) => i.meta)],
          scenes: nextScenes,
        };
        commitProjectChange(nextProject);
        await nexusStorage.saveProject(nextProject);
        setIsDirty(false);
        setSaveStatus('saved');

        if (unpackedRootIds.length > 0) {
          setSelectedIds([unpackedRootIds[0]]);
        }
        onNotify(
          'success',
          totalUnpacked > 0
            ? `${modelItems.length} modelo(s) importado(s) y desplegado(s) (${totalUnpacked} nodos en escena).`
            : `${imported.length} recurso(s) importado(s).`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al importar y desplegar GLB';
        onNotify('error', msg);
      }
    },
    [commitProjectChange, onNotify]
  );

  const handleCreateGeneratedAsset = useCallback(
    async (meta: ProjectAssetMeta, blob: Blob) => {
      const targetProjId = actionsRef.current.history.present.id;
      try {
        await nexusStorage.saveAssetBlob(targetProjId, meta.id, blob, meta.mimeType);
        setAssetBlobs((prev) => {
          const next = new Map(prev);
          next.set(meta.id, blob);
          return next;
        });
        const latestProj = actionsRef.current.history.present;
        const nextProject: NexusProject = {
          ...latestProj,
          assets: [...latestProj.assets.filter((a) => a.id !== meta.id), meta],
        };
        commitProjectChange(nextProject);
        await nexusStorage.saveProject(nextProject);
        setIsDirty(false);
        setSaveStatus('saved');
        const kindLabel = meta.kind === 'audio' ? 'Audio' : meta.kind === 'image' ? 'Textura' : 'Recurso';
        onNotify('success', `${kindLabel} "${meta.filename}" generado y guardado en Recursos.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al guardar el archivo generado';
        onNotify('error', msg);
      }
    },
    [commitProjectChange, onNotify]
  );

  const handleAddSpriteAt = useCallback(
    (assetId: string, stageX?: number, stageY?: number) => {
      const currentProj = actionsRef.current.history.present;
      const scene =
        currentProj.scenes.find((s) => s.id === currentProj.activeSceneId) ??
        currentProj.scenes[0];
      const asset = currentProj.assets.find((a) => a.id === assetId);
      if (!asset || asset.kind === 'audio') return;

      if (asset.kind === 'model3d') {
        const modelObj = createGameObject('mesh_3d', scene.objects, {
          name: asset.name,
        });
        modelObj.mesh3d = {
          shape: 'glb',
          color: '#ffffff',
          metalness: 0.1,
          roughness: 0.7,
          castShadow: true,
          receiveShadow: true,
          glbAssetId: asset.id,
        };
        modelObj.transform3d = {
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
        updateActiveSceneCommitted((s) => ({
          ...s,
          objects: [...s.objects, modelObj],
        }));
        setSelectedIds([modelObj.id]);
        return;
      }

      const sprite = createGameObject('sprite', scene.objects, {
        name: asset.name,
        x: stageX ?? Math.round(currentProj.settings.width / 2),
        y: stageY ?? Math.round(currentProj.settings.height / 2),
        width: asset.width,
        height: asset.height,
        assetId: asset.id,
      });

      updateActiveSceneCommitted((s) => ({
        ...s,
        objects: [...s.objects, sprite],
      }));
      setSelectedIds([sprite.id]);
    },
    [updateActiveSceneCommitted]
  );

  const handleAssignAssetToSelected = useCallback(
    (assetId: string) => {
      const currentProj = actionsRef.current.history.present;
      const asset = currentProj.assets.find((a) => a.id === assetId);
      if (!asset || selectedIds.length !== 1) return;
      const targetId = selectedIds[0];

      updateActiveSceneCommitted((s) => ({
        ...s,
        objects: updateObjectById(s.objects, targetId, (prev) => {
          if (asset.kind === 'model3d') {
            if (prev.type === 'mesh_3d') {
              return {
                ...prev,
                mesh3d: {
                  ...(prev.mesh3d ?? {
                    shape: 'glb',
                    color: '#ffffff',
                    metalness: 0.15,
                    roughness: 0.65,
                    castShadow: true,
                    receiveShadow: true,
                  }),
                  shape: 'glb',
                  glbAssetId: asset.id,
                  clipNames: undefined,
                },
              };
            }
            if (prev.type === 'container' || prev.type === 'sprite') {
              const had2dPlayer = prev.components.some(
                (c) => c.enabled && (c.type === 'player_platformer' || c.type === 'player_topdown')
              );
              const has3dPlayer = prev.components.some((c) => c.type === 'player_3d');
              const nextComponents =
                had2dPlayer && !has3dPlayer
                  ? [
                      ...prev.components,
                      {
                        id: createId('cmp'),
                        type: 'player_3d',
                        enabled: true,
                        config: { speed: 6.5, jumpForce: 8.5, jumpSoundAssetId: '' },
                      },
                    ]
                  : prev.components;
              const isMovable =
                nextComponents.some(
                  (c) =>
                    c.enabled &&
                    (c.type === 'player_3d' ||
                      c.type === 'chase_player' ||
                      c.type === 'ai.enemy_chaser')
                ) || Boolean(prev.aiAgent?.enabled);
              return {
                ...prev,
                type: 'mesh_3d',
                transform3d: prev.transform3d ?? {
                  x: 0,
                  y: 0.5,
                  z: 0,
                  rx: 0,
                  ry: 0,
                  rz: 0,
                  sx: 1,
                  sy: 1,
                  sz: 1,
                },
                mesh3d: {
                  shape: 'glb',
                  color: '#ffffff',
                  metalness: 0.15,
                  roughness: 0.65,
                  castShadow: true,
                  receiveShadow: true,
                  glbAssetId: asset.id,
                },
                physics3d: prev.physics3d ?? {
                  enabled: true,
                  bodyType: isMovable && !prev.parentId ? 'dynamic' : 'static',
                  shape: has3dPlayer || had2dPlayer ? 'capsule' : 'box',
                  mass: 1,
                  gravityScale: 1,
                  restitution: 0.1,
                  friction: 0.6,
                },
                components: nextComponents,
              };
            }
          }
          if ((asset.kind ?? 'image') === 'image') {
            if (prev.type === 'sprite' && prev.sprite) {
              return {
                ...prev,
                sprite: { ...prev.sprite, assetId: asset.id },
              };
            }
            if (prev.type === 'mesh_3d' && prev.mesh3d) {
              return {
                ...prev,
                mesh3d: { ...prev.mesh3d, textureAssetId: asset.id },
              };
            }
          }
          return prev;
        }),
      }));
      onNotify(
        'success',
        `Recurso "${asset.name}" asignado manteniendo posición, jerarquía y mecánicas.`
      );
    },
    [selectedIds, updateActiveSceneCommitted, onNotify]
  );

  const handleDeleteAsset = useCallback(
    async (assetId: string) => {
      const currentProj = actionsRef.current.history.present;
      await nexusStorage.deleteAssetBlob(currentProj.id, assetId);
      setAssetBlobs((prev) => {
        const next = new Map(prev);
        next.delete(assetId);
        return next;
      });
      commitProjectChange({
        ...currentProj,
        assets: currentProj.assets.filter((a) => a.id !== assetId),
      });
    },
    [commitProjectChange]
  );

  const handlePurgeUnusedAssets = useCallback(
    async (unusedIds: string[]) => {
      if (unusedIds.length === 0) return;
      const currentProj = actionsRef.current.history.present;
      for (const id of unusedIds) {
        await nexusStorage.deleteAssetBlob(currentProj.id, id);
      }
      const removeSet = new Set(unusedIds);
      setAssetBlobs((prev) => {
        const next = new Map(prev);
        unusedIds.forEach((id) => next.delete(id));
        return next;
      });
      commitProjectChange({
        ...currentProj,
        assets: currentProj.assets.filter((a) => !removeSet.has(a.id)),
      });
      onNotify('info', `Se eliminaron ${unusedIds.length} recursos sin uso.`);
    },
    [commitProjectChange, onNotify]
  );

  const handleApplyCatalogEntry = useCallback(
    (entry: MechanicCatalogEntry, targetObjectId: string | null) => {
      const currentProj = actionsRef.current.history.present;
      const scene =
        currentProj.scenes.find((s) => s.id === currentProj.activeSceneId) ??
        currentProj.scenes[0];
      const targetObj = targetObjectId
        ? scene.objects.find((o) => o.id === targetObjectId) ?? null
        : selectedObjects[0] ?? null;

      const patch = entry.buildApplyPatch(
        targetObj,
        scene,
        currentProj.variables ?? []
      );
      if (!patch) {
        onNotify(
          'info',
          'Selecciona primero un objeto compatible en el escenario para aplicar esta mecánica.'
        );
        return;
      }

      const nextScenes = currentProj.scenes.map((s) => {
        if (s.id !== scene.id) return s;
        return {
          ...s,
          objects: patch.updatedObject
            ? s.objects.map((o) =>
                o.id === patch.updatedObject!.id ? patch.updatedObject! : o
              )
            : s.objects,
          mechanics: patch.addedMechanic
            ? [...(s.mechanics ?? []), patch.addedMechanic]
            : s.mechanics,
        };
      });

      const nextVariables = patch.addedVariable
        ? [...(currentProj.variables ?? []), patch.addedVariable]
        : currentProj.variables;

      commitProjectChange({
        ...currentProj,
        scenes: nextScenes,
        variables: nextVariables,
      });

      if (patch.addedMechanic) {
        setDockOpen(true);
        setDockTab('mechanics');
      }
      onNotify('success', patch.summary);
    },
    [commitProjectChange, onNotify, selectedObjects]
  );

  const handleApplyDiagnosticFix = useCallback(
    (diag: EngineDiagnostic) => {
      if (!diag.fix) return;
      const currentProj = actionsRef.current.history.present;
      const fixedProj = diag.fix.apply(currentProj);
      commitProjectChange(fixedProj);
      onNotify('success', `Corrección aplicada: ${diag.fix.label}`);
    },
    [commitProjectChange, onNotify]
  );

  const handleExportZip = useCallback(async () => {
    try {
      const { blob, filename } = await exportProjectToZip(
        actionsRef.current.project,
        assetBlobs
      );
      triggerBlobDownload(blob, filename);
      onNotify('success', `Proyecto editable exportado como "${filename}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo exportar el ZIP.';
      onNotify('error', msg);
    }
  }, [assetBlobs, onNotify]);

  const handleCompileHtml5 = useCallback(
    async (options: Html5CompileOptions) => {
      setIsCompilingHtml5(true);
      try {
        const compiled = await compileProjectToHtml5Zip(
          actionsRef.current.project,
          assetBlobs,
          options
        );
        triggerBlobDownload(compiled.blob, compiled.filename);
        onNotify(
          'success',
          `Juego HTML5 compilado y descargado (${compiled.filename}) con ${compiled.filesIncluded.length} archivos.`
        );
        setIsExportOpen(false);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo compilar el paquete HTML5.';
        onNotify('error', msg);
      } finally {
        setIsCompilingHtml5(false);
      }
    },
    [assetBlobs, onNotify]
  );

  const handlePublishPlayboost = useCallback(
    async (options: Html5CompileOptions) => {
      setIsCompilingHtml5(true);
      try {
        const res = await publishProjectToPlayboost(
          actionsRef.current.project,
          assetBlobs,
          options
        );
        onNotify('success', res.message);
        setIsExportOpen(false);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo publicar el paquete en Playboost.';
        onNotify('error', msg);
      } finally {
        setIsCompilingHtml5(false);
      }
    },
    [assetBlobs, onNotify]
  );

  const handleSaveProjectSettings = useCallback(
    (name: string, settings: ProjectSettings) => {
      const current = actionsRef.current.history.present;
      const nextScenes = current.scenes.map((s) =>
        s.id === current.activeSceneId
          ? { ...s, backgroundColor: settings.backgroundColor }
          : s
      );
      commitProjectChange({
        ...current,
        name,
        settings,
        scenes: nextScenes,
      });
      setFitRequestTick((t) => t + 1);
    },
    [commitProjectChange]
  );

  // Gestión multi-escena (crear, cambiar, duplicar, eliminar, marcar inicial)
  const handleSelectScene = useCallback(
    (sceneId: string) => {
      const current = actionsRef.current.history.present;
      setSelectedIds([]);
      setRightTab('inspector');
      if (current.activeSceneId === sceneId) return;
      commitProjectChange({ ...current, activeSceneId: sceneId });
    },
    [commitProjectChange]
  );

  const handleCreateScene = useCallback(
    (name: string, kind: SceneKind, options?: CreateSceneOptions) => {
      const current = actionsRef.current.history.present;
      const newScene = createSceneForProject({
        id: createId('scene'),
        name,
        kind,
        backgroundColor: current.settings.backgroundColor,
        mode: current.mode ?? '2d',
        sceneContext: options?.sceneContext,
        existingScenes: current.scenes,
      });
      commitProjectChange({
        ...current,
        activeSceneId: newScene.id,
        initialSceneId: options?.makeInitial ? newScene.id : current.initialSceneId,
        scenes: [...current.scenes, newScene],
      });
      setSelectedIds([]);
      onNotify('success', `Escena "${newScene.name}" creada.`);
    },
    [commitProjectChange, onNotify]
  );

  const handleDuplicateScene = useCallback(
    (sceneId: string) => {
      const current = actionsRef.current.history.present;
      const source = current.scenes.find((s) => s.id === sceneId);
      if (!source) return;
      const copy: SceneData = structuredClone(source);
      copy.id = createId('scene');
      copy.name = `${source.name}_copia`;
      commitProjectChange({
        ...current,
        activeSceneId: copy.id,
        scenes: [...current.scenes, copy],
      });
      setSelectedIds([]);
    },
    [commitProjectChange]
  );

  const handleDeleteScene = useCallback(
    (sceneId: string) => {
      const current = actionsRef.current.history.present;
      if (current.scenes.length <= 1) return;
      const remaining = current.scenes.filter((s) => s.id !== sceneId);
      const nextActive =
        current.activeSceneId === sceneId ? remaining[0].id : current.activeSceneId;
      const nextInitial =
        current.initialSceneId === sceneId ? remaining[0].id : current.initialSceneId;
      commitProjectChange({
        ...current,
        activeSceneId: nextActive,
        initialSceneId: nextInitial,
        scenes: remaining,
      });
      setSelectedIds([]);
    },
    [commitProjectChange]
  );

  const handleSetInitialScene = useCallback(
    (sceneId: string) => {
      const current = actionsRef.current.history.present;
      commitProjectChange({ ...current, initialSceneId: sceneId });
      onNotify('success', 'Escena inicial de arranque actualizada.');
    },
    [commitProjectChange, onNotify]
  );

  const handleRenameScene = useCallback(
    (sceneId: string, nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const current = actionsRef.current.history.present;
      const target = current.scenes.find((s) => s.id === sceneId);
      if (!target || target.name === trimmed) return;
      commitProjectChange({
        ...current,
        scenes: current.scenes.map((s) => (s.id === sceneId ? { ...s, name: trimmed } : s)),
      });
    },
    [commitProjectChange]
  );

  // Carpetas virtuales y Prefabs reutilizables
  const handleCreateFolder = useCallback(
    (name: string) => {
      const current = actionsRef.current.history.present;
      const newFolder: ProjectFolder = {
        id: createId('fld'),
        name,
        parentId: null,
        category: 'assets',
      };
      commitProjectChange({
        ...current,
        folders: [...(current.folders ?? []), newFolder],
      });
    },
    [commitProjectChange]
  );

  const handleDeleteFolder = useCallback(
    (folderId: string) => {
      const current = actionsRef.current.history.present;
      commitProjectChange({
        ...current,
        folders: (current.folders ?? []).filter((f) => f.id !== folderId),
        assets: current.assets.map((a) =>
          a.folderId === folderId ? { ...a, folderId: null } : a
        ),
      });
    },
    [commitProjectChange]
  );

  const handleMoveAssetToFolder = useCallback(
    (assetId: string, folderId: string | null) => {
      const current = actionsRef.current.history.present;
      commitProjectChange({
        ...current,
        assets: current.assets.map((a) =>
          a.id === assetId ? { ...a, folderId } : a
        ),
      });
    },
    [commitProjectChange]
  );

  const handleCreatePrefabFromObject = useCallback(
    (objectId: string) => {
      const current = actionsRef.current.history.present;
      const scene =
        current.scenes.find((s) => s.id === current.activeSceneId) ?? current.scenes[0];
      const root = scene.objects.find((o) => o.id === objectId);
      if (!root) return;

      const collectTree = (parentId: string, out: GameObjectData[]) => {
        for (const candidate of scene.objects) {
          if (candidate.parentId === parentId) {
            out.push(structuredClone(candidate));
            collectTree(candidate.id, out);
          }
        }
      };
      const subtree: GameObjectData[] = [structuredClone(root)];
      collectTree(root.id, subtree);

      const pf: PrefabDefinition = {
        id: createId('prefab'),
        name: root.name,
        rootObjectId: root.id,
        objects: subtree,
        createdAt: Date.now(),
      };
      commitProjectChange({
        ...current,
        prefabs: [...(current.prefabs ?? []), pf],
      });
      onNotify('success', `Prefab "${root.name}" guardado en Recursos.`);
    },
    [commitProjectChange, onNotify]
  );

  const handleInstantiatePrefab = useCallback(
    (prefabId: string) => {
      const current = actionsRef.current.history.present;
      const pf = (current.prefabs ?? []).find((p) => p.id === prefabId);
      if (!pf || pf.objects.length === 0) return;

      const idMap = new Map<string, string>();
      for (const o of pf.objects) idMap.set(o.id, createId('obj'));

      const spawned = pf.objects.map((src) => {
        const clone = structuredClone(src);
        clone.id = idMap.get(src.id)!;
        clone.prefabId = pf.id;
        if (clone.parentId && idMap.has(clone.parentId)) {
          clone.parentId = idMap.get(clone.parentId)!;
        } else if (src.id === pf.rootObjectId) {
          clone.parentId = null;
          clone.transform.x = Math.round(current.settings.width / 2);
          clone.transform.y = Math.round(current.settings.height / 2);
        }
        return clone;
      });

      updateActiveSceneCommitted((s) => ({
        ...s,
        objects: [...s.objects, ...spawned],
      }));
      const rootNewId = idMap.get(pf.rootObjectId);
      if (rootNewId) setSelectedIds([rootNewId]);
    },
    [updateActiveSceneCommitted]
  );

  const handleDeletePrefab = useCallback(
    (prefabId: string) => {
      const current = actionsRef.current.history.present;
      commitProjectChange({
        ...current,
        prefabs: (current.prefabs ?? []).filter((p) => p.id !== prefabId),
      });
    },
    [commitProjectChange]
  );

  return (
    <div className="flex h-full w-full flex-col bg-[#141416] text-zinc-100">
      <TopToolbar
        projectName={project.name}
        activeTool={activeTool}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        isPreviewOpen={isPreviewOpen}
        isDirty={isDirty}
        onBackToProjects={async () => {
          if (isDirty) {
            try {
              await nexusStorage.saveProject(history.present);
            } catch {
              // Permitir volver siempre al gestor incluso si el proyecto actual falla al guardar
            }
          }
          onBackToProjects();
        }}
        onSelectTool={setActiveTool}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={() => void handleManualSave()}
        onStartPreview={() => setIsPreviewOpen(true)}
        onStopPreview={() => setIsPreviewOpen(false)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onExportZip={() => setIsExportOpen(true)}
        onFitToStage={() => setFitRequestTick((t) => t + 1)}
        onOpenHelp={() => setIsHelpOpen(true)}
        workspaceView={workspaceView}
        onChangeWorkspaceView={setWorkspaceView}
      />

      {workspaceView === 'forge' ? (
        <ForgeWorkspace
          project={project}
          onCommitProject={commitProjectChange}
          onOpenRealPreview={(nextProject) => {
            commitProjectChange(nextProject);
            setIsPreviewOpen(true);
          }}
          onOpenVehicleBuilderForNode={(nodeId) => {
            setForgeVehicleTargetNodeId(nodeId);
            setIsVehicleWizardOpen(true);
          }}
          onOpenAnimFsmForNode={(nodeId) => {
            setForgeAnimTargetNodeId(nodeId);
          }}
          onBackToScene={() => setWorkspaceView('scene')}
          onOpenNativeMechanics={() => {
            setWorkspaceView('scene');
            setDockTab('mechanics');
            setDockOpen(true);
          }}
          onNotify={onNotify}
        />
      ) : (
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftSidebar
          projectMode={project.mode ?? '2d'}
          objects={activeScene.objects}
          selectedIds={selectedIds}
          assets={project.assets}
          assetBlobs={assetBlobs}
          scenes={project.scenes}
          folders={project.folders}
          prefabs={project.prefabs}
          onSelectObjects={setSelectedIds}
          onCreateObject={handleCreateObject}
          onRenameObject={(id, name) =>
            updateActiveSceneCommitted((s) => ({
              ...s,
              objects: updateObjectById(s.objects, id, (o) => ({ ...o, name })),
            }))
          }
          onToggleVisible={(id) =>
            updateActiveSceneCommitted((s) => ({
              ...s,
              objects: updateObjectById(s.objects, id, (o) => ({
                ...o,
                visible: !o.visible,
              })),
            }))
          }
          onToggleLocked={(id) =>
            updateActiveSceneCommitted((s) => ({
              ...s,
              objects: updateObjectById(s.objects, id, (o) => ({
                ...o,
                locked: !o.locked,
              })),
            }))
          }
          onDuplicateObject={(id) => handleDuplicateSelected(id)}
          onDeleteObject={(id) => handleDeleteSelected(id)}
          onMoveOrder={(id, dir) =>
            updateActiveSceneCommitted((s) => ({
              ...s,
              objects: moveSiblingOrder(s.objects, id, dir),
            }))
          }
          onReparent={(id, newParentId) =>
            updateActiveSceneCommitted((s) => ({
              ...s,
              objects: reparentObject(s.objects, id, newParentId, {
                preserveWorldTransform: true,
                allowAnyParent: true,
              }),
            }))
          }
          onGroupSelected={handleGroupSelectedObjects}
          onUngroupFolder={handleUngroupSelectedFolder}
          onCreatePrefabFromObject={handleCreatePrefabFromObject}
          onImportFiles={(files) => void handleImportFiles(files)}
          onAddSpriteFromAsset={(assetId) => handleAddSpriteAt(assetId)}
          onAssignAssetToSelected={handleAssignAssetToSelected}
          onDeleteAsset={(assetId) => void handleDeleteAsset(assetId)}
          onPurgeUnusedAssets={(ids) => void handlePurgeUnusedAssets(ids)}
          onCreateFolder={handleCreateFolder}
          onDeleteFolder={handleDeleteFolder}
          onMoveAssetToFolder={handleMoveAssetToFolder}
          onInstantiatePrefab={handleInstantiatePrefab}
          onDeletePrefab={handleDeletePrefab}
          onOpenVehicleWizard={() => setIsVehicleWizardOpen(true)}
          onImportAndUnpackGlbFiles={(files) => void handleImportAndUnpackGlbFiles(files)}
          onUnpackAssetToScene={(assetId) => void handleUnpackGlbAssetToScene(assetId)}
          onFocusObject={(id) => {
            setSelectedIds([id]);
            setFocusRequestTick((t) => t + 1);
          }}
        />

        <div className="relative flex min-w-0 flex-1 flex-col">
          <SceneTabsBar
            scenes={project.scenes}
            activeSceneId={activeScene.id}
            initialSceneId={project.initialSceneId}
            onSelectScene={handleSelectScene}
            onCreateScene={handleCreateScene}
            onRenameScene={handleRenameScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onSetInitialScene={handleSetInitialScene}
          />
          <div className="relative z-0 flex min-h-0 flex-1 overflow-hidden">
            {(project.mode ?? '2d') === '3d' ? (
              <ThreeStageViewport
                scene={activeScene}
                stage={stage}
                selectedIds={selectedIds}
                activeTool={activeTool}
                assetBlobs={assetBlobs}
                fitRequestTick={fitRequestTick}
                focusRequestTick={focusRequestTick}
                scripts={project.scripts ?? []}
                variables={project.variables ?? []}
                dataTables={project.dataTables ?? []}
                i18n={project.i18n}
                onSelectTool={setActiveTool}
                onSelectObjects={setSelectedIds}
                onPreviewObjectsChange={(nextObjects: GameObjectData[]) => {
                  const base = history.present;
                  setTransientProject({
                    ...base,
                    scenes: base.scenes.map((s) =>
                      s.id === base.activeSceneId ? { ...s, objects: nextObjects } : s
                    ),
                  });
                }}
                onCommitObjectsChange={(finalObjects: GameObjectData[]) => {
                  updateActiveSceneCommitted((s) => ({
                    ...s,
                    objects: finalObjects,
                  }));
                }}
                onUpdateScene={updateActiveSceneCommitted}
                onGroupSelected={handleGroupSelectedObjects}
                onUngroupFolder={handleUngroupSelectedFolder}
                onNotify={onNotify}
                paused={isPreviewOpen}
              />
            ) : (
              <CanvasViewport
                scene={activeScene}
                stage={stage}
                backgroundColor={activeScene.backgroundColor || project.settings.backgroundColor}
                selectedIds={selectedIds}
                activeTool={activeTool}
                camera={camera}
                assetBlobs={assetBlobs}
                fitRequestTick={fitRequestTick}
                scripts={project.scripts ?? []}
                variables={project.variables ?? []}
                dataTables={project.dataTables ?? []}
                i18n={project.i18n}
                onCameraChange={setCamera}
                onSelectObjects={setSelectedIds}
                onPreviewObjectsChange={(nextObjects: GameObjectData[]) => {
                  const base = history.present;
                  setTransientProject({
                    ...base,
                    scenes: base.scenes.map((s) =>
                      s.id === base.activeSceneId ? { ...s, objects: nextObjects } : s
                    ),
                  });
                }}
                onCommitObjectsChange={(finalObjects: GameObjectData[]) => {
                  updateActiveSceneCommitted((s) => ({
                    ...s,
                    objects: finalObjects,
                  }));
                }}
                onUpdateScene={updateActiveSceneCommitted}
                onDropAssetAt={(assetId, sx, sy) => handleAddSpriteAt(assetId, sx, sy)}
                onPointerCoordsChange={setPointerCoords}
              />
            )}
          </div>

          {/* Barra Rápida de Comandos estilo Roblox Studio (> Ctrl+K) */}
          <div className="flex h-8 shrink-0 items-center gap-1.5 border-t border-[#2b2b34] bg-[#131318] px-2 text-xs">
            <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-semibold text-cyan-400">
              <Terminal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Comando</span>
              <span>&gt;</span>
            </span>
            <input
              ref={quickCmdInputRef}
              type="text"
              value={quickCmdText}
              onChange={(e) => setQuickCmdText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!quickCmdText.trim()) {
                    setDockTab('commandbar');
                    setDockOpen(true);
                    return;
                  }
                  if (!quickCmdPlan || !quickCmdPlan.valid) {
                    onNotify('error', quickCmdPlan?.errors[0] || 'Comando inválido.');
                    return;
                  }
                  if (quickCmdPlan.requiresDestructiveConfirm) {
                    setExternalCommandDraft({ text: quickCmdText, nonce: Date.now() });
                    setDockTab('commandbar');
                    setDockOpen(true);
                    onNotify('info', 'Confirma el borrado en Comandos 2.0 antes de aplicar.');
                    return;
                  }
                  const res = applyCommandPlan(project, activeScene.id, selectedIds, quickCmdPlan, false);
                  commitProjectChange(res.nextProject);
                  if (res.createdIds.length > 0) setSelectedIds(res.createdIds);
                  setQuickCmdText('');
                  onNotify('success', quickCmdPlan.summary);
                } else if (e.key === 'Escape') {
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              aria-label="Barra rápida de comandos Roblox Studio"
              placeholder='Ej: crear cubo nombre=Torre x=6 y=2 z=-4 | mecanica ... | script ... (Ctrl+K)'
              spellCheck={false}
              className="min-w-0 flex-1 rounded border border-[#2a2a36] bg-[#0e0e12] px-2 py-0.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500 focus:outline-none"
            />
            {quickCmdPlan && (
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  quickCmdPlan.valid
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-red-500/15 text-red-300'
                }`}
              >
                {quickCmdPlan.valid ? `${quickCmdPlan.diffs.length} cambio(s)` : 'Error'}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (!quickCmdText.trim()) {
                  setDockTab('commandbar');
                  setDockOpen(true);
                  return;
                }
                if (!quickCmdPlan || !quickCmdPlan.valid) {
                  onNotify('error', quickCmdPlan?.errors[0] || 'Comando inválido.');
                  return;
                }
                if (quickCmdPlan.requiresDestructiveConfirm) {
                  setExternalCommandDraft({ text: quickCmdText, nonce: Date.now() });
                  setDockTab('commandbar');
                  setDockOpen(true);
                  onNotify('info', 'Confirma el borrado en Comandos 2.0 antes de aplicar.');
                  return;
                }
                const res = applyCommandPlan(project, activeScene.id, selectedIds, quickCmdPlan, false);
                commitProjectChange(res.nextProject);
                if (res.createdIds.length > 0) setSelectedIds(res.createdIds);
                setQuickCmdText('');
                onNotify('success', quickCmdPlan.summary);
              }}
              disabled={Boolean(quickCmdText.trim() && quickCmdPlan && !quickCmdPlan.valid)}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-cyan-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
            >
              <Play className="h-2.5 w-2.5" />
              <span>Ejecutar</span>
            </button>
            <button
              type="button"
              aria-label="Copiar comando rápido"
              disabled={!quickCmdText.trim()}
              onClick={() => {
                if (!quickCmdText.trim()) return;
                void navigator.clipboard?.writeText?.(quickCmdText).catch(() => {});
                setQuickCmdCopied(true);
                setTimeout(() => setQuickCmdCopied(false), 1500);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-[#2f2f3b] bg-[#1a1a22] px-1.5 py-0.5 text-[10px] text-zinc-300 hover:border-cyan-500/60 hover:text-white disabled:opacity-40"
            >
              {quickCmdCopied ? (
                <>
                  <Check className="h-2.5 w-2.5 text-emerald-400" />
                  <span className="text-emerald-300">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-2.5 w-2.5" />
                  <span className="hidden md:inline">Copiar</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (quickCmdText.trim()) {
                  setExternalCommandDraft({ text: quickCmdText, nonce: Date.now() });
                }
                setDockTab('commandbar');
                setDockOpen(true);
              }}
              className="shrink-0 rounded border border-[#2f2f3b] bg-[#1a1a22] px-2 py-0.5 text-[10px] font-medium text-cyan-300 hover:border-cyan-500/60 hover:bg-[#21212b]"
            >
              Recetas / Diff
            </button>
          </div>

          <BottomDock
            open={dockOpen}
            activeTab={dockTab}
            onToggleOpen={() => setDockOpen((o) => !o)}
            onSelectTab={setDockTab}
            externalCommandDraft={externalCommandDraft}
            mechanics={activeScene.mechanics ?? []}
            objects={activeScene.objects}
            selectedObjectId={selectedObjects[0]?.id ?? null}
            selectedObject={selectedObjects[0] ?? null}
            variables={project.variables ?? []}
            audioBuses={project.audioBuses}
            assets={project.assets}
            assetBlobs={assetBlobs}
            diagnostics={diagnostics}
            scenes={project.scenes}
            prefabs={project.prefabs}
            scripts={project.scripts ?? []}
            dialogues={project.dialogues ?? []}
            dataTables={project.dataTables ?? []}
            i18n={project.i18n ?? { defaultLocale: 'es', autoDetectBrowser: true, entries: {} }}
            activeScene={activeScene}
            onUpdateScene={updateActiveSceneCommitted}
            onImportFiles={handleImportFiles}
            onCreateAsset={(meta, blob) => handleCreateGeneratedAsset(meta, blob)}
            onChangeMechanics={(mechanics: GameMechanic[]) =>
              updateActiveSceneCommitted((s) => ({ ...s, mechanics }))
            }
            onChangeVariables={(variables: ProjectVariable[]) =>
              commitProjectChange({ ...history.present, variables })
            }
            onChangeAudioBuses={(audioBuses: AudioBusSettings) =>
              commitProjectChange({ ...history.present, audioBuses })
            }
            onChangeScripts={(scripts: NexusScriptAsset[]) => {
              const ifaceById = new Map(
                scripts.filter((sc) => sc.kind === 'interface').map((sc) => [sc.id, sc])
              );
              const nextScenes = history.present.scenes.map((sc) => {
                let touched = false;
                const nextObjects = sc.objects.map((o) => {
                  if (o.type === 'ui_widget' && o.uiWidget?.scriptId) {
                    const linked = ifaceById.get(o.uiWidget.scriptId);
                    if (
                      linked &&
                      (o.uiWidget.html !== linked.code ||
                        o.uiWidget.css !== (linked.css ?? '') ||
                        o.uiWidget.js !== (linked.js ?? ''))
                    ) {
                      touched = true;
                      return {
                        ...o,
                        uiWidget: {
                          ...o.uiWidget,
                          html: linked.code,
                          css: linked.css ?? '',
                          js: linked.js ?? '',
                        },
                      };
                    }
                  }
                  return o;
                });
                return touched ? { ...sc, objects: nextObjects } : sc;
              });
              commitProjectChange({ ...history.present, scripts, scenes: nextScenes });
            }}
            onChangeDialogues={(dialogues: DialogueGraph[]) =>
              commitProjectChange({ ...history.present, dialogues })
            }
            onChangeDataTables={(dataTables: DataTableDef[]) =>
              commitProjectChange({ ...history.present, dataTables })
            }
            onChangeI18n={(i18n: I18nConfig) =>
              commitProjectChange({ ...history.present, i18n })
            }
            onAttachScriptToScene={(scriptId: string) => {
              updateActiveSceneCommitted((s) => {
                const prev = s.scriptIds ?? [];
                if (prev.includes(scriptId)) return s;
                return { ...s, scriptIds: [...prev, scriptId] };
              });
              onNotify('success', 'Script JS vinculado a la escena actual.');
            }}
            onDetachScriptFromScene={(scriptId: string) => {
              updateActiveSceneCommitted((s) => ({
                ...s,
                scriptIds: (s.scriptIds ?? []).filter((id) => id !== scriptId),
              }));
              onNotify('info', 'Script JS desvinculado de la escena actual.');
            }}
            onAttachScriptToObject={(objectId: string, scriptId: string) => {
              const targetObj = activeScene.objects.find((o) => o.id === objectId);
              const scriptAsset = (project.scripts ?? []).find((sc) => sc.id === scriptId);
              const schema = scriptAsset ? extractScriptParamsSchema(scriptAsset) : [];
              const defaultParams: Record<string, unknown> = {};
              for (const field of schema) defaultParams[field.key] = field.defaultValue;
              updateActiveSceneCommitted((s) => ({
                ...s,
                objects: updateObjectById(s.objects, objectId, (prev) => {
                  const existing = prev.scriptBindings ?? [];
                  if (existing.some((b) => b.scriptId === scriptId)) {
                    return {
                      ...prev,
                      scriptBindings: existing.map((b) =>
                        b.scriptId === scriptId
                          ? { ...b, enabled: true, params: { ...defaultParams, ...(b.params ?? {}) } }
                          : b
                      ),
                    };
                  }
                  return {
                    ...prev,
                    scriptBindings: [
                      ...existing,
                      { id: createId('sb'), scriptId, enabled: true, params: defaultParams },
                    ],
                  };
                }),
              }));
              onNotify('success', `Script JS adjuntado a "${targetObj?.name ?? 'objeto'}".`);
            }}
            onDetachScriptFromObject={(objectId: string, scriptId: string) => {
              const targetObj = activeScene.objects.find((o) => o.id === objectId);
              updateActiveSceneCommitted((s) => ({
                ...s,
                objects: updateObjectById(s.objects, objectId, (prev) => ({
                  ...prev,
                  scriptBindings: (prev.scriptBindings ?? []).filter(
                    (b) => b.scriptId !== scriptId
                  ),
                })),
              }));
              onNotify('info', `Script JS quitado de "${targetObj?.name ?? 'objeto'}".`);
            }}
            onInsertInterfaceIntoScene={(script: NexusScriptAsset) => {
              const existingWidgets = activeScene.objects.filter(
                (o) => o.type === 'ui_widget'
              ).length;
              const visualMeta = parseUiCanvasDesignFromHtml(script.code ?? '');
              const widgetWidth = visualMeta?.canvasWidth ?? 360;
              const widgetHeight = visualMeta?.canvasHeight ?? 210;
              const defaultX =
                existingWidgets === 0 ? 240 : Math.min(stage.width - 210, 960 - ((existingWidgets - 1) % 3) * 44);
              const defaultY =
                existingWidgets === 0 ? 150 : 190 + ((existingWidgets - 1) % 3) * 44;
              const widget = createGameObject('ui_widget', activeScene.objects, {
                name: script.name.replace(/\.(html|js|ui)$/i, '') || 'InterfazUI',
                x: defaultX,
                y: defaultY,
                width: widgetWidth,
                height: widgetHeight,
              });
              widget.uiWidget = {
                scriptId: script.id,
                html: script.code,
                css: script.css ?? '',
                js: script.js ?? '',
                interactive: true,
                visibleAtStart: true,
                fixedToScreen: true,
                zIndex: 25 + existingWidgets,
              };
              updateActiveSceneCommitted((s) => ({
                ...s,
                objects: [...s.objects, widget],
              }));
              setSelectedIds([widget.id]);
              onNotify('success', `Interfaz "${widget.name}" insertada en la escena como elemento seleccionable.`);
            }}
            onUpdateObject={(id, updater) =>
              updateActiveSceneCommitted((s) => ({
                ...s,
                objects: updateObjectById(s.objects, id, updater),
              }))
            }
            onApplyDiagnosticFix={handleApplyDiagnosticFix}
            onSelectObjectById={(id) => setSelectedIds([id])}
            onOpenVehicleWizard={() => setIsVehicleWizardOpen(true)}
            project={project}
            selectedIds={selectedIds}
            plugins={mergedPlugins}
            onCommitCommandResult={(nextProject, createdIds, summary) => {
              commitProjectChange(nextProject);
              if (createdIds.length > 0) setSelectedIds(createdIds);
              onNotify('success', summary);
            }}
            onUpdateCommandHistory={(commandHistory: CommandBarHistoryEntry[]) =>
              commitProjectChange({ ...history.present, commandHistory })
            }
            onChangeSaveSlots={(saveSlots: ProjectSaveSlot[]) =>
              commitProjectChange({ ...history.present, saveSlots })
            }
            onSavePlugin={handleSavePlugin}
            onTogglePlugin={handleTogglePlugin}
            onDeletePlugin={handleDeletePlugin}
            onRunPluginTool={handleRunPluginTool}
            onNotify={onNotify}
          />
        </div>

        {/* Panel derecho con pestañas Inspector / Asistente Local */}
        <aside className="flex h-full w-80 shrink-0 flex-col border-l border-[#2e2e36] bg-[#1a1a1e]">
          <div className="grid grid-cols-2 border-b border-[#2e2e36] bg-[#16161a]" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'inspector'}
              onClick={() => setRightTab('inspector')}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                rightTab === 'inspector'
                  ? 'border-blue-500 bg-[#1a1a1e] text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Inspector</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'assistant'}
              onClick={() => setRightTab('assistant')}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                rightTab === 'assistant'
                  ? 'border-sky-500 bg-[#1a1a1e] text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              <span>
                Asistente{diagnostics.length > 0 ? ` (${diagnostics.length})` : ''}
              </span>
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {rightTab === 'inspector' ? (
              <InspectorPanel
                scene={activeScene}
                scenes={project.scenes}
                selectedObjects={selectedObjects}
                assets={project.assets}
                assetBlobs={assetBlobs}
                prefabs={project.prefabs}
                scripts={project.scripts ?? []}
                variables={project.variables ?? []}
                projectMode={project.mode ?? '2d'}
                onUpdateObject={(id, updater) =>
                  updateActiveSceneCommitted((s) => ({
                    ...s,
                    objects: updateObjectById(s.objects, id, updater),
                  }))
                }
                onUpdateScene={updateActiveSceneCommitted}
                onActivateTileBrush={() => setActiveTool('tilebrush')}
                onImportFiles={handleImportFiles}
                onCreateAsset={handleCreateGeneratedAsset}
                onCreateVariable={(newVar) => {
                  const currentProj = actionsRef.current.history.present;
                  commitProjectChange({
                    ...currentProj,
                    variables: [...(currentProj.variables ?? []), newVar],
                  });
                }}
                onOpenVehicleWizard={() => setIsVehicleWizardOpen(true)}
                onGroupSelected={handleGroupSelectedObjects}
              />
            ) : (
              <AssistantPanel
                scene={activeScene}
                selectedObject={selectedObjects[0] ?? null}
                assets={project.assets}
                diagnostics={diagnostics}
                onApplyCatalogEntry={handleApplyCatalogEntry}
                onInstallBehavior={(entry, targetObjectId) => {
                  updateActiveSceneCommitted((s) => ({
                    ...s,
                    objects: updateObjectById(s.objects, targetObjectId, (prev) => ({
                      ...prev,
                      components: [
                        ...prev.components,
                        {
                          id: createId('comp'),
                          type: entry.type,
                          enabled: true,
                          config: { ...entry.defaultConfig },
                        },
                      ],
                    })),
                  }));
                  onNotify('success', `Comportamiento "${entry.label}" añadido.`);
                }}
                onApplyDiagnosticFix={handleApplyDiagnosticFix}
                onSelectObjectById={(id) => {
                  setSelectedIds([id]);
                  setRightTab('inspector');
                }}
              />
            )}
          </div>
        </aside>
      </div>
      )}

      <BottomStatusBar
        sceneName={activeScene.name}
        stageWidth={stage.width}
        stageHeight={stage.height}
        zoom={camera.zoom}
        objectCount={activeScene.objects.length}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        selectedObjects={selectedObjects}
        pointerCoords={pointerCoords}
      />

      <ProjectSettingsModal
        open={isSettingsOpen}
        project={project}
        mcpConfig={mcpConfig}
        onSaveMcpConfig={handleSaveMcpConfig}
        onClose={() => setIsSettingsOpen(false)}
        onSave={handleSaveProjectSettings}
      />

      <PreviewModal
        open={isPreviewOpen}
        projectName={project.name}
        projectMode={project.mode ?? '2d'}
        scene={activeScene}
        scenes={project.scenes}
        initialSceneId={project.initialSceneId ?? activeScene.id}
        prefabs={project.prefabs}
        scripts={project.scripts ?? []}
        plugins={mergedPlugins}
        dialogues={project.dialogues ?? []}
        dataTables={project.dataTables ?? []}
        i18n={project.i18n}
        stage={stage}
        assetBlobs={assetBlobs}
        variables={project.variables}
        audioBuses={project.audioBuses}
        touchControls={project.settings.touchControls}
        onStop={() => setIsPreviewOpen(false)}
      />

      <ExportModal
        open={isExportOpen}
        projectName={project.name}
        project={project}
        assetBlobs={assetBlobs}
        compiling={isCompilingHtml5}
        defaultTouchControls={project.settings.touchControls?.enabledByDefault ?? true}
        onClose={() => setIsExportOpen(false)}
        onCompileHtml5={(options) => void handleCompileHtml5(options)}
        onPublishPlayboost={(options) => void handlePublishPlayboost(options)}
        onExportEditableZip={() => void handleExportZip()}
      />

      <HelpModal open={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

      <VehicleBuilderModal
        open={isVehicleWizardOpen}
        objects={activeScene.objects}
        assets={project.assets}
        assetBlobs={assetBlobs}
        initialSpec={
          forgeVehicleTargetNodeId
            ? (() => {
                const { doc } = ensureProjectForgeDocument(project);
                const vNode = doc.nodes.find((n) => n.id === forgeVehicleTargetNodeId);
                if (!vNode) return null;
                const rawKind = String(vNode.config.kind ?? 'car');
                const safeKind = (['car', 'moto', 'horse', 'boat', 'plane', 'helicopter', 'spaceship'].includes(rawKind)
                  ? rawKind
                  : 'car') as VehicleWizardSpec['kind'];
                return {
                  ...(vNode.customVehicleSpec ?? {}),
                  name: String(vNode.config.name ?? vNode.label),
                  kind: safeKind,
                  boatSize: String(vNode.config.boatSize ?? 'speedboat') as VehicleWizardSpec['boatSize'],
                  planeStyle: String(vNode.config.planeStyle ?? 'fighter') as VehicleWizardSpec['planeStyle'],
                  cameraEnabled: vNode.config.cameraEnabled !== false,
                };
              })()
            : null
        }
        onClose={() => {
          setIsVehicleWizardOpen(false);
          setForgeVehicleTargetNodeId(null);
        }}
        onCreateVehicle={(built) => {
          if (forgeVehicleTargetNodeId) {
            const { doc } = ensureProjectForgeDocument(project);
            const nextDoc = {
              ...doc,
              nodes: doc.nodes.map((n) =>
                n.id === forgeVehicleTargetNodeId
                  ? {
                      ...n,
                      label: built.spec.name,
                      config: {
                        ...n.config,
                        name: built.spec.name,
                        kind: built.spec.kind,
                        boatSize: built.spec.boatSize ?? 'speedboat',
                        planeStyle: built.spec.planeStyle ?? 'fighter',
                        cameraEnabled: built.spec.cameraEnabled,
                      },
                      customVehicleSpec: built.spec,
                      customVehicleConfig: built.objects[0]?.vehicle
                        ? structuredClone(built.objects[0].vehicle)
                        : n.customVehicleConfig,
                    }
                  : n
              ),
            };
            const plan = planForgeApplication(project, nextDoc, {
              conflictResolution: 'regenerate_from_forge',
            });
            const applied = plan.valid
              ? applyForgePlanTransactionally(project, nextDoc, plan)
              : null;
            if (applied && applied.ok) {
              commitProjectChange(applied.nextProject);
            } else {
              commitProjectChange({ ...project, forge: nextDoc });
            }
            setForgeVehicleTargetNodeId(null);
            onNotify(
              'success',
              `Vehículo "${built.spec.name}" configurado con la Herramienta de Vehículo (${built.objects.length} piezas) y vinculado a Forge.`
            );
            return;
          }
          updateActiveSceneCommitted((s) => ({
            ...s,
            objects: [...s.objects, ...built.objects],
            mechanics: built.addedMechanic
              ? [...(s.mechanics ?? []), built.addedMechanic]
              : s.mechanics,
          }));
          setSelectedIds([built.parentId]);
          onNotify('success', `Vehículo compuesto creado (${built.objects.length} nodos vinculados).`);
        }}
      />

      {forgeAnimTargetNodeId &&
        (() => {
          const { doc } = ensureProjectForgeDocument(project);
          const animNode = doc.nodes.find((n) => n.id === forgeAnimTargetNodeId);
          if (!animNode) return null;
          const nativeId = doc.provenance.generatedToNative[animNode.id]?.[0] ?? animNode.nativeIds?.[0];
          const nativeObj = nativeId
            ? activeScene.objects.find((o) => o.id === nativeId)
            : undefined;
          const clipNames =
            nativeObj?.mesh3d?.clipNames && nativeObj.mesh3d.clipNames.length > 0
              ? nativeObj.mesh3d.clipNames
              : ['idle', 'walk', 'run', 'jump', 'fall', 'swim_idle', 'swim', 'attack'];
          const defaultConfig = animNode.animStateMachine ?? nativeObj?.animStateMachine ?? {
            initialStateId: 'st_idle',
            states: [
              { id: 'st_idle', name: 'Idle', clipName: clipNames[0] ?? 'idle', timeScale: 1, loopMode: 'LoopRepeat' as const, x: 60, y: 120 },
              { id: 'st_walk', name: 'Walk', clipName: clipNames[1] ?? 'walk', timeScale: 1, loopMode: 'LoopRepeat' as const, x: 340, y: 120 },
            ],
            transitions: [
              { id: 'tr_iw', fromStateId: 'st_idle', toStateId: 'st_walk', conditionExpr: 'speed > 0.1', blendDuration: 0.15 },
              { id: 'tr_wi', fromStateId: 'st_walk', toStateId: 'st_idle', conditionExpr: 'speed <= 0.1', blendDuration: 0.15 },
            ],
          };
          return (
            <AnimationStateMachineModal
              open={true}
              mode={doc.dimension === '3d' ? '3d' : '2d'}
              objectName={String(animNode.config.name ?? animNode.label)}
              clipNames={clipNames}
              assets={project.assets}
              assetBlobs={assetBlobs}
              onImportClipAsset={async (files) => {
                const created = await handleImportFiles(files);
                return created && created[0] ? created[0].id : null;
              }}
              config={defaultConfig}
              onClose={() => setForgeAnimTargetNodeId(null)}
              onSave={(nextCfg) => {
                const nextDoc = {
                  ...doc,
                  nodes: doc.nodes.map((n) =>
                    n.id === animNode.id ? { ...n, animStateMachine: nextCfg } : n
                  ),
                };
                const plan = planForgeApplication(project, nextDoc, {
                  conflictResolution: 'regenerate_from_forge',
                });
                const applied = plan.valid
                  ? applyForgePlanTransactionally(project, nextDoc, plan)
                  : null;
                if (applied && applied.ok) {
                  commitProjectChange(applied.nextProject);
                } else {
                  commitProjectChange({ ...project, forge: nextDoc });
                }
                setForgeAnimTargetNodeId(null);
                onNotify('success', `Máquina de animaciones guardada en "${animNode.label}" (${nextCfg.states.length} estados).`);
              }}
            />
          );
        })()}
    </div>
  );
};
