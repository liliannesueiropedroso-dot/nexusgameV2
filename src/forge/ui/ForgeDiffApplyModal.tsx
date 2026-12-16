import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileDiff, ShieldAlert, X } from 'lucide-react';
import type { ForgeApplicationPlan } from '../model/forgeTypes';

interface ForgeDiffApplyModalProps {
  open: boolean;
  plan: ForgeApplicationPlan | null;
  onClose: () => void;
  onConfirmApply: (conflictResolution: 'preserve_manual' | 'regenerate_from_forge') => void;
}

export const ForgeDiffApplyModal: React.FC<ForgeDiffApplyModalProps> = ({
  open,
  plan,
  onClose,
  onConfirmApply,
}) => {
  const [resolution, setResolution] = useState<'preserve_manual' | 'regenerate_from_forge'>(
    'preserve_manual'
  );

  if (!open || !plan) return null;

  const creates = plan.diff.filter((d) => d.kind === 'create');
  const modifies = plan.diff.filter((d) => d.kind === 'modify');
  const deletes = plan.diff.filter((d) => d.kind === 'delete');
  const conflicts = plan.diff.filter((d) => d.kind === 'conflict');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forge-diff-apply-title"
    >
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#343440] bg-[#18181e] text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2e2e36] bg-[#1e1e25] px-4 py-3">
          <div className="flex items-center gap-2">
            <FileDiff className="h-4 w-4 text-blue-400" />
            <h2 id="forge-diff-apply-title" className="text-sm font-semibold">
              Previsualizar cambios y aplicar al proyecto NEXUS
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar resumen de cambios"
            className="rounded p-1 text-zinc-400 hover:bg-[#2a2a33] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {/* Resumen numérico */}
          <div className="grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
            <div className="rounded border border-emerald-500/30 bg-emerald-950/20 p-2">
              <div className="text-base font-bold text-emerald-300">{creates.length}</div>
              <div className="text-[10px] text-zinc-400">Crear</div>
            </div>
            <div className="rounded border border-blue-500/30 bg-blue-950/20 p-2">
              <div className="text-base font-bold text-blue-300">{modifies.length}</div>
              <div className="text-[10px] text-zinc-400">Actualizar</div>
            </div>
            <div className="rounded border border-red-500/30 bg-red-950/20 p-2">
              <div className="text-base font-bold text-red-300">{deletes.length}</div>
              <div className="text-[10px] text-zinc-400">Retirar</div>
            </div>
            <div className="rounded border border-amber-500/30 bg-amber-950/20 p-2">
              <div className="text-base font-bold text-amber-300">{conflicts.length}</div>
              <div className="text-[10px] text-zinc-400">Conflictos</div>
            </div>
          </div>

          {!plan.valid && (
            <div className="rounded border border-red-500/40 bg-red-950/30 p-3 text-red-200">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4 text-red-400" />
                <span>Compilación bloqueada por errores de integridad</span>
              </div>
              <ul className="mt-1 list-disc pl-5 text-[11px]">
                {plan.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {plan.divergences.length > 0 && (
            <div className="rounded border border-amber-500/40 bg-amber-950/20 p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <span>
                  Se detectaron {plan.divergences.length} elemento(s) editado(s) manualmente fuera de Forge
                </span>
              </div>
              <div className="flex flex-col gap-1.5 text-[11px]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="conflictRes"
                    checked={resolution === 'preserve_manual'}
                    onChange={() => setResolution('preserve_manual')}
                  />
                  <span>Conservar mis ediciones manuales en la escena (recomendado, no sobrescribe)</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="radio"
                    name="conflictRes"
                    checked={resolution === 'regenerate_from_forge'}
                    onChange={() => setResolution('regenerate_from_forge')}
                  />
                  <span>Regenerar desde Forge (reemplaza las ediciones manuales conflictivas; reversible con Deshacer)</span>
                </label>
              </div>
            </div>
          )}

          {plan.diff.length === 0 ? (
            <div className="rounded border border-[#2f2f39] bg-[#131318] p-4 text-center text-zinc-400">
              El proyecto nativo ya está sincronizado con el documento Forge actual.
            </div>
          ) : (
            <ul className="divide-y divide-[#282832] rounded border border-[#2f2f39] bg-[#131318]">
              {plan.diff.map((item, idx) => (
                <li key={`${item.targetId}_${idx}`} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div>
                    <span className="font-semibold text-zinc-100">{item.label}</span>
                    <p className="text-[11px] text-zinc-400">{item.detail}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                      item.kind === 'create'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : item.kind === 'modify'
                          ? 'bg-blue-500/15 text-blue-300'
                          : item.kind === 'delete'
                            ? 'bg-red-500/15 text-red-300'
                            : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {item.kind === 'create'
                      ? 'Crear'
                      : item.kind === 'modify'
                        ? 'Editar'
                        : item.kind === 'delete'
                          ? 'Quitar'
                          : 'Conflicto'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#2e2e36] bg-[#1a1a21] px-4 py-3 text-xs">
          <span className="text-[11px] text-zinc-400">
            Transacción segura con trazabilidad completa y soporte total de Ctrl+Z Deshacer.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#32323e] px-3 py-1.5 text-zinc-300 hover:bg-[#272731]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!plan.valid}
              onClick={() => onConfirmApply(resolution)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Confirmar y aplicar a Escena</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
