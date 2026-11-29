import { applyCommandPlan, planCommandBarInput } from '../engine/commandbar/commandPlan';
import { getBehaviorLabel, type BehaviorType } from '../engine/components/behaviorTypes';
import type {
  GameObjectData,
  GameObjectType,
  Mesh3DShape,
  SceneData,
  SceneKind,
  SmartCamera2DMode,
} from '../engine/core/types';
import { createGameObject } from '../engine/objects/factory';
import { evaluatePluginModule, runEditorPluginAction } from '../plugins/pluginSystem';
import {
  createSceneForProject,
  type NexusPluginPackage,
  type NexusProject,
  type NexusScriptAsset,
} from '../project/models/project';
import { createId } from '../utils/id';

export interface McpEditorExecutionOutcome {
  ok: boolean;
  result?: unknown;
  error?: string;
  nextProject?: NexusProject;
  nextSelectedIds?: string[];
  switchToInspector?: boolean;
}

function findObjectInScene(scene: SceneData, idOrName: string): GameObjectData | undefined {
  return (
    scene.objects.find((o) => o.id === idOrName) ??
    scene.objects.find((o) => o.name.toLowerCase() === idOrName.toLowerCase())
  );
}

export function executeMcpToolOnEditor(params: {
  tool: string;
  args: Record<string, unknown>;
  project: NexusProject;
  selectedIds: string[];
  plugins: NexusPluginPackage[];
}): McpEditorExecutionOutcome {
  const { tool, args, project, selectedIds, plugins } = params;
  const activeScene =
    project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];

  if (tool === 'nexus_get_project_state') {
    return {
      ok: true,
      result: {
        id: project.id,
        name: project.name,
        mode: project.mode ?? '2d',
        settings: project.settings,
        activeSceneId: activeScene.id,
        initialSceneId: project.initialSceneId ?? activeScene.id,
        scenes: project.scenes.map((s) => ({
          id: s.id,
          name: s.name,
          kind: s.kind ?? 'level',
          objectCount: s.objects.length,
          cameraConfig: s.cameraConfig ?? {},
        })),
        activeObjects: activeScene.objects.map((o) => ({
          id: o.id,
          name: o.name,
          type: o.type,
          visible: o.visible,
          parentId: o.parentId ?? null,
          transform: o.transform,
          transform3d: o.transform3d ?? null,
        })),
      },
    };
  }

  if (tool === 'nexus_list_scenes') {
    return {
      ok: true,
      result: {
        activeSceneId: activeScene.id,
        scenes: project.scenes.map((s) => ({
          id: s.id,
          name: s.name,
          kind: s.kind ?? 'level',
          sceneContext: s.sceneContext ?? 'gameplay',
          objectCount: s.objects.length,
          backgroundColor: s.backgroundColor,
        })),
      },
    };
  }

  if (tool === 'nexus_select_scene') {
    const ref = String(args.sceneId || '').trim();
    const target =
      project.scenes.find((s) => s.id === ref) ??
      project.scenes.find((s) => s.name.toLowerCase() === ref.toLowerCase());
    if (!target) {
      return { ok: false, error: `Escena "${ref}" no encontrada.` };
    }
    return {
      ok: true,
      nextProject: { ...project, activeSceneId: target.id },
      nextSelectedIds: [],
      switchToInspector: true,
      result: { selectedSceneId: target.id, name: target.name },
    };
  }

  if (tool === 'nexus_create_scene') {
    const name = String(args.name || '').trim() || `Escena_${project.scenes.length + 1}`;
    const kind = (String(args.kind || 'level') as SceneKind) || 'level';
    const created = createSceneForProject({
      id: createId('scene'),
      name,
      kind,
      backgroundColor:
        typeof args.backgroundColor === 'string' && args.backgroundColor.trim()
          ? args.backgroundColor.trim()
          : project.settings.backgroundColor,
      mode: project.mode ?? '2d',
      existingScenes: project.scenes,
    });
    const nextProject: NexusProject = {
      ...project,
      activeSceneId: created.id,
      initialSceneId: args.makeInitial ? created.id : project.initialSceneId,
      scenes: [...project.scenes, created],
    };
    return {
      ok: true,
      nextProject,
      nextSelectedIds: [],
      switchToInspector: true,
      result: { sceneId: created.id, name: created.name, kind: created.kind },
    };
  }

  if (tool === 'nexus_list_objects') {
    const targetSceneId = typeof args.sceneId === 'string' ? args.sceneId : activeScene.id;
    const sc = project.scenes.find((s) => s.id === targetSceneId || s.name === targetSceneId) ?? activeScene;
    return {
      ok: true,
      result: {
        sceneId: sc.id,
        sceneName: sc.name,
        objects: sc.objects.map((o) => ({
          id: o.id,
          name: o.name,
          type: o.type,
          visible: o.visible,
          parentId: o.parentId ?? null,
          x: o.transform.x,
          y: o.transform.y,
          z: o.transform3d?.z ?? 0,
          width: o.transform.width,
          height: o.transform.height,
          tags: o.tags ?? [],
          components: o.components.map((c) => c.type),
        })),
      },
    };
  }

  if (tool === 'nexus_create_object') {
    const type = (String(args.type || ((project.mode ?? '2d') === '3d' ? 'mesh_3d' : 'rectangle')) as GameObjectType);
    const created = createGameObject(type, activeScene.objects, {
      name: typeof args.name === 'string' && args.name.trim() ? args.name.trim() : undefined,
      x: typeof args.x === 'number' ? args.x : undefined,
      y: typeof args.y === 'number' ? args.y : undefined,
      width: typeof args.width === 'number' ? args.width : undefined,
      height: typeof args.height === 'number' ? args.height : undefined,
    });
    if (typeof args.parentId === 'string' && args.parentId.trim()) {
      created.parentId = args.parentId.trim();
    }
    if (typeof args.z === 'number' && created.transform3d) {
      created.transform3d.z = args.z;
    }
    if (typeof args.x === 'number' && created.transform3d) {
      created.transform3d.x = args.x;
    }
    if (typeof args.y === 'number' && created.transform3d) {
      created.transform3d.y = args.y;
    }
    if (typeof args.color === 'string') {
      if (created.rectangle) created.rectangle.fillColor = args.color;
      if (created.circle) created.circle.fillColor = args.color;
      if (created.mesh3d) created.mesh3d.color = args.color;
    }
    if (typeof args.shape === 'string' && created.mesh3d) {
      created.mesh3d.shape = args.shape as Mesh3DShape;
    }

    const nextProject: NexusProject = {
      ...project,
      scenes: project.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, objects: [...s.objects, created] } : s
      ),
    };
    return {
      ok: true,
      nextProject,
      nextSelectedIds: [created.id],
      result: { id: created.id, name: created.name, type: created.type },
    };
  }

  if (tool === 'nexus_update_object') {
    const ref = String(args.objectId || '').trim();
    const target = findObjectInScene(activeScene, ref);
    if (!target) {
      return { ok: false, error: `Objeto "${ref}" no encontrado en la escena activa.` };
    }
    const nextObjects = activeScene.objects.map((o) => {
      if (o.id !== target.id) return o;
      const updated: GameObjectData = {
        ...o,
        name: typeof args.name === 'string' ? args.name : o.name,
        visible: typeof args.visible === 'boolean' ? args.visible : o.visible,
        parentId: args.parentId !== undefined ? (args.parentId as string | null) : o.parentId,
        transform: {
          ...o.transform,
          x: typeof args.x === 'number' ? args.x : o.transform.x,
          y: typeof args.y === 'number' ? args.y : o.transform.y,
          width: typeof args.width === 'number' ? args.width : o.transform.width,
          height: typeof args.height === 'number' ? args.height : o.transform.height,
          rotation: typeof args.rotation === 'number' ? args.rotation : o.transform.rotation,
        },
        transform3d: o.transform3d
          ? {
              ...o.transform3d,
              x: typeof args.x === 'number' ? args.x : o.transform3d.x,
              y: typeof args.y === 'number' ? args.y : o.transform3d.y,
              z: typeof args.z === 'number' ? args.z : o.transform3d.z,
            }
          : o.transform3d,
      };
      if (typeof args.color === 'string') {
        if (updated.rectangle) updated.rectangle = { ...updated.rectangle, fillColor: args.color };
        if (updated.circle) updated.circle = { ...updated.circle, fillColor: args.color };
        if (updated.mesh3d) updated.mesh3d = { ...updated.mesh3d, color: args.color };
      }
      return updated;
    });
    const nextProject: NexusProject = {
      ...project,
      scenes: project.scenes.map((s) =>
        s.id === activeScene.id ? { ...s, objects: nextObjects } : s
      ),
    };
    return {
      ok: true,
      nextProject,
      nextSelectedIds: [target.id],
      result: { id: target.id, updated: true },
    };
  }

  if (tool === 'nexus_delete_object') {
    const ref = String(args.objectId || '').trim();
    const target = findObjectInScene(activeScene, ref);
    if (!target) {
      return { ok: false, error: `Objeto "${ref}" no encontrado en la escena activa.` };
    }
    const nextProject: NexusProject = {
      ...project,
      scenes: project.scenes.map((s) =>
        s.id === activeScene.id
          ? {
              ...s,
              objects: s.objects.filter((o) => o.id !== target.id && o.parentId !== target.id),
            }
          : s
      ),
    };
    return {
      ok: true,
      nextProject,
      nextSelectedIds: selectedIds.filter((id) => id !== target.id),
      result: { deletedId: target.id },
    };
  }

  if (tool === 'nexus_set_camera_2d') {
    const patch: Record<string, unknown> = {};
    const fields = [
      'mode2d',
      'followObjectId',
      'zoom2d',
      'lerp',
      'deadzoneW',
      'deadzoneH',
      'offsetX',
      'offsetY',
      'lookAheadX',
      'lookAheadY',
      'clampToBounds',
      'worldMinX',
      'worldMinY',
      'worldWidth',
      'worldHeight',
      'isometricGrid',
    ] as const;
    for (const f of fields) {
      if (args[f] !== undefined) patch[f] = args[f];
    }
    if (patch.followObjectId && typeof patch.followObjectId === 'string') {
      const target = findObjectInScene(activeScene, patch.followObjectId);
      if (target) patch.followObjectId = target.id;
    }
    const nextProject: NexusProject = {
      ...project,
      scenes: project.scenes.map((s) =>
        s.id === activeScene.id
          ? {
              ...s,
              cameraConfig: {
                ...s.cameraConfig,
                ...(patch as { mode2d?: SmartCamera2DMode }),
              },
            }
          : s
      ),
    };
    return {
      ok: true,
      nextProject,
      result: { sceneId: activeScene.id, cameraConfig: patch },
    };
  }

  if (tool === 'nexus_attach_mechanic') {
    const ref = String(args.objectId || '').trim();
    const target = findObjectInScene(activeScene, ref);
    if (!target) {
      return { ok: false, error: `Objeto "${ref}" no encontrado.` };
    }
    const behaviorType = String(args.behaviorType || '') as BehaviorType;
    const config =
      args.config && typeof args.config === 'object'
        ? (args.config as Record<string, unknown>)
        : {};
    const nextProject: NexusProject = {
      ...project,
      scenes: project.scenes.map((s) =>
        s.id === activeScene.id
          ? {
              ...s,
              objects: s.objects.map((o) =>
                o.id === target.id
                  ? {
                      ...o,
                      components: [
                        ...o.components,
                        {
                          id: createId('comp'),
                          type: behaviorType,
                          enabled: true,
                          config: config as Record<string, string | number | boolean>,
                        },
                      ],
                    }
                  : o
              ),
            }
          : s
      ),
    };
    return {
      ok: true,
      nextProject,
      nextSelectedIds: [target.id],
      result: {
        objectId: target.id,
        behaviorType,
        label: getBehaviorLabel(behaviorType),
      },
    };
  }

  if (tool === 'nexus_create_script') {
    const name = String(args.name || '').trim() || `Script_${(project.scripts?.length ?? 0) + 1}`;
    const code = String(args.code || '');
    const kind = args.kind === 'interface' ? 'interface' : 'script';
    const now = Date.now();
    const scriptAsset: NexusScriptAsset = {
      id: createId('scr'),
      name,
      kind,
      code,
      updatedAt: now,
    };
    let nextScenes = project.scenes;
    if (args.attachToScene) {
      nextScenes = nextScenes.map((s) =>
        s.id === activeScene.id
          ? { ...s, scriptIds: [...(s.scriptIds ?? []), scriptAsset.id] }
          : s
      );
    }
    if (typeof args.attachToObjectId === 'string' && args.attachToObjectId.trim()) {
      const target = findObjectInScene(activeScene, args.attachToObjectId.trim());
      if (target) {
        nextScenes = nextScenes.map((s) =>
          s.id === activeScene.id
            ? {
                ...s,
                objects: s.objects.map((o) =>
                  o.id === target.id
                    ? {
                        ...o,
                        scriptBindings: [
                          ...(o.scriptBindings ?? []),
                          {
                            id: createId('sb'),
                            scriptId: scriptAsset.id,
                            enabled: true,
                            params: {},
                          },
                        ],
                      }
                    : o
                ),
              }
            : s
        );
      }
    }
    const nextProject: NexusProject = {
      ...project,
      scripts: [...(project.scripts ?? []), scriptAsset],
      scenes: nextScenes,
    };
    return {
      ok: true,
      nextProject,
      result: { scriptId: scriptAsset.id, name: scriptAsset.name, kind },
    };
  }

  if (tool === 'nexus_run_command_dsl') {
    const commandText = String(args.commandText || '').trim();
    if (!commandText) {
      return { ok: false, error: 'commandText requerido.' };
    }
    const plan = planCommandBarInput(project, activeScene.id, selectedIds, commandText);
    if (!plan.valid) {
      return { ok: false, error: plan.errors.join(' | ') || 'Comando DSL/JSON inválido.' };
    }
    const res = applyCommandPlan(project, activeScene.id, selectedIds, plan, true);
    return {
      ok: true,
      nextProject: res.nextProject,
      nextSelectedIds: res.createdIds.length > 0 ? res.createdIds : selectedIds,
      result: {
        summary: plan.summary,
        createdIds: res.createdIds,
        diffs: plan.diffs.length,
      },
    };
  }

  if (tool === 'nexus_list_plugins') {
    return {
      ok: true,
      result: {
        plugins: plugins.map((p) => {
          const ev = evaluatePluginModule(p);
          return {
            id: p.id,
            name: p.name,
            version: p.version,
            scope: p.scope,
            enabled: p.enabled,
            tools: ev.editorTools.map((t) => ({ id: t.id, label: t.label, description: t.description })),
            commands: ev.commands.map((c) => ({ name: c.name, description: c.description })),
            error: ev.error ?? null,
          };
        }),
      },
    };
  }

  if (tool === 'nexus_run_plugin_tool') {
    const pluginId = String(args.pluginId || '').trim();
    const toolId = String(args.toolId || '').trim();
    const plugin = plugins.find((p) => p.id === pluginId || p.name === pluginId);
    if (!plugin) {
      return { ok: false, error: `Plugin "${pluginId}" no encontrado.` };
    }
    const exec = runEditorPluginAction(project, activeScene.id, selectedIds, plugin, {
      kind: 'tool',
      toolId,
    });
    if (!exec.ok) {
      return { ok: false, error: exec.error || 'Error ejecutando herramienta del plugin.' };
    }
    return {
      ok: true,
      nextProject: exec.nextProject,
      nextSelectedIds: exec.nextSelectedIds,
      result: {
        plugin: plugin.name,
        toolId,
        notifications: exec.notifications,
      },
    };
  }

  return { ok: false, error: `Herramienta MCP no reconocida: ${tool}` };
}
