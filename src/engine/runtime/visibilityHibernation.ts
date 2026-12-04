import type { GameObjectData } from '../core/types';

export interface VisibleLookupItem {
  id: string;
  visible: boolean;
  parentId?: string | null;
  source?: { parentId?: string | null };
}

export interface CameraPose3DLike {
  posX: number;
  posY: number;
  posZ: number;
  lookAtX: number;
  lookAtY: number;
  lookAtZ: number;
  fov: number;
}

/**
 * Determina si un objeto está efectivamente visible en tiempo de ejecución,
 * heredando el estado oculto de cualquier ancestro (`parentId`) con guardia contra ciclos.
 * Un objeto (o subárbol) oculto entra en hibernación automática de CPU y GPU.
 */
export function isObjectEffectivelyVisible<T extends VisibleLookupItem>(
  obj: T | undefined | null,
  byId: Map<string, T>
): boolean {
  if (!obj || !obj.visible) return false;
  let curParentId = obj.parentId !== undefined ? obj.parentId : obj.source?.parentId;
  if (!curParentId || curParentId === obj.id) return true;

  const seen = new Set<string>([obj.id]);
  let guard = 0;
  while (curParentId && guard < 16) {
    if (seen.has(curParentId)) break;
    seen.add(curParentId);
    const parent = byId.get(curParentId);
    if (!parent) break;
    if (!parent.visible) return false;
    curParentId = parent.parentId !== undefined ? parent.parentId : parent.source?.parentId;
    guard += 1;
  }
  return true;
}

/**
 * Calcula qué subsistemas deben suspenderse (consumo cero) cuando un objeto está oculto.
 */
export function getHibernationMask(effectivelyVisible: boolean): {
  hibernated: boolean;
  skipRender: boolean;
  skipPhysics: boolean;
  skipAi: boolean;
  skipScripts: boolean;
  skipAnimation: boolean;
  skipParticles: boolean;
  skipLights: boolean;
  skipAudioUpdates: boolean;
} {
  const hibernated = !effectivelyVisible;
  return {
    hibernated,
    skipRender: hibernated,
    skipPhysics: hibernated,
    skipAi: hibernated,
    skipScripts: hibernated,
    skipAnimation: hibernated,
    skipParticles: hibernated,
    skipLights: hibernated,
    skipAudioUpdates: hibernated,
  };
}

/**
 * Evalúa si un `<canvas>` WebGL debe redimensionarse o cambiar DPR,
 * evitando llamadas redundantes a `setSize` / `setPixelRatio` que borran el backbuffer.
 */
export function shouldResizeWebGLBuffer(
  prevWidth: number,
  prevHeight: number,
  prevDpr: number,
  nextWidth: number,
  nextHeight: number,
  nextDpr: number
): boolean {
  const wChanged = Math.round(prevWidth) !== Math.round(nextWidth);
  const hChanged = Math.round(prevHeight) !== Math.round(nextHeight);
  const dprChanged = Math.abs(prevDpr - nextDpr) >= 0.05;
  return wChanged || hChanged || dprChanged;
}

/**
 * Sanitiza la pose de cámara 3D para evitar `NaN`, `Infinity` o matrices degeneradas
 * (`camera.position === lookAt`) que causan parpadeos negros durante scripts o mecánicas.
 */
export function sanitizeCameraPose3D(
  pose: CameraPose3DLike,
  fallback: CameraPose3DLike = {
    posX: 0,
    posY: 6.5,
    posZ: 11,
    lookAtX: 0,
    lookAtY: 1,
    lookAtZ: 0,
    fov: 55,
  }
): CameraPose3DLike {
  const pick = (v: number, fb: number) => (Number.isFinite(v) ? v : fb);
  const posX = pick(pose.posX, fallback.posX);
  const posY = pick(pose.posY, fallback.posY);
  const posZ = pick(pose.posZ, fallback.posZ);
  let lookAtX = pick(pose.lookAtX, fallback.lookAtX);
  let lookAtY = pick(pose.lookAtY, fallback.lookAtY);
  let lookAtZ = pick(pose.lookAtZ, fallback.lookAtZ);
  const rawFov = pick(pose.fov, fallback.fov);
  const fov = Math.max(15, Math.min(130, rawFov));

  const dx = lookAtX - posX;
  const dy = lookAtY - posY;
  const dz = lookAtZ - posZ;
  if (Math.hypot(dx, dy, dz) < 0.025) {
    lookAtZ = posZ - 1;
  }

  return { posX, posY, posZ, lookAtX, lookAtY, lookAtZ, fov };
}

/**
 * Despierta de forma segura los campos de simulación de un objeto cuando pasa de oculto a visible.
 */
export function wakeObjectVisibilityState(obj: Pick<GameObjectData, 'visible'>): void {
  obj.visible = true;
}
