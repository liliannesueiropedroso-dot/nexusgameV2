import { createId } from '../../utils/id';
import {
  computeForgeDocumentHash,
  createSeededRng,
  sanitizeSeed,
  validateNodeConfigAgainstSchema,
} from '../model/forgeSchema';
import type {
  ForgeDimension,
  ForgeDocument,
  ForgeIntent,
  ForgeNode,
  ForgeVariantRecord,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { insertCapabilityNode } from '../graph/graphOperations';
import { solveDependenciesAndAutoWire } from './dependencySolver';

export type VariationMutationOp =
  | 'mutate_values'
  | 'mutate_rules'
  | 'add_or_remove_capability'
  | 'invert_relation'
  | 'shift_temporality'
  | 'auto';

export interface VariationSearchBudget {
  batchSize: number;
  maxTimeMs: number;
  isCancelled?: () => boolean;
}

export interface VariationSearchBatchResult {
  variants: ForgeVariantRecord[];
  cacheHits: number;
  exploredCount: number;
  cancelled: boolean;
  elapsedMs: number;
}

const variantMemoCache = new Map<string, ForgeVariantRecord>();

export function clearVariationCache(): void {
  variantMemoCache.clear();
}

function deriveBehaviorSignature(doc: ForgeVariantRecord['snapshot']): {
  paceScore: number;
  riskScore: number;
  economyScore: number;
} {
  let pace = 0;
  let risk = 0;
  let econ = 0;
  for (const n of doc.nodes) {
    if (!n.enabled) continue;
    if (n.definitionId.startsWith('move.')) {
      pace += Number(n.config.maxSpeed ?? n.config.moveSpeed ?? 200) / 10;
    }
    if (n.definitionId === 'entity.enemy' || n.definitionId === 'combat.contact_damage' || n.definitionId === 'time.wave_spawner') {
      risk += 30 + Number(n.config.damage ?? 15);
    }
    if (n.definitionId.startsWith('econ.') || n.definitionId === 'entity.collectible' || n.definitionId === 'sys.score') {
      econ += 25;
    }
  }
  return {
    paceScore: Math.round(pace),
    riskScore: Math.round(risk),
    economyScore: Math.round(econ),
  };
}

/**
 * Genera una variación determinista y reproducible respetando TODOS los bloqueos (`locked === true`)
 * y restricciones explícitas del perfil de intención.
 */
export function generateSingleVariation(
  doc: ForgeDocument,
  seedInput: number,
  op: VariationMutationOp = 'auto',
  parentVariantId?: string
): ForgeVariantRecord {
  const seed = sanitizeSeed(seedInput);
  const baseHash = computeForgeDocumentHash(doc);
  const cacheKey = `${doc.schemaVersion}:${baseHash}:${seed}:${op}`;
  const cached = variantMemoCache.get(cacheKey);
  if (cached) {
    return structuredClone(cached);
  }

  const rng = createSeededRng(seed);
  let working: ForgeDocument = {
    ...structuredClone(doc),
    seed,
  };

  const constraintsLower = doc.intent.constraints.map((c) => c.toLowerCase());
  const forbidCombat = constraintsLower.some((c) => c.includes('sin combate') || c.includes('no combat'));
  const forbidTimers = constraintsLower.some((c) => c.includes('sin temporizador') || c.includes('no timer'));

  const chosenOp: Exclude<VariationMutationOp, 'auto'> =
    op !== 'auto'
      ? op
      : (['mutate_values', 'add_or_remove_capability', 'invert_relation', 'shift_temporality', 'mutate_rules'] as const)[
          Math.floor(rng() * 5)
        ];

  const mutatedNodeIds: string[] = [];
  const summaryParts: string[] = [];

  // 1. Mutar valores numéricos en nodos NO bloqueados orientados por ForgeIntent
  const unlockedNodes = working.nodes.filter((n) => !n.locked && n.enabled);

  if (chosenOp === 'mutate_values' || unlockedNodes.length > 0) {
    const paceFactor = 0.75 + (doc.intent.pace / 100) * 0.65; // 0.75..1.40
    const challengeFactor = 0.7 + (doc.intent.challenge / 100) * 0.8; // 0.70..1.50
    for (const node of unlockedNodes) {
      const cap = getCapabilityDef(node.definitionId, working);
      if (!cap) continue;
      let changed = false;
      const nextCfg = { ...node.config };

      for (const param of cap.params) {
        if (param.type !== 'number') continue;
        // Solo mutamos parámetros clave de ritmo/desafío, preservando posiciones si no hace falta
        if (param.key === 'startX' || param.key === 'startY') continue;
        if (rng() > 0.65) continue;

        const cur = Number(nextCfg[param.key] ?? param.defaultValue);
        let mult = 0.85 + rng() * 0.35;
        if (param.key === 'maxSpeed' || param.key === 'moveSpeed' || param.key === 'jumpForce') {
          mult *= paceFactor;
        } else if (param.key === 'damage' || param.key === 'detectRadius') {
          mult *= challengeFactor;
        }
        const rawNext = cur * mult;
        const step = param.step ?? 1;
        nextCfg[param.key] = Math.round(rawNext / step) * step;
        changed = true;
      }

      if (changed) {
        node.config = validateNodeConfigAgainstSchema(nextCfg, cap.params).config;
        mutatedNodeIds.push(node.id);
      }
    }
    if (mutatedNodeIds.length > 0) {
      summaryParts.push(`Ajustados parámetros en ${mutatedNodeIds.length} nodos desbloqueados según ritmo/desafío.`);
    }
  }

  // 2. Añadir o quitar capacidad respetando bloqueos y restricciones
  if (chosenOp === 'add_or_remove_capability') {
    const existingIds = new Set(working.nodes.map((n) => n.definitionId));
    const candidateCapIds: string[] = [];
    if (!forbidCombat && doc.intent.challenge >= 45 && !existingIds.has('entity.enemy')) {
      candidateCapIds.push('entity.enemy');
    }
    if (!forbidTimers && doc.intent.pace >= 55 && !existingIds.has('time.timer_cooldown')) {
      candidateCapIds.push('time.timer_cooldown');
    }
    if (doc.dimension !== '3d' && !existingIds.has('move.dash')) {
      candidateCapIds.push('move.dash');
    }
    if (!existingIds.has('fx.feedback_pack')) {
      candidateCapIds.push('fx.feedback_pack');
    }
    if (doc.intent.economyWeight >= 50 && !existingIds.has('entity.collectible')) {
      candidateCapIds.push('entity.collectible');
    }

    if (candidateCapIds.length > 0) {
      const pickedId = candidateCapIds[Math.floor(rng() * candidateCapIds.length)];
      const cap = getCapabilityDef(pickedId, working);
      if (cap) {
        const ins = insertCapabilityNode(working, cap, {
          origin: 'forge-generated',
          originReason: `Variación semilla ${seed} (orientada por intención)`,
        });
        working = ins.nextDoc;
        mutatedNodeIds.push(ins.node.id);
        summaryParts.push(`Añadida capacidad "${cap.name}".`);
        const solved = solveDependenciesAndAutoWire(working);
        working = solved.nextDoc;
      }
    } else {
      // Quitar un nodo opcional NO bloqueado ni esencial si existe alguno redundante
      const removable = working.nodes.find(
        (n) =>
          !n.locked &&
          n.origin === 'forge-generated' &&
          n.definitionId !== 'entity.player' &&
          n.kind !== 'goal'
      );
      if (removable) {
        working.nodes = working.nodes.filter((n) => n.id !== removable.id);
        working.connections = working.connections.filter(
          (c) => c.from.nodeId !== removable.id && c.to.nodeId !== removable.id
        );
        summaryParts.push(`Retirada capacidad opcional "${removable.label}".`);
      }
    }
  }

  // 3. Invertir relación (ej. plataforma móvil horizontal <-> vertical, enemigo <-> botín, etc.)
  if (chosenOp === 'invert_relation') {
    const plat = working.nodes.find((n) => !n.locked && n.definitionId === 'world.moving_platform');
    if (plat) {
      plat.config = { ...plat.config, axis: plat.config.axis === 'x' ? 'y' : 'x' };
      mutatedNodeIds.push(plat.id);
      summaryParts.push(`Invertido eje de "${plat.label}" a ${plat.config.axis === 'x' ? 'horizontal' : 'vertical'}.`);
    } else {
      const enemy = working.nodes.find((n) => !n.locked && n.definitionId === 'move.patrol_chase');
      if (enemy) {
        const curDetect = Number(enemy.config.detectRadius ?? 320);
        enemy.config = {
          ...enemy.config,
          detectRadius: curDetect > 200 ? 120 : 420,
        };
        mutatedNodeIds.push(enemy.id);
        summaryParts.push(`Invertido alcance de detección de "${enemy.label}".`);
      }
    }
  }

  // 4. Cambiar temporalidad (enfriamientos / ciclo día-noche)
  if (chosenOp === 'shift_temporality' && !forbidTimers) {
    const dayNight = working.nodes.find((n) => !n.locked && n.definitionId === 'time.day_night');
    if (dayNight) {
      const curStart = Number(dayNight.config.startHour ?? 9);
      dayNight.config = { ...dayNight.config, startHour: curStart < 15 ? 20 : 8 };
      mutatedNodeIds.push(dayNight.id);
      summaryParts.push(`Cambiada fase inicial del ciclo día/noche a ${dayNight.config.startHour}:00h.`);
    } else if (!working.nodes.some((n) => n.definitionId === 'time.day_night')) {
      const dnCap = getCapabilityDef('time.day_night', working);
      if (dnCap) {
        const ins = insertCapabilityNode(working, dnCap, {
          origin: 'forge-generated',
          originReason: `Ciclo temporal introducido por variación ${seed}`,
        });
        working = ins.nextDoc;
        mutatedNodeIds.push(ins.node.id);
        summaryParts.push('Añadido ciclo de Día/Noche.');
      }
    }
  }

  // 5. Mutar meta no bloqueada según exploración/desafío
  if (chosenOp === 'mutate_rules') {
    const unlockedGoal = working.goals.find((g) => !g.locked && g.kind === 'win' && typeof g.targetValue === 'number');
    if (unlockedGoal) {
      const cur = Number(unlockedGoal.targetValue ?? 3);
      const nextVal = Math.max(1, Math.round(cur * (0.8 + rng() * 0.6)));
      unlockedGoal.targetValue = nextVal;
      unlockedGoal.expression = `${unlockedGoal.variableName ?? 'puntos'} >= ${nextVal}`;
      summaryParts.push(`Meta "${unlockedGoal.label}" ajustada a objetivo ${nextVal}.`);
    }
  }

  // Aplicar restricciones finales explícitas (nunca sobre nodos bloqueados del usuario, pero sí avisando o respetando en generados)
  if (forbidCombat) {
    const removedCombatIds = new Set(
      working.nodes
        .filter((n) => !n.locked && (n.definitionId.startsWith('combat.') || n.definitionId === 'entity.enemy'))
        .map((n) => n.id)
    );
    if (removedCombatIds.size > 0) {
      working.nodes = working.nodes.filter((n) => !removedCombatIds.has(n.id));
      working.connections = working.connections.filter(
        (c) => !removedCombatIds.has(c.from.nodeId) && !removedCombatIds.has(c.to.nodeId)
      );
      summaryParts.push('Aplicada restricción "sin combate" en nodos no bloqueados.');
    }
  }

  const snapshot: ForgeVariantRecord['snapshot'] = {
    dimension: working.dimension,
    seed,
    intent: structuredClone(working.intent),
    nodes: structuredClone(working.nodes),
    connections: structuredClone(working.connections),
    groups: structuredClone(working.groups),
    goals: structuredClone(working.goals),
    generation: {
      algorithm: `forge-search:${chosenOp}`,
      seed,
      constraints: [...working.intent.constraints],
      parentVariantId,
      mutatedNodeIds,
      summary: summaryParts.join(' ') || `Variación determinista con semilla ${seed}.`,
    },
  };

  const docHash = computeForgeDocumentHash({
    schemaVersion: working.schemaVersion,
    ...snapshot,
  });

  const record: ForgeVariantRecord = {
    id: `var_${seed}_${chosenOp}`,
    label: `Variante #${String(seed % 1000).padStart(3, '0')}`,
    seed,
    parentId: parentVariantId,
    createdAt: Date.now(),
    mutationSummary: snapshot.generation!.summary!,
    documentHash: docHash,
    snapshot,
  };

  variantMemoCache.set(cacheKey, structuredClone(record));
  return record;
}

/**
 * Genera una familia de variantes diversas (archivo estilo MAP-Elites por firma ritmo/riesgo/economía)
 * bajo presupuesto estricto de lote y tiempo, con soporte de cancelación sin bloquear el hilo UI.
 */
export function generateVariationFamily(
  doc: ForgeDocument,
  baseSeed: number,
  budget: VariationSearchBudget = { batchSize: 4, maxTimeMs: 120 }
): VariationSearchBatchResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const safeBatch = Math.min(12, Math.max(1, budget.batchSize));
  const archive = new Map<string, ForgeVariantRecord>();
  const ops: VariationMutationOp[] = [
    'mutate_values',
    'add_or_remove_capability',
    'invert_relation',
    'shift_temporality',
    'mutate_rules',
  ];

  let explored = 0;
  let cacheHits = 0;
  let cancelled = false;
  const maxAttempts = safeBatch * 3;

  for (let i = 0; i < maxAttempts; i++) {
    if (budget.isCancelled?.()) {
      cancelled = true;
      break;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - t0 > budget.maxTimeMs && archive.size > 0) {
      break;
    }
    const candidateSeed = sanitizeSeed(baseSeed + i * 7919);
    const op = ops[i % ops.length];
    const cacheKey = `${doc.schemaVersion}:${computeForgeDocumentHash(doc)}:${candidateSeed}:${op}`;
    if (variantMemoCache.has(cacheKey)) cacheHits += 1;

    const variant = generateSingleVariation(doc, candidateSeed, op, doc.activeVariantId);
    explored += 1;

    const sig = deriveBehaviorSignature(variant.snapshot);
    const nicheKey = `${Math.floor(sig.paceScore / 15)}:${Math.floor(sig.riskScore / 25)}:${Math.floor(sig.economyScore / 25)}`;
    if (!archive.has(nicheKey)) {
      archive.set(nicheKey, variant);
    }
    if (archive.size >= safeBatch) break;
  }

  return {
    variants: Array.from(archive.values()),
    cacheHits,
    exploredCount: explored,
    cancelled,
    elapsedMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
  };
}

