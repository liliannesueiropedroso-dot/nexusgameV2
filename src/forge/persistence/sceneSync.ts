import type { GameObjectData, SceneData } from '../../engine/core/types';
import { createId } from '../../utils/id';
import type {
  ForgeConnection,
  ForgeDocument,
  ForgeNode,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';

function classifySceneObjectToForgeDef(obj: GameObjectData): string | null {
  if (obj.vehicle?.enabled) return 'entity.vehicle';
  if (obj.type === 'camera_3d') return 'cam.third_person_3d';
  if (obj.type === 'light_3d') return 'entity.light_3d';
  if (obj.type === 'light_2d') return 'entity.light_2d';
  if (obj.type === 'ui_widget') return 'entity.ui_widget';

  const compTypes = new Set(obj.components.map((c) => c.type));
  const tags = new Set((obj.tags ?? []).map((t) => t.toLowerCase()));
  const nameLow = obj.name.toLowerCase();

  if (
    obj.role === 'player' ||
    tags.has('player') ||
    compTypes.has('player_3d') ||
    compTypes.has('player_platformer') ||
    compTypes.has('movement.platformer_pro') ||
    compTypes.has('player_topdown') ||
    compTypes.has('movement.topdown_8dir')
  ) {
    return 'entity.player';
  }

  if (
    obj.role === 'enemy' ||
    tags.has('enemy') ||
    obj.aiAgent?.enabled ||
    compTypes.has('ai.fsm_enemy') ||
    compTypes.has('chase_player') ||
    compTypes.has('ai.enemy_chaser')
  ) {
    return 'entity.enemy';
  }

  if (obj.type === 'mesh_3d') {
    const shape = obj.mesh3d?.shape;
    if (shape === 'water') return 'entity.water_3d';
    if (shape === 'terrain') return 'entity.terrain_3d';
    if (shape === 'grass_field') return 'entity.grass_field_3d';
    if (
      shape === 'plane' ||
      tags.has('ground') ||
      nameLow.includes('suelo') ||
      nameLow.includes('piso') ||
      nameLow.includes('ground')
    ) {
      return 'entity.platform_ground';
    }
  }

  if (
    obj.role === 'collectible' ||
    tags.has('collectible') ||
    compTypes.has('collectible') ||
    compTypes.has('world.resource_node')
  ) {
    return 'entity.collectible';
  }

  if (tags.has('door') || nameLow.includes('puerta') || nameLow.includes('portal')) {
    return 'entity.door';
  }

  if (
    tags.has('ground') ||
    obj.rigidbody?.bodyType === 'static' &&
      (nameLow.includes('suelo') || nameLow.includes('piso') || nameLow.includes('plataforma'))
  ) {
    return 'entity.platform_ground';
  }

  if (compTypes.has('vehicle.mount') || compTypes.has('vehicle.watercraft')) {
    return 'entity.vehicle';
  }

  if (obj.type === 'text' && compTypes.has('text_counter')) {
    return 'ui.hud_bar';
  }

  if (obj.role === 'npc' || compTypes.has('dialogue.npc')) {
    return 'entity.npc';
  }

  return null;
}

/**
 * Importa objetos reales de la escena activa de NEXUS hacia tarjetas editables de Forge
 * conservando IDs nativos, controladores, vehículos compuestos, cámara y máquina de animaciones.
 */
export function importSceneObjectsToForge(
  scene: SceneData,
  doc: ForgeDocument
): { nextDoc: ForgeDocument; importedCount: number } {
  const nextNodes: ForgeNode[] = [...doc.nodes];
  const nextConnections: ForgeConnection[] = [...doc.connections];
  const nextGeneratedToNative: Record<string, string[]> = { ...doc.provenance.generatedToNative };
  const nextNativeToForge: Record<string, string> = { ...doc.provenance.nativeToForge };

  const alreadyImportedNativeIds = new Set<string>(Object.keys(nextNativeToForge));
  for (const n of nextNodes) {
    for (const nid of n.nativeIds ?? []) {
      alreadyImportedNativeIds.add(nid);
    }
  }

  const vehicleChildIds = new Set<string>();
  for (const obj of scene.objects) {
    if (obj.vehicle?.enabled && obj.vehicle.parts) {
      if (obj.vehicle.parts.cameraId) vehicleChildIds.add(obj.vehicle.parts.cameraId);
      if (obj.vehicle.parts.propellerId) vehicleChildIds.add(obj.vehicle.parts.propellerId);
      if (obj.vehicle.parts.tailRotorId) vehicleChildIds.add(obj.vehicle.parts.tailRotorId);
      if (obj.vehicle.parts.landingGearId) vehicleChildIds.add(obj.vehicle.parts.landingGearId);
      if (obj.vehicle.parts.wheelFL) vehicleChildIds.add(obj.vehicle.parts.wheelFL);
      if (obj.vehicle.parts.wheelFR) vehicleChildIds.add(obj.vehicle.parts.wheelFR);
      if (obj.vehicle.parts.wheelRL) vehicleChildIds.add(obj.vehicle.parts.wheelRL);
      if (obj.vehicle.parts.wheelRR) vehicleChildIds.add(obj.vehicle.parts.wheelRR);
    }
  }

  const nativeIdToNodeId = new Map<string, string>(Object.entries(nextNativeToForge));
  const newNodes: ForgeNode[] = [];

  for (const obj of scene.objects) {
    if (alreadyImportedNativeIds.has(obj.id)) continue;
    if (vehicleChildIds.has(obj.id) || (obj.tags ?? []).includes('vehicle_part')) continue;

    const defId = classifySceneObjectToForgeDef(obj);
    if (!defId) continue;
    const cap = getCapabilityDef(defId, doc);
    if (!cap) continue;

    const idx = nextNodes.length + newNodes.length;
    const pos = {
      x: 80 + (idx % 3) * 300,
      y: 70 + Math.floor(idx / 3) * 190,
    };

    const config: ForgeNode['config'] = {};
    for (const p of cap.params) {
      config[p.key] = p.defaultValue;
    }
    config.name = obj.name;
    if ('startX' in config) config.startX = Math.round(obj.transform.x);
    if ('startY' in config) config.startY = Math.round(obj.transform.y);

    if (defId === 'entity.player') {
      const ctrl = obj.components.find((c) =>
        [
          'player_3d',
          'player_platformer',
          'movement.platformer_pro',
          'player_topdown',
          'movement.topdown_8dir',
        ].includes(c.type)
      );
      config.defaultController = ctrl ? ctrl.type : 'auto';
    } else if (defId === 'entity.vehicle' && obj.vehicle) {
      config.kind = obj.vehicle.vehicleKind ?? 'car';
      config.boatSize = obj.vehicle.boatSize ?? 'speedboat';
      config.planeStyle = obj.vehicle.planeStyle ?? 'fighter';
      config.cameraEnabled = Boolean(obj.vehicle.parts?.cameraId);
      config.maxSpeed = Math.round(obj.vehicle.maxSpeed ?? 18);
    } else if (defId === 'cam.third_person_3d' && obj.camera3d) {
      config.mode3d = obj.camera3d.mode;
      config.distance = obj.camera3d.distance ?? 7.5;
      config.heightOffset = obj.camera3d.offsetY ?? 2.2;
      config.dampingFactor = obj.camera3d.dampingFactor ?? 0.14;
      config.collideWithWalls = obj.camera3d.collideWithWalls ?? true;
      config.interiorFade = obj.camera3d.interiorFadeEnabled ?? true;
    } else if (defId === 'entity.water_3d' && obj.mesh3d?.waterConfig) {
      config.preset = obj.mesh3d.waterConfig.preset ?? 'ocean_beach';
      config.width = obj.mesh3d.waterConfig.width ?? 36;
      config.depth = obj.mesh3d.waterConfig.depth ?? 36;
      config.waveAmplitude = obj.mesh3d.waterConfig.waveAmplitude ?? 0.18;
      config.foamIntensity = obj.mesh3d.waterConfig.foamIntensity ?? 1.05;
    } else if (defId === 'entity.light_3d' && obj.light3d) {
      config.lightType = obj.light3d.lightType;
      config.color = obj.light3d.color;
      config.intensity = obj.light3d.intensity;
      config.distance = obj.light3d.distance;
    }

    const nodeId = createId('fn');
    const is3dObj =
      obj.type === 'mesh_3d' ||
      obj.type === 'camera_3d' ||
      obj.type === 'light_3d' ||
      Boolean(obj.vehicle);

    const visual: ForgeNode['visual'] = {
      mode: obj.mesh3d?.glbAssetId
        ? 'model3d'
        : obj.sprite?.assetId
          ? 'sprite'
          : is3dObj
            ? 'primitive3d'
            : 'primitive2d',
      assetId: obj.mesh3d?.glbAssetId ?? obj.sprite?.assetId ?? null,
      isPlaceholder: !obj.mesh3d?.glbAssetId && !obj.sprite?.assetId,
      color: obj.mesh3d?.color ?? obj.rectangle?.fillColor ?? obj.circle?.fillColor ?? '#38bdf8',
      animationAliases: {},
    };

    const node: ForgeNode = {
      id: nodeId,
      definitionId: cap.id,
      definitionVersion: cap.version,
      kind: cap.kind,
      label: obj.name,
      config,
      position: pos,
      locked: false,
      enabled: obj.visible !== false,
      origin: 'imported',
      originReason: `Importado desde escena "${scene.name}".`,
      nativeIds: [obj.id],
      visual,
      animStateMachine: obj.animStateMachine ? structuredClone(obj.animStateMachine) : undefined,
      customVehicleConfig: obj.vehicle ? structuredClone(obj.vehicle) : undefined,
    };

    newNodes.push(node);
    nativeIdToNodeId.set(obj.id, nodeId);
    nextGeneratedToNative[nodeId] = [obj.id];
    nextNativeToForge[obj.id] = nodeId;

    // Si es un enemigo con IA configurada en escena, añadir nodo Patrulla/Persecución vinculado
    if (defId === 'entity.enemy' && (obj.aiAgent?.enabled || obj.components.some((c) => c.type === 'ai.fsm_enemy' || c.type === 'chase_player'))) {
      const patrolCap = getCapabilityDef('move.patrol_chase', doc);
      if (patrolCap) {
        const patrolNodeId = createId('fn');
        newNodes.push({
          id: patrolNodeId,
          definitionId: patrolCap.id,
          definitionVersion: patrolCap.version,
          kind: patrolCap.kind,
          label: `IA ${obj.name}`,
          config: {
            patrolDistance: 160,
            detectRadius: Math.round((obj.aiAgent?.visionRange ?? 14) * 18),
            chaseSpeed: Math.round((obj.aiAgent?.speed ?? 4) * 35),
            attackRange: 52,
          },
          position: { x: pos.x + 250, y: pos.y },
          locked: false,
          enabled: true,
          origin: 'imported',
          originReason: `IA importada de "${obj.name}".`,
        });
        nextConnections.push({
          id: createId('fconn'),
          from: { nodeId, portId: 'actor' },
          to: { nodeId: patrolNodeId, portId: 'actor_in' },
          origin: 'auto',
          explanation: `Vinculado automáticamente al importar enemigo "${obj.name}".`,
        });
      }
    }
  }

  // Reconstruir conexiones evidentes (cámara -> objetivo) entre nodos importados
  for (const obj of scene.objects) {
    if (obj.type === 'camera_3d' && obj.camera3d?.targetObjectId) {
      const camNodeId = nativeIdToNodeId.get(obj.id);
      const targetNodeId = nativeIdToNodeId.get(obj.camera3d.targetObjectId);
      if (
        camNodeId &&
        targetNodeId &&
        !nextConnections.some((c) => c.to.nodeId === camNodeId && c.to.portId === 'target_in')
      ) {
        nextConnections.push({
          id: createId('fconn'),
          from: { nodeId: targetNodeId, portId: 'actor' },
          to: { nodeId: camNodeId, portId: 'target_in' },
          adapterId: 'adapter.actor_to_camera',
          origin: 'auto',
          explanation: `Objetivo de cámara "${obj.name}" importado desde la escena.`,
        });
      }
    }
  }

  if (newNodes.length === 0) {
    return { nextDoc: doc, importedCount: 0 };
  }

  return {
    importedCount: newNodes.length,
    nextDoc: {
      ...doc,
      nodes: [...nextNodes, ...newNodes],
      connections: nextConnections,
      provenance: {
        ...doc.provenance,
        generatedToNative: nextGeneratedToNative,
        nativeToForge: nextNativeToForge,
      },
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `Importados ${newNodes.length} elemento(s) reales desde la escena "${scene.name}".`,
          kind: 'import',
        },
        ...doc.historyLog.slice(0, 49),
      ],
    },
  };
}
