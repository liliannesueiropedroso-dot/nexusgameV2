import type {
  GameObjectData,
  SceneCameraConfig,
  StageResolution,
} from '../core/types';
import { getWorldTransform } from '../core/math';
import { buildObjectMap } from '../core/sceneGraph';
import type { BodyPhysicsState } from '../runtime/stepGameSimulation';

export interface WorldBounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  isExpanded: boolean;
}

export interface CameraViewportRect2D {
  x: number;
  y: number;
  width: number;
  height: number;
  zoom: number;
}

export function resolveWorldBounds2D(
  camCfg: SceneCameraConfig | undefined,
  stage: StageResolution
): WorldBounds2D {
  const safeStageW = Math.max(64, Number(stage.width) || 1280);
  const safeStageH = Math.max(64, Number(stage.height) || 720);
  const rawMinX = Number(camCfg?.worldMinX);
  const rawMinY = Number(camCfg?.worldMinY);
  const minX = Number.isFinite(rawMinX) ? Math.min(0, rawMinX) : 0;
  const minY = Number.isFinite(rawMinY) ? Math.min(0, rawMinY) : 0;
  const rawW = Number(camCfg?.worldWidth);
  const rawH = Number(camCfg?.worldHeight);
  const minRequiredW = safeStageW + Math.abs(minX);
  const minRequiredH = safeStageH + Math.abs(minY);
  const width = Number.isFinite(rawW) && rawW > 0 ? Math.max(minRequiredW, rawW) : minRequiredW;
  const height = Number.isFinite(rawH) && rawH > 0 ? Math.max(minRequiredH, rawH) : minRequiredH;
  const maxX = minX + width;
  const maxY = minY + height;
  const isExpanded = minX < 0 || minY < 0 || width > safeStageW || height > safeStageH;
  return { minX, minY, maxX, maxY, width, height, isExpanded };
}

export function resolveZoom2D(camCfg: SceneCameraConfig | undefined): number {
  const z = Number(camCfg?.zoom2d ?? camCfg?.zoom ?? 1);
  if (!Number.isFinite(z) || z <= 0) return 1;
  return Math.max(0.25, Math.min(4, z));
}

export function computeCameraViewportRect2D(
  camCfg: SceneCameraConfig | undefined,
  stage: StageResolution,
  objects: GameObjectData[]
): CameraViewportRect2D {
  const zoom = resolveZoom2D(camCfg);
  const viewW = Math.max(64, stage.width) / zoom;
  const viewH = Math.max(64, stage.height) / zoom;
  const offX = Number(camCfg?.offsetX ?? 0) || 0;
  const offY = Number(camCfg?.offsetY ?? 0) || 0;
  const bounds = resolveWorldBounds2D(camCfg, stage);

  let x = offX;
  let y = offY;

  const mode = camCfg?.mode2d ?? (camCfg?.followObjectId ? 'follow_smooth' : 'fixed');
  if (mode !== 'fixed' && camCfg?.followObjectId) {
    const objMap = buildObjectMap(objects);
    const target = objMap.get(camCfg.followObjectId);
    if (target) {
      const wt = target.parentId ? getWorldTransform(target, objMap) : target.transform;
      if (mode === 'room_snap') {
        const relX = wt.x - bounds.minX;
        const relY = wt.y - bounds.minY;
        x = bounds.minX + Math.floor(relX / viewW) * viewW + offX;
        y = bounds.minY + Math.floor(relY / viewH) * viewH + offY;
      } else {
        x = wt.x - viewW * 0.5 + offX;
        y = wt.y - viewH * 0.5 + offY;
      }
    }
  }

  if (camCfg?.clampToBounds) {
    const maxCamX = Math.max(bounds.minX, bounds.maxX - viewW);
    const maxCamY = Math.max(bounds.minY, bounds.maxY - viewH);
    x = Math.max(bounds.minX, Math.min(maxCamX, x));
    y = Math.max(bounds.minY, Math.min(maxCamY, y));
  }

  return { x, y, width: viewW, height: viewH, zoom };
}

export interface StepSmartCamera2DParams {
  camCfg: SceneCameraConfig | undefined;
  stage: StageResolution;
  objects: GameObjectData[];
  bodies?: Map<string, BodyPhysicsState>;
  cameraPos: { x: number; y: number };
  cameraFollowOverrideId?: string | null;
}

export interface StepSmartCamera2DResult {
  nextX: number;
  nextY: number;
  zoom: number;
  deltaX: number;
  deltaY: number;
}

