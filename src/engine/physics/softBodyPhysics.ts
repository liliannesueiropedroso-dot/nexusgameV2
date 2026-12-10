import type { SoftBodyConfig, Vehicle4WConfig } from '../core/types';

// ============================================================================
// 1. VERLET SOFT-BODY / CUERDAS / CADENAS / PUENTES / GEL / ARENA GRANULAR
// ============================================================================

export interface VerletNode {
  x: number;
  y: number;
  z: number;
  oldX: number;
  oldY: number;
  oldZ: number;
  pinned: boolean;
}

export interface VerletConstraint {
  a: number;
  b: number;
  restLen: number;
  stiffness: number;
}

export interface SoftBodyObstacleCollider {
  id: string;
  shape: 'box' | 'sphere' | 'cylinder' | 'capsule' | 'plane';
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  radius: number;
  halfHeight: number;
  axX?: [number, number, number];
  axY?: [number, number, number];
  axZ?: [number, number, number];
}

export function eulerDegToOrthoBasis(
  rxDeg: number,
  ryDeg: number,
  rzDeg: number
): {
  axX: [number, number, number];
  axY: [number, number, number];
  axZ: [number, number, number];
} {
  const rad = Math.PI / 180;
  const x = rxDeg * rad;
  const y = ryDeg * rad;
  const z = rzDeg * rad;
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  const cz = Math.cos(z), sz = Math.sin(z);
  // Orden XYZ equivalente a THREE.Euler(..., 'XYZ')
  const ae = cy * cz;
  const af = cy * -sz;
  const ag = sy;
  const be = sx * sy * cz + cx * sz;
  const bf = -sx * sy * sz + cx * cz;
  const bg = -sx * cy;
  const ce = -cx * sy * cz + sx * sz;
  const cf = cx * sy * sz + sx * cz;
  const cg = cx * cy;
  return {
    axX: [ae, be, ce],
    axY: [af, bf, cf],
    axZ: [ag, bg, cg],
  };
}

export interface SoftBodyLocalBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface SoftBodySimulationState {
  kind: SoftBodyConfig['kind'];
  nodes: VerletNode[];
  constraints: VerletConstraint[];
  radius: number;
  damping: number;
  gravity: number;
  color: string;
  cols: number;
  rows: number;
  windStrength: number;
  windDirDeg: number;
  useDynamicSkeleton: boolean;
  time: number;
  originX: number;
  originY: number;
  originZ: number;
  originYawDeg: number;
  clothIndices: number[];
  restOffsets: Array<{ dx: number; dy: number; dz: number }>;
  deformAxis: 'x' | 'y' | 'z';
  clothAxisU: 'x' | 'y' | 'z';
  clothAxisV: 'x' | 'y' | 'z';
  clothAxisN: 'x' | 'y' | 'z';
  subdivisions: number;
  anchorPreset: NonNullable<SoftBodyConfig['anchorPreset']>;
}

export function normalizeSoftBodyKind(kind?: SoftBodyConfig['kind']): 'cloth' | 'rope' | 'chain' {
  if (kind === 'cloth' || kind === 'gel') return 'cloth';
  if (kind === 'chain') return 'chain';
  return 'rope';
}

export function resolveSoftBodyAxes(
  kind: 'cloth' | 'rope' | 'chain',
  deformAxis: SoftBodyConfig['deformAxis'] = 'auto',
  bounds?: SoftBodyLocalBounds
): {
  primaryAxis: 'x' | 'y' | 'z';
  clothU: 'x' | 'y' | 'z';
  clothV: 'x' | 'y' | 'z';
  clothN: 'x' | 'y' | 'z';
} {
  const sx = bounds ? Math.max(0.01, bounds.maxX - bounds.minX) : 4;
  const sy = bounds ? Math.max(0.01, bounds.maxY - bounds.minY) : 3;
  const sz = bounds ? Math.max(0.01, bounds.maxZ - bounds.minZ) : 0.05;

  const dims: Array<{ axis: 'x' | 'y' | 'z'; size: number }> = [
    { axis: 'x', size: sx },
    { axis: 'y', size: sy },
    { axis: 'z', size: sz },
  ];
  dims.sort((a, b) => b.size - a.size);

  let primaryAxis: 'x' | 'y' | 'z' = dims[0].axis;
  if (deformAxis === 'x' || deformAxis === 'y' || deformAxis === 'z') {
    primaryAxis = deformAxis;
  }

  let clothU = dims[0].axis;
  let clothV = dims[1].axis;
  let clothN = dims[2].axis;

  if (kind === 'cloth') {
    if (deformAxis === 'x') {
      clothU = 'x';
      clothV = sy >= sz ? 'y' : 'z';
      clothN = clothV === 'y' ? 'z' : 'y';
    } else if (deformAxis === 'y') {
      clothU = sx >= sz ? 'x' : 'z';
      clothV = 'y';
      clothN = clothU === 'x' ? 'z' : 'x';
    } else if (deformAxis === 'z') {
      clothU = sx >= sy ? 'x' : 'y';
      clothV = 'z';
      clothN = clothU === 'x' ? 'y' : 'x';
    } else {
      // Orden consistente: si Y está presente en los 2 ejes mayores, Y es V (vertical)
      if (clothU === 'y') {
        clothU = clothV;
        clothV = 'y';
      } else if (clothV !== 'y' && clothU === 'z' && clothV === 'x') {
        clothU = 'x';
        clothV = 'z';
      }
    }
  }

  return { primaryAxis, clothU, clothV, clothN };
}

