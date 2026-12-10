import React, { useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  Sparkles,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Palette,
  Layers,
} from 'lucide-react';
import type { UISkin, UISkinNineSlice } from '../../engine/core/types';
import {
  buildUISkinDiff,
  createDefaultUISkin,
  diagnoseUISkin,
  normalizeUISkin,
  UI_THEME_PRESETS,
  type UIThemeApplyScope,
  type UIThemePreset,
} from '../../engine/ui/skin';
import type { ProjectAssetMeta } from '../../project/models/project';
import { NumericInput } from '../common/NumericInput';

interface UISkinInspectorProps {
  skin?: UISkin;
  assets: ProjectAssetMeta[];
  elementLabel?: string;
  elementRect?: { width: number; height: number };
  onChange: (nextSkin: UISkin) => void;
  onImportFiles?: (files: File[]) => Promise<ProjectAssetMeta[] | void>;
  onApplyToScene?: (
    scope: UIThemeApplyScope,
    skin: UISkin,
    visual?: UIThemePreset['visual']
  ) => void;
}

type SkinSlotKey = 'background' | 'hover' | 'pressed' | 'disabled' | 'icon';

const SLOT_LABELS: Array<{ key: SkinSlotKey; label: string }> = [
  { key: 'background', label: 'Imagen base (Normal)' },
  { key: 'hover', label: 'Hover (Puntero encima)' },
  { key: 'pressed', label: 'Pressed (Pulsado)' },
  { key: 'disabled', label: 'Disabled (Bloqueado)' },
  { key: 'icon', label: 'Ícono opcional' },
];

