import type { ForgeDocument } from '../model/forgeTypes';

export interface AbstractStateGraphReport {
  mode: 'discrete_abstract_fsm';
  reachableGoalCount: number;
  totalGoalCount: number;
  unreachableGoals: Array<{ goalId: string; label: string; reason: string }>;
  deadlockDetected: boolean;
  deadlockReason?: string;
  economyReport: {
    sourcesCount: number;
    sinksCount: number;
    hasInflationRisk: boolean;
    hasDeadEndSink: boolean;
    notes: string[];
  };
  honestyStatement: string;
}

/**
 * Construye un grafo de estados abstracto discreto sobre metas, llaves, puertas,
 * variables, fuentes y sumideros económicos para detectar bloqueos o metas inalcanzables.
 * Nunca afirma prueba matemática sobre física espacial continua.
 */
export function analyzeAbstractStateReachability(doc: ForgeDocument): AbstractStateGraphReport {
  const activeNodes = doc.nodes.filter((n) => n.enabled);
  const collectibleNodes = activeNodes.filter((n) => n.definitionId === 'entity.collectible');
  const doorNodes = activeNodes.filter((n) => n.definitionId === 'entity.door');
  const shopNodes = activeNodes.filter((n) => n.definitionId === 'econ.shop');
  const craftNodes = activeNodes.filter((n) => n.definitionId === 'econ.crafting');
  const waveNodes = activeNodes.filter((n) => n.definitionId === 'time.wave_spawner');
  const lootNodes = activeNodes.filter((n) => n.definitionId === 'econ.loot_drop');
  const customNodes = activeNodes.filter((n) => n.kind === 'custom-code');
  const playerExists = activeNodes.some((n) => n.definitionId === 'entity.player');
  const canMove = activeNodes.some((n) =>
    ['move.platformer', 'move.topdown', 'move.player_3d', 'entity.vehicle'].includes(n.definitionId)
  );

  // Analizar fuentes de recursos disponibles por variable/itemId
  const supplyByKey = new Map<string, number>();
  let infiniteSourceCount = 0;

  for (const col of collectibleNodes) {
    const key = String(col.config.itemId ?? 'puntos');
    const amount = Math.max(1, Number(col.config.amount ?? 1));
    const respawn = Number(col.config.respawnSec ?? 0);
    if (key === 'moneda' || key === 'puntos') {
      supplyByKey.set('puntos', (supplyByKey.get('puntos') ?? 0) + amount);
    }
    supplyByKey.set(key, (supplyByKey.get(key) ?? 0) + amount);
    if (respawn > 0) infiniteSourceCount += 1;
  }

  if (lootNodes.length > 0 || waveNodes.length > 0) {
    infiniteSourceCount += lootNodes.length;
    supplyByKey.set('puntos', (supplyByKey.get('puntos') ?? 0) + lootNodes.length * 10);
  }

  // Crafting añade fuente de su outputItem si tiene input alcanzable
  for (const craft of craftNodes) {
    const inItem = String(craft.config.inputItem ?? 'madera');
    const inAmt = Math.max(1, Number(craft.config.inputAmount ?? 1));
    const outItem = String(craft.config.outputItem ?? 'herramienta');
    if ((supplyByKey.get(inItem) ?? 0) >= inAmt) {
      supplyByKey.set(outItem, (supplyByKey.get(outItem) ?? 0) + 1);
    }
  }

  const unreachableGoals: AbstractStateGraphReport['unreachableGoals'] = [];
  let reachableGoalCount = 0;
  let deadlockDetected = false;
  let deadlockReason: string | undefined;

  for (const goal of doc.goals) {
    if (goal.kind === 'lose') {
      const hasDanger = activeNodes.some(
        (n) =>
          n.definitionId === 'combat.contact_damage' ||
          n.definitionId === 'entity.enemy' ||
          n.definitionId === 'time.timer_cooldown'
      );
      if (hasDanger) reachableGoalCount += 1;
      else {
        unreachableGoals.push({
          goalId: goal.id,
          label: goal.label,
          reason: 'No hay ninguna fuente de daño o peligro conectada para alcanzar esta condición de derrota.',
        });
      }
      continue;
    }

    // Metas de victoria / progreso
    if (!playerExists || !canMove) {
      unreachableGoals.push({
        goalId: goal.id,
        label: goal.label,
        reason: !playerExists
          ? 'Falta entidad Jugador capaz de ejecutar acciones hacia la meta.'
          : 'El Jugador no tiene capacidad de movimiento habilitada.',
      });
      deadlockDetected = true;
      deadlockReason = 'Estado inicial bloqueado: no hay actor con capacidad de desplazamiento.';
      continue;
    }

    if (goal.definitionMatchesDoor || goal.label.toLowerCase().includes('salida') || goal.label.toLowerCase().includes('puerta')) {
      const door = doorNodes[0];
      if (!door) {
        unreachableGoals.push({
          goalId: goal.id,
          label: goal.label,
          reason: 'Falta un nodo Puerta / Portal de Salida.',
        });
        continue;
      }
      const reqKeys = Number(door.config.requiresKeys ?? 0);
      const keyVar = String(door.config.keyVarName ?? 'llaves');
      const avail = supplyByKey.get(keyVar) ?? 0;
      if (reqKeys > 0 && avail < reqKeys && customNodes.length === 0) {
        unreachableGoals.push({
          goalId: goal.id,
          label: goal.label,
          reason: `La puerta requiere ${reqKeys} "${keyVar}", pero el diseño solo aporta ${avail}.`,
        });
        deadlockDetected = true;
        deadlockReason = `Puerta "${door.label}" inalcanzable: faltan ${reqKeys - avail} "${keyVar}".`;
        continue;
      }
      reachableGoalCount += 1;
      continue;
    }

    if (goal.variableName && typeof goal.targetValue === 'number') {
      const varName = goal.variableName;
      const target = goal.targetValue;
      const avail = supplyByKey.get(varName) ?? 0;
      if (varName === 'tiempo') {
        const hasTimer = activeNodes.some((n) => n.definitionId === 'time.timer_cooldown');
        if (hasTimer) reachableGoalCount += 1;
        else {
          unreachableGoals.push({
            goalId: goal.id,
            label: goal.label,
            reason: 'Falta un nodo Temporizador conectado al objetivo de supervivencia.',
          });
        }
        continue;
      }
      if (avail < target && infiniteSourceCount === 0 && customNodes.length === 0) {
        unreachableGoals.push({
          goalId: goal.id,
          label: goal.label,
          reason: `Recurso "${varName}" máximo disponible (${avail}) es inferior a la meta (${target}).`,
        });
        deadlockDetected = true;
        deadlockReason = `Meta "${goal.label}" imposible con los recursos actuales (${avail}/${target}).`;
        continue;
      }
      reachableGoalCount += 1;
      continue;
    }

    reachableGoalCount += 1;
  }

  const sourcesCount = collectibleNodes.length + lootNodes.length + craftNodes.length;
  const sinksCount = shopNodes.length + craftNodes.length + doorNodes.filter((d) => Number(d.config.requiresKeys ?? 0) > 0).length;
  const economyNotes: string[] = [];
  const hasInflationRisk = infiniteSourceCount > 0 && sinksCount === 0;
  const hasDeadEndSink = sinksCount > 0 && sourcesCount === 0;
  if (hasInflationRisk) {
    economyNotes.push('Existen fuentes regenerables de recursos sin sumideros (tienda o fabricación) que los consuman.');
  }
  if (hasDeadEndSink) {
    economyNotes.push('Hay tienda o fabricación configurada sin fuentes de ingresos o materiales.');
  }
  if (sourcesCount > 0 && sinksCount > 0) {
    economyNotes.push(`Economía equilibrada estructuralmente: ${sourcesCount} fuentes y ${sinksCount} sumideros.`);
  }

  return {
    mode: 'discrete_abstract_fsm',
    reachableGoalCount,
    totalGoalCount: doc.goals.length,
    unreachableGoals,
    deadlockDetected,
    deadlockReason,
    economyReport: {
      sourcesCount,
      sinksCount,
      hasInflationRisk,
      hasDeadEndSink,
      notes: economyNotes,
    },
    honestyStatement:
      'Análisis sobre grafo abstracto discreto de dependencias, llaves, variables y economía. La navegabilidad física exacta se verifica adicionalmente en simulación runtime.',
  };
}

declare module '../model/forgeTypes' {
  interface ForgeGoalDef {
    definitionMatchesDoor?: boolean;
  }
}
