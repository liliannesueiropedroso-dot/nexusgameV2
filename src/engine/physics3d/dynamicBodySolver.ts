import type { GameObjectData, Transform3D } from '../core/types';

export interface DynamicBodyLike {
  id: string;
  vx: number;
  vy: number;
  vz: number;
  isGrounded: boolean;
  t3: Transform3D;
  source: GameObjectData;
}

export function getDynamicHalfExtents3D(o: DynamicBodyLike): { x: number; y: number; z: number } {
  const p3 = o.source.physics3d;
  if (p3?.shape === 'sphere' && typeof p3.radius === 'number' && p3.radius > 0) {
    const r = Math.max(0.1, p3.radius);
    return { x: r, y: r, z: r };
  }
  if (p3?.halfExtents) {
    return p3.halfExtents;
  }
  return {
    x: Math.max(0.2, Math.abs(o.t3.sx) * 0.5),
    y: Math.max(0.1, Math.abs(o.t3.sy) * 0.5),
    z: Math.max(0.2, Math.abs(o.t3.sz) * 0.5),
  };
}

export function getDynamicColliderOffset3D(
  t3: Transform3D,
  offset?: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  if (!offset || (offset.x === 0 && offset.y === 0 && offset.z === 0)) {
    return { x: 0, y: 0, z: 0 };
  }
  const rx = (t3.rx * Math.PI) / 180;
  const ry = (t3.ry * Math.PI) / 180;
  const rz = (t3.rz * Math.PI) / 180;
  if (rx === 0 && ry === 0 && rz === 0) {
    return { x: offset.x, y: offset.y, z: offset.z };
  }
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return {
    x: cy * cz * offset.x - cy * sz * offset.y + sy * offset.z,
    y: (cx * sz + sx * sy * cz) * offset.x + (cx * cz - sx * sy * sz) * offset.y - sx * cy * offset.z,
    z: (sx * sz - cx * sy * cz) * offset.x + (sx * cz + cx * sy * sz) * offset.y + cx * cy * offset.z,
  };
}

export function isDynamicSphereBody(o: DynamicBodyLike): boolean {
  const pShape = o.source.physics3d?.shape;
  if (pShape === 'sphere') return true;
  if (pShape === 'box' || pShape === 'capsule' || pShape === 'mesh_exact') return false;
  return o.source.mesh3d?.shape === 'sphere';
}

export function isControlledActorBody(
  o: DynamicBodyLike,
  primaryPlayerId: string | null | undefined,
  activeMountedVehicleId: string | null | undefined
): boolean {
  if (o.id === primaryPlayerId || o.id === activeMountedVehicleId) return true;
  if (o.source.vehicle?.enabled) return true;
  if (o.source.aiAgent?.enabled && o.source.aiAgent.mode !== 'idle') return true;
  return (o.source.components ?? []).some(
    (c) =>
      c.enabled &&
      (c.type === 'player_3d' ||
        c.type === 'player_platformer' ||
        c.type === 'player_topdown' ||
        c.type === 'movement.platformer_pro' ||
        c.type === 'movement.topdown_8dir' ||
        c.type === 'chase_player' ||
        c.type === 'ai.enemy_chaser')
  );
}

