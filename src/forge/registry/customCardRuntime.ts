import { scanScriptSecurity, validateScriptSyntax } from '../../engine/scripting/scriptRuntime';
import type { NexusScriptAsset } from '../../project/models/project';
import type {
  ForgeCapabilityDef,
  ForgeCustomCardDef,
  ForgeParamSchema,
  ForgePortDef,
} from '../model/forgeTypes';

const PERSONAL_CUSTOM_CARDS_STORAGE_KEY = 'nexus_forge_custom_cards_v1';

export interface CustomCardValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  blockedIdentifiers: string[];
}

export const CUSTOM_CARD_CODE_TEMPLATES: Array<{
  id: string;
  label: string;
  description: string;
  targetScope?: 'object' | 'entity' | 'scene';
  code: string;
  ports: ForgePortDef[];
  params: ForgeParamSchema[];
}> = [
  {
    id: 'custom_ability_pulse',
    label: 'Habilidad con enfriamiento y señal',
    description: 'Ejecuta un impulso o efecto al pulsar una tecla y emite un evento para reglas o HUD.',
    params: [
      { key: 'cooldownSec', label: 'Enfriamiento (s)', type: 'number', defaultValue: 1.2, min: 0.1, max: 30, step: 0.1 },
      { key: 'impulseStrength', label: 'Potencia de impulso', type: 'number', defaultValue: 260, min: 10, max: 1500, step: 10 },
      { key: 'triggerKey', label: 'Tecla', type: 'keyCode', defaultValue: 'KeyE' },
      { key: 'signalName', label: 'Evento emitido', type: 'string', defaultValue: 'forge.customPulse' },
    ],
    ports: [
      {
        id: 'target_actor',
        label: 'Actor objetivo',
        direction: 'in',
        flow: 'capability',
        valueType: 'actor_entity',
        cardinality: 'one',
        dimension: 'any',
        required: false,
      },
      {
        id: 'on_activated',
        label: 'Al activarse',
        direction: 'out',
        flow: 'event',
        valueType: 'custom_signal',
        cardinality: 'many',
        dimension: 'any',
      },
    ],
    code: `// Tarjeta personalizada NEXUS FORGE
let cooldownLeft = 0;

export function onStart(self, nexus) {
  cooldownLeft = 0;
  self.data.activations = 0;
}

export function onUpdate(self, dt, nexus) {
  if (cooldownLeft > 0) cooldownLeft = Math.max(0, cooldownLeft - dt);
  const key = String(self.params.triggerKey || 'KeyE');
  if (cooldownLeft <= 0 && nexus.input.justPressed(key)) {
    const power = Number(self.params.impulseStrength || 260);
    self.vx += (self.vx >= 0 ? 1 : -1) * power * 0.35;
    self.data.activations = Number(self.data.activations || 0) + 1;
    cooldownLeft = Number(self.params.cooldownSec || 1.2);
    const sig = String(self.params.signalName || 'forge.customPulse');
    nexus.events.emit(sig);
    nexus.vars.set('ultimoPulso', self.data.activations);
  }
}
`,
  },
  {
    id: 'custom_resource_converter',
    label: 'Conversor de recursos / regla económica',
    description: 'Escucha una variable o evento y transforma recursos aplicando tasa configurable.',
    params: [
      { key: 'sourceVar', label: 'Variable origen', type: 'string', defaultValue: 'monedas' },
      { key: 'targetVar', label: 'Variable destino', type: 'string', defaultValue: 'energia' },
      { key: 'cost', label: 'Coste por conversión', type: 'number', defaultValue: 5, min: 1, max: 1000, step: 1 },
      { key: 'reward', label: 'Cantidad generada', type: 'number', defaultValue: 20, min: 1, max: 1000, step: 1 },
    ],
    ports: [
      {
        id: 'trigger_in',
        label: 'Activar conversión',
        direction: 'in',
        flow: 'control',
        valueType: 'activate',
        cardinality: 'many',
        dimension: 'any',
      },
      {
        id: 'converted_out',
        label: 'Recurso convertido',
        direction: 'out',
        flow: 'data',
        valueType: 'resource_count',
        cardinality: 'many',
        dimension: 'any',
      },
    ],
    code: `export function onStart(self, nexus) {
  const targetVar = String(self.params.targetVar || 'energia');
  if (nexus.vars.get(targetVar) === undefined) {
    nexus.vars.set(targetVar, 0);
  }
}

export function onUpdate(self, dt, nexus) {
  const srcVar = String(self.params.sourceVar || 'monedas');
  const dstVar = String(self.params.targetVar || 'energia');
  const cost = Math.max(1, Number(self.params.cost || 5));
  const reward = Math.max(1, Number(self.params.reward || 20));
  const current = Number(nexus.vars.get(srcVar) || 0);
  if (nexus.input.justPressed('KeyC') && current >= cost) {
    nexus.vars.set(srcVar, current - cost);
    nexus.vars.add(dstVar, reward);
    nexus.events.emit('forge.resourceConverted');
  }
}
`,
  },
  {
    id: 'custom_collision_effect',
    label: 'Reacción personalizada al colisionar',
    description: 'Modifica salud, puntuación o emite partículas/señales cuando otro objeto toca esta entidad.',
    params: [
      { key: 'scoreDelta', label: 'Cambio de puntos', type: 'number', defaultValue: 25, min: -1000, max: 1000, step: 5 },
      { key: 'targetTag', label: 'Etiqueta filtro (opcional)', type: 'string', defaultValue: 'player' },
      { key: 'oncePerHit', label: 'Enfriamiento contacto (s)', type: 'number', defaultValue: 0.4, min: 0, max: 10, step: 0.1 },
    ],
    ports: [
      {
        id: 'actor_in',
        label: 'Entidad anfitriona',
        direction: 'in',
        flow: 'capability',
        valueType: 'actor_entity',
        cardinality: 'one',
        dimension: 'any',
      },
      {
        id: 'hit_out',
        label: 'Al colisionar',
        direction: 'out',
        flow: 'event',
        valueType: 'collision_event',
        cardinality: 'many',
        dimension: 'any',
      },
    ],
    code: `let hitCooldown = 0;

export function onUpdate(self, dt) {
  if (hitCooldown > 0) hitCooldown = Math.max(0, hitCooldown - dt);
}

export function onCollisionEnter(self, other, nexus) {
  if (hitCooldown > 0) return;
  const tag = String(self.params.targetTag || '').trim();
  if (tag && (!other.tags || !other.tags.includes(tag))) return;
  const delta = Number(self.params.scoreDelta || 25);
  nexus.vars.add('puntos', delta);
  nexus.emitEvent('forge.customCollision');
  hitCooldown = Number(self.params.oncePerHit || 0.4);
}
`,
  },
  {
    id: 'custom_hover_vehicle',
    label: 'Vehículo Levitante (Hover + Terreno + Empuje Dinámico)',
    description:
      'Vehículo que levita sobre el terreno conectado sin tocar el suelo, se balancea al acelerar/girar, permite subirse con Tecla E y empuja objetos en su camino.',
    targetScope: 'entity',
    params: [
      { key: 'hoverHeight', label: 'Altura de levitación', type: 'number', defaultValue: 1.4, min: 0.2, max: 12, step: 0.1 },
      { key: 'hoverStiffness', label: 'Rigidez suspensión', type: 'number', defaultValue: 26, min: 4, max: 90, step: 1 },
      { key: 'maxSpeed', label: 'Velocidad máxima', type: 'number', defaultValue: 14, min: 2, max: 60, step: 0.5 },
      { key: 'turnSpeed', label: 'Velocidad de giro (°/s)', type: 'number', defaultValue: 125, min: 20, max: 360, step: 5 },
      { key: 'tiltRollDeg', label: 'Balanceo lateral (°)', type: 'number', defaultValue: 16, min: 0, max: 45, step: 1 },
      { key: 'tiltPitchDeg', label: 'Cabeceo al acelerar (°)', type: 'number', defaultValue: 9, min: 0, max: 35, step: 1 },
      { key: 'mountKey', label: 'Tecla subir/bajar', type: 'keyCode', defaultValue: 'KeyE' },
      { key: 'pushForce', label: 'Empuje dinámico', type: 'number', defaultValue: 12, min: 0, max: 60, step: 1 },
    ],
    ports: [
      {
        id: 'rider_in',
        label: 'Conductor (Jugador)',
        direction: 'in',
        flow: 'capability',
        valueType: 'actor_entity',
        cardinality: 'one',
        dimension: 'any',
      },
      {
        id: 'terrain_in',
        label: 'Terreno / Superficie',
        direction: 'in',
        flow: 'capability',
        valueType: 'world_surface',
        cardinality: 'many',
        dimension: 'any',
      },
      {
        id: 'objects_in',
        label: 'Objetos en ruta',
        direction: 'in',
        flow: 'data',
        valueType: 'object_list',
        cardinality: 'many',
        dimension: 'any',
      },
      {
        id: 'cam_out',
        label: 'Foco de cámara',
        direction: 'out',
        flow: 'capability',
        valueType: 'camera_target',
        cardinality: 'optional',
        dimension: 'any',
      },
    ],
    code: `// Vehículo Levitante Inteligente — NEXUS FORGE (2D y 3D)
export function onStart(self, nexus) {
  self.data.mounted = false;
  self.data.mountCooldown = 0;
  self.data.throttleVel = 0;
  if (!self.hasTag('hover_vehicle')) self.addTag('hover_vehicle');
}

export function onUpdate(self, dt, nexus) {
  const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
  const is3D = Boolean(nexus.is3D);
  const rawHover = Math.max(0.2, Number(self.params.hoverHeight !== undefined ? self.params.hoverHeight : 1.4));
  const stiffness = Math.max(4, Number(self.params.hoverStiffness !== undefined ? self.params.hoverStiffness : 26));
  const rawMaxSpeed = Math.max(1, Number(self.params.maxSpeed !== undefined ? self.params.maxSpeed : 14));
  const turnSpeed = Number(self.params.turnSpeed !== undefined ? self.params.turnSpeed : 125);
  const tiltRoll = Number(self.params.tiltRollDeg !== undefined ? self.params.tiltRollDeg : 16);
  const tiltPitch = Number(self.params.tiltPitchDeg !== undefined ? self.params.tiltPitchDeg : 9);
  const mountKey = String(self.params.mountKey || 'KeyE');
  const pushForce = Math.max(0, Number(self.params.pushForce !== undefined ? self.params.pushForce : 12));

  const linkedRider = nexus.getLinkedObject ? nexus.getLinkedObject(self, 'rider_in') : null;
  const rider = linkedRider || nexus.findByTag('player')[0] || null;
  const surfaces = nexus.getLinkedObjects ? nexus.getLinkedObjects(self, 'terrain_in') : [];
  const linkedPushables = nexus.getLinkedObjects ? nexus.getLinkedObjects(self, 'objects_in') : [];

  if (self.data.mountCooldown > 0) self.data.mountCooldown = Math.max(0, self.data.mountCooldown - safeDt);

  // 1. Subirse o bajarse con la tecla configurada
  if (rider && self.data.mountCooldown <= 0 && nexus.input.justPressed(mountKey)) {
    const distRider = is3D
      ? Math.hypot(rider.x - self.x, rider.z - self.z)
      : Math.hypot(rider.x - self.x, rider.y - self.y);
    const maxMountDist = is3D ? 4.4 : 160;
    if (!self.data.mounted && distRider <= maxMountDist) {
      self.data.mounted = true;
      self.data.mountCooldown = 0.25;
      nexus.emitEvent('forge.hoverMounted');
    } else if (self.data.mounted) {
      self.data.mounted = false;
      self.data.mountCooldown = 0.25;
      if (is3D) {
        const yaw = (self.ry * Math.PI) / 180;
        rider.x = self.x + Math.cos(yaw) * 2.4;
        rider.z = self.z - Math.sin(yaw) * 2.4;
        rider.y = self.y + 0.6;
        rider.vx = 0; rider.vy = 0; rider.vz = 0;
      } else {
        rider.y = self.y - 54;
        rider.vx = 0; rider.vy = 0;
      }
      nexus.emitEvent('forge.hoverDismounted');
    }
  }

  // 2. Levitación reactiva sobre la superficie/terreno sin tocarlo
  const surfY = nexus.world.getSurfaceHeight
    ? nexus.world.getSurfaceHeight(self.x, self.z, surfaces)
    : (is3D ? nexus.world.getTerrainHeight(self.x, self.z) : 520);

  if (is3D) {
    const targetY = surfY + rawHover + 0.35;
    const errY = targetY - self.y;
    const damping = Math.sqrt(stiffness) * 1.9;
    self.vy += (errY * stiffness - self.vy * damping) * safeDt;
    if (self.y < surfY + rawHover * 0.35) {
      self.y = surfY + rawHover * 0.35;
      if (self.vy < 0) self.vy = 0;
    }

    const axis = self.data.mounted ? nexus.input.getAxis() : { x: 0, y: 0 };
    const accelIn = -axis.y;
    const steerIn = axis.x;
    self.ry -= steerIn * turnSpeed * safeDt;
    const yawRad = (self.ry * Math.PI) / 180;
    const fwdX = Math.sin(yawRad);
    const fwdZ = Math.cos(yawRad);

    const curForward = Number(self.data.throttleVel || 0);
    const targetForward = accelIn * rawMaxSpeed;
    const rate = Math.abs(accelIn) > 0.05 ? 16 : 6.5;
    const nextForward = curForward + (targetForward - curForward) * Math.min(1, safeDt * rate);
    self.data.throttleVel = nextForward;
    self.vx = fwdX * nextForward;
    self.vz = fwdZ * nextForward;

    // Balanceo lateral al girar y cabeceo al acelerar o frenar
    const speedRatio = Math.min(1, Math.abs(nextForward) / Math.max(1, rawMaxSpeed) + 0.35);
    const targetRoll = -steerIn * tiltRoll * speedRatio;
    const targetPitch = accelIn * tiltPitch;
    self.rz += (targetRoll - self.rz) * Math.min(1, safeDt * 8);
    self.rx += (targetPitch - self.rx) * Math.min(1, safeDt * 8);

    if (self.data.mounted && rider) {
      rider.x = self.x;
      rider.y = self.y + 1.35;
      rider.z = self.z;
      rider.ry = self.ry;
      rider.vx = self.vx;
      rider.vy = self.vy;
      rider.vz = self.vz;
    }

    // 3. Empuje dinámico e interacción con objetos en la trayectoria
    if (pushForce > 0) {
      const candidates = linkedPushables.length > 0 ? linkedPushables : nexus.getAll();
      for (let i = 0; i < candidates.length; i++) {
        const obj = candidates[i];
        if (!obj || obj.id === self.id || (rider && obj.id === rider.id)) continue;
        if (surfaces.some((s) => s.id === obj.id)) continue;
        if (obj.hasTag('ground') || obj.hasTag('water')) continue;
        if (obj.type === 'camera_3d' || obj.type === 'light_3d') continue;
        const dx = obj.x - self.x;
        const dy = obj.y - self.y;
        const dz = obj.z - self.z;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ < 1.85 && Math.abs(dy) < 2.2) {
          const nx = distXZ > 0.001 ? dx / distXZ : fwdX;
          const nz = distXZ > 0.001 ? dz / distXZ : fwdZ;
          const spdMul = Math.max(0.4, Math.abs(nextForward) / Math.max(1, rawMaxSpeed));
          obj.applyImpulse(nx * pushForce * spdMul * safeDt * 18, 1.4 * spdMul * safeDt * 8, nz * pushForce * spdMul * safeDt * 18);
          self.data.throttleVel *= 0.92;
        }
      }
    }
  } else {
    // Rama 2D equivalente (eje Y invertido hacia abajo en lienzo 2D)
    const hoverPx = rawHover * 36;
    const maxSpeedPx = rawMaxSpeed <= 45 ? rawMaxSpeed * 26 : rawMaxSpeed;
    const targetY = surfY - hoverPx;
    const errY = targetY - self.y;
    const damping = Math.sqrt(stiffness) * 1.9;
    self.vy += (errY * stiffness * 8 - self.vy * damping * 1.5) * safeDt;
    if (self.y > surfY - hoverPx * 0.25) {
      self.y = surfY - hoverPx * 0.25;
      if (self.vy > 0) self.vy = 0;
    }

    const axis = self.data.mounted ? nexus.input.getAxis() : { x: 0, y: 0 };
    const targetVx = axis.x * maxSpeedPx;
    self.vx += (targetVx - self.vx) * Math.min(1, safeDt * (Math.abs(axis.x) > 0.05 ? 12 : 6));
    const tilt2d = (self.vx / Math.max(1, maxSpeedPx)) * tiltRoll;
    self.rotation += (tilt2d - self.rotation) * Math.min(1, safeDt * 8);

    if (self.data.mounted && rider) {
      rider.x = self.x;
      rider.y = self.y - 26;
      rider.vx = self.vx;
      rider.vy = self.vy;
    }

    if (pushForce > 0) {
      const candidates = linkedPushables.length > 0 ? linkedPushables : nexus.getAll();
      for (let i = 0; i < candidates.length; i++) {
        const obj = candidates[i];
        if (!obj || obj.id === self.id || (rider && obj.id === rider.id)) continue;
        if (surfaces.some((s) => s.id === obj.id)) continue;
        if (obj.hasTag('ground') || obj.type === 'text' || obj.type === 'ui_widget') continue;
        const dx = obj.x - self.x;
        const dy = obj.y - self.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 58) {
          const nx = dist > 0.01 ? dx / dist : (self.vx >= 0 ? 1 : -1);
          obj.applyImpulse(nx * pushForce * 24 * safeDt * 18, -45 * safeDt * 10, 0);
          self.vx *= 0.92;
        }
      }
    }
  }
}
`,
  },
];