export const UISkinInspector: React.FC<UISkinInspectorProps> = ({
  skin,
  assets,
  elementLabel = 'Elemento UI',
  elementRect,
  onChange,
  onImportFiles,
  onApplyToScene,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeSlot, setActiveSlot] = useState<SkinSlotKey>('background');
  const [showDiff, setShowDiff] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState<string>('');
  const [batchFeedback, setBatchFeedback] = useState<string | null>(null);

  const imageAssets = useMemo(
    () =>
      assets.filter(
        (a) =>
          a.kind === 'image' ||
          ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(a.format)
      ),
    [assets]
  );
  const knownIds = useMemo(() => new Set(imageAssets.map((a) => a.id)), [imageAssets]);
  const normalized = useMemo(() => normalizeUISkin(skin), [skin]);
  const baseAssetMeta = useMemo(
    () =>
      normalized.background?.assetId
        ? imageAssets.find((a) => a.id === normalized.background?.assetId)
        : undefined,
    [imageAssets, normalized.background?.assetId]
  );

  const diagnostics = useMemo(
    () =>
      diagnoseUISkin(
        skin,
        knownIds,
        elementRect ?? null,
        baseAssetMeta ? { width: baseAssetMeta.width, height: baseAssetMeta.height } : null
      ),
    [skin, knownIds, elementRect, baseAssetMeta]
  );
  const diffLines = useMemo(
    () => buildUISkinDiff(createDefaultUISkin(), normalized),
    [normalized]
  );

  const patchSkin = (patch: Partial<UISkin>) => {
    onChange({
      ...normalized,
      ...patch,
    });
  };

  const assignAssetToSlot = (slot: SkinSlotKey, asset: ProjectAssetMeta | null) => {
    if (!asset) {
      patchSkin({ [slot]: null });
      return;
    }
    patchSkin({
      [slot]: {
        assetId: asset.id,
        src: asset.filename,
      },
    });
  };

  const handleUploadPng = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onImportFiles) return;
    const imported = await onImportFiles(Array.from(files));
    if (Array.isArray(imported) && imported.length > 0) {
      const firstImg = imported.find(
        (a) =>
          a.kind === 'image' ||
          ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(a.format)
      );
      if (firstImg) {
        assignAssetToSlot(activeSlot, firstImg);
      }
    }
  };

  const activePreset = UI_THEME_PRESETS.find((t) => t.id === selectedThemeId);

  const handleBatchApply = (scope: UIThemeApplyScope) => {
    if (!onApplyToScene) return;
    onApplyToScene(scope, normalized, activePreset?.visual);
    const label =
      scope === 'buttons' ? 'botones' : scope === 'panels' ? 'paneles' : 'toda la UI';
    setBatchFeedback(`Aplicado a ${label}`);
    setTimeout(() => setBatchFeedback(null), 2000);
  };

  const currentSlotRef = normalized[activeSlot] ?? null;
  const ns: UISkinNineSlice = normalized.nineSlice ?? {
    top: 12,
    right: 12,
    bottom: 12,
    left: 12,
  };

  return (
    <div
      className="mt-2 space-y-2 rounded-lg border border-indigo-500/30 bg-[#121520] p-2.5"
      data-testid="ui-skin-inspector"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span className="truncate text-[11px] font-semibold text-indigo-200">
            Skin UI / 9-Slice
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowDiff((s) => !s)}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#323646] bg-[#1a1e2b] px-1.5 py-0.5 text-[10px] text-zinc-300 hover:text-white"
          title="Ver código y diff en vivo de UISkin"
        >
          <Code2 className="h-3 w-3 text-sky-400" />
          <span>{showDiff ? 'Ocultar diff' : 'Ver diff'}</span>
        </button>
      </div>

      {/* Slots: background / hover / pressed / disabled / icon */}
      <div className="flex flex-wrap gap-1">
        {SLOT_LABELS.map((s) => {
          const hasImg = Boolean(normalized[s.key]?.assetId);
          const isAct = activeSlot === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveSlot(s.key)}
              className={`rounded border px-1.5 py-0.5 text-[10px] whitespace-nowrap transition ${
                isAct
                  ? 'border-indigo-400 bg-indigo-500/25 font-semibold text-indigo-100'
                  : hasImg
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                    : 'border-[#2f3340] bg-[#171a24] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {s.key === 'background' ? 'Base' : s.key}
              {hasImg ? ' ●' : ''}
            </button>
          );
        })}
      </div>

      {/* Selector de imagen + botón Añadir imagen */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] text-zinc-400">
          <span className="truncate">
            {SLOT_LABELS.find((x) => x.key === activeSlot)?.label} · {elementLabel}
          </span>
          {currentSlotRef && (
            <button
              type="button"
              aria-label={`Quitar imagen de ${activeSlot}`}
              onClick={() => assignAssetToSlot(activeSlot, null)}
              className="inline-flex shrink-0 items-center gap-0.5 text-rose-400 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              <span>Quitar</span>
            </button>
          )}
        </div>

        <div className="flex gap-1">
          <select
            aria-label={`Imagen para ${activeSlot} de UI`}
            value={currentSlotRef?.assetId ?? ''}
            onChange={(e) => {
              const id = e.target.value;
              if (!id) {
                assignAssetToSlot(activeSlot, null);
                return;
              }
              const found = imageAssets.find((a) => a.id === id);
              assignAssetToSlot(
                activeSlot,
                found ?? {
                  id,
                  name: id,
                  filename: id,
                  mimeType: 'image/png',
                  format: 'png',
                  kind: 'image',
                  size: 0,
                  width: 64,
                  height: 64,
                  thumbnailDataUrl: '',
                  createdAt: Date.now(),
                }
              );
            }}
            className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
          >
            <option value="">(Procedural sin imagen)</option>
            {imageAssets.map((a) => (
              <option key={a.id} value={a.id}>
                🖼 {a.name} ({a.width}×{a.height})
              </option>
            ))}
          </select>

          {onImportFiles && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  void handleUploadPng(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                aria-label="Añadir imagen PNG a Skin UI"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500"
              >
                <ImagePlus className="h-3 w-3" />
                <span>Añadir PNG</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Modo + 9-slice + tint cuando hay imagen base o secundaria */}
      {(normalized.background || currentSlotRef) && (
        <div className="space-y-1.5 border-t border-indigo-500/20 pt-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label htmlFor="ui-skin-mode" className="block text-[10px] text-zinc-400">
                Modo de escala
              </label>
              <select
                id="ui-skin-mode"
                value={normalized.imageMode ?? 'nine_slice'}
                onChange={(e) =>
                  patchSkin({
                    imageMode: e.target.value as UISkin['imageMode'],
                  })
                }
                className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
              >
                <option value="nine_slice">9-Slice (esquinas fijas)</option>
                <option value="stretch">Estirar (Stretch)</option>
                <option value="tile">Mosaico (Tile)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ui-skin-tint" className="block text-[10px] text-zinc-400">
                Tinte imagen
              </label>
              <input
                id="ui-skin-tint"
                type="color"
                value={normalized.tint ?? '#ffffff'}
                onChange={(e) => patchSkin({ tint: e.target.value })}
                className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
              />
            </div>
          </div>

          {normalized.imageMode === 'nine_slice' && (
            <div className="space-y-1">
              <div className="text-[10px] text-zinc-400">
                Márgenes 9-Slice (px protegidos de esquinas)
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                  <div key={side} className="space-y-0.5">
                    <span className="block text-[9px] uppercase text-zinc-500">
                      {side === 'top'
                        ? 'Sup'
                        : side === 'right'
                          ? 'Der'
                          : side === 'bottom'
                            ? 'Inf'
                            : 'Izq'}
                    </span>
                    <NumericInput
                      aria-label={`9-slice ${side}`}
                      min={0}
                      max={256}
                      step={1}
                      value={ns[side]}
                      onChange={(val) =>
                        patchSkin({
                          nineSlice: {
                            ...ns,
                            [side]: Math.max(0, Math.round(val)),
                          },
                        })
                      }
                      className="w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-zinc-100"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Temas UI y aplicación por lote */}
      {onApplyToScene && (
        <div className="space-y-1.5 border-t border-indigo-500/20 pt-1.5">
          <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Palette className="h-3 w-3 text-indigo-400" />
              Tema / Lote de escena
            </span>
            {batchFeedback && (
              <span className="font-medium text-emerald-300">{batchFeedback}</span>
            )}
          </div>
          <div className="flex gap-1">
            <select
              aria-label="Tema UI predefinido"
              value={selectedThemeId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedThemeId(id);
                const found = UI_THEME_PRESETS.find((t) => t.id === id);
                if (found) {
                  patchSkin({
                    ...found.skin,
                    background: normalized.background,
                    hover: normalized.hover,
                    pressed: normalized.pressed,
                    disabled: normalized.disabled,
                    icon: normalized.icon,
                  });
                }
              }}
              className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-[11px] text-zinc-100"
            >
              <option value="">(Skin actual personalizado)</option>
              {UI_THEME_PRESETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => handleBatchApply('buttons')}
              className="inline-flex items-center justify-center gap-1 rounded border border-[#2f3340] bg-[#171a24] px-1.5 py-1 text-[10px] text-zinc-200 hover:border-indigo-400/60 hover:text-white"
              title="Aplicar este skin/tema a todos los botones de la escena"
            >
              <Layers className="h-2.5 w-2.5 text-indigo-300" />
              <span>A botones</span>
            </button>
            <button
              type="button"
              onClick={() => handleBatchApply('panels')}
              className="inline-flex items-center justify-center gap-1 rounded border border-[#2f3340] bg-[#171a24] px-1.5 py-1 text-[10px] text-zinc-200 hover:border-indigo-400/60 hover:text-white"
              title="Aplicar este skin/tema a todos los paneles de la escena"
            >
              <span>A paneles</span>
            </button>
            <button
              type="button"
              onClick={() => handleBatchApply('all_ui')}
              className="inline-flex items-center justify-center gap-1 rounded border border-indigo-500/40 bg-indigo-950/35 px-1.5 py-1 text-[10px] font-medium text-indigo-200 hover:bg-indigo-900/50"
              title="Aplicar este skin/tema a toda la UI de la escena"
            >
              <span>Toda UI</span>
            </button>
          </div>
        </div>
      )}

      {/* Diagnóstico y corrección en vivo */}
      {diagnostics.length > 0 && (
        <div className="space-y-1">
          {diagnostics.map((d, idx) => (
            <div
              key={`${d.code}-${idx}`}
              className={`flex items-start justify-between gap-2 rounded border px-2 py-1 text-[10px] ${
                d.severity === 'error'
                  ? 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                  : d.severity === 'warning'
                    ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                    : 'border-zinc-700/60 bg-zinc-900/50 text-zinc-300'
              }`}
            >
              <div className="flex items-start gap-1.5">
                {d.severity === 'info' ? (
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-sky-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                )}
                <span>{d.message}</span>
              </div>
              {d.suggestedPatch && (
                <button
                  type="button"
                  onClick={() => patchSkin(d.suggestedPatch!)}
                  className="shrink-0 whitespace-nowrap rounded bg-amber-500/25 px-1.5 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/40"
                >
                  Corregir
                </button>
              )}
              {d.code === 'unimported_asset' && onImportFiles && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 whitespace-nowrap rounded bg-rose-500/30 px-1.5 py-0.5 font-semibold text-rose-100 hover:bg-rose-500/45"
                >
                  Importar PNG
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Vista diff en vivo */}
      {showDiff && (
        <div className="rounded border border-[#2c3142] bg-[#0b0d14] p-2 font-mono text-[10px]">
          <div className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-zinc-400">
            Estado UISkin (Diff vivo)
          </div>
          {diffLines.map((line) => (
            <div
              key={line.key}
              className={`flex flex-wrap gap-1 py-0.5 ${
                line.changed ? 'text-emerald-300' : 'text-zinc-500'
              }`}
            >
              <span className="text-sky-300">{line.key}:</span>
              {line.changed ? (
                <>
                  <span className="line-through text-rose-400/80">{line.before}</span>
                  <span>→</span>
                  <span className="text-emerald-300">{line.after}</span>
                </>
              ) : (
                <span>{line.after}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
