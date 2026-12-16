import type {
  EngineComponentData,
  GameMechanic,
  GameObjectType,
  ProjectVariable,
  SmartCameraConfig,
  VehicleKind3D,
  WiringLink,
} from '../../engine/core/types';
import { createId } from '../../utils/id';
import type { NexusScriptAsset } from '../../project/models/project';
import type {
  ForgeDocument,
  ForgeIR,
  ForgeIREntity,
  ForgeNode,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { compileCustomCardToScriptAsset } from '../registry/customCardRuntime';
import { evaluateForgeValidation } from '../validation/forgeValidator';

export function stableNativeId(prefix: string, forgeNodeId: string): string {
  return `${prefix}_fg_${forgeNodeId.replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

export function stableNativeObjId(forgeNodeId: string): string {
  return `fg_obj_${forgeNodeId.replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

export function buildForgeIR(doc: ForgeDocument, targetSceneId: string): ForgeIR {
  const activeNodes = doc.nodes.filter((n) => n.enabled);
  const validation = evaluateForgeValidation(doc);
  const warnings: string[] = [];

  const entityNodes = activeNodes.filter((n) => {
    const cap = getCapabilityDef(n.definitionId, doc);
    const customDef =
      n.kind === 'custom-code' ? doc.customCards.find((c) => c.id === n.definitionId) : undefined;
    return (
      cap?.kind === 'entity' ||
      cap?.nativeObjectType !== undefined ||
      customDef?.targetScope === 'entity'
    );
  });

  const entityByNodeId = new Map<string, ForgeIREntity>();
  const nativeObjIdMap = new Map<string, string>();
  const objIdFor = (nodeId: string): string =>
    nativeObjIdMap.get(nodeId) ?? stableNativeObjId(nodeId);
  const dimResolved: '2d' | '3d' = doc.dimension === '3d' ? '3d' : '2d';

  // 1. Crear entidades base en el IR usando contratos reales del motor
  for (let i = 0; i < entityNodes.length; i++) {
    const node = entityNodes[i];
    if (node.origin === 'imported' && node.nativeIds?.[0]) {
      nativeObjIdMap.set(node.id, node.nativeIds[0]);
    } else {
      nativeObjIdMap.set(node.id, stableNativeObjId(node.id));
    }
    const cap = getCapabilityDef(node.definitionId, doc);

    const isPlayer = node.definitionId === 'entity.player';
    const isEnemy = node.definitionId === 'entity.enemy';
    const isCollectible = node.definitionId === 'entity.collectible';
    const isVehicle = node.definitionId === 'entity.vehicle';
    const isGround = node.definitionId === 'entity.platform_ground';
    const isWater = node.definitionId === 'entity.water_3d';
    const isTerrain = node.definitionId === 'entity.terrain_3d';
    const isGrass = node.definitionId === 'entity.grass_field_3d';
    const isLight3d = node.definitionId === 'entity.light_3d';
    const isLight2d = node.definitionId === 'entity.light_2d';
    const isUiHud = cap?.nativeObjectType === 'text' || cap?.nativeObjectType === 'ui_widget';

    const baseType: GameObjectType =
      dimResolved === '3d'
        ? cap?.nativeObjectType === 'camera_3d'
          ? 'camera_3d'
          : isLight3d
            ? 'light_3d'
            : isUiHud
              ? (cap?.nativeObjectType ?? 'text')
              : isVehicle
                ? 'container'
                : 'mesh_3d'
        : cap?.nativeObjectType ?? 'rectangle';

    const meshShape3d =
      dimResolved === '3d' && baseType === 'mesh_3d'
        ? cap?.nativeMeshShape ??
          (isGround ? 'plane' : isCollectible ? 'sphere' : 'box')
        : undefined;

    const sx = Number(node.config.startX ?? (isGround || isWater || isTerrain || isGrass ? 640 : 240 + (i % 5) * 140));
    const sy = Number(node.config.startY ?? (isGround || isWater || isTerrain || isGrass ? 360 : 420));

    const customDef =
      node.kind === 'custom-code' ? doc.customCards.find((c) => c.id === node.definitionId) : undefined;
    const isCustomEntity = customDef?.targetScope === 'entity';
    const isCustomHover = Boolean(
      isCustomEntity &&
        (typeof node.config.hoverHeight === 'number' || node.definitionId.includes('hover'))
    );
    const customGravityScale =
      typeof node.config.gravityScale === 'number'
        ? Number(node.config.gravityScale)
        : typeof node.config.hoverHeight === 'number'
          ? 0
          : 1;

    const tags = new Set<string>(['forge_generated']);
    if (isPlayer) tags.add('player');
    if (isEnemy) tags.add('enemy');
    if (isCollectible) tags.add('collectible');
    if (isVehicle) tags.add('vehicle');
    if (isCustomHover) {
      tags.add('vehicle');
      tags.add('hover_vehicle');
    }
    if (node.definitionId === 'entity.door') tags.add('door');
    if (isGround || isTerrain) tags.add('ground');
    if (isWater) tags.add('water');

    const components: EngineComponentData[] = [];
    for (const nb of cap?.nativeBehaviors ?? []) {
      // En 3D los vehículos reales usan Vehicle4WConfig compuesto en vez de vehicle.mount 2D
      if (dimResolved === '3d' && isVehicle && nb.type === 'vehicle.mount') continue;
      components.push({
        id: stableNativeId('comp', `${node.id}_${nb.type}`),
        type: nb.type,
        enabled: true,
        config: { ...(nb.defaults ?? {}), ...node.config },
        source: 'forge',
      });
    }

    // Modo 2D vehículo específico por tipo
    if (dimResolved === '2d' && isVehicle) {
      const vKind = String(node.config.kind ?? 'car');
      if (vKind === 'boat') {
        components.length = 0;
        components.push({
          id: stableNativeId('comp', `${node.id}_watercraft`),
          type: 'vehicle.watercraft',
          enabled: true,
          config: { maxSpeed: Number(node.config.maxSpeed ?? 260) },
          source: 'forge',
        });
      } else if (vKind === 'car') {
        components.push({
          id: stableNativeId('comp', `${node.id}_drift`),
          type: 'movement.vehicle_drift',
          enabled: true,
          config: { maxSpeed: Number(node.config.maxSpeed ?? 340) },
          source: 'forge',
        });
      }
    }

    const pos3dX = (sx - 640) / 35;
    const pos3dZ = (sy - 360) / 35;
    const pos3dY = isGround || isTerrain || isGrass
      ? 0
      : isWater
        ? -0.35
        : isLight3d
          ? 6
          : node.definitionId === 'cam.third_person_3d'
            ? 5.5
            : isCustomHover
              ? Math.max(1.2, Number(node.config.hoverHeight ?? 1.4) + 0.35)
              : 1.35;

    const isSensorOrTrigger =
      isCollectible ||
      isWater ||
      node.definitionId === 'entity.door' ||
      node.definitionId === 'entity.zone_trigger';

    const irEntity: ForgeIREntity = {
      nodeId: node.id,
      name: String(node.config.name ?? node.label),
      objectType: baseType,
      meshShape3d,
      role: isPlayer ? 'player' : isEnemy ? 'enemy' : isCollectible ? 'collectible' : isVehicle ? 'vehicle' : 'generic',
      dimension: dimResolved,
      tags: Array.from(tags),
      components,
      scriptBindings: [],
      visual:
        node.visual ??
        (isCustomHover
          ? {
              mode: dimResolved === '3d' ? 'primitive3d' : 'primitive2d',
              color: '#06b6d4',
              isPlaceholder: true,
              animationAliases: {},
            }
          : undefined),
      animStateMachine: node.animStateMachine ? structuredClone(node.animStateMachine) : undefined,
      position2d: { x: sx, y: sy },
      position3d: { x: pos3dX, y: pos3dY, z: pos3dZ },
      scale3d: isGround
        ? {
            x: Math.max(4, Number(node.config.width ?? 960) / 40),
            y: 0.5,
            z: Math.max(4, Number(node.config.width ?? 960) / 40),
          }
        : isCustomHover
          ? { x: 1.9, y: 0.65, z: 3.1 }
          : undefined,
      rigidbody2d:
        isGround || node.definitionId === 'entity.door'
          ? { bodyType: 'static', mass: 1, gravityScale: 0, linearDamping: 0, restitution: 0, fixedRotation: true }
          : isPlayer || isEnemy || isVehicle || isCustomEntity
            ? {
                bodyType: 'dynamic',
                mass: isCustomHover ? 3 : 1,
                gravityScale: isCustomEntity ? customGravityScale : 1,
                linearDamping: isCustomHover ? 0.02 : 0.05,
                restitution: 0,
                fixedRotation: true,
              }
            : undefined,
      physics3d:
        dimResolved === '3d'
          ? {
              enabled:
                !isGrass &&
                !isLight3d &&
                !isUiHud &&
                node.definitionId !== 'cam.third_person_3d',
              bodyType:
                isGround || isTerrain || isWater || isSensorOrTrigger
                  ? 'static'
                  : isPlayer || isEnemy || isVehicle || isCustomEntity
                    ? 'dynamic'
                    : 'kinematic',
              shape: isCollectible ? 'sphere' : 'box',
              cameraCollision:
                isGrass || isWater || isPlayer || isEnemy || isVehicle || isCustomEntity
                  ? 'never'
                  : 'auto',
              mass: isVehicle ? 6 : isCustomHover ? 4 : 1,
              restitution: 0.08,
              friction: isCustomHover ? 0.15 : 0.6,
              gravityScale: isCustomEntity ? customGravityScale : 1,
              isTrigger: isSensorOrTrigger,
            }
          : undefined,
      isPlayer,
      isEnemy,
      isCollectible,
      isVehicle,
    };

    if (isWater) {
      irEntity.waterConfig = {
        preset: (String(node.config.preset ?? 'ocean_beach') as NonNullable<ForgeIREntity['waterConfig']>['preset']),
        width: Number(node.config.width ?? 36),
        depth: Number(node.config.depth ?? 36),
        waveAmplitude: Number(node.config.waveAmplitude ?? 0.18),
        foamIntensity: Number(node.config.foamIntensity ?? 1.05),
      };
    }
    if (isLight3d) {
      irEntity.light3d = {
        lightType: (String(node.config.lightType ?? 'point') as NonNullable<ForgeIREntity['light3d']>['lightType']),
        color: String(node.config.color ?? '#fde68a'),
        intensity: Number(node.config.intensity ?? 18),
        distance: Number(node.config.distance ?? 28),
      };
    }
    if (isLight2d) {
      irEntity.light2d = {
        kind: 'point',
        color: String(node.config.color ?? '#fde68a'),
        intensity: Number(node.config.intensity ?? 1.1),
        radius: Number(node.config.radius ?? 320),
      };
    }
    if (cap?.nativeObjectType === 'ui_widget') {
      const titleText = String(node.config.titleText ?? 'Panel Interactivo');
      const variableName = String(node.config.variableName ?? 'puntos');
      const buttonText = String(node.config.buttonText ?? 'Activar');
      irEntity.uiWidgetSpec = {
        html: `<div class="nx-card">\n  <h3>${titleText}</h3>\n  <p>${variableName}: <span data-nexus-var="${variableName}">0</span></p>\n  <button class="nx-btn" data-nexus-action="event:panel_click">${buttonText}</button>\n</div>`,
      };
    }

    entityByNodeId.set(node.id, irEntity);
  }

  // Host por defecto para capacidades conectadas o sueltas
  const playerEntity = Array.from(entityByNodeId.values()).find((e) => e.isPlayer) ?? null;
  const waterEntity = Array.from(entityByNodeId.values()).find((e) => e.meshShape3d === 'water') ?? null;

  const HOST_IN_PORTS = new Set([
    'actor_in',
    'owner_in',
    'source_in',
    'shooter_in',
    'surface_in',
    'npc_in',
    'giver_in',
    'light_in',
  ]);

  const findHostForCapabilityNode = (capNode: ForgeNode): ForgeIREntity | null => {
    for (const c of doc.connections) {
      if (c.to.nodeId === capNode.id && HOST_IN_PORTS.has(c.to.portId) && entityByNodeId.has(c.from.nodeId)) {
        return entityByNodeId.get(c.from.nodeId)!;
      }
    }
    for (const c of doc.connections) {
      if (c.to.nodeId === capNode.id && c.to.portId !== 'target_in' && entityByNodeId.has(c.from.nodeId)) {
        return entityByNodeId.get(c.from.nodeId)!;
      }
    }
    for (const c of doc.connections) {
      if (
        c.from.nodeId === capNode.id &&
        c.to.portId !== 'damage_in' &&
        c.to.portId !== 'target_in' &&
        entityByNodeId.has(c.to.nodeId)
      ) {
        return entityByNodeId.get(c.to.nodeId)!;
      }
    }
    if (capNode.targetEntityNodeId && entityByNodeId.has(capNode.targetEntityNodeId)) {
      return entityByNodeId.get(capNode.targetEntityNodeId)!;
    }
    return playerEntity ?? Array.from(entityByNodeId.values())[0] ?? null;
  };

  const resolveConnectedTargetEntity = (capNode: ForgeNode): ForgeIREntity | null => {
    const conn = doc.connections.find(
      (c) => c.to.nodeId === capNode.id && c.to.portId === 'target_in' && entityByNodeId.has(c.from.nodeId)
    );
    if (conn) return entityByNodeId.get(conn.from.nodeId)!;
    return playerEntity;
  };

  // 2. Variables globales y recursos
  const variablesMap = new Map<string, ProjectVariable>();
  const ensureVar = (
    name: string,
    type: ProjectVariable['type'],
    initialValue: ProjectVariable['initialValue'],
    persistent = false
  ) => {
    if (!variablesMap.has(name)) {
      variablesMap.set(name, {
        id: stableNativeId('var', name),
        name,
        type,
        scope: 'global',
        initialValue,
        persistent,
      });
    }
  };
  ensureVar('puntos', 'number', 0, false);
  ensureVar('salud', 'number', 100, false);

  const scripts: NexusScriptAsset[] = [];
  const sceneScriptIds: string[] = [];
  const mechanics: GameMechanic[] = [];
  const wiringLinks: WiringLink[] = [];
  let cameraTargetEntityNodeId: string | undefined;
  let activeCamera3dNodeId: string | undefined;
  let camera2dConfigPatch: ForgeIR['camera2dConfigPatch'];
  let lightingPatch: ForgeIR['lightingPatch'];

  for (const node of activeNodes) {
    const cap = getCapabilityDef(node.definitionId, doc);
    if (!cap) continue;

    // Tarjetas personalizadas con código JS -> NexusScriptAsset + vínculos de puertos (__port_*)
    if (node.kind === 'custom-code') {
      const cardDef = doc.customCards.find((c) => c.id === node.definitionId);
      if (cardDef) {
        const asset = compileCustomCardToScriptAsset(cardDef, stableNativeId('scr', cardDef.id));
        if (!scripts.some((s) => s.id === asset.id)) {
          scripts.push(asset);
        }

        const portLinkedMap = new Map<string, string[]>();
        const addPortLink = (portId: string, linkedNodeId: string) => {
          const resolvedId = objIdFor(linkedNodeId);
          const list = portLinkedMap.get(portId) ?? [];
          if (!list.includes(resolvedId)) list.push(resolvedId);
          portLinkedMap.set(portId, list);
        };
        for (const c of doc.connections) {
          if (c.from.nodeId === node.id && (entityByNodeId.has(c.to.nodeId) || nativeObjIdMap.has(c.to.nodeId))) {
            addPortLink(c.from.portId, c.to.nodeId);
          }
          if (c.to.nodeId === node.id && (entityByNodeId.has(c.from.nodeId) || nativeObjIdMap.has(c.from.nodeId))) {
            addPortLink(c.to.portId, c.from.nodeId);
          }
        }
        const portParams: Record<string, string> = {};
        for (const [pid, ids] of portLinkedMap.entries()) {
          portParams[`__port_${pid}`] = ids.join(',');
        }

        if (cardDef.targetScope === 'scene') {
          sceneScriptIds.push(asset.id);
        } else if (cardDef.targetScope === 'entity') {
          const selfEnt = entityByNodeId.get(node.id);
          if (selfEnt) {
            selfEnt.scriptBindings.push({
              scriptId: asset.id,
              params: { ...node.config, ...portParams },
            });
          } else {
            sceneScriptIds.push(asset.id);
          }
        } else {
          const host = findHostForCapabilityNode(node);
          if (host) {
            host.scriptBindings.push({
              scriptId: asset.id,
              params: { ...node.config, ...portParams },
            });
          } else {
            sceneScriptIds.push(asset.id);
            warnings.push(`Tarjeta "${node.label}" vinculada a escena al no haber entidad destino.`);
          }
        }
      }
      continue;
    }

    if (node.definitionId === 'stat.custom_variable') {
      const vName = String(node.config.varName ?? 'estado');
      const vType = String(node.config.varType ?? 'number') as ProjectVariable['type'];
      const vInit =
        vType === 'boolean'
          ? Boolean(node.config.initialValue)
          : vType === 'string'
            ? String(node.config.initialValue ?? '')
            : Number(node.config.initialValue ?? 0);
      ensureVar(vName, vType, vInit, Boolean(node.config.persistent));
      continue;
    }

    if (node.definitionId === 'sys.score') {
      ensureVar('puntos', 'number', Number(node.config.initialScore ?? 0), false);
      continue;
    }

    if (node.definitionId === 'time.day_night') {
      lightingPatch = {
        dayNightEnabled: true,
        timeOfDay: Number(node.config.startHour ?? 9),
        dayCycleSpeed: Number(node.config.cycleSpeed ?? 0.35),
      };
    }

    // Cámara 2D (cam.follow)
    if (node.definitionId === 'cam.follow') {
      const camConn = doc.connections.find((c) => c.to.nodeId === node.id && c.to.portId === 'target_in');
      if (camConn && entityByNodeId.has(camConn.from.nodeId)) {
        cameraTargetEntityNodeId = camConn.from.nodeId;
      } else if (playerEntity) {
        cameraTargetEntityNodeId = playerEntity.nodeId;
      }
      const mode2dRaw = String(node.config.mode2d ?? 'follow_smooth');
      const mode2dMap: Record<string, NonNullable<ForgeIR['camera2dConfigPatch']>['mode']> = {
        follow_smooth: 'follow',
        fixed: 'fixed',
        deadzone: 'deadzone',
        room_snap: 'room_snap',
        follow_isometric: 'isometric',
      };
      camera2dConfigPatch = {
        mode: mode2dMap[mode2dRaw] ?? 'follow',
        lerp: Number(node.config.lerp ?? 0.14),
        zoom: Number(node.config.zoom2d ?? 1),
      };
    }

    // Cámara Inteligente 3D (cam.third_person_3d)
    if (node.definitionId === 'cam.third_person_3d') {
      activeCamera3dNodeId = node.id;
      const camEnt = entityByNodeId.get(node.id);
      const camConn = doc.connections.find((c) => c.to.nodeId === node.id && c.to.portId === 'target_in');
      const targetNodeId =
        camConn && entityByNodeId.has(camConn.from.nodeId)
          ? camConn.from.nodeId
          : playerEntity?.nodeId;
      if (targetNodeId) {
        cameraTargetEntityNodeId = targetNodeId;
      }
      const camMode = String(node.config.mode3d ?? 'third_person_orbit') as SmartCameraConfig['mode'];
      if (camEnt) {
        camEnt.camera3d = {
          isMainCamera: true,
          mode: camMode,
          targetObjectId: targetNodeId ? objIdFor(targetNodeId) : null,
          distance: Number(node.config.distance ?? 7.5),
          offsetY: Number(node.config.heightOffset ?? 2.2),
          dampingFactor: Number(node.config.dampingFactor ?? 0.14),
          collideWithWalls: node.config.collideWithWalls !== false,
          interiorFadeEnabled: node.config.interiorFade !== false,
          interiorFadeOpacity: 0.22,
        };
      }
      continue;
    }

    // Adjuntar comportamientos reales de capacidades a entidades anfitrionas
    if (!cap.nativeObjectType && cap.nativeBehaviors && cap.nativeBehaviors.length > 0) {
      const host = findHostForCapabilityNode(node);
      if (host) {
        const targetEnt = resolveConnectedTargetEntity(node);
        for (const nb of cap.nativeBehaviors) {
          const mergedConfig: Record<string, unknown> = {
            ...(nb.defaults ?? {}),
            ...node.config,
          };
          if (
            targetEnt &&
            (nb.type === 'ai.fsm_enemy' ||
              nb.type === 'chase_player' ||
              nb.type === 'ai.enemy_chaser' ||
              nb.type === 'combat.contact_damage' ||
              nb.type === 'ai.turret_shooter')
          ) {
            mergedConfig.targetObjectId = objIdFor(targetEnt.nodeId);
          }
          host.components.push({
            id: stableNativeId('comp', `${node.id}_${nb.type}`),
            type: nb.type,
            enabled: true,
            config: mergedConfig,
            source: 'forge',
          });
        }
      } else {
        warnings.push(`Capacidad "${node.label}" no tiene entidad anfitriona en escena.`);
      }
    }

    // Reglas nativas personalizadas dentro de ForgeNode
    if (node.ruleSpec) {
      mechanics.push({
        id: stableNativeId('mech', node.id),
        name: node.ruleSpec.name || node.label,
        enabled: true,
        trigger: structuredClone(node.ruleSpec.trigger),
        conditionCombinator: node.ruleSpec.conditionCombinator,
        conditions: structuredClone(node.ruleSpec.conditions),
        conditionGroup: node.ruleSpec.conditionGroup
          ? structuredClone(node.ruleSpec.conditionGroup)
          : undefined,
        actions: structuredClone(node.ruleSpec.actions),
        elseActions: node.ruleSpec.elseActions ? structuredClone(node.ruleSpec.elseActions) : undefined,
        executionMode: node.ruleSpec.executionMode ?? 'always',
        cooldownSec: node.ruleSpec.cooldownSec,
        priority: node.ruleSpec.priority ?? 0,
      });
    }
  }

  // 2b. Completar configuración nativa de Player, Enemy y Vehicle tras adjuntar capacidades
  const MOVEMENT_TYPES = new Set([
    'player_3d',
    'player_platformer',
    'movement.platformer_pro',
    'player_topdown',
    'movement.topdown_8dir',
  ]);

  for (const node of entityNodes) {
    const ent = entityByNodeId.get(node.id);
    if (!ent) continue;

    // Player: si configuró defaultController en el nodo Jugador, aplicarlo si no hay conflicto
    if (ent.isPlayer) {
      const hasMovement = ent.components.some((c) => MOVEMENT_TYPES.has(c.type));
      const ctrlChoice = String(node.config.defaultController ?? 'auto');
      if (!hasMovement && ctrlChoice !== 'none') {
        const chosen =
          ctrlChoice !== 'auto'
            ? ctrlChoice
            : dimResolved === '3d'
              ? 'player_3d'
              : null;
        if (chosen) {
          const defCfg =
            chosen === 'player_3d'
              ? { speed: 6.5, jumpForce: 8.5 }
              : chosen === 'player_platformer' || chosen === 'movement.platformer_pro'
                ? { maxSpeed: 240, jumpForce: 520, gravity: 1280 }
                : { maxSpeed: 220, acceleration: 1500 };
          ent.components.push({
            id: stableNativeId('comp', `${node.id}_ctrl`),
            type: chosen,
            enabled: true,
            config: defCfg,
            source: 'forge',
          });
        }
      }
    }

    // Enemy: garantizar aiAgent + targetObjectId si tiene patrulla/persecución para NavMesh & 3D
    if (ent.isEnemy) {
      const aiComp = ent.components.find(
        (c) =>
          c.type === 'ai.fsm_enemy' ||
          c.type === 'chase_player' ||
          c.type === 'ai.enemy_chaser' ||
          c.type === 'patrol'
      );
      if (aiComp) {
        const directTargetConn = doc.connections.find(
          (c) => c.to.nodeId === node.id && c.to.portId === 'target_in' && entityByNodeId.has(c.from.nodeId)
        );
        const resolvedTargetId = directTargetConn
          ? objIdFor(directTargetConn.from.nodeId)
          : String(aiComp.config.targetObjectId ?? '') ||
            (playerEntity ? objIdFor(playerEntity.nodeId) : undefined);

        if (resolvedTargetId) {
          aiComp.config.targetObjectId = resolvedTargetId;
        }
        const rawDetect = Number(aiComp.config.detectRadius ?? 320);
        const visionRange = rawDetect > 50 ? rawDetect / 18 : rawDetect;
        const rawChase = Number(aiComp.config.chaseSpeed ?? aiComp.config.speed ?? 175);
        const speed = rawChase > 25 ? rawChase / 35 : rawChase;
        const rawStop = Number(aiComp.config.attackRange ?? aiComp.config.stopDistance ?? 48);
        const stoppingDistance = rawStop > 12 ? rawStop / 35 : rawStop;

        if (aiComp.type !== 'patrol') {
          ent.aiAgent = {
            enabled: true,
            mode: 'chase',
            targetObjectId: resolvedTargetId ?? null,
            speed,
            acceleration: Math.max(12, speed * 3),
            stoppingDistance: Math.max(0.85, stoppingDistance * 0.85),
            visionRange,
            maxChaseDistance: visionRange * 1.3,
            visionFovDeg: 360,
            requireLineOfSight: false,
            canJumpObstacles: true,
            maxJumpHeight: 2.1,
            avoidanceRadius: 1.2,
          };
        }
      }
    }

    // Vehicle: construir spec real para buildCompositeVehicleObjects() en 3D
    if (ent.isVehicle) {
      const riderConn = doc.connections.find(
        (c) => c.to.nodeId === node.id && c.to.portId === 'rider_in' && entityByNodeId.has(c.from.nodeId)
      );
      const driverEntity = riderConn ? entityByNodeId.get(riderConn.from.nodeId)! : playerEntity;
      const rawKind = String(node.config.kind ?? 'car');
      const kind3d: VehicleKind3D =
        rawKind === 'mount'
          ? 'horse'
          : (['car', 'moto', 'horse', 'boat', 'plane', 'helicopter', 'spaceship'].includes(rawKind)
              ? (rawKind as VehicleKind3D)
              : 'car');

      ent.vehicleCustomConfig = node.customVehicleConfig ? structuredClone(node.customVehicleConfig) : undefined;
      ent.vehicleBuildSpec = {
        ...(node.customVehicleSpec ?? {}),
        name: String(node.config.name ?? node.label),
        kind: kind3d,
        boatSize: (String(node.config.boatSize ?? 'speedboat') as 'speedboat' | 'medium' | 'ship'),
        planeStyle: (String(node.config.planeStyle ?? 'fighter') as 'fighter' | 'airliner'),
        cameraEnabled: node.config.cameraEnabled !== false,
        createEnterMechanic: true,
        playerObjectId: driverEntity ? objIdFor(driverEntity.nodeId) : undefined,
        waterObjectId: waterEntity ? objIdFor(waterEntity.nodeId) : undefined,
        spawnPos: {
          x: ent.position3d.x,
          y: kind3d === 'plane' ? 2.5 : kind3d === 'spaceship' ? 5.0 : kind3d === 'boat' ? 0.6 : 1.3,
          z: ent.position3d.z,
        },
      };
    }
  }

  // 3. Compilar conexiones hacia GameMechanic reales y WiringLinks de NEXUS
  for (const conn of doc.connections) {
    const fromNode = activeNodes.find((n) => n.id === conn.from.nodeId);
    const toNode = activeNodes.find((n) => n.id === conn.to.nodeId);
    if (!fromNode || !toNode) continue;

    // Recolectable -> Puntuación / Variable / Inventario
    if (
      fromNode.definitionId === 'entity.collectible' &&
      (toNode.definitionId === 'sys.score' || toNode.definitionId === 'stat.custom_variable' || toNode.definitionId === 'econ.inventory')
    ) {
      const colEntity = entityByNodeId.get(fromNode.id);
      const amount = Math.max(1, Number(fromNode.config.amount ?? 1));
      const varTarget =
        toNode.definitionId === 'sys.score'
          ? 'puntos'
          : toNode.definitionId === 'stat.custom_variable'
            ? String(toNode.config.varName ?? 'llaves')
            : String(fromNode.config.itemId ?? 'moneda');
      ensureVar(varTarget, 'number', 0);

      if (colEntity) {
        const colObjId = objIdFor(colEntity.nodeId);
        const mechActions: GameMechanic['actions'] = [
          {
            id: createId('act'),
            type: 'variable.add',
            parameters: {
              variable: varTarget,
              amount,
            },
          },
          {
            id: createId('act'),
            type: 'object.destroy',
            parameters: {
              target: colObjId,
            },
          },
        ];
        if (toNode.definitionId === 'econ.inventory') {
          mechActions.push({
            id: createId('act'),
            type: 'inventory.addItem',
            parameters: {
              itemId: varTarget,
              amount,
            },
          });
          if (playerEntity) {
            wiringLinks.push({
              id: stableNativeId('wl', conn.id),
              sourceObjectId: colObjId,
              sourceBehavior: 'world.resource_node',
              signal: 'onCollected',
              targetObjectId: objIdFor(playerEntity.nodeId),
              targetBehavior: 'inventory.backpack',
              action: 'receiveItem',
              auto: conn.origin === 'auto',
            });
          }
        }
        mechanics.push({
          id: stableNativeId('mech', `collect_${conn.id}`),
          name: `Forge: Recoger "${colEntity.name}" → +${amount} ${varTarget}`,
          enabled: true,
          trigger: {
            event: 'collision.enter',
            sourceObjectId: playerEntity ? objIdFor(playerEntity.nodeId) : undefined,
            target: colObjId,
          },
          conditionCombinator: 'all',
          conditions: [],
          actions: mechActions,
          executionMode: 'always',
          priority: 10,
        });
      }
    }

    // Interruptor -> Puerta / Plataforma
    if (fromNode.definitionId === 'interact.switch' && toNode.definitionId === 'entity.door') {
      const swEnt = entityByNodeId.get(fromNode.id);
      const doorEnt = entityByNodeId.get(toNode.id);
      if (swEnt && doorEnt) {
        const swObjId = objIdFor(swEnt.nodeId);
        const doorObjId = objIdFor(doorEnt.nodeId);
        mechanics.push({
          id: stableNativeId('mech', `sw_door_${conn.id}`),
          name: `Forge: "${swEnt.name}" abre "${doorEnt.name}"`,
          enabled: true,
          trigger: {
            event: 'collision.enter',
            sourceObjectId: playerEntity ? objIdFor(playerEntity.nodeId) : undefined,
            target: swObjId,
          },
          conditionCombinator: 'all',
          conditions: [],
          actions: [
            { id: createId('act'), type: 'state.set', parameters: { target: doorObjId, state: 'open' } },
            { id: createId('act'), type: 'audio.play', parameters: { sound: 'powerup' } },
          ],
          executionMode: 'once',
          priority: 9,
        });
      }
    }

    // Salud en cero -> Derrota
    if (fromNode.definitionId === 'stat.health' && toNode.definitionId === 'goal.health_zero_lose') {
      const host = findHostForCapabilityNode(fromNode);
      mechanics.push({
        id: stableNativeId('mech', `lose_${conn.id}`),
        name: `Forge: Derrota cuando salud de "${host?.name ?? 'Jugador'}" llega a 0`,
        enabled: true,
        trigger: { event: 'health.zero', target: host ? objIdFor(host.nodeId) : undefined },
        conditionCombinator: 'all',
        conditions: [],
        actions: [{ id: createId('act'), type: 'game.defeat', parameters: { message: 'Salud agotada' } }],
        executionMode: 'once',
        priority: 20,
      });
    }

    // Temporizador -> Sobrevivir Victoria
    if (fromNode.definitionId === 'time.timer_cooldown' && toNode.definitionId === 'goal.survive_win') {
      const sec = Number(toNode.config.surviveSec ?? fromNode.config.seconds ?? 45);
      mechanics.push({
        id: stableNativeId('mech', `survive_${conn.id}`),
        name: `Forge: Victoria al sobrevivir ${sec}s`,
        enabled: true,
        trigger: { event: 'time.elapsedReached', intervalSec: sec },
        conditionCombinator: 'all',
        conditions: [],
        actions: [{ id: createId('act'), type: 'game.victory', parameters: { message: 'Tiempo completado' } }],
        executionMode: 'once',
        priority: 15,
      });
    }
  }

  // 4. Metas explícitas de victoria (Puerta con llaves / Meta numérica)
  for (const doorNode of activeNodes.filter((n) => n.definitionId === 'entity.door')) {
    const doorEnt = entityByNodeId.get(doorNode.id);
    if (!doorEnt || !doorNode.config.triggersVictory) continue;
    const reqKeys = Number(doorNode.config.requiresKeys ?? 0);
    const keyVar = String(doorNode.config.keyVarName ?? 'llaves');
    if (reqKeys > 0) ensureVar(keyVar, 'number', 0);

    mechanics.push({
      id: stableNativeId('mech', `door_win_${doorNode.id}`),
      name:
        reqKeys > 0
          ? `Forge: Cruzar "${doorEnt.name}" con ${reqKeys} ${keyVar}`
          : `Forge: Cruzar "${doorEnt.name}" → Victoria`,
      enabled: true,
      trigger: {
        event: 'collision.enter',
        sourceObjectId: playerEntity ? objIdFor(playerEntity.nodeId) : undefined,
        target: objIdFor(doorEnt.nodeId),
      },
      conditionCombinator: 'all',
      conditions:
        reqKeys > 0
          ? [
              {
                id: createId('cond'),
                type: 'variable.compare',
                variable: keyVar,
                operator: '>=',
                value: reqKeys,
              },
            ]
          : [],
      actions: [{ id: createId('act'), type: 'game.victory', parameters: { message: 'Salida alcanzada' } }],
      executionMode: 'once',
      priority: 15,
    });
  }

  for (const goalNode of activeNodes.filter((n) => n.definitionId === 'goal.collect_win')) {
    const vName = String(goalNode.config.variableName ?? 'puntos');
    const targetVal = Number(goalNode.config.targetValue ?? 3);
    ensureVar(vName, 'number', 0);
    mechanics.push({
      id: stableNativeId('mech', `goal_win_${goalNode.id}`),
      name: `Forge: Victoria al lograr ${vName} >= ${targetVal}`,
      enabled: true,
      trigger: { event: 'variable.threshold', variable: vName, threshold: targetVal },
      conditionCombinator: 'all',
      conditions: [
        {
          id: createId('cond'),
          type: 'variable.compare',
          variable: vName,
          operator: '>=',
          value: targetVal,
        },
      ],
      actions: [{ id: createId('act'), type: 'game.victory', parameters: { message: `Meta ${vName} alcanzada` } }],
      executionMode: 'once',
      priority: 1,
    });
  }

  // Conectar HUD text_counter en entidades de UI
  for (const hudNode of activeNodes.filter((n) => n.definitionId === 'ui.hud_bar')) {
    const hudEnt = entityByNodeId.get(hudNode.id);
    const vName = String(hudNode.config.variableName ?? 'puntos');
    const prefix = String(hudNode.config.labelPrefix ?? 'Puntos');
    ensureVar(vName, 'number', 0);
    if (hudEnt) {
      mechanics.push({
        id: stableNativeId('mech', `hud_${hudNode.id}`),
        name: `Forge: Actualizar HUD "${hudEnt.name}" con "${vName}"`,
        enabled: true,
        trigger: { event: 'variable.changed', variable: vName },
        conditionCombinator: 'all',
        conditions: [],
        actions: [
          {
            id: createId('act'),
            type: 'ui.setText',
            parameters: {
              target: objIdFor(hudEnt.nodeId),
              text: `${prefix}: {${vName}}`,
            },
          },
        ],
        executionMode: 'always',
        priority: 2,
      });
    }
  }

  return {
    schemaVersion: doc.schemaVersion,
    dimension: doc.dimension,
    targetSceneId,
    entities: Array.from(entityByNodeId.values()),
    variables: Array.from(variablesMap.values()),
    mechanics,
    wiringLinks,
    scripts,
    sceneScriptIds,
    goals: structuredClone(doc.goals),
    lightingPatch,
    cameraTargetEntityNodeId,
    activeCamera3dNodeId,
    camera2dConfigPatch,
    supportMatrix: validation.supportSummary,
    warnings,
  };
}
