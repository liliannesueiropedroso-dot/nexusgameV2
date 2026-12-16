import { createId } from '../../utils/id';
import type {
  ForgeCapabilityDef,
  ForgeConnection,
  ForgeDimension,
  ForgeDocument,
  ForgeGoalDef,
  ForgeGroupDef,
  ForgeNode,
  ForgeNodeConfig,
  PortFlow,
} from '../model/forgeTypes';
import { buildDefaultConfigForCapability, validateNodeConfigAgainstSchema } from '../model/forgeSchema';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { evaluatePortCompatibility } from './portMatcher';

export function insertCapabilityNode(
  doc: ForgeDocument,
  cap: ForgeCapabilityDef,
  opts?: {
    position?: { x: number; y: number };
    label?: string;
    config?: ForgeNodeConfig;
    origin?: ForgeNode['origin'];
    originReason?: string;
  }
): { nextDoc: ForgeDocument; node: ForgeNode } {
  const defaults = buildDefaultConfigForCapability(cap);
  const validated = opts?.config
    ? validateNodeConfigAgainstSchema({ ...defaults, ...opts.config }, cap.params).config
    : defaults;

  const existingCount = doc.nodes.length;
  const fallbackPos = {
    x: 120 + (existingCount % 4) * 260,
    y: 90 + Math.floor(existingCount / 4) * 160,
  };

  const node: ForgeNode = {
    id: createId('fn'),
    definitionId: cap.id,
    definitionVersion: cap.version,
    kind: cap.kind,
    label: opts?.label ?? cap.name,
    config: validated,
    position: opts?.position ?? fallbackPos,
    locked: false,
    enabled: true,
    origin: opts?.origin ?? 'user',
    originReason: opts?.originReason ?? `Añadido desde catálogo (${cap.name})`,
    sourceCardId: cap.id,
    visual: cap.visualContract
      ? {
          mode:
            cap.visualContract.defaultPlaceholderMode === 'none'
              ? 'none'
              : doc.dimension === '3d'
                ? 'primitive3d'
                : 'primitive2d',
          isPlaceholder: cap.visualContract.defaultPlaceholderMode !== 'none',
          color: typeof validated.color === 'string' ? validated.color : undefined,
          animationAliases: {},
        }
      : undefined,
    ruleSpec:
      cap.kind === 'rule'
        ? {
            id: createId('frule'),
            name: String(validated.ruleTitle ?? cap.name),
            trigger: { event: 'time.elapsedReached', intervalSec: 2 },
            conditionCombinator: 'all',
            conditions: [],
            actions: [
              {
                id: createId('act'),
                type: 'variable.add',
                parameters: { variable: 'puntos', amount: 1 },
              },
            ],
            executionMode: 'always',
            cooldownSec: Number(validated.cooldownSec ?? 0),
            priority: 5,
          }
        : undefined,
  };

  const addedGoals: ForgeGoalDef[] = [];
  if (cap.kind === 'goal') {
    const varName = typeof validated.variableName === 'string' ? validated.variableName : 'puntos';
    const targetVal = typeof validated.targetValue === 'number' ? validated.targetValue : 1;
    addedGoals.push({
      id: createId('fgoal'),
      label: node.label,
      expression:
        cap.id === 'goal.health_zero_lose'
          ? 'salud <= 0'
          : cap.id === 'goal.survive_win'
            ? `tiempo >= ${Number(validated.surviveSec ?? 45)}`
            : `${varName} >= ${targetVal}`,
      kind: cap.id === 'goal.health_zero_lose' ? 'lose' : 'win',
      variableName: cap.id === 'goal.health_zero_lose' ? 'salud' : varName,
      operator: cap.id === 'goal.health_zero_lose' ? '<=' : '>=',
      targetValue: cap.id === 'goal.health_zero_lose' ? 0 : targetVal,
    });
  }

  const nextRecent = [cap.id, ...doc.recentCardIds.filter((id) => id !== cap.id)].slice(0, 12);

  return {
    node,
    nextDoc: {
      ...doc,
      nodes: [...doc.nodes, node],
      goals: [...doc.goals, ...addedGoals],
      recentCardIds: nextRecent,
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `Insertado "${node.label}" en el lienzo.`,
          kind: 'edit',
        },
        ...doc.historyLog.slice(0, 49),
      ],
    },
  };
}

