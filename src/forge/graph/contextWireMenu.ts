import type {
  ForgeAdapterDef,
  ForgeCapabilityDef,
  ForgeCategoryId,
  ForgeDimension,
  ForgeDocument,
  ForgeNode,
  ForgePortDef,
  PortFlow,
} from '../model/forgeTypes';
import { getCapabilityDef, resolveAllCapabilities } from '../registry/capacityRegistry';
import { connectPortsExplicitly, insertCapabilityNode } from './graphOperations';
import { evaluatePortCompatibility, type PortMatchReason } from './portMatcher';

export const WIRE_MENU_CARD_WIDTH_OFFSET = 248;

export interface WireGraphContextSummary {
  originNodeId: string;
  originDefId: string;
  originPortId: string;
  originDirection: 'in' | 'out';
  upstreamLabels: string[];
  downstreamLabels: string[];
  connectedDefIds: Set<string>;
  sceneDefIds: Set<string>;
  hasMovementController: boolean;
  hasCamera: boolean;
  hasHealth: boolean;
  hasInventory: boolean;
  hasScore: boolean;
  hasEnemyAI: boolean;
  hasDamageEmitter: boolean;
  hasFeedback: boolean;
  hasGoal: boolean;
  hasVehicle: boolean;
  hasPlayerInScene: boolean;
  hasCollectibleInScene: boolean;
  hasEnemyInScene: boolean;
  portSaturatedByLabel?: string;
}

export interface WireCompanionBind {
  existingNodeId: string;
  existingNodeLabel: string;
  existingPortId: string;
  existingPortLabel: string;
  newCardPortId: string;
  newCardPortLabel: string;
}

export interface WireCompanionSpawn {
  capId: string;
  capName: string;
  capPortId: string;
  newCardPortId: string;
}

export interface WireBridgeAction {
  viaCapId: string;
  viaCapName: string;
  originToViaPortId: string;
  viaToTargetPortId: string;
}

export interface WireMenuExistingTarget {
  kind: 'existing';
  nodeId: string;
  nodeLabel: string;
  ownerLabel?: string;
  definitionId: string;
  category: ForgeCategoryId;
  port: ForgePortDef;
  score: number;
  matchType: 'direct' | 'adapter' | 'subtype' | 'contextual' | 'bridge';
  adapter?: ForgeAdapterDef;
  bridge?: WireBridgeAction;
  reason: PortMatchReason;
  explanation: string;
  contextHint: string;
  alreadyInScene: boolean;
  contextBadge?: string;
}

export type WireRecommendationTier = 'recommended' | 'compatible' | 'redundant';

export interface WireMenuCatalogOption {
  kind: 'spawn';
  optionKey: string;
  cap: ForgeCapabilityDef;
  targetPort: ForgePortDef;
  compatiblePortCount: number;
  score: number;
  matchType: 'direct' | 'adapter' | 'subtype' | 'contextual';
  adapter?: ForgeAdapterDef;
  tier: WireRecommendationTier;
  contextBadge?: string;
  contextReason: string;
  redundancyWarning?: string;
  companionBind?: WireCompanionBind;
  companionSpawn?: WireCompanionSpawn;
}

export interface WireContextMenuData {
  originNode: ForgeNode;
  originCap: ForgeCapabilityDef;
  originPort: ForgePortDef;
  contextSummary: WireGraphContextSummary;
  existingTargets: WireMenuExistingTarget[];
  recommendedOptions: WireMenuCatalogOption[];
  compatibleOptions: WireMenuCatalogOption[];
  redundantOptions: WireMenuCatalogOption[];
  totalCompatibleCount: number;
}

const MOVEMENT_CONTROLLER_DEFS = new Set([
  'move.platformer',
  'move.topdown',
  'move.player_3d',
  'beh.player_platformer',
  'beh.player_topdown',
  'beh.player_3d',
  'beh.movement.platformer_pro',
  'beh.movement.topdown_8dir',
]);

const CAMERA_DEFS = new Set(['cam.follow', 'cam.third_person_3d', 'beh.juice.camera_follow']);

const ENEMY_AI_DEFS = new Set([
  'move.patrol_chase',
  'beh.ai.fsm_enemy',
  'beh.ai.enemy_chaser',
  'beh.patrol',
  'beh.chase_player',
  'beh.movement.path_waypoints',
]);

export const SINGLETON_CAPABILITY_IDS = new Set<string>([
  'entity.player',
  'sys.score',
  'econ.inventory',
  'cam.follow',
  'cam.third_person_3d',
  'ui.hud_bar',
  'time.day_night',
  'goal.health_zero_lose',
  'goal.collect_win',
  'goal.survive_win',
  'goal.exit_win',
]);

const NATURAL_COMPANION_ENTITY_BY_CAP: Record<string, string> = {
  'combat.contact_damage': 'entity.enemy',
  'combat.projectile': 'entity.enemy',
  'move.patrol_chase': 'entity.enemy',
  'interact.dialogue': 'entity.npc',
  'econ.shop': 'entity.npc',
  'econ.quest': 'entity.npc',
  'world.moving_platform': 'entity.platform_ground',
  'world.surface_rule': 'entity.platform_ground',
};

const COMPANION_PORT_PRIORITY_IDS = new Set<string>([
  'source_in',
  'actor_in',
  'owner_in',
  'shooter_in',
  'npc_in',
  'giver_in',
  'collector_in',
  'rider_in',
  'terrain_in',
  'surface_in',
  'target_in',
  'resources_in',
  'currency_in',
  'damage_out',
  'health_out',
  'on_zero',
  'on_collected',
  'on_entered',
  'on_elapsed',
  'on_defeated',
  'score_out',
  'resource_out',
  'condition_in',
  'health_zero_in',
  'door_event_in',
  'timer_in',
  'unlock_in',
  'binding_in',
]);

const ONE_HOP_BRIDGE_CAPABILITY_IDS = [
  'combat.contact_damage',
  'stat.health',
  'sys.score',
  'econ.inventory',
  'move.patrol_chase',
  'combat.projectile',
  'econ.loot_drop',
] as const;

function isCapabilityDimensionSupported(cap: ForgeCapabilityDef, docDim: ForgeDimension): boolean {
  if (docDim === 'hybrid') return true;
  if (!cap.dimensions.includes(docDim)) return false;
  const supportStatus = docDim === '3d' ? cap.support.dim3d : cap.support.dim2d;
  return supportStatus !== 'unsupported';
}

function classifyMatchType(
  reason: PortMatchReason,
  adapter?: ForgeAdapterDef
): 'direct' | 'adapter' | 'subtype' | 'contextual' {
  if (adapter || reason === 'declared_adapter') return 'adapter';
  if (reason === 'exact_type_and_role') return 'direct';
  if (reason === 'permitted_subtype') return 'subtype';
  return 'contextual';
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function resolveNodeOwnerEntityLabel(doc: ForgeDocument, node: ForgeNode): string | undefined {
  if (node.kind === 'entity') return undefined;
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const conn of doc.connections) {
    if (conn.to.nodeId === node.id) {
      const src = nodeById.get(conn.from.nodeId);
      if (src?.kind === 'entity') return src.label;
    }
    if (conn.from.nodeId === node.id) {
      const dst = nodeById.get(conn.to.nodeId);
      if (dst?.kind === 'entity') return dst.label;
    }
  }
  return undefined;
}

