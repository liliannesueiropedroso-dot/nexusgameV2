import type { ForgeAdapterDef, ForgeDimension, ForgePortDef } from '../model/forgeTypes';

export const FORGE_ADAPTERS: ForgeAdapterDef[] = [
  {
    id: 'adapter.collected_to_score',
    name: 'Recolectado → Sumar puntuación',
    fromFlow: 'event',
    fromValueType: 'item_collected',
    toFlow: 'data',
    toValueType: 'score_delta',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Convierte el evento de recolección en incremento de la variable global "puntos".',
    mechanicsHint: { triggerEvent: 'collision.enter', actionType: 'variable.add' },
  },
  {
    id: 'adapter.collected_to_inventory',
    name: 'Recolectado → Añadir al inventario',
    fromFlow: 'event',
    fromValueType: 'item_collected',
    toFlow: 'capability',
    toValueType: 'inventory_slot',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Registra el objeto recogido en la mochila o variable de recursos del actor.',
    wiringHint: { signal: 'onCollected', action: 'receiveItem' },
    mechanicsHint: { triggerEvent: 'collision.enter', actionType: 'inventory.addItem' },
  },
  {
    id: 'adapter.event_to_control',
    name: 'Evento → Activar control',
    fromFlow: 'event',
    fromValueType: '*',
    toFlow: 'control',
    toValueType: 'activate',
    dimensions: ['any'],
    explanation: 'Dispara una acción o estado cuando se emite el evento conectado.',
    mechanicsHint: { triggerEvent: 'custom.event', actionType: 'event.emit' },
  },
  {
    id: 'adapter.switch_to_door',
    name: 'Interruptor → Abrir puerta / Estado',
    fromFlow: 'event',
    fromValueType: 'switch_toggled',
    toFlow: 'control',
    toValueType: 'door_open',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Vincula la activación del interruptor con el cambio de estado abierto de la puerta.',
    mechanicsHint: { triggerEvent: 'trigger.enter', actionType: 'state.set' },
  },
  {
    id: 'adapter.damage_to_health',
    name: 'Fuente de daño → Reducir salud',
    fromFlow: 'capability',
    fromValueType: 'damage_emitter',
    toFlow: 'capability',
    toValueType: 'health_pool',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Aplica daño al receptor cuando existe colisión o alcance de ataque.',
    mechanicsHint: { triggerEvent: 'collision.enter', actionType: 'health.damage' },
  },
  {
    id: 'adapter.damage_to_destructible',
    name: 'Fuente de daño → Destruir objeto',
    fromFlow: 'capability',
    fromValueType: 'damage_emitter',
    toFlow: 'control',
    toValueType: 'destroy_entity',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Permite destruir objetos destructibles sin barra de salud completa al recibir impacto.',
    mechanicsHint: { triggerEvent: 'collision.enter', actionType: 'object.destroy' },
  },
  {
    id: 'adapter.resource_to_goal',
    name: 'Recurso / Variable → Evaluar objetivo',
    fromFlow: 'data',
    fromValueType: 'resource_count',
    toFlow: 'data',
    toValueType: 'goal_condition',
    dimensions: ['any'],
    explanation: 'Evalúa la cantidad acumulada del recurso contra la condición del objetivo.',
  },
  {
    id: 'adapter.score_to_hud',
    name: 'Puntuación / Estado → Reflejar en HUD',
    fromFlow: 'data',
    fromValueType: 'score_delta',
    toFlow: 'visual',
    toValueType: 'hud_binding',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Muestra el valor en tiempo real dentro de un texto, barra de vida o widget HUD.',
    mechanicsHint: { triggerEvent: 'variable.changed', actionType: 'ui.setText' },
  },
  {
    id: 'adapter.health_to_hud',
    name: 'Salud → Barra de vida HUD',
    fromFlow: 'capability',
    fromValueType: 'health_pool',
    toFlow: 'visual',
    toValueType: 'hud_binding',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Sincroniza el porcentaje de salud actual con un medidor visual del HUD.',
  },
  {
    id: 'adapter.actor_to_camera',
    name: 'Actor → Objetivo de cámara',
    fromFlow: 'capability',
    fromValueType: 'actor_entity',
    toFlow: 'capability',
    toValueType: 'camera_target',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Asigna la entidad como foco principal de seguimiento de la cámara.',
  },
  {
    id: 'adapter.actor_to_spawner_target',
    name: 'Actor → Objetivo de IA / Oleada',
    fromFlow: 'capability',
    fromValueType: 'actor_entity',
    toFlow: 'capability',
    toValueType: 'ai_target',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Indica a enemigos, torretas o perseguidores hacia qué actor dirigir detección y persecución.',
  },
  {
    id: 'adapter.time_to_lighting',
    name: 'Reloj Día/Noche → Iluminación y Aparición',
    fromFlow: 'data',
    fromValueType: 'world_time',
    toFlow: 'control',
    toValueType: 'activate',
    dimensions: ['2d', '3d', 'hybrid'],
    explanation: 'Propaga la hora del mundo hacia luces, tiendas y spawners dependientes del horario.',
  },
  {
    id: 'adapter.2d_3d_variable_bridge',
    name: 'Puente 2D ↔ 3D por variable compartida',
    fromFlow: 'data',
    fromValueType: 'number',
    toFlow: 'data',
    toValueType: 'number',
    dimensions: ['hybrid'],
    explanation: 'Conecta escenas 2D y 3D mediante variables globales persistentes del proyecto sin mezclar físicas.',
  },
];

export function findAdaptersForPorts(
  outPort: ForgePortDef,
  inPort: ForgePortDef,
  dimension: ForgeDimension
): ForgeAdapterDef[] {
  if (outPort.acceptsAdapters === false || inPort.acceptsAdapters === false) {
    return [];
  }
  return FORGE_ADAPTERS.filter((a) => {
    const dimOk =
      a.dimensions.includes('any') ||
      a.dimensions.includes(dimension) ||
      (dimension === 'hybrid' && (a.dimensions.includes('2d') || a.dimensions.includes('3d')));
    if (!dimOk) return false;
    const fromMatch =
      a.fromFlow === outPort.flow &&
      (a.fromValueType === '*' || a.fromValueType === outPort.valueType);
    const toMatch =
      a.toFlow === inPort.flow &&
      (a.toValueType === '*' || a.toValueType === inPort.valueType);
    return fromMatch && toMatch;
  });
}

export function getAdapterById(id?: string): ForgeAdapterDef | undefined {
  if (!id) return undefined;
  return FORGE_ADAPTERS.find((a) => a.id === id);
}