interface PairContact {
  nx: number;
  ny: number;
  nz: number;
  depth: number;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function detectDynamicPairContact(
  a: DynamicBodyLike,
  b: DynamicBodyLike,
  heA: { x: number; y: number; z: number },
  heB: { x: number; y: number; z: number }
): PairContact | null {
  const offA = getDynamicColliderOffset3D(a.t3, a.source.physics3d?.offset);
  const offB = getDynamicColliderOffset3D(b.t3, b.source.physics3d?.offset);
  const ax = a.t3.x + offA.x;
  const ay = a.t3.y + offA.y;
  const az = a.t3.z + offA.z;
  const bx = b.t3.x + offB.x;
  const by = b.t3.y + offB.y;
  const bz = b.t3.z + offB.z;

  const sphA = isDynamicSphereBody(a);
  const sphB = isDynamicSphereBody(b);

  if (sphA && sphB) {
    const rA = Math.max(0.1, heA.x);
    const rB = Math.max(0.1, heB.x);
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const d2 = dx * dx + dy * dy + dz * dz;
    const rSum = rA + rB;
    if (d2 >= rSum * rSum) return null;
    const d = Math.sqrt(d2);
    if (d > 1e-5) {
      return { nx: dx / d, ny: dy / d, nz: dz / d, depth: rSum - d };
    }
    return { nx: 1, ny: 0, nz: 0, depth: rSum };
  }

  if (sphA && !sphB) {
    const r = Math.max(0.1, heA.x);
    const qx = clampVal(ax, bx - heB.x, bx + heB.x);
    const qy = clampVal(ay, by - heB.y, by + heB.y);
    const qz = clampVal(az, bz - heB.z, bz + heB.z);
    const dx = qx - ax;
    const dy = qy - ay;
    const dz = qz - az;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 1e-8) {
      if (d2 >= r * r) return null;
      const d = Math.sqrt(d2);
      return { nx: dx / d, ny: dy / d, nz: dz / d, depth: r - d };
    }
    const px = heB.x + r - Math.abs(bx - ax);
    const py = heB.y + r - Math.abs(by - ay);
    const pz = heB.z + r - Math.abs(bz - az);
    if (px <= py && px <= pz) {
      return { nx: bx >= ax ? 1 : -1, ny: 0, nz: 0, depth: px };
    }
    if (py <= pz) {
      return { nx: 0, ny: by >= ay ? 1 : -1, nz: 0, depth: py };
    }
    return { nx: 0, ny: 0, nz: bz >= az ? 1 : -1, depth: pz };
  }

  if (!sphA && sphB) {
    const r = Math.max(0.1, heB.x);
    const qx = clampVal(bx, ax - heA.x, ax + heA.x);
    const qy = clampVal(by, ay - heA.y, ay + heA.y);
    const qz = clampVal(bz, az - heA.z, az + heA.z);
    const dx = bx - qx;
    const dy = by - qy;
    const dz = bz - qz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 1e-8) {
      if (d2 >= r * r) return null;
      const d = Math.sqrt(d2);
      return { nx: dx / d, ny: dy / d, nz: dz / d, depth: r - d };
    }
    const px = heA.x + r - Math.abs(bx - ax);
    const py = heA.y + r - Math.abs(by - ay);
    const pz = heA.z + r - Math.abs(bz - az);
    if (px <= py && px <= pz) {
      return { nx: bx >= ax ? 1 : -1, ny: 0, nz: 0, depth: px };
    }
    if (py <= pz) {
      return { nx: 0, ny: by >= ay ? 1 : -1, nz: 0, depth: py };
    }
    return { nx: 0, ny: 0, nz: bz >= az ? 1 : -1, depth: pz };
  }

  const ox = heA.x + heB.x - Math.abs(bx - ax);
  const oy = heA.y + heB.y - Math.abs(by - ay);
  const oz = heA.z + heB.z - Math.abs(bz - az);
  if (ox <= 0 || oy <= 0 || oz <= 0) return null;

  if (ox <= oy && ox <= oz) {
    return { nx: bx >= ax ? 1 : -1, ny: 0, nz: 0, depth: ox };
  }
  if (oy <= oz) {
    return { nx: 0, ny: by >= ay ? 1 : -1, nz: 0, depth: oy };
  }
  return { nx: 0, ny: 0, nz: bz >= az ? 1 : -1, depth: oz };
}

export function sortDynamicBodiesBottomUp3D<T extends DynamicBodyLike>(bodies: T[]): T[] {
  return bodies.sort((a, b) => {
    const ba = a.t3.y - getDynamicHalfExtents3D(a).y;
    const bb = b.t3.y - getDynamicHalfExtents3D(b).y;
    return ba - bb;
  });
}

/**
 * Resuelve colisión física real entre dos cuerpos dinámicos (jugador <-> esfera/caja, caja <-> caja apilada, esfera <-> esfera):
 * separación posicional por masa con soporte de pilas verticales, transferencia de impulso/rebote, tracción y volteo por voladizo.
 * Devuelve true si existió contacto/solapamiento.
 */