export function validateCustomCardDefinition(card: Partial<ForgeCustomCardDef>): CustomCardValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let blockedIdentifiers: string[] = [];

  if (!card.id || !/^[a-zA-Z0-9._-]+$/.test(card.id)) {
    errors.push('El ID de la tarjeta debe contener solo letras, números, puntos o guiones.');
  }
  if (!card.name || card.name.trim().length < 2) {
    errors.push('La tarjeta necesita un nombre legible de al menos 2 caracteres.');
  }
  if (!Array.isArray(card.dimensions) || card.dimensions.length === 0) {
    errors.push('Selecciona al menos una dimensión compatible (2D o 3D).');
  }
  if (!card.code || card.code.trim().length < 5) {
    errors.push('El código JavaScript de la tarjeta no puede estar vacío.');
  } else {
    const syntax = validateScriptSyntax(card.code);
    if (!syntax.valid) {
      errors.push(`Error de sintaxis JS: ${syntax.error ?? 'código inválido'}`);
    }
    const mode = card.securityMode ?? 'safe_sandbox';
    const sec = scanScriptSecurity(card.code);
    blockedIdentifiers = sec.blockedIdentifiers;
    if (!sec.safe) {
      if (mode === 'safe_sandbox') {
        errors.push(
          `Bloqueado por Sandbox Seguro: no se permite usar "${sec.blockedIdentifiers.join(', ')}" en modo seguro.`
        );
      } else {
        warnings.push(
          `Modo JS con permisos: usa APIs sensibles (${sec.blockedIdentifiers.join(', ')}). Revisa antes de importar o exportar.`
        );
      }
    }
  }

  const seenPortIds = new Set<string>();
  for (const p of card.ports ?? []) {
    if (!p.id || !p.label) {
      errors.push('Todos los puertos declarados deben tener ID y etiqueta.');
    } else if (seenPortIds.has(p.id)) {
      errors.push(`Puerto duplicado "${p.id}" en la tarjeta.`);
    } else {
      seenPortIds.add(p.id);
    }
  }

  const seenParamKeys = new Set<string>();
  for (const param of card.params ?? []) {
    if (!param.key || !param.label) {
      errors.push('Todos los parámetros tipados deben tener clave y etiqueta.');
    } else if (seenParamKeys.has(param.key)) {
      errors.push(`Clave de parámetro duplicada "${param.key}".`);
    } else {
      seenParamKeys.add(param.key);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    blockedIdentifiers,
  };
}

