import type { NexusProject } from '../../project/models/project';
import { createSeededRng } from '../model/forgeSchema';
import type {
  BotRunResult,
  ClassicalBotProfile,
  ForgeDocument,
  ForgeSimulationSessionResult,
} from '../model/forgeTypes';
import {
  describeForgeRuntimeHonesty,
  getHeadlessSessionSnapshotSummary,
  startHeadlessForgeSimulation,
  stepHeadlessForgeSession,
  type SimulationStepInputHint,
} from './headlessRunner';

export const BOT_PROFILES_META: Array<{
  profile: ClassicalBotProfile;
  label: string;
  description: string;
}> = [
  {
    profile: 'random_valid',
    label: 'Aleatorio válido',
    description: 'Ejecuta movimientos y acciones válidas con semilla para comprobar arranque y estabilidad.',
  },
  {
    profile: 'greedy',
    label: 'Codicioso',
    description: 'Persigue el objeto recolectable o recompensa más cercana en todo momento.',
  },
  {
    profile: 'explorer',
    label: 'Explorador',
    description: 'Prioriza celdas y coordenadas de escena aún no visitadas.',
  },
  {
    profile: 'prudent',
    label: 'Prudente',
    description: 'Evita enemigos y amenazas cercanas antes de avanzar hacia la meta.',
  },
  {
    profile: 'goal_first',
    label: 'Objetivo primero',
    description: 'Se dirige directamente al objetivo principal (puerta o zona meta tras reunir requisitos).',
  },
  {
    profile: 'adversarial',
    label: 'Adversarial',
    description: 'Busca bucles sin salida, colisiones repetidas o bloqueos contra muros/enemigos.',
  },
];

function computeInputForBot(
  profile: ClassicalBotProfile,
  player: { x: number; y: number; z?: number },
  collectibles: Array<{ x: number; y: number; z?: number }>,
  doors: Array<{ x: number; y: number; z?: number }>,
  enemies: Array<{ x: number; y: number; z?: number }>,
  tick: number,
  rng: () => number,
  visitedBuckets: Set<string>,
  is3D: boolean
): SimulationStepInputHint {
  // Buscar enemigo cercano para perfil prudente
  let nearestEnemy: { x: number; y: number; dist: number } | null = null;
  for (const en of enemies) {
    const dx = (is3D ? en.x : en.x) - player.x;
    const dy = (is3D ? (en.z ?? 0) : en.y) - (is3D ? (player.z ?? 0) : player.y);
    const d = Math.hypot(dx, dy);
    if (!nearestEnemy || d < nearestEnemy.dist) {
      nearestEnemy = { x: en.x, y: is3D ? (en.z ?? 0) : en.y, dist: d };
    }
  }

  let targetX = player.x;
  let targetY = is3D ? (player.z ?? 0) : player.y;

  const findNearest = (arr: Array<{ x: number; y: number; z?: number }>) => {
    let best: { x: number; y: number; d: number } | null = null;
    for (const item of arr) {
      const ix = item.x;
      const iy = is3D ? (item.z ?? 0) : item.y;
      const d = Math.hypot(ix - player.x, iy - (is3D ? (player.z ?? 0) : player.y));
      if (!best || d < best.d) best = { x: ix, y: iy, d };
    }
    return best;
  };

  if (profile === 'random_valid') {
    const dir = Math.floor((tick / 18 + rng() * 4) % 4);
    return {
      left: dir === 0,
      right: dir === 1,
      up: dir === 2,
      down: dir === 3,
      jump: tick % 25 === 0,
      action1: tick % 30 === 0,
    };
  }

  if (profile === 'adversarial') {
    // Alternar rápidamente o ir directo contra amenaza para detectar muertes / ciclos
    const nearestThreat = findNearest(enemies);
    if (nearestThreat) {
      targetX = nearestThreat.x;
      targetY = nearestThreat.y;
    } else {
      return {
        left: tick % 12 < 6,
        right: tick % 12 >= 6,
        jump: tick % 15 === 0,
      };
    }
  } else if (profile === 'prudent' && nearestEnemy && nearestEnemy.dist < (is3D ? 4.5 : 140)) {
    // Alejarse de la amenaza
    const py = is3D ? (player.z ?? 0) : player.y;
    return {
      left: nearestEnemy.x > player.x,
      right: nearestEnemy.x < player.x,
      up: nearestEnemy.y > py,
      down: nearestEnemy.y < py,
      jump: tick % 20 === 0,
    };
  } else if (profile === 'greedy') {
    const c = findNearest(collectibles) ?? findNearest(doors);
    if (c) {
      targetX = c.x;
      targetY = c.y;
    } else {
      targetX = player.x + Math.cos(tick * 0.08) * 100;
      targetY = (is3D ? (player.z ?? 0) : player.y) + Math.sin(tick * 0.08) * 100;
    }
  } else if (profile === 'goal_first') {
    // Si hay puertas y ya no quedan llaves/recolectables o no hay, ir directo a puerta
    const d = (collectibles.length === 0 ? findNearest(doors) : findNearest(collectibles)) ?? findNearest(doors);
    if (d) {
      targetX = d.x;
      targetY = d.y;
    } else {
      targetX = player.x + 120;
    }
  } else {
    // explorer: buscar cuadrante menos visitado o próximo elemento
    const c = findNearest(collectibles) ?? findNearest(doors);
    const px = player.x;
    const py = is3D ? (player.z ?? 0) : player.y;
    const bucket = `${Math.round(px / (is3D ? 2 : 64))},${Math.round(py / (is3D ? 2 : 64))}`;
    if (c && visitedBuckets.size < 6) {
      targetX = c.x;
      targetY = c.y;
    } else {
      const angle = (visitedBuckets.size * 1.1 + tick * 0.05) % (Math.PI * 2);
      targetX = px + Math.cos(angle) * 100;
      targetY = py + Math.sin(angle) * 100;
    }
    void bucket;
  }

  const py = is3D ? (player.z ?? 0) : player.y;
  const threshold = is3D ? 0.15 : 8;
  return {
    left: targetX < player.x - threshold,
    right: targetX > player.x + threshold,
    up: targetY < py - threshold,
    down: targetY > py + threshold,
    jump: tick % 24 === 0 || (targetY < py - 35 && !is3D),
    action1: tick % 18 === 0,
  };
}

