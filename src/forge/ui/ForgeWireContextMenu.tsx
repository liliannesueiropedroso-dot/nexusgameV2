import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Link2,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildWireContextMenuData,
  getPortFlowTagLabel,
  type WireBridgeAction,
  type WireCompanionBind,
  type WireCompanionSpawn,
  type WireMenuCatalogOption,
  type WireMenuExistingTarget,
} from '../graph/contextWireMenu';
import type { ForgeDocument } from '../model/forgeTypes';
import { FORGE_CATEGORY_THEMES } from './forgeTheme';

export interface WireMenuOpenState {
  originNodeId: string;
  originPortId: string;
  canvasX: number;
  canvasY: number;
  viewportX: number;
  viewportY: number;
}

type SelectableMenuEntry =
  | { kind: 'existing'; item: WireMenuExistingTarget }
  | { kind: 'spawn'; item: WireMenuCatalogOption };

interface ForgeWireContextMenuProps {
  doc: ForgeDocument;
  state: WireMenuOpenState;
  viewportSize: { width: number; height: number };
  onSelectExisting: (targetNodeId: string, targetPortId: string, bridge?: WireBridgeAction) => void;
  onSelectSpawn: (
    capId: string,
    targetPortId: string,
    dropCanvasPos: { x: number; y: number },
    companion?: { bind?: WireCompanionBind; spawn?: WireCompanionSpawn }
  ) => void;
  onOpenCustomCardBuilder: () => void;
  onClose: () => void;
}

const MENU_WIDTH = 344;
const MENU_MAX_HEIGHT = 430;