/**
 * Convierte una tarjeta personalizada con código en una definición formal del catálogo Forge.
 */
export function customCardToCapabilityDef(card: ForgeCustomCardDef): ForgeCapabilityDef {
  const ports: ForgePortDef[] =
    card.ports.length > 0
      ? card.ports
      : [
          {
            id: 'in_entity',
            label: 'Entidad vinculada',
            direction: 'in',
            flow: 'capability',
            valueType: 'actor_entity',
            cardinality: 'optional',
            dimension: 'any',
          },
          {
            id: 'out_event',
            label: 'Evento emitido',
            direction: 'out',
            flow: 'event',
            valueType: 'custom_signal',
            cardinality: 'many',
            dimension: 'any',
          },
        ];

  const has2d = card.dimensions.includes('2d');
  const has3d = card.dimensions.includes('3d');
  const html5Status =
    card.supportsHtml5 === false
      ? 'unsupported'
      : card.securityMode === 'safe_sandbox'
        ? 'supported'
        : 'partial';

  return {
    id: card.id,
    version: card.version || '1.0.0',
    name: card.name,
    category: card.category || 'personalizadas',
    kind: 'custom-code',
    description: card.description || 'Tarjeta programable creada por el usuario.',
    servesFor: card.servesFor || 'Añade lógica JavaScript personalizada reutilizable dentro de Forge.',
    needsSummary:
      card.needsSummary ||
      (card.targetScope === 'entity'
        ? 'Crea su propia entidad física 2D/3D con puertos conectables'
        : card.targetScope === 'object'
          ? 'Se adjunta a una entidad o funciona de forma autónoma'
          : 'Se ejecuta a nivel de escena'),
    combinesWith: ['entity.player', 'entity.npc', 'system.hud_panel', 'goal.custom'],
    keywords: [
      card.name.toLowerCase(),
      'codigo',
      'script',
      'personalizada',
      'custom',
      ...(card.keywords ?? []),
    ],
    effects: ['interaction'],
    dimensions: card.dimensions,
    support: {
      dim2d: has2d ? 'supported' : 'unsupported',
      dim3d: has3d ? 'supported' : 'unsupported',
      headlessSim2d: has2d ? 'supported' : 'unsupported',
      headlessSim3d: has3d ? 'supported' : 'unsupported',
      editor: 'supported',
      html5Export: html5Status,
      saveLoad: 'supported',
      notes:
        card.securityMode === 'safe_sandbox'
          ? 'Tarjeta ejecutable en sandbox seguro de Nexus (Preview 2D/3D, simulación headless y export HTML5).'
          : 'Tarjeta en modo JS avanzado con permisos; valida su uso antes de publicar.',
    },
    ports,
    params: card.params,
    nativeTriggers: ['custom.event'],
    visualContract: {
      accepts: ['primitive2d', 'primitive3d', 'sprite', 'model3d', 'none'],
      defaultPlaceholderMode: card.targetScope === 'scene' ? 'none' : 'primitive',
    },
    provenance: card.provenance,
  };
}

