import type { UISkin } from '../core/types';
import { buildUISkinCssProperties } from './renderer';

export type UiElementKind =
  | 'heading'
  | 'text'
  | 'button'
  | 'var_badge'
  | 'progress_bar'
  | 'panel'
  | 'audio_slider'
  | 'badge';

export type UiEntranceAnim =
  | 'none'
  | 'fadeIn'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'popIn';

export type UiLoopAnim =
  | 'none'
  | 'float'
  | 'pulse'
  | 'glow'
  | 'wiggle'
  | 'bounceSoft'
  | 'spinSlow';

export type UiHoverEffect = 'none' | 'scale' | 'lift' | 'glow';

export type UiActionType =
  | 'none'
  | 'scene.load'
  | 'scene.next'
  | 'scene.restart'
  | 'pause.toggle'
  | 'ui.closeSelf'
  | 'ui.open'
  | 'ui.close'
  | 'event.emit'
  | 'var.add'
  | 'var.set'
  | 'audio.play';

export interface UiCanvasElement {
  id: string;
  kind: UiElementKind;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  subText?: string;
  bgColor: string;
  bgGradientTo?: string;
  textColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  fontSize: number;
  fontWeight: number;
  textAlign: 'left' | 'center' | 'right';
  opacity: number;
  zIndex: number;
  variableName?: string;
  progressMax?: number;
  audioBus?: 'master' | 'music' | 'sfx' | 'ui';
  actionType?: UiActionType;
  actionParam?: string;
  actionValue?: string;
  entranceAnim: UiEntranceAnim;
  entranceDuration: number;
  entranceDelay: number;
  loopAnim: UiLoopAnim;
  loopDuration: number;
  hoverEffect: UiHoverEffect;
  skin?: UISkin;
}

export interface UiCanvasDesignState {
  version: 1;
  canvasWidth: number;
  canvasHeight: number;
  bgColor: string;
  bgGradientTo: string;
  bgOpacity: number;
  borderColor: string;
  borderRadius: number;
  containerAnim: UiEntranceAnim;
  containerAnimDuration: number;
  elements: UiCanvasElement[];
}

export interface UiCanvasTemplateDef {
  id: string;
  name: string;
  description: string;
  design: UiCanvasDesignState;
}

const MARKER_PREFIX = '<!-- NEXUS_UI_CANVAS_V1:';
const MARKER_SUFFIX = ' -->';

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function escapeHtmlAttr(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = String(hex ?? '#0f172a').replace('#', '').trim();
  const a = clamp(opacity, 0, 1);
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r + g + b)) return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r + g + b)) return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return hex || `rgba(15, 23, 42, ${a})`;
}