function doesEntityAlreadyHaveCapability(
  doc: ForgeDocument,
  entityNodeId: string,
  capId: string
): boolean {
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const c of doc.connections) {
    if (c.from.nodeId === entityNodeId) {
      const other = nodeById.get(c.to.nodeId);
      if (other?.definitionId === capId) return true;
    }
    if (c.to.nodeId === entityNodeId) {
      const other = nodeById.get(c.from.nodeId);
      if (other?.definitionId === capId) return true;
    }
  }
  return false;
}

function areNodesAlreadyConnected(doc: ForgeDocument, aId: string, bId: string): boolean {
  return doc.connections.some(
    (c) =>
      (c.from.nodeId === aId && c.to.nodeId === bId) ||
      (c.from.nodeId === bId && c.to.nodeId === aId)
  );
}

function scoreCompanionSemanticFit(
  originNode: ForgeNode,
  cap: ForgeCapabilityDef,
  compPort: ForgePortDef,
  candNode: ForgeNode,
  candPort: ForgePortDef
): number {
  const capId = cap.id;
  const candDef = candNode.definitionId;
  const origDef = originNode.definitionId;

  // Evitar auto-asignar el jugador como fuente de peligro contra sí mismo
  if (capId === 'combat.contact_damage' && compPort.id === 'source_in') {
    if (candDef === 'entity.player' && (origDef === 'entity.player' || origDef === 'stat.health')) {
      return -100;
    }
    if (candDef === 'entity.enemy') return 55;
    if (candDef === 'entity.zone_trigger') return 32;
    if (candDef === 'entity.npc') return 5;
  }

  if (capId === 'combat.contact_damage' && compPort.id === 'damage_out') {
    if (candDef === 'entity.player' && candPort.id === 'damage_in') return 55;
    if (candDef === 'combat.destructible') return 30;
  }

  if ((capId === 'move.patrol_chase' || ENEMY_AI_DEFS.has(capId)) && compPort.id === 'actor_in') {
    if (candDef === 'entity.player') return -100;
    if (candDef === 'entity.enemy') return 55;
    if (candDef === 'entity.npc') return 28;
  }

  if ((capId === 'move.patrol_chase' || ENEMY_AI_DEFS.has(capId)) && compPort.id === 'target_in') {
    if (candDef === 'entity.player') return 55;
    if (candDef === 'entity.enemy') return -50;
  }

  if (
    (capId === 'interact.dialogue' || capId === 'econ.shop' || capId === 'econ.quest') &&
    (compPort.id === 'npc_in' || compPort.id === 'giver_in')
  ) {
    if (candDef === 'entity.npc') return 52;
    if (candDef === 'entity.player') return -80;
  }

  if (
    (capId === 'econ.inventory' || capId === 'stat.vitals' || MOVEMENT_CONTROLLER_DEFS.has(capId)) &&
    (compPort.id === 'owner_in' || compPort.id === 'actor_in')
  ) {
    if (candDef === 'entity.player') return 55;
    return -20;
  }

  if (capId === 'stat.health' && compPort.id === 'actor_in') {
    if (candDef === 'entity.player') return origDef === 'entity.enemy' ? -10 : 48;
    if (candDef === 'entity.enemy') return 42;
    if (candDef === 'entity.npc') return 18;
    return -10;
  }

  if (CAMERA_DEFS.has(capId) && compPort.id === 'target_in') {
    if (candDef === 'entity.player') return 54;
    if (candDef === 'entity.vehicle') return 44;
    return -10;
  }

  if (capId === 'entity.vehicle' && compPort.id === 'rider_in') {
    if (candDef === 'entity.player') return 56;
    return -40;
  }

  if (capId === 'sys.score' && compPort.id === 'delta_in') {
    if (candDef === 'entity.collectible') return 45;
    if (candDef === 'entity.enemy') return 35;
    if (candDef === 'econ.loot_drop') return 38;
  }

  if (cap.combinesWith.includes(candDef)) return 32;
  const candCap = getCapabilityDef(candDef);
  if (candCap?.combinesWith.includes(capId)) return 28;
  if (candNode.kind === 'custom-code' || cap.kind === 'custom-code') return 18;
  if (compPort.required) return 12;
  return 4;
}

/**
 * Analiza lo que ya está conectado ANTES (upstream) y DETRÁS (downstream) del nodo origen,
 * incluyendo si el nodo origen es una capacidad ligada a una entidad anfitriona.
 */
export function analyzeWireGraphContext(
  doc: ForgeDocument,
  originNode: ForgeNode,
  originPort: ForgePortDef
): WireGraphContextSummary {
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const upstreamIds = new Set<string>();
  const downstreamIds = new Set<string>();

  for (const conn of doc.connections) {
    if (conn.to.nodeId === originNode.id) upstreamIds.add(conn.from.nodeId);
    if (conn.from.nodeId === originNode.id) downstreamIds.add(conn.to.nodeId);
  }

  // Si originNode es una capacidad conectada a una entidad anfitriona (ej. IA <- Enemigo, o Recolectable <- Jugador),
  // también consideramos las demás conexiones de esa entidad anfitriona para entender el contexto completo.
  const twoHopIds = new Set<string>([originNode.id, ...upstreamIds, ...downstreamIds]);
  for (const uid of upstreamIds) {
    const upNode = nodeById.get(uid);
    if (!upNode || upNode.kind !== 'entity') continue;
    for (const conn of doc.connections) {
      if (conn.from.nodeId === uid) twoHopIds.add(conn.to.nodeId);
      if (conn.to.nodeId === uid) twoHopIds.add(conn.from.nodeId);
    }
  }

  const connectedDefIds = new Set<string>();
  for (const nid of twoHopIds) {
    if (nid === originNode.id) continue;
    const n = nodeById.get(nid);
    if (n) connectedDefIds.add(n.definitionId);
  }

  const sceneDefIds = new Set(doc.nodes.map((n) => n.definitionId));

  const upstreamLabels = Array.from(upstreamIds)
    .map((id) => nodeById.get(id)?.label)
    .filter((v): v is string => Boolean(v));
  const downstreamLabels = Array.from(downstreamIds)
    .map((id) => nodeById.get(id)?.label)
    .filter((v): v is string => Boolean(v));

  const defaultCtrl =
    typeof originNode.config.defaultController === 'string'
      ? originNode.config.defaultController
      : 'auto';
  const hasExplicitDefaultCtrl =
    originNode.definitionId === 'entity.player' &&
    defaultCtrl !== 'auto' &&
    defaultCtrl !== 'none';

  const hasMovementController =
    hasExplicitDefaultCtrl ||
    Array.from(connectedDefIds).some((id) => MOVEMENT_CONTROLLER_DEFS.has(id));
  const hasCamera = Array.from(connectedDefIds).some((id) => CAMERA_DEFS.has(id));
  const hasHealth =
    connectedDefIds.has('stat.health') || connectedDefIds.has('beh.combat.health_system');
  const hasInventory =
    connectedDefIds.has('econ.inventory') || connectedDefIds.has('beh.inventory.backpack');
  const hasScore = connectedDefIds.has('sys.score');
  const hasEnemyAI = Array.from(connectedDefIds).some((id) => ENEMY_AI_DEFS.has(id));
  const hasDamageEmitter =
    connectedDefIds.has('combat.contact_damage') ||
    connectedDefIds.has('beh.combat.contact_damage') ||
    connectedDefIds.has('combat.projectile');
  const hasFeedback =
    connectedDefIds.has('fx.feedback_pack') || connectedDefIds.has('beh.juice.sound_on_collision');
  const hasGoal = Array.from(connectedDefIds).some((id) => id.startsWith('goal.'));
  const hasVehicle =
    connectedDefIds.has('entity.vehicle') || connectedDefIds.has('beh.vehicle.mount');

  let portSaturatedByLabel: string | undefined;
  if (originPort.cardinality === 'one') {
    const existingConn = doc.connections.find((c) =>
      originPort.direction === 'out'
        ? c.from.nodeId === originNode.id && c.from.portId === originPort.id
        : c.to.nodeId === originNode.id && c.to.portId === originPort.id
    );
    if (existingConn) {
      const otherId =
        originPort.direction === 'out' ? existingConn.to.nodeId : existingConn.from.nodeId;
      portSaturatedByLabel = nodeById.get(otherId)?.label ?? 'otra tarjeta';
    }
  }

  return {
    originNodeId: originNode.id,
    originDefId: originNode.definitionId,
    originPortId: originPort.id,
    originDirection: originPort.direction,
    upstreamLabels,
    downstreamLabels,
    connectedDefIds,
    sceneDefIds,
    hasMovementController,
    hasCamera,
    hasHealth,
    hasInventory,
    hasScore,
    hasEnemyAI,
    hasDamageEmitter,
    hasFeedback,
    hasGoal,
    hasVehicle,
    hasPlayerInScene: sceneDefIds.has('entity.player'),
    hasCollectibleInScene: sceneDefIds.has('entity.collectible'),
    hasEnemyInScene: sceneDefIds.has('entity.enemy'),
    portSaturatedByLabel,
  };
}