/**
 * Compila una tarjeta con código a un NexusScriptAsset nativo del motor sin elevar permisos del proyecto.
 */
export function compileCustomCardToScriptAsset(
  card: ForgeCustomCardDef,
  existingId?: string
): NexusScriptAsset {
  const paramHeader = card.params
    .filter((p) => p.type === 'number' || p.type === 'boolean' || p.type === 'string' || p.type === 'keyCode' || p.type === 'color' || p.type === 'enum')
    .map((p) => {
      const commentType = p.type === 'number' ? 'number' : p.type === 'boolean' ? 'boolean' : 'string';
      return `// @param ${p.key}:${commentType}=${String(p.defaultValue)}`;
    })
    .join('\n');

  const combinedCode = `${paramHeader ? `${paramHeader}\n` : ''}${card.code}`;

  return {
    id: existingId ?? `forge_script_${card.id.replace(/[^a-zA-Z0-9_]/g, '_')}`,
    name: `[Forge] ${card.name}`,
    kind: 'script',
    description: card.description,
    code: combinedCode,
    targetScope: card.targetScope === 'scene' ? 'scene' : 'object',
    securityMode: card.securityMode,
    updatedAt: card.updatedAt || Date.now(),
  };
}

export function loadPersonalCustomCards(): ForgeCustomCardDef[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PERSONAL_CUSTOM_CARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is ForgeCustomCardDef => {
      if (!item || typeof item !== 'object') return false;
      const c = item as Partial<ForgeCustomCardDef>;
      return typeof c.id === 'string' && typeof c.name === 'string' && typeof c.code === 'string';
    });
  } catch {
    return [];
  }
}

export function savePersonalCustomCards(cards: ForgeCustomCardDef[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PERSONAL_CUSTOM_CARDS_STORAGE_KEY, JSON.stringify(cards));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}
