import type {
  GameObjectData,
  UISkin,
  UISkinImageRef,
  UISkinNineSlice,
} from '../core/types';

export type { UISkin, UISkinImageRef, UISkinNineSlice };

export type UIElementVisualState = 'normal' | 'hover' | 'pressed' | 'disabled';

export type UIElementKind = 'panel' | 'button' | 'label' | 'bar' | 'icon';

export type UIThemeApplyScope = 'buttons' | 'panels' | 'all_ui';

export interface UIElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UIElement {
  id: string;
  name?: string;
  type: UIElementKind;
  rect: UIElementRect;
  skin: UISkin;
  label?: string;
  textColor?: string;
  bgColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  fillColor?: string;
  progressRatio?: number;
  state?: UIElementVisualState;
}

export interface UISkinDiagnostic {
  code:
    | 'fallback_procedural'
    | 'missing_asset'
    | 'missing_nine_slice_borders'
    | 'unimported_asset'
    | 'oversized_nine_slice_margins'
    | 'aspect_mismatch';
  severity: 'info' | 'warning' | 'error';
  message: string;
  fixHint?: string;
  suggestedPatch?: Partial<UISkin>;
}

export interface UIThemePreset {
  id: string;
  label: string;
  description: string;
  skin: UISkin;
  visual: {
    bgColor: string;
    hoverColor: string;
    borderColor: string;
    textColor: string;
    borderRadius: number;
    panelBgColor: string;
    panelBorderColor: string;
  };
}

export const DEFAULT_NINE_SLICE_BORDERS: UISkinNineSlice = {
  top: 12,
  right: 12,
  bottom: 12,
  left: 12,
};

export function createDefaultUISkin(overrides?: Partial<UISkin>): UISkin {
  return {
    background: overrides?.background ?? null,
    hover: overrides?.hover ?? null,
    pressed: overrides?.pressed ?? null,
    disabled: overrides?.disabled ?? null,
    icon: overrides?.icon ?? null,
    nineSlice:
      overrides?.nineSlice === null
        ? null
        : {
            ...DEFAULT_NINE_SLICE_BORDERS,
            ...(overrides?.nineSlice ?? {}),
          },
    tint: overrides?.tint ?? '#ffffff',
    imageMode: overrides?.imageMode ?? 'nine_slice',
  };
}

export const UI_THEME_PRESETS: UIThemePreset[] = [
  {
    id: 'sci_fi_cyan',
    label: 'Sci-Fi Cian',
    description: 'Bordes técnicos cian sobre fondo pizarra profundo.',
    skin: createDefaultUISkin({
      tint: '#e0f2fe',
      imageMode: 'nine_slice',
      nineSlice: { top: 10, right: 10, bottom: 10, left: 10 },
    }),
    visual: {
      bgColor: '#0284c7',
      hoverColor: '#0ea5e9',
      borderColor: '#38bdf8',
      textColor: '#f8fafc',
      borderRadius: 6,
      panelBgColor: '#0f172a',
      panelBorderColor: '#38bdf8',
    },
  },
  {
    id: 'madera_tycoon',
    label: 'Madera Tycoon',
    description: 'Tonos cálidos ámbar y madera para juegos casuales y tycoon.',
    skin: createDefaultUISkin({
      tint: '#fef3c7',
      imageMode: 'nine_slice',
      nineSlice: { top: 14, right: 14, bottom: 14, left: 14 },
    }),
    visual: {
      bgColor: '#b45309',
      hoverColor: '#d97706',
      borderColor: '#fcd34d',
      textColor: '#fffbeb',
      borderRadius: 10,
      panelBgColor: '#451a03',
      panelBorderColor: '#f59e0b',
    },
  },
  {
    id: 'pergamino_rpg',
    label: 'Pergamino RPG',
    description: 'Estilo medieval contrastado con bordes dorados.',
    skin: createDefaultUISkin({
      tint: '#fef9c3',
      imageMode: 'nine_slice',
      nineSlice: { top: 16, right: 16, bottom: 16, left: 16 },
    }),
    visual: {
      bgColor: '#57534e',
      hoverColor: '#78716c',
      borderColor: '#eab308',
      textColor: '#fef9c3',
      borderRadius: 4,
      panelBgColor: '#1c1917',
      panelBorderColor: '#ca8a04',
    },
  },
  {
    id: 'neon_arcade',
    label: 'Neón Arcade',
    description: 'Alto contraste esmeralda y violeta para acción rápida.',
    skin: createDefaultUISkin({
      tint: '#ffffff',
      imageMode: 'nine_slice',
      nineSlice: { top: 8, right: 8, bottom: 8, left: 8 },
    }),
    visual: {
      bgColor: '#7c3aed',
      hoverColor: '#8b5cf6',
      borderColor: '#34d399',
      textColor: '#ffffff',
      borderRadius: 8,
      panelBgColor: '#13111c',
      panelBorderColor: '#34d399',
    },
  },
];