export function removeNodeFromDocument(doc: ForgeDocument, nodeId: string): ForgeDocument {
  const target = doc.nodes.find((n) => n.id === nodeId);
  if (!target) return doc;
  return {
    ...doc,
    nodes: doc.nodes.filter((n) => n.id !== nodeId),
    connections: doc.connections.filter((c) => c.from.nodeId !== nodeId && c.to.nodeId !== nodeId),
    groups: doc.groups
      .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => id !== nodeId) }))
      .filter((g) => g.nodeIds.length > 0),
    historyLog: [
      {
        id: createId('fhist'),
        timestamp: Date.now(),
        summary: `Eliminado "${target.label}" del lienzo.`,
        kind: 'edit',
      },
      ...doc.historyLog.slice(0, 49),
    ],
  };
}

export function connectPortsExplicitly(
  doc: ForgeDocument,
  fromNodeId: string,
  fromPortId: string,
  toNodeId: string,
  toPortId: string,
  origin: 'user' | 'auto' = 'user',
  customExplanation?: string
): { ok: true; nextDoc: ForgeDocument; connection: ForgeConnection } | { ok: false; reason: string } {
  const fromNode = doc.nodes.find((n) => n.id === fromNodeId);
  const toNode = doc.nodes.find((n) => n.id === toNodeId);
  if (!fromNode || !toNode) return { ok: false, reason: 'Nodo origen o destino no encontrado.' };
  const fromCap = getCapabilityDef(fromNode.definitionId, doc);
  const toCap = getCapabilityDef(toNode.definitionId, doc);
  const fromPort = fromCap?.ports.find((p) => p.id === fromPortId);
  const toPort = toCap?.ports.find((p) => p.id === toPortId);
  if (!fromPort || !toPort) return { ok: false, reason: 'Puerto origen o destino no encontrado.' };

  const duplicate = doc.connections.some(
    (c) =>
      c.from.nodeId === fromNodeId &&
      c.from.portId === fromPortId &&
      c.to.nodeId === toNodeId &&
      c.to.portId === toPortId
  );
  if (duplicate) {
    return { ok: false, reason: 'Esa conexión exacta ya existe.' };
  }

  const check = evaluatePortCompatibility(doc, fromNode, fromPort, toNode, toPort);
  if (!check.compatible) {
    return { ok: false, reason: check.explanation };
  }

  const connection: ForgeConnection = {
    id: createId('fconn'),
    from: { nodeId: fromNodeId, portId: fromPortId },
    to: { nodeId: toNodeId, portId: toPortId },
    adapterId: check.adapter?.id,
    origin,
    explanation: customExplanation ?? check.explanation,
  };

  return {
    ok: true,
    connection,
    nextDoc: {
      ...doc,
      connections: [...doc.connections, connection],
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `${origin === 'auto' ? '[Auto] ' : ''}Conectado "${fromNode.label}.${fromPort.label}" → "${toNode.label}.${toPort.label}".`,
          kind: origin === 'auto' ? 'autowire' : 'edit',
        },
        ...doc.historyLog.slice(0, 49),
      ],
    },
  };
}

/**
 * Desagrupa un grupo o bloque compuesto devolviendo todas sus piezas al lienzo abierto
 * SIN perder ninguna conexión interna ni externa.
 */