function evaluateCatalogOptionContext(
  doc: ForgeDocument,
  originNode: ForgeNode,
  originPort: ForgePortDef,
  cap: ForgeCapabilityDef,
  targetPort: ForgePortDef,
  baseScore: number,
  ctx: WireGraphContextSummary
): {
  adjustedScore: number;
  tier: WireRecommendationTier;
  contextBadge?: string;
  contextReason: string;
  redundancyWarning?: string;
} {
  let bonus = 0;
  let tier: WireRecommendationTier = 'compatible';
  let contextBadge: string | undefined;
  let contextReason = `${cap.servesFor}`;
  let redundancyWarning: string | undefined;

  const origDef = originNode.definitionId;
  const originCap = getCapabilityDef(origDef, doc);
  const explicitPair =
    Boolean(originCap?.combinesWith.includes(cap.id)) ||
    cap.combinesWith.includes(origDef);

  // 1. Detectar redundancia o conflicto según lo que YA está conectado
  if (
    origDef === 'entity.player' &&
    MOVEMENT_CONTROLLER_DEFS.has(cap.id) &&
    ctx.hasMovementController
  ) {
    return {
      adjustedScore: baseScore - 70,
      tier: 'redundant',
      redundancyWarning: 'Ya tiene movimiento asignado',
      contextReason: `El jugador ya cuenta con control de movimiento (${
        originNode.config.defaultController && originNode.config.defaultController !== 'auto'
          ? String(originNode.config.defaultController)
          : 'tarjeta conectada'
      }).`,
    };
  }

  if (ctx.connectedDefIds.has(cap.id) && cap.id !== 'rule.custom') {
    const isSingletonOnActor =
      CAMERA_DEFS.has(cap.id) ||
      cap.id === 'stat.health' ||
      cap.id === 'stat.vitals' ||
      cap.id === 'econ.inventory' ||
      ENEMY_AI_DEFS.has(cap.id) ||
      cap.id === 'combat.contact_damage' ||
      cap.id === 'sys.score';
    if (isSingletonOnActor) {
      return {
        adjustedScore: baseScore - 60,
        tier: 'redundant',
        redundancyWarning: 'Ya conectado aquí',
        contextReason: `"${originNode.label}" ya está enlazado con ${cap.name}.`,
      };
    }
  }

  // 2. Inteligencia contextual por tipo de tarjeta origen y cadena arriba/abajo
  // A) Desde Objeto Recolectable / Recurso
  if (origDef === 'entity.collectible') {
    if (originPort.id === 'on_collected') {
      if (cap.id === 'sys.score' && !ctx.hasScore) {
        bonus += 55;
        tier = 'recommended';
        contextBadge = 'Ideal · Destino';
        contextReason = 'Suma puntos automáticamente cada vez que el jugador recoge este objeto.';
      } else if (cap.id === 'econ.inventory' && !ctx.hasInventory) {
        bonus += 52;
        tier = 'recommended';
        contextBadge = 'Ideal · Mochila';
        contextReason = 'Guarda el objeto recogido en el inventario para usarlo luego o fabricar.';
      } else if (cap.id === 'fx.feedback_pack' && !ctx.hasFeedback) {
        bonus += 38;
        tier = 'recommended';
        contextBadge = 'Feedback';
        contextReason = 'Reproduce sonido de moneda y partículas al recoger el objeto.';
      } else if (cap.id === 'entity.door') {
        bonus += 34;
        tier = 'recommended';
        contextBadge = 'Llave → Puerta';
        contextReason = 'Usa el objeto recolectable para desbloquear la puerta de salida.';
      } else if (cap.id === 'entity.player' && !ctx.hasPlayerInScene) {
        bonus += 45;
        tier = 'recommended';
        contextBadge = 'Falta Jugador';
        contextReason = 'Añade un Jugador que pueda recoger este objeto en la escena.';
      }
    } else if (originPort.id === 'collector_in' && cap.id === 'entity.player') {
      bonus += ctx.hasPlayerInScene ? 22 : 55;
      tier = 'recommended';
      contextBadge = 'Quien recoge';
      contextReason = 'Define qué jugador activa la recolección al tocar este objeto.';
    }
  }

  // B) Desde Jugador
  if (origDef === 'entity.player') {
    if (originPort.id === 'actor') {
      if (!ctx.hasMovementController && MOVEMENT_CONTROLLER_DEFS.has(cap.id)) {
        const dimMatchBoost =
          (doc.dimension === '3d' && cap.id === 'move.player_3d') ||
          (doc.dimension === '2d' && (cap.id === 'move.platformer' || cap.id === 'move.topdown'));
        bonus += dimMatchBoost ? 60 : 30;
        tier = 'recommended';
        contextBadge = 'Falta control';
        contextReason = 'El jugador aún no tiene tarjeta de movimiento conectada.';
      } else if (!ctx.hasCamera && CAMERA_DEFS.has(cap.id)) {
        const rightCam =
          (doc.dimension === '3d' && cap.id === 'cam.third_person_3d') ||
          (doc.dimension === '2d' && cap.id === 'cam.follow');
        if (rightCam) {
          bonus += 54;
          tier = 'recommended';
          contextBadge = 'Falta cámara';
          contextReason = `Sigue al jugador automáticamente con cámara ${doc.dimension.toUpperCase()}.`;
        }
      } else if (!ctx.hasHealth && cap.id === 'stat.health') {
        bonus += 48;
        tier = 'recommended';
        contextBadge = 'Supervivencia';
        contextReason = 'Añade barra de salud para recibir daño de enemigos y perder al llegar a 0.';
      } else if (ctx.hasCollectibleInScene && !ctx.hasInventory && cap.id === 'econ.inventory') {
        bonus += 50;
        tier = 'recommended';
        contextBadge = 'Tienes recolectables';
        contextReason = 'Ya hay recolectables en escena: añade Mochila para guardar lo que recoja.';
      } else if (!ctx.hasVehicle && cap.id === 'entity.vehicle') {
        bonus += 40;
        tier = 'recommended';
        contextBadge = 'Chofer (Tecla E)';
        contextReason = 'Crea un vehículo real editable y conecta al jugador como conductor.';
      } else if (ctx.hasCollectibleInScene && cap.id === 'entity.collectible') {
        bonus += 10;
      } else if (cap.id === 'entity.collectible') {
        bonus += 32;
        tier = 'recommended';
        contextBadge = 'Recompensa';
        contextReason = 'Añade monedas o llaves para que el jugador las recoja.';
      } else if (doc.dimension === '2d' && cap.id === 'combat.projectile') {
        bonus += 26;
        tier = 'recommended';
        contextBadge = 'Ataque';
        contextReason = 'Permite que el jugador dispare proyectiles con una tecla.';
      }
    } else if (originPort.id === 'item_in' && cap.id === 'entity.collectible') {
      bonus += 55;
      tier = 'recommended';
      contextBadge = 'Fuente de ítem';
      contextReason = 'Crea un objeto recolectable conectado directamente a este jugador.';
    } else if (originPort.id === 'damage_in' && cap.id === 'combat.contact_damage') {
      bonus += 54;
      tier = 'recommended';
      contextBadge = 'Fuente de daño';
      contextReason = 'Añade daño por contacto que hiere al jugador al colisionar.';
    }
  }

  // C) Desde Enemigo o IA de Enemigo
  if (origDef === 'entity.enemy') {
    if (originPort.id === 'actor') {
      if (!ctx.hasEnemyAI && (cap.id === 'move.patrol_chase' || cap.id === 'beh.ai.fsm_enemy')) {
        bonus += 58;
        tier = 'recommended';
        contextBadge = 'Falta IA';
        contextReason = 'Hace que este enemigo patrulle, detecte y persiga al jugador.';
      } else if (!ctx.hasDamageEmitter && cap.id === 'combat.contact_damage') {
        bonus += 55;
        tier = 'recommended';
        contextBadge = ctx.hasEnemyAI ? 'Completa ataque' : 'Ataque';
        contextReason = ctx.hasEnemyAI
          ? 'Tu enemigo ya patrulla/persigue: falta el daño al alcanzar al jugador.'
          : 'Inflige daño real al jugador cuando el enemigo lo alcanza.';
      } else if (!ctx.hasHealth && cap.id === 'stat.health') {
        bonus += 36;
        tier = 'recommended';
        contextBadge = 'Salud enemigo';
        contextReason = 'Permite que el enemigo reciba daño y pueda ser derrotado.';
      }
    } else if (originPort.id === 'target_in' && cap.id === 'entity.player') {
      bonus += 60;
      tier = 'recommended';
      contextBadge = 'Objetivo natural';
      contextReason = 'Marca al Jugador como presa u objetivo principal de este enemigo.';
    } else if (originPort.id === 'on_defeated') {
      if (cap.id === 'econ.loot_drop' || cap.id === 'sys.score') {
        bonus += 50;
        tier = 'recommended';
        contextBadge = 'Recompensa';
        contextReason = 'Entrega botín o puntos cuando el enemigo es derrotado.';
      }
    }
  }

  if (origDef === 'move.patrol_chase' || origDef === 'beh.ai.fsm_enemy') {
    if (originPort.id === 'target_in' && cap.id === 'entity.player') {
      bonus += 58;
      tier = 'recommended';
      contextBadge = 'Objetivo IA';
      contextReason = 'Conecta al Jugador para que la IA lo detecte y lo persiga.';
    } else if (originPort.id === 'actor_in' && cap.id === 'entity.enemy') {
      bonus += 58;
      tier = 'recommended';
      contextBadge = 'Dueño IA';
      contextReason = 'Asigna esta patrulla/persecución a un Enemigo nuevo.';
    }
  }

  // D) Desde Vehículo
  if (origDef === 'entity.vehicle') {
    if (originPort.id === 'rider_in' && cap.id === 'entity.player') {
      bonus += 56;
      tier = 'recommended';
      contextBadge = 'Conductor';
      contextReason = 'Permite que el Jugador suba y conduzca con la tecla E.';
    } else if (originPort.id === 'cam_out' && CAMERA_DEFS.has(cap.id)) {
      bonus += 52;
      tier = 'recommended';
      contextBadge = 'Cámara vehículo';
      contextReason = 'Configura la cámara para enfocar el vehículo al conducir.';
    }
  }

  // E) Desde Salud / Puntuación / Inventario / Daño / Puerta / UI
  if (origDef === 'stat.health') {
    if (originPort.id === 'on_zero' && cap.id === 'goal.health_zero_lose') {
      bonus += 56;
      tier = 'recommended';
      contextBadge = 'Cierra partida';
      contextReason = 'Activa la derrota real del juego cuando la salud llega a 0.';
    } else if (originPort.id === 'health_out' && (cap.id === 'ui.hud_bar' || cap.id === 'entity.ui_widget')) {
      bonus += 48;
      tier = 'recommended';
      contextBadge = 'Mostrar vida';
      contextReason = 'Muestra la salud en pantalla dentro del HUD o Widget UI.';
    }
  }

  if ((origDef === 'sys.score' || origDef === 'econ.inventory' || origDef === 'stat.custom_variable') && originPort.direction === 'out') {
    if (cap.id === 'goal.collect_win' && !ctx.hasGoal) {
      bonus += 54;
      tier = 'recommended';
      contextBadge = 'Meta victoria';
      contextReason = 'Define la meta de victoria cuando este recurso o puntuación alcance el objetivo.';
    } else if (cap.id === 'econ.crafting' && origDef === 'econ.inventory') {
      bonus += 46;
      tier = 'recommended';
      contextBadge = 'Fabricación';
      contextReason = 'Usa los recursos acumulados en la mochila para fabricar herramientas.';
    } else if (cap.id === 'ui.hud_bar' || cap.id === 'entity.ui_widget') {
      bonus += 40;
      tier = 'recommended';
      contextBadge = 'HUD en vivo';
      contextReason = 'Muestra la puntuación o cantidad actual al jugador.';
    }
  }

  if (origDef === 'combat.contact_damage' && originPort.id === 'damage_out') {
    if (cap.id === 'entity.player' || cap.id === 'stat.health') {
      bonus += 54;
      tier = 'recommended';
      contextBadge = 'Receptor';
      contextReason = 'Define qué actor o sistema de salud recibe este daño.';
    }
  }

  if (origDef === 'entity.door' && originPort.id === 'on_entered' && cap.id === 'goal.exit_win') {
    bonus += 58;
    tier = 'recommended';
    contextBadge = 'Meta salida';
    contextReason = 'Declara la victoria oficial al cruzar esta puerta.';
  }

  // F) Reglas genéricas de boost si combina explícitamente o es tarjeta personalizada JS
  if (tier === 'compatible' && explicitPair) {
    bonus += 20;
    tier = 'recommended';
    contextBadge = 'Combinación natural';
  }
  if (cap.kind === 'custom-code') {
    bonus += 12;
    if (!contextBadge) contextBadge = 'Código JS';
  }
  if (targetPort.required) {
    bonus += 6;
  }

  return {
    adjustedScore: baseScore + bonus,
    tier,
    contextBadge,
    contextReason,
    redundancyWarning,
  };
}