export function resolveDynamicBodyPair3D(
  a: DynamicBodyLike,
  b: DynamicBodyLike,
  primaryPlayerId?: string | null,
  activeMountedVehicleId?: string | null,
  applyImpulse = true
): boolean {
  const heA = getDynamicHalfExtents3D(a);
  const heB = getDynamicHalfExtents3D(b);
  const contact = detectDynamicPairContact(a, b, heA, heB);
  if (!contact) return false;

  const isTriggerPair = Boolean(a.source.physics3d?.isTrigger || b.source.physics3d?.isTrigger);
  if (isTriggerPair) return true;

  const { nx, ny, nz, depth } = contact;
  const ctrlA = isControlledActorBody(a, primaryPlayerId, activeMountedVehicleId);
  const ctrlB = isControlledActorBody(b, primaryPlayerId, activeMountedVehicleId);

  const rawMassA = Math.max(0.1, Number(a.source.physics3d?.mass ?? 1));
  const rawMassB = Math.max(0.1, Number(b.source.physics3d?.mass ?? 1));
  const effMassA = ctrlA && !ctrlB ? Math.max(rawMassA, 1.5) : rawMassA;
  const effMassB = ctrlB && !ctrlA ? Math.max(rawMassB, 1.5) : rawMassB;

  const invA = 1 / effMassA;
  const invB = 1 / effMassB;
  const invSum = invA + invB;

  let wA = invA / invSum;
  let wB = invB / invSum;

  // Sesgo de soporte para apilamiento vertical: el cuerpo inferior apoyado en el suelo no se hunde bajo el peso del superior
  if (ny > 0.65 && a.isGrounded && !ctrlA && !ctrlB) {
    wA = 0.08;
    wB = 0.92;
  } else if (ny < -0.65 && b.isGrounded && !ctrlB && !ctrlA) {
    wB = 0.08;
    wA = 0.92;
  }

  const sep = Math.max(0, depth * 0.98);
  a.t3.x -= nx * sep * wA;
  a.t3.y -= ny * sep * wA;
  a.t3.z -= nz * sep * wA;
  b.t3.x += nx * sep * wB;
  b.t3.y += ny * sep * wB;
  b.t3.z += nz * sep * wB;

  const isStackBonA = ny > 0.6;
  const isStackAonB = ny < -0.6;
  if (isStackAonB && a.vy <= Math.max(0.25, b.vy + 0.25)) {
    a.isGrounded = true;
    if (a.vy < b.vy) a.vy = b.vy;
  } else if (isStackBonA && b.vy <= Math.max(0.25, a.vy + 0.25)) {
    b.isGrounded = true;
    if (b.vy < a.vy) b.vy = a.vy;
  }

  if (applyImpulse) {
    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const rvz = b.vz - a.vz;
    const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;

    if (velAlongNormal < 0) {
      const restA = clampVal(Number(a.source.physics3d?.restitution ?? 0.1), 0, 0.95);
      const restB = clampVal(Number(b.source.physics3d?.restitution ?? 0.1), 0, 0.95);
      const isRestingVertical = Math.abs(velAlongNormal) < 1.15 && Math.abs(ny) > 0.6;
      const e = isRestingVertical ? 0 : Math.max(0.15, Math.max(restA, restB));
      const j = (-(1 + e) * velAlongNormal) / invSum;

      a.vx -= nx * j * invA;
      a.vy -= ny * j * invA;
      a.vz -= nz * j * invA;
      b.vx += nx * j * invB;
      b.vy += ny * j * invB;
      b.vz += nz * j * invB;
    }

    // Fricción / arrastre horizontal y volteo en bordes al apilar cajas o esferas
    if (isStackBonA && !ctrlB) {
      const fric = clampVal(Math.min(a.source.physics3d?.friction ?? 0.6, b.source.physics3d?.friction ?? 0.6), 0.1, 1);
      if (Math.hypot(a.vx, a.vz) > 0.05) {
        const carry = clampVal(fric * 0.45, 0.05, 0.5);
        b.vx += (a.vx - b.vx) * carry;
        b.vz += (a.vz - b.vz) * carry;
      }
      // Volteo suave si el centro superior sobresale > 72% del borde inferior
      const dx = b.t3.x - a.t3.x;
      const dz = b.t3.z - a.t3.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);
      if (absDx > heA.x * 0.72) {
        const overhang = (absDx - heA.x * 0.72) / Math.max(0.15, heB.x);
        b.vx += Math.sign(dx) * Math.min(2.2, overhang * 1.45);
      }
      if (absDz > heA.z * 0.72) {
        const overhang = (absDz - heA.z * 0.72) / Math.max(0.15, heB.z);
        b.vz += Math.sign(dz) * Math.min(2.2, overhang * 1.45);
      }
    } else if (isStackAonB && !ctrlA) {
      const fric = clampVal(Math.min(a.source.physics3d?.friction ?? 0.6, b.source.physics3d?.friction ?? 0.6), 0.1, 1);
      if (Math.hypot(b.vx, b.vz) > 0.05) {
        const carry = clampVal(fric * 0.45, 0.05, 0.5);
        a.vx += (b.vx - a.vx) * carry;
        a.vz += (b.vz - a.vz) * carry;
      }
      const dx = a.t3.x - b.t3.x;
      const dz = a.t3.z - b.t3.z;
      const absDx = Math.abs(dx);
      const absDz = Math.abs(dz);
      if (absDx > heB.x * 0.72) {
        const overhang = (absDx - heB.x * 0.72) / Math.max(0.15, heA.x);
        a.vx += Math.sign(dx) * Math.min(2.2, overhang * 1.45);
      }
      if (absDz > heB.z * 0.72) {
        const overhang = (absDz - heB.z * 0.72) / Math.max(0.15, heA.z);
        a.vz += Math.sign(dz) * Math.min(2.2, overhang * 1.45);
      }
    }

    // Empuje continuo horizontal cuando un actor controlado camina contra un objeto dinámico en el suelo
    if (Math.abs(ny) < 0.6) {
      if (ctrlA && !ctrlB) {
        const pushSpeed = Math.hypot(a.vx, a.vz);
        if (pushSpeed > 0.2) {
          b.vx += a.vx * 0.22 * wB;
          b.vz += a.vz * 0.22 * wB;
        }
      } else if (ctrlB && !ctrlA) {
        const pushSpeed = Math.hypot(b.vx, b.vz);
        if (pushSpeed > 0.2) {
          a.vx += b.vx * 0.22 * wA;
          a.vz += b.vz * 0.22 * wA;
        }
      }
    }
  }

  return true;
}