export function normalizeUISkin(skin?: Partial<UISkin> | null): UISkin {
  if (!skin) return createDefaultUISkin();
  return {
    background: skin.background ?? null,
    hover: skin.hover ?? null,
    pressed: skin.pressed ?? null,
    disabled: skin.disabled ?? null,
    icon: skin.icon ?? null,
    nineSlice:
      skin.nineSlice === null
        ? null
        : skin.nineSlice
          ? {
              top: Math.max(0, Math.round(skin.nineSlice.top ?? 0)),
              right: Math.max(0, Math.round(skin.nineSlice.right ?? 0)),
              bottom: Math.max(0, Math.round(skin.nineSlice.bottom ?? 0)),
              left: Math.max(0, Math.round(skin.nineSlice.left ?? 0)),
            }
          : { ...DEFAULT_NINE_SLICE_BORDERS },
    tint: skin.tint || '#ffffff',
    imageMode: skin.imageMode ?? 'nine_slice',
  };
}

export function resolveSkinImageForState(
  skin: UISkin | undefined | null,
  state: UIElementVisualState = 'normal'
): UISkinImageRef | null {
  if (!skin) return null;
  if (state === 'disabled' && skin.disabled) return skin.disabled;
  if (state === 'pressed' && skin.pressed) return skin.pressed;
  if (state === 'hover' && skin.hover) return skin.hover;
  return skin.background ?? null;
}

export function applySkinToUIObjects(
  objects: GameObjectData[],
  scope: UIThemeApplyScope,
  skin: UISkin,
  visual?: UIThemePreset['visual']
): GameObjectData[] {
  const clonedSkin = normalizeUISkin(skin);
  return objects.map((obj) => {
    if (obj.type === 'ui_button' && obj.uiButton && (scope === 'buttons' || scope === 'all_ui')) {
      return {
        ...obj,
        uiButton: {
          ...obj.uiButton,
          ...(visual
            ? {
                bgColor: visual.bgColor,
                hoverColor: visual.hoverColor,
                borderColor: visual.borderColor,
                textColor: visual.textColor,
                borderRadius: visual.borderRadius,
              }
            : {}),
          skin: structuredClone(clonedSkin),
        },
      };
    }
    if (obj.type === 'ui_panel' && obj.uiPanel && (scope === 'panels' || scope === 'all_ui')) {
      return {
        ...obj,
        uiPanel: {
          ...obj.uiPanel,
          ...(visual
            ? {
                bgColor: visual.panelBgColor,
                borderColor: visual.panelBorderColor,
                borderRadius: visual.borderRadius,
              }
            : {}),
          skin: structuredClone(clonedSkin),
        },
      };
    }
    if (obj.type === 'ui_progress_bar' && obj.uiProgressBar && scope === 'all_ui') {
      return {
        ...obj,
        uiProgressBar: {
          ...obj.uiProgressBar,
          ...(visual
            ? {
                bgColor: visual.panelBgColor,
                fillColor: visual.bgColor,
              }
            : {}),
          skin: structuredClone(clonedSkin),
        },
      };
    }
    return obj;
  });
}

