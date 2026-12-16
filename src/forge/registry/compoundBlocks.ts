import { createId } from '../../utils/id';
import type {
  ForgeCompositeDef,
  ForgeConnection,
  ForgeDimension,
  ForgeDocument,
  ForgeGroupDef,
  ForgeNode,
} from '../model/forgeTypes';
import { buildDefaultConfigForCapability, sanitizeSeed } from '../model/forgeSchema';
import { getCapabilityDef } from './capacityRegistry';

export const MAX_COMPOSITE_NESTING_DEPTH = 4;

export const BUILTIN_COMPOSITES: ForgeCompositeDef[] = [
  {
    id: 'comp.controllable_player_2d',
    version: '1.0.0',
    name: 'Jugador controlable (Plataformas + Salud + Cámara)',
    category: 'compuestos',
    description: 'Sistema editable que une entidad Jugador, control plataformas con salto, salud, cámara de seguimiento y suelo base.',
    servesFor: 'Arrancar una escena jugable completa inspeccionable y desmontable al instante.',
    needsSummary: 'Opcional: añade recolectables, enemigos u objetivo de salida.',
    dimensions: ['2d'],
    provenance: 'built-in',
    nodes: [
      { localId: 'n_ground', definitionId: 'entity.platform_ground', kind: 'entity', label: 'Suelo Base', config: { name: 'Suelo', width: 1000, height: 64, startX: 640, startY: 580, color: '#475569' }, offset: { x: 80, y: 260 } },
      { localId: 'n_player', definitionId: 'entity.player', kind: 'entity', label: 'Jugador', config: { name: 'Jugador', color: '#38bdf8', startX: 220, startY: 440 }, offset: { x: 80, y: 80 } },
      { localId: 'n_move', definitionId: 'move.platformer', kind: 'capability', label: 'Movimiento Plataformas', config: { maxSpeed: 240, jumpForce: 520, gravity: 1280, maxJumps: 1, coyoteTime: 0.12 }, offset: { x: 380, y: 20 } },
      { localId: 'n_hp', definitionId: 'stat.health', kind: 'capability', label: 'Salud', config: { maxHp: 100, currentHp: 100, showFloatingBar: true }, offset: { x: 380, y: 160 } },
      { localId: 'n_cam', definitionId: 'cam.follow', kind: 'capability', label: 'Cámara Seguimiento', config: { mode2d: 'follow_smooth', lerp: 0.14, zoom2d: 1 }, offset: { x: 380, y: 300 } },
    ],
    connections: [
      { fromLocalId: 'n_player', fromPortId: 'actor', toLocalId: 'n_move', toPortId: 'actor_in', explanation: 'Conecta el cuerpo del jugador al controlador plataformas.' },
      { fromLocalId: 'n_player', fromPortId: 'actor', toLocalId: 'n_hp', toPortId: 'actor_in', explanation: 'Otorga barra de salud al jugador.' },
      { fromLocalId: 'n_player', fromPortId: 'actor', toLocalId: 'n_cam', toPortId: 'target_in', adapterId: 'adapter.actor_to_camera', explanation: 'Fija la cámara siguiendo al jugador.' },
    ],
  },
  {
    id: 'comp.collectible_hud_goal',
    version: '1.0.0',
    name: 'Moneda + Puntuación + HUD + Meta de Victoria',
    category: 'compuestos',
    description: 'Sistema de recolección completo: moneda que suma puntos, feedback sonoro, contador HUD y meta de victoria.',
    servesFor: 'Probar bucle completo de recolección → progreso → victoria.',
    needsSummary: 'Combina con cualquier entidad Jugador.',
    dimensions: ['2d', '3d'],
    provenance: 'built-in',
    nodes: [
      { localId: 'n_coin', definitionId: 'entity.collectible', kind: 'resource', label: 'Moneda Dorada', config: { name: 'Moneda', itemId: 'moneda', amount: 3, respawnSec: 0, startX: 460, startY: 516, color: '#facc15' }, offset: { x: 40, y: 40 } },
      { localId: 'n_score', definitionId: 'sys.score', kind: 'resource', label: 'Puntuación', config: { initialScore: 0 }, offset: { x: 340, y: 40 } },
      { localId: 'n_hud', definitionId: 'ui.hud_bar', kind: 'capability', label: 'Marcador HUD', config: { labelPrefix: 'Puntos', variableName: 'puntos', kind: 'text_counter' }, offset: { x: 640, y: 40 } },
      { localId: 'n_fx', definitionId: 'fx.feedback_pack', kind: 'capability', label: 'Sonido Moneda', config: { soundPreset: 'coin', emitParticles: true, screenShake: false }, offset: { x: 340, y: 180 } },
      { localId: 'n_win', definitionId: 'goal.collect_win', kind: 'goal', label: 'Victoria (3 pts)', config: { variableName: 'puntos', targetValue: 3 }, offset: { x: 640, y: 180 } },
    ],
    connections: [
      { fromLocalId: 'n_coin', fromPortId: 'on_collected', toLocalId: 'n_score', toPortId: 'delta_in', adapterId: 'adapter.collected_to_score', explanation: 'Cada moneda recogida suma a puntuación.' },
      { fromLocalId: 'n_score', fromPortId: 'score_out', toLocalId: 'n_hud', toPortId: 'binding_in', adapterId: 'adapter.score_to_hud', explanation: 'Sincroniza el marcador visible en HUD.' },
      { fromLocalId: 'n_score', fromPortId: 'score_out', toLocalId: 'n_win', toPortId: 'condition_in', adapterId: 'adapter.resource_to_goal', explanation: 'Evalúa la victoria al alcanzar la meta.' },
      { fromLocalId: 'n_coin', fromPortId: 'on_collected', toLocalId: 'n_fx', toPortId: 'trigger_in', adapterId: 'adapter.event_to_control', explanation: 'Emite sonido y partículas al recoger.' },
    ],
    goals: [{ label: 'Reunir 3 puntos', expression: 'puntos >= 3', kind: 'win', variableName: 'puntos', operator: '>=', targetValue: 3 }],
  },
  {
    id: 'comp.patrolling_enemy',
    version: '1.0.0',
    name: 'Enemigo que patrulla, persigue y daña',
    category: 'compuestos',
    description: 'Enemigo completo con máquina de estados IA, salud, daño por contacto y caída de botín.',
    servesFor: 'Añadir patrulla autónoma, persecución, riesgo y derrota.',
    needsSummary: 'Conéctalo al puerto del Jugador para detección.',
    dimensions: ['2d', '3d'],
    provenance: 'built-in',
    nodes: [
      { localId: 'n_enemy', definitionId: 'entity.enemy', kind: 'entity', label: 'Enemigo Patrulla', config: { name: 'Guardián', color: '#ef4444', startX: 720, startY: 460 }, offset: { x: 40, y: 80 } },
      { localId: 'n_ai', definitionId: 'move.patrol_chase', kind: 'capability', label: 'IA Patrulla/Persecución', config: { patrolDistance: 150, detectRadius: 320, attackRange: 64 }, offset: { x: 340, y: 20 } },
      { localId: 'n_dmg', definitionId: 'combat.contact_damage', kind: 'capability', label: 'Daño Contacto', config: { damage: 20, cooldownSec: 0.7 }, offset: { x: 340, y: 150 } },
      { localId: 'n_hp', definitionId: 'stat.health', kind: 'capability', label: 'Salud Enemigo', config: { maxHp: 60, currentHp: 60, showFloatingBar: true }, offset: { x: 640, y: 80 } },
    ],
    connections: [
      { fromLocalId: 'n_enemy', fromPortId: 'actor', toLocalId: 'n_ai', toPortId: 'actor_in', explanation: 'Controla al enemigo mediante estados patrulla/persecución.' },
      { fromLocalId: 'n_enemy', fromPortId: 'actor', toLocalId: 'n_dmg', toPortId: 'source_in', explanation: 'Hace que el enemigo dañe al chocar.' },
      { fromLocalId: 'n_enemy', fromPortId: 'actor', toLocalId: 'n_hp', toPortId: 'actor_in', explanation: 'Permite derrotar al enemigo si recibe ataques.' },
    ],
  },
  {
    id: 'comp.key_door_puzzle',
    version: '1.0.0',
    name: 'Puerta con llave y objetivo de salida',
    category: 'compuestos',
    description: 'Llave recolectable que alimenta la variable "llaves", puerta bloqueada hasta reunir el requisito y victoria al cruzar.',
    servesFor: 'Construir progresión de exploración → llave → abrir salida.',
    needsSummary: 'Añade un Jugador que pueda moverse hasta la llave y la puerta.',
    dimensions: ['2d', '3d'],
    provenance: 'built-in',
    nodes: [
      { localId: 'n_key', definitionId: 'entity.collectible', kind: 'resource', label: 'Llave', config: { name: 'Llave', itemId: 'llaves', amount: 1, respawnSec: 0, startX: 480, startY: 516, color: '#fbbf24' }, offset: { x: 40, y: 40 } },
      { localId: 'n_var', definitionId: 'stat.custom_variable', kind: 'resource', label: 'Contador Llaves', config: { varName: 'llaves', varType: 'number', initialValue: 0, persistent: false }, offset: { x: 340, y: 40 } },
      { localId: 'n_door', definitionId: 'entity.door', kind: 'entity', label: 'Puerta Cerrada', config: { name: 'PuertaSalida', requiresKeys: 1, keyVarName: 'llaves', triggersVictory: true, startX: 980, startY: 516, color: '#10b981' }, offset: { x: 340, y: 180 } },
      { localId: 'n_goal', definitionId: 'goal.exit_win', kind: 'goal', label: 'Meta: Cruzar Salida', config: { goalText: 'Recoger llave y cruzar la puerta' }, offset: { x: 640, y: 180 } },
    ],
    connections: [
      { fromLocalId: 'n_key', fromPortId: 'on_collected', toLocalId: 'n_var', toPortId: 'value_in', adapterId: 'adapter.collected_to_score', explanation: 'Incrementa el contador de llaves al recogerla.' },
      { fromLocalId: 'n_door', fromPortId: 'on_entered', toLocalId: 'n_goal', toPortId: 'door_event_in', explanation: 'Completa el objetivo al entrar en la puerta desbloqueada.' },
    ],
    goals: [{ label: 'Cruzar la puerta con llave', expression: 'llaves >= 1', kind: 'win', variableName: 'llaves', operator: '>=', targetValue: 1 }],
  },
  {
    id: 'comp.day_night_threats',
    version: '1.0.0',
    name: 'Ciclo día/noche + Tienda + Oleadas',
    category: 'compuestos',
    description: 'Reloj de 24h que coordina iluminación ambiental, apertura diurna de tienda y oleadas de amenazas.',
    servesFor: 'Estructurar bucles de preparación diurna y supervivencia nocturna.',
    needsSummary: 'Combina con Jugador, Salud y Puntuación/Economía.',
    dimensions: ['2d'],
    provenance: 'built-in',
    nodes: [
      { localId: 'n_clock', definitionId: 'time.day_night', kind: 'capability', label: 'Ciclo Día/Noche', config: { startHour: 8, cycleSpeed: 0.35 }, offset: { x: 40, y: 100 } },
      { localId: 'n_shop', definitionId: 'econ.shop', kind: 'capability', label: 'Tienda Diurna', config: { itemId: 'pocion', price: 20, onlyDaytime: true }, offset: { x: 360, y: 30 } },
      { localId: 'n_waves', definitionId: 'time.wave_spawner', kind: 'capability', label: 'Oleadas Nocturnas', config: { spawnTemplate: 'Enemigo', intervalSec: 4, maxAlive: 5, cleanupOnEnd: true }, offset: { x: 360, y: 190 } },
    ],
    connections: [
      { fromLocalId: 'n_clock', fromPortId: 'world_time_out', toLocalId: 'n_waves', toPortId: 'gate_in', adapterId: 'adapter.time_to_lighting', explanation: 'Sincroniza el spawner de oleadas con el ciclo horario.' },
    ],
  },
  {
    id: 'comp.surface_carried_resource',
    version: '1.0.0',
    name: 'Suelo reactivo al recurso del jugador',
    category: 'compuestos',
    description: 'Ejemplo A: el suelo cambia de estado cuando el jugador carga un cristal/energía en inventario.',
    servesFor: 'Demostrar composición sistémica emergente sin género fijo.',
    needsSummary: 'Conecta un Jugador para probar la activación de plataforma.',
    dimensions: ['2d', '3d'],
    provenance: 'built-in',
    nodes: [
      { localId: 'n_crystal', definitionId: 'entity.collectible', kind: 'resource', label: 'Cristal Energético', config: { name: 'Cristal', itemId: 'energia_cristal', amount: 1, respawnSec: 0, startX: 380, startY: 460, color: '#22d3ee' }, offset: { x: 40, y: 40 } },
      { localId: 'n_var', definitionId: 'stat.custom_variable', kind: 'resource', label: 'Carga Cristal', config: { varName: 'energia_cristal', varType: 'number', initialValue: 0, persistent: false }, offset: { x: 320, y: 40 } },
      { localId: 'n_plat', definitionId: 'entity.platform_ground', kind: 'entity', label: 'Puente Cristal', config: { name: 'Puente', width: 240, height: 28, startX: 700, startY: 460, color: '#06b6d4' }, offset: { x: 320, y: 190 } },
      { localId: 'n_surf', definitionId: 'world.surface_rule', kind: 'capability', label: 'Regla Superficie Reactiva', config: { requiredVar: 'energia_cristal', minValue: 1, bounceEffect: true }, offset: { x: 640, y: 110 } },
    ],
    connections: [
      { fromLocalId: 'n_crystal', fromPortId: 'on_collected', toLocalId: 'n_var', toPortId: 'value_in', adapterId: 'adapter.collected_to_score', explanation: 'Al recoger el cristal se activa el estado de carga.' },
      { fromLocalId: 'n_var', fromPortId: 'value_out', toLocalId: 'n_surf', toPortId: 'condition_var_in', explanation: 'La regla evalúa la carga de cristal actual.' },
      { fromLocalId: 'n_plat', fromPortId: 'surface_out', toLocalId: 'n_surf', toPortId: 'surface_in', explanation: 'El estado altera directamente la plataforma destino.' },
    ],
  },
];