export function stepSmartCamera2D(params: StepSmartCamera2DParams): StepSmartCamera2DResult {
  const { camCfg, stage, objects, bodies, cameraPos, cameraFollowOverrideId } = params;
  const objMap = buildObjectMap(objects);
  const zoom = resolveZoom2D(camCfg);
  const viewW = Math.max(64, stage.width) / zoom;
  const viewH = Math.max(64, stage.height) / zoom;
  const bounds = resolveWorldBounds2D(camCfg, stage);

  const followObj =
    (cameraFollowOverrideId ? objMap.get(cameraFollowOverrideId) : null) ??
    (camCfg?.followObjectId
      ? objMap.get(camCfg.followObjectId)
      : objects.find(
          (o) => o.visible && o.components.some((c) => c.enabled && c.type === 'juice.camera_follow')
        ));

  const followComp = followObj?.components.find(
    (c) => c.enabled && c.type === 'juice.camera_follow'
  );
  const mode =
    camCfg?.mode2d ?? (followObj ? 'follow_smooth' : 'fixed');

  const offX = Number(camCfg?.offsetX ?? 0) || 0;
  const offY = Number(camCfg?.offsetY ?? 0) || 0;
  const lerp = Math.max(
    0.02,
    Math.min(1, Number(followComp?.config.lerp ?? camCfg?.lerp ?? 0.14))
  );

  const prevX = cameraPos.x;
  const prevY = cameraPos.y;
  let nextX = prevX;
  let nextY = prevY;

  if (!followObj || mode === 'fixed') {
    nextX += (offX - nextX) * Math.min(1, Math.max(0.18, lerp));
    nextY += (offY - nextY) * Math.min(1, Math.max(0.18, lerp));
  } else {
    const followW = followObj.parentId
      ? getWorldTransform(followObj, objMap)
      : followObj.transform;
    const body = bodies?.get(followObj.id);
    const vx = body?.vx ?? 0;
    const vy = body?.vy ?? 0;

    let leadX = 0;
    let leadY = 0;
    if (mode === 'follow_side') {
      const lookX = Number(camCfg?.lookAheadX ?? 110) || 0;
      const lookY = Number(camCfg?.lookAheadY ?? 24) || 0;
      const dirX =
        Math.abs(vx) > 12 ? Math.sign(vx) : followObj.sprite?.flipX ? -1 : 1;
      const dirY = Math.abs(vy) > 35 ? Math.sign(vy) : 0;
      leadX = dirX * lookX * Math.min(1, Math.max(0.35, Math.abs(vx) / 220));
      leadY = dirY * lookY;
    } else if (mode === 'follow_isometric') {
      const lookX = Number(camCfg?.lookAheadX ?? 45) || 0;
      const lookY = Number(camCfg?.lookAheadY ?? 30) || 0;
      leadX = Math.abs(vx) > 8 ? Math.sign(vx) * lookX * Math.min(1, Math.abs(vx) / 220) : 0;
      leadY = Math.abs(vy) > 8 ? Math.sign(vy) * lookY * Math.min(1, Math.abs(vy) / 220) : 0;
    }

    let targetCamX = nextX;
    let targetCamY = nextY;

    if (mode === 'room_snap') {
      const relX = followW.x - bounds.minX;
      const relY = followW.y - bounds.minY;
      targetCamX = bounds.minX + Math.floor(relX / viewW) * viewW + offX;
      targetCamY = bounds.minY + Math.floor(relY / viewH) * viewH + offY;
    } else {
      const desiredX = followW.x + leadX + offX - viewW * 0.5;
      const desiredY = followW.y + leadY + offY - viewH * 0.5;
      const useDeadzone =
        mode === 'deadzone' ||
        mode === 'follow_side' ||
        (Number(camCfg?.deadzoneW ?? 0) > 0 || Number(camCfg?.deadzoneH ?? 0) > 0);
      const dzW = useDeadzone ? Math.max(0, Number(camCfg?.deadzoneW ?? (mode === 'deadzone' ? 90 : 0))) * 0.5 : 0;
      const dzH = useDeadzone ? Math.max(0, Number(camCfg?.deadzoneH ?? (mode === 'deadzone' ? 60 : 0))) * 0.5 : 0;

      if (Math.abs(desiredX - targetCamX) > dzW) {
        targetCamX = desiredX - Math.sign(desiredX - targetCamX) * dzW;
      }
      if (Math.abs(desiredY - targetCamY) > dzH) {
        targetCamY = desiredY - Math.sign(desiredY - targetCamY) * dzH;
      }
    }

    const effectiveLerpY =
      mode === 'follow_side' ? Math.max(0.03, lerp * 0.72) : lerp;
    nextX += (targetCamX - nextX) * lerp;
    nextY += (targetCamY - nextY) * effectiveLerpY;
  }

  const clampBounds = followComp
    ? Boolean(followComp.config.clampToBounds ?? camCfg?.clampToBounds)
    : Boolean(camCfg?.clampToBounds);
  if (clampBounds) {
    const maxCamX = Math.max(bounds.minX, bounds.maxX - viewW);
    const maxCamY = Math.max(bounds.minY, bounds.maxY - viewH);
    nextX = Math.max(bounds.minX, Math.min(maxCamX, nextX));
    nextY = Math.max(bounds.minY, Math.min(maxCamY, nextY));
  }

  return {
    nextX,
    nextY,
    zoom,
    deltaX: nextX - prevX,
    deltaY: nextY - prevY,
  };
}
