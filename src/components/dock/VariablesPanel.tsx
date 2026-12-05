import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  ProjectVariable,
  ProjectVariableType,
  ProjectVariableValue,
  VectorVariableValue,
} from '../../engine/core/types';
import { createId } from '../../utils/id';

interface VariablesPanelProps {
  variables: ProjectVariable[];
  onChangeVariables: (next: ProjectVariable[]) => void;
}

const VARIABLE_TYPE_LABELS: Record<ProjectVariableType, string> = {
  number: 'Número',
  boolean: 'Booleano (Sí/No)',
  string: 'Texto',
  list: 'Lista (Array)',
  table: 'Tabla (Filas)',
  vector: 'Vector (X, Y, Z)',
  color: 'Color (#HEX)',
};

function defaultInitialValueForType(type: ProjectVariableType): ProjectVariableValue {
  switch (type) {
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'string':
      return '';
    case 'list':
      return [];
    case 'table':
      return [];
    case 'vector':
      return { x: 0, y: 0 };
    case 'color':
      return '#38bdf8';
  }
}

export const VariablesPanel: React.FC<VariablesPanelProps> = ({
  variables,
  onChangeVariables,
}) => {
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ProjectVariableType>('number');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    if (!clean) return;
    if (variables.some((v) => v.name === clean)) return;

    const initialValue = defaultInitialValueForType(newType);
    onChangeVariables([
      ...variables,
      {
        id: createId('var'),
        name: clean,
        scope: 'global',
        type: newType,
        initialValue,
      },
    ]);
    setNewName('');
  };

  const patchVariable = (id: string, updater: (v: ProjectVariable) => ProjectVariable) => {
    onChangeVariables(variables.map((item) => (item.id === id ? updater(item) : item)));
  };

  return (
    <div className="flex h-full flex-col p-3 space-y-3 overflow-y-auto">
      <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nombre de variable (ej: inventario, misiones, posicion, color)..."
          aria-label="Nombre de nueva variable"
          className="min-w-48 flex-1 rounded border border-[#32323c] bg-[#141416] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
        />
        <select
          aria-label="Tipo de variable"
          value={newType}
          onChange={(e) => setNewType(e.target.value as ProjectVariableType)}
          className="rounded border border-[#32323c] bg-[#141416] px-2 py-1.5 text-xs text-zinc-100"
        >
          {(Object.keys(VARIABLE_TYPE_LABELS) as ProjectVariableType[]).map((vt) => (
            <option key={vt} value={vt}>
              {VARIABLE_TYPE_LABELS[vt]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Crear variable</span>
        </button>
      </form>

      {variables.length === 0 ? (
        <p className="rounded border border-dashed border-[#32323c] p-4 text-center text-xs text-zinc-500">
          No hay variables declaradas. Crea números, textos, booleanos, listas, tablas, vectores o colores para cualquier género de juego.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border border-[#2c2c34]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1b1b20] text-[11px] text-zinc-400">
              <tr>
                <th className="px-3 py-1.5 font-medium">Nombre</th>
                <th className="px-3 py-1.5 font-medium">Alcance</th>
                <th className="px-3 py-1.5 font-medium">Tipo</th>
                <th className="px-3 py-1.5 font-medium">Valor inicial</th>
                <th className="px-3 py-1.5 font-medium text-center">Persistente</th>
                <th className="px-2 py-1.5 text-right font-medium">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#25252d] bg-[#151519]">
              {variables.map((v) => {
                const vec: VectorVariableValue =
                  v.type === 'vector' && v.initialValue && typeof v.initialValue === 'object' && !Array.isArray(v.initialValue)
                    ? (v.initialValue as VectorVariableValue)
                    : { x: 0, y: 0 };

                return (
                  <tr key={v.id}>
                    <td className="px-3 py-1.5 font-mono text-zinc-100">{v.name}</td>
                    <td className="px-3 py-1.5">
                      <select
                        aria-label={`Alcance de ${v.name}`}
                        value={v.scope}
                        onChange={(e) =>
                          patchVariable(v.id, (item) => ({
                            ...item,
                            scope: e.target.value as ProjectVariable['scope'],
                          }))
                        }
                        className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-xs text-zinc-200"
                      >
                        <option value="global">Global</option>
                        <option value="match">Partida</option>
                        <option value="scene">Escena</option>
                        <option value="object">Objeto</option>
                      </select>
                    </td>
                    <td className="px-3 py-1.5 text-zinc-400">
                      {VARIABLE_TYPE_LABELS[v.type] ?? v.type}
                    </td>
                    <td className="px-3 py-1.5">
                      {v.type === 'boolean' ? (
                        <input
                          type="checkbox"
                          aria-label={`Valor inicial booleano de ${v.name}`}
                          checked={Boolean(v.initialValue)}
                          onChange={(e) =>
                            patchVariable(v.id, (item) => ({
                              ...item,
                              initialValue: e.target.checked,
                            }))
                          }
                          className="accent-blue-500"
                        />
                      ) : v.type === 'color' ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            aria-label={`Color inicial de ${v.name}`}
                            value={typeof v.initialValue === 'string' && v.initialValue.startsWith('#') ? v.initialValue : '#38bdf8'}
                            onChange={(e) =>
                              patchVariable(v.id, (item) => ({ ...item, initialValue: e.target.value }))
                            }
                            className="h-6 w-8 cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
                          />
                          <input
                            type="text"
                            value={String(v.initialValue ?? '#38bdf8')}
                            onChange={(e) =>
                              patchVariable(v.id, (item) => ({ ...item, initialValue: e.target.value }))
                            }
                            className="w-20 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-xs text-zinc-100"
                          />
                        </div>
                      ) : v.type === 'vector' ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            aria-label={`Vector X de ${v.name}`}
                            value={Number(vec.x ?? 0)}
                            onChange={(e) =>
                              patchVariable(v.id, (item) => ({
                                ...item,
                                initialValue: { ...vec, x: Number(e.target.value) || 0 },
                              }))
                            }
                            className="w-14 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-xs text-zinc-100"
                            placeholder="X"
                          />
                          <input
                            type="number"
                            aria-label={`Vector Y de ${v.name}`}
                            value={Number(vec.y ?? 0)}
                            onChange={(e) =>
                              patchVariable(v.id, (item) => ({
                                ...item,
                                initialValue: { ...vec, y: Number(e.target.value) || 0 },
                              }))
                            }
                            className="w-14 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-xs text-zinc-100"
                            placeholder="Y"
                          />
                          <input
                            type="number"
                            aria-label={`Vector Z de ${v.name}`}
                            value={vec.z !== undefined ? Number(vec.z) : 0}
                            onChange={(e) =>
                              patchVariable(v.id, (item) => ({
                                ...item,
                                initialValue: { ...vec, z: Number(e.target.value) || 0 },
                              }))
                            }
                            className="w-14 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-xs text-zinc-100"
                            placeholder="Z"
                          />
                        </div>
                      ) : v.type === 'list' ? (
                        <input
                          type="text"
                          aria-label={`Lista inicial de ${v.name}`}
                          placeholder="item1, item2, item3"
                          value={Array.isArray(v.initialValue) ? v.initialValue.map(String).join(', ') : ''}
                          onChange={(e) => {
                            const items = e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                              .map((s) => (!Number.isNaN(Number(s)) && s !== '' ? Number(s) : s));
                            patchVariable(v.id, (item) => ({ ...item, initialValue: items }));
                          }}
                          className="w-44 rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-xs text-zinc-100"
                        />
                      ) : v.type === 'table' ? (
                        <input
                          type="text"
                          aria-label={`Tabla JSON inicial de ${v.name}`}
                          placeholder='[{"nombre":"Espada","atk":10}]'
                          value={JSON.stringify(Array.isArray(v.initialValue) ? v.initialValue : [])}
                          onChange={(e) => {
                            try {
                              const parsed = JSON.parse(e.target.value);
                              if (Array.isArray(parsed)) {
                                patchVariable(v.id, (item) => ({ ...item, initialValue: parsed }));
                              }
                            } catch {
                              // Ignorar JSON incompleto mientras escribe
                            }
                          }}
                          className="w-48 rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-xs text-zinc-100"
                        />
                      ) : (
                        <input
                          type={v.type === 'number' ? 'number' : 'text'}
                          value={String(v.initialValue ?? '')}
                          onChange={(e) =>
                            patchVariable(v.id, (item) => ({
                              ...item,
                              initialValue:
                                v.type === 'number' ? Number(e.target.value) || 0 : e.target.value,
                            }))
                          }
                          className="w-28 rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-xs text-zinc-100"
                        />
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Variable ${v.name} persistente`}
                        title="Guardar automáticamente el valor entre sesiones (localStorage / SDK portal)"
                        checked={Boolean(v.persistent)}
                        onChange={(e) =>
                          patchVariable(v.id, (item) => ({
                            ...item,
                            persistent: e.target.checked,
                          }))
                        }
                        className="accent-emerald-500"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeVariables(variables.filter((item) => item.id !== v.id))
                        }
                        aria-label={`Eliminar variable ${v.name}`}
                        className="rounded p-1 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