export function ungroupPreservingConnections(doc: ForgeDocument, groupId: string): ForgeDocument {
  const grp = doc.groups.find((g) => g.id === groupId);
  if (!grp) return doc;
  return {
    ...doc,
    nodes: doc.nodes.map((n) => (n.groupId === groupId ? { ...n, groupId: null } : n)),
    connections: doc.connections.map((c) => (c.groupId === groupId ? { ...c, groupId: null } : c)),
    groups: doc.groups.filter((g) => g.id !== groupId),
    historyLog: [
      {
        id: createId('fhist'),
        timestamp: Date.now(),
        summary: `Desagrupado "${grp.label}" manteniendo todas las conexiones intactas.`,
        kind: 'edit',
      },
      ...doc.historyLog.slice(0, 49),
    ],
  };
}

export interface GroupBoundaryPort {
  portId: string;
  nodeId: string;
  innerPortId: string;
  memberLabel: string;
  label: string;
  direction: 'in' | 'out';
  flow: PortFlow;
  valueType: string;
  connectedExternalCount: number;
}

export function computeGroupBoundaryPorts(
  doc: ForgeDocument,
  group: ForgeGroupDef
): { ins: GroupBoundaryPort[]; outs: GroupBoundaryPort[] } {
  const memberSet = new Set<string>(group.nodeIds);
  for (const n of doc.nodes) {
    if (n.groupId === group.id) memberSet.add(n.id);
  }
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));

  const boundaryMap = new Map<string, GroupBoundaryPort>();

  // 1. Incluir primero todos los puertos que cruzan la frontera del grupo (externo <-> interno)
  for (const conn of doc.connections) {
    const fromInside = memberSet.has(conn.from.nodeId);
    const toInside = memberSet.has(conn.to.nodeId);
    if (fromInside === toInside) continue;

    if (!fromInside && toInside) {
      const inner = nodeById.get(conn.to.nodeId);
      const innerCap = inner ? getCapabilityDef(inner.definitionId, doc) : undefined;
      const innerPort = innerCap?.ports.find((p) => p.id === conn.to.portId);
      if (!inner || !innerPort) continue;
      const key = `in:${inner.id}:${innerPort.id}`;
      const existing = boundaryMap.get(key);
      if (existing) {
        existing.connectedExternalCount += 1;
      } else {
        boundaryMap.set(key, {
          portId: `${inner.id}::${innerPort.id}`,
          nodeId: inner.id,
          innerPortId: innerPort.id,
          memberLabel: inner.label,
          label: `${inner.label} · ${innerPort.label}`,
          direction: 'in',
          flow: innerPort.flow,
          valueType: innerPort.valueType,
          connectedExternalCount: 1,
        });
      }
    } else if (fromInside && !toInside) {
      const inner = nodeById.get(conn.from.nodeId);
      const innerCap = inner ? getCapabilityDef(inner.definitionId, doc) : undefined;
      const innerPort = innerCap?.ports.find((p) => p.id === conn.from.portId);
      if (!inner || !innerPort) continue;
      const key = `out:${inner.id}:${innerPort.id}`;
      const existing = boundaryMap.get(key);
      if (existing) {
        existing.connectedExternalCount += 1;
      } else {
        boundaryMap.set(key, {
          portId: `${inner.id}::${innerPort.id}`,
          nodeId: inner.id,
          innerPortId: innerPort.id,
          memberLabel: inner.label,
          label: `${inner.label} · ${innerPort.label}`,
          direction: 'out',
          flow: innerPort.flow,
          valueType: innerPort.valueType,
          connectedExternalCount: 1,
        });
      }
    }
  }

  // 2. Exponer también puertos abiertos clave de los miembros para seguir cableando la tarjeta madre colapsada
  const ins: GroupBoundaryPort[] = [];
  const outs: GroupBoundaryPort[] = [];
  for (const item of boundaryMap.values()) {
    if (item.direction === 'in') ins.push(item);
    else outs.push(item);
  }

  for (const memberId of memberSet) {
    const member = nodeById.get(memberId);
    if (!member) continue;
    const cap = getCapabilityDef(member.definitionId, doc);
    if (!cap) continue;
    for (const port of cap.ports) {
      const key = `${port.direction}:${member.id}:${port.id}`;
      if (boundaryMap.has(key)) continue;

      // Omitir si ya está saturado internamente por una conexión de cardinalidad 1
      if (port.cardinality === 'one') {
        const saturatedInternally = doc.connections.some((c) =>
          port.direction === 'in'
            ? c.to.nodeId === member.id && c.to.portId === port.id && memberSet.has(c.from.nodeId)
            : c.from.nodeId === member.id && c.from.portId === port.id && memberSet.has(c.to.nodeId)
        );
        if (saturatedInternally) continue;
      }

      const targetList = port.direction === 'in' ? ins : outs;
      if (targetList.length >= 6) continue;
      const entry: GroupBoundaryPort = {
        portId: `${member.id}::${port.id}`,
        nodeId: member.id,
        innerPortId: port.id,
        memberLabel: member.label,
        label: `${member.label} · ${port.label}`,
        direction: port.direction,
        flow: port.flow,
        valueType: port.valueType,
        connectedExternalCount: 0,
      };
      boundaryMap.set(key, entry);
      targetList.push(entry);
    }
  }

  return { ins, outs };
}