export function resolveAllComposites(doc?: Pick<ForgeDocument, 'userComposites'> | null): ForgeCompositeDef[] {
  const byId = new Map<string, ForgeCompositeDef>();
  for (const c of BUILTIN_COMPOSITES) byId.set(c.id, c);
  for (const c of doc?.userComposites ?? []) byId.set(c.id, c);
  return Array.from(byId.values());
}

/**
 * Inserta un bloque compuesto abierto en el lienzo creando un grupo inspeccionable/desarmable
 * cuyos nodos y conexiones internas quedan 100% accesibles y editables.
 */
export function instantiateCompositeIntoDocument(
  doc: ForgeDocument,
  composite: ForgeCompositeDef,
  originPos: { x: number; y: number } = { x: 120, y: 100 },
  seedOffset = 0
): {
  nextDoc: ForgeDocument;
  insertedNodeIds: string[];
  createdGroupId: string;
} {
  const groupId = createId('fgrp');
  const localToRealId = new Map<string, string>();
  const newNodes: ForgeNode[] = [];

  for (let i = 0; i < composite.nodes.length; i++) {
    const template = composite.nodes[i];
    const cap = getCapabilityDef(template.definitionId, doc);
    const nodeId = createId('fn');
    localToRealId.set(template.localId, nodeId);

    const defaults = cap ? buildDefaultConfigForCapability(cap) : {};
    const mergedConfig = { ...defaults, ...template.config };

    // Pequeño desplazamiento de posición en escena si ya existe otro objeto en las mismas coordenadas
    if (typeof mergedConfig.startX === 'number' && seedOffset !== 0) {
      mergedConfig.startX = Number(mergedConfig.startX) + ((seedOffset + i) % 3) * 32;
    }

    newNodes.push({
      id: nodeId,
      definitionId: template.definitionId,
      definitionVersion: cap?.version ?? '1.0.0',
      kind: template.kind,
      label: template.label,
      config: mergedConfig,
      position: {
        x: originPos.x + template.offset.x,
        y: originPos.y + template.offset.y,
      },
      locked: false,
      enabled: true,
      origin: 'user',
      originReason: `Insertado desde compuesto "${composite.name}"`,
      groupId,
      ruleSpec: template.ruleSpec ? structuredClone(template.ruleSpec) : undefined,
      visual: cap?.visualContract
        ? {
            mode:
              cap.visualContract.defaultPlaceholderMode === 'none'
                ? 'none'
                : doc.dimension === '3d'
                  ? 'primitive3d'
                  : 'primitive2d',
            isPlaceholder: cap.visualContract.defaultPlaceholderMode !== 'none',
            color: typeof mergedConfig.color === 'string' ? mergedConfig.color : undefined,
            animationAliases: {},
          }
        : undefined,
    });
  }

  const newConns: ForgeConnection[] = [];
  for (const conn of composite.connections) {
    const fromId = localToRealId.get(conn.fromLocalId);
    const toId = localToRealId.get(conn.toLocalId);
    if (!fromId || !toId) continue;
    newConns.push({
      id: createId('fconn'),
      from: { nodeId: fromId, portId: conn.fromPortId },
      to: { nodeId: toId, portId: conn.toPortId },
      adapterId: conn.adapterId,
      origin: 'user',
      explanation: conn.explanation ?? 'Conexión interna del bloque compuesto.',
      groupId,
    });
  }

  const group: ForgeGroupDef = {
    id: groupId,
    label: composite.name,
    description: composite.description,
    nodeIds: newNodes.map((n) => n.id),
    collapsed: false,
    compositeDefId: composite.id,
  };

  const addedGoals = (composite.goals ?? []).map((g) => ({
    ...g,
    id: createId('fgoal'),
  }));

  const nextRecent = [composite.id, ...doc.recentCardIds.filter((id) => id !== composite.id)].slice(0, 12);

  return {
    nextDoc: {
      ...doc,
      seed: sanitizeSeed(doc.seed),
      nodes: [...doc.nodes, ...newNodes],
      connections: [...doc.connections, ...newConns],
      groups: [...doc.groups, group],
      goals: [...doc.goals, ...addedGoals],
      recentCardIds: nextRecent,
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `Insertado compuesto "${composite.name}" (${newNodes.length} nodos).`,
          kind: 'edit',
        },
        ...doc.historyLog.slice(0, 49),
      ],
    },
    insertedNodeIds: newNodes.map((n) => n.id),
    createdGroupId: groupId,
  };
}

