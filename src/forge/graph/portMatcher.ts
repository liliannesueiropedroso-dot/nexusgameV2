import type {
  ForgeAdapterDef,
  ForgeConnection,
  ForgeDimension,
  ForgeDocument,
  ForgeNode,
  ForgePortDef,
} from '../model/forgeTypes';
import { findAdaptersForPorts } from '../registry/adaptersRegistry';
import { getCapabilityDef } from '../registry/capacityRegistry';

export type PortMatchReason =
  | 'exact_type_and_role'
  | 'declared_adapter'
  | 'permitted_subtype'
  | 'contextual_rule'
  | 'ambiguous'
  | 'incompatible_direction'
  | 'incompatible_dimension'
  | 'incompatible_flow_or_type'
  | 'cardinality_exceeded'
  | 'cycle_detected'
  | 'self_loop';

export interface PortMatchCandidate {
  fromNodeId: string;
  fromPort: ForgePortDef;
  toNodeId: string;
  toPort: ForgePortDef;
  score: number;
  adapter?: ForgeAdapterDef;
  reason: PortMatchReason;
  explanation: string;
}

export interface PortCompatibilityCheck {
  compatible: boolean;
  reason: PortMatchReason;
  score: number;
  adapter?: ForgeAdapterDef;
  explanation: string;
}

const PERMITTED_SUBTYPES: Record<string, string[]> = {
  score_delta: ['number', 'resource_count'],
  resource_count: ['number', 'goal_condition', 'hud_binding'],
  item_collected: ['custom_signal', 'activate'],
  switch_toggled: ['door_open', 'activate', 'custom_signal'],
  actor_entity: ['camera_target', 'ai_target', 'object_list'],
  world_surface: ['object_list'],
  health_zero: ['custom_signal'],
  timer_elapsed: ['activate', 'custom_signal'],
  goal_reached: ['custom_signal'],
  collision_event: ['custom_signal', 'activate'],
};

export function areDimensionsCompatible(
  portA: ForgeDimension | 'any',
  portB: ForgeDimension | 'any',
  docDim: ForgeDimension
): boolean {
  if (portA !== 'any' && portB !== 'any' && portA !== portB) {
    // Puertos explícitamente 2D y 3D solo conectan si uno acepta adaptador en modo híbrido
    return false;
  }
  if (docDim !== 'hybrid') {
    if (portA !== 'any' && portA !== docDim) return false;
    if (portB !== 'any' && portB !== docDim) return false;
  }
  return true;
}

export function wouldConnectionCreateCycle(
  connections: ForgeConnection[],
  fromNodeId: string,
  toNodeId: string
): boolean {
  if (fromNodeId === toNodeId) return true;
  const adj = new Map<string, string[]>();
  for (const c of connections) {
    const list = adj.get(c.from.nodeId) ?? [];
    list.push(c.to.nodeId);
    adj.set(c.from.nodeId, list);
  }
  // Verificar si ya existe un camino toNodeId ->* fromNodeId
  const visited = new Set<string>();
  const stack = [toNodeId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromNodeId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) ?? []) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return false;
}

function roleAffinityBonus(
  fromNode: ForgeNode,
  toNode: ForgeNode,
  toPort: ForgePortDef
): number {
  const fDef = fromNode.definitionId;
  const tDef = toNode.definitionId;
  const toIsPlayerMove =
    tDef === 'move.platformer' ||
    tDef === 'move.topdown' ||
    tDef === 'move.player_3d' ||
    tDef === 'move.double_jump' ||
    tDef === 'move.dash' ||
    tDef.startsWith('beh.player_') ||
    tDef.startsWith('beh.movement.');
  const toIsEnemyBehavior =
    tDef === 'move.patrol_chase' ||
    tDef === 'combat.contact_damage' ||
    tDef === 'combat.turret' ||
    tDef.startsWith('beh.ai.') ||
    tDef === 'beh.patrol' ||
    tDef === 'beh.chase_player';

  if (toPort.id === 'target_in') {
    if (fDef === 'entity.player') {
      return tDef === 'cam.third_person_3d' || tDef === 'cam.follow' ? 30 : 15;
    }
    return 0;
  }

  if (fDef === 'entity.enemy' && toIsEnemyBehavior) return 15;
  if (fDef === 'entity.player' && (toIsPlayerMove || tDef === 'entity.vehicle' || tDef === 'stat.vitals' || tDef === 'stat.health')) {
    return 15;
  }
  return 0;
}

/**
 * Evalúa compatibilidad explícita entre un puerto de salida y uno de entrada
 * siguiendo exactamente el orden de precedencia definido en GDD §11.1.
 */