export function createSoftBodySimulation(
  cfg: SoftBodyConfig,
  originX: number,
  originY: number,
  originZ: number,
  localBounds?: SoftBodyLocalBounds
): SoftBodySimulationState {
  const normKind = normalizeSoftBodyKind(cfg.kind);
  const sub = Math.max(3, Math.min(24, Math.round(cfg.subdivisions ?? cfg.segments ?? 10)));
  const segs = Math.max(3, Math.min(28, Math.round(cfg.subdivisions ?? cfg.segments ?? 10)));
  const totalLen = Math.max(0.4, cfg.length || 5);
  const damping = Math.max(0.85, Math.min(0.999, cfg.damping || 0.97));
  const gravity = cfg.gravity ?? (normKind === 'chain' ? -24 : -18);
  const stiffness = Math.max(0.1, Math.min(1, cfg.stiffness ?? (normKind === 'chain' ? 0.98 : 0.9)));
  const cols = Math.max(4, Math.min(24, Math.round(cfg.subdivisions ?? cfg.cols ?? Math.max(6, segs))));
  const rows = Math.max(3, Math.min(24, Math.round(cfg.subdivisions ?? cfg.rows ?? Math.max(5, Math.round(segs * 0.85)))));
  const windStrength = Number(cfg.windStrength ?? (normKind === 'cloth' ? 8 : 1.5));
  const windDirDeg = Number(cfg.windDirDeg ?? 25);
  const useDynamicSkeleton = Boolean(cfg.useDynamicSkeleton);
  const axes = resolveSoftBodyAxes(normKind, cfg.deformAxis ?? 'auto', localBounds);
  const anchorPreset: NonNullable<SoftBodyConfig['anchorPreset']> =
    cfg.anchorPreset ??
    (cfg.kind === 'bridge'
      ? 'both'
      : normKind === 'cloth'
        ? cfg.anchorStart !== false && cfg.anchorEnd
          ? 'top_corners'
          : !cfg.anchorStart && cfg.anchorEnd
            ? 'left_edge'
            : 'top_edge'
        : cfg.anchorStart !== false && cfg.anchorEnd
          ? 'both'
          : !cfg.anchorStart && cfg.anchorEnd
            ? 'end'
            : 'start');

  const nodes: VerletNode[] = [];
  const constraints: VerletConstraint[] = [];
  const clothIndices: number[] = [];
  const restOffsets: Array<{ dx: number; dy: number; dz: number }> = [];

  const axisVal = (pt: { x: number; y: number; z: number }, ax: 'x' | 'y' | 'z') => pt[ax];
  const setAxisVal = (pt: { x: number; y: number; z: number }, ax: 'x' | 'y' | 'z', val: number) => {
    pt[ax] = val;
  };
  void axisVal;

  if (normKind === 'cloth') {
    const fallbackH = Math.max(0.6, totalLen * ((rows - 1) / Math.max(1, cols - 1)) * 0.88);
    const minU = localBounds
      ? localBounds[axes.clothU === 'x' ? 'minX' : axes.clothU === 'y' ? 'minY' : 'minZ']
      : -totalLen * 0.5;
    const maxU = localBounds
      ? localBounds[axes.clothU === 'x' ? 'maxX' : axes.clothU === 'y' ? 'maxY' : 'maxZ']
      : totalLen * 0.5;
    const minV = localBounds
      ? localBounds[axes.clothV === 'x' ? 'minX' : axes.clothV === 'y' ? 'minY' : 'minZ']
      : -fallbackH;
    const maxV = localBounds
      ? localBounds[axes.clothV === 'x' ? 'maxX' : axes.clothV === 'y' ? 'maxY' : 'maxZ']
      : 0;
    const spanU = Math.max(0.25, maxU - minU);
    const spanV = Math.max(0.25, maxV - minV);
    const midN = localBounds
      ? 0.5 *
        (localBounds[axes.clothN === 'x' ? 'minX' : axes.clothN === 'y' ? 'minY' : 'minZ'] +
          localBounds[axes.clothN === 'x' ? 'maxX' : axes.clothN === 'y' ? 'maxY' : 'maxZ'])
      : 0;

    const customPins = cfg.customAnchors ?? [];
    for (let r = 0; r < rows; r++) {
      const vFrac = r / Math.max(1, rows - 1); // 0 = borde superior / inicio V, 1 = borde inferior
      for (let c = 0; c < cols; c++) {
        const uFrac = c / Math.max(1, cols - 1);
        const off = { x: 0, y: 0, z: 0 };
        setAxisVal(off, axes.clothU, minU + uFrac * spanU);
        // r=0 arriba (maxV), r=rows-1 abajo (minV)
        setAxisVal(off, axes.clothV, maxV - vFrac * spanV);
        setAxisVal(off, axes.clothN, midN);

        const wx = originX + off.x;
        const wy = originY + off.y;
        const wz = originZ + off.z;
        let pinned = false;
        if (anchorPreset === 'top_edge' || anchorPreset === 'start') {
          pinned = r === 0;
        } else if (anchorPreset === 'end') {
          pinned = r === rows - 1;
        } else if (anchorPreset === 'left_edge') {
          pinned = c === 0;
        } else if (anchorPreset === 'both' || anchorPreset === 'top_corners') {
          pinned = r === 0 && (c === 0 || c === cols - 1);
        } else if (anchorPreset === 'four_corners') {
          pinned = (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
        } else if (anchorPreset === 'center') {
          pinned = r === Math.floor(rows * 0.5) && c === Math.floor(cols * 0.5);
        } else if (anchorPreset === 'custom') {
          pinned = customPins.some((p) => {
            const pc = Math.round(p.u * (cols - 1));
            const pr = Math.round(p.v * (rows - 1));
            return Math.abs(pc - c) <= 0 && Math.abs(pr - r) <= 0;
          });
        }

        nodes.push({ x: wx, y: wy, z: wz, oldX: wx, oldY: wy, oldZ: wz, pinned });
        restOffsets.push({ dx: off.x, dy: off.y, dz: off.z });
      }
    }

    const idxAt = (r: number, c: number) => r * cols + c;
    const addSpring = (a: number, b: number, stiff: number) => {
      const na = nodes[a];
      const nb = nodes[b];
      const dist = Math.hypot(nb.x - na.x, nb.y - na.y, nb.z - na.z);
      constraints.push({ a, b, restLen: Math.max(0.01, dist), stiffness: stiff });
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c + 1 < cols) addSpring(idxAt(r, c), idxAt(r, c + 1), stiffness);
        if (r + 1 < rows) addSpring(idxAt(r, c), idxAt(r + 1, c), stiffness);
        if (r + 1 < rows && c + 1 < cols) {
          addSpring(idxAt(r, c), idxAt(r + 1, c + 1), Math.max(0.2, stiffness * 0.85));
          addSpring(idxAt(r, c + 1), idxAt(r + 1, c), Math.max(0.2, stiffness * 0.85));
          const a = idxAt(r, c);
          const b = idxAt(r, c + 1);
          const cIdx = idxAt(r + 1, c);
          const d = idxAt(r + 1, c + 1);
          clothIndices.push(a, cIdx, b, b, cIdx, d);
        }
        if (c + 2 < cols) addSpring(idxAt(r, c), idxAt(r, c + 2), Math.max(0.12, stiffness * 0.45));
        if (r + 2 < rows) addSpring(idxAt(r, c), idxAt(r + 2, c), Math.max(0.12, stiffness * 0.45));
      }
    }
  } else {
    // Soga o Cadena sobre eje principal del objeto
    const ax = axes.primaryAxis;
    const minP = localBounds
      ? localBounds[ax === 'x' ? 'minX' : ax === 'y' ? 'minY' : 'minZ']
      : ax === 'y'
        ? -totalLen
        : -totalLen * 0.5;
    const maxP = localBounds
      ? localBounds[ax === 'x' ? 'maxX' : ax === 'y' ? 'maxY' : 'maxZ']
      : ax === 'y'
        ? 0
        : totalLen * 0.5;
    const midX = localBounds ? 0.5 * (localBounds.minX + localBounds.maxX) : 0;
    const midY = localBounds ? 0.5 * (localBounds.minY + localBounds.maxY) : 0;
    const midZ = localBounds ? 0.5 * (localBounds.minZ + localBounds.maxZ) : 0;

    // Si es eje Y, i=0 es la punta superior (maxY) y i=segs es la punta inferior (minY)
    const startVal = ax === 'y' ? maxP : minP;
    const endVal = ax === 'y' ? minP : maxP;
    const span = Math.abs(endVal - startVal) || totalLen;
    const stepLen = span / segs;

    const customPins = cfg.customAnchors ?? [];
    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const off = { x: midX, y: midY, z: midZ };
      setAxisVal(off, ax, startVal + (endVal - startVal) * frac);
      const wx = originX + off.x;
      const wy = originY + off.y;
      const wz = originZ + off.z;
      let pinned = false;
      if (anchorPreset === 'start' || anchorPreset === 'top_edge' || anchorPreset === 'left_edge') {
        pinned = i === 0;
      } else if (anchorPreset === 'end') {
        pinned = i === segs;
      } else if (anchorPreset === 'both' || anchorPreset === 'top_corners' || anchorPreset === 'four_corners') {
        pinned = i === 0 || i === segs;
      } else if (anchorPreset === 'center') {
        pinned = i === Math.floor(segs * 0.5);
      } else if (anchorPreset === 'custom') {
        pinned = customPins.some((p) => Math.round(p.u * segs) === i);
      }
      nodes.push({ x: wx, y: wy, z: wz, oldX: wx, oldY: wy, oldZ: wz, pinned });
      restOffsets.push({ dx: off.x, dy: off.y, dz: off.z });
    }
    for (let i = 0; i < segs; i++) {
      constraints.push({ a: i, b: i + 1, restLen: Math.max(0.02, stepLen), stiffness });
      // Ligera resistencia de flexión en cuerdas tensas (menor en cadenas articuladas)
      if (normKind === 'rope' && i + 2 <= segs) {
        constraints.push({
          a: i,
          b: i + 2,
          restLen: Math.max(0.04, stepLen * 2),
          stiffness: Math.min(0.38, stiffness * 0.28),
        });
      }
    }
  }

  return {
    kind: normKind,
    nodes,
    constraints,
    radius: Math.max(0.04, cfg.radius ?? (normKind === 'cloth' ? 0.06 : 0.14)),
    damping,
    gravity,
    color: cfg.color || (normKind === 'cloth' ? '#e11d48' : normKind === 'chain' ? '#94a3b8' : '#d97706'),
    cols,
    rows,
    windStrength,
    windDirDeg,
    useDynamicSkeleton,
    time: 0,
    originX,
    originY,
    originZ,
    originYawDeg: 0,
    clothIndices,
    restOffsets,
    deformAxis: axes.primaryAxis,
    clothAxisU: axes.clothU,
    clothAxisV: axes.clothV,
    clothAxisN: axes.clothN,
    subdivisions: sub,
    anchorPreset,
  };
}

/**
 * Sincroniza los nodos anclados cuando el dueño del soft-body se desplaza o rota en el mundo.
 */