export function diagnoseUISkin(
  skin: UISkin | undefined | null,
  knownAssetIds?: ReadonlySet<string>,
  elementRect?: { width: number; height: number } | null,
  assetSize?: { width: number; height: number } | null
): UISkinDiagnostic[] {
  const diags: UISkinDiagnostic[] = [];
  if (!skin || !skin.background) {
    diags.push({
      code: 'fallback_procedural',
      severity: 'info',
      message: 'Sin imagen asignada: usando renderizado procedural del motor.',
      fixHint: 'Pulsa "Añadir imagen" para asignar una textura PNG o sprite 9-slice.',
    });
    return diags;
  }

  const refs: Array<[string, UISkinImageRef | null | undefined]> = [
    ['background', skin.background],
    ['hover', skin.hover],
    ['pressed', skin.pressed],
    ['disabled', skin.disabled],
    ['icon', skin.icon],
  ];
  for (const [slot, ref] of refs) {
    if (!ref) continue;
    if (!ref.assetId) {
      diags.push({
        code: 'missing_asset',
        severity: 'warning',
        message: `El slot "${slot}" tiene una referencia vacía sin assetId.`,
      });
    } else if (knownAssetIds && !knownAssetIds.has(ref.assetId)) {
      diags.push({
        code: 'unimported_asset',
        severity: 'error',
        message: `La imagen "${ref.assetId}" del slot "${slot}" no está importada en la librería del proyecto.`,
        fixHint: 'Importa la imagen PNG al panel de Recursos o selecciona un asset existente.',
      });
    }
  }

  if (skin.imageMode === 'nine_slice') {
    const ns = skin.nineSlice;
    if (!ns || (ns.top <= 0 && ns.right <= 0 && ns.bottom <= 0 && ns.left <= 0)) {
      diags.push({
        code: 'missing_nine_slice_borders',
        severity: 'warning',
        message: 'El modo 9-slice no tiene márgenes definidos (0, 0, 0, 0); los bordes pueden estirarse.',
        fixHint: 'Aplicar bordes 9-slice estándar (12px) para proteger las esquinas.',
        suggestedPatch: {
          imageMode: 'nine_slice',
          nineSlice: { ...DEFAULT_NINE_SLICE_BORDERS },
        },
      });
    } else if (elementRect && (ns.left + ns.right >= elementRect.width || ns.top + ns.bottom >= elementRect.height)) {
      const safeX = Math.max(2, Math.floor(elementRect.width * 0.25));
      const safeY = Math.max(2, Math.floor(elementRect.height * 0.25));
      diags.push({
        code: 'oversized_nine_slice_margins',
        severity: 'warning',
        message: `Los márgenes 9-slice (${ns.left}+${ns.right}×${ns.top}+${ns.bottom}) superan el tamaño del elemento (${Math.round(elementRect.width)}×${Math.round(elementRect.height)}).`,
        fixHint: 'Recortar márgenes al 25% del elemento para evitar solapamiento.',
        suggestedPatch: {
          imageMode: 'nine_slice',
          nineSlice: { top: safeY, right: safeX, bottom: safeY, left: safeX },
        },
      });
    }
  }

  if (
    skin.imageMode === 'stretch' &&
    elementRect &&
    assetSize &&
    elementRect.height > 0 &&
    assetSize.height > 0
  ) {
    const elemRatio = elementRect.width / elementRect.height;
    const assetRatio = assetSize.width / assetSize.height;
    const ratioDiff = Math.max(elemRatio / assetRatio, assetRatio / elemRatio);
    if (ratioDiff >= 2.2) {
      diags.push({
        code: 'aspect_mismatch',
        severity: 'warning',
        message: `La imagen (${assetSize.width}×${assetSize.height}) se estirará ${ratioDiff.toFixed(1)}× sobre el rectángulo (${Math.round(elementRect.width)}×${Math.round(elementRect.height)}).`,
        fixHint: 'Cambiar a modo 9-slice para preservar bordes sin deformar.',
        suggestedPatch: {
          imageMode: 'nine_slice',
          nineSlice: { ...DEFAULT_NINE_SLICE_BORDERS },
        },
      });
    }
  }

  return diags;
}

export interface UISkinDiffLine {
  key: string;
  before: string;
  after: string;
  changed: boolean;
}

export function buildUISkinDiff(
  beforeSkin: UISkin | undefined | null,
  afterSkin: UISkin | undefined | null
): UISkinDiffLine[] {
  const b = beforeSkin ?? createDefaultUISkin();
  const a = afterSkin ?? createDefaultUISkin();
  const fmtImg = (ref?: UISkinImageRef | null) =>
    ref ? `{ assetId: "${ref.assetId}" }` : 'null';
  const fmtNs = (ns?: UISkinNineSlice | null) =>
    ns ? `{ top: ${ns.top}, right: ${ns.right}, bottom: ${ns.bottom}, left: ${ns.left} }` : 'null';
  const rows: Array<[string, string, string]> = [
    ['skin.background', fmtImg(b.background), fmtImg(a.background)],
    ['skin.hover', fmtImg(b.hover), fmtImg(a.hover)],
    ['skin.pressed', fmtImg(b.pressed), fmtImg(a.pressed)],
    ['skin.disabled', fmtImg(b.disabled), fmtImg(a.disabled)],
    ['skin.icon', fmtImg(b.icon), fmtImg(a.icon)],
    ['skin.imageMode', JSON.stringify(b.imageMode ?? 'nine_slice'), JSON.stringify(a.imageMode ?? 'nine_slice')],
    ['skin.nineSlice', fmtNs(b.nineSlice), fmtNs(a.nineSlice)],
    ['skin.tint', JSON.stringify(b.tint ?? '#ffffff'), JSON.stringify(a.tint ?? '#ffffff')],
  ];
  return rows.map(([key, before, after]) => ({
    key,
    before,
    after,
    changed: before !== after,
  }));
}