export interface VariantComparisonDiff {
  addedNodes: string[];
  removedNodes: string[];
  modifiedParams: Array<{ nodeLabel: string; paramKey: string; fromVal: string; toVal: string }>;
  addedConnections: number;
  removedConnections: number;
  goalChanges: string[];
}

export function compareVariants(
  base: Pick<ForgeDocument, 'nodes' | 'connections' | 'goals'>,
  target: ForgeVariantRecord['snapshot']
): VariantComparisonDiff {
  const baseById = new Map(base.nodes.map((n) => [n.id, n]));
  const targetById = new Map(target.nodes.map((n) => [n.id, n]));

  const addedNodes = target.nodes.filter((n) => !baseById.has(n.id)).map((n) => n.label);
  const removedNodes = base.nodes.filter((n) => !targetById.has(n.id)).map((n) => n.label);
  const modifiedParams: VariantComparisonDiff['modifiedParams'] = [];

  for (const tNode of target.nodes) {
    const bNode = baseById.get(tNode.id);
    if (!bNode) continue;
    for (const key of Object.keys(tNode.config)) {
      if (JSON.stringify(bNode.config[key]) !== JSON.stringify(tNode.config[key])) {
        modifiedParams.push({
          nodeLabel: tNode.label,
          paramKey: key,
          fromVal: String(bNode.config[key]),
          toVal: String(tNode.config[key]),
        });
      }
    }
  }

  const baseConnIds = new Set(base.connections.map((c) => c.id));
  const targetConnIds = new Set(target.connections.map((c) => c.id));
  const addedConnections = target.connections.filter((c) => !baseConnIds.has(c.id)).length;
  const removedConnections = base.connections.filter((c) => !targetConnIds.has(c.id)).length;

  const goalChanges: string[] = [];
  for (const tg of target.goals) {
    const bg = base.goals.find((g) => g.id === tg.id);
    if (!bg) goalChanges.push(`Nueva meta: ${tg.label} (${tg.expression})`);
    else if (bg.expression !== tg.expression) {
      goalChanges.push(`Meta "${tg.label}": ${bg.expression} → ${tg.expression}`);
    }
  }

  return {
    addedNodes,
    removedNodes,
    modifiedParams,
    addedConnections,
    removedConnections,
    goalChanges,
  };
}