/**
 * Ejecuta un bot clásico explícito (sin IA neuronal) sobre el runtime real de NEXUS.
 */
export function runClassicalBotEvaluation(
  baseProject: NexusProject,
  doc: ForgeDocument,
  profile: ClassicalBotProfile,
  options?: { maxTicks?: number; seedOffset?: number }
): BotRunResult {
  const maxTicks = Math.max(30, Math.min(600, options?.maxTicks ?? 180));
  const runSeed = doc.seed + (options?.seedOffset ?? 0);
  const rng = createSeededRng(runSeed);

  const started = startHeadlessForgeSimulation(baseProject, { ...doc, seed: runSeed });
  if (!started.ok) {
    return {
      profile,
      seed: runSeed,
      ticksSimulated: 0,
      durationSec: 0,
      startedClean: false,
      finishedWithoutError: false,
      outcome: 'unsupported',
      goalReachedCount: 0,
      routesFound: 0,
      loopDetected: false,
      deadlockDetected: true,
      damageEvents: 0,
      deathCount: 0,
      resourcesCollected: 0,
      resourcesTotal: doc.nodes.filter((n) => n.definitionId === 'entity.collectible').length,
      interactionsWithoutFeedback: 0,
      economySources: 0,
      economySinks: 0,
      distinctSystemsTriggered: 0,
      runtimeModeUsed: doc.dimension === '3d' ? '3d_headless_real' : '2d_headless_real',
      honestyNote: `No se pudo iniciar simulación: ${started.error}`,
      traces: [],
    };
  }

  const session = started.session;
  const is3D = session.kind === '3d';
  const visitedBuckets = new Set<string>();
  let stalledTicks = 0;
  let lastPosKey = '';
  let damageEvents = 0;
  let deathCount = 0;
  let prevHp: number | undefined;
  const initialSummary = getHeadlessSessionSnapshotSummary(session);
  const initialCollectibles = initialSummary.objectPositions.filter((o) => o.role === 'collectible').length;

  let finishedWithoutError = true;
  let outcome: BotRunResult['outcome'] = 'timeout';

  try {
    for (let t = 0; t < maxTicks; t++) {
      const snap = getHeadlessSessionSnapshotSummary(session);
      if (snap.outcome === 'victory') {
        outcome = 'victory';
        break;
      }
      if (snap.outcome === 'defeat') {
        outcome = 'defeat';
        deathCount += 1;
        break;
      }

      const player =
        snap.objectPositions.find((o) => o.role === 'player') ??
        snap.objectPositions[0] ?? { id: 'none', name: 'N/A', x: 0, y: 0, z: 0 };
      const collectibles = snap.objectPositions.filter((o) => o.role === 'collectible');
      const doors = snap.objectPositions.filter((o) => o.name.toLowerCase().includes('puerta') || o.name.toLowerCase().includes('door'));
      const enemies = snap.objectPositions.filter((o) => o.role === 'enemy');

      if (typeof player.hp === 'number') {
        if (prevHp !== undefined && player.hp < prevHp) {
          damageEvents += 1;
        }
        prevHp = player.hp;
      }

      const posKey = `${Math.round(player.x / (is3D ? 0.5 : 16))},${Math.round(player.y / (is3D ? 0.5 : 16))}`;
      visitedBuckets.add(posKey);
      if (posKey === lastPosKey) {
        stalledTicks += 1;
      } else {
        stalledTicks = 0;
        lastPosKey = posKey;
      }

      const input = computeInputForBot(profile, player, collectibles, doors, enemies, t, rng, visitedBuckets, is3D);
      stepHeadlessForgeSession(session, doc, input);
    }
  } catch {
    finishedWithoutError = false;
    outcome = 'unsupported';
  }

  const finalSummary = getHeadlessSessionSnapshotSummary(session);
  const remainingCollectibles = finalSummary.objectPositions.filter((o) => o.role === 'collectible').length;
  const collected = Math.max(0, initialCollectibles - remainingCollectibles);
  const loopDetected = outcome === 'timeout' && visitedBuckets.size <= 2 && session.tick >= 60;
  const deadlockDetected = outcome === 'timeout' && stalledTicks >= 90 && doc.goals.length > 0;
  if (outcome === 'timeout' && deadlockDetected) outcome = 'deadlock';
  else if (outcome === 'timeout' && loopDetected) outcome = 'cycle';

  const hasFeedback = doc.nodes.some((n) =>
    ['ui.hud_bar', 'ui.toast_audio', 'cam.follow'].includes(n.definitionId)
  );
  const interactionsCount = session.traces.filter((tr) => tr.eventReceived !== 'scene.start').length;

  const honestyNote = is3D
    ? 'Ejecutado en runtime 3D real de NEXUS (createSimulation3DState) sin renderizado WebGL.'
    : 'Ejecutado en runtime 2D real de NEXUS (RuntimeSceneManager) con físicas y reglas nativas.';

  return {
    profile,
    seed: runSeed,
    ticksSimulated: session.tick,
    durationSec: session.timeSec,
    startedClean: true,
    finishedWithoutError,
    outcome,
    goalReachedCount: outcome === 'victory' ? 1 : 0,
    routesFound: outcome === 'victory' ? 1 : visitedBuckets.size > 3 ? 1 : 0,
    loopDetected,
    deadlockDetected,
    damageEvents,
    deathCount,
    resourcesCollected: collected,
    resourcesTotal: initialCollectibles,
    interactionsWithoutFeedback: !hasFeedback && interactionsCount > 0 ? interactionsCount : 0,
    economySources: doc.nodes.filter((n) => n.definitionId === 'entity.collectible' || n.definitionId === 'econ.recipe').length,
    economySinks: doc.nodes.filter((n) => n.definitionId === 'econ.shop').length,
    distinctSystemsTriggered: finalSummary.rulesTriggeredCount,
    runtimeModeUsed: is3D ? '3d_headless_real' : '2d_headless_real',
    honestyNote,
    traces: session.traces.slice(-60),
  };
}