export const ForgeWireContextMenu: React.FC<ForgeWireContextMenuProps> = ({
  doc,
  state,
  viewportSize,
  onSelectExisting,
  onSelectSpawn,
  onOpenCustomCardBuilder,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [showOtherCompatible, setShowOtherCompatible] = useState(true);
  const [showRedundant, setShowRedundant] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const menuData = useMemo(
    () => buildWireContextMenuData(doc, state.originNodeId, state.originPortId, query),
    [doc, state.originNodeId, state.originPortId, query]
  );

  // Posicionar el menú justo en la punta del cable, siempre dentro del viewport visible
  const menuPosition = useMemo(() => {
    const pad = 12;
    const vw = Math.max(420, viewportSize.width || 900);
    const vh = Math.max(460, viewportSize.height || 600);
    const left = Math.max(pad, Math.min(state.viewportX + 10, vw - MENU_WIDTH - pad));
    const top = Math.max(pad, Math.min(state.viewportY - 18, vh - MENU_MAX_HEIGHT - pad));
    return { left, top };
  }, [state.viewportX, state.viewportY, viewportSize.width, viewportSize.height]);

  const flatSelectable = useMemo<SelectableMenuEntry[]>(() => {
    if (!menuData) return [];
    const list: SelectableMenuEntry[] = [];
    for (const ex of menuData.existingTargets) {
      list.push({ kind: 'existing', item: ex });
    }
    for (const rec of menuData.recommendedOptions) {
      list.push({ kind: 'spawn', item: rec });
    }
    if (showOtherCompatible || query.trim().length > 0) {
      for (const comp of menuData.compatibleOptions) {
        list.push({ kind: 'spawn', item: comp });
      }
    }
    if (showRedundant || query.trim().length > 0) {
      for (const red of menuData.redundantOptions) {
        list.push({ kind: 'spawn', item: red });
      }
    }
    return list;
  }, [menuData, showOtherCompatible, showRedundant, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, state.originNodeId, state.originPortId]);

  useEffect(() => {
    const t = setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => clearTimeout(t);
  }, [state.originNodeId, state.originPortId]);

  if (!menuData) return null;

  const {
    originNode,
    originPort,
    contextSummary,
    existingTargets,
    recommendedOptions,
    compatibleOptions,
    redundantOptions,
  } = menuData;

  const triggerEntry = (entry: SelectableMenuEntry) => {
    if (entry.kind === 'existing') {
      onSelectExisting(entry.item.nodeId, entry.item.port.id, entry.item.bridge);
    } else {
      onSelectSpawn(
        entry.item.cap.id,
        entry.item.targetPort.id,
        {
          x: state.canvasX,
          y: state.canvasY,
        },
        entry.item.companionBind || entry.item.companionSpawn
          ? {
              bind: entry.item.companionBind,
              spawn: entry.item.companionSpawn,
            }
          : undefined
      );
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatSelectable.length === 0 ? 0 : (prev + 1) % flatSelectable.length
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatSelectable.length === 0
          ? 0
          : (prev - 1 + flatSelectable.length) % flatSelectable.length
      );
      return;
    }
    if (e.key === 'Enter' && flatSelectable.length > 0) {
      e.preventDefault();
      const picked = flatSelectable[Math.min(activeIndex, flatSelectable.length - 1)];
      if (picked) triggerEntry(picked);
    }
  };

  const contextChips: string[] = [];
  if (contextSummary.upstreamLabels.length > 0) {
    contextChips.push(`Antes: ${contextSummary.upstreamLabels.slice(0, 2).join(', ')}`);
  }
  if (contextSummary.downstreamLabels.length > 0) {
    contextChips.push(`Detrás: ${contextSummary.downstreamLabels.slice(0, 2).join(', ')}`);
  }
  if (contextChips.length === 0) {
    contextChips.push(`Sin conexiones previas · Modo ${doc.dimension.toUpperCase()}`);
  }

  let cursorOffset = 0;

  return (
    <div
      data-bp-card="1"
      data-bp-wire-menu="1"
      role="dialog"
      aria-label="Menú inteligente de conexión en punta de cable"
      style={{
        left: menuPosition.left,
        top: menuPosition.top,
        width: MENU_WIDTH,
        maxHeight: MENU_MAX_HEIGHT,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
      className="absolute z-40 flex flex-col overflow-hidden rounded-xl border border-emerald-500/45 bg-[#151822]/98 text-xs text-zinc-100 shadow-2xl backdrop-blur-md"
    >
      {/* Cabecera contextual */}
      <div className="border-b border-[#272b3a] bg-[#1a1e2b] px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {originPort.direction === 'out'
                  ? `Desde salida: ${originNode.label}`
                  : `Hacia entrada: ${originNode.label}`}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-zinc-400">
              Pin <strong className="text-zinc-200">{originPort.label}</strong> (
              {getPortFlowTagLabel(originPort.flow)}) · {contextChips.join(' · ')}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar menú de cable"
            onClick={onClose}
            className="rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Buscador rápido */}
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filtrar tarjetas compatibles para conectar"
            placeholder="Buscar compatible: inventario, cámara, daño..."
            className="w-full rounded-md border border-[#2f3446] bg-[#0e1017] py-1.5 pl-8 pr-2.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Cuerpo desplazable de opciones compatibles */}
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2.5"
      >
        {contextSummary.portSaturatedByLabel ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-[11px] text-amber-200">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Puerto completo (1/1)</span>
            </div>
            <p className="mt-1 text-[10.5px] text-amber-100/90">
              Este conector solo acepta una conexión y ya está unido a{' '}
              <strong>{contextSummary.portSaturatedByLabel}</strong>. Desconecta ese cable primero si quieres cambiarlo.
            </p>
          </div>
        ) : menuData.totalCompatibleCount === 0 ? (
          <div className="rounded-lg border border-[#2a2e3d] bg-[#11131b] p-3 text-center text-[11px] text-zinc-400">
            <p>
              {query.trim()
                ? `No hay tarjetas compatibles con "${query}" para este conector.`
                : `No hay tarjetas compatibles disponibles en modo ${doc.dimension.toUpperCase()} para este puerto.`}
            </p>
          </div>
        ) : (
          <>
            {/* 1. Conectar a tarjetas YA en el lienzo */}
            {existingTargets.length > 0 && (
              <section className="space-y-1">
                <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                  <span className="inline-flex items-center gap-1">
                    <Link2 className="h-3 w-3" />
                    Conectar a tarjeta ya en el lienzo
                  </span>
                  <span className="font-mono text-zinc-500">{existingTargets.length}</span>
                </div>
                <div className="space-y-1">
                  {existingTargets.map((ex) => {
                    const idx = cursorOffset++;
                    const isActive = idx === activeIndex;
                    const theme = FORGE_CATEGORY_THEMES[ex.category];
                    return (
                      <button
                        key={`${ex.nodeId}_${ex.port.id}_${ex.bridge?.viaCapId ?? 'direct'}`}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => onSelectExisting(ex.nodeId, ex.port.id, ex.bridge)}
                        className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-cyan-400/70 bg-cyan-950/35'
                            : 'border-[#272b38] bg-[#11131b] hover:border-cyan-500/50 hover:bg-[#161b28]'
                        }`}
                      >
                        <span
                          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${theme.dotClass}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate font-semibold text-zinc-100">
                              {ex.nodeLabel}
                              {ex.ownerLabel && !ex.contextBadge ? (
                                <span className="ml-1 font-normal text-zinc-400">
                                  ({ex.ownerLabel})
                                </span>
                              ) : null}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              {ex.alreadyInScene && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200">
                                  {ex.contextBadge ?? 'Ya existe en escena'}
                                </span>
                              )}
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium ${
                                  ex.matchType === 'bridge'
                                    ? 'bg-emerald-500/20 text-emerald-200'
                                    : ex.matchType === 'adapter'
                                      ? 'bg-cyan-500/20 text-cyan-200'
                                      : 'bg-emerald-500/20 text-emerald-200'
                                }`}
                              >
                                {ex.matchType === 'bridge'
                                  ? `Puente + ${ex.bridge?.viaCapName.split('/')[0].trim() ?? 'Auto'}`
                                  : ex.matchType === 'adapter'
                                    ? 'Auto-adapta'
                                    : 'Directo'}
                              </span>
                            </div>
                          </div>
                          <p className="mt-0.5 truncate text-[10px] text-cyan-200/80">
                            {ex.bridge ? (
                              <span>{ex.contextHint}</span>
                            ) : (
                              <>
                                Pin: <strong>{ex.port.label}</strong> ({ex.contextHint})
                              </>
                            )}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 2. Recomendadas de forma inteligente según el grafo conectado */}
            {recommendedOptions.length > 0 && (
              <section className="space-y-1">
                <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    Recomendado aquí (según lo conectado)
                  </span>
                  <span className="font-mono text-zinc-500">{recommendedOptions.length}</span>
                </div>
                <div className="space-y-1">
                  {recommendedOptions.map((opt) => {
                    const idx = cursorOffset++;
                    const isActive = idx === activeIndex;
                    const theme = FORGE_CATEGORY_THEMES[opt.cap.category];
                    const companionPayload =
                      opt.companionBind || opt.companionSpawn
                        ? { bind: opt.companionBind, spawn: opt.companionSpawn }
                        : undefined;
                    return (
                      <button
                        key={opt.optionKey}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() =>
                          onSelectSpawn(
                            opt.cap.id,
                            opt.targetPort.id,
                            {
                              x: state.canvasX,
                              y: state.canvasY,
                            },
                            companionPayload
                          )
                        }
                        className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-emerald-400/75 bg-emerald-950/35'
                            : 'border-[#272b38] bg-[#11131b] hover:border-emerald-500/55 hover:bg-[#141a24]'
                        }`}
                      >
                        <span
                          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${theme.dotClass}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate font-semibold text-zinc-100">
                              {opt.cap.name}
                            </span>
                            {opt.contextBadge && (
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                  opt.companionBind
                                    ? 'bg-cyan-500/20 text-cyan-200'
                                    : 'bg-emerald-500/20 text-emerald-200'
                                }`}
                              >
                                {opt.contextBadge}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-zinc-400">
                            {opt.contextReason}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9.5px] text-zinc-500">
                            <Plus className="h-2.5 w-2.5 text-emerald-400" />
                            <span>
                              {opt.companionBind ? (
                                <>
                                  Enlazar <strong className="text-cyan-200">{opt.companionBind.existingNodeLabel}</strong> →{' '}
                                  <strong className="text-zinc-300">{opt.targetPort.label}</strong>
                                </>
                              ) : (
                                <>
                                  Crear y conectar en <strong className="text-zinc-300">{opt.targetPort.label}</strong>
                                </>
                              )}
                            </span>
                            {opt.adapter && (
                              <span className="text-cyan-300">· {opt.adapter.name}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3. Otras tarjetas compatibles del motor (incluye conductas y código JS) */}
            {compatibleOptions.length > 0 && (
              <section className="space-y-1">
                <button
                  type="button"
                  onClick={() => setShowOtherCompatible((v) => !v)}
                  className="flex w-full items-center justify-between rounded px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                >
                  <span className="inline-flex items-center gap-1">
                    {showOtherCompatible ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    Todas las tarjetas compatibles
                  </span>
                  <span className="font-mono text-zinc-500">{compatibleOptions.length}</span>
                </button>
                {(showOtherCompatible || query.trim().length > 0) && (
                  <div className="space-y-1">
                    {compatibleOptions.map((opt) => {
                      const idx = cursorOffset++;
                      const isActive = idx === activeIndex;
                      const theme = FORGE_CATEGORY_THEMES[opt.cap.category];
                      const companionPayload =
                        opt.companionBind || opt.companionSpawn
                          ? { bind: opt.companionBind, spawn: opt.companionSpawn }
                          : undefined;
                      return (
                        <button
                          key={opt.optionKey}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() =>
                            onSelectSpawn(
                              opt.cap.id,
                              opt.targetPort.id,
                              {
                                x: state.canvasX,
                                y: state.canvasY,
                              },
                              companionPayload
                            )
                          }
                          className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                            isActive
                              ? 'border-blue-400/70 bg-blue-950/30'
                              : 'border-[#252834] bg-[#10121a] hover:border-blue-500/45 hover:bg-[#151824]'
                          }`}
                        >
                          <span
                            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${theme.dotClass}`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate font-medium text-zinc-200">
                                {opt.cap.name}
                              </span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] ${
                                  opt.companionSpawn
                                    ? 'bg-violet-500/20 font-medium text-violet-200'
                                    : opt.companionBind
                                      ? 'bg-cyan-500/20 font-medium text-cyan-200'
                                      : 'text-zinc-500'
                                }`}
                              >
                                {opt.contextBadge
                                  ? opt.contextBadge
                                  : opt.cap.kind === 'custom-code'
                                    ? 'Código JS'
                                    : theme.shortLabel}
                              </span>
                            </div>
                            <p className="truncate text-[10px] text-zinc-400">
                              {opt.companionSpawn
                                ? `+ Crea nuevo ${opt.companionSpawn.capName.split('/')[0].trim()} · Pin: ${opt.targetPort.label}`
                                : opt.companionBind
                                  ? `Enlaza ${opt.companionBind.existingNodeLabel} · Pin: ${opt.targetPort.label}`
                                  : `Pin: ${opt.targetPort.label}${opt.adapter ? ` · ${opt.adapter.name}` : ''}`}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* 4. Tarjetas cuya función ya está cubierta en este nodo */}
            {redundantOptions.length > 0 && (
              <section className="space-y-1">
                <button
                  type="button"
                  onClick={() => setShowRedundant((v) => !v)}
                  className="flex w-full items-center justify-between rounded px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300/80 hover:bg-white/5 hover:text-amber-200"
                >
                  <span className="inline-flex items-center gap-1">
                    {showRedundant ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    Ya cubiertas en {originNode.label}
                  </span>
                  <span className="font-mono text-zinc-500">{redundantOptions.length}</span>
                </button>
                {(showRedundant || query.trim().length > 0) && (
                  <div className="space-y-1">
                    {redundantOptions.map((opt) => {
                      const idx = cursorOffset++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={opt.optionKey}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() =>
                            onSelectSpawn(opt.cap.id, opt.targetPort.id, {
                              x: state.canvasX,
                              y: state.canvasY,
                            })
                          }
                          className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left opacity-80 transition-colors ${
                            isActive
                              ? 'border-amber-400/70 bg-amber-950/30 opacity-100'
                              : 'border-[#262833] bg-[#101219] hover:border-amber-500/45 hover:opacity-100'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate font-medium text-zinc-300">
                                {opt.cap.name}
                              </span>
                              <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] text-amber-200">
                                {opt.redundancyWarning ?? 'Ya conectado'}
                              </span>
                            </div>
                            <p className="truncate text-[10px] text-zinc-500">
                              {opt.contextReason}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* Pie rápido: atajos + crear tarjeta con código */}
      <div className="flex items-center justify-between border-t border-[#262a38] bg-[#11131b] px-2.5 py-1.5 text-[10px] text-zinc-400">
        <span>↑/↓ navegar · Enter elegir · Esc cerrar</span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenCustomCardBuilder();
          }}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-cyan-300 hover:bg-cyan-500/15"
        >
          <Code2 className="h-3 w-3" />
          <span>+ Código JS</span>
        </button>
      </div>
    </div>
  );
};
