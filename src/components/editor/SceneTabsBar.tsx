import React, { useEffect, useRef, useState } from 'react';
import { Copy, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import {
  SCENE_CONTEXT_LABELS,
  SCENE_KIND_LABELS,
  type SceneContextType,
  type SceneData,
  type SceneKind,
} from '../../engine/core/types';
import { resolveSceneContextForKind } from '../../project/models/project';

export interface CreateSceneOptions {
  sceneContext?: SceneContextType;
  makeInitial?: boolean;
}

interface SceneTabsBarProps {
  scenes: SceneData[];
  activeSceneId: string;
  initialSceneId?: string;
  onSelectScene: (sceneId: string) => void;
  onCreateScene: (name: string, kind: SceneKind, options?: CreateSceneOptions) => void;
  onRenameScene: (sceneId: string, nextName: string) => void;
  onDuplicateScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onSetInitialScene: (sceneId: string) => void;
}

export const SceneTabsBar: React.FC<SceneTabsBarProps> = ({
  scenes,
  activeSceneId,
  initialSceneId,
  onSelectScene,
  onCreateScene,
  onRenameScene,
  onDuplicateScene,
  onDeleteScene,
  onSetInitialScene,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<SceneKind>('level');
  const [newContext, setNewContext] = useState<SceneContextType>('gameplay');
  const [makeInitial, setMakeInitial] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const createPopoverRef = useRef<HTMLFormElement | null>(null);
  const createButtonRef = useRef<HTMLButtonElement | null>(null);

  const resolvedInitialId = initialSceneId || scenes[0]?.id;
  const activeScene = scenes.find((s) => s.id === activeSceneId) ?? scenes[0];

  useEffect(() => {
    if (!creating) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !createPopoverRef.current?.contains(target) &&
        !createButtonRef.current?.contains(target)
      ) {
        setCreating(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreating(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [creating]);

  const handleOpenCreate = () => {
    if (creating) {
      setCreating(false);
      return;
    }
    setNewName(`Escena_${String(scenes.length + 1).padStart(2, '0')}`);
    setNewKind('level');
    setNewContext('gameplay');
    setMakeInitial(false);
    setCreating(true);
  };

  const handleKindChange = (kind: SceneKind) => {
    setNewKind(kind);
    setNewContext(resolveSceneContextForKind(kind));
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateScene(trimmed, newKind, {
      sceneContext: newContext,
      makeInitial,
    });
    setCreating(false);
  };

  const startRename = (scene: SceneData) => {
    setEditingSceneId(scene.id);
    setEditingName(scene.name);
  };

  const commitRename = () => {
    if (!editingSceneId) return;
    const trimmed = editingName.trim();
    if (trimmed) {
      onRenameScene(editingSceneId, trimmed);
    }
    setEditingSceneId(null);
  };

  const cancelRename = () => {
    setEditingSceneId(null);
  };

  return (
    <div className="relative z-50 flex h-8 shrink-0 items-center justify-between border-b border-[#2c2c34] bg-[#16161a] px-2 gap-2">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" role="tablist" aria-label="Escenas del proyecto">
        {scenes.map((scene) => {
          const isActive = scene.id === activeSceneId;
          const isInitial = scene.id === resolvedInitialId;
          const isEditing = editingSceneId === scene.id;
          return (
            <div
              key={scene.id}
              className={`group flex items-center gap-1 rounded-t border px-2.5 py-1 text-[11px] transition-colors shrink-0 ${
                isActive
                  ? 'border-[#3a3a46] border-b-[#141416] bg-[#1f1f26] text-zinc-100 font-semibold'
                  : 'border-transparent text-zinc-400 hover:bg-[#1d1d23] hover:text-zinc-200'
              }`}
            >
              {isEditing ? (
                <input
                  type="text"
                  aria-label={`Renombrar escena ${scene.name}`}
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitRename();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelRename();
                    }
                  }}
                  autoFocus
                  className="w-28 rounded border border-blue-500 bg-[#111116] px-1.5 py-0.5 text-[11px] font-medium text-white focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectScene(scene.id)}
                  onDoubleClick={() => startRename(scene)}
                  title="Clic para abrir e inspeccionar propiedades de la escena · Doble clic para renombrar"
                  className="flex items-center gap-1.5 text-left"
                >
                  {isInitial && (
                    <Star
                      className="h-3 w-3 text-amber-400 fill-amber-400 shrink-0"
                      aria-label="Escena inicial"
                    />
                  )}
                  <span className="max-w-32 truncate">{scene.name}</span>
                  <span className="text-[10px] font-normal text-zinc-500">
                    · {SCENE_KIND_LABELS[scene.kind ?? 'level'].split(' ')[0]}
                  </span>
                </button>
              )}

              {!isEditing && (
                <button
                  type="button"
                  onClick={() => startRename(scene)}
                  title={`Renombrar escena ${scene.name}`}
                  aria-label={`Renombrar escena ${scene.name}`}
                  className="ml-0.5 rounded p-0.5 text-zinc-500 opacity-60 group-hover:opacity-100 hover:bg-blue-500/20 hover:text-blue-300"
                >
                  <Pencil className="h-2.5 w-2.5" />
                </button>
              )}

              {scenes.length > 1 && !isEditing && (
                <button
                  type="button"
                  onClick={() => onDeleteScene(scene.id)}
                  title={`Eliminar escena ${scene.name}`}
                  aria-label={`Eliminar escena ${scene.name}`}
                  className="rounded p-0.5 text-zinc-500 opacity-0 group-hover:opacity-100 hover:bg-red-500/20 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          ref={createButtonRef}
          type="button"
          onClick={handleOpenCreate}
          aria-expanded={creating}
          data-testid="new-scene-button"
          title="Añadir nueva escena o panel"
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium shrink-0 ${
            creating
              ? 'border-blue-500/70 bg-blue-600/25 text-white'
              : 'border-[#30303a] bg-[#202026] text-zinc-300 hover:bg-[#2a2a33] hover:text-white'
          }`}
        >
          <Plus className="h-3 w-3 text-blue-400" />
          <span>Nueva escena</span>
        </button>
      </div>

      {activeScene && (
        <div className="flex shrink-0 items-center gap-1">
          {activeScene.id !== resolvedInitialId && (
            <button
              type="button"
              onClick={() => onSetInitialScene(activeScene.id)}
              title="Establecer escena actual como pantalla inicial del juego"
              className="inline-flex items-center gap-1 rounded border border-[#30303a] bg-[#1e1e24] px-2 py-0.5 text-[10px] text-amber-300 hover:bg-[#282831]"
            >
              <Star className="h-3 w-3" />
              <span className="hidden md:inline">Hacer inicial</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onDuplicateScene(activeScene.id)}
            title="Duplicar escena actual"
            aria-label="Duplicar escena actual"
            className="inline-flex items-center gap-1 rounded border border-[#30303a] bg-[#1e1e24] px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-[#282831]"
          >
            <Copy className="h-3 w-3" />
            <span className="hidden md:inline">Duplicar</span>
          </button>
        </div>
      )}

      {creating && (
        <form
          ref={createPopoverRef}
          onSubmit={handleSubmitCreate}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              setCreating(false);
            }
          }}
          data-testid="create-scene-menu"
          className="absolute top-8 left-2 z-50 w-[min(92vw,460px)] rounded-lg border border-[#3e3e4c] bg-[#1b1b22] p-3 shadow-2xl text-xs"
        >
          <div className="mb-2 flex items-center justify-between border-b border-[#2c2c36] pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-300">
              Crear nueva escena
            </span>
            <button
              type="button"
              onClick={() => setCreating(false)}
              aria-label="Cancelar creación de escena"
              className="rounded p-0.5 text-zinc-400 hover:bg-[#2a2a33] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="new-scene-name" className="block text-[11px] text-zinc-400">
                Nombre
              </label>
              <input
                id="new-scene-name"
                type="text"
                aria-label="Nombre de la nueva escena"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Menu_Principal, Nivel_02, Pausa"
                autoFocus
                className="w-full rounded border border-[#343440] bg-[#131317] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-scene-kind" className="block text-[11px] text-zinc-400">
                Tipo de escena
              </label>
              <select
                id="new-scene-kind"
                aria-label="Tipo de escena"
                value={newKind}
                onChange={(e) => handleKindChange(e.target.value as SceneKind)}
                className="w-full rounded border border-[#343440] bg-[#131317] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                {(Object.keys(SCENE_KIND_LABELS) as SceneKind[]).map((k) => (
                  <option key={k} value={k}>
                    {SCENE_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="new-scene-context" className="block text-[11px] text-zinc-400">
                Contexto de ejecución
              </label>
              <select
                id="new-scene-context"
                aria-label="Contexto de la nueva escena"
                value={newContext}
                onChange={(e) => setNewContext(e.target.value as SceneContextType)}
                className="w-full rounded border border-[#343440] bg-[#131317] px-2 py-1.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                {(Object.keys(SCENE_CONTEXT_LABELS) as SceneContextType[]).map((ctxKey) => (
                  <option key={ctxKey} value={ctxKey}>
                    {SCENE_CONTEXT_LABELS[ctxKey]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={makeInitial}
                onChange={(e) => setMakeInitial(e.target.checked)}
                className="rounded border-zinc-600 bg-[#131317] accent-amber-400"
              />
              <span>Establecer como escena inicial</span>
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded border border-[#343440] bg-[#23232c] px-2.5 py-1 text-xs text-zinc-300 hover:bg-[#2c2c38] hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!newName.trim()}
                className="rounded bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
              >
                Crear escena
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};