/**
 * Crea una composición reutilizable del usuario a partir de nodos seleccionados,
 * validando límites de profundidad y evitando ciclos de subcomposiciones.
 */
export function createUserCompositeFromSelection(
  doc: ForgeDocument,
  selectedNodeIds: string[],
  meta: { name: string; description: string; maxDepth?: number }
): { ok: true; composite: ForgeCompositeDef } | { ok: false; error: string } {
  const depthLimit = meta.maxDepth ?? MAX_COMPOSITE_NESTING_DEPTH;
  if (selectedNodeIds.length === 0) {
    return { ok: false, error: 'Selecciona al menos 1 nodo en el lienzo para empaquetarlo.' };
  }
  const selSet = new Set(selectedNodeIds);
  const selectedNodes = doc.nodes.filter((n) => selSet.has(n.id));
  if (selectedNodes.length === 0) {
    return { ok: false, error: 'Los nodos seleccionados ya no existen en el documento.' };
  }

  // Verificar profundidad si alguno proviene de un compuesto anidado
  const nestedDepth = computeSelectionCompositeDepth(doc, selectedNodeIds);
  if (nestedDepth >= depthLimit) {
    return {
      ok: false,
      error: `Límite máximo de profundidad de subcomposiciones alcanzado (${depthLimit}). Desagrupa un nivel antes de volver a empaquetar.`,
    };
  }

  const minX = Math.min(...selectedNodes.map((n) => n.position.x));
  const minY = Math.min(...selectedNodes.map((n) => n.position.y));

  const idToLocal = new Map<string, string>();
  selectedNodes.forEach((n, idx) => idToLocal.set(n.id, `n_${idx}`));

  const nodes = selectedNodes.map((n, idx) => ({
    localId: `n_${idx}`,
    definitionId: n.definitionId,
    kind: n.kind,
    label: n.label,
    config: structuredClone(n.config),
    offset: { x: Math.round(n.position.x - minX), y: Math.round(n.position.y - minY) },
    ruleSpec: n.ruleSpec ? structuredClone(n.ruleSpec) : undefined,
  }));

  const connections = doc.connections
    .filter((c) => selSet.has(c.from.nodeId) && selSet.has(c.to.nodeId))
    .map((c) => ({
      fromLocalId: idToLocal.get(c.from.nodeId)!,
      fromPortId: c.from.portId,
      toLocalId: idToLocal.get(c.to.nodeId)!,
      toPortId: c.to.portId,
      adapterId: c.adapterId,
      explanation: c.explanation,
    }));

  const dims: Array<'2d' | '3d'> = doc.dimension === '3d' ? ['3d'] : ['2d'];
  const composite: ForgeCompositeDef = {
    id: `user.comp.${createId('uc')}`,
    version: '1.0.0',
    name: meta.name.trim() || 'Sistema personalizado',
    category: 'compuestos',
    description: meta.description.trim() || 'Composición reutilizable creada desde selección.',
    servesFor: 'Reutilizar un subgrafo completo manteniendo sus puertos y parámetros editables.',
    needsSummary: 'Editable y desarmable tras insertarlo.',
    dimensions: dims,
    nodes,
    connections,
    provenance: 'user',
    versionHistory: [{ version: '1.0.0', note: 'Creación inicial desde lienzo Forge', at: Date.now() }],
  };

  return { ok: true, composite };
}

function computeSelectionCompositeDepth(doc: ForgeDocument, nodeIds: string[]): number {
  const seenComposites = new Set<string>();
  let depth = 0;
  for (const grp of doc.groups) {
    if (grp.nodeIds.some((id) => nodeIds.includes(id)) && grp.compositeDefId) {
      if (!seenComposites.has(grp.compositeDefId)) {
        seenComposites.add(grp.compositeDefId);
        depth += 1;
      }
    }
  }
  return depth;
}
