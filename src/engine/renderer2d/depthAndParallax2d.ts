import { getWorldTransform } from '../core/math';
import type { GameObjectData, ParallaxLayer2D } from '../core/types';

/**
 * Calcula un zIndex determinista para un objeto 2D respetando:
 * - Widgets UI (`ui_*`): siempre por encima del mundo (`1_000_000 + orderIdx`)
 * - Y-Sort activo (en el objeto o en la escena, excluyendo tilemap/light_2d salvo activación explícita):
 *   ordena por la coordenada Y inferior ("pies" del objeto) + `ySortOffset`
 * - Objetos estándar sin Y-Sort: preservan el orden de escena (`orderIdx`)
 */
export function computeYSortZIndex(
  obj: GameObjectData,
  objectMap: Map<string, GameObjectData>,
  sceneYSortEnabled: boolean | undefined,
  orderIdx: number
): number {
  if (obj.type.startsWith('ui_')) {
    return 1_000_000 + orderIdx;
  }
  if (obj.ySort === false) {
    return orderIdx;
  }
  const useYSort =
    obj.ySort === true ||
    (Boolean(sceneYSortEnabled) &&
      obj.type !== 'tilemap' &&
      obj.type !== 'light_2d' &&
      !obj.parentId);

  if (!useYSort) {
    return orderIdx;
  }

  const wt = obj.parentId ? getWorldTransform(obj, objectMap) : obj.transform;
  const h = Math.abs((obj.transform.height || 0) * (wt.scaleY || 1));
  const anchorY = obj.transform.anchorY ?? 0.5;
  const footY = wt.y + h * (1 - anchorY) + (obj.ySortOffset ?? 0);
  // Base 100_000 garantiza que los personajes sigan por encima de tilemaps/fondos incluso en Y negativos
  return 100_000 + Math.round(footY * 10);
}

export interface ComputedParallaxSpriteLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  tilePosX: number;
  tilePosY: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
}

/**
 * Calcula posición, escala y desplazamiento de textura para una capa Parallax 2D
 * con paridad exacta entre Editor, Vista Previa y Exportación HTML5.
 */
export function computeParallaxLayerLayout(params: {
  layer: ParallaxLayer2D;
  camX: number;
  camY: number;
  elapsedSec: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  texW: number;
  texH: number;
}): ComputedParallaxSpriteLayout {
  const { layer, camX, camY, elapsedSec, boxX, boxY, boxW, boxH, texW, texH } = params;
  const scale = Math.max(0.05, Number(layer.scale ?? 1) || 1);
  const fx = Number(layer.factorX ?? 0.35);
  const fy = Number(layer.factorY ?? 0.1);
  const ax = Number(layer.autoScrollX ?? 0);
  const ay = Number(layer.autoScrollY ?? 0);
  const ox = Number(layer.offsetX ?? 0);
  const oy = Number(layer.offsetY ?? 0);
  const repeatX = layer.repeatX !== false;
  const repeatY = layer.repeatY !== false;

  const shiftX = -(camX * fx) + ax * elapsedSec + ox;
  const shiftY = -(camY * fy) + ay * elapsedSec + oy;

  const drawTexW = Math.max(1, texW * scale);
  const drawTexH = Math.max(1, texH * scale);

  const x = repeatX ? boxX : boxX + shiftX;
  const y = repeatY ? boxY : boxY + shiftY;
  const width = repeatX ? Math.max(1, boxW) : drawTexW;
  const height = repeatY ? Math.max(1, boxH) : drawTexH;
  const tilePosX = repeatX ? shiftX - boxX : 0;
  const tilePosY = repeatY ? shiftY - boxY : 0;

  return {
    x,
    y,
    width,
    height,
    tilePosX,
    tilePosY,
    scaleX: scale,
    scaleY: scale,
    alpha: Math.max(0, Math.min(1, Number(layer.opacity ?? 1))),
  };
}