/**
 * Fusiona de forma explícita un subconjunto seleccionado de nodos no conflictivos desde una variante hacia el documento actual.
 */
export function mergeVariantNodesIntoDocument(
  currentDoc: ForgeDocument,
  variant: ForgeVariantRecord,
  nodeIdsToMerge: string[]
): { nextDoc: ForgeDocument; mergedCount: number; skippedLockedCount: number } {
  const mergeSet = new Set(nodeIdsToMerge);
  const curById = new Map(currentDoc.nodes.map((n) => [n.id, n]));
  const nextNodes = [...currentDoc.nodes];
  let mergedCount = 0;
  let skippedLockedCount = 0;

  for (const vNode of variant.snapshot.nodes) {
    if (!mergeSet.has(vNode.id)) continue;
    const existing = curById.get(vNode.id);
    if (existing) {
      if (existing.locked) {
        skippedLockedCount += 1;
        continue;
      }
      const idx = nextNodes.findIndex((n) => n.id === existing.id);
      if (idx >= 0) {
        nextNodes[idx] = { ...structuredClone(vNode), locked: existing.locked };
        mergedCount += 1;
      }
    } else {
      nextNodes.push(structuredClone(vNode));
      mergedCount += 1;
    }
  }

  const finalIds = new Set(nextNodes.map((n) => n.id));
  const existingConnKey = new Set(
    currentDoc.connections.map((c) => `${c.from.nodeId}:${c.from.portId}->${c.to.nodeId}:${c.to.portId}`)
  );
  const nextConns = [...currentDoc.connections];
  for (const vc of variant.snapshot.connections) {
    if (!finalIds.has(vc.from.nodeId) || !finalIds.has(vc.to.nodeId)) continue;
    const key = `${vc.from.nodeId}:${vc.from.portId}->${vc.to.nodeId}:${vc.to.portId}`;
    if (!existingConnKey.has(key)) {
      nextConns.push(structuredClone(vc));
      existingConnKey.add(key);
    }
  }

  return {
    mergedCount,
    skippedLockedCount,
    nextDoc: {
      ...currentDoc,
      nodes: nextNodes,
      connections: nextConns,
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `Fusionados ${mergedCount} nodos desde ${variant.label}.`,
          kind: 'variation',
        },
        ...currentDoc.historyLog.slice(0, 49),
      ],
    },
  };
}

export function updateForgeIntent(doc: ForgeDocument, patch: Partial<ForgeIntent>): ForgeDocument {
  return {
    ...doc,
    intent: {
      ...doc.intent,
      ...patch,
    },
  };
}
