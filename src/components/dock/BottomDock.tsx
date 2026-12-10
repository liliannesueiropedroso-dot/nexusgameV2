import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Film,
  Globe,
  Layers,
  MessageSquare,
  Puzzle,
  Sparkles,
  Terminal,
  Volume2,
  Zap,
} from 'lucide-react';
import type { EngineDiagnostic } from '../../assistant/diagnostics/diagnosticAnalyzer';
import type {
  AudioBusSettings,
  DataTableDef,
  DialogueGraph,
  GameMechanic,
  GameObjectData,
  I18nConfig,
  ProjectSaveSlot,
  ProjectVariable,
  SceneData,
} from '../../engine/core/types';
import type {
  CommandBarHistoryEntry,
  NexusPluginPackage,
  NexusProject,
  NexusScriptAsset,
  PrefabDefinition,
  ProjectAssetMeta,
} from '../../project/models/project';
import { AudioMixerPanel } from './AudioMixerPanel';
import { CodeStudioPanel } from './CodeStudioPanel';
import { CommandBarPanel, type CommandBarDraftSignal } from './CommandBarPanel';
import { DataI18nPanel } from './DataI18nPanel';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { DialogueEditorPanel } from './DialogueEditorPanel';
import { MechanicsPanel } from './MechanicsPanel';
import { ParticleStudioPanel } from './ParticleStudioPanel';
import { PluginsPanel } from './PluginsPanel';
import { SceneAnimatorPanel } from './SceneAnimatorPanel';
import { VariablesPanel } from './VariablesPanel';
import { WorldStreamingPanel } from './WorldStreamingPanel';

export type DockTab =
  | 'mechanics'
  | 'code'
  | 'variables'
  | 'dialogues'
  | 'data'
  | 'particles'
  | 'animator'
  | 'audio'
  | 'streaming'
  | 'commandbar'
  | 'plugins'
  | 'diagnostics';