export function syncSoftBodyPinnedOrigin(
  sim: SoftBodySimulationState,
  ownerX: number,
  ownerY: number,
  ownerZ: number,
  ownerYawDeg = 0,
  worldMatrixElements?: ArrayLike<number>
): void {
  if (worldMatrixElements && worldMatrixElements.length >= 16) {
    sim.originX = ownerX;
    sim.originY = ownerY;
    sim.originZ = ownerZ;
    sim.originYawDeg = ownerYawDeg;
    const m = worldMatrixElements;
    for (let i = 0; i < sim.nodes.length; i++) {
      const n = sim.nodes[i];
      if (!n.pinned) continue;
      const ro = sim.restOffsets[i];
      if (!ro) continue;
      const wx = m[0] * ro.dx + m[4] * ro.dy + m[8] * ro.dz + m[12];
      const wy = m[1] * ro.dx + m[5] * ro.dy + m[9] * ro.dz + m[13];
      const wz = m[2] * ro.dx + m[6] * ro.dy + m[10] * ro.dz + m[14];
      n.x = wx;
      n.y = wy;
      n.z = wz;
      n.oldX = wx;
      n.oldY = wy;
      n.oldZ = wz;
    }
    return;
  }

  if (
    Math.abs(ownerX - sim.originX) < 1e-4 &&
    Math.abs(ownerY - sim.originY) < 1e-4 &&
    Math.abs(ownerZ - sim.originZ) < 1e-4 &&
    Math.abs(ownerYawDeg - sim.originYawDeg) < 1e-3
  ) {
    return;
  }
  sim.originX = ownerX;
  sim.originY = ownerY;
  sim.originZ = ownerZ;
  sim.originYawDeg = ownerYawDeg;
  const yawRad = (ownerYawDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  for (let i = 0; i < sim.nodes.length; i++) {
    const n = sim.nodes[i];
    if (!n.pinned) continue;
    const ro = sim.restOffsets[i];
    if (!ro) continue;
    const wx = ownerX + ro.dx * cosY + ro.dz * sinY;
    const wy = ownerY + ro.dy;
    const wz = ownerZ - ro.dx * sinY + ro.dz * cosY;
    n.x = wx;
    n.y = wy;
    n.z = wz;
    n.oldX = wx;
    n.oldY = wy;
    n.oldZ = wz;
  }
}

export function impulseSoftBodyWind(
  sim: SoftBodySimulationState,
  ix: number,
  iy: number,
  iz: number
): void {
  for (let i = 0; i < sim.nodes.length; i++) {
    const n = sim.nodes[i];
    if (n.pinned) continue;
    const wave = 0.6 + 0.4 * Math.sin(i * 0.7);
    n.x += ix * wave;
    n.y += iy * wave;
    n.z += iz * wave;
  }
}

function resolveNodeVsObstacle(
  n: VerletNode,
  rNode: number,
  obs: SoftBodyObstacleCollider
): void {
  const axX = obs.axX ?? [1, 0, 0];
  const axY = obs.axY ?? [0, 1, 0];
  const axZ = obs.axZ ?? [0, 0, 1];
  const relX = n.x - obs.x;
  const relY = n.y - obs.y;
  const relZ = n.z - obs.z;

  // Rápido descarte esférico antes de proyectar en OBB local
  const boundR =
    obs.shape === 'sphere'
      ? obs.radius + rNode
      : Math.hypot(obs.hx, obs.hy, obs.hz) + rNode + 0.05;
  if (relX * relX + relY * relY + relZ * relZ > boundR * boundR) return;

  const lx = relX * axX[0] + relY * axX[1] + relZ * axX[2];
  const ly = relX * axY[0] + relY * axY[1] + relZ * axY[2];
  const lz = relX * axZ[0] + relY * axZ[1] + relZ * axZ[2];

  let pushLx = 0;
  let pushLy = 0;
  let pushLz = 0;
  let hit = false;

  if (obs.shape === 'sphere') {
    const minR = Math.max(0.05, obs.radius) + rNode;
    const d2 = lx * lx + ly * ly + lz * lz;
    if (d2 < minR * minR) {
      const d = Math.sqrt(d2);
      if (d > 1e-5) {
        const push = minR - d;
        pushLx = (lx / d) * push;
        pushLy = (ly / d) * push;
        pushLz = (lz / d) * push;
      } else {
        pushLy = minR;
      }
      hit = true;
    }
  } else if (obs.shape === 'capsule') {
    const rad = Math.max(0.05, obs.radius);
    const segHalf = Math.max(0, obs.halfHeight - rad);
    const cy = Math.max(-segHalf, Math.min(segHalf, ly));
    const dy = ly - cy;
    const minR = rad + rNode;
    const d2 = lx * lx + dy * dy + lz * lz;
    if (d2 < minR * minR) {
      const d = Math.sqrt(d2);
      if (d > 1e-5) {
        const push = minR - d;
        pushLx = (lx / d) * push;
        pushLy = (dy / d) * push;
        pushLz = (lz / d) * push;
      } else {
        pushLx = minR;
      }
      hit = true;
    }
  } else if (obs.shape === 'cylinder') {
    const rad = Math.max(0.05, obs.radius);
    const halfH = Math.max(0.05, obs.halfHeight);
    const rXZ = Math.hypot(lx, lz);
    const minR = rad + rNode;
    const maxY = halfH + rNode;
    if (rXZ < minR && Math.abs(ly) < maxY) {
      const penR = minR - rXZ;
      const penY = maxY - Math.abs(ly);
      if (penY < penR) {
        pushLy = ly >= 0 ? penY : -penY;
      } else if (rXZ > 1e-5) {
        pushLx = (lx / rXZ) * penR;
        pushLz = (lz / rXZ) * penR;
      } else {
        pushLx = penR;
      }
      hit = true;
    }
  } else {
    // OBB Box / Plane / Mesh bounds
    const hx = Math.max(0.04, obs.hx);
    const hy = Math.max(0.04, obs.hy);
    const hz = Math.max(0.04, obs.hz);
    const cx = Math.max(-hx, Math.min(hx, lx));
    const cy = Math.max(-hy, Math.min(hy, ly));
    const cz = Math.max(-hz, Math.min(hz, lz));
    const dx = lx - cx;
    const dy = ly - cy;
    const dz = lz - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 1e-8) {
      if (d2 < rNode * rNode) {
        const d = Math.sqrt(d2);
        const push = rNode - d;
        pushLx = (dx / d) * push;
        pushLy = (dy / d) * push;
        pushLz = (dz / d) * push;
        hit = true;
      }
    } else {
      // Punto interior al AABB local: empujar hacia la cara más cercana
      const px = hx + rNode - Math.abs(lx);
      const py = hy + rNode - Math.abs(ly);
      const pz = hz + rNode - Math.abs(lz);
      if (py <= px && py <= pz) {
        pushLy = ly >= 0 ? py : -py;
      } else if (px <= pz) {
        pushLx = lx >= 0 ? px : -px;
      } else {
        pushLz = lz >= 0 ? pz : -pz;
      }
      hit = true;
    }
  }

  if (!hit) return;
  n.x += axX[0] * pushLx + axY[0] * pushLy + axZ[0] * pushLz;
  n.y += axX[1] * pushLx + axY[1] * pushLy + axZ[1] * pushLz;
  n.z += axX[2] * pushLx + axY[2] * pushLy + axZ[2] * pushLz;
  // Fricción tangencial ligera para que la tela/cuerda repose sin resbalar infinitamente
  n.oldX += (n.x - n.oldX) * 0.18;
  n.oldZ += (n.z - n.oldZ) * 0.18;
}

export interface SoftBodyActorPush {
  x: number;
  y: number;
  z: number;
  radius: number;
  halfHeight?: number;
}

function resolveNodeVsActorCapsule(
  n: VerletNode,
  simRadius: number,
  actorPush: SoftBodyActorPush
): void {
  const actR = Math.max(0.2, actorPush.radius);
  const segHalf = Math.max(0, (actorPush.halfHeight ?? actR) - actR * 0.5);
  const clampedY = Math.max(actorPush.y - segHalf, Math.min(actorPush.y + segHalf, n.y));
  const dx = n.x - actorPush.x;
  const dy = n.y - clampedY;
  const dz = n.z - actorPush.z;
  const minR = simRadius + actR;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= minR * minR) return;
  const dist = Math.sqrt(d2);
  if (dist > 0.0001) {
    const push = minR - dist;
    n.x += (dx / dist) * push;
    n.y += (dy / dist) * push;
    n.z += (dz / dist) * push;
  } else {
    n.y = actorPush.y + segHalf + minR;
  }
  n.oldX += (n.x - n.oldX) * 0.16;
  n.oldZ += (n.z - n.oldZ) * 0.16;
}