export function groupSelectedNodes(
  doc: ForgeDocument,
  nodeIds: string[],
  label: string
): { nextDoc: ForgeDocument; group: ForgeGroupDef | null } {
  const idSet = new Set(nodeIds);
  const members = doc.nodes.filter((n) => idSet.has(n.id));
  if (members.length === 0) return { nextDoc: doc, group: null };

  const sumX = members.reduce((acc, m) => acc + m.position.x, 0);
  const sumY = members.reduce((acc, m) => acc + m.position.y, 0);
  const centroid = {
    x: Math.round(sumX / members.length),
    y: Math.round(sumY / members.length),
  };

  const groupLabel =
    label.trim() ||
    (members.length === 1 ? `Bloque ${members[0].label}` : `Bloque (${members.length} tarjetas)`);

  const group: ForgeGroupDef = {
    id: createId('fgrp'),
    label: groupLabel,
    nodeIds: members.map((m) => m.id),
    collapsed: true,
    position: centroid,
  };

  const cleanedGroups = doc.groups
    .map((g) => ({
      ...g,
      nodeIds: g.nodeIds.filter((id) => !idSet.has(id)),
    }))
    .filter((g) => g.nodeIds.length > 0);

  return {
    group,
    nextDoc: {
      ...doc,
      nodes: doc.nodes.map((n) => (idSet.has(n.id) ? { ...n, groupId: group.id } : n)),
      groups: [...cleanedGroups, group],
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `Agrupadas ${members.length} tarjetas en tarjeta padre "${group.label}".`,
          kind: 'edit',
        },
        ...doc.historyLog.slice(0, 49),
      ],
    },
  };
}

export function toggleGroupCollapsed(doc: ForgeDocument, groupId: string): ForgeDocument {
  return {
    ...doc,
    groups: doc.groups.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g)),
  };
}

export function renameGroup(doc: ForgeDocument, groupId: string, nextLabel: string): ForgeDocument {
  const clean = nextLabel.trim();
  if (!clean) return doc;
  return {
    ...doc,
    groups: doc.groups.map((g) => (g.id === groupId ? { ...g, label: clean } : g)),
  };
}

/**
 * "Ordenar": organiza las tarjetas por capas topológicas sin alterar lógica, puertos ni bloqueos.
 */
