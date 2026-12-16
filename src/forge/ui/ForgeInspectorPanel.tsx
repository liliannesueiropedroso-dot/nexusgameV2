import React from 'react';
import { AlertTriangle, ArrowLeft, Car, Check, Code2, Film, Lock, Trash2, Unlock, Wrench } from 'lucide-react';
import type { NexusProject } from '../../project/models/project';
import type { AmbiguousPortChoice } from '../solver/dependencySolver';
import {
  type ForgeConfigPrimitive,
  type ForgeDocument,
  type ForgeExternalDivergence,
  type ForgeNode,
  type ForgeNodeVisualBinding,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { FORGE_CATEGORY_THEMES } from './forgeTheme';

interface ForgeInspectorPanelProps {
  project: NexusProject;
  doc: ForgeDocument;
  selectedNode: ForgeNode | null;
  ambiguities: AmbiguousPortChoice[];
  divergences: ForgeExternalDivergence[];
  onBackToPalette: () => void;
  onEditCustomCard?: (cardId: string) => void;
  onOpenVehicleBuilder?: (nodeId: string) => void;
  onOpenAnimFsm?: (nodeId: string) => void;
  onOpenNativeMechanics?: () => void;
  onUpdateNode: (nodeId: string, updater: (prev: ForgeNode) => ForgeNode) => void;
  onRemoveNode: (nodeId: string) => void;
  onResolveAmbiguity: (fromNodeId: string, fromPortId: string, toNodeId: string, toPortId: string) => void;
  onResolveDivergence: (divergence: ForgeExternalDivergence, action: 'adopt' | 'unlink') => void;
}

const CANONICAL_ANIM_ALIASES = ['idle', 'walk', 'run', 'jump', 'fall', 'land'];

export const ForgeInspectorPanel: React.FC<ForgeInspectorPanelProps> = ({
  project,
  doc,
  selectedNode,
  ambiguities,
  divergences,
  onBackToPalette,
  onEditCustomCard,
  onOpenVehicleBuilder,
  onOpenAnimFsm,
  onOpenNativeMechanics,
  onUpdateNode,
  onRemoveNode,
  onResolveAmbiguity,
  onResolveDivergence,
}) => {
  const cap = selectedNode ? getCapabilityDef(selectedNode.definitionId, doc) : undefined;
  const theme = FORGE_CATEGORY_THEMES[cap?.category ?? 'entidades'];
  const activeScene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];

  const handleParamChange = (key: string, val: ForgeConfigPrimitive) => {
    if (!selectedNode) return;
    onUpdateNode(selectedNode.id, (prev) => ({
      ...prev,
      config: { ...prev.config, [key]: val },
    }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-xs">
      {/* Cabecera volver a Tarjetas */}
      <div className="flex items-center justify-between border-b border-[#282b37] px-2.5 py-2">
        <button
          type="button"
          onClick={onBackToPalette}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Volver a Tarjetas</span>
        </button>
        {selectedNode && cap?.kind === 'custom-code' && onEditCustomCard && (
          <button
            type="button"
            onClick={() => onEditCustomCard(cap.id)}
            className="inline-flex items-center gap-1 rounded bg-cyan-600/20 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-600/35"
          >
            <Code2 className="h-3 w-3" />
            <span>Editar JS</span>
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {ambiguities.length > 0 && (
          <section className="rounded border border-amber-500/40 bg-amber-950/20 p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              <span>Elegir conexión ({ambiguities.length})</span>
            </div>
            {ambiguities.map((amb, i) => (
              <div key={i} className="space-y-1 text-[11px]">
                <p className="text-zinc-300">{amb.reason}</p>
                <div className="flex flex-wrap gap-1">
                  {amb.candidates.map((c, j) => {
                    const targetNode = doc.nodes.find(
                      (n) => n.id === (c.fromNodeId === amb.nodeId ? c.toNodeId : c.fromNodeId)
                    );
                    const targetPort = c.fromNodeId === amb.nodeId ? c.toPort : c.fromPort;
                    return (
                      <button
                        key={j}
                        type="button"
                        onClick={() =>
                          onResolveAmbiguity(c.fromNodeId, c.fromPort.id, c.toNodeId, c.toPort.id)
                        }
                        className="rounded bg-blue-600/25 px-2 py-0.5 text-[10px] font-medium text-blue-200 hover:bg-blue-600/40"
                      >
                        Conectar a {targetNode?.label}.{targetPort.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        )}

        {divergences.length > 0 && (
          <section className="rounded border border-amber-500/40 bg-amber-950/15 p-2.5 space-y-2">
            <h3 className="font-semibold text-amber-200">
              Editado en Escena ({divergences.length})
            </h3>
            {divergences.map((div) => (
              <div
                key={div.nativeId}
                className="rounded border border-[#343440] bg-[#14141a] p-2 space-y-1.5 text-[11px]"
              >
                <div className="font-medium text-zinc-100">
                  {div.name} ({div.kind})
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onResolveDivergence(div, 'adopt')}
                    className="rounded bg-emerald-600/25 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-600/40"
                  >
                    Adoptar
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveDivergence(div, 'unlink')}
                    className="rounded border border-[#383844] px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-[#24242f]"
                  >
                    Desvincular
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {!selectedNode ? (
          <div className="rounded border border-dashed border-[#32323d] p-4 text-center text-[11px] text-zinc-400">
            Haz clic o doble clic en cualquier tarjeta del lienzo Blueprint para editar sus parámetros.
          </div>
        ) : (
          <div className="space-y-3">
            <div className={`rounded-md border ${theme.borderIdle} bg-[#181a24] overflow-hidden`}>
              <div className={`flex items-center justify-between px-2.5 py-1.5 ${theme.headerBg}`}>
                <span className={`font-semibold ${theme.headerText}`}>{theme.shortLabel}</span>
                <span className="font-mono text-[10px] text-zinc-300/80">
                  {selectedNode.origin === 'forge-generated' ? 'Auto' : 'Manual'}
                </span>
              </div>

              <div className="p-2.5 space-y-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Nombre de tarjeta</span>
                  <input
                    type="text"
                    value={selectedNode.label}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (prev) => ({ ...prev, label: e.target.value }))
                    }
                    className="w-full rounded border border-[#30303b] bg-[#101218] px-2 py-1 text-xs text-zinc-100"
                  />
                </label>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateNode(selectedNode.id, (prev) => ({ ...prev, locked: !prev.locked }))
                    }
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                      selectedNode.locked
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                        : 'border-[#32323e] bg-[#12131a] text-zinc-300'
                    }`}
                  >
                    {selectedNode.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    <span>{selectedNode.locked ? 'Bloqueado' : 'Permitir variar'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveNode(selectedNode.id)}
                    className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-950/20 px-2 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Eliminar</span>
                  </button>
                </div>

                {/* Acceso directo a herramientas nativas del motor */}
                {selectedNode.definitionId === 'entity.vehicle' && onOpenVehicleBuilder && (
                  <button
                    type="button"
                    onClick={() => onOpenVehicleBuilder(selectedNode.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-600/35"
                  >
                    <Car className="h-3.5 w-3.5" />
                    <span>Abrir Herramienta de Vehículo</span>
                  </button>
                )}

                {selectedNode.ruleSpec && onOpenNativeMechanics && (
                  <button
                    type="button"
                    onClick={onOpenNativeMechanics}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/40 bg-amber-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-600/30"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Editar en Mecánicas Nativas</span>
                  </button>
                )}
              </div>
            </div>

            {cap && cap.params.length > 0 && (
              <section className="rounded-md border border-[#2d303c] bg-[#171923] p-2.5 space-y-2">
                <h3 className="text-[11px] font-semibold text-zinc-200">Parámetros</h3>
                {cap.params.map((param) => {
                  const val = selectedNode.config[param.key] ?? param.defaultValue;
                  if (param.type === 'boolean') {
                    return (
                      <label key={param.key} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-zinc-300">{param.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) => handleParamChange(param.key, e.target.checked)}
                        />
                      </label>
                    );
                  }
                  if (param.type === 'enum') {
                    return (
                      <label key={param.key} className="block space-y-1 text-[11px]">
                        <span className="text-zinc-300">{param.label}</span>
                        <select
                          value={String(val)}
                          onChange={(e) => handleParamChange(param.key, e.target.value)}
                          className="w-full rounded border border-[#30303b] bg-[#101218] px-2 py-1 text-zinc-100"
                        >
                          {param.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  }
                  if (param.type === 'number') {
                    return (
                      <label key={param.key} className="block space-y-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">{param.label}</span>
                          {param.unit && <span className="text-zinc-500">{param.unit}</span>}
                        </div>
                        <input
                          type="number"
                          min={param.min}
                          max={param.max}
                          step={param.step ?? 1}
                          value={Number(val)}
                          onChange={(e) => handleParamChange(param.key, Number(e.target.value))}
                          className="w-full rounded border border-[#30303b] bg-[#101218] px-2 py-1 font-mono tabular-nums text-zinc-100"
                        />
                      </label>
                    );
                  }
                  return (
                    <label key={param.key} className="block space-y-1 text-[11px]">
                      <span className="text-zinc-300">{param.label}</span>
                      <input
                        type={param.type === 'color' ? 'color' : 'text'}
                        value={String(val ?? '')}
                        onChange={(e) => handleParamChange(param.key, e.target.value)}
                        className="w-full rounded border border-[#30303b] bg-[#101218] px-2 py-1 text-zinc-100"
                      />
                    </label>
                  );
                })}
              </section>
            )}

            {selectedNode.visual && (
              <section className="rounded-md border border-[#2d303c] bg-[#171923] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold text-zinc-200">Visual y Animación</h3>
                  <span className="text-[10px] text-zinc-400">
                    {selectedNode.visual.isPlaceholder ? 'Placeholder' : 'Asset real'}
                  </span>
                </div>

                <label className="block space-y-1 text-[11px]">
                  <span className="text-zinc-400">Representación</span>
                  <select
                    value={selectedNode.visual.mode}
                    onChange={(e) => {
                      const mode = e.target.value as ForgeNodeVisualBinding['mode'];
                      onUpdateNode(selectedNode.id, (prev) => ({
                        ...prev,
                        visual: {
                          ...(prev.visual ?? { isPlaceholder: true, animationAliases: {} }),
                          mode,
                          isPlaceholder: mode === 'primitive2d' || mode === 'primitive3d',
                        },
                      }));
                    }}
                    className="w-full rounded border border-[#30303b] bg-[#101218] px-2 py-1 text-zinc-100"
                  >
                    <option value="primitive2d">Primitiva 2D</option>
                    <option value="primitive3d">Primitiva 3D</option>
                    <option value="sprite">Sprite de proyecto</option>
                    <option value="model3d">Modelo 3D (.glb)</option>
                    <option value="prefab">Prefab nativo</option>
                    <option value="none">Invisible (lógico)</option>
                  </select>
                </label>

                {(selectedNode.visual.mode === 'sprite' || selectedNode.visual.mode === 'model3d') && (
                  <label className="block space-y-1 text-[11px]">
                    <span className="text-zinc-400">Recurso del proyecto</span>
                    <select
                      value={selectedNode.visual.assetId ?? ''}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, (prev) => ({
                          ...prev,
                          visual: {
                            ...(prev.visual ?? { mode: 'sprite', isPlaceholder: false, animationAliases: {} }),
                            assetId: e.target.value || null,
                            isPlaceholder: !e.target.value,
                          },
                        }))
                      }
                      className="w-full rounded border border-[#30303b] bg-[#101218] px-2 py-1 text-zinc-100"
                    >
                      <option value="">-- Placeholder hasta elegir --</option>
                      {project.assets
                        .filter((a) =>
                          selectedNode.visual?.mode === 'model3d'
                            ? a.kind === 'model3d'
                            : a.kind !== 'audio' && a.kind !== 'model3d'
                        )
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.format})
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                {(selectedNode.definitionId === 'entity.player' ||
                  selectedNode.definitionId === 'entity.enemy' ||
                  selectedNode.definitionId === 'entity.npc') &&
                  onOpenAnimFsm && (
                    <button
                      type="button"
                      onClick={() => onOpenAnimFsm(selectedNode.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-purple-500/40 bg-purple-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-purple-200 hover:bg-purple-600/35"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>
                        Abrir Máquina de Animaciones (
                        {selectedNode.animStateMachine?.states.length ?? 0} estados)
                      </span>
                    </button>
                  )}

                {cap?.visualContract?.optionalAnimAliases && (
                  <div className="grid grid-cols-2 gap-1 pt-1 border-t border-[#292b36]">
                    {CANONICAL_ANIM_ALIASES.map((alias) => (
                      <label key={alias} className="block">
                        <span className="text-[10px] font-mono text-zinc-400">{alias}</span>
                        <input
                          type="text"
                          value={selectedNode.visual?.animationAliases[alias] ?? ''}
                          placeholder="auto"
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, (prev) => ({
                              ...prev,
                              visual: {
                                ...(prev.visual ?? {
                                  mode: 'primitive2d',
                                  isPlaceholder: true,
                                  animationAliases: {},
                                }),
                                animationAliases: {
                                  ...(prev.visual?.animationAliases ?? {}),
                                  [alias]: e.target.value,
                                },
                              },
                            }))
                          }
                          className="w-full rounded border border-[#2f2f3a] bg-[#101218] px-1.5 py-0.5 text-[10px] text-zinc-100"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </section>
            )}

            {cap && (
              <div className="rounded border border-[#292c38] bg-[#14161f] p-2.5 text-[10.5px] text-zinc-400">
                <strong className="text-zinc-300">Soporte real:</strong> 2D ({cap.support.dim2d}) · 3D ({cap.support.dim3d}) · HTML5 ({cap.support.html5Export})
              </div>
            )}

            {activeScene && doc.provenance.generatedToNative[selectedNode.id] && (
              <div className="flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-950/15 px-2.5 py-1.5 text-[11px] text-emerald-200">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>
                  En Escena &quot;{activeScene.name}&quot; ({doc.provenance.generatedToNative[selectedNode.id].length} obj.)
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
