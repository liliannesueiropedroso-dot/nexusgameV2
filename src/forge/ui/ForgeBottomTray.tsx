import React, { useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ShieldCheck, Wrench } from 'lucide-react';
import type {
  ExecutionTraceEntry,
  ForgeDiagnostic,
  ForgeValidationReport,
  ForgeValidationTier,
} from '../model/forgeTypes';

interface ForgeBottomTrayProps {
  validation: ForgeValidationReport;
  traces: ExecutionTraceEntry[];
  onApplyQuickFix: (diag: ForgeDiagnostic) => void;
  onAutoFixAll?: () => void;
  onJumpToNodeFromTrace: (nodeId?: string) => void;
}

type TrayTab = 'diagnostics' | 'coverage' | 'traces';

const TIER_LABELS: Array<{ key: ForgeValidationTier; label: string }> = [
  { key: 'structural', label: '1. Estructural' },
  { key: 'connected', label: '2. Conectado' },
  { key: 'compatible', label: '3. Compatible' },
  { key: 'simulable', label: '4. Simulable' },
  { key: 'reachable', label: '5. Alcanzable' },
  { key: 'tested', label: '6. Probado' },
  { key: 'exportable', label: '7. Exportable' },
];

export const ForgeBottomTray: React.FC<ForgeBottomTrayProps> = ({
  validation,
  traces,
  onApplyQuickFix,
  onAutoFixAll,
  onJumpToNodeFromTrace,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<TrayTab>('diagnostics');
  const quickFixCount = validation.diagnostics.filter((d) => Boolean(d.quickFix)).length;

  return (
    <section
      aria-label="Bandeja de validación, cobertura y trazas de Forge"
      className="shrink-0 border-t border-[#262936] bg-[#14161e] text-xs"
    >
      {/* Cabecera compacta de 1 línea */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-zinc-200 hover:bg-[#222532]"
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            <span>Estado</span>
          </button>

          <span
            className={`font-mono text-[11px] tabular-nums ${
              validation.errorCount > 0
                ? 'text-rose-300'
                : validation.warningCount > 0
                  ? 'text-amber-300'
                  : 'text-emerald-300'
            }`}
          >
            Errores: {validation.errorCount} · Avisos: {validation.warningCount}
          </span>

          <span className="hidden md:inline text-[11px] text-zinc-400">
            · {validation.highestReliableClaim}
          </span>

          {quickFixCount > 0 && onAutoFixAll && (
            <button
              type="button"
              onClick={onAutoFixAll}
              className="inline-flex items-center gap-1 rounded bg-emerald-600/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-600/35 whitespace-nowrap"
            >
              <Wrench className="h-3 w-3" />
              <span>Corregir ({quickFixCount})</span>
            </button>
          )}
        </div>

        {/* Botones de pestañas */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setExpanded((prev) => (tab === 'diagnostics' ? !prev : true));
              setTab('diagnostics');
            }}
            className={`rounded px-2 py-0.5 text-[11px] whitespace-nowrap ${
              expanded && tab === 'diagnostics'
                ? 'bg-sky-600/25 text-sky-200'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Validación ({validation.diagnostics.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setExpanded((prev) => (tab === 'coverage' ? !prev : true));
              setTab('coverage');
            }}
            className={`rounded px-2 py-0.5 text-[11px] whitespace-nowrap ${
              expanded && tab === 'coverage'
                ? 'bg-sky-600/25 text-sky-200'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Cobertura 2D/3D/HTML5
          </button>
          <button
            type="button"
            onClick={() => {
              setExpanded((prev) => (tab === 'traces' ? !prev : true));
              setTab('traces');
            }}
            className={`rounded px-2 py-0.5 text-[11px] whitespace-nowrap ${
              expanded && tab === 'traces'
                ? 'bg-sky-600/25 text-sky-200'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Trazas ({traces.length})
          </button>
        </div>
      </div>

      {expanded && (
        <div className="h-36 overflow-y-auto border-t border-[#26262f] bg-[#121217] px-3 py-2">
          {tab === 'diagnostics' && (
            <div className="space-y-1.5">
              {/* Tira de 7 niveles */}
              <div className="flex flex-wrap gap-1.5 pb-1">
                {TIER_LABELS.map((t) => {
                  const st = validation.tiers[t.key];
                  return (
                    <span
                      key={t.key}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
                        st === 'pass'
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                          : st === 'warn'
                            ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                            : st === 'fail'
                              ? 'border-red-500/35 bg-red-500/10 text-red-300'
                              : 'border-[#2f2f38] bg-[#1a1a21] text-zinc-400'
                      }`}
                    >
                      {t.label}: {st === 'pass' ? 'OK' : st === 'warn' ? 'Aviso' : st === 'fail' ? 'Fallo' : 'Pendiente'}
                    </span>
                  );
                })}
              </div>

              {validation.diagnostics.length === 0 ? (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Sin hallazgos pendientes en los niveles evaluados.</span>
                </div>
              ) : (
                <ul className="space-y-1">
                  {validation.diagnostics.map((d, idx) => (
                    <li
                      key={`${d.code}_${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#282832] bg-[#18181f] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {d.severity === 'error' ? (
                            <AlertTriangle className="h-3 w-3 shrink-0 text-red-400" />
                          ) : (
                            <ShieldCheck className="h-3 w-3 shrink-0 text-amber-400" />
                          )}
                          <span className="font-mono text-[10px] text-zinc-400">[{d.code}]</span>
                          <strong className="text-zinc-100">{d.location}:</strong>
                          <span className="text-zinc-300">{d.explanation}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {d.nodeId && (
                          <button
                            type="button"
                            onClick={() => onJumpToNodeFromTrace(d.nodeId)}
                            className="rounded border border-[#32323d] px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-[#24242f]"
                          >
                            Ir al nodo
                          </button>
                        )}
                        {d.quickFix && (
                          <button
                            type="button"
                            onClick={() => onApplyQuickFix(d)}
                            className="inline-flex items-center gap-1 rounded bg-blue-600/25 px-2 py-0.5 text-[10px] font-medium text-blue-200 hover:bg-blue-600/40"
                          >
                            <Wrench className="h-3 w-3" />
                            <span>{d.quickFix.label}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'coverage' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px]">
              <div className="rounded border border-[#2c2c36] bg-[#18181f] p-2">
                <div className="text-zinc-400">Runtime 2D</div>
                <div className="font-semibold text-zinc-100">{validation.supportSummary.dim2d}</div>
              </div>
              <div className="rounded border border-[#2c2c36] bg-[#18181f] p-2">
                <div className="text-zinc-400">Runtime 3D</div>
                <div className="font-semibold text-zinc-100">{validation.supportSummary.dim3d}</div>
              </div>
              <div className="rounded border border-[#2c2c36] bg-[#18181f] p-2">
                <div className="text-zinc-400">Simulación Headless</div>
                <div className="font-semibold text-zinc-100">{validation.supportSummary.headless}</div>
              </div>
              <div className="rounded border border-[#2c2c36] bg-[#18181f] p-2">
                <div className="text-zinc-400">Compilador HTML5</div>
                <div className="font-semibold text-zinc-100">{validation.supportSummary.html5}</div>
              </div>
            </div>
          )}

          {tab === 'traces' && (
            <div className="space-y-1">
              {traces.length === 0 ? (
                <p className="text-[11px] text-zinc-400">
                  Pulsa &quot;Probar&quot; para capturar trazas reales de ticks, reglas, colisiones y cambios de variables.
                </p>
              ) : (
                traces
                  .slice()
                  .reverse()
                  .map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => onJumpToNodeFromTrace(tr.forgeNodeId)}
                      className="flex w-full items-center justify-between gap-2 rounded border border-[#262630] bg-[#18181f] px-2.5 py-1 text-left text-[11px] hover:border-blue-500/40"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Activity className="h-3 w-3 shrink-0 text-cyan-400" />
                        <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                          t={tr.tick} ({tr.timeSec}s)
                        </span>
                        <span className="rounded bg-[#252530] px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                          {tr.eventReceived}
                        </span>
                        <span className="truncate text-zinc-200">{tr.actionSummary}</span>
                      </div>
                      {tr.forgeNodeId && (
                        <span className="shrink-0 text-[10px] text-blue-300">Ver nodo →</span>
                      )}
                    </button>
                  ))
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
