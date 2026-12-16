import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Code2, Plus, Shield, Trash2, X } from 'lucide-react';
import { createId } from '../../utils/id';
import { NexusProCodeEditor } from '../../components/common/NexusProCodeEditor';
import type {
  ForgeCategoryId,
  ForgeCustomCardDef,
  ForgeParamSchema,
  ForgePortDef,
  PortDirection,
  PortFlow,
} from '../model/forgeTypes';
import {
  CUSTOM_CARD_CODE_TEMPLATES,
  validateCustomCardDefinition,
} from '../registry/customCardRuntime';

interface ForgeCustomCardModalProps {
  open: boolean;
  editingCard?: ForgeCustomCardDef | null;
  onClose: () => void;
  onSaveCard: (card: ForgeCustomCardDef, alsoInsertIntoCanvas: boolean) => void;
}

export const ForgeCustomCardModal: React.FC<ForgeCustomCardModalProps> = ({
  open,
  editingCard,
  onClose,
  onSaveCard,
}) => {
  const initialTemplate = CUSTOM_CARD_CODE_TEMPLATES[0];

  const [name, setName] = useState(() => editingCard?.name ?? 'Mi Mecánica JS');
  const [description, setDescription] = useState(
    () => editingCard?.description ?? 'Tarjeta programada reutilizable para el catálogo de NEXUS Forge.'
  );
  const [servesFor, setServesFor] = useState(
    () => editingCard?.servesFor ?? 'Añade comportamiento personalizado ejecutable en tiempo real.'
  );
  const [category, setCategory] = useState<ForgeCategoryId>(() => editingCard?.category ?? 'personalizadas');
  const [dim2d, setDim2d] = useState(() => (editingCard ? editingCard.dimensions.includes('2d') : true));
  const [dim3d, setDim3d] = useState(() => (editingCard ? editingCard.dimensions.includes('3d') : true));
  const [targetScope, setTargetScope] = useState<'object' | 'entity' | 'scene'>(
    () => editingCard?.targetScope ?? 'object'
  );
  const [securityMode, setSecurityMode] = useState<'safe_sandbox' | 'trusted_js'>(
    () => editingCard?.securityMode ?? 'safe_sandbox'
  );
  const [code, setCode] = useState(() => editingCard?.code ?? initialTemplate.code);
  const [ports, setPorts] = useState<ForgePortDef[]>(() =>
    editingCard ? structuredClone(editingCard.ports) : structuredClone(initialTemplate.ports)
  );
  const [params, setParams] = useState<ForgeParamSchema[]>(() =>
    editingCard ? structuredClone(editingCard.params) : structuredClone(initialTemplate.params)
  );

  const candidateCard: ForgeCustomCardDef = useMemo(() => {
    const dims: Array<'2d' | '3d'> = [];
    if (dim2d) dims.push('2d');
    if (dim3d) dims.push('3d');
    const cleanId =
      editingCard?.id ??
      `custom.${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || createId('card')}`;

    return {
      id: cleanId,
      version: editingCard?.version ?? '1.0.0',
      name: name.trim(),
      category,
      kind: 'custom-code',
      description: description.trim(),
      servesFor: servesFor.trim(),
      needsSummary:
        targetScope === 'entity'
          ? 'Crea su propia entidad física conectable mediante puertos'
          : targetScope === 'object'
            ? 'Se conecta a una entidad anfitriona'
            : 'Regla global de escena',
      dimensions: dims,
      ports,
      params,
      code,
      securityMode,
      targetScope,
      createdAt: editingCard?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      provenance: 'user',
      supportsHtml5: true,
    };
  }, [
    editingCard,
    name,
    category,
    description,
    servesFor,
    dim2d,
    dim3d,
    ports,
    params,
    code,
    securityMode,
    targetScope,
  ]);

  const validation = useMemo(() => validateCustomCardDefinition(candidateCard), [candidateCard]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forge-custom-card-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#343440] bg-[#18181e] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2e2e36] bg-[#1e1e25] px-4 py-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-cyan-400" />
            <h2 id="forge-custom-card-title" className="text-sm font-semibold">
              {editingCard ? 'Editar tarjeta con código' : 'Crear tarjeta con código personalizada'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar constructor de tarjeta con código"
            className="rounded p-1 text-zinc-400 hover:bg-[#2b2b34] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenido */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-2">
          {/* Columna izquierda: Metadatos, puertos y parámetros */}
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="cc-template" className="mb-1 block text-[11px] font-medium text-zinc-300">
                Cargar plantilla de inicio
              </label>
              <select
                id="cc-template"
                defaultValue=""
                onChange={(e) => {
                  const tpl = CUSTOM_CARD_CODE_TEMPLATES.find((t) => t.id === e.target.value);
                  if (!tpl) return;
                  setCode(tpl.code);
                  setPorts(structuredClone(tpl.ports));
                  setParams(structuredClone(tpl.params));
                  if (tpl.targetScope) setTargetScope(tpl.targetScope);
                  if (!editingCard) {
                    setName(tpl.label);
                    setDescription(tpl.description);
                  }
                }}
                className="w-full rounded border border-[#30303b] bg-[#111116] px-2.5 py-1.5 text-xs text-zinc-100"
              >
                <option value="" disabled>
                  Elegir plantilla opcional...
                </option>
                {CUSTOM_CARD_CODE_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cc-name" className="mb-1 block text-[11px] font-medium text-zinc-300">
                  Nombre de la tarjeta
                </label>
                <input
                  id="cc-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-[#30303b] bg-[#111116] px-2.5 py-1.5 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label htmlFor="cc-scope" className="mb-1 block text-[11px] font-medium text-zinc-300">
                  Ámbito en runtime
                </label>
                <select
                  id="cc-scope"
                  value={targetScope}
                  onChange={(e) => setTargetScope(e.target.value as 'object' | 'entity' | 'scene')}
                  className="w-full rounded border border-[#30303b] bg-[#111116] px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="object">Adjunto a entidad/objeto</option>
                  <option value="entity">Entidad física propia con puertos</option>
                  <option value="scene">Script global de escena</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cc-serves" className="mb-1 block text-[11px] font-medium text-zinc-300">
                Sirve para (resumen en biblioteca)
              </label>
              <input
                id="cc-serves"
                type="text"
                value={servesFor}
                onChange={(e) => setServesFor(e.target.value)}
                className="w-full rounded border border-[#30303b] bg-[#111116] px-2.5 py-1.5 text-xs text-zinc-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded border border-[#2d2d37] bg-[#131319] p-2">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={dim2d} onChange={(e) => setDim2d(e.target.checked)} />
                <span>Compatible 2D</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={dim3d} onChange={(e) => setDim3d(e.target.checked)} />
                <span>Compatible 3D</span>
              </label>
              <div className="ml-auto flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                <select
                  aria-label="Modo de seguridad"
                  value={securityMode}
                  onChange={(e) => setSecurityMode(e.target.value as 'safe_sandbox' | 'trusted_js')}
                  className="rounded border border-[#30303b] bg-[#111116] px-2 py-1 text-[11px]"
                >
                  <option value="safe_sandbox">Sandbox Seguro</option>
                  <option value="trusted_js">JS Confiable (avisos)</option>
                </select>
              </div>
            </div>

            {/* Puertos tipados */}
            <div className="rounded border border-[#2d2d37] bg-[#14141a] p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Puertos tipados ({ports.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setPorts((prev) => [
                      ...prev,
                      {
                        id: `port_${prev.length + 1}`,
                        label: `Puerto ${prev.length + 1}`,
                        direction: 'out',
                        flow: 'event',
                        valueType: 'custom_signal',
                        cardinality: 'many',
                        dimension: 'any',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded bg-[#262632] px-2 py-0.5 text-[11px] hover:bg-blue-600"
                >
                  <Plus className="h-3 w-3" />
                  <span>Puerto</span>
                </button>
              </div>
              <div className="space-y-1.5">
                {ports.map((p, idx) => (
                  <div key={`${p.id}_${idx}`} className="space-y-1 rounded border border-[#242430] bg-[#101015] p-1.5 text-[11px]">
                    <div className="grid grid-cols-12 items-center gap-1">
                      <input
                        aria-label={`Etiqueta puerto ${idx + 1}`}
                        value={p.label}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                          )
                        }
                        className="col-span-4 rounded border border-[#2e2e39] bg-[#101014] px-1.5 py-1"
                      />
                      <select
                        aria-label={`Dirección puerto ${idx + 1}`}
                        value={p.direction}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, direction: e.target.value as PortDirection } : x
                            )
                          )
                        }
                        className="col-span-3 rounded border border-[#2e2e39] bg-[#101014] px-1 py-1"
                      >
                        <option value="in">Entrada</option>
                        <option value="out">Salida</option>
                      </select>
                      <select
                        aria-label={`Flujo puerto ${idx + 1}`}
                        value={p.flow}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, flow: e.target.value as PortFlow } : x
                            )
                          )
                        }
                        className="col-span-4 rounded border border-[#2e2e39] bg-[#101014] px-1 py-1"
                      >
                        <option value="capability">Capacidad</option>
                        <option value="event">Evento</option>
                        <option value="control">Control</option>
                        <option value="data">Datos</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Eliminar puerto ${p.label}`}
                        onClick={() => setPorts((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 flex justify-center text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-12 items-center gap-1 text-[10px] text-zinc-400">
                      <input
                        aria-label={`ID puerto ${idx + 1}`}
                        value={p.id}
                        placeholder="id_puerto"
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, id: e.target.value.replace(/\s+/g, '_') } : x))
                          )
                        }
                        className="col-span-4 rounded border border-[#262632] bg-[#0d0d12] px-1.5 py-0.5 font-mono text-zinc-200"
                      />
                      <select
                        aria-label={`Tipo de dato puerto ${idx + 1}`}
                        value={p.valueType}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, valueType: e.target.value } : x))
                          )
                        }
                        className="col-span-5 rounded border border-[#262632] bg-[#0d0d12] px-1 py-0.5 text-zinc-200"
                      >
                        <option value="actor_entity">actor_entity (Jugador/NPC)</option>
                        <option value="world_surface">world_surface (Terreno/Suelo)</option>
                        <option value="object_list">object_list (Objetos/Lista)</option>
                        <option value="camera_target">camera_target (Cámara)</option>
                        <option value="custom_signal">custom_signal (Señal)</option>
                        <option value="activate">activate (Control)</option>
                        <option value="collision_event">collision_event (Colisión)</option>
                        <option value="resource_count">resource_count (Recurso)</option>
                      </select>
                      <select
                        aria-label={`Cardinalidad puerto ${idx + 1}`}
                        value={p.cardinality}
                        onChange={(e) =>
                          setPorts((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, cardinality: e.target.value as ForgePortDef['cardinality'] }
                                : x
                            )
                          )
                        }
                        className="col-span-3 rounded border border-[#262632] bg-[#0d0d12] px-1 py-0.5 text-zinc-200"
                      >
                        <option value="one">Uno</option>
                        <option value="many">Varios</option>
                        <option value="optional">Opcional</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Parámetros tipados */}
            <div className="rounded border border-[#2d2d37] bg-[#14141a] p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Parámetros tipados ({params.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setParams((prev) => [
                      ...prev,
                      {
                        key: `param${prev.length + 1}`,
                        label: `Parámetro ${prev.length + 1}`,
                        type: 'number',
                        defaultValue: 10,
                        min: 0,
                        max: 1000,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded bg-[#262632] px-2 py-0.5 text-[11px] hover:bg-blue-600"
                >
                  <Plus className="h-3 w-3" />
                  <span>Parámetro</span>
                </button>
              </div>
              <div className="space-y-1.5">
                {params.map((pr, idx) => (
                  <div key={`${pr.key}_${idx}`} className="grid grid-cols-12 items-center gap-1 text-[11px]">
                    <input
                      aria-label={`Clave parámetro ${idx + 1}`}
                      value={pr.key}
                      onChange={(e) =>
                        setParams((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x))
                        )
                      }
                      className="col-span-4 rounded border border-[#2e2e39] bg-[#101014] px-1.5 py-1 font-mono"
                    />
                    <input
                      aria-label={`Etiqueta parámetro ${idx + 1}`}
                      value={pr.label}
                      onChange={(e) =>
                        setParams((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                        )
                      }
                      className="col-span-4 rounded border border-[#2e2e39] bg-[#101014] px-1.5 py-1"
                    />
                    <input
                      aria-label={`Valor inicial parámetro ${idx + 1}`}
                      value={String(pr.defaultValue ?? '')}
                      onChange={(e) =>
                        setParams((prev) =>
                          prev.map((x, i) => {
                            if (i !== idx) return x;
                            if (x.type === 'number') {
                              return { ...x, defaultValue: Number(e.target.value) || 0 };
                            }
                            if (x.type === 'boolean') {
                              return { ...x, defaultValue: e.target.value === 'true' };
                            }
                            return { ...x, defaultValue: e.target.value } as ForgeParamSchema;
                          })
                        )
                      }
                      className="col-span-3 rounded border border-[#2e2e39] bg-[#101014] px-1.5 py-1"
                    />
                    <button
                      type="button"
                      aria-label={`Eliminar parámetro ${pr.key}`}
                      onClick={() => setParams((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Columna derecha: Editor JS + Seguridad */}
          <div className="flex flex-col space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <label htmlFor="cc-code-editor" className="text-[11px] font-medium text-zinc-300">
                Código JavaScript (hooks: onStart, onUpdate, onCollisionEnter, onClick)
              </label>
              <span className="font-mono text-[10px] text-zinc-400">
                ID: {candidateCard.id}
              </span>
            </div>

            <NexusProCodeEditor
              id="cc-code-editor"
              ariaLabel="Código JavaScript de tarjeta personalizada"
              title={`${name || 'Tarjeta JS'} (.js)`}
              code={code}
              onChange={setCode}
              language="js"
              scope="custom_card"
              securityMode={securityMode}
              declaredPorts={ports}
              declaredParams={params}
              minHeightClass="min-h-[300px]"
              onAddSuggestedParam={(sug) =>
                setParams((prev) =>
                  prev.some((p) => p.key === sug.key)
                    ? prev
                    : [
                        ...prev,
                        {
                          key: sug.key,
                          label: sug.label,
                          type: sug.type,
                          defaultValue: sug.defaultValue,
                          min: 0,
                          max: 1000,
                        } as ForgeParamSchema,
                      ]
                )
              }
            />

            {/* Estado validación y sandbox */}
            <div className="rounded border border-[#2f2f3a] bg-[#14141a] p-2.5 space-y-1">
              {validation.valid ? (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Sintaxis y seguridad verificadas. Lista para guardar y ejecutar en NEXUS.</span>
                </div>
              ) : (
                <ul className="space-y-1 text-[11px] text-red-300">
                  {validation.errors.map((err, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                      <span>{err}</span>
                    </li>
                  ))}
                </ul>
              )}
              {validation.warnings.map((w, i) => (
                <p key={i} className="text-[11px] text-amber-300">
                  Aviso: {w}
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2e2e36] bg-[#1a1a21] px-4 py-3 text-xs">
          <span className="text-[11px] text-zinc-400">
            Se guarda en el catálogo del proyecto y en tu biblioteca personal sin elevar permisos globales.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#32323e] px-3 py-1.5 text-xs text-zinc-300 hover:bg-[#272731]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onSaveCard(candidateCard, false)}
              className="rounded border border-cyan-500/40 bg-cyan-600/20 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-600/35 disabled:opacity-40"
            >
              Guardar en catálogo
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onSaveCard(candidateCard, true)}
              className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
            >
              Guardar e insertar en lienzo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
