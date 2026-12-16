import React, { useMemo, useState } from 'react';
import {
  Blocks,
  ChevronDown,
  ChevronRight,
  Code2,
  GripVertical,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import type {
  ForgeCapabilityDef,
  ForgeCategoryId,
  ForgeCompositeDef,
  ForgeDocument,
} from '../model/forgeTypes';
import {
  getCapabilityDef,
  resolveAllCapabilities,
  searchCapabilities,
} from '../registry/capacityRegistry';
import { BUILTIN_COMPOSITES } from '../registry/compoundBlocks';
import { FORGE_CATEGORY_THEMES } from './forgeTheme';

interface ForgeLibraryPanelProps {
  doc: ForgeDocument;
  selectedNodeId: string | null;
  onInsertCapability: (cap: ForgeCapabilityDef) => void;
  onInsertComposite: (comp: ForgeCompositeDef) => void;
  onToggleFavorite: (cardId: string) => void;
  onOpenCustomCardBuilder: (editingCardId?: string) => void;
}

const ORDERED_CARD_CATEGORIES: ForgeCategoryId[] = [
  'personalizadas',
  'entidades',
  'movimiento',
  'interaccion',
  'combate',
  'estado',
  'economia',
  'tiempo',
  'presentacion',
  'sistemico',
];

export const ForgeLibraryPanel: React.FC<ForgeLibraryPanelProps> = ({
  doc,
  selectedNodeId,
  onInsertCapability,
  onInsertComposite,
  onToggleFavorite,
  onOpenCustomCardBuilder,
}) => {
  const [query, setQuery] = useState('');
  const [filterCompatible, setFilterCompatible] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const selectedNode = doc.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedCap = selectedNode ? getCapabilityDef(selectedNode.definitionId, doc) ?? null : null;

  const allCapabilities = useMemo(() => resolveAllCapabilities(doc), [doc]);

  const filteredCapabilities = useMemo(
    () =>
      searchCapabilities(allCapabilities, {
        query,
        category: 'all',
        dimension: doc.dimension,
        supportOnly: 'all',
        compatibleWithNodePorts: filterCompatible ? selectedCap : null,
        onlyFavorites,
        favoriteIds: doc.favoriteCardIds,
        recentIds: doc.recentCardIds,
      }),
    [
      allCapabilities,
      query,
      doc.dimension,
      filterCompatible,
      selectedCap,
      onlyFavorites,
      doc.favoriteCardIds,
      doc.recentCardIds,
    ]
  );

  const composites = useMemo(() => {
    const all = [...BUILTIN_COMPOSITES, ...doc.userComposites];
    const q = query.trim().toLowerCase();
    return all.filter((comp) => {
      if (doc.dimension !== 'hybrid' && !comp.dimensions.includes(doc.dimension)) {
        return false;
      }
      if (!q) return true;
      return (
        comp.name.toLowerCase().includes(q) ||
        comp.description.toLowerCase().includes(q) ||
        comp.servesFor.toLowerCase().includes(q)
      );
    });
  }, [doc.userComposites, doc.dimension, query]);

  const capabilitiesByCategory = useMemo(() => {
    const groups = new Map<ForgeCategoryId, ForgeCapabilityDef[]>();
    for (const cat of ORDERED_CARD_CATEGORIES) {
      groups.set(cat, []);
    }
    for (const cap of filteredCapabilities) {
      const list = groups.get(cap.category) ?? [];
      list.push(cap);
      groups.set(cap.category, list);
    }
    return groups;
  }, [filteredCapabilities]);

  const favSet = useMemo(() => new Set(doc.favoriteCardIds), [doc.favoriteCardIds]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Cabecera compacta: Crear tarjeta + Buscador + Filtros simples */}
      <div className="border-b border-[#282b37] p-2.5 space-y-2">
        <button
          type="button"
          onClick={() => onOpenCustomCardBuilder()}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-cyan-600/20 border border-cyan-500/45 px-2.5 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-600/35 whitespace-nowrap"
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>+ Crear tarjeta con código</span>
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar tarjetas por nombre o efecto"
            placeholder="Buscar: jugador, saltar, daño, tienda..."
            className="w-full rounded border border-[#2d303d] bg-[#0f1016] py-1.5 pl-7 pr-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-pressed={onlyFavorites}
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                onlyFavorites
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-[#2c2f3b] bg-[#12131a] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Star className="h-3 w-3" />
              <span>Favoritas</span>
            </button>
            {selectedCap && (
              <button
                type="button"
                aria-pressed={filterCompatible}
                onClick={() => setFilterCompatible((v) => !v)}
                className={`rounded border px-2 py-0.5 ${
                  filterCompatible
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-[#2c2f3b] bg-[#12131a] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Compatibles
              </button>
            )}
          </div>
          <span className="font-mono text-[10px] tabular-nums text-zinc-500">
            Arrastra al lienzo
          </span>
        </div>
      </div>

      {/* Lista agrupada por colores y tipos */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2.5">
        {/* Bloques Compuestos */}
        {composites.length > 0 && !onlyFavorites && (
          <section aria-label="Bloques compuestos">
            <button
              type="button"
              onClick={() => toggleGroup('compuestos')}
              className="mb-1 flex w-full items-center justify-between rounded px-1.5 py-1 text-left text-[11px] font-semibold text-blue-200 hover:bg-white/5"
            >
              <span className="flex items-center gap-1.5">
                {collapsedGroups.compuestos ? (
                  <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                )}
                <span className="h-2 w-2 rounded-full bg-blue-400" />
                <span>Bloques rápidos ({composites.length})</span>
              </span>
            </button>
            {!collapsedGroups.compuestos && (
              <div className="space-y-1">
                {composites.map((comp) => (
                  <div
                    key={comp.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/x-nexus-forge-card',
                        JSON.stringify({ kind: 'composite', id: comp.id })
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    title={comp.servesFor}
                    className="group flex cursor-grab items-center justify-between gap-2 rounded-md border border-blue-500/25 bg-[#181b26] px-2 py-1.5 text-xs hover:border-blue-400/60 active:cursor-grabbing"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-blue-300" />
                      <Blocks className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-zinc-100">{comp.name}</div>
                        <div className="truncate text-[10px] text-zinc-400">
                          {comp.nodes.length} tarjetas conectadas
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInsertComposite(comp)}
                      aria-label={`Insertar compuesto ${comp.name}`}
                      className="shrink-0 rounded bg-blue-600/20 p-1 text-blue-200 hover:bg-blue-600 hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Categorías con colores por tipo */}
        {ORDERED_CARD_CATEGORIES.map((catId) => {
          const items = capabilitiesByCategory.get(catId) ?? [];
          if (items.length === 0) return null;
          const theme = FORGE_CATEGORY_THEMES[catId];
          const isCollapsed = Boolean(collapsedGroups[catId]);

          return (
            <section key={catId} aria-label={theme.shortLabel}>
              <button
                type="button"
                onClick={() => toggleGroup(catId)}
                className="mb-1 flex w-full items-center justify-between rounded px-1.5 py-1 text-left text-[11px] font-semibold hover:bg-white/5"
              >
                <span className="flex items-center gap-1.5">
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                  )}
                  <span className={`h-2 w-2 rounded-full ${theme.dotClass}`} />
                  <span className={theme.headerText}>{theme.shortLabel}</span>
                  <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                    · {items.length}
                  </span>
                </span>
              </button>

              {!isCollapsed && (
                <div className="space-y-1">
                  {items.map((cap) => {
                    const dimUnsupported =
                      doc.dimension === '3d'
                        ? cap.support.dim3d === 'unsupported'
                        : cap.support.dim2d === 'unsupported';
                    const isCustom = cap.kind === 'custom-code';
                    const isFav = favSet.has(cap.id);
                    const inCount = cap.ports.filter((p) => p.direction === 'in').length;
                    const outCount = cap.ports.filter((p) => p.direction === 'out').length;

                    return (
                      <div
                        key={cap.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/x-nexus-forge-card',
                            JSON.stringify({ kind: 'capability', id: cap.id })
                          );
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        title={`${cap.servesFor} | Necesita: ${cap.needsSummary}`}
                        className={`group flex cursor-grab items-center justify-between gap-1.5 rounded-md border bg-[#171923] px-2 py-1.5 text-xs transition-colors active:cursor-grabbing ${theme.borderIdle} hover:bg-[#1e2130]`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-zinc-300" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              {isCustom && <Code2 className="h-3 w-3 shrink-0 text-cyan-400" />}
                              <span className="truncate font-medium text-zinc-100">{cap.name}</span>
                            </div>
                            <div className="truncate text-[10px] text-zinc-400">
                              {inCount} ent · {outCount} sal
                              {dimUnsupported ? ' · Solo otra dim.' : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          {isCustom && (
                            <button
                              type="button"
                              onClick={() => onOpenCustomCardBuilder(cap.id)}
                              title="Editar código JS"
                              className="rounded px-1.5 py-0.5 text-[10px] text-cyan-300 hover:bg-cyan-500/20"
                            >
                              JS
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Marcar favorito ${cap.name}`}
                            aria-pressed={isFav}
                            onClick={() => onToggleFavorite(cap.id)}
                            className={`rounded p-1 ${
                              isFav ? 'text-amber-400' : 'text-zinc-600 hover:text-zinc-300'
                            }`}
                          >
                            <Star className={`h-3 w-3 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onInsertCapability(cap)}
                            aria-label={`Insertar capacidad ${cap.name}`}
                            className="rounded bg-white/5 p-1 text-zinc-200 hover:bg-blue-600 hover:text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {filteredCapabilities.length === 0 && composites.length === 0 && (
          <div className="rounded border border-dashed border-[#343440] p-4 text-center text-[11px] text-zinc-400">
            No se encontraron tarjetas con ese filtro.
          </div>
        )}
      </div>
    </div>
  );
};
