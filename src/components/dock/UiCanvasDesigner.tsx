import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BarChart3,
  Copy,
  Hash,
  Heading1,
  Layers,
  MousePointerClick,
  Play,
  Sliders,
  Sparkles,
  Square,
  Tag,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import type { ProjectVariable } from '../../engine/core/types';
import { extractAndScopeWidgetHtmlCss } from '../../engine/scripting/widgetHtmlUtils';
import {
  compileUiCanvasDesign,
  createDefaultUiCanvasDesign,
  createDefaultUiElement,
  parseUiCanvasDesignFromHtml,
  UI_CANVAS_TEMPLATES,
  type UiActionType,
  type UiCanvasDesignState,
  type UiCanvasElement,
  type UiElementKind,
  type UiEntranceAnim,
  type UiHoverEffect,
  type UiLoopAnim,
} from '../../engine/ui/uiCanvasDesignerModel';

interface UiCanvasDesignerProps {
  html: string;
  css: string;
  variables?: ProjectVariable[];
  sceneNames?: string[];
  onApplyCompiled: (next: { code: string; css: string }) => void;
}

const ELEMENT_PALETTE: Array<{
  kind: UiElementKind;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { kind: 'heading', label: 'Título', icon: Heading1 },
  { kind: 'text', label: 'Texto', icon: Type },
  { kind: 'button', label: 'Botón', icon: MousePointerClick },
  { kind: 'var_badge', label: 'Variable', icon: Hash },
  { kind: 'progress_bar', label: 'Barra Vida', icon: BarChart3 },
  { kind: 'audio_slider', label: 'Audio', icon: Sliders },
  { kind: 'badge', label: 'Etiqueta', icon: Tag },
  { kind: 'panel', label: 'Caja', icon: Square },
];

const ACTION_OPTIONS: Array<{ value: UiActionType; label: string }> = [
  { value: 'none', label: 'Sin acción (solo visual)' },
  { value: 'scene.next', label: 'Ir al siguiente nivel / escena' },
  { value: 'scene.load', label: 'Cargar escena específica' },
  { value: 'scene.restart', label: 'Reiniciar nivel actual' },
  { value: 'pause.toggle', label: 'Pausar / Reanudar juego' },
  { value: 'ui.closeSelf', label: 'Cerrar esta interfaz' },
  { value: 'ui.open', label: 'Abrir otra interfaz UI' },
  { value: 'ui.close', label: 'Cerrar otra interfaz UI' },
  { value: 'event.emit', label: 'Disparar evento de Mecánicas' },
  { value: 'var.add', label: 'Sumar a variable global' },
  { value: 'var.set', label: 'Cambiar variable global' },
  { value: 'audio.play', label: 'Reproducir sonido / SFX' },
];

const ENTRANCE_ANIMS: Array<{ value: UiEntranceAnim; label: string }> = [
  { value: 'none', label: 'Sin entrada' },
  { value: 'fadeIn', label: 'Aparecer suave (Fade)' },
  { value: 'popIn', label: 'Zoom elástico (Pop)' },
  { value: 'slideDown', label: 'Deslizar desde arriba' },
  { value: 'slideUp', label: 'Deslizar desde abajo' },
  { value: 'slideLeft', label: 'Deslizar desde derecha' },
  { value: 'slideRight', label: 'Deslizar desde izquierda' },
];

const LOOP_ANIMS: Array<{ value: UiLoopAnim; label: string }> = [
  { value: 'none', label: 'Sin bucle' },
  { value: 'float', label: 'Flotar suavemente' },
  { value: 'pulse', label: 'Latido / Pulso' },
  { value: 'glow', label: 'Brillo luminoso' },
  { value: 'bounceSoft', label: 'Rebote suave' },
  { value: 'wiggle', label: 'Bamboleo' },
  { value: 'spinSlow', label: 'Giro continuo' },
];

