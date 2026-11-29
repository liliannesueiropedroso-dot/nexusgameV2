import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Download,
  FileArchive,
  Play,
  Plus,
  Power,
  Puzzle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  PLUGIN_STARTER_TEMPLATES,
  evaluatePluginModule,
  exportPluginToZipBlob,
  importPluginFromZipBlob,
} from '../../plugins/pluginSystem';
import type { NexusPluginPackage, NexusPluginScope } from '../../project/models/project';
import { triggerBlobDownload } from '../../export/zipExporter';
import { createId, sanitizeFilename } from '../../utils/id';

interface PluginsPanelProps {
  plugins: NexusPluginPackage[];
  onSavePlugin: (plugin: NexusPluginPackage) => void | Promise<void>;
  onTogglePlugin: (pluginId: string, enabled: boolean) => void | Promise<void>;
  onDeletePlugin: (pluginId: string) => void | Promise<void>;
  onRunPluginTool: (plugin: NexusPluginPackage, toolId: string) => void;
  onNotify?: (type: 'info' | 'success' | 'error', text: string) => void;
}

export const PluginsPanel: React.FC<PluginsPanelProps> = ({
  plugins,
  onSavePlugin,
  onTogglePlugin,
  onDeletePlugin,
  onRunPluginTool,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(plugins[0]?.id ?? null);
  const [creatingCustom, setCreatingCustom] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftScope, setDraftScope] = useState<NexusPluginScope>('editor');
  const [draftCode, setDraftCode] = useState('');
  const [editingCode, setEditingCode] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedPlugin = useMemo(
    () => plugins.find((p) => p.id === selectedId) ?? plugins[0] ?? null,
    [plugins, selectedId]
  );

  const evaluatedMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluatePluginModule>>();
    for (const p of plugins) {
      map.set(p.id, evaluatePluginModule(p));
    }
    return map;
  }, [plugins]);

  const handleSelectPlugin = (plugin: NexusPluginPackage) => {
    setSelectedId(plugin.id);
    setCreatingCustom(false);
    setEditingCode(plugin.code);
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const imported = await importPluginFromZipBlob(file);
      await onSavePlugin(imported);
      setSelectedId(imported.id);
      setEditingCode(imported.code);
      setCreatingCustom(false);
      onNotify?.('success', `Plugin "${imported.name}" instalado desde ${file.name}.`);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'No se pudo importar el plugin .zip.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportZip = async (plugin: NexusPluginPackage) => {
    setBusy(true);
    try {
      const blob = await exportPluginToZipBlob(plugin);
      const fname = `${sanitizeFilename(plugin.name || 'nexus_plugin')}.nexus-plugin.zip`;
      triggerBlobDownload(blob, fname);
      onNotify?.('success', `Plugin "${plugin.name}" exportado como ${fname}.`);
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error ? err.message : 'Error al exportar plugin .zip.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleInstallStarter = async (tpl: (typeof PLUGIN_STARTER_TEMPLATES)[number]) => {
    const now = Date.now();
    const pkg: NexusPluginPackage = {
      id: createId('plg'),
      name: tpl.label,
      version: '1.0.0',
      author: 'NEXUS Starter',
      description: tpl.description,
      entry: 'index.js',
      scope: tpl.scope,
      enabled: true,
      permissions: [...tpl.permissions],
      code: tpl.code,
      source: 'template',
      installedAt: now,
      updatedAt: now,
    };
    await onSavePlugin(pkg);
    setSelectedId(pkg.id);
    setEditingCode(pkg.code);
    setCreatingCustom(false);
    onNotify?.('success', `Plantilla "${pkg.name}" instalada.`);
  };

  const handleOpenNewCustom = () => {
    setCreatingCustom(true);
    setDraftName('Mi Herramienta IA');
    setDraftDesc('Herramienta personalizada creada para acelerar la construcción de escenas.');
    setDraftScope('editor');
    setDraftCode(`nexusPlugin.register({
  name: "Mi Herramienta IA",
  description: "Crea bloques o ejecuta comandos sobre la escena actual.",
  editorTools: [
    {
      id: "run_custom_tool",
      label: "Ejecutar herramienta",
      run: function (editor) {
        editor.runCommand("crear cubo nombre=Plataforma_Plugin x=0 y=1 z=0 sx=4 sy=0.5 sz=4 color=#38bdf8");
        editor.notify("success", "Plataforma generada por plugin.");
      }
    }
  ]
});`);
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    const pkg: NexusPluginPackage = {
      id: createId('plg'),
      name: draftName.trim() || 'Plugin Personalizado',
      version: '1.0.0',
      author: 'NEXUS Creator',
      description: draftDesc.trim() || 'Herramienta personalizada del motor.',
      entry: 'index.js',
      scope: draftScope,
      enabled: true,
      permissions: ['scene:read', 'scene:write', 'commands', 'ui:toolbar', 'runtime:update'],
      code: draftCode,
      source: 'editor',
      installedAt: now,
      updatedAt: now,
    };
    await onSavePlugin(pkg);
    setSelectedId(pkg.id);
    setEditingCode(pkg.code);
    setCreatingCustom(false);
    onNotify?.('success', `Plugin "${pkg.name}" guardado en el motor.`);
  };

  const handleUpdateSelectedCode = async () => {
    if (!selectedPlugin) return;
    const codeToSave = editingCode || selectedPlugin.code;
    await onSavePlugin({
      ...selectedPlugin,
      code: codeToSave,
      updatedAt: Date.now(),
    });
    onNotify?.('success', `Código de "${selectedPlugin.name}" actualizado.`);
  };

  return (
    <div
      className="grid h-full grid-cols-1 gap-2.5 overflow-hidden bg-[#141418] p-2.5 text-xs lg:grid-cols-12"
      data-testid="plugins-panel"
    >
      {/* Columna izquierda: Lista + Importar ZIP + Plantillas */}
      <div className="flex flex-col gap-2 overflow-y-auto rounded border border-[#292933] bg-[#18181e] p-2 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#272731] pb-2">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
            <Puzzle className="h-3.5 w-3.5 text-violet-400" />
            <span>Plugins y Herramientas ({plugins.length})</span>
          </div>

          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => void handleImportZip(e)}
              className="hidden"
              data-testid="plugin-import-zip-input"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              data-testid="plugin-import-zip-btn"
              className="inline-flex items-center gap-1 rounded border border-violet-500/50 bg-violet-600/20 px-2 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-600/35 disabled:opacity-50"
            >
              <FileArchive className="h-3 w-3" />
              <span>Importar .zip</span>
            </button>
            <button
              type="button"
              onClick={handleOpenNewCustom}
              className="inline-flex items-center gap-1 rounded border border-[#343442] bg-[#22222b] px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-[#2d2d39]"
            >
              <Plus className="h-3 w-3 text-cyan-400" />
              <span>Nuevo</span>
            </button>
          </div>
        </div>

        {plugins.length === 0 ? (
          <div className="rounded border border-dashed border-[#323240] bg-[#131318] p-2.5 text-[11px] text-zinc-400">
            No hay plugins instalados aún. Importa un paquete <span className="font-mono text-violet-300">.zip</span> (creado por IA), instala una plantilla rápida abajo o convierte un comando desde <span className="text-cyan-300">Comandos 2.0</span>.
          </div>
        ) : (
          <div className="space-y-1.5">
            {plugins.map((plugin) => {
              const ev = evaluatedMap.get(plugin.id);
              const isSel = selectedPlugin?.id === plugin.id && !creatingCustom;
              const toolCount = ev?.editorTools.length ?? 0;
              return (
                <div
                  key={plugin.id}
                  className={`rounded border p-2 transition-colors ${
                    isSel
                      ? 'border-violet-500/70 bg-violet-950/20'
                      : 'border-[#2b2b36] bg-[#131318] hover:border-[#3b3b49]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPlugin(plugin)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-zinc-100">{plugin.name}</span>
                        <span className="rounded bg-[#252530] px-1 py-0.5 font-mono text-[9px] text-zinc-400">
                          v{plugin.version}
                        </span>
                        <span className="rounded bg-violet-500/15 px-1 py-0.5 text-[9px] font-medium text-violet-300">
                          {plugin.scope}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                        {plugin.description || 'Sin descripción'} · {toolCount} herramienta(s)
                      </p>
                      {ev?.error && (
                        <p className="mt-0.5 truncate text-[10px] text-red-400">{ev.error}</p>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void onTogglePlugin(plugin.id, !plugin.enabled)}
                        title={plugin.enabled ? 'Desactivar plugin' : 'Activar plugin'}
                        aria-label={`${plugin.enabled ? 'Desactivar' : 'Activar'} ${plugin.name}`}
                        className={`rounded p-1 ${
                          plugin.enabled
                            ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                            : 'bg-zinc-800 text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportZip(plugin)}
                        title="Exportar plugin como .zip"
                        aria-label={`Exportar ${plugin.name} como zip`}
                        className="rounded bg-[#22222b] p-1 text-zinc-300 hover:bg-cyan-600/25 hover:text-cyan-200"
                      >
                        <Download className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeletePlugin(plugin.id)}
                        title="Eliminar plugin"
                        aria-label={`Eliminar ${plugin.name}`}
                        className="rounded bg-[#22222b] p-1 text-zinc-500 hover:bg-red-500/20 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {plugin.enabled && ev && ev.editorTools.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {ev.editorTools.map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => onRunPluginTool(plugin, tool.id)}
                          data-testid={`run-plugin-tool-${tool.id}`}
                          className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-600/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-600/30"
                        >
                          <Play className="h-2.5 w-2.5" />
                          <span>{tool.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-auto border-t border-[#272731] pt-2">
          <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <Sparkles className="h-3 w-3 text-amber-400" />
            <span>Plantillas rápidas de herramientas</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PLUGIN_STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => void handleInstallStarter(tpl)}
                className="rounded border border-[#323240] bg-[#131318] px-2 py-1 text-[10px] text-zinc-300 hover:border-violet-500/60 hover:text-white"
              >
                + {tpl.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Columna derecha: Inspector / Editor de código del plugin o creación */}
      <div className="flex flex-col gap-2 overflow-hidden rounded border border-[#292933] bg-[#18181e] p-2 lg:col-span-7">
        {creatingCustom ? (
          <form onSubmit={(e) => void handleSaveCustom(e)} className="flex h-full flex-col gap-2">
            <div className="flex items-center justify-between border-b border-[#272731] pb-1.5">
              <span className="font-semibold text-violet-300">Crear nueva herramienta Plugin</span>
              <button
                type="button"
                onClick={() => setCreatingCustom(false)}
                className="text-[11px] text-zinc-400 hover:text-white"
              >
                Cancelar
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Nombre de la herramienta"
                className="rounded border border-[#32323c] bg-[#121217] px-2 py-1 text-xs text-zinc-100"
              />
              <input
                type="text"
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                placeholder="Descripción"
                className="rounded border border-[#32323c] bg-[#121217] px-2 py-1 text-xs text-zinc-100"
              />
              <select
                value={draftScope}
                onChange={(e) => setDraftScope(e.target.value as NexusPluginScope)}
                className="rounded border border-[#32323c] bg-[#121217] px-2 py-1 text-xs text-zinc-100"
              >
                <option value="editor">Editor (Herramienta)</option>
                <option value="runtime">Runtime (Juego)</option>
                <option value="both">Editor + Runtime</option>
              </select>
            </div>
            <textarea
              value={draftCode}
              onChange={(e) => setDraftCode(e.target.value)}
              spellCheck={false}
              className="min-h-0 flex-1 resize-none rounded border border-[#2f2f3b] bg-[#101014] p-2 font-mono text-[11px] text-zinc-100 focus:border-violet-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-violet-500"
              >
                <Check className="h-3 w-3" />
                <span>Guardar plugin</span>
              </button>
            </div>
          </form>
        ) : selectedPlugin ? (
          <div className="flex h-full flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#272731] pb-1.5">
              <div className="flex items-center gap-1.5">
                <Code2 className="h-3.5 w-3.5 text-cyan-400" />
                <span className="font-semibold text-zinc-100">{selectedPlugin.name}</span>
                <span className="text-[10px] text-zinc-500">por {selectedPlugin.author || 'NEXUS'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleUpdateSelectedCode()}
                  className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
                >
                  <Check className="h-3 w-3" />
                  <span>Guardar código</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportZip(selectedPlugin)}
                  className="inline-flex items-center gap-1 rounded border border-[#343442] bg-[#22222b] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#2d2d39]"
                >
                  <Download className="h-3 w-3 text-violet-400" />
                  <span>Exportar .zip</span>
                </button>
              </div>
            </div>

            <textarea
              value={editingCode || selectedPlugin.code}
              onChange={(e) => setEditingCode(e.target.value)}
              spellCheck={false}
              aria-label="Código del plugin seleccionado"
              className="min-h-0 flex-1 resize-none rounded border border-[#2f2f3b] bg-[#101014] p-2 font-mono text-[11px] leading-relaxed text-zinc-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-[11px] text-zinc-500">
            Selecciona o importa un plugin para inspeccionar su código y ejecutar sus herramientas.
          </div>
        )}
      </div>
    </div>
  );
};