export function autoLayoutForgeGraph(doc: ForgeDocument): ForgeDocument {
  if (doc.nodes.length === 0) return doc;
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of doc.nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const c of doc.connections) {
    if (adj.has(c.from.nodeId) && inDegree.has(c.to.nodeId)) {
      adj.get(c.from.nodeId)!.push(c.to.nodeId);
      inDegree.set(c.to.nodeId, (inDegree.get(c.to.nodeId) ?? 0) + 1);
    }
  }

  const layer = new Map<string, number>();
  const queue: string[] = [];
  for (const n of doc.nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
      layer.set(n.id, 0);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curLayer = layer.get(cur) ?? 0;
    for (const next of adj.get(cur) ?? []) {
      const nextLayer = Math.max(layer.get(next) ?? 0, curLayer + 1);
      layer.set(next, nextLayer);
      inDegree.set(next, (inDegree.get(next) ?? 1) - 1);
      if ((inDegree.get(next) ?? 0) <= 0) queue.push(next);
    }
  }

  const buckets = new Map<number, ForgeNode[]>();
  for (const n of doc.nodes) {
    const col = layer.get(n.id) ?? 0;
    const arr = buckets.get(col) ?? [];
    arr.push(n);
    buckets.set(col, arr);
  }

  const posById = new Map<string, { x: number; y: number }>();
  for (const [col, list] of buckets.entries()) {
    list.sort((a, b) => a.label.localeCompare(b.label));
    list.forEach((node, rowIdx) => {
      posById.set(node.id, {
        x: 60 + col * 280,
        y: 60 + rowIdx * 155,
      });
    });
  }

  return {
    ...doc,
    nodes: doc.nodes.map((n) => ({
      ...n,
      position: posById.get(n.id) ?? n.position,
    })),
  };
}

/**
 * "Enfocar sistema": calcula qué nodos y conexiones pertenecen a la componente conexa seleccionada.
 */
export function computeFocusedSubgraph(
  doc: ForgeDocument,
  seedNodeId: string | null
): { visibleNodeIds: Set<string>; visibleConnectionIds: Set<string> } {
  if (!seedNodeId) {
    return {
      visibleNodeIds: new Set(doc.nodes.map((n) => n.id)),
      visibleConnectionIds: new Set(doc.connections.map((c) => c.id)),
    };
  }
  const visited = new Set<string>([seedNodeId]);
  const queue = [seedNodeId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const c of doc.connections) {
      if (c.from.nodeId === cur && !visited.has(c.to.nodeId)) {
        visited.add(c.to.nodeId);
        queue.push(c.to.nodeId);
      }
      if (c.to.nodeId === cur && !visited.has(c.from.nodeId)) {
        visited.add(c.from.nodeId);
        queue.push(c.from.nodeId);
      }
    }
  }
  const visibleConnectionIds = new Set(
    doc.connections
      .filter((c) => visited.has(c.from.nodeId) && visited.has(c.to.nodeId))
      .map((c) => c.id)
  );
  return { visibleNodeIds: visited, visibleConnectionIds };
}

/**
 * Evalúa compatibilidad ANTES de cambiar de dimensión (2D / 3D / Híbrido) sin ocultar pérdidas.
 */
export function previewDimensionChangeImpact(
  doc: ForgeDocument,
  targetDimension: ForgeDimension
): {
  compatibleCount: number;
  incompatibleNodes: Array<{ nodeId: string; label: string; reason: string }>;
  requiresAdaptersCount: number;
} {
  const incompatibleNodes: Array<{ nodeId: string; label: string; reason: string }> = [];
  let compatibleCount = 0;

  for (const n of doc.nodes) {
    const def = getCapabilityDef(n.definitionId, doc);
    if (!def) continue;
    if (targetDimension === 'hybrid') {
      compatibleCount++;
      continue;
    }
    const status = targetDimension === '3d' ? def.support.dim3d : def.support.dim2d;
    if (status === 'unsupported') {
      incompatibleNodes.push({
        nodeId: n.id,
        label: n.label,
        reason: `No soportado en ${targetDimension.toUpperCase()}: ${def.support.notes}`,
      });
    } else {
      compatibleCount++;
    }
  }

  return {
    compatibleCount,
    incompatibleNodes,
    requiresAdaptersCount: targetDimension === 'hybrid' ? doc.connections.length : 0,
  };
}
