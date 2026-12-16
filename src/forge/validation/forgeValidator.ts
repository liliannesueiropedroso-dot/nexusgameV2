import { createId } from '../../utils/id';
import type { NexusProject } from '../../project/models/project';
import type {
  ForgeDiagnostic,
  ForgeDocument,
  ForgeRuntimeTierStatus,
  ForgeSimulationSessionResult,
  ForgeValidationReport,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { validateCustomCardDefinition } from '../registry/customCardRuntime';
import { analyzeAbstractStateReachability } from './stateAnalyzer';

function worstTier(a: ForgeRuntimeTierStatus, b: ForgeRuntimeTierStatus): ForgeRuntimeTierStatus {
  if (a === 'unsupported' || b === 'unsupported') return 'unsupported';
  if (a === 'partial' || b === 'partial') return 'partial';
  return 'supported';
}

function isMovementControllerDef(defId: string): boolean {
  return (
    defId === 'move.platformer' ||
    defId === 'move.topdown' ||
    defId === 'move.player_3d' ||
    defId === 'beh.player_platformer' ||
    defId === 'beh.player_topdown' ||
    defId === 'beh.movement.platformer_pro' ||
    defId === 'beh.movement.topdown_8dir' ||
    defId === 'beh.player_3d'
  );
}

/**
 * Evaluador honesto en 7 niveles + invariantes estáticas completas (GDD §13).
 * Nunca afirma que el juego "100% funciona" cuando solo pasó validación estructural.
 */
export function evaluateForgeValidation(
  doc: ForgeDocument,
  project?: NexusProject,
  lastSimulation?: ForgeSimulationSessionResult | null
): ForgeValidationReport {
  const diagnostics: ForgeDiagnostic[] = [];
  const activeNodes = doc.nodes.filter((n) => n.enabled);
  const nodeIds = new Set(doc.nodes.map((n) => n.id));

  // ==================== NIVEL 1: ESTRUCTURAL ====================
  if (activeNodes.length === 0) {
    diagnostics.push({
      code: 'FORGE_EMPTY_CANVAS',
      severity: 'warning',
      tier: 'structural',
      location: 'Lienzo Forge',
      explanation: 'El lienzo de composición está vacío. Añade entidades o capacidades desde la biblioteca.',
      scope: 'Composición general',
    });
  }

  for (const card of doc.customCards) {
    const v = validateCustomCardDefinition(card);
    if (!v.valid) {
      diagnostics.push({
        code: 'FORGE_CUSTOM_CARD_INVALID',
        severity: 'error',
        tier: 'structural',
        location: `Tarjeta "${card.name}"`,
        explanation: v.errors.join(' '),
        scope: 'Extensión de código personalizada',
      });
    }
  }

  for (const n of doc.nodes) {
    const cap = getCapabilityDef(n.definitionId, doc);
    if (!cap) {
      diagnostics.push({
        code: 'FORGE_MISSING_CAPABILITY',
        severity: 'error',
        tier: 'structural',
        location: `Nodo "${n.label}"`,
        nodeId: n.id,
        explanation: `La definición "${n.definitionId}" no existe en el catálogo actual ni en tarjetas personalizadas.`,
        scope: 'Integridad de catálogo',
      });
    }
  }

  for (const c of doc.connections) {
    if (!nodeIds.has(c.from.nodeId) || !nodeIds.has(c.to.nodeId)) {
      diagnostics.push({
        code: 'FORGE_DANGLING_CONNECTION',
        severity: 'error',
        tier: 'structural',
        location: `Conexión ${c.id}`,
        connectionId: c.id,
        explanation: 'Una conexión referencia un nodo que ya no está en el lienzo.',
        scope: 'Grafo de conexiones',
        quickFix: {
          label: 'Limpiar conexión huérfana',
          description: 'Elimina el enlace roto sin tocar los nodos válidos.',
          removeConnectionIds: [c.id],
        },
      });
    }
  }

  // ==================== NIVEL 2: CONECTADO E INVARIANTES ====================
  for (const n of activeNodes) {
    const cap = getCapabilityDef(n.definitionId, doc);
    if (!cap) continue;
    for (const port of cap.ports) {
      if (!port.required) continue;
      const connected = doc.connections.some((c) =>
        port.direction === 'out'
          ? c.from.nodeId === n.id && c.from.portId === port.id
          : c.to.nodeId === n.id && c.to.portId === port.id
      );
      if (!connected) {
        diagnostics.push({
          code: 'FORGE_REQUIRED_PORT_UNCONNECTED',
          severity: 'error',
          tier: 'connected',
          location: `${n.label} · Puerto "${port.label}"`,
          nodeId: n.id,
          explanation: `El puerto obligatorio "${port.label}" (${port.direction}) no está conectado.`,
          scope: 'Contrato de puertos',
          associatedTest: 'Usa Auto-cablear para proponer la conexión o enlaza manualmente.',
        });
      }
    }
  }

  // Invariante 1: No dos controladores de movimiento incompatibles en el mismo actor sin política
  const actorControllers = new Map<string, string[]>();
  for (const c of doc.connections) {
    const targetNode = activeNodes.find((n) => n.id === c.to.nodeId);
    const sourceNode = activeNodes.find((n) => n.id === c.from.nodeId);
    if (
      sourceNode?.definitionId === 'entity.player' &&
      targetNode &&
      isMovementControllerDef(targetNode.definitionId)
    ) {
      const list = actorControllers.get(sourceNode.id) ?? [];
      list.push(targetNode.label);
      actorControllers.set(sourceNode.id, list);
    }
  }
  for (const [actorId, ctrls] of actorControllers.entries()) {
    if (ctrls.length > 1) {
      const actor = activeNodes.find((n) => n.id === actorId);
      diagnostics.push({
        code: 'FORGE_DUPLICATE_CONTROLLERS',
        severity: 'error',
        tier: 'connected',
        location: actor?.label ?? actorId,
        nodeId: actorId,
        explanation: `El actor tiene múltiples controladores de movimiento simultáneos (${ctrls.join(', ')}) sin política de cambio.`,
        scope: 'Invariante de control único',
      });
    }
  }

  // Invariante 2: Cámara requerida tiene objetivo válido (excepto política 'fixed')
  for (const camNode of activeNodes.filter((n) => n.definitionId === 'cam.follow' || n.definitionId === 'cam.third_person_3d')) {
    const mode =
      camNode.definitionId === 'cam.third_person_3d'
        ? String(camNode.config.mode3d ?? 'third_person_orbit')
        : String(camNode.config.mode2d ?? 'follow_smooth');
    const hasTarget = doc.connections.some((c) => c.to.nodeId === camNode.id && c.to.portId === 'target_in');
    if (mode !== 'fixed' && !hasTarget) {
      const targetCandidate =
        activeNodes.find((n) => n.definitionId === 'entity.player') ??
        activeNodes.find((n) => n.definitionId === 'entity.vehicle');
      diagnostics.push({
        code: 'FORGE_CAMERA_MISSING_TARGET',
        severity: 'warning',
        tier: 'connected',
        location: camNode.label,
        nodeId: camNode.id,
        explanation: `La cámara "${camNode.label}" no es fija y no tiene un actor objetivo conectado.`,
        scope: 'Invariante de cámara',
        quickFix: targetCandidate
          ? {
              label: `Conectar cámara a "${targetCandidate.label}"`,
              description: 'Enlaza la salida de actor del objetivo a la cámara.',
              addConnections: [
                {
                  id: createId('fconn'),
                  from: {
                    nodeId: targetCandidate.id,
                    portId: targetCandidate.definitionId === 'entity.vehicle' ? 'cam_out' : 'actor',
                  },
                  to: { nodeId: camNode.id, portId: 'target_in' },
                  adapterId:
                    targetCandidate.definitionId === 'entity.vehicle' ? undefined : 'adapter.actor_to_camera',
                  origin: 'auto',
                  explanation: `Quick-fix: conecta "${targetCandidate.label}" como objetivo de cámara.`,
                },
              ],
            }
          : undefined,
      });
    }
  }

  // Invariante 4: Todo recolectable tiene destino (inventario, puntuación o variable)
  for (const colNode of activeNodes.filter((n) => n.definitionId === 'entity.collectible')) {
    const hasOut = doc.connections.some((c) => c.from.nodeId === colNode.id && c.from.portId === 'on_collected');
    if (!hasOut) {
      diagnostics.push({
        code: 'FORGE_COLLECTIBLE_NO_DEST',
        severity: 'warning',
        tier: 'connected',
        location: colNode.label,
        nodeId: colNode.id,
        explanation: `El recolectable "${colNode.label}" no está conectado a puntuación, inventario ni variable.`,
        scope: 'Invariante de economía',
      });
    }
  }

  // Invariante 5: Toda fuente de daño tiene receptor con salud o destructible en la composición
  const hasDamageSource = activeNodes.some((n) =>
    [
      'combat.contact_damage',
      'combat.projectile',
      'combat.turret',
      'beh.combat.contact_damage',
      'beh.combat.turret_shooter',
      'beh.combat.melee_hitbox',
    ].includes(n.definitionId)
  );
  const hasDamageReceiver = activeNodes.some((n) =>
    [
      'stat.health',
      'combat.destructible',
      'beh.stat.health',
      'beh.combat.health_system',
      'beh.stat.shield',
    ].includes(n.definitionId)
  );
  if (hasDamageSource && !hasDamageReceiver) {
    diagnostics.push({
      code: 'FORGE_DAMAGE_WITHOUT_RECEIVER',
      severity: 'error',
      tier: 'connected',
      location: 'Sistema de combate',
      explanation: 'Hay fuentes de daño en el diseño, pero ninguna entidad posee Salud ni Destructible para recibirlo.',
      scope: 'Invariante de daño',
    });
  }

  // Invariante 6: Todo generador define qué crea, frecuencia, tope y limpieza
  for (const spawner of activeNodes.filter((n) => n.definitionId === 'time.wave_spawner')) {
    const tmpl = String(spawner.config.spawnTemplate ?? '').trim();
    const interval = Number(spawner.config.intervalSec ?? 0);
    const maxAlive = Number(spawner.config.maxAlive ?? 0);
    if (!tmpl || interval <= 0 || maxAlive <= 0) {
      diagnostics.push({
        code: 'FORGE_SPAWNER_INCOMPLETE',
        severity: 'error',
        tier: 'structural',
        location: spawner.label,
        nodeId: spawner.id,
        explanation: 'El generador de oleadas debe definir plantilla, frecuencia > 0 y tope máximo > 0.',
        scope: 'Invariante de generadores',
      });
    }
  }

  // Invariante 7: Interacciones / recolectables sin feedback audiovisual
  const hasFeedback = activeNodes.some((n) => n.definitionId === 'fx.feedback_pack');
  if (
    !hasFeedback &&
    activeNodes.some((n) => n.definitionId === 'entity.collectible' || n.definitionId === 'interact.switch')
  ) {
    diagnostics.push({
      code: 'FORGE_INTERACTION_NO_FEEDBACK',
      severity: 'note',
      tier: 'connected',
      location: 'Presentación y Feedback',
      explanation: 'Hay recolectables o interruptores sin bloque de Feedback Audiovisual (sonido o partículas).',
      scope: 'Experiencia del jugador',
      quickFix: {
        label: 'Añadir Feedback Audiovisual',
        description: 'Inserta un nodo de sonido y partículas para reforzar interacciones.',
        addNodes: [
          {
            id: createId('fn'),
            definitionId: 'fx.feedback_pack',
            definitionVersion: '1.0.0',
            kind: 'capability',
            label: 'Feedback Interacción',
            config: { soundPreset: 'coin', emitParticles: true, screenShake: false },
            position: { x: 520, y: 240 },
            locked: false,
            enabled: true,
            origin: 'forge-generated',
            originReason: 'Sugerido para dar respuesta audiovisual a interacciones.',
          },
        ],
      },
    });
  }

  // Invariante 8: Metas declaradas evaluables
  if (activeNodes.length > 0 && doc.goals.length === 0) {
    diagnostics.push({
      code: 'FORGE_NO_GOALS_DEFINED',
      severity: 'warning',
      tier: 'reachable',
      location: 'Objetivos del juego',
      explanation: 'No hay ninguna condición de victoria o derrota declarada en el diseño.',
      scope: 'Ciclo de juego',
    });
  }

  // Invariante 12: Reglas nativas duplicadas de mismo gatillo+tecla sin prioridad diferenciada
  const seenInputTriggerKeys = new Map<string, string>();
  for (const n of activeNodes) {
    if (!n.ruleSpec) continue;
    const trig = n.ruleSpec.trigger;
    if (trig.event.startsWith('input.') && trig.key) {
      const sig = `${trig.event}:${trig.key}:${n.ruleSpec.priority ?? 0}`;
      if (seenInputTriggerKeys.has(sig)) {
        diagnostics.push({
          code: 'FORGE_DUPLICATE_INPUT_RULE',
          severity: 'warning',
          tier: 'connected',
          location: n.label,
          nodeId: n.id,
          explanation: `Regla de entrada "${trig.key}" duplicada con la misma prioridad que "${seenInputTriggerKeys.get(sig)}".`,
          scope: 'Determinismo de reglas',
        });
      } else {
        seenInputTriggerKeys.set(sig, n.label);
      }
    }
  }

  // Invariante 13: Objetos de escena nativos no administrados por Forge se señalan (nunca se borran)
  if (project) {
    const activeScene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];
    if (activeScene) {
      const orphanNative = activeScene.objects.filter(
        (obj) => !doc.provenance.nativeToForge[obj.id]
      );
      if (orphanNative.length > 0) {
        diagnostics.push({
          code: 'FORGE_UNMANAGED_SCENE_OBJECTS',
          severity: 'note',
          tier: 'compatible',
          location: `Escena "${activeScene.name}"`,
          explanation: `${orphanNative.length} objeto(s) manual(es) en la escena no pertenecen a Forge (se conservarán intactos al compilar).`,
          scope: 'Convivencia con editor normal',
        });
      }
    }
  }

  // ==================== NIVEL 3: COMPATIBILIDAD 2D/3D/HTML5 ====================
  let agg2d: ForgeRuntimeTierStatus = 'supported';
  let agg3d: ForgeRuntimeTierStatus = 'supported';
  let aggHtml5: ForgeRuntimeTierStatus = 'supported';
  let aggHeadless: ForgeRuntimeTierStatus = 'supported';

  for (const n of activeNodes) {
    const cap = getCapabilityDef(n.definitionId, doc);
    if (!cap) continue;
    agg2d = worstTier(agg2d, cap.support.dim2d);
    agg3d = worstTier(agg3d, cap.support.dim3d);
    aggHtml5 = worstTier(aggHtml5, cap.support.html5Export);
    const hl = doc.dimension === '3d' ? cap.support.headlessSim3d : cap.support.headlessSim2d;
    aggHeadless = worstTier(aggHeadless, hl);

    if (doc.dimension === '2d' && cap.support.dim2d === 'unsupported') {
      diagnostics.push({
        code: 'FORGE_UNSUPPORTED_IN_2D',
        severity: 'error',
        tier: 'compatible',
        location: n.label,
        nodeId: n.id,
        explanation: `"${cap.name}" no está soportada en proyectos 2D (${cap.support.notes}).`,
        scope: 'Compatibilidad dimensional',
      });
    } else if (doc.dimension === '3d' && cap.support.dim3d === 'unsupported') {
      diagnostics.push({
        code: 'FORGE_UNSUPPORTED_IN_3D',
        severity: 'error',
        tier: 'compatible',
        location: n.label,
        nodeId: n.id,
        explanation: `"${cap.name}" solo opera en 2D actualmente; no existe implementación equivalente 3D verificada.`,
        scope: 'Compatibilidad dimensional',
      });
    } else if (doc.dimension === '3d' && cap.support.dim3d === 'partial') {
      diagnostics.push({
        code: 'FORGE_PARTIAL_IN_3D',
        severity: 'warning',
        tier: 'compatible',
        location: n.label,
        nodeId: n.id,
        explanation: `En 3D "${cap.name}" tiene soporte parcial: ${cap.support.notes}`,
        scope: 'Cobertura honesta 3D',
      });
    }

    // Invariante 14: Requisitos mínimos por dimensión (ej. plataforma 2D necesita suelo o jugador)
    const isPlatformerActive =
      n.definitionId === 'move.platformer' ||
      n.definitionId === 'beh.movement.platformer_pro' ||
      (n.definitionId === 'entity.player' &&
        (n.config.defaultController === 'player_platformer' ||
          n.config.defaultController === 'movement.platformer_pro'));
    if (
      isPlatformerActive &&
      !activeNodes.some((x) => x.definitionId === 'entity.platform_ground' || x.definitionId === 'entity.terrain_3d')
    ) {
      diagnostics.push({
        code: 'FORGE_PLATFORMER_NO_GROUND',
        severity: 'warning',
        tier: 'simulable',
        location: n.label,
        nodeId: n.id,
        explanation: 'El movimiento plataformas tiene gravedad, pero no hay ningún Suelo / Plataforma en el diseño.',
        scope: 'Requisitos mínimos 2D',
      });
    }
  }

  // Verificar placeholders visuales honestamente
  const placeholderNodes = activeNodes.filter((n) => n.visual?.isPlaceholder);
  if (placeholderNodes.length > 0) {
    diagnostics.push({
      code: 'FORGE_VISUAL_PLACEHOLDERS',
      severity: 'note',
      tier: 'compatible',
      location: 'Visuales y Animación',
      explanation: `${placeholderNodes.length} entidad(es) usan primitivas placeholder para probar lógica sin assets finales.`,
      scope: 'Estado visual',
    });
  }

  // ==================== NIVEL 5: ALCANZABILIDAD ABSTRACTA ====================
  const reachReport = analyzeAbstractStateReachability(doc);
  for (const bad of reachReport.unreachableGoals) {
    diagnostics.push({
      code: 'FORGE_GOAL_UNREACHABLE',
      severity: 'error',
      tier: 'reachable',
      location: `Objetivo "${bad.label}"`,
      explanation: bad.reason,
      scope: 'Análisis de estados y dependencias',
    });
  }
  if (reachReport.economyReport.hasDeadEndSink) {
    diagnostics.push({
      code: 'FORGE_ECONOMY_DEAD_END',
      severity: 'warning',
      tier: 'reachable',
      location: 'Economía del sistema',
      explanation: 'Hay tienda o estación de fabricación sin ninguna fuente de recursos o moneda.',
      scope: 'Fuentes y sumideros',
    });
  }

  // ==================== CALCULAR LOS 7 ESTADOS HONESTOS ====================
  const hasErrInTier = (tier: ForgeDiagnostic['tier']) =>
    diagnostics.some((d) => d.tier === tier && d.severity === 'error');
  const hasWarnInTier = (tier: ForgeDiagnostic['tier']) =>
    diagnostics.some((d) => d.tier === tier && d.severity === 'warning');

  const structural: ForgeValidationReport['tiers']['structural'] = hasErrInTier('structural')
    ? 'fail'
    : activeNodes.length === 0
      ? 'warn'
      : 'pass';
  const connected: ForgeValidationReport['tiers']['connected'] =
    structural === 'fail' ? 'fail' : hasErrInTier('connected') ? 'fail' : hasWarnInTier('connected') ? 'warn' : 'pass';
  const compatible: ForgeValidationReport['tiers']['compatible'] =
    hasErrInTier('compatible') ? 'fail' : hasWarnInTier('compatible') ? 'warn' : 'pass';
  const simulable: ForgeValidationReport['tiers']['simulable'] =
    activeNodes.length === 0
      ? 'not_run'
      : structural === 'fail' || compatible === 'fail'
        ? 'fail'
        : lastSimulation
          ? lastSimulation.startedClean
            ? 'pass'
            : 'fail'
          : hasWarnInTier('simulable')
            ? 'warn'
            : 'not_run';
  const reachable: ForgeValidationReport['tiers']['reachable'] =
    doc.goals.length === 0
      ? 'warn'
      : hasErrInTier('reachable')
        ? 'fail'
        : reachReport.reachableGoalCount === reachReport.totalGoalCount
          ? 'pass'
          : 'warn';
  const tested: ForgeValidationReport['tiers']['tested'] = !lastSimulation
    ? 'not_run'
    : !lastSimulation.startedClean
      ? 'fail'
      : lastSimulation.botReports.some((b) => b.outcome === 'victory')
        ? 'pass'
        : 'warn';
  const exportable: ForgeValidationReport['tiers']['exportable'] =
    structural === 'fail' || compatible === 'fail' || aggHtml5 === 'unsupported'
      ? 'fail'
      : aggHtml5 === 'partial'
        ? 'warn'
        : 'pass';

  let highestReliableClaim = 'Solo estructura comprobada (sin ejecución en runtime)';
  if (activeNodes.length === 0) {
    highestReliableClaim = 'Lienzo vacío: añade piezas desde la biblioteca o bloques compuestos.';
  } else if (structural === 'fail') {
    highestReliableClaim = 'Errores estructurales: corrígelos antes de compilar.';
  } else if (connected === 'fail' || compatible === 'fail') {
    highestReliableClaim = 'Estructura válida, con puertos pendientes o incompatibilidades de dimensión.';
  } else if (!lastSimulation) {
    highestReliableClaim = 'Válido y compilable a Nexus, pero aún NO probado en runtime real.';
  } else if (tested === 'pass' && reachable === 'pass') {
    highestReliableClaim =
      doc.dimension === '3d'
        ? 'Simulado en motor 3D headless; verifica visuales/WebGL en Vista Previa.'
        : 'Compilable, alcanzable y verificado en simulación real de Nexus.';
  } else if (simulable === 'pass') {
    highestReliableClaim = 'Arranca limpio en simulación real; revisa metas o bots pendientes.';
  }

  return {
    tiers: {
      structural,
      connected,
      compatible,
      simulable,
      reachable,
      tested,
      exportable,
    },
    highestReliableClaim,
    errorCount: diagnostics.filter((d) => d.severity === 'error').length,
    warningCount: diagnostics.filter((d) => d.severity === 'warning').length,
    noteCount: diagnostics.filter((d) => d.severity === 'note').length,
    diagnostics,
    supportSummary: {
      dim2d: agg2d,
      dim3d: agg3d,
      html5: aggHtml5,
      headless: aggHeadless,
    },
  };
}
