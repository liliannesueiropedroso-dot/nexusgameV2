import type { UISkin, UISkinNineSlice } from '../core/types';
import { clampNineSliceBorders, drawNineSliceToCanvas2D } from './nineSlice';
import { resolveSkinImageForState, type UIElement } from './skin';

export interface ResolvedCanvasImage {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface PixiNineSliceParams {
  leftWidth: number;
  topHeight: number;
  rightWidth: number;
  bottomHeight: number;
}

/**
 * Calcula los márgenes seguros para Pixi NineSliceSprite a partir del tamaño real de textura y caja destino.
 */
export function resolvePixiNineSliceParams(
  texWidth: number,
  texHeight: number,
  boxWidth: number,
  boxHeight: number,
  nineSlice?: UISkinNineSlice | null
): PixiNineSliceParams {
  const clamped = clampNineSliceBorders(
    texWidth,
    texHeight,
    boxWidth,
    boxHeight,
    nineSlice ?? { top: 12, right: 12, bottom: 12, left: 12 }
  );
  return {
    leftWidth: Math.max(1, clamped.left),
    topHeight: Math.max(1, clamped.top),
    rightWidth: Math.max(1, clamped.right),
    bottomHeight: Math.max(1, clamped.bottom),
  };
}

/**
 * Genera estilos CSS compatibles para widgets HTML / UiCanvasDesigner cuando un elemento tiene skin PNG.
 */
export function buildUISkinCssProperties(
  skin: UISkin | undefined | null,
  resolveUrl: (assetId: string) => string | null,
  state: 'normal' | 'hover' | 'pressed' | 'disabled' = 'normal'
): {
  hasSkinImage: boolean;
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundRepeat?: string;
  borderImageSlice?: string;
  borderImageSource?: string;
  borderImageWidth?: string;
} {
  const ref = resolveSkinImageForState(skin, state);
  if (!ref?.assetId) return { hasSkinImage: false };
  const url = resolveUrl(ref.assetId) || ref.src || null;
  if (!url) return { hasSkinImage: false };
  if (skin?.imageMode === 'nine_slice' && skin.nineSlice) {
    const ns = skin.nineSlice;
    return {
      hasSkinImage: true,
      borderImageSource: `url("${url}")`,
      borderImageSlice: `${ns.top} ${ns.right} ${ns.bottom} ${ns.left} fill`,
      borderImageWidth: `${ns.top}px ${ns.right}px ${ns.bottom}px ${ns.left}px`,
      backgroundImage: `url("${url}")`,
      backgroundSize: '100% 100%',
      backgroundRepeat: 'no-repeat',
    };
  }
  return {
    hasSkinImage: true,
    backgroundImage: `url("${url}")`,
    backgroundSize: skin?.imageMode === 'tile' ? 'auto' : '100% 100%',
    backgroundRepeat: skin?.imageMode === 'tile' ? 'repeat' : 'no-repeat',
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Renderiza cualquier UIElement en Canvas2D usando imagen / 9-slice si tiene skin asignada,
 * o el fallback procedural limpio si skin.background === null.
 */
export function renderUIElementToCanvas2D(
  ctx: CanvasRenderingContext2D,
  element: UIElement,
  resolveImage?: (assetId: string) => ResolvedCanvasImage | null
): { renderedMode: 'image_9slice' | 'image_stretch' | 'procedural' } {
  const { x, y, width, height } = element.rect;
  const state = element.state ?? 'normal';
  const imgRef = resolveSkinImageForState(element.skin, state);
  const resolvedImg = imgRef?.assetId && resolveImage ? resolveImage(imgRef.assetId) : null;

  let renderedMode: 'image_9slice' | 'image_stretch' | 'procedural' = 'procedural';

  ctx.save();
  if (state === 'disabled') {
    ctx.globalAlpha = 0.58;
  }

  if (resolvedImg) {
    const useNineSlice =
      element.skin.imageMode !== 'stretch' &&
      element.skin.imageMode !== 'tile' &&
      Boolean(element.skin.nineSlice);
    if (useNineSlice) {
      drawNineSliceToCanvas2D(
        ctx,
        resolvedImg.source,
        resolvedImg.width,
        resolvedImg.height,
        x,
        y,
        width,
        height,
        element.skin.nineSlice
      );
      renderedMode = 'image_9slice';
    } else {
      ctx.drawImage(resolvedImg.source, x, y, width, height);
      renderedMode = 'image_stretch';
    }
  } else {
    // Fallback procedural limpio cuando no hay imagen
    const radius = element.borderRadius ?? (element.type === 'button' ? 8 : 10);
    const fill =
      state === 'pressed'
        ? '#1d4ed8'
        : state === 'hover'
          ? '#3b82f6'
          : element.bgColor ?? (element.type === 'button' ? '#2563eb' : '#18181f');
    const stroke = element.borderColor ?? (element.type === 'button' ? '#60a5fa' : '#3b82f6');
    const bw = element.borderWidth ?? 2;
    drawRoundedRectPath(ctx, x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (bw > 0) {
      ctx.lineWidth = bw;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
    if (element.type === 'bar') {
      const ratio = Math.max(0, Math.min(1, element.progressRatio ?? 0.72));
      if (ratio > 0) {
        drawRoundedRectPath(ctx, x + 3, y + 3, Math.max(4, (width - 6) * ratio), Math.max(4, height - 6), Math.max(2, radius - 2));
        ctx.fillStyle = element.fillColor ?? '#10b981';
        ctx.fill();
      }
    }
  }

  // Ícono opcional
  const iconImg =
    element.skin.icon?.assetId && resolveImage ? resolveImage(element.skin.icon.assetId) : null;
  if (iconImg) {
    const iconSz = Math.max(12, Math.min(height * 0.62, 32));
    ctx.drawImage(iconImg.source, x + 10, y + (height - iconSz) * 0.5, iconSz, iconSz);
  }

  // Texto centrado si aplica
  if (element.label) {
    ctx.fillStyle = element.textColor ?? '#ffffff';
    ctx.font = `700 ${Math.max(11, Math.min(20, Math.round(height * 0.36)))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textOffsetX = iconImg ? 14 : 0;
    ctx.fillText(element.label, x + width * 0.5 + textOffsetX, y + height * 0.5);
  }

  ctx.restore();
  return { renderedMode };
}
