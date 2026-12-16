import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Dices,
  Download,
  FolderInput,
  GitBranch,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { previewDimensionChangeImpact } from '../graph/graphOperations';
import { describeForgeIntentInSpanish } from '../model/forgeSchema';
import type {
  ForgeDimension,
  ForgeDocument,
  ForgeExternalDivergence,
  ForgeValidationReport,
} from '../model/forgeTypes';

interface ForgeTopBarProps {
  doc: ForgeDocument;
  validation: ForgeValidationReport;
  divergences: ForgeExternalDivergence[];
  hasPendingDiffCount: number;
  isSimulating: boolean;
  onChangeDimension: (dim: ForgeDimension) => void;
  onChangeSeed: (seed: number) => void;
  onImportScene: () => void;
  onAutoWire: () => void;
  onValidate: () => void;
  onGenerateVariations: () => void;
  onRunSimulation: () => void;
  onPlayRealPreview: () => void;
  onOpenApplyDiff: () => void;
  onExportPackage: () => void;
  onImportPackage: () => void;
  onBackToScene: () => void;
}

export const ForgeTopBar: React.FC<ForgeTopBarProps> = ({
  doc,
  validation,
  divergences,
  hasPendingDiffCount,
  isSimulating,
  onChangeDimension,
  onChangeSeed,
  onImportScene,
  onAutoWire,
  onValidate,
  onGenerateVariations,
  onRunSimulation,
  onPlayRealPreview,
  onOpenApplyDiff,
  onExportPackage,
  onImportPackage,
  onBackToScene,
}) => {
  const [pendingDimension, setPendingDimension] = useState<ForgeDimension | null>(null);
  const impact = pendingDimension ? previewDimensionChangeImpact(doc, pendingDimension) : null;

  const activeVariantLabel =
    doc.variants.find((v) => v.id === doc.activeVariantId)?.label ??
    `Base #${String(doc.seed % 1000).padStart(3, '0')}`;

  return (
    <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-[#2e2e36] bg-[#18181d] px-3 py-1.5 text-xs">
      {/* Izquierda: Volver a Escena + Dimensión + Semilla + Variante */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBackToScene}
          className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#222229] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-[#2c2c36] whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Volver a Escena</span>
        </button>

        <div
          className="flex items-center rounded border border-[#2f2f38] bg-[#121216] p-0.5"
          role="group"
          aria-label="Dimensión del proyecto Forge"
        >
          {(['2d', '3d', 'hybrid'] as ForgeDimension[]).map((dim) => {
            const active = doc.dimension === dim;
            return (
              <button
                key={dim}
                type="button"
                onClick={() => {
                  if (dim === doc.dimension) return;
                  if (doc.nodes.length === 0) {
                    onChangeDimension(dim);
                  } else {
                    setPendingDimension(dim);
                  }
                }}
                aria-pressed={active}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:bg-[#22222a] hover:text-zinc-100'
                }`}
              >
                {dim === 'hybrid' ? 'Híbrido' : dim.toUpperCase()}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded border border-[#2f2f38] bg-[#121216] px-2 py-0.5">
          <label htmlFor="forge-seed-input" className="text-[11px] text-zinc-400 whitespace-nowrap">
            Semilla
          </label>
          <input
            id="forge-seed-input"
            type="number"
            min={1}
            value={doc.seed}
            onChange={(e) => onChangeSeed(Number(e.target.value) || 104729)}
            className="w-20 bg-transparent text-[11px] font-mono tabular-nums text-zinc-100 focus:outline-none"
          />
          <button
            type="button"
            title="Generar nueva semilla determinista"
            aria-label="Aleatorizar semilla"
            onClick={() => onChangeSeed(((doc.seed * 1664525 + 1013904223) >>> 0) % 999983 || 424242)}
            className="rounded p-0.5 text-zinc-400 hover:bg-[#25252e] hover:text-zinc-100"
          >
            <Dices className="h-3.5 w-3.5" />
          </button>
        </div>

        <span
          className="inline-flex items-center gap-1 rounded border border-[#2f2f38] bg-[#141419] px-2 py-0.5 text-[11px] font-medium text-zinc-300 tabular-nums whitespace-nowrap"
          title={`Perfil actual: ${describeForgeIntentInSpanish(doc.intent)}`}
        >
          <GitBranch className="h-3 w-3 text-sky-400" />
          <span>{activeVariantLabel}</span>
          <span className="text-zinc-500">· {doc.nodes.length} nodos</span>
        </span>
      </div>

      {/* Derecha: Acciones principales */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onImportScene}
          title="Importar objetos reales de la escena activa como tarjetas conectables en Forge"
          className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#212128] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-[#2a2a33] whitespace-nowrap shrink-0"
        >
          <FolderInput className="h-3.5 w-3.5 text-sky-400" />
          <span>Importar Escena</span>
        </button>

        <button
          type="button"
          onClick={onAutoWire}
          title="Resolver dependencias y proponer cableado tipado explicable"
          className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#212128] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-[#2a2a33] whitespace-nowrap shrink-0"
        >
          <Layers className="h-3.5 w-3.5 text-cyan-400" />
          <span>Auto-cablear</span>
        </button>

        <button
          type="button"
          onClick={onValidate}
          className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#212128] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-[#2a2a33] whitespace-nowrap shrink-0"
        >
          <ShieldCheck
            className={`h-3.5 w-3.5 ${
              validation.errorCount > 0 ? 'text-red-400' : 'text-emerald-400'
            }`}
          />
          <span>Validar</span>
          <span className="font-mono text-[10px] tabular-nums text-zinc-400">
            ({validation.errorCount}E/{validation.warningCount}A)
          </span>
        </button>

        <button
          type="button"
          onClick={onGenerateVariations}
          title="Generar lote de variaciones reproducibles respetando nodos bloqueados"
          className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#212128] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-[#2a2a33] whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>Variar</span>
        </button>

        <button
          type="button"
          onClick={onRunSimulation}
          disabled={isSimulating}
          title="Ejecutar bots de verificación en el runtime headless de NEXUS"
          className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#212128] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-[#2a2a33] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isSimulating ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-400" />
          ) : (
            <Bot className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <span>Simular Bots</span>
        </button>

        <button
          type="button"
          onClick={onPlayRealPreview}
          title="Compilar al proyecto real de NEXUS y abrir la Vista Previa interactiva 2D/3D"
          className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Probar en Juego</span>
        </button>

        <button
          type="button"
          onClick={onOpenApplyDiff}
          className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Aplicar al proyecto</span>
          {(hasPendingDiffCount > 0 || divergences.length > 0) && (
            <span className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
              {divergences.length > 0 ? `${divergences.length} confl.` : `${hasPendingDiffCount}`}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onImportPackage}
          title="Importar paquete .forge.json validado"
          aria-label="Importar paquete Forge"
          className="rounded border border-[#32323c] bg-[#212128] p-1.5 text-zinc-300 hover:bg-[#2b2b34]"
        >
          <Upload className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onExportPackage}
          title="Exportar paquete .forge.json offline"
          aria-label="Exportar paquete Forge"
          className="rounded border border-[#32323c] bg-[#212128] p-1.5 text-zinc-300 hover:bg-[#2b2b34]"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Confirmación previa de compatibilidad antes de cambiar de dimensión */}
      {pendingDimension && impact && (
        <div
          role="dialog"
          aria-label="Confirmar cambio de dimensión en Forge"
          className="absolute left-3 top-12 z-40 w-[420px] max-w-[92vw] rounded-lg border border-[#3a3a46] bg-[#1b1b22] p-3 shadow-2xl"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-semibold text-zinc-100">
                Cambiar dimensión a {pendingDimension.toUpperCase()}
              </p>
              <p className="text-[11px] text-zinc-300">
                Compatibles: <strong>{impact.compatibleCount}</strong> nodos · Incompatibles:{' '}
                <strong>{impact.incompatibleNodes.length}</strong>.
              </p>
              {impact.incompatibleNodes.length > 0 && (
                <ul className="max-h-28 space-y-1 overflow-y-auto rounded border border-amber-500/30 bg-amber-950/20 p-2 text-[11px] text-amber-200">
                  {impact.incompatibleNodes.map((inc) => (
                    <li key={inc.nodeId}>
                      <strong>{inc.label}:</strong> {inc.reason}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDimension(null)}
                  className="rounded border border-[#343440] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-[#262630]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeDimension(pendingDimension);
                    setPendingDimension(null);
                  }}
                  className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
                >
                  Confirmar cambio
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
