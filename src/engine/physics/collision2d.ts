import { getWorldTransform } from '../core/math';
import type {
  Collider2D,
  CollisionLayer,
  GameObjectData,
  Vector2,
} from '../core/types';

export interface WorldColliderBox {
  kind: 'box';
  objectId: string;
  colliderId: string;
  isSensor: boolean;
  isSmartPart?: boolean;
  oneWay?: boolean;
  layer: CollisionLayer;
  mask?: CollisionLayer[];
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

export interface WorldColliderCircle {
  kind: 'circle';
  objectId: string;
  colliderId: string;
  isSensor: boolean;
  isSmartPart?: boolean;
  oneWay?: boolean;
  layer: CollisionLayer;
  mask?: CollisionLayer[];
  cx: number;
  cy: number;
  radius: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface WorldColliderPolygon {
  kind: 'polygon';
  objectId: string;
  colliderId: string;
  isSensor: boolean;
  isSmartPart?: boolean;
  oneWay?: boolean;
  layer: CollisionLayer;
  mask?: CollisionLayer[];
  points: Vector2[];
  cx: number;
  cy: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type WorldCollider = WorldColliderBox | WorldColliderCircle | WorldColliderPolygon;

const DEFAULT_LAYER_MATRIX: Record<CollisionLayer, CollisionLayer[]> = {
  Default: ['Default', 'Player', 'Enemy', 'World', 'Ground', 'Projectile', 'Collectible', 'Sensor'],
  Player: ['Default', 'Enemy', 'World', 'Ground', 'Projectile', 'Collectible', 'Sensor'],
  Enemy: ['Default', 'Player', 'World', 'Ground', 'Projectile', 'Sensor'],
  World: ['Default', 'Player', 'Enemy', 'Projectile'],
  Ground: ['Default', 'Player', 'Enemy', 'Projectile'],
  Projectile: ['Default', 'Player', 'Enemy', 'World', 'Ground', 'Sensor'],
  Collectible: ['Default', 'Player'],
  Sensor: ['Default', 'Player', 'Enemy', 'Projectile'],
  UI: [],
};

export function canLayersCollide(
  layerA: CollisionLayer,
  layerB: CollisionLayer,
  maskA?: CollisionLayer[],
  maskB?: CollisionLayer[]
): boolean {
  if (layerA === 'UI' || layerB === 'UI') return false;
  const allowA = maskA && maskA.length > 0 ? maskA.includes(layerB) : DEFAULT_LAYER_MATRIX[layerA]?.includes(layerB) ?? true;
  const allowB = maskB && maskB.length > 0 ? maskB.includes(layerA) : DEFAULT_LAYER_MATRIX[layerB]?.includes(layerA) ?? true;
  return allowA && allowB;
}

export function inferDefaultLayer(obj: GameObjectData): CollisionLayer {
  if (obj.layer) return obj.layer;
  if (
    obj.type === 'ui_button' ||
    obj.type === 'ui_panel' ||
    obj.type === 'ui_progress_bar' ||
    obj.type === 'ui_leaderboard' ||
    obj.type === 'ui_widget'
  ) {
    return 'UI';
  }
  const types = new Set(obj.components.filter((c) => c.enabled).map((c) => c.type));
  if (
    types.has('player_platformer') ||
    types.has('player_topdown') ||
    types.has('click_to_move') ||
    types.has('movement.platformer_pro') ||
    types.has('movement.topdown_8dir') ||
    types.has('movement.vehicle_drift')
  ) {
    return 'Player';
  }
  if (types.has('chase_player') || types.has('ai.enemy_chaser') || types.has('patrol') || types.has('waypoints')) return 'Enemy';
  if (types.has('collectible') || types.has('arcade.collectible_magnet_target')) return 'Collectible';
  if (types.has('projectile')) return 'Projectile';
  if (types.has('solid')) return obj.type === 'tilemap' ? 'Ground' : 'World';
  return 'Default';
}

/**
 * Determina si un objeto debe actuar como sólido bloqueante en 2D.
 * Además de 'solid' o rigidbody 'static', cualquier objeto de escenario (no móvil/dinámico)
 * al que el usuario haya añadido Colisionadores 2D no-sensor bloquea el paso automáticamente.
 */
export function shouldObjectActAsSolid2D(obj: GameObjectData): boolean {
  const comps = obj.components ?? [];
  const hasSolid = comps.some((c) => c.enabled && c.type === 'solid');
  const isStatic = obj.rigidbody?.bodyType === 'static';
  if (hasSolid || isStatic) return true;
  const hasExplicitNonSensor = Boolean(obj.colliders && obj.colliders.some((c) => c.enabled !== false && !c.isSensor));
  if (!hasExplicitNonSensor) return false;
  if (obj.rigidbody?.bodyType === 'dynamic') return false;
  const isDynamicEntity = comps.some(
    (c) =>
      c.enabled &&
      (c.type === 'player_platformer' ||
        c.type === 'player_topdown' ||
        c.type === 'click_to_move' ||
        c.type === 'movement.platformer_pro' ||
        c.type === 'movement.topdown_8dir' ||
        c.type === 'movement.vehicle_drift' ||
        c.type === 'chase_player' ||
        c.type === 'ai.enemy_chaser' ||
        c.type === 'projectile' ||
        c.type === 'collectible' ||
        c.type === 'arcade.collectible_magnet_target' ||
        c.type === 'goal_portal' ||
        c.type === 'checkpoint')
  );
  return !isDynamicEntity;
}

export function getObjectBoundingAABB(
  obj: GameObjectData,
  objectMap?: Map<string, GameObjectData>
): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const wt = objectMap && obj.parentId ? getWorldTransform(obj, objectMap) : obj.transform;
  const w = Math.abs(obj.transform.width * wt.scaleX);
  const h = Math.abs(obj.transform.height * wt.scaleY);
  const left = wt.x - w * obj.transform.anchorX;
  const top = wt.y - h * obj.transform.anchorY;
  return { left, right: left + w, top, bottom: top + h };
}

function polygonSignedArea2(pts: Vector2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function isConvexPolygon2D(pts: Vector2[]): boolean {
  if (pts.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const c = pts[(i + 2) % pts.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-4) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return sign !== 0;
}

function pointInTri2D(p: Vector2, a: Vector2, b: Vector2, c: Vector2): boolean {
  const d1 = (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);
  const d2 = (p.x - c.x) * (b.y - c.y) - (b.x - c.x) * (p.y - c.y);
  const d3 = (p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y);
  const hasNeg = d1 < -1e-4 || d2 < -1e-4 || d3 < -1e-4;
  const hasPos = d1 > 1e-4 || d2 > 1e-4 || d3 > 1e-4;
  return !(hasNeg && hasPos);
}

/**
 * Descompone cualquier polígono simple (incluso cóncavo) en triángulos convexos por ear-clipping.
 */
export function decomposePolygonConvex2D(rawPts: Vector2[]): Vector2[][] {
  if (rawPts.length < 3) return [];
  const pts = rawPts.map((p) => ({ x: p.x, y: p.y }));
  if (polygonSignedArea2(pts) < 0) pts.reverse();
  if (pts.length === 3 || isConvexPolygon2D(pts)) return [pts];

  const tris: Vector2[][] = [];
  const work = pts.slice();
  let guard = 0;
  while (work.length > 3 && guard++ < 512) {
    let clipped = false;
    for (let i = 0; i < work.length; i++) {
      const prev = work[(i - 1 + work.length) % work.length];
      const curr = work[i];
      const next = work[(i + 1) % work.length];
      const cross = (curr.x - prev.x) * (next.y - prev.y) - (curr.y - prev.y) * (next.x - prev.x);
      if (cross <= 1e-4) continue;
      let containsOther = false;
      for (let j = 0; j < work.length; j++) {
        if (j === (i - 1 + work.length) % work.length || j === i || j === (i + 1) % work.length) continue;
        if (pointInTri2D(work[j], prev, curr, next)) {
          containsOther = true;
          break;
        }
      }
      if (!containsOther) {
        tris.push([prev, curr, next]);
        work.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (work.length === 3) tris.push(work);
  return tris.length > 0 ? tris : [pts];
}

export function localToWorldPolygonPoints2D(
  obj: GameObjectData,
  col: Collider2D,
  objectMap?: Map<string, GameObjectData>
): Vector2[] {
  const pts = col.points ?? [];
  if (pts.length === 0) return [];
  const wt = objectMap && obj.parentId ? getWorldTransform(obj, objectMap) : obj.transform;
  const flipX = obj.sprite?.flipX ? -1 : 1;
  const flipY = obj.sprite?.flipY ? -1 : 1;
  const rad = (wt.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const ox = col.offsetX || 0;
  const oy = col.offsetY || 0;
  return pts.map((p) => {
    const lx = (p.x + ox) * wt.scaleX * flipX;
    const ly = (p.y + oy) * wt.scaleY * flipY;
    return {
      x: wt.x + lx * cos - ly * sin,
      y: wt.y + lx * sin + ly * cos,
    };
  });
}

export function worldToLocalPolygonPoint2D(
  obj: GameObjectData,
  col: Collider2D,
  worldX: number,
  worldY: number,
  objectMap?: Map<string, GameObjectData>
): Vector2 {
  const wt = objectMap && obj.parentId ? getWorldTransform(obj, objectMap) : obj.transform;
  const flipX = obj.sprite?.flipX ? -1 : 1;
  const flipY = obj.sprite?.flipY ? -1 : 1;
  const rad = (wt.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = worldX - wt.x;
  const dy = worldY - wt.y;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  const denomX = wt.scaleX * flipX || 1;
  const denomY = wt.scaleY * flipY || 1;
  return {
    x: lx / denomX - (col.offsetX || 0),
    y: ly / denomY - (col.offsetY || 0),
  };
}

function makePolygonColliderBounds(
  objectId: string,
  colliderId: string,
  isSensor: boolean,
  layer: CollisionLayer,
  mask: CollisionLayer[] | undefined,
  pts: Vector2[]
): WorldColliderPolygon {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const p of pts) {
    if (p.x < left) left = p.x;
    if (p.x > right) right = p.x;
    if (p.y < top) top = p.y;
    if (p.y > bottom) bottom = p.y;
    sumX += p.x;
    sumY += p.y;
  }
  return {
    kind: 'polygon',
    objectId,
    colliderId,
    isSensor,
    layer,
    mask,
    points: pts,
    cx: sumX / Math.max(1, pts.length),
    cy: sumY / Math.max(1, pts.length),
    left,
    right,
    top,
    bottom,
  };
}

/**
 * Obtiene la lista de colliders en espacio de mundo para un objeto.
 * Soporta `box`, `circle`, `capsule`, `smart_alpha` y `polygon` (cerrado por puntos).
 */
export function getWorldColliders(
  obj: GameObjectData,
  objectMap?: Map<string, GameObjectData>
): WorldCollider[] {
  const wt = objectMap && obj.parentId ? getWorldTransform(obj, objectMap) : obj.transform;
  const sx = Math.abs(wt.scaleX);
  const sy = Math.abs(wt.scaleY);
  const baseLayer = inferDefaultLayer(obj);

  if (obj.colliders && obj.colliders.length > 0) {
    const out: WorldCollider[] = [];
    for (const col of obj.colliders) {
      if (col.enabled === false) continue;
      const cx = wt.x + col.offsetX * wt.scaleX;
      const cy = wt.y + col.offsetY * wt.scaleY;
      const layer = col.layer || baseLayer;
      if (col.shape === 'polygon' && col.points && col.points.length >= 3) {
        const worldPts = localToWorldPolygonPoints2D(obj, col, objectMap);
        const convexParts = decomposePolygonConvex2D(worldPts);
        convexParts.forEach((part, idx) => {
          out.push(
            makePolygonColliderBounds(
              obj.id,
              convexParts.length === 1 ? col.id : `${col.id}_p${idx}`,
              col.isSensor,
              layer,
              col.mask,
              part
            )
          );
        });
      } else if (col.shape === 'smart_alpha' && col.smartRects && col.smartRects.length > 0) {
        const w = Math.max(4, Math.abs(obj.transform.width * sx));
        const h = Math.max(4, Math.abs(obj.transform.height * sy));
        const baseLeft = wt.x - w * obj.transform.anchorX;
        const baseTop = wt.y - h * obj.transform.anchorY;
        const flipX = Boolean(obj.sprite?.flipX);
        const flipY = Boolean(obj.sprite?.flipY);
        col.smartRects.forEach((sr, idx) => {
          const rx = flipX ? Math.max(0, 1 - (sr.x + sr.w)) : sr.x;
          const ry = flipY ? Math.max(0, 1 - (sr.y + sr.h)) : sr.y;
          const rw = Math.max(2, sr.w * w);
          const rh = Math.max(2, sr.h * h);
          const left = baseLeft + rx * w;
          const top = baseTop + ry * h;
          out.push({
            kind: 'box',
            objectId: obj.id,
            colliderId: `${col.id}_sa${idx}`,
            isSensor: col.isSensor,
            isSmartPart: true,
            layer,
            mask: col.mask,
            left,
            right: left + rw,
            top,
            bottom: top + rh,
            cx: left + rw * 0.5,
            cy: top + rh * 0.5,
          });
        });
      } else if (col.shape === 'circle') {
        const r = Math.max(2, col.radius * Math.max(sx, sy));
        out.push({
          kind: 'circle',
          objectId: obj.id,
          colliderId: col.id,
          isSensor: col.isSensor,
          layer,
          mask: col.mask,
          cx,
          cy,
          radius: r,
          left: cx - r,
          right: cx + r,
          top: cy - r,
          bottom: cy + r,
        });
      } else if (col.shape === 'capsule') {
        const w = Math.max(4, col.width * sx);
        const h = Math.max(4, col.height * sy);
        if (h >= w) {
          const r = w * 0.5;
          const midH = Math.max(1, h - w);
          const topCy = cy - midH * 0.5;
          const botCy = cy + midH * 0.5;
          out.push({
            kind: 'circle',
            objectId: obj.id,
            colliderId: `${col.id}_top`,
            isSensor: col.isSensor,
            layer,
            mask: col.mask,
            cx,
            cy: topCy,
            radius: r,
            left: cx - r,
            right: cx + r,
            top: topCy - r,
            bottom: topCy + r,
          });
          out.push({
            kind: 'box',
            objectId: obj.id,
            colliderId: `${col.id}_mid`,
            isSensor: col.isSensor,
            layer,
            mask: col.mask,
            left: cx - r,
            right: cx + r,
            top: topCy,
            bottom: botCy,
            cx,
            cy,
          });
          out.push({
            kind: 'circle',
            objectId: obj.id,
            colliderId: `${col.id}_bot`,
            isSensor: col.isSensor,
            layer,
            mask: col.mask,
            cx,
            cy: botCy,
            radius: r,
            left: cx - r,
            right: cx + r,
            top: botCy - r,
            bottom: botCy + r,
          });
        } else {
          const r = h * 0.5;
          const midW = Math.max(1, w - h);
          const leftCx = cx - midW * 0.5;
          const rightCx = cx + midW * 0.5;
          out.push({
            kind: 'circle',
            objectId: obj.id,
            colliderId: `${col.id}_l`,
            isSensor: col.isSensor,
            layer,
            mask: col.mask,
            cx: leftCx,
            cy,
            radius: r,
            left: leftCx - r,
            right: leftCx + r,
            top: cy - r,
            bottom: cy + r,
          });
          out.push({
            kind: 'box',
            objectId: obj.id,
            colliderId: `${col.id}_mid`,
            isSensor: col.isSensor,
            layer,
            mask: col.mask,
            left: leftCx,
            right: rightCx,
            top: cy - r,
            bottom: cy + r,
            cx,
            cy,
          });
          out.push({
            kind: 'circle',
            objectId: obj.id,
            colliderId: `${col.id}_r`,
            isSensor: col.isSensor,
            layer,
            mask: col.mask,
            cx: rightCx,
            cy,
            radius: r,
            left: rightCx - r,
            right: rightCx + r,
            top: cy - r,
            bottom: cy + r,
          });
        }
      } else {
        const w = Math.max(2, col.width * sx);
        const h = Math.max(2, col.height * sy);
        const left = cx - w * 0.5;
        const top = cy - h * 0.5;
        out.push({
          kind: 'box',
          objectId: obj.id,
          colliderId: col.id,
          isSensor: col.isSensor,
          layer,
          mask: col.mask,
          left,
          right: left + w,
          top,
          bottom: top + h,
          cx,
          cy,
        });
      }
    }
    return out;
  }

  // Fallback automático compatible con objetos existentes
  const w = Math.max(2, Math.abs(obj.transform.width * sx));
  const h = Math.max(2, Math.abs(obj.transform.height * sy));
  const left = wt.x - w * obj.transform.anchorX;
  const top = wt.y - h * obj.transform.anchorY;
  const cx = left + w * 0.5;
  const cy = top + h * 0.5;
  const isSensor = obj.components.some(
    (c) => c.enabled && (c.type === 'collectible' || c.type === 'goal_portal' || c.type === 'checkpoint')
  );

  if (obj.type === 'circle') {
    const r = Math.max(2, Math.min(w, h) * 0.5);
    return [
      {
        kind: 'circle',
        objectId: obj.id,
        colliderId: 'auto',
        isSensor,
        layer: baseLayer,
        cx,
        cy,
        radius: r,
        left: cx - r,
        right: cx + r,
        top: cy - r,
        bottom: cy + r,
      },
    ];
  }

  return [
    {
      kind: 'box',
      objectId: obj.id,
      colliderId: 'auto',
      isSensor,
      layer: baseLayer,
      left,
      right: left + w,
      top,
      bottom: top + h,
      cx,
      cy,
    },
  ];
}

export function createDefaultColliderForObject(obj: GameObjectData, isSensor = false): Collider2D {
  const w = Math.max(8, Math.round(obj.transform.width));
  const h = Math.max(8, Math.round(obj.transform.height));
  return {
    id: `col_${Math.random().toString(36).slice(2, 8)}`,
    shape: obj.type === 'circle' ? 'circle' : 'box',
    enabled: true,
    isSensor,
    offsetX: (0.5 - obj.transform.anchorX) * w,
    offsetY: (0.5 - obj.transform.anchorY) * h,
    width: w,
    height: h,
    radius: Math.round(Math.min(w, h) * 0.5),
    layer: inferDefaultLayer(obj),
  };
}

export function createDefaultPolygonColliderForObject(obj: GameObjectData, isSensor = false): Collider2D {
  const w = Math.max(16, Math.round(obj.transform.width));
  const h = Math.max(16, Math.round(obj.transform.height));
  const left = -w * obj.transform.anchorX;
  const top = -h * obj.transform.anchorY;
  return {
    id: `col_${Math.random().toString(36).slice(2, 8)}`,
    shape: 'polygon',
    enabled: true,
    isSensor,
    offsetX: 0,
    offsetY: 0,
    width: w,
    height: h,
    radius: Math.round(Math.min(w, h) * 0.5),
    layer: inferDefaultLayer(obj),
    points: [
      { x: left, y: top },
      { x: left + w, y: top },
      { x: left + w, y: top + h },
      { x: left, y: top + h },
    ],
  };
}

function boxToPolyPoints(b: WorldColliderBox): Vector2[] {
  return [
    { x: b.left, y: b.top },
    { x: b.right, y: b.top },
    { x: b.right, y: b.bottom },
    { x: b.left, y: b.bottom },
  ];
}

function projectPolyOnAxis(pts: Vector2[], ax: number, ay: number): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i].x * ax + pts[i].y * ay;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return { min, max };
}

function satPolygonsMTV(ptsA: Vector2[], cxA: number, cyA: number, ptsB: Vector2[], cxB: number, cyB: number): Vector2 | null {
  let bestPen = Infinity;
  let bestNx = 0;
  let bestNy = 0;
  const testEdges = (pts: Vector2[]) => {
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const len = Math.hypot(ex, ey);
      if (len < 1e-6) continue;
      const ax = -ey / len;
      const ay = ex / len;
      const pA = projectPolyOnAxis(ptsA, ax, ay);
      const pB = projectPolyOnAxis(ptsB, ax, ay);
      const overlap = Math.min(pA.max, pB.max) - Math.max(pA.min, pB.min);
      if (overlap <= 0) return false;
      if (overlap < bestPen) {
        bestPen = overlap;
        bestNx = ax;
        bestNy = ay;
      }
    }
    return true;
  };
  if (!testEdges(ptsA) || !testEdges(ptsB) || !Number.isFinite(bestPen)) return null;
  const dirDot = (cxA - cxB) * bestNx + (cyA - cyB) * bestNy;
  if (dirDot < 0) {
    bestNx = -bestNx;
    bestNy = -bestNy;
  }
  return { x: bestNx * bestPen, y: bestNy * bestPen };
}

function satCirclePolyMTV(cx: number, cy: number, radius: number, pts: Vector2[], polyCx: number, polyCy: number): Vector2 | null {
  let bestPen = Infinity;
  let bestNx = 0;
  let bestNy = 0;

  const testAxis = (ax: number, ay: number): boolean => {
    const len = Math.hypot(ax, ay);
    if (len < 1e-6) return true;
    const nx = ax / len;
    const ny = ay / len;
    const pPoly = projectPolyOnAxis(pts, nx, ny);
    const cProj = cx * nx + cy * ny;
    const cMin = cProj - radius;
    const cMax = cProj + radius;
    const overlap = Math.min(cMax, pPoly.max) - Math.max(cMin, pPoly.min);
    if (overlap <= 0) return false;
    if (overlap < bestPen) {
      bestPen = overlap;
      bestNx = nx;
      bestNy = ny;
    }
    return true;
  };

  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    if (!testAxis(-(p2.y - p1.y), p2.x - p1.x)) return null;
  }

  let closestV = pts[0];
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - cx) ** 2 + (pts[i].y - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      closestV = pts[i];
    }
  }
  if (!testAxis(cx - closestV.x, cy - closestV.y)) return null;
  if (!Number.isFinite(bestPen)) return null;

  if ((cx - polyCx) * bestNx + (cy - polyCy) * bestNy < 0) {
    bestNx = -bestNx;
    bestNy = -bestNy;
  }
  return { x: bestNx * bestPen, y: bestNy * bestPen };
}

/**
 * Calcula el vector mínimo de traslación (MTV) para sacar `mover` de `solid`.
 * Soporta cualquier combinación de `box`, `circle` y `polygon`.
 */
export function computeWorldColliderMTV(mover: WorldCollider, solid: WorldCollider): Vector2 | null {
  if (mover.right <= solid.left || mover.left >= solid.right || mover.bottom <= solid.top || mover.top >= solid.bottom) {
    return null;
  }

  if (mover.kind === 'box' && solid.kind === 'box') {
    const penLeft = mover.right - solid.left;
    const penRight = solid.right - mover.left;
    const penTop = mover.bottom - solid.top;
    const penBottom = solid.bottom - mover.top;
    const minX = penLeft < penRight ? -penLeft : penRight;
    const minY = penTop < penBottom ? -penTop : penBottom;
    if (Math.abs(minX) <= Math.abs(minY)) return { x: minX, y: 0 };
    return { x: 0, y: minY };
  }

  if (mover.kind === 'circle' && solid.kind === 'circle') {
    const dx = mover.cx - solid.cx;
    const dy = mover.cy - solid.cy;
    const dist = Math.hypot(dx, dy);
    const rSum = mover.radius + solid.radius;
    if (dist >= rSum) return null;
    if (dist < 1e-5) return { x: 0, y: -rSum };
    const pen = rSum - dist;
    return { x: (dx / dist) * pen, y: (dy / dist) * pen };
  }

  if (mover.kind === 'circle' && solid.kind === 'box') {
    const clX = Math.max(solid.left, Math.min(mover.cx, solid.right));
    const clY = Math.max(solid.top, Math.min(mover.cy, solid.bottom));
    const dx = mover.cx - clX;
    const dy = mover.cy - clY;
    const dSq = dx * dx + dy * dy;
    if (dSq >= mover.radius * mover.radius) return null;
    if (dSq > 1e-6) {
      const d = Math.sqrt(dSq);
      const pen = mover.radius - d;
      return { x: (dx / d) * pen, y: (dy / d) * pen };
    }
    const penL = mover.cx - solid.left;
    const penR = solid.right - mover.cx;
    const penT = mover.cy - solid.top;
    const penB = solid.bottom - mover.cy;
    const mPen = Math.min(penL, penR, penT, penB);
    if (mPen === penL) return { x: -(penL + mover.radius), y: 0 };
    if (mPen === penR) return { x: penR + mover.radius, y: 0 };
    if (mPen === penT) return { x: 0, y: -(penT + mover.radius) };
    return { x: 0, y: penB + mover.radius };
  }

  if (mover.kind === 'box' && solid.kind === 'circle') {
    const inv = computeWorldColliderMTV(solid, mover);
    return inv ? { x: -inv.x, y: -inv.y } : null;
  }

  if (mover.kind === 'circle' && solid.kind === 'polygon') {
    return satCirclePolyMTV(mover.cx, mover.cy, mover.radius, solid.points, solid.cx, solid.cy);
  }

  if (mover.kind === 'polygon' && solid.kind === 'circle') {
    const inv = satCirclePolyMTV(solid.cx, solid.cy, solid.radius, mover.points, mover.cx, mover.cy);
    return inv ? { x: -inv.x, y: -inv.y } : null;
  }

  const ptsA = mover.kind === 'polygon' ? mover.points : boxToPolyPoints(mover as WorldColliderBox);
  const ptsB = solid.kind === 'polygon' ? solid.points : boxToPolyPoints(solid as WorldColliderBox);
  return satPolygonsMTV(ptsA, mover.cx, mover.cy, ptsB, solid.cx, solid.cy);
}

export function worldCollidersOverlap(a: WorldCollider, b: WorldCollider): boolean {
  if (!canLayersCollide(a.layer, b.layer, a.mask, b.mask)) return false;

  if (a.kind === 'box' && b.kind === 'box') {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  if (a.kind === 'circle' && b.kind === 'circle') {
    const dx = a.cx - b.cx;
    const dy = a.cy - b.cy;
    const rSum = a.radius + b.radius;
    return dx * dx + dy * dy < rSum * rSum;
  }

  if (a.kind === 'polygon' || b.kind === 'polygon') {
    return computeWorldColliderMTV(a, b) !== null;
  }

  const circle = a.kind === 'circle' ? a : (b as WorldColliderCircle);
  const box = a.kind === 'box' ? a : (b as WorldColliderBox);
  const closestX = Math.max(box.left, Math.min(circle.cx, box.right));
  const closestY = Math.max(box.top, Math.min(circle.cy, box.bottom));
  const dx = circle.cx - closestX;
  const dy = circle.cy - closestY;
  return dx * dx + dy * dy < circle.radius * circle.radius;
}

export function objectsOverlap(a: GameObjectData, b: GameObjectData): boolean {
  if (!a.visible || !b.visible) return false;
  const colsA = getWorldColliders(a);
  const colsB = getWorldColliders(b);
  for (const ca of colsA) {
    for (const cb of colsB) {
      if (worldCollidersOverlap(ca, cb)) return true;
    }
  }
  return false;
}