export function evaluatePortCompatibility(
  doc: ForgeDocument,
  fromNode: ForgeNode,
  fromPort: ForgePortDef,
  toNode: ForgeNode,
  toPort: ForgePortDef
): PortCompatibilityCheck {
  if (fromNode.id === toNode.id) {
    return {
      compatible: false,
      reason: 'self_loop',
      score: 0,
      explanation: 'Un nodo no puede conectar un puerto consigo mismo.',
    };
  }
  if (fromPort.direction !== 'out' || toPort.direction !== 'in') {
    return {
      compatible: false,
      reason: 'incompatible_direction',
      score: 0,
      explanation: 'Solo se puede conectar un puerto de salida (out) hacia un puerto de entrada (in).',
    };
  }
  if (!areDimensionsCompatible(fromPort.dimension, toPort.dimension, doc.dimension)) {
    return {
      compatible: false,
      reason: 'incompatible_dimension',
      score: 0,
      explanation: `Conflicto de dimensión: "${fromPort.label}" (${fromPort.dimension}) no es compatible con "${toPort.label}" (${toPort.dimension}).`,
    };
  }

  // Verificar cardinalidad "one" en destino y origen
  if (toPort.cardinality === 'one') {
    const existingIn = doc.connections.some(
      (c) => c.to.nodeId === toNode.id && c.to.portId === toPort.id
    );
    if (existingIn) {
      return {
        compatible: false,
        reason: 'cardinality_exceeded',
        score: 0,
        explanation: `El puerto "${toPort.label}" de "${toNode.label}" solo admite una conexión entrante.`,
      };
    }
  }
  if (fromPort.cardinality === 'one') {
    const existingOut = doc.connections.some(
      (c) => c.from.nodeId === fromNode.id && c.from.portId === fromPort.id
    );
    if (existingOut) {
      return {
        compatible: false,
        reason: 'cardinality_exceeded',
        score: 0,
        explanation: `El puerto "${fromPort.label}" de "${fromNode.label}" solo admite una conexión saliente.`,
      };
    }
  }

  // Verificar ciclos estructurales (excepto reglas de realimentación explícita en flujo 'event' si no hay dependencia dura)
  if (wouldConnectionCreateCycle(doc.connections, fromNode.id, toNode.id)) {
    return {
      compatible: false,
      reason: 'cycle_detected',
      score: 0,
      explanation: `La conexión crearía un ciclo de dependencia entre "${fromNode.label}" y "${toNode.label}".`,
    };
  }

  const affinity = roleAffinityBonus(fromNode, toNode, toPort);

  // 1. Coincidencia exacta de tipo y flujo
  if (fromPort.flow === toPort.flow && fromPort.valueType === toPort.valueType) {
    return {
      compatible: true,
      reason: 'exact_type_and_role',
      score: 100 + affinity,
      explanation: `Coincidencia exacta de flujo (${fromPort.flow}) y tipo (${fromPort.valueType}).`,
    };
  }

  // 2. Coincidencia exacta con adaptador declarado
  const adapters = findAdaptersForPorts(fromPort, toPort, doc.dimension);
  if (adapters.length > 0) {
    return {
      compatible: true,
      reason: 'declared_adapter',
      score: 85 + affinity,
      adapter: adapters[0],
      explanation: `Adaptador explícito "${adapters[0].name}": ${adapters[0].explanation}`,
    };
  }

  // 3. Coincidencia de subtipo permitida
  const allowedSubtypes = PERMITTED_SUBTYPES[fromPort.valueType] ?? [];
  if (allowedSubtypes.includes(toPort.valueType)) {
    return {
      compatible: true,
      reason: 'permitted_subtype',
      score: 70 + affinity,
      explanation: `Subtipo compatible: "${fromPort.valueType}" puede alimentar a "${toPort.valueType}".`,
    };
  }

  // 4. Preferencia contextual documentada (p. ej. custom_signal -> cualquier evento/control compatible)
  if (
    (fromPort.valueType === 'custom_signal' && toPort.flow === 'control') ||
    (toPort.valueType === '*' && fromPort.flow === toPort.flow)
  ) {
    return {
      compatible: true,
      reason: 'contextual_rule',
      score: 55,
      explanation: `Regla contextual: la señal "${fromPort.label}" puede activar "${toPort.label}".`,
    };
  }

  return {
    compatible: false,
    reason: 'incompatible_flow_or_type',
    score: 0,
    explanation: `Tipos incompatibles: "${fromPort.flow}:${fromPort.valueType}" no conecta con "${toPort.flow}:${toPort.valueType}".`,
  };
}

export function findPortCandidatesForPort(
  doc: ForgeDocument,
  sourceNodeId: string,
  sourcePortId: string
): {
  candidates: PortMatchCandidate[];
  isAmbiguous: boolean;
} {
  const sourceNode = doc.nodes.find((n) => n.id === sourceNodeId);
  if (!sourceNode) return { candidates: [], isAmbiguous: false };
  const sourceCap = getCapabilityDef(sourceNode.definitionId, doc);
  const sourcePort = sourceCap?.ports.find((p) => p.id === sourcePortId);
  if (!sourcePort) return { candidates: [], isAmbiguous: false };

  const candidates: PortMatchCandidate[] = [];

  for (const other of doc.nodes) {
    if (!other.enabled || other.id === sourceNode.id) continue;
    const otherCap = getCapabilityDef(other.definitionId, doc);
    if (!otherCap) continue;
    for (const otherPort of otherCap.ports) {
      const check =
        sourcePort.direction === 'out'
          ? evaluatePortCompatibility(doc, sourceNode, sourcePort, other, otherPort)
          : evaluatePortCompatibility(doc, other, otherPort, sourceNode, sourcePort);
      if (check.compatible) {
        candidates.push({
          fromNodeId: sourcePort.direction === 'out' ? sourceNode.id : other.id,
          fromPort: sourcePort.direction === 'out' ? sourcePort : otherPort,
          toNodeId: sourcePort.direction === 'out' ? other.id : sourceNode.id,
          toPort: sourcePort.direction === 'out' ? otherPort : sourcePort,
          score: check.score,
          adapter: check.adapter,
          reason: check.reason,
          explanation: check.explanation,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const topScore = candidates[0]?.score ?? 0;
  const tiedAtTop = candidates.filter((c) => c.score === topScore);
  return {
    candidates,
    isAmbiguous: tiedAtTop.length > 1,
  };
}