interface BottomDockProps {
  open: boolean;
  activeTab: DockTab;
  onToggleOpen: () => void;
  onSelectTab: (tab: DockTab) => void;
  mechanics: GameMechanic[];
  objects: GameObjectData[];
  selectedObjectId?: string | null;
  selectedObject?: GameObjectData | null;
  variables: ProjectVariable[];
  audioBuses?: AudioBusSettings;
  assets: ProjectAssetMeta[];
  assetBlobs: Map<string, Blob>;
  diagnostics: EngineDiagnostic[];
  scenes?: SceneData[];
  activeScene?: SceneData;
  prefabs?: PrefabDefinition[];
  scripts?: NexusScriptAsset[];
  dialogues?: DialogueGraph[];
  dataTables?: DataTableDef[];
  i18n?: I18nConfig;
  onChangeMechanics: (next: GameMechanic[]) => void;
  onChangeVariables: (next: ProjectVariable[]) => void;
  onChangeAudioBuses: (next: AudioBusSettings) => void;
  onChangeScripts?: (next: NexusScriptAsset[]) => void;
  onChangeDialogues?: (next: DialogueGraph[]) => void;
  onChangeDataTables?: (next: DataTableDef[]) => void;
  onChangeI18n?: (next: I18nConfig) => void;
  onAttachScriptToScene?: (scriptId: string) => void;
  onDetachScriptFromScene?: (scriptId: string) => void;
  onAttachScriptToObject?: (objectId: string, scriptId: string) => void;
  onDetachScriptFromObject?: (objectId: string, scriptId: string) => void;
  onInsertInterfaceIntoScene?: (script: NexusScriptAsset) => void;
  onUpdateScene?: (updater: (scene: SceneData) => SceneData) => void;
  onImportFiles?: (files: File[]) => Promise<ProjectAssetMeta[] | void> | void;
  onCreateAsset?: (meta: ProjectAssetMeta, blob: Blob) => Promise<void> | void;
  onUpdateObject?: (id: string, updater: (obj: GameObjectData) => GameObjectData) => void;
  onApplyDiagnosticFix: (diag: EngineDiagnostic) => void;
  onSelectObjectById: (id: string) => void;
  onOpenVehicleWizard?: () => void;
  project?: NexusProject;
  selectedIds?: string[];
  plugins?: NexusPluginPackage[];
  onCommitCommandResult?: (nextProject: NexusProject, createdIds: string[], summary: string) => void;
  onUpdateCommandHistory?: (next: CommandBarHistoryEntry[]) => void;
  onChangeSaveSlots?: (slots: ProjectSaveSlot[]) => void;
  onSavePlugin?: (plugin: NexusPluginPackage) => void | Promise<void>;
  onTogglePlugin?: (pluginId: string, enabled: boolean) => void | Promise<void>;
  onDeletePlugin?: (pluginId: string) => void | Promise<void>;
  onRunPluginTool?: (plugin: NexusPluginPackage, toolId: string) => void;
  onNotify?: (type: 'info' | 'success' | 'error', text: string) => void;
  externalCommandDraft?: CommandBarDraftSignal | null;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  open,
  activeTab,
  onToggleOpen,
  onSelectTab,
  mechanics,
  objects,
  selectedObjectId,
  selectedObject,
  variables,
  audioBuses,
  assets,
  assetBlobs,
  diagnostics,
  scenes = [],
  activeScene,
  prefabs = [],
  scripts = [],
  dialogues = [],
  dataTables = [],
  i18n = { defaultLocale: 'es', autoDetectBrowser: true, entries: {} },
  onChangeMechanics,
  onChangeVariables,
  onChangeAudioBuses,
  onChangeScripts,
  onChangeDialogues,
  onChangeDataTables,
  onChangeI18n,
  onAttachScriptToScene,
  onDetachScriptFromScene,
  onAttachScriptToObject,
  onDetachScriptFromObject,
  onInsertInterfaceIntoScene,
  onUpdateScene,
  onImportFiles,
  onCreateAsset,
  onUpdateObject,
  onApplyDiagnosticFix,
  onSelectObjectById,
  onOpenVehicleWizard,
  project,
  selectedIds = [],
  plugins = [],
  onCommitCommandResult,
  onUpdateCommandHistory,
  onChangeSaveSlots,
  onSavePlugin,
  onTogglePlugin,
  onDeletePlugin,
  onRunPluginTool,
  onNotify,
  externalCommandDraft,
}) => {
  const [expandedHeight, setExpandedHeight] = useState(false);

  const handleTabClick = (tab: DockTab) => {
    if (!open) {
      onToggleOpen();
      onSelectTab(tab);
    } else if (activeTab === tab) {
      onToggleOpen();
    } else {
      onSelectTab(tab);
    }
  };

  return (
    <section
      aria-label="Panel de mecánicas, variables, partículas, animador, audio y diagnóstico"
      className="shrink-0 border-t border-[#2e2e36] bg-[#16161a]"
    >
      {/* Barra de pestañas del dock */}
      <div className="flex h-8 items-center justify-between gap-2 px-2">
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto" role="tablist">

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'mechanics'}
            onClick={() => handleTabClick('mechanics')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'mechanics'
                ? 'bg-[#25252d] text-blue-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Mecánicas ({mechanics.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'code'}
            onClick={() => handleTabClick('code')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'code'
                ? 'bg-[#25252d] text-cyan-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Código e Interfaces ({scripts.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'variables'}
            onClick={() => handleTabClick('variables')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'variables'
                ? 'bg-[#25252d] text-emerald-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>Variables ({variables.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'dialogues'}
            onClick={() => handleTabClick('dialogues')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'dialogues'
                ? 'bg-[#25252d] text-pink-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Diálogos ({dialogues.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'data'}
            onClick={() => handleTabClick('data')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'data'
                ? 'bg-[#25252d] text-amber-300'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Tablas &amp; i18n</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'particles'}
            onClick={() => handleTabClick('particles')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'particles'
                ? 'bg-[#25252d] text-orange-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Partículas</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'animator'}
            onClick={() => handleTabClick('animator')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'animator'
                ? 'bg-[#25252d] text-violet-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>Animador</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'audio'}
            onClick={() => handleTabClick('audio')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'audio'
                ? 'bg-[#25252d] text-sky-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Audio</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'streaming'}
            onClick={() => handleTabClick('streaming')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'streaming'
                ? 'bg-[#25252d] text-emerald-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Mundo Abierto</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'commandbar'}
            onClick={() => handleTabClick('commandbar')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'commandbar'
                ? 'bg-[#25252d] text-cyan-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Comandos 2.0</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'plugins'}
            onClick={() => handleTabClick('plugins')}
            data-testid="dock-tab-plugins"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'plugins'
                ? 'bg-[#25252d] text-violet-400'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <Puzzle className="h-3.5 w-3.5" />
            <span>Plugins ({plugins.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={open && activeTab === 'diagnostics'}
            onClick={() => handleTabClick('diagnostics')}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              open && activeTab === 'diagnostics'
                ? 'bg-[#25252d] text-amber-400'
                : diagnostics.length > 0
                ? 'text-amber-300 hover:bg-[#202026]'
                : 'text-zinc-400 hover:bg-[#202026] hover:text-zinc-200'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Diagnóstico ({diagnostics.length})</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {open && (
            <button
              type="button"
              onClick={() => setExpandedHeight((v: boolean) => !v)}
              aria-label={expandedHeight ? 'Reducir altura del panel' : 'Ampliar altura del panel'}
              className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200 whitespace-nowrap"
            >
              <span>{expandedHeight ? 'Compacto' : 'Ampliar'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleOpen}
            aria-label={open ? 'Contraer panel inferior' : 'Expandir panel inferior'}
            className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-[#222229] hover:text-zinc-200 whitespace-nowrap"
          >
            {open ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ocultar</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Abrir</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Contenido desplegable */}
      {open && (
        <div
          className={`flex flex-col border-t border-[#292931] bg-[#141418] ${
            expandedHeight ? 'h-[500px] max-h-[65vh]' : 'h-80'
          }`}
        >
          {activeTab === 'mechanics' && (
            <MechanicsPanel
              mechanics={mechanics}
              objects={objects}
              variables={variables}
              assets={assets}
              scenes={scenes}
              activeScene={activeScene}
              selectedObjectId={selectedObjectId}
              prefabs={prefabs}
              scripts={scripts}
              onChangeMechanics={onChangeMechanics}
              onUpdateScene={onUpdateScene}
              onUpdateObject={onUpdateObject}
              onSelectObjectById={onSelectObjectById}
              onOpenVehicleWizard={onOpenVehicleWizard}
            />
          )}
          {activeTab === 'code' && (
            <CodeStudioPanel
              scripts={scripts}
              activeScene={activeScene}
              sceneNames={scenes.map((s) => s.name)}
              objects={objects}
              selectedObject={selectedObject}
              variables={variables}
              dataTables={dataTables}
              i18n={i18n}
              dialogues={dialogues}
              onChangeScripts={(next) => onChangeScripts?.(next)}
              onAttachScriptToScene={onAttachScriptToScene}
              onDetachScriptFromScene={onDetachScriptFromScene}
              onAttachScriptToObject={onAttachScriptToObject}
              onDetachScriptFromObject={onDetachScriptFromObject}
              onInsertInterfaceIntoScene={onInsertInterfaceIntoScene}
            />
          )}
          {activeTab === 'variables' && (
            <VariablesPanel
              variables={variables}
              onChangeVariables={onChangeVariables}
            />
          )}
          {activeTab === 'dialogues' && (
            <DialogueEditorPanel
              dialogues={dialogues}
              assets={assets}
              variables={variables}
              onChangeDialogues={(next) => onChangeDialogues?.(next)}
            />
          )}
          {activeTab === 'data' && (
            <DataI18nPanel
              dataTables={dataTables}
              i18n={i18n}
              onChangeDataTables={(next) => onChangeDataTables?.(next)}
              onChangeI18n={(next) => onChangeI18n?.(next)}
            />
          )}
          {activeTab === 'particles' && (
            <ParticleStudioPanel
              objects={objects}
              selectedObjectId={selectedObjectId}
              assets={assets}
              assetBlobs={assetBlobs}
              onUpdateObject={onUpdateObject}
              onSelectObjectById={onSelectObjectById}
              onImportFiles={onImportFiles}
              onCreateAsset={onCreateAsset}
            />
          )}
          {activeTab === 'animator' && (
            <SceneAnimatorPanel
              objects={objects}
              scenes={scenes}
              activeScene={activeScene}
              selectedObjectId={selectedObjectId}
              onUpdateObject={onUpdateObject}
              onUpdateScene={onUpdateScene}
              onSelectObjectById={onSelectObjectById}
            />
          )}
          {activeTab === 'audio' && (
            <AudioMixerPanel
              audioBuses={audioBuses}
              assets={assets}
              assetBlobs={assetBlobs}
              activeScene={activeScene}
              onChangeAudioBuses={onChangeAudioBuses}
              onUpdateScene={onUpdateScene}
              onImportFiles={onImportFiles}
              onCreateAsset={onCreateAsset}
            />
          )}
          {activeTab === 'streaming' && (
            <WorldStreamingPanel
              scene={activeScene}
              assets={assets}
              saveSlots={project?.saveSlots ?? []}
              onUpdateScene={onUpdateScene}
              onChangeSaveSlots={onChangeSaveSlots}
            />
          )}
          {activeTab === 'commandbar' && project && onCommitCommandResult && onUpdateCommandHistory && (
            <CommandBarPanel
              project={project}
              activeSceneId={activeScene?.id ?? project.activeSceneId}
              selectedIds={selectedIds}
              externalCommandDraft={externalCommandDraft}
              onCommitCommandResult={onCommitCommandResult}
              onUpdateCommandHistory={onUpdateCommandHistory}
              onSavePlugin={onSavePlugin}
              onNotify={onNotify}
            />
          )}
          {activeTab === 'plugins' && onSavePlugin && onTogglePlugin && onDeletePlugin && onRunPluginTool && (
            <PluginsPanel
              plugins={plugins}
              onSavePlugin={onSavePlugin}
              onTogglePlugin={onTogglePlugin}
              onDeletePlugin={onDeletePlugin}
              onRunPluginTool={onRunPluginTool}
              onNotify={onNotify}
            />
          )}
          {activeTab === 'diagnostics' && (
            <DiagnosticsPanel
              diagnostics={diagnostics}
              onApplyDiagnosticFix={onApplyDiagnosticFix}
              onSelectObjectById={onSelectObjectById}
            />
          )}
        </div>
      )}
    </section>
  );
};