const HOVER_EFFECTS: Array<{ value: UiHoverEffect; label: string }> = [
  { value: 'none', label: 'Normal' },
  { value: 'scale', label: 'Agrandar al pasar ratón' },
  { value: 'lift', label: 'Elevar con sombra' },
  { value: 'glow', label: 'Iluminar borde' },
];

export const UiCanvasDesigner: React.FC<UiCanvasDesignerProps> = ({
  html,
  css,
  variables = [],
  sceneNames = [],
  onApplyCompiled,
}) => {
  const parsedDesign = useMemo(() => parseUiCanvasDesignFromHtml(html), [html]);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [animReplayKey, setAnimReplayKey] = useState<number>(1);
  const [rightTab, setRightTab] = useState<'element' | 'anim' | 'canvas'>('element');
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportBox, setViewportBox] = useState<{ w: number; h: number }>({ w: 420, h: 250 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    elId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    scale: number;
  } | null>(null);

  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setViewportBox({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [parsedDesign !== null]);

  const commitDesign = (nextDesign: UiCanvasDesignState) => {
    const compiled = compileUiCanvasDesign(nextDesign);
    onApplyCompiled({ code: compiled.html, css: compiled.css });
  };

  if (!parsedDesign) {
    const hasCustomCode = Boolean(html.trim() || css.trim());
    return (
      <div
        data-testid="ui-canvas-unmanaged"
        className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto bg-[#0f1016] p-6 text-center"
      >
        <div className="max-w-lg space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15">
            <Wand2 className="h-5 w-5 text-cyan-300" />
          </div>
          <h3 className="text-sm font-bold text-white">
            Diseñador Visual No-Code de Menús UI y Animaciones
          </h3>
          <p className="text-xs text-zinc-400">
            {hasCustomCode
              ? 'Esta interfaz usa HTML/CSS manual. Para conservar tu código actual edítalo en las pestañas HTML y CSS, o carga abajo una plantilla visual arrastrable (reemplazará el HTML/CSS de este archivo).'
              : 'Elige una plantilla visual lista para arrastrar elementos, conectar botones sin programar y configurar animaciones.'}
          </p>
        </div>

        <div className="grid w-full max-w-2xl gap-2.5 sm:grid-cols-2">
          {UI_CANVAS_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                const clone = structuredClone(tpl.design);
                setSelectedElId(clone.elements[0]?.id ?? null);
                commitDesign(clone);
                setAnimReplayKey((k) => k + 1);
              }}
              className="rounded-lg border border-[#2d3242] bg-[#161822] p-3 text-left transition-colors hover:border-cyan-400/70 hover:bg-[#1b1f2c]"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{tpl.name}</span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">{tpl.description}</p>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const fresh = createDefaultUiCanvasDesign();
            fresh.elements = [createDefaultUiElement('heading', 1, fresh.canvasWidth, fresh.canvasHeight)];
            setSelectedElId(fresh.elements[0].id);
            commitDesign(fresh);
          }}
          className="rounded-md border border-[#34384a] bg-[#1b1d26] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-cyan-500 hover:text-white"
        >
          Empezar lienzo visual limpio
        </button>
      </div>
    );
  }

  const activeEl =
    parsedDesign.elements.find((e) => e.id === selectedElId) ??
    parsedDesign.elements[0] ??
    null;

  const updateElement = (id: string, patch: Partial<UiCanvasElement>) => {
    commitDesign({
      ...parsedDesign,
      elements: parsedDesign.elements.map((el) =>
        el.id === id ? { ...el, ...patch } : el
      ),
    });
  };

  const handleAddElement = (kind: UiElementKind) => {
    const newEl = createDefaultUiElement(
      kind,
      parsedDesign.elements.length + 1,
      parsedDesign.canvasWidth,
      parsedDesign.canvasHeight
    );
    commitDesign({
      ...parsedDesign,
      elements: [...parsedDesign.elements, newEl],
    });
    setSelectedElId(newEl.id);
    setRightTab('element');
  };

  const handleDuplicateSelected = () => {
    if (!activeEl) return;
    const copy: UiCanvasElement = {
      ...activeEl,
      id: `el_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${activeEl.name} copia`,
      x: Math.min(parsedDesign.canvasWidth - activeEl.width, activeEl.x + 14),
      y: Math.min(parsedDesign.canvasHeight - activeEl.height, activeEl.y + 14),
      zIndex: activeEl.zIndex + 1,
    };
    commitDesign({
      ...parsedDesign,
      elements: [...parsedDesign.elements, copy],
    });
    setSelectedElId(copy.id);
  };

  const handleDeleteSelected = () => {
    if (!activeEl) return;
    const next = parsedDesign.elements.filter((e) => e.id !== activeEl.id);
    commitDesign({ ...parsedDesign, elements: next });
    setSelectedElId(next[0]?.id ?? null);
  };

  // Auto-ajusta la vista del lienzo para que nunca se recorte dentro del dock
  const availStageW = Math.max(160, viewportBox.w - 20);
  const availStageH = Math.max(110, viewportBox.h - 20);
  const previewScale = Math.max(
    0.25,
    Math.min(
      1,
      availStageW / Math.max(180, parsedDesign.canvasWidth),
      availStageH / Math.max(64, parsedDesign.canvasHeight)
    )
  );
  const displayW = Math.round(parsedDesign.canvasWidth * previewScale);
  const displayH = Math.round(parsedDesign.canvasHeight * previewScale);

  const scopedLive = extractAndScopeWidgetHtmlCss(
    html,
    css,
    `ui-designer-${animReplayKey}`
  );

  const handlePointerMove = (e: React.PointerEvent) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    const dx = Math.round((e.clientX - ds.startClientX) / ds.scale);
    const dy = Math.round((e.clientY - ds.startClientY) / ds.scale);
    const snap = (v: number) => Math.round(v / 2) * 2;
    if (ds.mode === 'move') {
      const nx = Math.max(0, Math.min(parsedDesign.canvasWidth - ds.origW, snap(ds.origX + dx)));
      const ny = Math.max(0, Math.min(parsedDesign.canvasHeight - ds.origH, snap(ds.origY + dy)));
      updateElement(ds.elId, { x: nx, y: ny });
    } else {
      const nw = Math.max(40, Math.min(parsedDesign.canvasWidth - ds.origX, snap(ds.origW + dx)));
      const nh = Math.max(22, Math.min(parsedDesign.canvasHeight - ds.origY, snap(ds.origH + dy)));
      updateElement(ds.elId, { width: nw, height: nh });
    }
  };

  const stopDrag = () => {
    dragStateRef.current = null;
  };

  return (
    <div
      data-testid="ui-canvas-designer"
      className="flex min-h-0 flex-1 overflow-hidden bg-[#101116]"
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
    >
      {/* Columna 1: Paleta de elementos + plantillas + capas */}
      <div className="flex w-44 shrink-0 flex-col border-r border-[#272732] bg-[#14151b] overflow-y-auto p-1.5 space-y-2.5">
        <div>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Añadir elemento sin código
          </div>
          <div className="grid grid-cols-2 gap-1">
            {ELEMENT_PALETTE.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => handleAddElement(item.kind)}
                  className="flex items-center gap-1.5 rounded border border-[#2c2e3b] bg-[#1a1c24] px-2 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-cyan-500/60 hover:bg-[#202432] hover:text-white"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            <span className="flex items-center gap-1">
              <Layers className="h-3 w-3" />
              Capas UI ({parsedDesign.elements.length})
            </span>
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
            {parsedDesign.elements.map((el) => {
              const sel = activeEl?.id === el.id;
              return (
                <button
                  key={el.id}
                  type="button"
                  onClick={() => setSelectedElId(el.id)}
                  className={`flex w-full items-center justify-between rounded border px-2 py-1 text-left text-[11px] ${
                    sel
                      ? 'border-cyan-500/70 bg-cyan-500/15 text-white'
                      : 'border-[#272934] bg-[#181920] text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <span className="truncate font-medium">{el.name}</span>
                  <span className="ml-1 shrink-0 text-[9px] text-zinc-500">{el.kind}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Cambiar plantilla
          </div>
          <div className="space-y-1">
            {UI_CANVAS_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  const clone = structuredClone(tpl.design);
                  setSelectedElId(clone.elements[0]?.id ?? null);
                  commitDesign(clone);
                  setAnimReplayKey((k) => k + 1);
                }}
                className="flex w-full items-center gap-1.5 rounded border border-[#292b36] bg-[#181921] px-2 py-1 text-left text-[10px] text-zinc-300 hover:border-amber-400/50 hover:text-white"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-amber-400" />
                <span className="truncate">{tpl.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Columna 2: Lienzo visual interactivo con arrastre + reproducción de animaciones */}
      <div className="flex min-w-[200px] flex-1 flex-col bg-[#0c0d12]">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#252630] bg-[#13141a] px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-2 text-zinc-300">
            <span className="font-semibold text-cyan-300 whitespace-nowrap">
              Lienzo {parsedDesign.canvasWidth}×{parsedDesign.canvasHeight}px
            </span>
            <span className="hidden xl:inline text-[10px] text-zinc-500">
              Arrastra elementos · Esquina inf. der. escala
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAnimReplayKey((k) => k + 1)}
            className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-600/20 border border-emerald-500/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-600/30 whitespace-nowrap"
          >
            <Play className="h-3 w-3 shrink-0" />
            <span>Reproducir animaciones</span>
          </button>
        </div>

        <div
          ref={stageViewportRef}
          className="flex flex-1 items-center justify-center overflow-hidden p-2 bg-[radial-gradient(#232533_1px,transparent_1px)] [background-size:16px_16px]"
        >
          <div
            ref={stageRef}
            className="relative shrink-0 select-none shadow-2xl"
            style={{ width: displayW, height: displayH }}
          >
            {/* Renderizado HTML/CSS real idéntico al editor y exportación */}
            <div
              key={animReplayKey}
              data-nx-widget={`ui-designer-${animReplayKey}`}
              style={{
                width: parsedDesign.canvasWidth,
                height: parsedDesign.canvasHeight,
                transform: `scale(${previewScale})`,
                transformOrigin: 'top left',
                pointerEvents: 'none',
              }}
            >
              {scopedLive.css && <style>{scopedLive.css}</style>}
              <div
                className="h-full w-full"
                dangerouslySetInnerHTML={{ __html: scopedLive.html }}
              />
            </div>

            {/* Capa transparente interactiva de selección, arrastre y resize */}
            <div
              className="absolute inset-0"
              style={{
                width: parsedDesign.canvasWidth,
                height: parsedDesign.canvasHeight,
                transform: `scale(${previewScale})`,
                transformOrigin: 'top left',
              }}
            >
              {parsedDesign.elements.map((el) => {
                const isSel = activeEl?.id === el.id;
                return (
                  <div
                    key={el.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Seleccionar elemento UI ${el.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedElId(el.id);
                      }
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                      setSelectedElId(el.id);
                      dragStateRef.current = {
                        mode: 'move',
                        elId: el.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: el.x,
                        origY: el.y,
                        origW: el.width,
                        origH: el.height,
                        scale: previewScale,
                      };
                    }}
                    style={{
                      position: 'absolute',
                      left: el.x,
                      top: el.y,
                      width: el.width,
                      height: el.height,
                      zIndex: el.zIndex + 10,
                    }}
                    className={`cursor-move rounded transition-colors ${
                      isSel
                        ? 'ring-2 ring-cyan-400 bg-cyan-400/5'
                        : 'hover:ring-1 hover:ring-cyan-400/50'
                    }`}
                  >
                    {isSel && (
                      <button
                        type="button"
                        aria-label={`Redimensionar ${el.name}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragStateRef.current = {
                            mode: 'resize',
                            elId: el.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: el.x,
                            origY: el.y,
                            origW: el.width,
                            origH: el.height,
                            scale: previewScale,
                          };
                        }}
                        className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-cyan-500 shadow"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Columna 3: Inspector de Propiedades, Acciones sin código y Animaciones */}
      <div className="flex w-56 shrink-0 flex-col border-l border-[#272732] bg-[#14151b]">
        <div className="grid grid-cols-3 gap-0.5 border-b border-[#252630] bg-[#111217] p-1 text-[10px] font-semibold">
          <button
            type="button"
            onClick={() => setRightTab('element')}
            className={`rounded py-1 ${
              rightTab === 'element' ? 'bg-cyan-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Elemento
          </button>
          <button
            type="button"
            onClick={() => setRightTab('anim')}
            className={`rounded py-1 ${
              rightTab === 'anim' ? 'bg-cyan-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Animación
          </button>
          <button
            type="button"
            onClick={() => setRightTab('canvas')}
            className={`rounded py-1 ${
              rightTab === 'canvas' ? 'bg-cyan-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Lienzo
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 text-[11px] space-y-2.5">
          {rightTab === 'canvas' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Ancho (px)</span>
                  <input
                    type="number"
                    min={180}
                    max={1280}
                    value={parsedDesign.canvasWidth}
                    onChange={(e) =>
                      commitDesign({
                        ...parsedDesign,
                        canvasWidth: Math.max(180, Math.min(1280, Number(e.target.value) || 460)),
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Alto (px)</span>
                  <input
                    type="number"
                    min={64}
                    max={720}
                    value={parsedDesign.canvasHeight}
                    onChange={(e) =>
                      commitDesign({
                        ...parsedDesign,
                        canvasHeight: Math.max(64, Math.min(720, Number(e.target.value) || 280)),
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1">
                {[
                  ['Menú 460×280', 460, 280],
                  ['HUD 440×84', 440, 84],
                  ['Modal 360×270', 360, 270],
                  ['Pantalla 640×360', 640, 360],
                ].map(([lbl, w, h]) => (
                  <button
                    key={String(lbl)}
                    type="button"
                    onClick={() =>
                      commitDesign({
                        ...parsedDesign,
                        canvasWidth: Number(w),
                        canvasHeight: Number(h),
                      })
                    }
                    className="rounded border border-[#2d303d] bg-[#1b1d26] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-cyan-500"
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Fondo 1</span>
                  <input
                    type="color"
                    value={parsedDesign.bgColor}
                    onChange={(e) =>
                      commitDesign({ ...parsedDesign, bgColor: e.target.value })
                    }
                    className="h-7 w-full rounded border border-[#2f313e] bg-[#101116]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Fondo 2</span>
                  <input
                    type="color"
                    value={parsedDesign.bgGradientTo}
                    onChange={(e) =>
                      commitDesign({ ...parsedDesign, bgGradientTo: e.target.value })
                    }
                    className="h-7 w-full rounded border border-[#2f313e] bg-[#101116]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Borde</span>
                  <input
                    type="color"
                    value={parsedDesign.borderColor}
                    onChange={(e) =>
                      commitDesign({ ...parsedDesign, borderColor: e.target.value })
                    }
                    className="h-7 w-full rounded border border-[#2f313e] bg-[#101116]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">
                    Opacidad ({Math.round(parsedDesign.bgOpacity * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={parsedDesign.bgOpacity}
                    onChange={(e) =>
                      commitDesign({ ...parsedDesign, bgOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Redondeo ({parsedDesign.borderRadius}px)</span>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={parsedDesign.borderRadius}
                    onChange={(e) =>
                      commitDesign({ ...parsedDesign, borderRadius: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Entrada panel</span>
                  <select
                    value={parsedDesign.containerAnim}
                    onChange={(e) =>
                      commitDesign({
                        ...parsedDesign,
                        containerAnim: e.target.value as UiEntranceAnim,
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-1.5 py-1 text-zinc-100"
                  >
                    {ENTRANCE_ANIMS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Duración (s)</span>
                  <input
                    type="number"
                    min={0.1}
                    max={3}
                    step={0.05}
                    value={parsedDesign.containerAnimDuration}
                    onChange={(e) =>
                      commitDesign({
                        ...parsedDesign,
                        containerAnimDuration: Number(e.target.value) || 0.4,
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
              </div>
            </>
          ) : !activeEl ? (
            <div className="py-8 text-center text-zinc-500">
              Añade o selecciona un elemento en el lienzo para configurarlo.
            </div>
          ) : rightTab === 'anim' ? (
            <>
              <div className="rounded border border-cyan-500/30 bg-cyan-950/20 px-2.5 py-1.5 text-[10px] text-cyan-200">
                Animaciones sin código para <strong>{activeEl.name}</strong>
              </div>

              <label className="block space-y-1">
                <span className="text-[10px] text-zinc-400">Animación de entrada</span>
                <select
                  value={activeEl.entranceAnim}
                  onChange={(e) =>
                    updateElement(activeEl.id, {
                      entranceAnim: e.target.value as UiEntranceAnim,
                    })
                  }
                  className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                >
                  {ENTRANCE_ANIMS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Duración (s)</span>
                  <input
                    type="number"
                    min={0.1}
                    max={4}
                    step={0.05}
                    value={activeEl.entranceDuration}
                    onChange={(e) =>
                      updateElement(activeEl.id, {
                        entranceDuration: Number(e.target.value) || 0.4,
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-zinc-400">Retardo (s)</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={0.05}
                    value={activeEl.entranceDelay}
                    onChange={(e) =>
                      updateElement(activeEl.id, {
                        entranceDelay: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[10px] text-zinc-400">Animación continua (bucle)</span>
                <select
                  value={activeEl.loopAnim}
                  onChange={(e) =>
                    updateElement(activeEl.id, {
                      loopAnim: e.target.value as UiLoopAnim,
                    })
                  }
                  className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                >
                  {LOOP_ANIMS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>

              {activeEl.loopAnim !== 'none' && (
                <label className="block space-y-1">
                  <span className="text-[10px] text-zinc-400">
                    Velocidad del ciclo ({activeEl.loopDuration}s)
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={8}
                    step={0.1}
                    value={activeEl.loopDuration}
                    onChange={(e) =>
                      updateElement(activeEl.id, {
                        loopDuration: Number(e.target.value),
                      })
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[10px] text-zinc-400">Efecto al pasar ratón (Hover)</span>
                <select
                  value={activeEl.hoverEffect}
                  onChange={(e) =>
                    updateElement(activeEl.id, {
                      hoverEffect: e.target.value as UiHoverEffect,
                    })
                  }
                  className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                >
                  {HOVER_EFFECTS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setAnimReplayKey((k) => k + 1)}
                className="w-full rounded bg-emerald-600/25 border border-emerald-500/40 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-600/35"
              >
                Probar animación ahora
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-1">
                <input
                  type="text"
                  aria-label="Nombre del elemento UI"
                  value={activeEl.name}
                  onChange={(e) => updateElement(activeEl.id, { name: e.target.value })}
                  className="min-w-0 flex-1 rounded border border-[#2f313e] bg-[#101116] px-2 py-1 font-semibold text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  aria-label="Duplicar elemento UI"
                  className="rounded border border-[#2f313e] bg-[#1a1b24] p-1 text-zinc-300 hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  aria-label="Eliminar elemento UI"
                  className="rounded border border-[#2f313e] bg-[#1a1b24] p-1 text-zinc-400 hover:border-red-500/50 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {activeEl.kind !== 'panel' && (
                <label className="block space-y-1">
                  <span className="text-[10px] text-zinc-400">Texto visible</span>
                  <input
                    type="text"
                    value={activeEl.text}
                    onChange={(e) => updateElement(activeEl.id, { text: e.target.value })}
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
              )}

              {(activeEl.kind === 'var_badge' || activeEl.kind === 'progress_bar') && (
                <div className="grid grid-cols-2 gap-2 rounded border border-[#272a36] bg-[#181a22] p-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-cyan-300">Variable en vivo</span>
                    <input
                      type="text"
                      list="nx-ui-var-list"
                      value={activeEl.variableName ?? ''}
                      onChange={(e) =>
                        updateElement(activeEl.id, { variableName: e.target.value })
                      }
                      className="w-full rounded border border-[#2f313e] bg-[#101116] px-1.5 py-1 text-zinc-100"
                    />
                    <datalist id="nx-ui-var-list">
                      {variables.map((v) => (
                        <option key={v.id} value={v.name} />
                      ))}
                    </datalist>
                  </label>
                  {activeEl.kind === 'progress_bar' && (
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-400">Valor máximo</span>
                      <input
                        type="number"
                        min={1}
                        value={activeEl.progressMax ?? 100}
                        onChange={(e) =>
                          updateElement(activeEl.id, {
                            progressMax: Math.max(1, Number(e.target.value) || 100),
                          })
                        }
                        className="w-full rounded border border-[#2f313e] bg-[#101116] px-1.5 py-1 text-zinc-100"
                      />
                    </label>
                  )}
                </div>
              )}

              {activeEl.kind === 'audio_slider' && (
                <label className="block space-y-1">
                  <span className="text-[10px] text-cyan-300">Canal de audio controlado</span>
                  <select
                    value={activeEl.audioBus ?? 'music'}
                    onChange={(e) =>
                      updateElement(activeEl.id, {
                        audioBus: e.target.value as 'master' | 'music' | 'sfx' | 'ui',
                      })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  >
                    <option value="master">Maestro</option>
                    <option value="music">Música</option>
                    <option value="sfx">Efectos SFX</option>
                    <option value="ui">Interfaz UI</option>
                  </select>
                </label>
              )}

              {activeEl.kind === 'button' && (
                <div className="space-y-1.5 rounded border border-emerald-500/30 bg-emerald-950/15 p-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold text-emerald-300">
                      Acción al hacer clic (Sin código)
                    </span>
                    <select
                      value={activeEl.actionType ?? 'none'}
                      onChange={(e) =>
                        updateElement(activeEl.id, {
                          actionType: e.target.value as UiActionType,
                        })
                      }
                      className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                    >
                      {ACTION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {activeEl.actionType &&
                    !['none', 'scene.next', 'scene.restart', 'pause.toggle', 'ui.closeSelf'].includes(
                      activeEl.actionType
                    ) && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-zinc-400">
                            {activeEl.actionType === 'scene.load'
                              ? 'Nombre escena'
                              : activeEl.actionType === 'event.emit'
                                ? 'Evento'
                                : activeEl.actionType === 'audio.play'
                                  ? 'Sonido / preset'
                                  : activeEl.actionType.startsWith('var.')
                                    ? 'Variable'
                                    : 'Nombre UI'}
                          </span>
                          <input
                            type="text"
                            list={
                              activeEl.actionType === 'scene.load'
                                ? 'nx-ui-scene-list'
                                : activeEl.actionType.startsWith('var.')
                                  ? 'nx-ui-var-list'
                                  : undefined
                            }
                            value={activeEl.actionParam ?? ''}
                            onChange={(e) =>
                              updateElement(activeEl.id, { actionParam: e.target.value })
                            }
                            placeholder={
                              activeEl.actionType === 'scene.load'
                                ? 'Nivel 1'
                                : activeEl.actionType === 'audio.play'
                                  ? 'click'
                                  : 'nombre'
                            }
                            className="w-full rounded border border-[#2f313e] bg-[#101116] px-1.5 py-1 text-zinc-100"
                          />
                          <datalist id="nx-ui-scene-list">
                            {sceneNames.map((sn) => (
                              <option key={sn} value={sn} />
                            ))}
                          </datalist>
                        </label>
                        {(activeEl.actionType === 'var.add' || activeEl.actionType === 'var.set') && (
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-zinc-400">Valor</span>
                            <input
                              type="text"
                              value={activeEl.actionValue ?? ''}
                              onChange={(e) =>
                                updateElement(activeEl.id, { actionValue: e.target.value })
                              }
                              placeholder="1"
                              className="w-full rounded border border-[#2f313e] bg-[#101116] px-1.5 py-1 text-zinc-100"
                            />
                          </label>
                        )}
                      </div>
                    )}
                </div>
              )}

              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['X', 'x'],
                    ['Y', 'y'],
                    ['An', 'width'],
                    ['Al', 'height'],
                  ] as const
                ).map(([lbl, prop]) => (
                  <label key={prop} className="space-y-0.5">
                    <span className="text-[10px] text-zinc-400">{lbl}</span>
                    <input
                      type="number"
                      value={activeEl[prop]}
                      onChange={(e) =>
                        updateElement(activeEl.id, {
                          [prop]: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full rounded border border-[#2f313e] bg-[#101116] px-1.5 py-1 text-zinc-100"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Fondo</span>
                  <input
                    type="color"
                    value={activeEl.bgColor === 'transparent' ? '#0f172a' : activeEl.bgColor}
                    onChange={(e) => updateElement(activeEl.id, { bgColor: e.target.value })}
                    className="h-7 w-full rounded border border-[#2f313e] bg-[#101116]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Texto</span>
                  <input
                    type="color"
                    value={activeEl.textColor}
                    onChange={(e) => updateElement(activeEl.id, { textColor: e.target.value })}
                    className="h-7 w-full rounded border border-[#2f313e] bg-[#101116]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Borde</span>
                  <input
                    type="color"
                    value={activeEl.borderColor === 'transparent' ? '#38bdf8' : activeEl.borderColor}
                    onChange={(e) =>
                      updateElement(activeEl.id, {
                        borderColor: e.target.value,
                        borderWidth: Math.max(1, activeEl.borderWidth),
                      })
                    }
                    className="h-7 w-full rounded border border-[#2f313e] bg-[#101116]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Tamaño fuente</span>
                  <input
                    type="number"
                    min={9}
                    max={64}
                    value={activeEl.fontSize}
                    onChange={(e) =>
                      updateElement(activeEl.id, { fontSize: Number(e.target.value) || 12 })
                    }
                    className="w-full rounded border border-[#2f313e] bg-[#101116] px-2 py-1 text-zinc-100"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-zinc-400">Redondeo ({activeEl.borderRadius}px)</span>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={activeEl.borderRadius}
                    onChange={(e) =>
                      updateElement(activeEl.id, { borderRadius: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded border border-[#2f313e] bg-[#101116] p-0.5">
                  {(
                    [
                      ['left', AlignLeft],
                      ['center', AlignCenter],
                      ['right', AlignRight],
                    ] as const
                  ).map(([al, Icon]) => (
                    <button
                      key={al}
                      type="button"
                      aria-label={`Alinear ${al}`}
                      onClick={() => updateElement(activeEl.id, { textAlign: al })}
                      className={`rounded p-1 ${
                        activeEl.textAlign === al
                          ? 'bg-cyan-600 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                  <span>Z:</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={activeEl.zIndex}
                    onChange={(e) =>
                      updateElement(activeEl.id, { zIndex: Number(e.target.value) || 1 })
                    }
                    className="w-12 rounded border border-[#2f313e] bg-[#101116] px-1.5 py-0.5 text-zinc-100"
                  />
                </label>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