export function stepSoftBodySimulation(
  sim: SoftBodySimulationState,
  dt: number,
  sampleFloorY: (x: number, z: number) => number,
  actorPush?: SoftBodyActorPush,
  obstacles?: SoftBodyObstacleCollider[]
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  const dt2 = safeDt * safeDt;
  sim.time += safeDt;

  const isCloth = sim.kind === 'cloth';
  const windStr = Math.max(0, sim.windStrength || 0);
  const windRad = ((sim.windDirDeg || 0) * Math.PI) / 180;
  const windX = Math.cos(windRad);
  const windZ = Math.sin(windRad);
  const perpX = -windZ;
  const perpZ = windX;

  // 1. Integración de Verlet + fuerza aerodinámica de viento en telas y balanceo en sogas/cadenas
  for (let idx = 0; idx < sim.nodes.length; idx++) {
    const n = sim.nodes[idx];
    if (n.pinned) continue;
    const vx = (n.x - n.oldX) * sim.damping;
    const vy = (n.y - n.oldY) * sim.damping;
    const vz = (n.z - n.oldZ) * sim.damping;
    n.oldX = n.x;
    n.oldY = n.y;
    n.oldZ = n.z;

    let axWind = 0;
    let ayWind = 0;
    let azWind = 0;
    if (isCloth && windStr > 0.005) {
      const r = Math.floor(idx / Math.max(1, sim.cols));
      const c = idx % Math.max(1, sim.cols);
      const nL = sim.nodes[r * sim.cols + Math.max(0, c - 1)];
      const nR = sim.nodes[r * sim.cols + Math.min(sim.cols - 1, c + 1)];
      const nU = sim.nodes[Math.max(0, r - 1) * sim.cols + c];
      const nD = sim.nodes[Math.min(sim.rows - 1, r + 1) * sim.cols + c];
      const tx = nR.x - nL.x;
      const ty = nR.y - nL.y;
      const tz = nR.z - nL.z;
      const bx = nD.x - nU.x;
      const by = nD.y - nU.y;
      const bz = nD.z - nU.z;
      let nx = ty * bz - tz * by;
      let ny = tz * bx - tx * bz;
      let nz = tx * by - ty * bx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const aeroDot = Math.abs(nx * windX + nz * windZ);
      const gust =
        1 +
        0.52 * Math.sin(sim.time * 4.2 + n.x * 0.85 + n.z * 0.65) +
        0.24 * Math.cos(sim.time * 8.1 + n.y * 1.4);
      const flutter = Math.sin(sim.time * 9.5 + c * 0.9 + r * 0.6) * 0.28;
      const mag = windStr * (0.42 + aeroDot * 0.85) * gust;
      axWind = windX * mag + perpX * windStr * flutter;
      ayWind = Math.max(0, ny * windStr * 0.3) + 0.14 * mag;
      azWind = windZ * mag + perpZ * windStr * flutter;
    } else if (!isCloth && windStr > 0.005) {
      const sway = 0.6 + 0.4 * Math.sin(sim.time * 2.8 + idx * 0.55);
      const fl = Math.sin(sim.time * 4.5 + idx * 0.8) * 0.2;
      const ropeMul = sim.kind === 'chain' ? 0.35 : 0.72;
      axWind = (windX * sway + perpX * fl) * windStr * ropeMul;
      azWind = (windZ * sway + perpZ * fl) * windStr * ropeMul;
    }

    n.x += vx + axWind * dt2;
    n.y += vy + (sim.gravity + ayWind) * dt2;
    n.z += vz + azWind * dt2;
  }

  // 2. Restricciones de distancia (6 iteraciones en telas para firmeza sin estiramiento elástico)
  const iterations = sim.kind === 'sand' ? 2 : isCloth ? 6 : 5;
  for (let it = 0; it < iterations; it++) {
    for (const c of sim.constraints) {
      const a = sim.nodes[c.a];
      const b = sim.nodes[c.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz) || 0.0001;
      const diff = ((dist - c.restLen) / dist) * c.stiffness;
      if (!a.pinned && !b.pinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        a.z += dz * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
        b.z -= dz * diff * 0.5;
      } else if (!a.pinned) {
        a.x += dx * diff;
        a.y += dy * diff;
        a.z += dz * diff;
      } else if (!b.pinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
        b.z -= dz * diff;
      }
    }

    // Colisión grano-grano en modo arena granular
    if (sim.kind === 'sand') {
      const minSep = sim.radius * 2.05;
      for (let i = 0; i < sim.nodes.length; i++) {
        for (let j = i + 1; j < sim.nodes.length; j++) {
          const a = sim.nodes[i];
          const b = sim.nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const dist = Math.hypot(dx, dy, dz) || 0.0001;
          if (dist < minSep) {
            const push = (minSep - dist) * 0.5;
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            a.x -= nx * push;
            a.y -= ny * push;
            a.z -= nz * push;
            b.x += nx * push;
            b.y += ny * push;
            b.z += nz * push;
          }
        }
      }
    }

    // Suelo, obstáculos seleccionados de la escena e interacción con jugador/entidad dinámica
    const nodeColR = Math.max(0.06, sim.radius * 0.75);
    const hasObs = Boolean(obstacles && obstacles.length > 0);
    for (const n of sim.nodes) {
      if (n.pinned) continue;
      const floorY = sampleFloorY(n.x, n.z) + sim.radius;
      if (n.y < floorY) {
        n.y = floorY;
        n.oldX += (n.x - n.oldX) * 0.2;
        n.oldZ += (n.z - n.oldZ) * 0.2;
      }
      if (hasObs) {
        for (let oi = 0; oi < obstacles!.length; oi++) {
          resolveNodeVsObstacle(n, nodeColR, obstacles![oi]);
        }
      }
      if (actorPush) {
        resolveNodeVsActorCapsule(n, sim.radius, actorPush);
      }
    }
  }

  // Pasada final post-restricciones para evitar que la tensión deje nodos penetrando obstáculos
  const finalNodeColR = Math.max(0.06, sim.radius * 0.75);
  const hasFinalObs = Boolean(obstacles && obstacles.length > 0);
  if (hasFinalObs || actorPush) {
    for (const n of sim.nodes) {
      if (n.pinned) continue;
      if (hasFinalObs) {
        for (let oi = 0; oi < obstacles!.length; oi++) {
          resolveNodeVsObstacle(n, finalNodeColR, obstacles![oi]);
        }
      }
      if (actorPush) {
        resolveNodeVsActorCapsule(n, sim.radius, actorPush);
      }
      const floorY = sampleFloorY(n.x, n.z) + sim.radius;
      if (n.y < floorY) {
        n.y = floorY;
      }
    }
  }
}

// ============================================================================
// 2. FÍSICA DE VEHÍCULO 4 RUEDAS CON SUSPENSIÓN RESORTE-AMORTIGUADOR
// ============================================================================

