import type { UISkinNineSlice } from '../core/types';

export interface NineSliceRegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NineSliceQuad {
  slot:
    | 'top-left'
    | 'top'
    | 'top-right'
    | 'left'
    | 'center'
    | 'right'
    | 'bottom-left'
    | 'bottom'
    | 'bottom-right';
  src: NineSliceRegionRect;
  dst: NineSliceRegionRect;
}

export interface NormalizedNineSliceBorders {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Normaliza bordes de 9-slice para que nunca excedan ni la textura origen ni el rectángulo destino.
 */
export function clampNineSliceBorders(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
  borders?: Partial<UISkinNineSlice> | null
): NormalizedNineSliceBorders {
  const sw = Math.max(1, srcWidth);
  const sh = Math.max(1, srcHeight);
  const dw = Math.max(1, dstWidth);
  const dh = Math.max(1, dstHeight);

  let left = Math.max(0, borders?.left ?? 0);
  let right = Math.max(0, borders?.right ?? 0);
  let top = Math.max(0, borders?.top ?? 0);
  let bottom = Math.max(0, borders?.bottom ?? 0);

  // Escala proporcional si los bordes superan el tamaño fuente o destino
  const maxSrcX = Math.max(1, sw - 1);
  if (left + right > maxSrcX) {
    const k = maxSrcX / Math.max(1, left + right);
    left *= k;
    right *= k;
  }
  if (left + right > dw) {
    const k = dw / Math.max(1, left + right);
    left *= k;
    right *= k;
  }

  const maxSrcY = Math.max(1, sh - 1);
  if (top + bottom > maxSrcY) {
    const k = maxSrcY / Math.max(1, top + bottom);
    top *= k;
    bottom *= k;
  }
  if (top + bottom > dh) {
    const k = dh / Math.max(1, top + bottom);
    top *= k;
    bottom *= k;
  }

  return {
    top: Math.round(top),
    right: Math.round(right),
    bottom: Math.round(bottom),
    left: Math.round(left),
  };
}

/**
 * Calcula los quads 9-slice exactos (origen y destino) filtrando segmentos de tamaño 0.
 */
export function computeNineSliceQuads(
  srcWidth: number,
  srcHeight: number,
  dstX: number,
  dstY: number,
  dstWidth: number,
  dstHeight: number,
  borders?: Partial<UISkinNineSlice> | null
): NineSliceQuad[] {
  const sw = Math.max(1, srcWidth);
  const sh = Math.max(1, srcHeight);
  const dw = Math.max(1, dstWidth);
  const dh = Math.max(1, dstHeight);
  const b = clampNineSliceBorders(sw, sh, dw, dh, borders);

  const sx = [0, b.left, Math.max(b.left, sw - b.right), sw];
  const sy = [0, b.top, Math.max(b.top, sh - b.bottom), sh];
  const dx = [dstX, dstX + b.left, dstX + Math.max(b.left, dw - b.right), dstX + dw];
  const dy = [dstY, dstY + b.top, dstY + Math.max(b.top, dh - b.bottom), dstY + dh];

  const slots: NineSliceQuad['slot'][][] = [
    ['top-left', 'top', 'top-right'],
    ['left', 'center', 'right'],
    ['bottom-left', 'bottom', 'bottom-right'],
  ];

  const quads: NineSliceQuad[] = [];
  for (let row = 0; row < 3; row++) {
    const srcH = sy[row + 1] - sy[row];
    const dstH = dy[row + 1] - dy[row];
    if (srcH <= 0 || dstH <= 0) continue;
    for (let col = 0; col < 3; col++) {
      const srcW = sx[col + 1] - sx[col];
      const dstW = dx[col + 1] - dx[col];
      if (srcW <= 0 || dstW <= 0) continue;
      quads.push({
        slot: slots[row][col],
        src: { x: sx[col], y: sy[row], width: srcW, height: srcH },
        dst: { x: dx[col], y: dy[row], width: dstW, height: dstH },
      });
    }
  }
  return quads;
}

export function drawNineSliceToCanvas2D(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  dstX: number,
  dstY: number,
  dstWidth: number,
  dstHeight: number,
  borders?: Partial<UISkinNineSlice> | null
): void {
  const quads = computeNineSliceQuads(
    srcWidth,
    srcHeight,
    dstX,
    dstY,
    dstWidth,
    dstHeight,
    borders
  );
  for (const q of quads) {
    ctx.drawImage(
      image,
      q.src.x,
      q.src.y,
      q.src.width,
      q.src.height,
      q.dst.x,
      q.dst.y,
      q.dst.width,
      q.dst.height
    );
  }
}
