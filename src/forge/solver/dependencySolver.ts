import { createId } from '../../utils/id';
import type {
  ForgeConnection,
  ForgeDocument,
  ForgeNode,
  ForgePortDef,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { connectPortsExplicitly } from '../graph/graphOperations';
import { findPortCandidatesForPort, type PortMatchCandidate } from '../graph/portMatcher';

export interface AmbiguousPortChoice {
  nodeId: string;
  nodeLabel: string;
  port: ForgePortDef;
  candidates: PortMatchCandidate[];
  reason: string;
}

export interface AutoWireStepExplanation {
  connectionId: string;
  fromLabel: string;
  toLabel: string;
  adapterName?: string;
  explanation: string;
}

export interface DependencySolveResult {
  nextDoc: ForgeDocument;
  addedConnections: AutoWireStepExplanation[];
  addedNodes: Array<{ nodeId: string; label: string; reason: string }>;
  ambiguities: AmbiguousPortChoice[];
  unresolvedRequirements: Array<{ nodeId: string; nodeLabel: string; portId: string; portLabel: string; reason: string }>;
}

interface UnsatisfiedPortTask {
  node: ForgeNode;
  port: ForgePortDef;
  candidates: PortMatchCandidate[];
}

/**
 * Resuelve dependencias entre puertos mediante propagación de restricciones y
 * ordenación MRV (variable con menos opciones primero).
 * Registra explicación de cada enlace y NUNCA conecta arbitrariamente ante empate ambiguo.
 */
export function solveDependenciesAndAutoWire(
  initialDoc: ForgeDocument,
  options?: { allowInsertMissingDependencies?: boolean }
): DependencySolveResult {
  let doc = structuredClone(initialDoc);
  const addedConnections: AutoWireStepExplanation[] = [];
  const addedNodes: Array<{ nodeId: string; label: string; reason: string }> = [];
  const ambiguities: AmbiguousPortChoice[] = [];
  const unresolvedRequirements: DependencySolveResult['unresolvedRequirements'] = [];

  // Paso 1 opcional: detectar si faltan dependencias esenciales (ej. Movimiento sin Jugador)
  if (options?.allowInsertMissingDependencies) {
    const hasPlayer = doc.nodes.some((n) => n.definitionId === 'entity.player');
    const needsPlayer = doc.nodes.some((n) => {
      const cap = getCapabilityDef(n.definitionId, doc);
      return cap?.ports.some((p) => p.direction === 'in' && p.valueType === 'actor_entity' && p.required);
    });
    if (!hasPlayer && needsPlayer) {
      const playerCap = getCapabilityDef('entity.player', doc);
      if (playerCap) {
        const playerNode: ForgeNode = {
          id: createId('fn'),
          definitionId: playerCap.id,
          definitionVersion: playerCap.version,
          kind: playerCap.kind,
          label: 'Jugador (Auto)',
          config: { name: 'Jugador', color: '#38bdf8', startX: 220, startY: 420 },
          position: { x: 60, y: 120 },
          locked: false,
          enabled: true,
          origin: 'forge-generated',
          originReason: 'Requerido como actor controlador para las capacidades conectadas.',
          visual: { mode: doc.dimension === '3d' ? 'primitive3d' : 'primitive2d', isPlaceholder: true, color: '#38bdf8', animationAliases: {} },
        };
        doc = { ...doc, nodes: [...doc.nodes, playerNode] };
        addedNodes.push({
          nodeId: playerNode.id,
          label: playerNode.label,
          reason: 'Se añadió una entidad Jugador porque hay capacidades de movimiento o salud que requieren un actor.',
        });
      }
    }
  }

  // Paso 2: Recolectar tareas de puertos sin conexión y ordenar por MRV
  const collectTasks = (currentDoc: ForgeDocument): UnsatisfiedPortTask[] => {
    const tasks: UnsatisfiedPortTask[] = [];
    for (const node of currentDoc.nodes) {
      if (!node.enabled) continue;
      const cap = getCapabilityDef(node.definitionId, currentDoc);
      if (!cap) continue;
      for (const port of cap.ports) {
        const alreadyWired = currentDoc.connections.some((c) =>
          port.direction === 'out'
            ? c.from.nodeId === node.id && c.from.portId === port.id
            : c.to.nodeId === node.id && c.to.portId === port.id
        );
        if (alreadyWired) continue;
        // Priorizamos puertos obligatorios o puertos principales de conexión natural
        const shouldConsider =
          port.required ||
          port.flow === 'capability' ||
          port.valueType === 'item_collected' ||
          port.valueType === 'score_delta' ||
          port.valueType === 'goal_reached' ||
          port.valueType === 'health_zero' ||
          port.valueType === 'hud_binding';
        if (!shouldConsider) continue;
        const { candidates } = findPortCandidatesForPort(currentDoc, node.id, port.id);
        tasks.push({ node, port, candidates });
      }
    }
    // MRV: primero puertos obligatorios con menor cantidad de candidatos (>0)
    tasks.sort((a, b) => {
      const aReq = a.port.required ? 0 : 1;
      const bReq = b.port.required ? 0 : 1;
      if (aReq !== bReq) return aReq - bReq;
      return a.candidates.length - b.candidates.length;
    });
    return tasks;
  };

  const visitedTaskKeys = new Set<string>();
  let guard = 0;
  while (guard++ < 48) {
    const tasks = collectTasks(doc).filter(
      (t) => !visitedTaskKeys.has(`${t.node.id}:${t.port.id}`)
    );
    if (tasks.length === 0) break;

    const task = tasks[0];
    visitedTaskKeys.add(`${task.node.id}:${task.port.id}`);

    const { candidates, isAmbiguous } = findPortCandidatesForPort(doc, task.node.id, task.port.id);
    if (candidates.length === 0) {
      if (task.port.required) {
        unresolvedRequirements.push({
          nodeId: task.node.id,
          nodeLabel: task.node.label,
          portId: task.port.id,
          portLabel: task.port.label,
          reason: `Ningún nodo actual ofrece o acepta "${task.port.flow}:${task.port.valueType}".`,
        });
      }
      continue;
    }

    if (isAmbiguous) {
      // Nunca elegir arbitrariamente si hay 2 o más candidatos empatados en prioridad
      const topScore = candidates[0].score;
      const tied = candidates.filter((c) => c.score === topScore);
      ambiguities.push({
        nodeId: task.node.id,
        nodeLabel: task.node.label,
        port: task.port,
        candidates: tied,
        reason: `Hay ${tied.length} destinos compatibles con la misma prioridad para "${task.node.label}.${task.port.label}". Elige manualmente cuál conectar.`,
      });
      continue;
    }

    const best = candidates[0];
    const otherNodeId = best.fromNodeId === task.node.id ? best.toNodeId : best.fromNodeId;
    const otherPort = best.fromNodeId === task.node.id ? best.toPort : best.fromPort;
    if (otherPort.cardinality === 'one' || otherPort.flow !== 'capability') {
      const counterpart = findPortCandidatesForPort(doc, otherNodeId, otherPort.id);
      if (counterpart.isAmbiguous) {
        // El extremo opuesto solo acepta 1 conexión o es evento/dato con empate ambiguo; respetar decisión manual
        continue;
      }
    }

    const wired = connectPortsExplicitly(
      doc,
      best.fromNodeId,
      best.fromPort.id,
      best.toNodeId,
      best.toPort.id,
      'auto',
      best.explanation
    );
    if (wired.ok) {
      doc = wired.nextDoc;
      const fromNode = doc.nodes.find((n) => n.id === best.fromNodeId);
      const toNode = doc.nodes.find((n) => n.id === best.toNodeId);
      addedConnections.push({
        connectionId: wired.connection.id,
        fromLabel: `${fromNode?.label ?? best.fromNodeId}.${best.fromPort.label}`,
        toLabel: `${toNode?.label ?? best.toNodeId}.${best.toPort.label}`,
        adapterName: best.adapter?.name,
        explanation: best.explanation,
      });
    }
  }

  return {
    nextDoc: doc,
    addedConnections,
    addedNodes,
    ambiguities,
    unresolvedRequirements,
  };
}

export interface GoalPlanNode {
  requirement: string;
  satisfied: boolean;
  capabilitySuggestionId?: string;
  detail: string;
}

export interface GoalDecompositionPlan {
  goalTitle: string;
  allSatisfied: boolean;
  steps: GoalPlanNode[];
}

/**
 * Planificador hacia atrás (Backward-Chaining) sobre operadores declarados del catálogo.
 * Ejemplo: "abrir la salida reuniendo tres llaves" -> puerta + llaves requeridas + fuente alcanzable + actor jugador.
 */
export function planGoalDependencies(doc: ForgeDocument): GoalDecompositionPlan[] {
  const plans: GoalDecompositionPlan[] = [];
  const hasPlayer = doc.nodes.some((n) => n.definitionId === 'entity.player');
  const hasMovement = doc.nodes.some(
    (n) =>
      [
        'move.platformer',
        'move.topdown',
        'move.player_3d',
        'beh.player_platformer',
        'beh.player_topdown',
        'beh.movement.platformer_pro',
        'beh.movement.topdown_8dir',
        'beh.player_3d',
      ].includes(n.definitionId) ||
      (n.definitionId === 'entity.player' &&
        String(n.config.defaultController ?? 'auto') !== 'none' &&
        (String(n.config.defaultController ?? 'auto') !== 'auto' || doc.dimension === '3d'))
  );

  for (const goal of doc.goals) {
    const steps: GoalPlanNode[] = [];
    if (goal.kind === 'win') {
      steps.push({
        requirement: 'Existe un jugador capaz de actuar',
        satisfied: hasPlayer && hasMovement,
        capabilitySuggestionId: !hasPlayer ? 'entity.player' : doc.dimension === '3d' ? 'move.player_3d' : 'move.platformer',
        detail: hasPlayer && hasMovement
          ? 'Hay entidad Jugador con controlador de movimiento.'
          : 'Falta entidad Jugador o capacidad de movimiento.',
      });
    }

    const doorNode = doc.nodes.find((n) => n.definitionId === 'entity.door');
    if (goal.label.toLowerCase().includes('salida') || goal.label.toLowerCase().includes('puerta') || doorNode) {
      const reqKeys = Number(doorNode?.config.requiresKeys ?? 0);
      const keyVar = String(doorNode?.config.keyVarName ?? 'llaves');
      const hasCollectibleSource = doc.nodes.some(
        (n) =>
          n.definitionId === 'entity.collectible' &&
          (reqKeys === 0 || String(n.config.itemId ?? '') === keyVar || String(n.config.name ?? '').toLowerCase().includes('llave'))
      );

      steps.push({
        requirement: 'Existe una puerta de salida',
        satisfied: Boolean(doorNode),
        capabilitySuggestionId: 'entity.door',
        detail: doorNode ? `Puerta "${doorNode.label}" presente.` : 'Agrega una Puerta / Portal de Salida.',
      });

      if (reqKeys > 0) {
        const totalKeyAmount = doc.nodes
          .filter((n) => n.definitionId === 'entity.collectible' && String(n.config.itemId ?? '') === keyVar)
          .reduce((acc, n) => acc + Math.max(1, Number(n.config.amount ?? 1)), 0);
        steps.push({
          requirement: `La puerta requiere ${reqKeys} llave(s) en "${keyVar}"`,
          satisfied: hasCollectibleSource && totalKeyAmount >= reqKeys,
          capabilitySuggestionId: 'entity.collectible',
          detail:
            totalKeyAmount >= reqKeys
              ? `Hay fuentes suficientes (${totalKeyAmount}/${reqKeys}).`
              : `Solo hay ${totalKeyAmount} llaves colocadas para un requisito de ${reqKeys}.`,
        });
      }
    } else if (goal.variableName && goal.kind === 'win') {
      const varName = goal.variableName;
      const targetVal = Number(goal.targetValue ?? 1);
      const hasSource = doc.nodes.some(
        (n) =>
          (n.definitionId === 'entity.collectible' && (varName === 'puntos' || String(n.config.itemId) === varName)) ||
          n.definitionId === 'econ.loot_drop' ||
          n.definitionId === 'econ.crafting' ||
          n.kind === 'custom-code'
      );
      steps.push({
        requirement: `Fuente alcanzable para "${varName} >= ${targetVal}"`,
        satisfied: hasSource,
        capabilitySuggestionId: 'entity.collectible',
        detail: hasSource
          ? `Existen nodos productores compatibles para "${varName}".`
          : `No se detecta fuente que incremente "${varName}".`,
      });
    }

    plans.push({
      goalTitle: goal.label,
      allSatisfied: steps.length > 0 && steps.every((s) => s.satisfied),
      steps,
    });
  }

  return plans;
}