export function applyDynamicBodyRollingAndDamping3D(
  body: DynamicBodyLike,
  dt: number,
  primaryPlayerId?: string | null,
  activeMountedVehicleId?: string | null
): void {
  if (isControlledActorBody(body, primaryPlayerId, activeMountedVehicleId)) return;

  const isSph = isDynamicSphereBody(body);
  const fric = clampVal(Number(body.source.physics3d?.friction ?? 0.6), 0.02, 1);

  if (body.isGrounded) {
    const dampRate = isSph ? 0.65 + fric * 1.45 : 4.2 + fric * 6.5;
    const factor = Math.max(0, 1 - dampRate * dt);
    body.vx *= factor;
    body.vz *= factor;
    if (Math.hypot(body.vx, body.vz) < 0.025) {
      body.vx = 0;
      body.vz = 0;
    }
  }

  if (isSph) {
    const he = getDynamicHalfExtents3D(body);
    const radius = Math.max(0.12, he.x);
    const RAD2DEG = 180 / Math.PI;
    const dRx = ((body.vz * dt) / radius) * RAD2DEG;
    const dRz = -((body.vx * dt) / radius) * RAD2DEG;
    body.t3.rx = (body.t3.rx + dRx) % 360;
    body.t3.rz = (body.t3.rz + dRz) % 360;
  }
}