export interface WheelContactState {
  offsetX: number;
  offsetZ: number;
  compression: number; // 0..1
  grounded: boolean;
  steerAngleRad: number;
  spinRad: number;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface BoatPontoonState {
  offsetX: number;
  offsetZ: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  waterY: number;
  submerged: number;
}

export interface Vehicle4WRuntimeState {
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  yawRad: number;
  pitchRad: number;
  rollRad: number;
  vx: number;
  vy: number;
  vz: number;
  speedForward: number;
  steerAngleRad: number;
  propellerSpinRad: number;
  rotorRpm?: number;
  stridePhase?: number;
  jumpCooldown?: number;
  lastActiveTime: number;
  lodCulled: boolean;
  wheels: [WheelContactState, WheelContactState, WheelContactState, WheelContactState];
  pontoons: BoatPontoonState[];
}

export function getBoatPontoonLocalOffsets(
  boatSize: 'speedboat' | 'medium' | 'ship' = 'speedboat',
  width = 2.4,
  length = 5.2
): Array<{ ox: number; oz: number }> {
  const hw = Math.max(0.7, width * 0.45);
  const hl = Math.max(1.2, length * 0.45);
  if (boatSize === 'ship') {
    // 12 pontones distribuidos en 3 columnas x 4 filas para barcos grandes con inercia
    const out: Array<{ ox: number; oz: number }> = [];
    const cols = [-hw, 0, hw];
    const rows = [-hl, -hl * 0.35, hl * 0.35, hl];
    for (const rz of rows) {
      for (const cx of cols) out.push({ ox: cx, oz: rz });
    }
    return out;
  }
  if (boatSize === 'medium') {
    // 6 pontones (proa, centro y popa en ambos costados)
    return [
      { ox: -hw, oz: hl },
      { ox: hw, oz: hl },
      { ox: -hw, oz: 0 },
      { ox: hw, oz: 0 },
      { ox: -hw, oz: -hl },
      { ox: hw, oz: -hl },
    ];
  }
  // 4 pontones en las esquinas para lancha rápida ágil sobre las olas
  return [
    { ox: -hw, oz: hl },
    { ox: hw, oz: hl },
    { ox: -hw, oz: -hl },
    { ox: hw, oz: -hl },
  ];
}

export function shouldStepVehiclePhysics(
  st: { x: number; y: number; z: number; lodCulled?: boolean },
  cameraPos: { x: number; y: number; z: number } | null | undefined,
  lodDistance?: number
): boolean {
  const maxDist = lodDistance ?? 120;
  if (!cameraPos || !Number.isFinite(maxDist) || maxDist <= 0) {
    st.lodCulled = false;
    return true;
  }
  const d = Math.hypot(st.x - cameraPos.x, st.y - cameraPos.y, st.z - cameraPos.z);
  const active = d <= maxDist;
  st.lodCulled = !active;
  return active;
}

export function createVehicle4WState(
  x: number,
  y: number,
  z: number,
  yawDeg: number,
  cfg: Vehicle4WConfig
): Vehicle4WRuntimeState {
  const isMoto = cfg.vehicleKind === 'moto';
  const hw = isMoto ? 0 : (cfg.trackWidth || 1.7) * 0.5;
  const hl = (cfg.wheelBase || 2.6) * 0.5;
  const mkWheel = (ox: number, oz: number): WheelContactState => ({
    offsetX: ox,
    offsetZ: oz,
    compression: 0,
    grounded: false,
    steerAngleRad: 0,
    spinRad: 0,
    worldX: x + ox,
    worldY: y,
    worldZ: z + oz,
  });
  const boatOffsets = getBoatPontoonLocalOffsets(
    cfg.boatSize ?? 'speedboat',
    cfg.trackWidth || 2.4,
    cfg.wheelBase || 5.2
  );
  return {
    x,
    y,
    z,
    prevX: x,
    prevY: y,
    prevZ: z,
    yawRad: (yawDeg * Math.PI) / 180,
    pitchRad: 0,
    rollRad: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    speedForward: 0,
    steerAngleRad: 0,
    propellerSpinRad: 0,
    rotorRpm: 0,
    stridePhase: 0,
    jumpCooldown: 0,
    lastActiveTime: 0,
    lodCulled: false,
    wheels: [mkWheel(-hw, hl), mkWheel(hw, hl), mkWheel(-hw, -hl), mkWheel(hw, -hl)],
    pontoons: boatOffsets.map((p) => ({
      offsetX: p.ox,
      offsetZ: p.oz,
      worldX: x + p.ox,
      worldY: y,
      worldZ: z + p.oz,
      waterY: y,
      submerged: 0,
    })),
  };
}

/**
 * Calcula la posición mundial de un jinete sentado sobre una montura visible (moto, bici, caballo)
 * aplicando la rotación 'YXZ' exacta del vehículo para que acompañe el alabeo y cabeceo.
 */
export function computeSaddleWorldPosition(
  vehPos: { x: number; y: number; z: number },
  vehRotDeg: { rx: number; ry: number; rz: number },
  seatOffset: { x: number; y: number; z: number } = { x: 0, y: 0.85, z: -0.1 }
): { x: number; y: number; z: number } {
  const rx = ((vehRotDeg.rx || 0) * Math.PI) / 180;
  const ry = ((vehRotDeg.ry || 0) * Math.PI) / 180;
  const rz = ((vehRotDeg.rz || 0) * Math.PI) / 180;
  const ox = seatOffset.x || 0;
  const oy = seatOffset.y || 0;
  const oz = seatOffset.z || 0;

  // Orden 'YXZ': Rz -> Rx -> Ry
  const cosR = Math.cos(rz), sinR = Math.sin(rz);
  const x1 = ox * cosR - oy * sinR;
  const y1 = ox * sinR + oy * cosR;
  const z1 = oz;

  const cosP = Math.cos(rx), sinP = Math.sin(rx);
  const x2 = x1;
  const y2 = y1 * cosP - z1 * sinP;
  const z2 = y1 * sinP + z1 * cosP;

  const cosY = Math.cos(ry), sinY = Math.sin(ry);
  return {
    x: vehPos.x + x2 * cosY + z2 * sinY,
    y: vehPos.y + y2,
    z: vehPos.z - x2 * sinY + z2 * cosY,
  };
}

export function stepVehicle4W(
  st: Vehicle4WRuntimeState,
  cfg: Vehicle4WConfig,
  throttleInput: number, // -1..1
  steerInput: number, // -1..1
  dt: number,
  sampleGroundY: (x: number, z: number) => number
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  st.prevX = st.x;
  st.prevY = st.y;
  st.prevZ = st.z;

  const isMoto = cfg.vehicleKind === 'moto';
  const maxSpd = Math.max(4, cfg.maxSpeed || (isMoto ? 19 : 16));
  const speedAbs = Math.abs(st.speedForward);
  const speedNorm = Math.min(1, speedAbs / maxSpd);

  // Dirección sensible a la velocidad: giro amplio a baja velocidad y estable en alta velocidad
  const maxSteer = ((cfg.maxSteerDeg || (isMoto ? 32 : 28)) * Math.PI) / 180;
  const speedSteerScale = 1 / (1 + speedAbs * 0.11);
  const targetSteer = Math.max(-1, Math.min(1, steerInput)) * maxSteer * speedSteerScale;
  const steerSpeed = Math.abs(steerInput) < 0.02 ? 8.8 : 5.4;
  st.steerAngleRad += (targetSteer - st.steerAngleRad) * Math.min(1, safeDt * steerSpeed);

  const cosY = Math.cos(st.yawRad);
  const sinY = Math.sin(st.yawRad);
  const cosP = Math.cos(st.pitchRad);
  const sinP = Math.sin(st.pitchRad);
  const sinR = Math.sin(st.rollRad);
  const wheelR = Math.max(0.18, cfg.wheelRadius || 0.42);
  const restLen = Math.max(0.15, cfg.suspensionRestLen || 0.65);

  let groundedCount = 0;
  let totalSpringForce = 0;

  for (let i = 0; i < 4; i++) {
    const w = st.wheels[i];
    const wx = st.x + w.offsetX * cosY + w.offsetZ * sinY;
    const wz = st.z - w.offsetX * sinY + w.offsetZ * cosY;
    const gY = sampleGroundY(wx, wz);
    const cornerAttachY = st.y + w.offsetX * sinR * cosP - w.offsetZ * sinP;
    const hubY = cornerAttachY - restLen * 0.35;
    const groundDist = hubY - (gY + wheelR);

    if (groundDist <= restLen) {
      const comp = Math.max(0, Math.min(1, 1 - groundDist / restLen));
      const springForce =
        comp * (cfg.suspensionStiffness || 36) - st.vy * (cfg.suspensionDamping || 4.8);
      totalSpringForce += Math.max(0, springForce);
      w.compression = comp;
      w.grounded = true;
      w.worldY = gY + wheelR;
      groundedCount++;
    } else {
      w.compression = 0;
      w.grounded = false;
      w.worldY = Math.max(gY + wheelR, hubY - restLen * 0.5);
    }
    w.worldX = wx;
    w.worldZ = wz;
    w.steerAngleRad = i < 2 ? st.steerAngleRad : 0;
    w.spinRad += (st.speedForward / wheelR) * safeDt;
  }

  const traction = groundedCount / 4;
  const clampedThr = Math.max(-1, Math.min(1, throttleInput));
  const baseTorque = cfg.maxTorque || (isMoto ? 15 : 13);
  const isBraking =
    (st.speedForward > 0.6 && clampedThr < -0.05) ||
    (st.speedForward < -0.6 && clampedThr > 0.05);

  if (isBraking && traction > 0) {
    // Frenado firme y progresivo hasta detenerse antes de engranar reversa
    const brakeDecel = Math.max(18, baseTorque * 1.75) * Math.abs(clampedThr) * traction;
    const nextSpd = st.speedForward + Math.sign(clampedThr) * brakeDecel * safeDt;
    st.speedForward = Math.sign(nextSpd) !== Math.sign(st.speedForward) ? 0 : nextSpd;
  } else if (clampedThr > 0.02) {
    // Empuje inicial ágil con caída progresiva hacia velocidad punta
    const torqueCurve = 1.15 - 0.72 * Math.pow(speedNorm, 1.3);
    st.speedForward += baseTorque * clampedThr * torqueCurve * traction * safeDt;
  } else if (clampedThr < -0.02) {
    // Reversa suave y controlada
    st.speedForward += baseTorque * 0.65 * clampedThr * traction * safeDt;
  } else if (traction > 0) {
    // Inercia natural de rodamiento + resistencia aerodinámica suave al soltar acelerador
    const aeroDrag = 0.035 * st.speedForward * speedAbs;
    const rollDrag = 1.65 * Math.sign(st.speedForward);
    const nextSpd = st.speedForward - (rollDrag + aeroDrag) * safeDt;
    st.speedForward = Math.abs(nextSpd) < 0.08 ? 0 : nextSpd;
  }

  st.speedForward = Math.max(-maxSpd * 0.42, Math.min(maxSpd, st.speedForward));

  if (traction > 0 && speedAbs > 0.12) {
    const lowSpeedRamp = Math.min(1, speedAbs / 1.2);
    const rawTurnRate =
      (st.speedForward / Math.max(1.4, cfg.wheelBase || 2.5)) *
      Math.tan(st.steerAngleRad) *
      lowSpeedRamp;
    const turnRate = Math.max(-1.05, Math.min(1.05, rawTurnRate));
    st.yawRad -= turnRate * safeDt;
  }

  // Dirección forward + control de agarre lateral / micro-derrape (gripFactor)
  const fwdX = Math.sin(st.yawRad);
  const fwdZ = Math.cos(st.yawRad);
  const rightX = Math.cos(st.yawRad);
  const rightZ = -Math.sin(st.yawRad);

  const grip = Math.max(0.08, Math.min(1, cfg.gripFactor ?? 0.85));
  const curLateral = st.vx * rightX + st.vz * rightZ;
  const dampedLateral = curLateral * Math.max(0, 1 - grip * 9.5 * safeDt);
  st.vx = fwdX * st.speedForward + rightX * dampedLateral;
  st.vz = fwdZ * st.speedForward + rightZ * dampedLateral;
  st.x += st.vx * safeDt;
  st.z += st.vz * safeDt;

  // Gravedad vertical + empuje de suspensión
  st.vy += (totalSpringForce * 0.25 - 18) * safeDt;
  st.y += st.vy * safeDt;

  const avgGround =
    (st.wheels[0].worldY + st.wheels[1].worldY + st.wheels[2].worldY + st.wheels[3].worldY) * 0.25;
  const centerGroundY = sampleGroundY(st.x, st.z);
  const minChassisY = Math.max(avgGround + restLen * 0.42, centerGroundY + wheelR * 0.65);
  if (st.y < minChassisY) {
    st.y = minChassisY;
    if (st.vy < 0) st.vy = 0;
  }

  const frontAvg = (st.wheels[0].worldY + st.wheels[1].worldY) * 0.5;
  const rearAvg = (st.wheels[2].worldY + st.wheels[3].worldY) * 0.5;
  const leftAvg = (st.wheels[0].worldY + st.wheels[2].worldY) * 0.5;
  const rightAvg = (st.wheels[1].worldY + st.wheels[3].worldY) * 0.5;

  const accelPitch = isBraking ? 0.055 : -clampedThr * 0.032;
  const targetPitch =
    Math.atan2(rearAvg - frontAvg, Math.max(1, cfg.wheelBase || 2.5)) + accelPitch;
  // Moto inclina hacia adentro de la curva (+); Auto balancea suavemente hacia afuera (-)
  const leanFactor = isMoto ? 0.42 : -0.075;
  const targetRoll =
    Math.atan2(rightAvg - leftAvg, Math.max(0.6, cfg.trackWidth || 1.7)) +
    steerInput * (st.speedForward / maxSpd) * leanFactor;
  st.pitchRad += (targetPitch - st.pitchRad) * Math.min(1, safeDt * 12);
  st.rollRad += (targetRoll - st.rollRad) * Math.min(1, safeDt * 12);
}

/**
 * Flotación real por pontones sobre las olas del agua:
 * - Lancha rápida (4 pontones): rebota y escora ágilmente sobre las olas
 * - Bote mediano (6 pontones): estabilidad balanceada
 * - Barco grande (12 pontones): alta inercia, corta las olas suavemente
 */
export function stepBoatVehicle(
  st: Vehicle4WRuntimeState,
  cfg: Vehicle4WConfig,
  throttleInput: number,
  steerInput: number,
  dt: number,
  sampleWaterY: (x: number, z: number) => number | null
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  st.prevX = st.x;
  st.prevY = st.y;
  st.prevZ = st.z;

  const boatSize = cfg.boatSize ?? 'speedboat';
  const expectedCount = boatSize === 'ship' ? 12 : boatSize === 'medium' ? 6 : 4;
  if (st.pontoons.length !== expectedCount) {
    const offs = getBoatPontoonLocalOffsets(
      boatSize,
      cfg.trackWidth || (boatSize === 'ship' ? 4.8 : 2.4),
      cfg.wheelBase || (boatSize === 'ship' ? 12 : 5.2)
    );
    st.pontoons = offs.map((p) => ({
      offsetX: p.ox,
      offsetZ: p.oz,
      worldX: st.x + p.ox,
      worldY: st.y,
      worldZ: st.z + p.oz,
      waterY: st.y,
      submerged: 0,
    }));
  }

  const cosY = Math.cos(st.yawRad);
  const sinY = Math.sin(st.yawRad);
  const inertiaDamp = boatSize === 'ship' ? 0.35 : boatSize === 'medium' ? 0.65 : 1.0;

  let submergedSum = 0;
  let waterHits = 0;
  let frontWater = 0;
  let rearWater = 0;
  let leftWater = 0;
  let rightWater = 0;
  let frontCnt = 0;
  let rearCnt = 0;
  let leftCnt = 0;
  let rightCnt = 0;

  for (const p of st.pontoons) {
    const wx = st.x + p.offsetX * cosY + p.offsetZ * sinY;
    const wz = st.z - p.offsetX * sinY + p.offsetZ * cosY;
    const wY = sampleWaterY(wx, wz);
    p.worldX = wx;
    p.worldZ = wz;
    if (wY !== null) {
      waterHits++;
      p.waterY = wY;
      const depth = Math.max(0, Math.min(2.0, wY - (st.y - 0.35)));
      p.submerged = depth;
      submergedSum += depth;
      p.worldY = wY;
      if (p.offsetZ >= 0) {
        frontWater += wY;
        frontCnt++;
      } else {
        rearWater += wY;
        rearCnt++;
      }
      if (p.offsetX < 0) {
        leftWater += wY;
        leftCnt++;
      } else if (p.offsetX > 0) {
        rightWater += wY;
        rightCnt++;
      }
    } else {
      p.submerged = 0;
      p.waterY = st.y - 1;
      p.worldY = st.y;
    }
  }

  const inWater = waterHits > 0;
  const maxSpd = Math.max(4, cfg.maxSpeed || (boatSize === 'ship' ? 14 : 24));
  const accel = (cfg.maxTorque || 20) * inertiaDamp * Math.max(-1, Math.min(1, throttleInput));
  if (inWater && Math.abs(throttleInput) > 0.02) {
    st.speedForward += accel * safeDt;
  } else {
    st.speedForward *= Math.max(0, 1 - (inWater ? 1.45 : 0.4) * safeDt);
  }
  st.speedForward = Math.max(-maxSpd * 0.4, Math.min(maxSpd, st.speedForward));

  if (inWater && Math.abs(steerInput) > 0.02) {
    const turnScale = boatSize === 'ship' ? 0.55 : boatSize === 'medium' ? 0.9 : 1.35;
    st.yawRad -= steerInput * turnScale * (0.45 + 0.55 * (Math.abs(st.speedForward) / maxSpd)) * safeDt;
  }

  const fwdX = Math.sin(st.yawRad);
  const fwdZ = Math.cos(st.yawRad);
  st.vx = fwdX * st.speedForward;
  st.vz = fwdZ * st.speedForward;
  st.x += st.vx * safeDt;
  st.z += st.vz * safeDt;

  const avgSubmerged = waterHits > 0 ? submergedSum / st.pontoons.length : 0;
  const buoyancyLift = avgSubmerged * (cfg.suspensionStiffness || 32);
  const waterDragY = inWater ? st.vy * (cfg.suspensionDamping || 4.2) : 0;
  st.vy += (buoyancyLift - 12 - waterDragY) * safeDt;
  st.y += st.vy * safeDt;

  if (inWater) {
    const avgW =
      st.pontoons.reduce((acc, p) => acc + p.waterY, 0) / Math.max(1, st.pontoons.length);
    if (st.y < avgW - 0.65) {
      st.y = avgW - 0.65;
      if (st.vy < 0) st.vy = 0;
    }
    const fY = frontCnt > 0 ? frontWater / frontCnt : avgW;
    const rY = rearCnt > 0 ? rearWater / rearCnt : avgW;
    const lY = leftCnt > 0 ? leftWater / leftCnt : avgW;
    const riY = rightCnt > 0 ? rightWater / rightCnt : avgW;
    const targetPitch =
      Math.atan2(rY - fY, Math.max(1.5, cfg.wheelBase || 5)) * inertiaDamp - throttleInput * 0.06 * inertiaDamp;
    const targetRoll =
      Math.atan2(riY - lY, Math.max(1.2, cfg.trackWidth || 2.4)) * inertiaDamp +
      steerInput * (st.speedForward / maxSpd) * 0.22 * inertiaDamp;
    st.pitchRad += (targetPitch - st.pitchRad) * Math.min(1, safeDt * (6 * inertiaDamp + 1.5));
    st.rollRad += (targetRoll - st.rollRad) * Math.min(1, safeDt * (6 * inertiaDamp + 1.5));
  }

  st.propellerSpinRad += (6 + Math.abs(st.speedForward) * 2.2) * safeDt;
}

/**
 * Aerodinámica para Aviones ('fighter' ágil 360° vs 'airliner' suave y nivelado automático)
 * con tren de aterrizaje que rueda en pista antes de despegar.
 */
export function stepPlaneVehicle(
  st: Vehicle4WRuntimeState,
  cfg: Vehicle4WConfig,
  throttleInput: number, // W/S o Space/Shift empuje
  pitchInput: number, // arriba/abajo cabeceo
  rollInput: number, // A/D alabeo
  yawInput: number, // Q/E guiñada
  dt: number,
  sampleGroundY: (x: number, z: number) => number
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  st.prevX = st.x;
  st.prevY = st.y;
  st.prevZ = st.z;

  const isFighter = (cfg.planeStyle ?? 'fighter') === 'fighter';
  const maxSpd = Math.max(12, cfg.maxSpeed || (isFighter ? 56 : 38));
  const thrust = (cfg.maxTorque || (isFighter ? 28 : 16)) * Math.max(-0.25, Math.min(1, throttleInput));
  if (Math.abs(throttleInput) > 0.02) {
    st.speedForward += thrust * safeDt;
  } else {
    st.speedForward *= Math.max(0, 1 - 0.18 * safeDt);
  }
  st.speedForward = Math.max(0, Math.min(maxSpd, st.speedForward));

  const pitchRate = isFighter ? 1.85 : 0.72;
  const rollRate = isFighter ? 2.8 : 0.95;
  const yawRate = isFighter ? 1.25 : 0.55;

  st.pitchRad += pitchInput * pitchRate * safeDt;
  st.pitchRad = Math.max(-1.2, Math.min(1.2, st.pitchRad));
  if (!isFighter && Math.abs(pitchInput) < 0.05) {
    st.pitchRad *= Math.max(0, 1 - 1.6 * safeDt);
  }

  st.rollRad += rollInput * rollRate * safeDt;
  if (!isFighter) {
    // Avión de pasajeros limita inclinación a ±32° y se autonivela al soltar controles
    const maxAirlinerRoll = (32 * Math.PI) / 180;
    st.rollRad = Math.max(-maxAirlinerRoll, Math.min(maxAirlinerRoll, st.rollRad));
    if (Math.abs(rollInput) < 0.05) {
      st.rollRad *= Math.max(0, 1 - 2.4 * safeDt);
    }
  }

  // Viraje acoplado al alabeo (banked turn) + guiñada directa
  st.yawRad -= (yawInput * yawRate + Math.sin(st.rollRad) * (isFighter ? 1.35 : 0.65)) * safeDt;

  const cosP = Math.cos(st.pitchRad);
  const sinP = Math.sin(st.pitchRad);
  const sinY = Math.sin(st.yawRad);
  const cosY = Math.cos(st.yawRad);

  st.vx = sinY * cosP * st.speedForward;
  st.vz = cosY * cosP * st.speedForward;
  const liftRatio = Math.min(1.35, (st.speedForward / Math.max(8, maxSpd * 0.38)) * (cfg.liftFactor ?? 1.0));
  const verticalLift = (liftRatio - 1.0) * 9.5 + sinP * st.speedForward;
  st.vy += (verticalLift - st.vy * 1.4) * Math.min(1, safeDt * 4);

  st.x += st.vx * safeDt;
  st.y += st.vy * safeDt;
  st.z += st.vz * safeDt;

  // Ruedas / Tren de aterrizaje sobre pista/terreno
  const gY = sampleGroundY(st.x, st.z);
  const gearClearance = cfg.hasLandingGear !== false ? 1.0 : 0.55;
  if (st.y < gY + gearClearance) {
    st.y = gY + gearClearance;
    if (st.vy < 0) st.vy = 0;
    if (st.pitchRad < 0) st.pitchRad *= 0.7;
    st.rollRad *= 0.8;
    // Fricción de rodadura suave
    st.speedForward *= Math.max(0, 1 - 0.35 * safeDt);
  }

  for (let i = 0; i < 4; i++) {
    const w = st.wheels[i];
    w.worldX = st.x + w.offsetX * cosY + w.offsetZ * sinY;
    w.worldZ = st.z - w.offsetX * sinY + w.offsetZ * cosY;
    w.worldY = st.y - gearClearance + (cfg.wheelRadius || 0.35);
    w.grounded = st.y <= gY + gearClearance + 0.15;
    w.spinRad += (st.speedForward / Math.max(0.2, cfg.wheelRadius || 0.35)) * safeDt;
  }

  st.propellerSpinRad += (10 + st.speedForward * 1.8) * safeDt;
}

/**
 * Nave Espacial 6DOF sin gravedad global (empuje en 3 ejes + rotación libre).
 */
export function stepSpaceshipVehicle(
  st: Vehicle4WRuntimeState,
  cfg: Vehicle4WConfig,
  forwardInput: number, // -1..1
  strafeInput: number, // -1..1
  ascendInput: number, // -1..1
  yawInput: number, // -1..1
  pitchInput: number, // -1..1
  rollInput: number, // -1..1
  dt: number
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  st.prevX = st.x;
  st.prevY = st.y;
  st.prevZ = st.z;

  st.yawRad -= yawInput * 1.15 * safeDt;
  st.pitchRad = Math.max(-1.45, Math.min(1.45, st.pitchRad + pitchInput * 1.0 * safeDt));
  st.rollRad += rollInput * 1.4 * safeDt;

  const sinY = Math.sin(st.yawRad);
  const cosY = Math.cos(st.yawRad);
  const rightX = cosY;
  const rightZ = -sinY;

  const thrust = cfg.maxTorque || 22;
  const maxSpd = Math.max(6, cfg.maxSpeed || 36);

  st.vx += (sinY * forwardInput + rightX * strafeInput) * thrust * safeDt;
  st.vz += (cosY * forwardInput + rightZ * strafeInput) * thrust * safeDt;
  st.vy += ascendInput * thrust * safeDt;

  // Amortiguación inercial espacial suave (estabilizadores RCS)
  const damp = Math.max(0, 1 - 1.35 * safeDt);
  if (Math.abs(forwardInput) < 0.02 && Math.abs(strafeInput) < 0.02) {
    st.vx *= damp;
    st.vz *= damp;
  }
  if (Math.abs(ascendInput) < 0.02) {
    st.vy *= damp;
  }

  const spd = Math.hypot(st.vx, st.vy, st.vz);
  if (spd > maxSpd) {
    const k = maxSpd / spd;
    st.vx *= k;
    st.vy *= k;
    st.vz *= k;
  }
  st.speedForward = st.vx * sinY + st.vz * cosY;

  st.x += st.vx * safeDt;
  st.y += st.vy * safeDt;
  st.z += st.vz * safeDt;
  st.propellerSpinRad += (6 + spd * 0.8) * safeDt;
}

/**
 * Zona de Gravedad Local para naves espaciales grandes:
 * si un jugador está dentro del volumen interior, hereda el desplazamiento de la nave
 * y mantiene sus pies firmes en la cubierta interior mientras la nave vuela en 6DOF.
 */
export function applyLocalGravityZone(
  shipState: Vehicle4WRuntimeState,
  localBox: { enabled: boolean; sx: number; sy: number; sz: number } | undefined,
  actorPos: { x: number; y: number; z: number },
  actorHalfY: number
): { inside: boolean; nextX: number; nextY: number; nextZ: number; floorY: number } {
  if (!localBox?.enabled) {
    return { inside: false, nextX: actorPos.x, nextY: actorPos.y, nextZ: actorPos.z, floorY: 0 };
  }
  const dxShip = shipState.x - shipState.prevX;
  const dyShip = shipState.y - shipState.prevY;
  const dzShip = shipState.z - shipState.prevZ;

  // Comprobar en coordenadas locales del casco (orientado por yawRad)
  const cosY = Math.cos(-shipState.yawRad);
  const sinY = Math.sin(-shipState.yawRad);
  const relX = actorPos.x - shipState.prevX;
  const relY = actorPos.y - shipState.prevY;
  const relZ = actorPos.z - shipState.prevZ;

  const lx = relX * cosY + relZ * sinY;
  const lz = -relX * sinY + relZ * cosY;

  const hx = Math.max(1, localBox.sx * 0.5);
  const hy = Math.max(1, localBox.sy * 0.5);
  const hz = Math.max(1, localBox.sz * 0.5);

  const inside = Math.abs(lx) <= hx && Math.abs(relY) <= hy && Math.abs(lz) <= hz;
  if (!inside) {
    return { inside: false, nextX: actorPos.x, nextY: actorPos.y, nextZ: actorPos.z, floorY: 0 };
  }

  const nextX = actorPos.x + dxShip;
  const nextZ = actorPos.z + dzShip;
  const floorY = shipState.y - hy + 0.15 + actorHalfY;
  const nextY = Math.max(floorY, actorPos.y + dyShip);
  return { inside: true, nextX, nextY, nextZ, floorY };
}

/**
 * Física realista para Helicópteros:
 * - Arranque progresivo del rotor principal (spool-up RPM)
 * - Colectivo vertical (Space sube, Shift baja) con auto-hover estable en el aire
 * - Cíclico: W/S inclina el morro hacia adelante/atrás para acelerar o frenar
 * - Viraje bancado: A/D alabea lateralmente y gira con rotor de cola + Q/R guiñada fina
 * - Patines de aterrizaje con nivelación automática al tocar suelo o pista
 */
export function stepHelicopterVehicle(
  st: Vehicle4WRuntimeState,
  cfg: Vehicle4WConfig,
  pitchThrottleIn: number, // W/S (+1 adelante, -1 atrás/freno)
  rollTurnIn: number, // A/D (-1 izq, +1 der)
  collectiveIn: number, // Space (+1 subir), Shift (-1 bajar)
  yawIn: number, // Q (-1) o guiñada extra
  dt: number,
  sampleGroundY: (x: number, z: number) => number,
  engineActive = true
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  st.prevX = st.x;
  st.prevY = st.y;
  st.prevZ = st.z;

  const skidClearance = Math.max(0.65, cfg.suspensionRestLen || 0.95);
  const gY = sampleGroundY(st.x, st.z);
  const airborne = st.y > gY + skidClearance + 0.18;

  // Spool-up del rotor: acelera rápido al pedir colectivo o movimiento; desacelera suave en tierra
  let rpm = st.rotorRpm ?? 0;
  const wantsPower =
    engineActive &&
    (collectiveIn > 0.05 ||
      airborne ||
      Math.abs(pitchThrottleIn) > 0.05 ||
      Math.abs(rollTurnIn) > 0.05);
  const targetRpm = !engineActive
    ? 0
    : collectiveIn > 0.05
      ? 1.0
      : airborne
        ? 0.88
        : wantsPower
          ? 0.72
          : 0.15;
  const spoolRate = targetRpm > rpm ? 1.35 : 0.45;
  rpm += (targetRpm - rpm) * Math.min(1, safeDt * spoolRate);
  rpm = Math.max(0, Math.min(1.05, rpm));
  st.rotorRpm = rpm;

  const maxSpd = Math.max(8, cfg.maxSpeed || 28);
  const cyclicPower = Math.max(8, cfg.maxTorque || 18);

  if (airborne || rpm >= 0.48) {
    // Cabeceo cíclico (W inclina morro hacia abajo -> +pitchRad porque +Z es adelante y +rx baja nariz)
    const targetPitch = Math.max(-0.44, Math.min(0.44, pitchThrottleIn * 0.38));
    st.pitchRad += (targetPitch - st.pitchRad) * Math.min(1, safeDt * 4.5);

    // Alabeo y viraje bancado al doblar
    const targetRoll = Math.max(-0.5, Math.min(0.5, rollTurnIn * 0.42));
    st.rollRad += (targetRoll - st.rollRad) * Math.min(1, safeDt * 4.8);

    // Giro de cola: A/D combinan alabeo con viraje progresivo + guiñada directa
    const turnRate = (rollTurnIn * 1.35 + yawIn * 1.45) * (airborne ? 1.0 : 0.45);
    st.yawRad -= turnRate * safeDt;
  } else {
    // En tierra con bajas RPM: nivelación firme sobre patines
    st.pitchRad *= Math.max(0, 1 - 6 * safeDt);
    st.rollRad *= Math.max(0, 1 - 6 * safeDt);
  }

  const sinY = Math.sin(st.yawRad);
  const cosY = Math.cos(st.yawRad);
  const rightX = cosY;
  const rightZ = -sinY;

  // Empuje horizontal proporcional al ángulo cíclico y RPM del rotor
  const liftAuth = Math.max(0, Math.min(1, (rpm - 0.25) / 0.65));
  if (airborne || rpm >= 0.48) {
    const fwdAccel = (Math.sin(st.pitchRad) * cyclicPower * 1.65 + pitchThrottleIn * cyclicPower * 0.45) * liftAuth;
    const latAccel = Math.sin(st.rollRad) * cyclicPower * 0.45 * liftAuth;
    st.vx += (sinY * fwdAccel + rightX * latAccel) * safeDt;
    st.vz += (cosY * fwdAccel + rightZ * latAccel) * safeDt;
  }

  // Resistencia aérea suave para frenar naturalmente al nivelar el cíclico
  const airDrag = airborne ? 1.15 : 4.2;
  st.vx *= Math.max(0, 1 - airDrag * safeDt);
  st.vz *= Math.max(0, 1 - airDrag * safeDt);

  const horizSpd = Math.hypot(st.vx, st.vz);
  if (horizSpd > maxSpd) {
    const scale = maxSpd / horizSpd;
    st.vx *= scale;
    st.vz *= scale;
  }

  // Sustentación vertical y colectivo (auto-hover cuando RPM >= 0.55)
  const gravity = 15.5;
  const hoverThrust = rpm >= 0.52 ? gravity * Math.min(1.02, (rpm - 0.15) / 0.72) : gravity * rpm * 0.6;
  const collectiveForce = collectiveIn * 18.5 * Math.max(0.35, liftAuth);
  const netVertAcc = hoverThrust + collectiveForce - gravity - st.vy * (airborne ? 2.4 : 4.0);
  st.vy += netVertAcc * safeDt;
  st.vy = Math.max(-16, Math.min(16, st.vy));

  st.x += st.vx * safeDt;
  st.y += st.vy * safeDt;
  st.z += st.vz * safeDt;

  // Aterrizaje / contacto de patines con el terreno
  const nextGY = sampleGroundY(st.x, st.z);
  const landed = st.y <= nextGY + skidClearance;
  if (landed) {
    st.y = nextGY + skidClearance;
    if (st.vy < 0) st.vy = 0;
    st.pitchRad *= Math.max(0, 1 - 7.5 * safeDt);
    st.rollRad *= Math.max(0, 1 - 7.5 * safeDt);
    st.vx *= Math.max(0, 1 - 5.5 * safeDt);
    st.vz *= Math.max(0, 1 - 5.5 * safeDt);
  }

  st.speedForward = st.vx * sinY + st.vz * cosY;
  st.propellerSpinRad += (1.2 + rpm * 30) * safeDt;

  for (let i = 0; i < 4; i++) {
    const w = st.wheels[i];
    w.worldX = st.x + w.offsetX * cosY + w.offsetZ * sinY;
    w.worldZ = st.z - w.offsetX * sinY + w.offsetZ * cosY;
    w.worldY = st.y - skidClearance;
    w.grounded = landed;
  }
}

/**
 * Física ágil de Caballo / Montura Terrestre:
 * - Giro en el sitio + curvas cerradas al galopar
 * - Cadencia vertical rítmica de trote/galope sincronizada con la velocidad
 * - Salto con Space y adaptación suave a pendientes del terreno
 */
export function stepHorseVehicle(
  st: Vehicle4WRuntimeState,
  cfg: Vehicle4WConfig,
  throttleIn: number, // W/S
  steerIn: number, // A/D
  jumpPressed: boolean,
  dt: number,
  sampleGroundY: (x: number, z: number) => number
): void {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  st.prevX = st.x;
  st.prevY = st.y;
  st.prevZ = st.z;

  const hipHeight = Math.max(0.75, (cfg.wheelRadius || 0.45) + (cfg.suspensionRestLen || 0.65));
  const maxSpd = Math.max(6, cfg.maxSpeed || 17);
  const accel = Math.max(8, cfg.maxTorque || 20);
  const gNow = sampleGroundY(st.x, st.z);
  const grounded = st.y <= gNow + hipHeight + 0.14 && st.vy <= 0.6;

  // Giro ágil incluso quieto (caballo gira sobre sus cuartos traseros)
  const turnRate = ((cfg.maxSteerDeg || 36) * Math.PI) / 180 * 2.6;
  const speedTurnMod = Math.abs(st.speedForward) < 0.5 ? 1.0 : 0.78;
  st.yawRad -= Math.max(-1, Math.min(1, steerIn)) * turnRate * speedTurnMod * safeDt;
  st.steerAngleRad = Math.max(-0.6, Math.min(0.6, steerIn * 0.45));

  const thr = Math.max(-1, Math.min(1, throttleIn));
  if (thr > 0.02) {
    st.speedForward += accel * thr * (grounded ? 1.0 : 0.35) * safeDt;
  } else if (thr < -0.02) {
    st.speedForward += accel * 0.75 * thr * (grounded ? 1.0 : 0.35) * safeDt;
  } else if (grounded) {
    st.speedForward *= Math.max(0, 1 - 5.2 * safeDt);
    if (Math.abs(st.speedForward) < 0.08) st.speedForward = 0;
  }
  st.speedForward = Math.max(-maxSpd * 0.35, Math.min(maxSpd, st.speedForward));

  st.jumpCooldown = Math.max(0, (st.jumpCooldown ?? 0) - safeDt);
  if (jumpPressed && grounded && st.jumpCooldown <= 0) {
    st.vy = 9.4;
    st.jumpCooldown = 0.35;
  }

  const sinY = Math.sin(st.yawRad);
  const cosY = Math.cos(st.yawRad);
  st.vx = sinY * st.speedForward;
  st.vz = cosY * st.speedForward;
  st.vy -= 22 * safeDt;

  st.x += st.vx * safeDt;
  st.z += st.vz * safeDt;
  st.y += st.vy * safeDt;

  const gNext = sampleGroundY(st.x, st.z);
  const speedRatio = Math.min(1, Math.abs(st.speedForward) / maxSpd);
  let gallopBobY = 0;
  let gallopPitch = 0;
  if (st.y <= gNext + hipHeight) {
    st.stridePhase = (st.stridePhase ?? 0) + (2.5 + speedRatio * 9.5) * safeDt;
    if (speedRatio > 0.06) {
      gallopBobY = Math.abs(Math.sin(st.stridePhase)) * 0.14 * speedRatio;
      gallopPitch = Math.cos(st.stridePhase) * 0.055 * speedRatio;
    }
    st.y = gNext + hipHeight + gallopBobY;
    if (st.vy < 0) st.vy = 0;
  }

  // Adaptar al terreno delantero/trasero
  const probeDist = Math.max(0.8, (cfg.wheelBase || 2.1) * 0.5);
  const gFront = sampleGroundY(st.x + sinY * probeDist, st.z + cosY * probeDist);
  const gBack = sampleGroundY(st.x - sinY * probeDist, st.z - cosY * probeDist);
  const slopePitch = Math.atan2(gBack - gFront, probeDist * 2);
  const airPitch = !grounded ? Math.max(-0.35, Math.min(0.35, -st.vy * 0.03)) : 0;
  const targetPitch = slopePitch + gallopPitch + airPitch;
  const targetRoll = steerIn * speedRatio * 0.16;

  st.pitchRad += (targetPitch - st.pitchRad) * Math.min(1, safeDt * 10);
  st.rollRad += (targetRoll - st.rollRad) * Math.min(1, safeDt * 10);

  for (let i = 0; i < 4; i++) {
    const w = st.wheels[i];
    w.worldX = st.x + w.offsetX * cosY + w.offsetZ * sinY;
    w.worldZ = st.z - w.offsetX * sinY + w.offsetZ * cosY;
    w.worldY = gNext + 0.18;
    w.grounded = st.y <= gNext + hipHeight + gallopBobY + 0.16;
    w.spinRad = st.stridePhase ?? 0;
  }
}