/**
 * Ejecuta una batería completa de simulación + bots clásicos seleccionados para el panel Ejecución de Forge.
 */
export function runForgeVerificationSuite(
  baseProject: NexusProject,
  doc: ForgeDocument,
  profiles: ClassicalBotProfile[] = ['random_valid', 'greedy', 'goal_first', 'adversarial'],
  ticksPerBot = 150
): ForgeSimulationSessionResult {
  const honesty = describeForgeRuntimeHonesty(doc);
  const baseStart = startHeadlessForgeSimulation(baseProject, doc);
  if (!baseStart.ok) {
    return {
      mode: doc.dimension === '3d' ? '3d' : '2d',
      runtimeLabel: honesty.runtimeLabel,
      honestyBanner: honesty.honestyBanner,
      startedClean: false,
      error: baseStart.error,
      ticksRun: 0,
      finalVariables: {},
      traces: [],
      botReports: [],
    };
  }

  const session = baseStart.session;
  for (let i = 0; i < 30; i++) {
    stepHeadlessForgeSession(session, doc, { right: i % 20 < 10 });
  }
  const summary = getHeadlessSessionSnapshotSummary(session);
  const botReports = profiles.map((p, idx) =>
    runClassicalBotEvaluation(baseProject, doc, p, { maxTicks: ticksPerBot, seedOffset: idx + 1 })
  );

  return {
    mode: doc.dimension === '3d' ? '3d' : '2d',
    runtimeLabel: honesty.runtimeLabel,
    honestyBanner: honesty.honestyBanner,
    startedClean: true,
    ticksRun: summary.tick,
    finalVariables: summary.variables,
    traces: session.traces,
    botReports,
  };
}