export function createDefaultUiElement(
  kind: UiElementKind,
  index = 1,
  canvasWidth = 480,
  canvasHeight = 300
): UiCanvasElement {
  const uid = `el_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const cx = Math.round(canvasWidth / 2);
  const cy = Math.round(canvasHeight / 2);

  switch (kind) {
    case 'heading':
      return {
        id: uid,
        kind,
        name: `Título ${index}`,
        x: Math.max(16, cx - 140),
        y: 26,
        width: 280,
        height: 44,
        text: 'MI JUEGO NEXUS',
        bgColor: 'transparent',
        textColor: '#f8fafc',
        borderColor: 'transparent',
        borderWidth: 0,
        borderRadius: 6,
        fontSize: 24,
        fontWeight: 800,
        textAlign: 'center',
        opacity: 1,
        zIndex: index + 2,
        entranceAnim: 'slideDown',
        entranceDuration: 0.45,
        entranceDelay: 0,
        loopAnim: 'none',
        loopDuration: 2.2,
        hoverEffect: 'none',
      };
    case 'text':
      return {
        id: uid,
        kind,
        name: `Texto ${index}`,
        x: Math.max(16, cx - 120),
        y: 80,
        width: 240,
        height: 30,
        text: 'Texto descriptivo o subtítulo',
        bgColor: 'transparent',
        textColor: '#cbd5e1',
        borderColor: 'transparent',
        borderWidth: 0,
        borderRadius: 6,
        fontSize: 13,
        fontWeight: 500,
        textAlign: 'center',
        opacity: 1,
        zIndex: index + 2,
        entranceAnim: 'fadeIn',
        entranceDuration: 0.4,
        entranceDelay: 0.08,
        loopAnim: 'none',
        loopDuration: 2.2,
        hoverEffect: 'none',
      };
    case 'button':
      return {
        id: uid,
        kind,
        name: `Botón ${index}`,
        x: Math.max(16, cx - 90),
        y: Math.max(24, cy - 22),
        width: 180,
        height: 44,
        text: 'JUGAR',
        bgColor: '#2563eb',
        bgGradientTo: '#0284c7',
        textColor: '#ffffff',
        borderColor: '#60a5fa',
        borderWidth: 1,
        borderRadius: 10,
        fontSize: 14,
        fontWeight: 700,
        textAlign: 'center',
        opacity: 1,
        zIndex: index + 4,
        actionType: 'scene.next',
        actionParam: '',
        actionValue: '',
        entranceAnim: 'popIn',
        entranceDuration: 0.4,
        entranceDelay: 0.1,
        loopAnim: 'none',
        loopDuration: 2,
        hoverEffect: 'scale',
      };
    case 'var_badge':
      return {
        id: uid,
        kind,
        name: `Contador ${index}`,
        x: 20,
        y: 16,
        width: 150,
        height: 40,
        text: 'PUNTOS',
        subText: '0',
        bgColor: '#0f172a',
        textColor: '#38bdf8',
        borderColor: '#1e3a5f',
        borderWidth: 1,
        borderRadius: 8,
        fontSize: 16,
        fontWeight: 800,
        textAlign: 'left',
        opacity: 0.94,
        zIndex: index + 3,
        variableName: 'puntos',
        entranceAnim: 'fadeIn',
        entranceDuration: 0.35,
        entranceDelay: 0,
        loopAnim: 'none',
        loopDuration: 2,
        hoverEffect: 'none',
      };
    case 'progress_bar':
      return {
        id: uid,
        kind,
        name: `Barra ${index}`,
        x: 20,
        y: 66,
        width: 180,
        height: 28,
        text: 'VIDA',
        bgColor: '#0f172a',
        bgGradientTo: '#10b981',
        textColor: '#a7f3d0',
        borderColor: '#334155',
        borderWidth: 1,
        borderRadius: 99,
        fontSize: 11,
        fontWeight: 700,
        textAlign: 'left',
        opacity: 1,
        zIndex: index + 3,
        variableName: 'vida',
        progressMax: 100,
        entranceAnim: 'fadeIn',
        entranceDuration: 0.35,
        entranceDelay: 0,
        loopAnim: 'none',
        loopDuration: 2,
        hoverEffect: 'none',
      };
    case 'audio_slider':
      return {
        id: uid,
        kind,
        name: `Volumen ${index}`,
        x: Math.max(16, cx - 120),
        y: Math.max(20, cy - 18),
        width: 240,
        height: 36,
        text: 'Música',
        bgColor: '#18181b',
        textColor: '#e4e4e7',
        borderColor: '#3f3f46',
        borderWidth: 1,
        borderRadius: 8,
        fontSize: 12,
        fontWeight: 600,
        textAlign: 'left',
        opacity: 0.95,
        zIndex: index + 3,
        audioBus: 'music',
        entranceAnim: 'fadeIn',
        entranceDuration: 0.35,
        entranceDelay: 0,
        loopAnim: 'none',
        loopDuration: 2,
        hoverEffect: 'none',
      };
    case 'badge':
      return {
        id: uid,
        kind,
        name: `Etiqueta ${index}`,
        x: 24,
        y: 20,
        width: 98,
        height: 26,
        text: 'NIVEL 1',
        bgColor: '#7c3aed',
        textColor: '#ffffff',
        borderColor: '#a78bfa',
        borderWidth: 1,
        borderRadius: 99,
        fontSize: 11,
        fontWeight: 700,
        textAlign: 'center',
        opacity: 1,
        zIndex: index + 3,
        entranceAnim: 'popIn',
        entranceDuration: 0.35,
        entranceDelay: 0.05,
        loopAnim: 'pulse',
        loopDuration: 2.2,
        hoverEffect: 'none',
      };
    case 'panel':
    default:
      return {
        id: uid,
        kind: 'panel',
        name: `Caja ${index}`,
        x: 24,
        y: 24,
        width: Math.max(160, canvasWidth - 48),
        height: Math.max(100, canvasHeight - 48),
        text: '',
        bgColor: '#1e293b',
        bgGradientTo: '#0f172a',
        textColor: '#e2e8f0',
        borderColor: '#38bdf8',
        borderWidth: 1,
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 600,
        textAlign: 'center',
        opacity: 0.85,
        zIndex: 1,
        entranceAnim: 'fadeIn',
        entranceDuration: 0.35,
        entranceDelay: 0,
        loopAnim: 'none',
        loopDuration: 2,
        hoverEffect: 'none',
      };
  }
}

export function normalizeUiCanvasElement(raw: Partial<UiCanvasElement>, idx = 0): UiCanvasElement {
  const base = createDefaultUiElement(raw.kind ?? 'button', idx + 1);
  return {
    ...base,
    ...raw,
    id: String(raw.id || base.id),
    name: String(raw.name || base.name),
    x: Math.round(Number(raw.x ?? base.x)),
    y: Math.round(Number(raw.y ?? base.y)),
    width: Math.max(36, Math.round(Number(raw.width ?? base.width))),
    height: Math.max(22, Math.round(Number(raw.height ?? base.height))),
    borderWidth: clamp(Number(raw.borderWidth ?? base.borderWidth), 0, 8),
    borderRadius: clamp(Number(raw.borderRadius ?? base.borderRadius), 0, 99),
    fontSize: clamp(Number(raw.fontSize ?? base.fontSize), 9, 64),
    fontWeight: clamp(Number(raw.fontWeight ?? base.fontWeight), 400, 900),
    opacity: clamp(Number(raw.opacity ?? base.opacity), 0.05, 1),
    zIndex: Math.round(Number(raw.zIndex ?? base.zIndex)),
    progressMax: Math.max(1, Number(raw.progressMax ?? base.progressMax ?? 100)),
    entranceDuration: clamp(Number(raw.entranceDuration ?? base.entranceDuration), 0.1, 4),
    entranceDelay: clamp(Number(raw.entranceDelay ?? base.entranceDelay), 0, 5),
    loopDuration: clamp(Number(raw.loopDuration ?? base.loopDuration), 0.4, 10),
  };
}

export const UI_CANVAS_TEMPLATES: UiCanvasTemplateDef[] = [
  {
    id: 'ui_tpl_main_menu',
    name: 'Menú Principal Animado',
    description: 'Título flotante + botones Jugar / Controles con entrada escalonada sin código.',
    design: {
      version: 1,
      canvasWidth: 460,
      canvasHeight: 280,
      bgColor: '#0f172a',
      bgGradientTo: '#1e1b4b',
      bgOpacity: 0.94,
      borderColor: '#38bdf8',
      borderRadius: 16,
      containerAnim: 'popIn',
      containerAnimDuration: 0.4,
      elements: [
        {
          ...createDefaultUiElement('badge', 1, 460, 280),
          id: 'tpl_mm_badge',
          x: 175,
          y: 22,
          width: 110,
          height: 24,
          text: 'EDICIÓN PRO',
          bgColor: '#0284c7',
          borderColor: '#7dd3fc',
        },
        {
          ...createDefaultUiElement('heading', 2, 460, 280),
          id: 'tpl_mm_title',
          x: 40,
          y: 54,
          width: 380,
          height: 44,
          text: 'AVENTURA NEXUS',
          fontSize: 28,
          loopAnim: 'float',
          loopDuration: 2.8,
        },
        {
          ...createDefaultUiElement('text', 3, 460, 280),
          id: 'tpl_mm_sub',
          x: 60,
          y: 100,
          width: 340,
          height: 26,
          text: 'Pulsa JUGAR para comenzar la misión',
          fontSize: 12,
        },
        {
          ...createDefaultUiElement('button', 4, 460, 280),
          id: 'tpl_mm_play',
          name: 'Botón Jugar',
          x: 130,
          y: 142,
          width: 200,
          height: 46,
          text: '▶ JUGAR AHORA',
          bgColor: '#10b981',
          bgGradientTo: '#059669',
          borderColor: '#6ee7b7',
          actionType: 'scene.next',
          hoverEffect: 'scale',
          loopAnim: 'pulse',
          loopDuration: 2.2,
          entranceDelay: 0.12,
        },
        {
          ...createDefaultUiElement('button', 5, 460, 280),
          id: 'tpl_mm_opt',
          name: 'Botón Reiniciar',
          x: 130,
          y: 200,
          width: 200,
          height: 38,
          text: 'OPCIONES / EVENTO',
          bgColor: '#334155',
          bgGradientTo: '#1e293b',
          borderColor: '#64748b',
          actionType: 'event.emit',
          actionParam: 'abrir_opciones',
          hoverEffect: 'lift',
          entranceDelay: 0.22,
        },
      ],
    },
  },
  {
    id: 'ui_tpl_hud_pro',
    name: 'HUD Vida + Puntos + Pausa',
    description: 'Barra superior en tiempo real conectada a tus variables vida y puntos.',
    design: {
      version: 1,
      canvasWidth: 440,
      canvasHeight: 84,
      bgColor: '#0f172a',
      bgGradientTo: '#1e293b',
      bgOpacity: 0.92,
      borderColor: '#38bdf8',
      borderRadius: 12,
      containerAnim: 'slideDown',
      containerAnimDuration: 0.4,
      elements: [
        {
          ...createDefaultUiElement('var_badge', 1, 440, 84),
          id: 'tpl_hud_pts',
          x: 14,
          y: 16,
          width: 132,
          height: 52,
          text: 'PUNTOS',
          variableName: 'puntos',
        },
        {
          ...createDefaultUiElement('progress_bar', 2, 440, 84),
          id: 'tpl_hud_hp',
          x: 158,
          y: 16,
          width: 174,
          height: 52,
          text: 'VIDA',
          variableName: 'vida',
          progressMax: 100,
        },
        {
          ...createDefaultUiElement('button', 3, 440, 84),
          id: 'tpl_hud_pause',
          name: 'Botón Pausa',
          x: 344,
          y: 21,
          width: 82,
          height: 42,
          text: 'PAUSA',
          fontSize: 12,
          actionType: 'pause.toggle',
          hoverEffect: 'scale',
        },
      ],
    },
  },
  {
    id: 'ui_tpl_pause_audio',
    name: 'Menú de Pausa y Audio',
    description: 'Sliders reales de Música y SFX + botones Continuar y Reiniciar.',
    design: {
      version: 1,
      canvasWidth: 360,
      canvasHeight: 270,
      bgColor: '#18181b',
      bgGradientTo: '#1e1b4b',
      bgOpacity: 0.96,
      borderColor: '#818cf8',
      borderRadius: 14,
      containerAnim: 'popIn',
      containerAnimDuration: 0.3,
      elements: [
        {
          ...createDefaultUiElement('heading', 1, 360, 270),
          id: 'tpl_pa_title',
          x: 30,
          y: 18,
          width: 300,
          height: 36,
          text: 'JUEGO EN PAUSA',
          fontSize: 20,
        },
        {
          ...createDefaultUiElement('audio_slider', 2, 360, 270),
          id: 'tpl_pa_music',
          x: 30,
          y: 66,
          width: 300,
          height: 38,
          text: 'Música',
          audioBus: 'music',
        },
        {
          ...createDefaultUiElement('audio_slider', 3, 360, 270),
          id: 'tpl_pa_sfx',
          x: 30,
          y: 112,
          width: 300,
          height: 38,
          text: 'Efectos SFX',
          audioBus: 'sfx',
        },
        {
          ...createDefaultUiElement('button', 4, 360, 270),
          id: 'tpl_pa_resume',
          name: 'Botón Continuar',
          x: 30,
          y: 168,
          width: 144,
          height: 40,
          text: 'Reanudar',
          bgColor: '#059669',
          bgGradientTo: '#10b981',
          borderColor: '#34d399',
          actionType: 'ui.closeSelf',
        },
        {
          ...createDefaultUiElement('button', 5, 360, 270),
          id: 'tpl_pa_restart',
          name: 'Botón Reiniciar',
          x: 186,
          y: 168,
          width: 144,
          height: 40,
          text: 'Reiniciar',
          bgColor: '#4338ca',
          bgGradientTo: '#4f46e5',
          borderColor: '#818cf8',
          actionType: 'scene.restart',
        },
        {
          ...createDefaultUiElement('button', 6, 360, 270),
          id: 'tpl_pa_sfx_test',
          name: 'Probar SFX',
          x: 90,
          y: 218,
          width: 180,
          height: 32,
          text: '🔊 Probar sonido UI',
          fontSize: 11,
          bgColor: '#27272a',
          bgGradientTo: '#3f3f46',
          borderColor: '#52525b',
          actionType: 'audio.play',
          actionParam: 'click',
        },
      ],
    },
  },
  {
    id: 'ui_tpl_victory',
    name: 'Pantalla Victoria / Fin',
    description: 'Panel de victoria con puntuación final y salto al siguiente nivel.',
    design: {
      version: 1,
      canvasWidth: 420,
      canvasHeight: 250,
      bgColor: '#052e16',
      bgGradientTo: '#0f172a',
      bgOpacity: 0.95,
      borderColor: '#34d399',
      borderRadius: 16,
      containerAnim: 'popIn',
      containerAnimDuration: 0.45,
      elements: [
        {
          ...createDefaultUiElement('heading', 1, 420, 250),
          id: 'tpl_vic_title',
          x: 40,
          y: 24,
          width: 340,
          height: 42,
          text: '¡NIVEL COMPLETADO!',
          textColor: '#6ee7b7',
          fontSize: 24,
          loopAnim: 'bounceSoft',
          loopDuration: 2,
        },
        {
          ...createDefaultUiElement('var_badge', 2, 420, 250),
          id: 'tpl_vic_score',
          x: 110,
          y: 80,
          width: 200,
          height: 52,
          text: 'PUNTUACIÓN',
          variableName: 'puntos',
          textAlign: 'center',
        },
        {
          ...createDefaultUiElement('button', 3, 420, 250),
          id: 'tpl_vic_next',
          name: 'Siguiente Nivel',
          x: 50,
          y: 162,
          width: 150,
          height: 44,
          text: 'Siguiente →',
          bgColor: '#10b981',
          bgGradientTo: '#059669',
          borderColor: '#6ee7b7',
          actionType: 'scene.next',
          hoverEffect: 'scale',
        },
        {
          ...createDefaultUiElement('button', 4, 420, 250),
          id: 'tpl_vic_retry',
          name: 'Repetir',
          x: 220,
          y: 162,
          width: 150,
          height: 44,
          text: 'Repetir nivel',
          bgColor: '#334155',
          bgGradientTo: '#1e293b',
          borderColor: '#94a3b8',
          actionType: 'scene.restart',
          hoverEffect: 'lift',
        },
      ],
    },
  },
];

export function createDefaultUiCanvasDesign(): UiCanvasDesignState {
  return structuredClone(UI_CANVAS_TEMPLATES[0].design);
}

const KEYFRAMES_CSS = `
@keyframes nxUiFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes nxUiSlideUp {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes nxUiSlideDown {
  from { opacity: 0; transform: translateY(-18px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes nxUiSlideLeft {
  from { opacity: 0; transform: translateX(20px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes nxUiSlideRight {
  from { opacity: 0; transform: translateX(-20px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes nxUiPopIn {
  from { opacity: 0; transform: scale(0.86); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes nxUiFloat {
  0% { transform: translateY(0px); }
  50% { transform: translateY(-6px); }
  100% { transform: translateY(0px); }
}
@keyframes nxUiPulse {
  0% { transform: scale(1); }
  50% { transform: scale(1.04); }
  100% { transform: scale(1); }
}
@keyframes nxUiGlow {
  0% { filter: brightness(1) drop-shadow(0 0 0px rgba(56,189,248,0)); }
  50% { filter: brightness(1.12) drop-shadow(0 0 10px rgba(56,189,248,0.55)); }
  100% { filter: brightness(1) drop-shadow(0 0 0px rgba(56,189,248,0)); }
}
@keyframes nxUiWiggle {
  0% { transform: rotate(0deg); }
  25% { transform: rotate(-2.5deg); }
  75% { transform: rotate(2.5deg); }
  100% { transform: rotate(0deg); }
}
@keyframes nxUiBounceSoft {
  0% { transform: translateY(0px); }
  45% { transform: translateY(-8px); }
  100% { transform: translateY(0px); }
}
@keyframes nxUiSpinSlow {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
`;

function entranceKeyframeName(anim: UiEntranceAnim): string {
  switch (anim) {
    case 'fadeIn':
      return 'nxUiFadeIn';
    case 'slideUp':
      return 'nxUiSlideUp';
    case 'slideDown':
      return 'nxUiSlideDown';
    case 'slideLeft':
      return 'nxUiSlideLeft';
    case 'slideRight':
      return 'nxUiSlideRight';
    case 'popIn':
      return 'nxUiPopIn';
    default:
      return '';
  }
}

function loopKeyframeName(anim: UiLoopAnim): string {
  switch (anim) {
    case 'float':
      return 'nxUiFloat';
    case 'pulse':
      return 'nxUiPulse';
    case 'glow':
      return 'nxUiGlow';
    case 'wiggle':
      return 'nxUiWiggle';
    case 'bounceSoft':
      return 'nxUiBounceSoft';
    case 'spinSlow':
      return 'nxUiSpinSlow';
    default:
      return '';
  }
}

function buildAnimationRule(
  entrance: UiEntranceAnim,
  entDur: number,
  entDelay: number,
  loop: UiLoopAnim,
  loopDur: number
): string {
  const parts: string[] = [];
  const entName = entranceKeyframeName(entrance);
  if (entName) {
    parts.push(`${entName} ${clamp(entDur, 0.1, 4)}s ease-out ${clamp(entDelay, 0, 5)}s both`);
  }
  const lpName = loopKeyframeName(loop);
  if (lpName) {
    const startDelay = entName ? clamp(entDelay + entDur, 0, 8) : 0;
    parts.push(
      `${lpName} ${clamp(loopDur, 0.4, 10)}s ${loop === 'spinSlow' ? 'linear' : 'ease-in-out'} ${startDelay}s infinite`
    );
  }
  return parts.join(', ');
}

export function serializeDesignMarker(design: UiCanvasDesignState): string {
  return `${MARKER_PREFIX}${encodeURIComponent(JSON.stringify(design))}${MARKER_SUFFIX}`;
}

export function parseUiCanvasDesignFromHtml(html: string): UiCanvasDesignState | null {
  if (!html) return null;
  const start = html.indexOf(MARKER_PREFIX);
  if (start < 0) return null;
  const after = start + MARKER_PREFIX.length;
  const end = html.indexOf(MARKER_SUFFIX, after);
  if (end < 0) return null;
  try {
    const decoded = decodeURIComponent(html.slice(after, end));
    const parsed = JSON.parse(decoded) as Partial<UiCanvasDesignState>;
    if (!parsed || !Array.isArray(parsed.elements)) return null;
    const canvasWidth = clamp(Number(parsed.canvasWidth ?? 460), 180, 1280);
    const canvasHeight = clamp(Number(parsed.canvasHeight ?? 280), 64, 720);
    return {
      version: 1,
      canvasWidth,
      canvasHeight,
      bgColor: String(parsed.bgColor ?? '#0f172a'),
      bgGradientTo: String(parsed.bgGradientTo ?? '#1e293b'),
      bgOpacity: clamp(Number(parsed.bgOpacity ?? 0.94), 0, 1),
      borderColor: String(parsed.borderColor ?? '#38bdf8'),
      borderRadius: clamp(Number(parsed.borderRadius ?? 12), 0, 48),
      containerAnim: parsed.containerAnim ?? 'popIn',
      containerAnimDuration: clamp(Number(parsed.containerAnimDuration ?? 0.4), 0.1, 3),
      elements: parsed.elements.map((el, i) => normalizeUiCanvasElement(el, i)),
    };
  } catch {
    return null;
  }
}

export function compileUiCanvasDesign(design: UiCanvasDesignState): {
  html: string;
  css: string;
} {
  const cw = Math.max(180, design.canvasWidth || 460);
  const ch = Math.max(64, design.canvasHeight || 280);
  const marker = serializeDesignMarker(design);

  const htmlLines: string[] = [marker, `<div class="nx-ui-canvas-root">`];
  const cssLines: string[] = [];

  const bgStart = hexToRgba(design.bgColor, design.bgOpacity);
  const bgEnd = design.bgGradientTo
    ? hexToRgba(design.bgGradientTo, design.bgOpacity)
    : bgStart;
  const rootAnim = buildAnimationRule(
    design.containerAnim,
    design.containerAnimDuration,
    0,
    'none',
    2
  );

  cssLines.push(`.nx-ui-canvas-root {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: ${design.borderRadius}px;
  border: 1px solid ${design.borderColor};
  background: linear-gradient(145deg, ${bgStart}, ${bgEnd});
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42);
  font-family: system-ui, -apple-system, sans-serif;
  box-sizing: border-box;${rootAnim ? `\n  animation: ${rootAnim};` : ''}
}`);

  const sorted = [...design.elements].sort((a, b) => a.zIndex - b.zIndex);
  for (const rawEl of sorted) {
    const el = normalizeUiCanvasElement(rawEl);
    const cls = `nx-el-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const leftPct = ((el.x / cw) * 100).toFixed(2);
    const topPct = ((el.y / ch) * 100).toFixed(2);
    const widthPct = ((el.width / cw) * 100).toFixed(2);
    const heightPct = ((el.height / ch) * 100).toFixed(2);

    const animRule = buildAnimationRule(
      el.entranceAnim,
      el.entranceDuration,
      el.entranceDelay,
      el.loopAnim,
      el.loopDuration
    );

    const skinCss = el.skin
      ? buildUISkinCssProperties(
          el.skin,
          (assetId) => el.skin?.background?.src || el.skin?.hover?.src || `assets/${assetId}.png`,
          'normal'
        )
      : { hasSkinImage: false };

    const bgCss = skinCss.hasSkinImage
      ? 'transparent'
      : el.bgColor === 'transparent'
        ? 'transparent'
        : el.bgGradientTo
          ? `linear-gradient(135deg, ${el.bgColor}, ${el.bgGradientTo})`
          : el.bgColor;

    const borderCss = skinCss.hasSkinImage && skinCss.borderImageSource
      ? '0 solid transparent'
      : el.borderWidth > 0 && el.borderColor !== 'transparent'
        ? `${el.borderWidth}px solid ${el.borderColor}`
        : 'none';

    const skinRules = skinCss.hasSkinImage
      ? skinCss.borderImageSource
        ? `\n  border-image-source: ${skinCss.borderImageSource};\n  border-image-slice: ${skinCss.borderImageSlice};\n  border-image-width: ${skinCss.borderImageWidth};\n  background-image: ${skinCss.backgroundImage};\n  background-size: ${skinCss.backgroundSize};\n  background-repeat: ${skinCss.backgroundRepeat};`
        : `\n  background-image: ${skinCss.backgroundImage};\n  background-size: ${skinCss.backgroundSize};\n  background-repeat: ${skinCss.backgroundRepeat};`
      : '';

    cssLines.push(`.${cls} {
  position: absolute;
  left: ${leftPct}%;
  top: ${topPct}%;
  width: ${widthPct}%;
  height: ${heightPct}%;
  z-index: ${el.zIndex};
  opacity: ${el.opacity};
  color: ${el.textColor};
  border-radius: ${el.borderRadius}px;
  border: ${borderCss};
  background: ${bgCss};${skinRules}
  font-size: ${el.fontSize}px;
  font-weight: ${el.fontWeight};
  text-align: ${el.textAlign};
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: ${el.textAlign === 'left' ? 'flex-start' : el.textAlign === 'right' ? 'flex-end' : 'center'};
  padding: ${el.kind === 'heading' || el.kind === 'text' ? '2px 6px' : '6px 10px'};
  transition: transform 0.16s ease, filter 0.16s ease, box-shadow 0.16s ease;${animRule ? `\n  animation: ${animRule};` : ''}
}`);

    if (el.hoverEffect === 'scale') {
      cssLines.push(`.${cls}:hover { transform: scale(1.05); filter: brightness(1.08); }`);
    } else if (el.hoverEffect === 'lift') {
      cssLines.push(`.${cls}:hover { transform: translateY(-3px); box-shadow: 0 8px 18px rgba(0,0,0,0.35); }`);
    } else if (el.hoverEffect === 'glow') {
      cssLines.push(`.${cls}:hover { filter: brightness(1.14) drop-shadow(0 0 10px rgba(56,189,248,0.55)); }`);
    }

    if (el.kind === 'button') {
      const act = el.actionType && el.actionType !== 'none' ? el.actionType : '';
      const actAttr = act ? ` data-nexus-action="${escapeHtmlAttr(act)}"` : '';
      const paramAttr =
        act && el.actionParam ? ` data-nexus-param="${escapeHtmlAttr(el.actionParam)}"` : '';
      const valAttr =
        act && el.actionValue ? ` data-nexus-value="${escapeHtmlAttr(el.actionValue)}"` : '';
      cssLines.push(`.${cls} { cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.28); }`);
      htmlLines.push(
        `  <button type="button" class="${cls}"${actAttr}${paramAttr}${valAttr}>${escapeHtmlText(el.text)}</button>`
      );
    } else if (el.kind === 'var_badge') {
      const varKey = escapeHtmlAttr(el.variableName || 'puntos');
      cssLines.push(
        `.${cls} { flex-direction: column; align-items: ${el.textAlign === 'center' ? 'center' : 'flex-start'}; justify-content: center; gap: 1px; }`
      );
      cssLines.push(`.${cls} .nx-lbl { font-size: 9px; font-weight: 700; opacity: 0.78; letter-spacing: 0.08em; }`);
      cssLines.push(`.${cls} .nx-val { font-size: ${el.fontSize}px; font-weight: 800; font-family: monospace; color: ${el.textColor}; }`);
      htmlLines.push(
        `  <div class="${cls}"><span class="nx-lbl">${escapeHtmlText(el.text)}</span><span class="nx-val" data-nexus-var="${varKey}">0</span></div>`
      );
    } else if (el.kind === 'progress_bar') {
      const varKey = escapeHtmlAttr(el.variableName || 'vida');
      const maxVal = Math.max(1, Number(el.progressMax ?? 100));
      const fillColor = el.bgGradientTo || '#10b981';
      cssLines.push(`.${cls} { flex-direction: column; align-items: stretch; justify-content: center; gap: 4px; padding: 6px 10px; border-radius: 10px; }`);
      cssLines.push(`.${cls} .nx-bar-head { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; }`);
      cssLines.push(`.${cls} .nx-bar-track { width: 100%; height: 10px; background: rgba(0,0,0,0.45); border-radius: 99px; overflow: hidden; }`);
      cssLines.push(`.${cls} .nx-bar-fill { height: 100%; background: ${fillColor}; border-radius: 99px; transition: width 0.2s ease; }`);
      htmlLines.push(
        `  <div class="${cls}"><div class="nx-bar-head"><span>${escapeHtmlText(el.text)}</span><span data-nexus-var="${varKey}">${maxVal}</span></div><div class="nx-bar-track"><div class="nx-bar-fill" data-nexus-progress="${varKey}" data-nexus-max="${maxVal}" style="width:100%"></div></div></div>`
      );
    } else if (el.kind === 'audio_slider') {
      const bus = escapeHtmlAttr(el.audioBus || 'music');
      cssLines.push(`.${cls} { justify-content: space-between; gap: 8px; }`);
      cssLines.push(`.${cls} span { white-space: nowrap; }`);
      cssLines.push(`.${cls} input { flex: 1; min-width: 40px; accent-color: #38bdf8; cursor: pointer; }`);
      htmlLines.push(
        `  <label class="${cls}"><span>${escapeHtmlText(el.text)}</span><input type="range" min="0" max="1" step="0.05" value="0.8" data-nexus-audio-bus="${bus}" /></label>`
      );
    } else if (el.kind === 'panel') {
      htmlLines.push(
        `  <div class="${cls}">${el.text ? escapeHtmlText(el.text) : ''}</div>`
      );
    } else {
      htmlLines.push(
        `  <div class="${cls}">${escapeHtmlText(el.text)}</div>`
      );
    }
  }

  htmlLines.push(`</div>`);
  cssLines.push(KEYFRAMES_CSS.trim());

  return {
    html: htmlLines.join('\n'),
    css: cssLines.join('\n'),
  };
}