/**
 * Busca si al crear `cap` (y conectarlo a `originNode.originPort -> cap.targetPort`),
 * otro puerto secundario de `cap` se puede auto-enlazar a una tarjeta YA EXISTENTE en el lienzo
 * (por ejemplo: Jugador.Recibir daño -> Daño por contacto <- Enemigo ya en escena).
 */
function findCompanionBindsForSpawnedCap(
  doc: ForgeDocument,
  originNode: ForgeNode,
  originPort: ForgePortDef,
  cap: ForgeCapabilityDef,
  targetPort: ForgePortDef
): Array<{ bind: WireCompanionBind; score: number }> {
  const secondaryPorts = cap.ports.filter(
    (p) =>
      p.id !== targetPort.id &&
      (p.required || COMPANION_PORT_PRIORITY_IDS.has(p.id))
  );
  if (secondaryPorts.length === 0) return [];

  const syntheticNode: ForgeNode = {
    id: '__wire_companion_probe__',
    definitionId: cap.id,
    definitionVersion: cap.version,
    kind: cap.kind,
    label: cap.name,
    config: {},
    position: { x: 0, y: 0 },
    locked: false,
    enabled: true,
    origin: 'user',
  };
  const syntheticDoc: ForgeDocument = {
    ...doc,
    nodes: [...doc.nodes, syntheticNode],
    connections: [
      ...doc.connections,
      originPort.direction === 'out'
        ? {
            id: '__probe_c__',
            from: { nodeId: originNode.id, portId: originPort.id },
            to: { nodeId: syntheticNode.id, portId: targetPort.id },
            origin: 'user' as const,
          }
        : {
            id: '__probe_c__',
            from: { nodeId: syntheticNode.id, portId: targetPort.id },
            to: { nodeId: originNode.id, portId: originPort.id },
            origin: 'user' as const,
          },
    ],
  };

  const results: Array<{ bind: WireCompanionBind; score: number }> = [];
  const seenNodeIds = new Set<string>();

  for (const compPort of secondaryPorts) {
    for (const cand of doc.nodes) {
      if (!cand.enabled || cand.id === originNode.id) continue;
      if (cand.kind === 'entity' && doesEntityAlreadyHaveCapability(doc, cand.id, cap.id)) continue;

      const candCap = getCapabilityDef(cand.definitionId, doc);
      if (!candCap) continue;

      for (const candPort of candCap.ports) {
        if (candPort.direction === compPort.direction) continue;
        const check =
          compPort.direction === 'in'
            ? evaluatePortCompatibility(syntheticDoc, cand, candPort, syntheticNode, compPort)
            : evaluatePortCompatibility(syntheticDoc, syntheticNode, compPort, cand, candPort);
        if (!check.compatible) continue;

        const semanticBoost = scoreCompanionSemanticFit(originNode, cap, compPort, cand, candPort);
        if (semanticBoost < 0) continue;

        const total = check.score + semanticBoost + (compPort.required ? 15 : 0);
        if (!seenNodeIds.has(`${cand.id}_${compPort.id}`)) {
          seenNodeIds.add(`${cand.id}_${compPort.id}`);
          results.push({
            bind: {
              existingNodeId: cand.id,
              existingNodeLabel: cand.label,
              existingPortId: candPort.id,
              existingPortLabel: candPort.label,
              newCardPortId: compPort.id,
              newCardPortLabel: compPort.label,
            },
            score: total,
          });
        }
      }
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Busca puentes automáticos de 1 salto hacia tarjetas YA EXISTENTES en el lienzo
 * (ej. Jugador.Recibir daño <-> Enemigo vía Daño por Contacto, sin duplicar ningún actor).
 */
function findOneHopBridgeTargets(
  doc: ForgeDocument,
  originNode: ForgeNode,
  originPort: ForgePortDef,
  other: ForgeNode,
  otherCap: ForgeCapabilityDef,
  q: string
): WireMenuExistingTarget[] {
  if (areNodesAlreadyConnected(doc, originNode.id, other.id)) return [];
  const bridges: WireMenuExistingTarget[] = [];

  for (const bridgeCapId of ONE_HOP_BRIDGE_CAPABILITY_IDS) {
    const viaCap = getCapabilityDef(bridgeCapId, doc);
    if (!viaCap || !isCapabilityDimensionSupported(viaCap, doc.dimension)) continue;
    if (other.kind === 'entity' && doesEntityAlreadyHaveCapability(doc, other.id, bridgeCapId)) {
      continue;
    }

    const syntheticVia: ForgeNode = {
      id: '__wire_bridge_probe__',
      definitionId: viaCap.id,
      definitionVersion: viaCap.version,
      kind: viaCap.kind,
      label: viaCap.name,
      config: {},
      position: { x: 0, y: 0 },
      locked: false,
      enabled: true,
      origin: 'user',
    };
    const syntheticDoc: ForgeDocument = {
      ...doc,
      nodes: [...doc.nodes, syntheticVia],
    };

    let bestMatch: {
      originToViaPort: ForgePortDef;
      viaToTargetPort: ForgePortDef;
      otherPort: ForgePortDef;
      score: number;
    } | null = null;

    for (const p1 of viaCap.ports) {
      if (p1.direction === originPort.direction) continue;
      const c1 =
        originPort.direction === 'out'
          ? evaluatePortCompatibility(syntheticDoc, originNode, originPort, syntheticVia, p1)
          : evaluatePortCompatibility(syntheticDoc, syntheticVia, p1, originNode, originPort);
      if (!c1.compatible) continue;

      const docAfterC1: ForgeDocument = {
        ...syntheticDoc,
        connections: [
          ...syntheticDoc.connections,
          originPort.direction === 'out'
            ? {
                id: '__bridge_p1__',
                from: { nodeId: originNode.id, portId: originPort.id },
                to: { nodeId: syntheticVia.id, portId: p1.id },
                origin: 'user' as const,
              }
            : {
                id: '__bridge_p1__',
                from: { nodeId: syntheticVia.id, portId: p1.id },
                to: { nodeId: originNode.id, portId: originPort.id },
                origin: 'user' as const,
              },
        ],
      };

      for (const p2 of viaCap.ports) {
        if (p2.id === p1.id) continue;
        for (const otherPort of otherCap.ports) {
          if (otherPort.direction === p2.direction) continue;
          const c2 =
            p2.direction === 'in'
              ? evaluatePortCompatibility(docAfterC1, other, otherPort, syntheticVia, p2)
              : evaluatePortCompatibility(docAfterC1, syntheticVia, p2, other, otherPort);
          if (!c2.compatible) continue;

          const semOrigin = scoreCompanionSemanticFit(other, viaCap, p1, originNode, originPort);
          const semOther = scoreCompanionSemanticFit(originNode, viaCap, p2, other, otherPort);
          if (semOrigin < 0 || semOther < 0) continue;

          // Exigir afinidad real de negocio para no ofrecer puentes absurdos
          const hasCuratedAffinity =
            (bridgeCapId === 'combat.contact_damage' &&
              ((originNode.definitionId === 'entity.player' && originPort.id === 'damage_in' && other.definitionId === 'entity.enemy') ||
                (originNode.definitionId === 'entity.enemy' && other.definitionId === 'entity.player' && otherPort.id === 'damage_in'))) ||
            (bridgeCapId === 'sys.score' &&
              ((originNode.definitionId === 'entity.collectible' && other.definitionId === 'goal.collect_win') ||
                (originNode.definitionId === 'goal.collect_win' && other.definitionId === 'entity.collectible'))) ||
            (bridgeCapId === 'stat.health' &&
              ((originNode.definitionId === 'entity.player' && other.definitionId === 'goal.health_zero_lose') ||
                (originNode.definitionId === 'goal.health_zero_lose' && other.definitionId === 'entity.player'))) ||
            (semOther >= 35 && (viaCap.combinesWith.includes(originNode.definitionId) || viaCap.combinesWith.includes(other.definitionId)));

          if (!hasCuratedAffinity) continue;

          const score = c1.score + c2.score + semOther;
          if (!bestMatch || score > bestMatch.score) {
            bestMatch = {
              originToViaPort: p1,
              viaToTargetPort: p2,
              otherPort,
              score,
            };
          }
        }
      }
    }

    if (!bestMatch) continue;

    if (
      q &&
      !normalizeText(`${other.label} ${otherCap.name} ${viaCap.name} ${bestMatch.otherPort.label}`).includes(q)
    ) {
      continue;
    }

    const contextHint =
      originPort.direction === 'out'
        ? `${originNode.label} → (+ ${viaCap.name}) → ${other.label}`
        : `${other.label} → (+ ${viaCap.name}) → ${originNode.label}.${originPort.label}`;

    bridges.push({
      kind: 'existing',
      nodeId: other.id,
      nodeLabel: other.label,
      definitionId: other.definitionId,
      category: otherCap.category,
      port: bestMatch.otherPort,
      score: 120 + Math.round(bestMatch.score * 0.25),
      matchType: 'bridge',
      bridge: {
        viaCapId: viaCap.id,
        viaCapName: viaCap.name,
        originToViaPortId: bestMatch.originToViaPort.id,
        viaToTargetPortId: bestMatch.viaToTargetPort.id,
      },
      reason: 'contextual_rule',
      explanation: `Enlaza directamente con "${other.label}" (ya en escena) añadiendo "${viaCap.name}" en medio.`,
      contextHint,
      alreadyInScene: true,
      contextBadge: `En escena · + ${viaCap.name.split('/')[0].trim()}`,
    });
  }

  return bridges;
}

/**
 * Calcula qué tarjetas existentes del lienzo y qué tarjetas del catálogo son válidas y recomendadas
 * para el conector exacto que se está arrastrando, tomando en cuenta el contexto arriba y abajo del grafo
 * y todas las entidades existentes para nunca duplicar ni desconectar cadenas.
 */
export function buildWireContextMenuData(
  doc: ForgeDocument,
  originNodeId: string,
  originPortId: string,
  searchQuery = ''
): WireContextMenuData | null {
  const originNode = doc.nodes.find((n) => n.id === originNodeId);
  if (!originNode) return null;
  const originCap = getCapabilityDef(originNode.definitionId, doc);
  const originPort = originCap?.ports.find((p) => p.id === originPortId);
  if (!originCap || !originPort) return null;

  const contextSummary = analyzeWireGraphContext(doc, originNode, originPort);
  const q = normalizeText(searchQuery.trim());

  // 1. Evaluar tarjetas YA EXISTENTES en el lienzo (conexión directa Y puentes 1-salto hacia entidades existentes)
  const existingTargets: WireMenuExistingTarget[] = [];
  if (!contextSummary.portSaturatedByLabel) {
    for (const other of doc.nodes) {
      if (!other.enabled || other.id === originNode.id) continue;
      const otherCap = getCapabilityDef(other.definitionId, doc);
      if (!otherCap) continue;

      const ownerLabel = resolveNodeOwnerEntityLabel(doc, other);
      let directFoundOnOther = false;

      for (const otherPort of otherCap.ports) {
        if (otherPort.direction === originPort.direction) continue;

        const alreadyExact = doc.connections.some((c) =>
          originPort.direction === 'out'
            ? c.from.nodeId === originNode.id &&
              c.from.portId === originPort.id &&
              c.to.nodeId === other.id &&
              c.to.portId === otherPort.id
            : c.from.nodeId === other.id &&
              c.from.portId === otherPort.id &&
              c.to.nodeId === originNode.id &&
              c.to.portId === originPort.id
        );
        if (alreadyExact) continue;

        const check =
          originPort.direction === 'out'
            ? evaluatePortCompatibility(doc, originNode, originPort, other, otherPort)
            : evaluatePortCompatibility(doc, other, otherPort, originNode, originPort);

        if (!check.compatible) continue;
        directFoundOnOther = true;

        const matchesFilter =
          !q ||
          normalizeText(`${other.label} ${ownerLabel ?? ''} ${otherCap.name} ${otherPort.label}`).includes(q);
        if (!matchesFilter) continue;

        const contextHint =
          originPort.direction === 'out'
            ? `${originNode.label}.${originPort.label} → ${other.label}.${otherPort.label}`
            : `${other.label}.${otherPort.label} → ${originNode.label}.${originPort.label}`;

        let contextBonus = check.adapter ? 0 : 8;
        let contextBadge = ownerLabel ? `De ${ownerLabel}` : 'Ya en escena';
        if (other.definitionId === 'entity.player') {
          contextBonus += 28;
          contextBadge = 'Ya existe en escena';
        } else if (other.definitionId === 'entity.enemy') {
          contextBonus += 20;
          contextBadge = 'Enemigo en escena';
        } else if (
          other.definitionId === 'entity.terrain_3d' ||
          other.definitionId === 'entity.platform_ground'
        ) {
          contextBonus += originPort.valueType === 'world_surface' ? 26 : 12;
          contextBadge = 'Superficie existente';
        } else if (SINGLETON_CAPABILITY_IDS.has(other.definitionId)) {
          contextBonus += 18;
          contextBadge = ownerLabel ? `De ${ownerLabel}` : 'Ya existe en escena';
        }
        if (originPort.id === 'target_in' && other.definitionId === 'entity.player') {
          contextBonus += 14;
        } else if (originPort.id === 'rider_in' && other.definitionId === 'entity.player') {
          contextBonus += 16;
        } else if (originPort.id === 'collector_in' && other.definitionId === 'entity.player') {
          contextBonus += 16;
        } else if (originPort.id === 'terrain_in' && (other.definitionId === 'entity.terrain_3d' || other.definitionId === 'entity.platform_ground')) {
          contextBonus += 18;
        }

        existingTargets.push({
          kind: 'existing',
          nodeId: other.id,
          nodeLabel: other.label,
          ownerLabel,
          definitionId: other.definitionId,
          category: otherCap.category,
          port: otherPort,
          score: check.score + contextBonus,
          matchType: classifyMatchType(check.reason, check.adapter),
          adapter: check.adapter,
          reason: check.reason,
          explanation: check.explanation,
          contextHint,
          alreadyInScene: true,
          contextBadge,
        });
      }

      if (!directFoundOnOther) {
        const bridges = findOneHopBridgeTargets(doc, originNode, originPort, other, otherCap, q);
        for (const br of bridges) {
          existingTargets.push(br);
        }
      }
    }
  }
  existingTargets.sort((a, b) => b.score - a.score);

  // 2. Evaluar TODAS las tarjetas del catálogo (incluidas tarjetas con código JS y variantes con entidad existente vs nueva)
  const recommendedOptions: WireMenuCatalogOption[] = [];
  const compatibleOptions: WireMenuCatalogOption[] = [];
  const redundantOptions: WireMenuCatalogOption[] = [];

  if (!contextSummary.portSaturatedByLabel) {
    const enabledSceneDefIds = new Set(
      doc.nodes.filter((n) => n.enabled).map((n) => n.definitionId)
    );
    const allCaps = resolveAllCapabilities(doc);
    for (const cap of allCaps) {
      if (!isCapabilityDimensionSupported(cap, doc.dimension)) continue;
      if (SINGLETON_CAPABILITY_IDS.has(cap.id) && enabledSceneDefIds.has(cap.id)) continue;

      if (q) {
        const hay = normalizeText(
          `${cap.name} ${cap.description} ${cap.servesFor} ${cap.keywords.join(' ')} ${cap.ports
            .map((p) => p.label)
            .join(' ')}`
        );
        if (!hay.includes(q)) continue;
      }

      const syntheticNode: ForgeNode = {
        id: '__wire_menu_candidate__',
        definitionId: cap.id,
        definitionVersion: cap.version,
        kind: cap.kind,
        label: cap.name,
        config: {},
        position: { x: 0, y: 0 },
        locked: false,
        enabled: true,
        origin: 'user',
      };
      const syntheticDoc: ForgeDocument = {
        ...doc,
        nodes: [...doc.nodes, syntheticNode],
      };

      let bestPort: ForgePortDef | null = null;
      let bestCheck: ReturnType<typeof evaluatePortCompatibility> | null = null;
      let compatiblePortCount = 0;

      for (const candidatePort of cap.ports) {
        if (candidatePort.direction === originPort.direction) continue;
        const check =
          originPort.direction === 'out'
            ? evaluatePortCompatibility(
                syntheticDoc,
                originNode,
                originPort,
                syntheticNode,
                candidatePort
              )
            : evaluatePortCompatibility(
                syntheticDoc,
                syntheticNode,
                candidatePort,
                originNode,
                originPort
              );

        if (!check.compatible) continue;
        compatiblePortCount++;
        const effectiveScore = check.score + (candidatePort.required ? 8 : 0);
        const bestEffective = bestCheck ? bestCheck.score + (bestPort?.required ? 8 : 0) : -1;
        if (effectiveScore > bestEffective) {
          bestCheck = check;
          bestPort = candidatePort;
        }
      }

      if (!bestPort || !bestCheck) continue;

      const ctxEval = evaluateCatalogOptionContext(
        doc,
        originNode,
        originPort,
        cap,
        bestPort,
        bestCheck.score,
        contextSummary
      );

      // Comprobar si la tarjeta que vamos a crear tiene otro puerto que enlaza naturalmente con tarjetas YA en escena
      const companionBinds =
        ctxEval.tier !== 'redundant'
          ? findCompanionBindsForSpawnedCap(doc, originNode, originPort, cap, bestPort)
          : [];

      if (companionBinds.length > 0) {
        const topBind = companionBinds[0];
        const boundTier: WireRecommendationTier =
          ctxEval.tier === 'recommended' || topBind.score >= 120 ? 'recommended' : ctxEval.tier;
        const boundItem: WireMenuCatalogOption = {
          kind: 'spawn',
          optionKey: `${cap.id}::bind::${topBind.bind.existingNodeId}`,
          cap,
          targetPort: bestPort,
          compatiblePortCount,
          score: ctxEval.adjustedScore + 28,
          matchType: classifyMatchType(bestCheck.reason, bestCheck.adapter),
          adapter: bestCheck.adapter,
          tier: boundTier,
          contextBadge: `Conectar a ${topBind.bind.existingNodeLabel}`,
          contextReason: `Añade ${cap.name} enlazado automáticamente con "${topBind.bind.existingNodeLabel}" (ya en escena) y "${originNode.label}".`,
          companionBind: topBind.bind,
        };
        if (boundTier === 'recommended') recommendedOptions.push(boundItem);
        else compatibleOptions.push(boundItem);

        // Si existen más entidades candidatas del mismo rol (ej. Enemigo 2), ofrecerlas explícitamente
        for (const extraBind of companionBinds.slice(1, 3)) {
          const extraItem: WireMenuCatalogOption = {
            kind: 'spawn',
            optionKey: `${cap.id}::bind::${extraBind.bind.existingNodeId}`,
            cap,
            targetPort: bestPort,
            compatiblePortCount,
            score: ctxEval.adjustedScore + 20,
            matchType: classifyMatchType(bestCheck.reason, bestCheck.adapter),
            adapter: bestCheck.adapter,
            tier: boundTier,
            contextBadge: `En ${extraBind.bind.existingNodeLabel}`,
            contextReason: `Añade ${cap.name} enlazado a "${extraBind.bind.existingNodeLabel}" → "${originNode.label}".`,
            companionBind: extraBind.bind,
          };
          if (boundTier === 'recommended') recommendedOptions.push(extraItem);
          else compatibleOptions.push(extraItem);
        }

        // Si el acompañante natural es una entidad NO única (ej. Enemigo, NPC), ofrecer explícitamente crear con una NUEVA entidad
        const naturalCompCapId = NATURAL_COMPANION_ENTITY_BY_CAP[cap.id];
        const naturalCompCap = naturalCompCapId ? getCapabilityDef(naturalCompCapId, doc) : undefined;
        if (
          naturalCompCap &&
          !SINGLETON_CAPABILITY_IDS.has(naturalCompCap.id) &&
          isCapabilityDimensionSupported(naturalCompCap, doc.dimension)
        ) {
          const compOutPort = naturalCompCap.ports.find(
            (p) => p.id === 'actor' || p.id === 'surface_out'
          );
          if (compOutPort) {
            compatibleOptions.push({
              kind: 'spawn',
              optionKey: `${cap.id}::new_companion::${naturalCompCap.id}`,
              cap,
              targetPort: bestPort,
              compatiblePortCount,
              score: ctxEval.adjustedScore - 6,
              matchType: classifyMatchType(bestCheck.reason, bestCheck.adapter),
              adapter: bestCheck.adapter,
              tier: 'compatible',
              contextBadge: `+ Nuevo ${naturalCompCap.name.split('/')[0].trim()}`,
              contextReason: `Crea otro "${naturalCompCap.name}" nuevo en escena con ${cap.name} conectado a "${originNode.label}".`,
              companionSpawn: {
                capId: naturalCompCap.id,
                capName: naturalCompCap.name,
                capPortId: compOutPort.id,
                newCardPortId: topBind.bind.newCardPortId,
              },
            });
          }
        }
        continue;
      }

      const item: WireMenuCatalogOption = {
        kind: 'spawn',
        optionKey: cap.id,
        cap,
        targetPort: bestPort,
        compatiblePortCount,
        score: ctxEval.adjustedScore,
        matchType: classifyMatchType(bestCheck.reason, bestCheck.adapter),
        adapter: bestCheck.adapter,
        tier: ctxEval.tier,
        contextBadge: ctxEval.contextBadge,
        contextReason: ctxEval.contextReason,
        redundancyWarning: ctxEval.redundancyWarning,
      };

      if (ctxEval.tier === 'recommended') {
        recommendedOptions.push(item);
      } else if (ctxEval.tier === 'redundant') {
        redundantOptions.push(item);
      } else {
        compatibleOptions.push(item);
      }
    }
  }

  recommendedOptions.sort((a, b) => b.score - a.score);
  compatibleOptions.sort((a, b) => b.score - a.score);
  redundantOptions.sort((a, b) => b.score - a.score);

  return {
    originNode,
    originCap,
    originPort,
    contextSummary,
    existingTargets,
    recommendedOptions,
    compatibleOptions,
    redundantOptions,
    totalCompatibleCount:
      existingTargets.length +
      recommendedOptions.length +
      compatibleOptions.length +
      redundantOptions.length,
  };
}

/**
 * Crea una tarjeta nueva (y opcionalmente enlaza o genera su entidad acompañante) en la punta del cable soltado.
 */
export function spawnAndConnectFromWireMenu(
  doc: ForgeDocument,
  originNodeId: string,
  originPortId: string,
  capId: string,
  targetPortId: string,
  dropCanvasPos: { x: number; y: number },
  companion?: { bind?: WireCompanionBind; spawn?: WireCompanionSpawn }
):
  | { ok: true; nextDoc: ForgeDocument; newNodeId: string; summary: string }
  | { ok: false; reason: string } {
  const originNode = doc.nodes.find((n) => n.id === originNodeId);
  const originCap = originNode ? getCapabilityDef(originNode.definitionId, doc) : undefined;
  const originPort = originCap?.ports.find((p) => p.id === originPortId);
  const targetCap = getCapabilityDef(capId, doc);
  if (!originNode || !originPort || !targetCap) {
    return { ok: false, reason: 'No se encontró la tarjeta o puerto origen/destino.' };
  }

  const spawnPosition =
    originPort.direction === 'out'
      ? {
          x: Math.max(40, Math.round(dropCanvasPos.x + 12)),
          y: Math.max(40, Math.round(dropCanvasPos.y - 44)),
        }
      : {
          x: Math.max(40, Math.round(dropCanvasPos.x - WIRE_MENU_CARD_WIDTH_OFFSET - 12)),
          y: Math.max(40, Math.round(dropCanvasPos.y - 44)),
        };

  const inserted = insertCapabilityNode(doc, targetCap, {
    position: spawnPosition,
    originReason: `Creado y conectado desde "${originNode.label}.${originPort.label}"`,
  });

  const wired =
    originPort.direction === 'out'
      ? connectPortsExplicitly(
          inserted.nextDoc,
          originNodeId,
          originPortId,
          inserted.node.id,
          targetPortId,
          'user'
        )
      : connectPortsExplicitly(
          inserted.nextDoc,
          inserted.node.id,
          targetPortId,
          originNodeId,
          originPortId,
          'user'
        );

  if (!wired.ok) {
    return { ok: false, reason: wired.reason };
  }

  let workingDoc = wired.nextDoc;
  let summary = `Añadido "${inserted.node.label}" y conectado a "${originNode.label}".`;

  // Enlace automático con entidad/tarjeta YA EXISTENTE en el lienzo
  if (companion?.bind) {
    const newCardCompPort = targetCap.ports.find((p) => p.id === companion.bind!.newCardPortId);
    const compWired =
      newCardCompPort?.direction === 'out'
        ? connectPortsExplicitly(
            workingDoc,
            inserted.node.id,
            companion.bind.newCardPortId,
            companion.bind.existingNodeId,
            companion.bind.existingPortId,
            'auto'
          )
        : connectPortsExplicitly(
            workingDoc,
            companion.bind.existingNodeId,
            companion.bind.existingPortId,
            inserted.node.id,
            companion.bind.newCardPortId,
            'auto'
          );
    if (compWired.ok) {
      workingDoc = compWired.nextDoc;
      summary = `Añadido "${inserted.node.label}" conectado entre "${companion.bind.existingNodeLabel}" (en escena) y "${originNode.label}".`;
    }
  } else if (companion?.spawn) {
    const compCap = getCapabilityDef(companion.spawn.capId, workingDoc);
    if (compCap) {
      const compPos = {
        x: Math.max(40, spawnPosition.x + (originPort.direction === 'in' ? -290 : 290)),
        y: spawnPosition.y,
      };
      const compIns = insertCapabilityNode(workingDoc, compCap, {
        position: compPos,
        originReason: `Entidad acompañante creada para "${inserted.node.label}"`,
      });
      const newCardCompPort = targetCap.ports.find((p) => p.id === companion.spawn!.newCardPortId);
      const compWired =
        newCardCompPort?.direction === 'out'
          ? connectPortsExplicitly(
              compIns.nextDoc,
              inserted.node.id,
              companion.spawn.newCardPortId,
              compIns.node.id,
              companion.spawn.capPortId,
              'auto'
            )
          : connectPortsExplicitly(
              compIns.nextDoc,
              compIns.node.id,
              companion.spawn.capPortId,
              inserted.node.id,
              companion.spawn.newCardPortId,
              'auto'
            );
      if (compWired.ok) {
        workingDoc = compWired.nextDoc;
        summary = `Añadido "${inserted.node.label}" con nuevo "${compIns.node.label}" conectado a "${originNode.label}".`;
      }
    }
  }

  return {
    ok: true,
    nextDoc: workingDoc,
    newNodeId: inserted.node.id,
    summary,
  };
}

/**
 * Conecta el nodo origen con una tarjeta YA EXISTENTE insertando el puente de 1 salto en medio.
 */
export function bridgeExistingNodesFromWireMenu(
  doc: ForgeDocument,
  originNodeId: string,
  originPortId: string,
  targetNodeId: string,
  targetPortId: string,
  bridge: WireBridgeAction,
  dropCanvasPos: { x: number; y: number }
):
  | { ok: true; nextDoc: ForgeDocument; bridgeNodeId: string; summary: string }
  | { ok: false; reason: string } {
  const originNode = doc.nodes.find((n) => n.id === originNodeId);
  const targetNode = doc.nodes.find((n) => n.id === targetNodeId);
  if (!originNode || !targetNode) {
    return { ok: false, reason: 'Faltan nodos origen o destino para tender el puente.' };
  }
  const midX = Math.round((originNode.position.x + targetNode.position.x) * 0.5);
  const midY = Math.round((originNode.position.y + targetNode.position.y) * 0.5) || dropCanvasPos.y;
  return (() => {
    const res = spawnAndConnectFromWireMenu(
      doc,
      originNodeId,
      originPortId,
      bridge.viaCapId,
      bridge.originToViaPortId,
      { x: midX, y: midY },
      {
        bind: {
          existingNodeId: targetNode.id,
          existingNodeLabel: targetNode.label,
          existingPortId: targetPortId,
          existingPortLabel: targetPortId,
          newCardPortId: bridge.viaToTargetPortId,
          newCardPortLabel: bridge.viaToTargetPortId,
        },
      }
    );
    if (!res.ok) return res;
    return {
      ok: true as const,
      nextDoc: res.nextDoc,
      bridgeNodeId: res.newNodeId,
      summary: res.summary,
    };
  })();
}

export function getPortFlowTagLabel(flow: PortFlow): string {
  switch (flow) {
    case 'event':
      return 'Evento';
    case 'capability':
      return 'Capacidad';
    case 'control':
      return 'Control';
    case 'data':
      return 'Datos';
    case 'visual':
      return 'Visual';
  }
}
