import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Gamepad2,
  GitBranch,
  Globe,
  Link2,
  MessageSquare,
  Move,
  Plus,
  Power,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { SYNTH_PRESETS } from '../../engine/audio/audioEngine';
import { getBehaviorEntry } from '../../engine/components/behaviorRegistry';
import { BEHAVIOR_DEFINITIONS, getBehaviorLabel } from '../../engine/components/behaviorTypes';
import {
  COLLISION_LAYERS,
  type ActionDefinition,
  type ActionType,
  type ArchetypeId,
  type CollisionLayer,
  type ConditionCombinator,
  type ConditionDefinition,
  type ConditionGroup,
  type ConditionType,
  type GameMechanic,
  type GameObjectData,
  type MechanicElseIfBranch,
  type MechanicExecutionMode,
  type MechanicTriggerEvent,
  type ProjectVariable,
  type RuleLocalVariableDef,
  type SceneData,
  type WiringLink,
} from '../../engine/core/types';
import {
  ACTION_DEFS,
  ALL_ACTIONS,
  ALL_CONDITIONS,
  ALL_TRIGGERS,
  CONDITION_DEFS,
  formatRuleNaturalSentence,
  MECHANIC_CATEGORIES,
  searchMechanicDefs,
  TRIGGER_DEFS,
  type ActionSchemaDef,
  type ConditionSchemaDef,
  type MechanicCategoryId,
  type SchemaParamField,
  type TriggerSchemaDef,
} from '../../engine/mechanics/mechanicsSchema';
import { ARCHETYPE_RECIPES, applyArchetypeToScene } from '../../engine/wiring/archetypes';
import type {
  NexusScriptAsset,
  PrefabDefinition,
  ProjectAssetMeta,
} from '../../project/models/project';
import { createId } from '../../utils/id';
import { KeyCaptureField } from '../common/KeyCaptureField';
import { NumericInput } from '../common/NumericInput';

interface MechanicsPanelProps {
  mechanics: GameMechanic[];
  objects: GameObjectData[];
  variables: ProjectVariable[];
  assets: ProjectAssetMeta[];
  scenes?: SceneData[];
  activeScene?: SceneData;
  selectedObjectId?: string | null;
  prefabs?: PrefabDefinition[];
  scripts?: NexusScriptAsset[];
  onChangeMechanics: (next: GameMechanic[]) => void;
  onUpdateScene?: (updater: (scene: SceneData) => SceneData) => void;
  onUpdateObject?: (id: string, updater: (obj: GameObjectData) => GameObjectData) => void;
  onSelectObjectById?: (id: string) => void;
  onOpenVehicleWizard?: () => void;
}

const CATEGORY_ORDER: MechanicCategoryId[] = [
  'flow',
  'scene',
  'objects',
  'movement',
  'combat',
  'input',
  'variables',
  'camera',
  'audio',
  'ui',
  'inventory',
  'platform',
];

function CategoryIcon({ cat, className = 'h-3.5 w-3.5' }: { cat: MechanicCategoryId; className?: string }) {
  switch (cat) {
    case 'flow':
      return <GitBranch className={className} />;
    case 'scene':
      return <Clock className={className} />;
    case 'objects':
      return <Box className={className} />;
    case 'movement':
      return <Move className={className} />;
    case 'combat':
      return <Swords className={className} />;
    case 'input':
      return <Gamepad2 className={className} />;
    case 'variables':
      return <Database className={className} />;
    case 'camera':
      return <Camera className={className} />;
    case 'audio':
      return <Volume2 className={className} />;
    case 'ui':
      return <MessageSquare className={className} />;
    case 'inventory':
      return <Backpack className={className} />;
    case 'platform':
      return <Globe className={className} />;
  }
}

type PickerTarget =
  | { kind: 'trigger'; mechId: string }
  | { kind: 'condition'; apply: (type: ConditionType) => void }
  | { kind: 'action'; apply: (type: ActionType) => void };

function defaultConditionParams(type: ConditionType, objects: GameObjectData[]): Partial<ConditionDefinition> {
  const def = CONDITION_DEFS[type];
  const patch: Record<string, unknown> = {};
  for (const f of def?.params ?? []) {
    if (f.defaultValue !== undefined) {
      patch[f.key] = f.defaultValue;
    } else if (f.kind === 'object' && f.key === 'target' && objects[0]) {
      patch[f.key] = objects[0].id;
    }
  }
  return patch as Partial<ConditionDefinition>;
}

function defaultActionParams(type: ActionType): Record<string, unknown> {
  const def = ACTION_DEFS[type];
  const out: Record<string, unknown> = {};
  for (const f of def?.params ?? []) {
    if (f.defaultValue !== undefined) {
      out[f.key] = f.defaultValue;
    }
  }
  if (type === 'audio.beep' && !out.preset) {
    out.preset = 'coin';
    out.channel = 'sfx';
  }
  return out;
}

export const MechanicsPanel: React.FC<MechanicsPanelProps> = ({
  mechanics,
  objects,
  variables,
  assets,
  scenes = [],
  activeScene,
  selectedObjectId,
  prefabs = [],
  scripts = [],
  onChangeMechanics,
  onUpdateScene,
  onUpdateObject,
  onSelectObjectById,
  onOpenVehicleWizard,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(mechanics[0]?.id ?? null);
  const [viewMode, setViewMode] = useState<'rules' | 'wiring'>('rules');
  const [ruleSearch, setRuleSearch] = useState('');
  const [wireSrcObjId, setWireSrcObjId] = useState<string>('');
  const [wireSrcBeh, setWireSrcBeh] = useState<string>('');
  const [wireSignal, setWireSignal] = useState<string>('onCollected');
  const [wireTgtObjId, setWireTgtObjId] = useState<string>('');
  const [wireTgtBeh, setWireTgtBeh] = useState<string>('');
  const [wireAction, setWireAction] = useState<string>('receiveItem');
  const [archId, setArchId] = useState<ArchetypeId>('collectible');

  // Picker drawer state
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerCat, setPickerCat] = useState<MechanicCategoryId | 'all'>('all');

  // Optional sections toggle state
  const [showLocalVars, setShowLocalVars] = useState(false);

  const stopEditableKeyLeak = (e: React.KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    ) {
      e.stopPropagation();
    }
  };

  const audioAssets = assets.filter((a) => a.kind === 'audio');
  const activeMechanic =
    mechanics.find((m) => m.id === selectedId) ?? mechanics[0] ?? null;

  const varDatalistId = 'nx-rule-vars-datalist';
  const allVarNames = useMemo(() => {
    const set = new Set<string>(variables.map((v) => v.name));
    for (const lv of activeMechanic?.localVariables ?? []) {
      if (lv.name) set.add(`$local.${lv.name}`);
    }
    return Array.from(set);
  }, [variables, activeMechanic?.localVariables]);

  const filteredMechanics = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    if (!q) return mechanics;
    return mechanics.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.trigger.event.toLowerCase().includes(q) ||
        (TRIGGER_DEFS[m.trigger.event]?.label.toLowerCase().includes(q) ?? false) ||
        (m.subroutineName?.toLowerCase().includes(q) ?? false)
    );
  }, [mechanics, ruleSearch]);

  const groupedTriggers = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      cat,
      meta: MECHANIC_CATEGORIES[cat],
      items: ALL_TRIGGERS.filter((t) => t.category === cat),
    })).filter((g) => g.items.length > 0);
  }, []);

  const groupedConditions = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      cat,
      meta: MECHANIC_CATEGORIES[cat],
      items: ALL_CONDITIONS.filter((c) => c.category === cat),
    })).filter((g) => g.items.length > 0);
  }, []);

  const groupedActions = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      cat,
      meta: MECHANIC_CATEGORIES[cat],
      items: ALL_ACTIONS.filter((a) => a.category === cat),
    })).filter((g) => g.items.length > 0);
  }, []);

  const updateMechanic = (id: string, updater: (m: GameMechanic) => GameMechanic) => {
    onChangeMechanics(mechanics.map((m) => (m.id === id ? updater(m) : m)));
  };

  const handleCreateRule = () => {
    const player = objects.find((o) =>
      o.components.some(
        (c) => c.type === 'player_platformer' || c.type === 'player_topdown'
      )
    );
    const target =
      objects.find((o) => o.id !== player?.id && !o.components.some((c) => c.type === 'solid')) ??
      objects[0];
    const newRule: GameMechanic = {
      id: createId('mech'),
      name: `Nueva regla ${mechanics.length + 1}`,
      enabled: true,
      priority: 10,
      conditionCombinator: 'all',
      ownerObjectId: target?.id ?? null,
      trigger: {
        event: 'collision.enter',
        sourceObjectId: player?.id,
        target: target?.id,
      },
      conditions: target
        ? [
            {
              id: createId('cond'),
              type: 'object.visible',
              target: target.id,
              value: true,
            },
          ]
        : [],
      actions: [
        {
          id: createId('act'),
          type: 'variable.add',
          parameters: { variable: variables[0]?.name ?? 'puntos', amount: 10 },
        },
        {
          id: createId('act'),
          type: 'audio.beep',
          parameters: { preset: 'coin', channel: 'sfx' },
        },
      ],
    };
    onChangeMechanics([...mechanics, newRule]);
    setSelectedId(newRule.id);
  };

  const openPicker = (target: PickerTarget) => {
    setPickerQuery('');
    setPickerCat('all');
    setPickerTarget(target);
  };

  // Generic Schema Param Renderer
  const renderSchemaField = (
    field: SchemaParamField,
    value: unknown,
    onChange: (nextVal: unknown) => void,
    options?: { ariaLabel?: string }
  ) => {
    const label = options?.ariaLabel ?? field.label;

    if (field.kind === 'object' || field.kind === 'sourceObject') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value || undefined)}
            className="w-full min-w-0 rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
          >
            <option value="">{field.kind === 'sourceObject' ? 'Cualquier jugador / actor' : 'Por defecto / contexto'}</option>
            <option value="$self">$self (Emisor)</option>
            <option value="$other">$other (Otro objeto)</option>
            {objects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'variable') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <input
            type="text"
            list={varDatalistId}
            aria-label={label}
            placeholder={field.placeholder ?? 'puntos / $local.x'}
            value={String(value ?? field.defaultValue ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
          />
        </div>
      );
    }

    if (field.kind === 'key') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <KeyCaptureField
            ariaLabel={label}
            value={String(value ?? field.defaultValue ?? 'Space')}
            onChange={(code) => onChange(code)}
          />
        </div>
      );
    }

    if (field.kind === 'boolean') {
      const boolVal = value === undefined ? Boolean(field.defaultValue ?? true) : Boolean(value);
      return (
        <label
          key={field.key}
          className="flex items-center gap-1.5 rounded border border-[#2a2a33] bg-[#18181d] px-2 py-1 text-[10.5px] text-zinc-200 cursor-pointer"
        >
          <input
            type="checkbox"
            checked={boolVal}
            onChange={(e) => onChange(e.target.checked)}
            className="accent-sky-500"
          />
          <span className="truncate">{field.label}</span>
        </label>
      );
    }

    if (field.kind === 'color') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <div className="flex items-center gap-1">
            <input
              type="color"
              aria-label={label}
              value={String(value ?? field.defaultValue ?? '#ffffff').startsWith('#') ? String(value ?? field.defaultValue ?? '#ffffff') : '#ffffff'}
              onChange={(e) => onChange(e.target.value)}
              className="h-6 w-8 shrink-0 cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
            />
            <input
              type="text"
              value={String(value ?? field.defaultValue ?? '#ffffff')}
              onChange={(e) => onChange(e.target.value)}
              className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[10.5px] text-zinc-100"
            />
          </div>
        </div>
      );
    }

    if (field.kind === 'operator') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? field.defaultValue ?? '==')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
          >
            <option value="==">==</option>
            <option value="!=">!=</option>
            <option value=">">&gt;</option>
            <option value=">=">&gt;=</option>
            <option value="<">&lt;</option>
            <option value="<=">&lt;=</option>
          </select>
        </div>
      );
    }

    if (field.kind === 'select') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? field.defaultValue ?? field.options?.[0]?.value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
          >
            {(field.options ?? []).map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'scene') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
          >
            <option value="">Seleccionar escena...</option>
            {scenes.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'audio') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
          >
            <option value="">Seleccionar archivo de audio...</option>
            {audioAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.format.toUpperCase()})
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'prefab') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
          >
            <option value="">Prefab...</option>
            {prefabs.map((pf) => (
              <option key={pf.id} value={pf.id}>
                {pf.name}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'script') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
          >
            <option value="">Script...</option>
            {scripts
              .filter((s) => s.kind === 'script')
              .map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'layer') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? '')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
          >
            <option value="">Cualquier capa</option>
            {COLLISION_LAYERS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'preset') {
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <select
            aria-label={label}
            value={String(value ?? 'coin')}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
          >
            {SYNTH_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.kind === 'number') {
      const strVal = value !== undefined && typeof value === 'string' ? value : null;
      const isExpr = strVal !== null && (strVal.includes('$') || strVal.includes('{') || Number.isNaN(Number(strVal)));
      if (isExpr) {
        return (
          <div key={field.key} className="min-w-0">
            <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label} (expr)</label>
            <input
              type="text"
              aria-label={label}
              value={strVal ?? ''}
              onChange={(e) => onChange(e.target.value)}
              className="w-full min-w-0 rounded border border-indigo-500/40 bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[11px] text-indigo-200"
            />
          </div>
        );
      }
      return (
        <div key={field.key} className="min-w-0">
          <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
          <NumericInput
            ariaLabel={label}
            step={field.step ?? 1}
            min={field.min}
            max={field.max}
            value={Number(value ?? field.defaultValue ?? 0)}
            onChange={(num) => onChange(num)}
            className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
          />
        </div>
      );
    }

    // string fallback
    return (
      <div key={field.key} className="min-w-0">
        <label className="block text-[9.5px] text-zinc-400 mb-0.5 truncate">{field.label}</label>
        <input
          type="text"
          aria-label={label}
          placeholder={field.placeholder ?? field.label}
          value={value !== undefined ? String(value) : String(field.defaultValue ?? '')}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
        />
      </div>
    );
  };

  // Trigger Parameters Renderer
  const renderTriggerInputs = (mech: GameMechanic) => {
    const ev = mech.trigger.event;
    if (
      ev === 'collision.enter' ||
      ev === 'collision.stay' ||
      ev === 'collision.exit' ||
      ev === 'trigger.enter' ||
      ev === 'trigger.exit'
    ) {
      return (
        <div className="space-y-1.5">
          <div>
            <label className="block text-[10px] text-zinc-400 mb-0.5">
              Objeto A (Origen)
            </label>
            <select
              aria-label="Objeto origen de colisión"
              value={mech.trigger.sourceObjectId ?? ''}
              onChange={(e) =>
                updateMechanic(mech.id, (m) => ({
                  ...m,
                  trigger: {
                    ...m.trigger,
                    sourceObjectId: e.target.value || undefined,
                  },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            >
              <option value="">Cualquier jugador</option>
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-zinc-400 mb-0.5">
              Objeto B (Objetivo)
            </label>
            <select
              aria-label="Objeto objetivo de colisión"
              value={mech.trigger.target ?? ''}
              onChange={(e) =>
                updateMechanic(mech.id, (m) => ({
                  ...m,
                  trigger: { ...m.trigger, target: e.target.value || undefined },
                }))
              }
              className="w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            >
              <option value="">Por etiqueta o capa...</option>
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              placeholder="Etiqueta (ej. Enemy)"
              aria-label="Etiqueta objetivo de colisión"
              value={mech.trigger.tag ?? ''}
              onChange={(e) =>
                updateMechanic(mech.id, (m) => ({
                  ...m,
                  trigger: { ...m.trigger, tag: e.target.value || undefined },
                }))
              }
              className="min-w-0 w-full rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            />
            <select
              aria-label="Capa objetivo de colisión"
              value={mech.trigger.layer ?? ''}
              onChange={(e) =>
                updateMechanic(mech.id, (m) => ({
                  ...m,
                  trigger: {
                    ...m.trigger,
                    layer: (e.target.value || '') as CollisionLayer | '',
                  },
                }))
              }
              className="min-w-0 w-full rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-xs text-zinc-100"
            >
              <option value="">Cualquier capa</option>
              {COLLISION_LAYERS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
      );
    }

    const trigDef = TRIGGER_DEFS[ev];
    if (!trigDef || trigDef.params.length === 0) return null;

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {trigDef.params.map((field) => {
          const val = (mech.trigger as unknown as Record<string, unknown>)[field.key];
          return renderSchemaField(field, val, (nextVal) =>
            updateMechanic(mech.id, (m) => ({
              ...m,
              trigger: {
                ...m.trigger,
                [field.key]: nextVal,
              },
            }))
          );
        })}
      </div>
    );
  };

  // Single Condition Card Editor (works for flat list AND nested ConditionGroup AND flow.ifElse)
  const renderConditionCard = (
    cond: ConditionDefinition,
    onPatch: (patch: Partial<ConditionDefinition>) => void,
    onDelete?: () => void
  ) => {
    const def = CONDITION_DEFS[cond.type];
    const catMeta = def ? MECHANIC_CATEGORIES[def.category] : MECHANIC_CATEGORIES.flow;

    return (
      <div
        key={cond.id}
        className="rounded border border-[#312d24] bg-[#141416] p-1.5 space-y-1.5"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Invertir condición (NO)"
            onClick={() => onPatch({ negated: !cond.negated })}
            className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold border ${
              cond.negated
                ? 'border-rose-500/60 bg-rose-500/20 text-rose-300'
                : 'border-[#32323c] bg-[#1a1a1e] text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {cond.negated ? 'NO' : 'SI'}
          </button>

          <select
            aria-label="Tipo de condición"
            value={cond.type}
            onChange={(e) => {
              const nextType = e.target.value as ConditionType;
              onPatch({
                type: nextType,
                ...defaultConditionParams(nextType, objects),
              });
            }}
            className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
          >
            {groupedConditions.map((grp) => (
              <optgroup key={grp.cat} label={`— ${grp.meta.label} —`}>
                {grp.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <button
            type="button"
            title="Buscar en catálogo de condiciones"
            onClick={() =>
              openPicker({
                kind: 'condition',
                apply: (nextType) =>
                  onPatch({
                    type: nextType,
                    ...defaultConditionParams(nextType, objects),
                  }),
              })
            }
            className="shrink-0 rounded border border-[#32323c] bg-[#1d1d24] p-1 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
          >
            <Search className="h-3 w-3" />
          </button>

          {onDelete && (
            <button
              type="button"
              aria-label="Eliminar condición"
              onClick={onDelete}
              className="rounded p-1 text-zinc-500 hover:text-red-400"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] ${catMeta.badgeClass}`}>
            <CategoryIcon cat={catMeta.id} className="h-2.5 w-2.5" />
            <span>{catMeta.label}</span>
          </span>
        </div>

        {/* Specialized condition editors for quick ergonomics */}
        {cond.type === 'variable.compare' || cond.type === 'health.compare' ? (
          <div className="grid grid-cols-3 gap-1">
            {cond.type === 'variable.compare' ? (
              <input
                type="text"
                list={varDatalistId}
                placeholder="variable / $local.x"
                value={cond.variable ?? ''}
                onChange={(e) => onPatch({ variable: e.target.value })}
                className="rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
              />
            ) : (
              <select
                value={cond.target ?? ''}
                onChange={(e) => onPatch({ target: e.target.value })}
                className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
              >
                <option value="">Objeto...</option>
                <option value="$self">$self</option>
                {objects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
            <select
              value={cond.operator ?? '>='}
              onChange={(e) =>
                onPatch({ operator: e.target.value as ConditionDefinition['operator'] })
              }
              className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 font-mono text-[11px] text-zinc-100"
            >
              <option value="==">==</option>
              <option value="!=">!=</option>
              <option value=">">&gt;</option>
              <option value=">=">&gt;=</option>
              <option value="<">&lt;</option>
              <option value="<=">&lt;=</option>
            </select>
            <input
              type="text"
              placeholder="valor o expresión"
              value={String(cond.value ?? 0)}
              onChange={(e) => onPatch({ value: e.target.value })}
              className="rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
            />
          </div>
        ) : cond.type === 'object.flipped' ? (
          <div className="grid grid-cols-2 gap-1">
            <select
              value={cond.target ?? ''}
              onChange={(e) => onPatch({ target: e.target.value })}
              className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
            >
              <option value="">Objeto...</option>
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <select
              value={cond.value === false ? 'false' : 'true'}
              onChange={(e) => onPatch({ value: e.target.value === 'true' })}
              className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
            >
              <option value="true">Mirando izquierda (FlipX)</option>
              <option value="false">Normal (Derecha)</option>
            </select>
          </div>
        ) : def && def.params.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            {def.params.map((field) =>
              renderSchemaField(
                field,
                (cond as unknown as Record<string, unknown>)[field.key],
                (nextVal) => onPatch({ [field.key]: nextVal } as Partial<ConditionDefinition>)
              )
            )}
          </div>
        ) : null}
      </div>
    );
  };

  // Recursive Nested ConditionGroup Editor (AND / OR / NOT)
  const renderConditionGroupEditor = (
    group: ConditionGroup,
    onChangeGroup: (next: ConditionGroup) => void,
    depth = 0
  ): React.ReactNode => {
    const combinator = group.combinator;
    const borderTint =
      depth % 2 === 0
        ? 'border-amber-500/35 bg-[#191713]'
        : 'border-violet-500/35 bg-[#171520]';

    return (
      <div
        key={group.id}
        className={`rounded border p-2 space-y-1.5 ${borderTint}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <select
              aria-label={depth === 0 ? 'Lógica de condiciones' : 'Combinador de subgrupo'}
              value={combinator}
              onChange={(e) =>
                onChangeGroup({ ...group, combinator: e.target.value as ConditionCombinator })
              }
              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
            >
              <option value="all">Todas (Y / AND)</option>
              <option value="any">Cualquiera (O / OR)</option>
              <option value="none">Ninguna (NO / NOT)</option>
            </select>
            <label className="inline-flex items-center gap-1 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-[10px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(group.negated)}
                onChange={(e) => onChangeGroup({ ...group, negated: e.target.checked })}
                className="accent-rose-500"
              />
              <span>Negar grupo (NO)</span>
            </label>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onChangeGroup({
                  ...group,
                  conditions: [
                    ...group.conditions,
                    {
                      id: createId('cond'),
                      type: 'variable.compare',
                      variable: variables[0]?.name ?? 'puntos',
                      operator: '>=',
                      value: 1,
                    },
                  ],
                })
              }
              className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25"
            >
              + Condición
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeGroup({
                  ...group,
                  groups: [
                    ...(group.groups ?? []),
                    {
                      id: createId('cgrp'),
                      combinator: combinator === 'all' ? 'any' : 'all',
                      conditions: [],
                      groups: [],
                    },
                  ],
                })
              }
              className="rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300 hover:bg-violet-500/25"
            >
              + Subgrupo Y/O/NO
            </button>
          </div>
        </div>

        {group.conditions.map((cond) =>
          renderConditionCard(
            cond,
            (patch) =>
              onChangeGroup({
                ...group,
                conditions: group.conditions.map((c) =>
                  c.id === cond.id ? { ...c, ...patch } : c
                ),
              }),
            () =>
              onChangeGroup({
                ...group,
                conditions: group.conditions.filter((c) => c.id !== cond.id),
              })
          )
        )}

        {(group.groups ?? []).map((sub) => (
          <div key={sub.id} className="relative pl-2 border-l-2 border-violet-500/40">
            <div className="flex justify-end mb-0.5">
              <button
                type="button"
                onClick={() =>
                  onChangeGroup({
                    ...group,
                    groups: (group.groups ?? []).filter((g) => g.id !== sub.id),
                  })
                }
                className="text-[9.5px] text-zinc-500 hover:text-red-400"
              >
                Eliminar subgrupo
              </button>
            </div>
            {renderConditionGroupEditor(
              sub,
              (nextSub) =>
                onChangeGroup({
                  ...group,
                  groups: (group.groups ?? []).map((g) => (g.id === sub.id ? nextSub : g)),
                }),
              depth + 1
            )}
          </div>
        ))}
      </div>
    );
  };

  // Recursive Action List Editor (supports top-level, ELSE, ELSE IF, and flow.* nested children/elseChildren!)
  const renderActionListEditor = (
    list: ActionDefinition[],
    onChangeList: (next: ActionDefinition[]) => void,
    depth = 0
  ): React.ReactNode => {
    const moveItem = (idx: number, dir: -1 | 1) => {
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= list.length) return;
      const copy = [...list];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      onChangeList(copy);
    };

    const updateAction = (actId: string, updater: (a: ActionDefinition) => ActionDefinition) => {
      onChangeList(list.map((a) => (a.id === actId ? updater(a) : a)));
    };

    return (
      <div className="space-y-1.5">
        {list.map((act, idx) => {
          const def = ACTION_DEFS[act.type];
          const catMeta = def ? MECHANIC_CATEGORIES[def.category] : MECHANIC_CATEGORIES.flow;
          const patchParams = (patch: Record<string, unknown>) =>
            updateAction(act.id, (a) => ({
              ...a,
              parameters: { ...a.parameters, ...patch },
            }));

          return (
            <div
              key={act.id}
              className={`rounded border p-1.5 space-y-1.5 ${
                depth === 0 ? 'border-[#24322b] bg-[#141416]' : 'border-emerald-700/35 bg-[#121716]'
              }`}
            >
              <div className="flex items-center gap-1">
                <span className="font-mono text-[10px] text-zinc-500">#{idx + 1}</span>
                <select
                  aria-label={depth === 0 ? 'Tipo de acción' : 'Tipo de subacción'}
                  value={act.type}
                  onChange={(e) => {
                    const nextType = e.target.value as ActionType;
                    updateAction(act.id, (a) => ({
                      ...a,
                      type: nextType,
                      parameters: defaultActionParams(nextType),
                    }));
                  }}
                  className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
                >
                  {groupedActions.map((grp) => (
                    <optgroup key={grp.cat} label={`— ${grp.meta.label} —`}>
                      {grp.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button
                  type="button"
                  title="Buscar en catálogo de acciones"
                  onClick={() =>
                    openPicker({
                      kind: 'action',
                      apply: (nextType) =>
                        updateAction(act.id, (a) => ({
                          ...a,
                          type: nextType,
                          parameters: defaultActionParams(nextType),
                        })),
                    })
                  }
                  className="shrink-0 rounded border border-[#32323c] bg-[#1d1d24] p-1 text-zinc-300 hover:border-emerald-500/50 hover:text-emerald-300"
                >
                  <Search className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  aria-label="Subir acción"
                  className="rounded p-0.5 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === list.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  aria-label="Bajar acción"
                  className="rounded p-0.5 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeList(list.filter((a) => a.id !== act.id))}
                  aria-label="Eliminar acción"
                  className="rounded p-0.5 text-zinc-500 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] ${catMeta.badgeClass}`}>
                  <CategoryIcon cat={catMeta.id} className="h-2.5 w-2.5" />
                  <span>{catMeta.label}</span>
                </span>
                <span className="font-mono text-[9px] text-zinc-500 truncate">{act.type}</span>
              </div>

              {/* Specialized high-touch editors + Schema fallback for all 169 actions */}
              {act.type === 'component.toggle' ? (
                <div className="grid grid-cols-3 gap-1">
                  <select
                    value={String(act.parameters.target ?? '')}
                    onChange={(e) => patchParams({ target: e.target.value })}
                    className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
                  >
                    <option value="">Objeto...</option>
                    {objects.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={String(act.parameters.componentType ?? '')}
                    onChange={(e) => patchParams({ componentType: e.target.value })}
                    className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
                  >
                    <option value="">Comportamiento...</option>
                    {BEHAVIOR_DEFINITIONS.map((b) => (
                      <option key={b.type} value={b.type}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={String(act.parameters.enabled ?? 'toggle')}
                    onChange={(e) => {
                      const v = e.target.value;
                      patchParams({
                        enabled: v === 'true' ? true : v === 'false' ? false : 'toggle',
                      });
                    }}
                    className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
                  >
                    <option value="toggle">Alternar</option>
                    <option value="true">Activar</option>
                    <option value="false">Desactivar</option>
                  </select>
                </div>
              ) : act.type === 'rule.call' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  <div className="min-w-0">
                    <label className="block text-[9.5px] text-zinc-400 mb-0.5">Subrutina</label>
                    <input
                      type="text"
                      list="nx-subroutine-names"
                      placeholder="Nombre subrutina"
                      value={String(act.parameters.ruleName ?? '')}
                      onChange={(e) => patchParams({ ruleName: e.target.value })}
                      className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[9.5px] text-zinc-400 mb-0.5">Parámetros (k=v, k2=v2)</label>
                    <input
                      type="text"
                      placeholder="cantidad=10, radio=50"
                      value={String(act.parameters.params ?? '')}
                      onChange={(e) => patchParams({ params: e.target.value })}
                      className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                    />
                  </div>
                </div>
              ) : (act.type === 'ui.openInterface' ||
                act.type === 'ui.closeInterface' ||
                act.type === 'ui.toggleInterface') ? (
                <select
                  aria-label="Interfaz widget destino"
                  value={String(act.parameters.target ?? '')}
                  onChange={(e) => patchParams({ target: e.target.value })}
                  className="w-full rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-1 text-[11px] text-zinc-100"
                >
                  <option value="">Seleccionar interfaz (ui_widget)...</option>
                  {objects
                    .filter((o) => o.type === 'ui_widget')
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
              ) : def && def.params.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {def.params.map((field) =>
                    renderSchemaField(field, act.parameters[field.key], (nextVal) =>
                      patchParams({ [field.key]: nextVal })
                    )
                  )}
                </div>
              ) : null}

              {/* Condition inside flow.ifElse / flow.loopWhile */}
              {def?.hasCondition && (
                <div className="rounded border border-amber-500/30 bg-[#171612] p-1.5 space-y-1">
                  <div className="text-[9.5px] font-semibold uppercase text-amber-300">
                    Condición del bloque:
                  </div>
                  {renderConditionCard(
                    act.conditions?.[0] ?? {
                      id: createId('cond'),
                      type: 'variable.compare',
                      variable: variables[0]?.name ?? 'puntos',
                      operator: '>=',
                      value: 1,
                    },
                    (patch) =>
                      updateAction(act.id, (a) => {
                        const prevCond = a.conditions?.[0] ?? {
                          id: createId('cond'),
                          type: 'variable.compare' as ConditionType,
                          variable: variables[0]?.name ?? 'puntos',
                          operator: '>=' as const,
                          value: 1,
                        };
                        return {
                          ...a,
                          conditions: [{ ...prevCond, ...patch }],
                        };
                      })
                  )}
                </div>
              )}

              {/* Nested children for flow.* container actions */}
              {def?.hasChildren && (
                <div className="pl-2 border-l-2 border-emerald-500/40 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-semibold text-emerald-300">
                      {act.type === 'flow.ifElse' ? 'Si se cumple (Rama Sí):' : 'Subacciones dentro del bloque:'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateAction(act.id, (a) => ({
                          ...a,
                          children: [
                            ...(a.children ?? []),
                            {
                              id: createId('act'),
                              type: 'variable.add',
                              parameters: { variable: variables[0]?.name ?? 'puntos', amount: 1 },
                            },
                          ],
                        }))
                      }
                      className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      + Subacción
                    </button>
                  </div>
                  {renderActionListEditor(
                    act.children ?? [],
                    (nextChildren) =>
                      updateAction(act.id, (a) => ({ ...a, children: nextChildren })),
                    depth + 1
                  )}
                </div>
              )}

              {/* Else children for flow.ifElse */}
              {def?.hasElseChildren && (
                <div className="pl-2 border-l-2 border-rose-500/40 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-semibold text-rose-300">
                      Si NO se cumple (En caso contrario):
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateAction(act.id, (a) => ({
                          ...a,
                          elseChildren: [
                            ...(a.elseChildren ?? []),
                            {
                              id: createId('act'),
                              type: 'audio.beep',
                              parameters: { preset: 'hit', channel: 'sfx' },
                            },
                          ],
                        }))
                      }
                      className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-300 hover:bg-rose-500/25"
                    >
                      + Subacción ELSE
                    </button>
                  </div>
                  {renderActionListEditor(
                    act.elseChildren ?? [],
                    (nextElse) =>
                      updateAction(act.id, (a) => ({ ...a, elseChildren: nextElse })),
                    depth + 1
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const sceneWiringLinks = activeScene?.wiringLinks ?? [];

  if (viewMode === 'wiring') {
    const srcObj =
      objects.find((o) => o.id === (wireSrcObjId || selectedObjectId || objects[0]?.id)) ??
      objects[0];
    const tgtObj =
      objects.find((o) => o.id === (wireTgtObjId || objects[1]?.id || objects[0]?.id)) ??
      objects[0];
    const srcComp =
      srcObj?.components.find((c) => c.type === wireSrcBeh) ?? srcObj?.components[0];
    const tgtComp =
      tgtObj?.components.find((c) => c.type === wireTgtBeh) ?? tgtObj?.components[0];
    const srcEntry = srcComp ? getBehaviorEntry(srcComp.type) : undefined;
    const tgtEntry = tgtComp ? getBehaviorEntry(tgtComp.type) : undefined;
    const availableSignals = srcComp?.outputs ?? srcEntry?.outputs ?? ['onTriggered'];
    const availableActions = tgtComp?.inputs ?? tgtEntry?.inputs ?? ['activate'];

    return (
      <div className="flex h-full min-h-0 flex-col bg-[#141418]" onKeyDown={stopEditableKeyLeak}>
        <div className="flex items-center justify-between border-b border-[#2b2b33] bg-[#16161a] px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('rules')}
              className="rounded px-2 py-1 text-[11px] font-medium text-zinc-400 hover:bg-[#23232b] hover:text-zinc-200"
            >
              Reglas ({mechanics.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('wiring')}
              className="inline-flex items-center gap-1 rounded bg-indigo-600/25 border border-indigo-500/40 px-2 py-1 text-[11px] font-semibold text-indigo-200"
            >
              <Link2 className="h-3 w-3" />
              <span>Objetos, Arquetipos y Cables ({sceneWiringLinks.length})</span>
            </button>
          </div>
          <span className="text-[10px] text-zinc-500">
            Contexto: {activeScene?.sceneContext ?? 'gameplay'}
          </span>
        </div>

        <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#2b2b33]">
          <div className="overflow-y-auto p-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-zinc-300">
              Objetos activos y comportamientos ({objects.length})
            </div>
            {objects.map((o) => {
              const isSel = o.id === selectedObjectId;
              return (
                <div
                  key={o.id}
                  className={`rounded border p-2 space-y-1.5 ${
                    isSel ? 'border-indigo-500/60 bg-indigo-950/20' : 'border-[#272730] bg-[#18181d]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectObjectById?.(o.id)}
                      className="text-left text-xs font-semibold text-zinc-100 hover:text-indigo-300 truncate"
                    >
                      {o.name}
                    </button>
                    <div className="flex items-center gap-1">
                      <span className="rounded bg-[#22222c] px-1.5 py-0.5 font-mono text-[9.5px] text-indigo-300">
                        {o.archetype ? `${o.archetype}` : o.role ?? 'generic'}
                      </span>
                      {onUpdateScene && (
                        <>
                          <select
                            aria-label={`Arquetipo rápido para ${o.name}`}
                            value={archId}
                            onChange={(e) => setArchId(e.target.value as ArchetypeId)}
                            className="rounded border border-[#32323c] bg-[#121216] px-1 py-0.5 text-[10px] text-zinc-200"
                          >
                            {ARCHETYPE_RECIPES.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.id}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateScene((s) => {
                                const res = applyArchetypeToScene(s, o.id, archId, '2d');
                                return { ...s, objects: res.objects, wiringLinks: res.wiringLinks };
                              })
                            }
                            className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-indigo-500"
                          >
                            Aplicar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {o.components.length === 0 ? (
                    <p className="text-[10px] text-zinc-500">Sin comportamientos.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {o.components.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            onUpdateObject?.(o.id, (prev) => ({
                              ...prev,
                              components: prev.components.map((comp) =>
                                comp.id === c.id ? { ...comp, enabled: !comp.enabled } : comp
                              ),
                            }))
                          }
                          title={`Origen: ${c.source ?? 'manual'} · Contextos: ${(c.contexts ?? getBehaviorEntry(c.type)?.contexts ?? ['gameplay']).join(', ')}`}
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
                            c.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-500 line-through'
                          }`}
                        >
                          <span>{getBehaviorLabel(c.type)}</span>
                          <span className="font-mono text-[9px] text-zinc-400">
                            [{c.source ?? 'manual'}]
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="overflow-y-auto p-2.5 space-y-2.5">
            <div className="text-[11px] font-semibold text-zinc-300">
              Cables de señales en tiempo real (WiringLinks)
            </div>
            {onUpdateScene && srcObj && tgtObj && (
              <div className="rounded border border-indigo-500/30 bg-[#171722] p-2 space-y-1.5">
                <div className="grid grid-cols-3 gap-1">
                  <select
                    aria-label="Objeto origen"
                    value={srcObj.id}
                    onChange={(e) => {
                      setWireSrcObjId(e.target.value);
                      setWireSrcBeh('');
                    }}
                    className="rounded border border-[#32323c] bg-[#121216] px-1.5 py-1 text-[10px] text-zinc-100"
                  >
                    {objects.map((o) => (
                      <option key={o.id} value={o.id}>
                        De: {o.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Comportamiento origen"
                    value={srcComp?.type ?? ''}
                    onChange={(e) => setWireSrcBeh(e.target.value)}
                    className="rounded border border-[#32323c] bg-[#121216] px-1.5 py-1 text-[10px] text-zinc-100"
                  >
                    {srcObj.components.map((c) => (
                      <option key={c.id} value={c.type}>
                        {c.type}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Señal origen"
                    value={availableSignals.includes(wireSignal) ? wireSignal : availableSignals[0]}
                    onChange={(e) => setWireSignal(e.target.value)}
                    className="rounded border border-[#32323c] bg-[#121216] px-1.5 py-1 text-[10px] font-mono text-indigo-300"
                  >
                    {availableSignals.map((sig) => (
                      <option key={sig} value={sig}>
                        {sig}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  <select
                    aria-label="Objeto destino"
                    value={tgtObj.id}
                    onChange={(e) => {
                      setWireTgtObjId(e.target.value);
                      setWireTgtBeh('');
                    }}
                    className="rounded border border-[#32323c] bg-[#121216] px-1.5 py-1 text-[10px] text-zinc-100"
                  >
                    {objects.map((o) => (
                      <option key={o.id} value={o.id}>
                        A: {o.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Comportamiento destino"
                    value={tgtComp?.type ?? ''}
                    onChange={(e) => setWireTgtBeh(e.target.value)}
                    className="rounded border border-[#32323c] bg-[#121216] px-1.5 py-1 text-[10px] text-zinc-100"
                  >
                    {tgtObj.components.map((c) => (
                      <option key={c.id} value={c.type}>
                        {c.type}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Acción destino"
                    value={availableActions.includes(wireAction) ? wireAction : availableActions[0]}
                    onChange={(e) => setWireAction(e.target.value)}
                    className="rounded border border-[#32323c] bg-[#121216] px-1.5 py-1 text-[10px] font-mono text-emerald-300"
                  >
                    {availableActions.map((actName) => (
                      <option key={actName} value={actName}>
                        {actName}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={!srcComp || !tgtComp}
                  onClick={() => {
                    if (!srcComp || !tgtComp) return;
                    const resolvedSig = availableSignals.includes(wireSignal)
                      ? wireSignal
                      : availableSignals[0];
                    const resolvedAct = availableActions.includes(wireAction)
                      ? wireAction
                      : availableActions[0];
                    const newLink: WiringLink = {
                      id: createId('wire'),
                      sourceObjectId: srcObj.id,
                      sourceBehavior: srcComp.type,
                      signal: resolvedSig,
                      targetObjectId: tgtObj.id,
                      targetBehavior: tgtComp.type,
                      action: resolvedAct,
                      auto: false,
                    };
                    onUpdateScene((s) => ({
                      ...s,
                      wiringLinks: [...(s.wiringLinks ?? []), newLink],
                    }));
                  }}
                  className="w-full rounded bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
                >
                  + Conectar Cable
                </button>
              </div>
            )}

            <div className="space-y-1">
              {sceneWiringLinks.length === 0 ? (
                <p className="text-[10px] text-zinc-500">
                  No hay cables activos. Aplica un Arquetipo en el Inspector o crea un cable manual arriba.
                </p>
              ) : (
                sceneWiringLinks.map((lnk) => {
                  const sObj = objects.find((o) => o.id === lnk.sourceObjectId);
                  const tObj = objects.find((o) => o.id === lnk.targetObjectId);
                  return (
                    <div
                      key={lnk.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#2b2b36] bg-[#18181f] px-2 py-1 text-[10px]"
                    >
                      <span className="truncate font-mono text-zinc-200">
                        <span className="text-indigo-300">{sObj?.name ?? lnk.sourceObjectId}</span>.
                        {lnk.sourceBehavior}.{lnk.signal} ➔{' '}
                        <span className="text-emerald-300">{tObj?.name ?? lnk.targetObjectId}</span>.
                        {lnk.targetBehavior}.{lnk.action}
                        {lnk.auto ? ' (auto)' : ''}
                      </span>
                      {onUpdateScene && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateScene((s) => ({
                              ...s,
                              wiringLinks: (s.wiringLinks ?? []).filter((w) => w.id !== lnk.id),
                            }))
                          }
                          aria-label="Eliminar cable"
                          className="rounded p-0.5 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Catalog picker filtered items
  const pickerItems: Array<TriggerSchemaDef | ConditionSchemaDef | ActionSchemaDef> = (() => {
    if (!pickerTarget) return [];
    if (pickerTarget.kind === 'trigger') return searchMechanicDefs(ALL_TRIGGERS, pickerQuery, pickerCat);
    if (pickerTarget.kind === 'condition') return searchMechanicDefs(ALL_CONDITIONS, pickerQuery, pickerCat);
    return searchMechanicDefs(ALL_ACTIONS, pickerQuery, pickerCat);
  })();

  const subroutineNames = mechanics
    .filter((m) => m.trigger.event === 'rule.subroutine' || m.subroutineName)
    .map((m) => m.subroutineName || m.trigger.ruleName || m.name)
    .filter(Boolean);

  return (
    <div className="relative flex h-full min-h-0" onKeyDown={stopEditableKeyLeak}>
      <datalist id={varDatalistId}>
        {allVarNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="nx-subroutine-names">
        {subroutineNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {/* Columna izquierda: lista de reglas */}
      <div className="flex w-72 shrink-0 flex-col border-r border-[#2b2b33] bg-[#16161a]">
        <div className="flex items-center justify-between gap-1 border-b border-[#2b2b33] px-2 py-1.5">
          <div className="flex items-center gap-1">
            <span className="rounded bg-blue-600/20 px-1.5 py-0.5 text-[10.5px] font-semibold text-blue-300">
              Reglas ({mechanics.length})
            </span>
            <button
              type="button"
              onClick={() => setViewMode('wiring')}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-indigo-300 hover:bg-indigo-500/15"
              title="Ver Objetos, Arquetipos y Cables en vivo"
            >
              <Link2 className="h-3 w-3" />
              <span>Cables ({sceneWiringLinks.length})</span>
            </button>
            {onOpenVehicleWizard && (
              <button
                type="button"
                onClick={onOpenVehicleWizard}
                className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-300 hover:bg-emerald-600/30"
                title="Abrir Asistente Visual de Vehículos 3D"
              >
                <span>+ Vehículo</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleCreateRule}
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            <span>Nueva</span>
          </button>
        </div>

        <div className="border-b border-[#24242c] px-2 py-1">
          <div className="flex items-center gap-1.5 rounded border border-[#2c2c36] bg-[#111115] px-2 py-1">
            <Search className="h-3 w-3 text-zinc-500" />
            <input
              type="text"
              placeholder="Filtrar reglas..."
              value={ruleSearch}
              onChange={(e) => setRuleSearch(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {filteredMechanics.length === 0 ? (
            <p className="p-3 text-center text-[11px] text-zinc-500">
              No hay reglas estructuradas. Crea una regla CUANDO / SI / ENTONCES o usa el Asistente.
            </p>
          ) : (
            filteredMechanics.map((m) => {
              const selected = activeMechanic?.id === m.id;
              const trigDef = TRIGGER_DEFS[m.trigger.event];
              return (
                <div
                  key={m.id}
                  className={`flex items-center justify-between gap-1 rounded border px-2 py-1.5 text-xs ${
                    selected
                      ? 'border-blue-500/60 bg-blue-500/15 text-zinc-100'
                      : 'border-[#272730] bg-[#1c1c21] text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className="min-w-0 flex-1 text-left truncate"
                  >
                    <div className="flex items-center gap-1 truncate font-medium">
                      <span className="truncate">{m.name}</span>
                      {m.trigger.event === 'rule.subroutine' && (
                        <span className="shrink-0 rounded bg-amber-500/20 px-1 text-[9px] font-mono text-amber-300">
                          fn
                        </span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[10px] text-zinc-400">
                      {trigDef?.label ?? m.trigger.event} · {m.actions.length} acc.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateMechanic(m.id, (prev) => ({ ...prev, enabled: !prev.enabled }))
                    }
                    title={m.enabled ? 'Desactivar regla' : 'Activar regla'}
                    aria-label={`${m.enabled ? 'Desactivar' : 'Activar'} ${m.name}`}
                    className={`rounded p-1 ${
                      m.enabled ? 'text-emerald-400 hover:bg-emerald-500/10' : 'text-zinc-500 hover:bg-zinc-700/30'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = mechanics.filter((x) => x.id !== m.id);
                      onChangeMechanics(next);
                      if (selectedId === m.id) setSelectedId(next[0]?.id ?? null);
                    }}
                    title="Eliminar regla"
                    aria-label={`Eliminar regla ${m.name}`}
                    className="rounded p-1 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Columna derecha: editor estructurado CUANDO / SI / ENTONCES + SI NO, SI + EN CASO CONTRARIO */}
      <div className="flex-1 overflow-y-auto p-3">
        {!activeMechanic ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Selecciona o crea una regla para editar su disparador, condiciones y acciones.
          </div>
        ) : (
          <div className="space-y-3">
            {/* Header de la regla + modo de ejecución + variables locales */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  aria-label="Nombre de la regla"
                  value={activeMechanic.name}
                  onChange={(e) =>
                    updateMechanic(activeMechanic.id, (m) => ({ ...m, name: e.target.value }))
                  }
                  className="min-w-44 flex-1 rounded border border-[#32323c] bg-[#141416] px-2.5 py-1 text-xs font-semibold text-zinc-100 focus:border-blue-500 focus:outline-none"
                />
                <label className="flex items-center gap-1 text-xs text-zinc-300">
                  <span className="text-[11px] text-zinc-400">Prioridad</span>
                  <NumericInput
                    ariaLabel="Prioridad de regla"
                    value={activeMechanic.priority}
                    onChange={(priority) =>
                      updateMechanic(activeMechanic.id, (m) => ({ ...m, priority }))
                    }
                    className="w-14 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 font-mono text-xs text-zinc-100"
                  />
                </label>

                <select
                  aria-label="Modo de ejecución"
                  value={activeMechanic.executionMode ?? 'always'}
                  onChange={(e) =>
                    updateMechanic(activeMechanic.id, (m) => ({
                      ...m,
                      executionMode: e.target.value as MechanicExecutionMode,
                    }))
                  }
                  className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-[11px] text-zinc-200"
                >
                  <option value="always">Siempre</option>
                  <option value="once">Solo 1 vez</option>
                  <option value="every_n">Cada N veces</option>
                  <option value="cooldown">Con enfriamiento (Cooldown)</option>
                </select>

                {activeMechanic.executionMode === 'every_n' && (
                  <NumericInput
                    ariaLabel="Cada cuántas veces"
                    min={1}
                    value={Number(activeMechanic.everyNTimes ?? 2)}
                    onChange={(everyNTimes) =>
                      updateMechanic(activeMechanic.id, (m) => ({ ...m, everyNTimes }))
                    }
                    className="w-14 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 font-mono text-xs text-zinc-100"
                    title="Cada N veces"
                  />
                )}

                {activeMechanic.executionMode === 'cooldown' && (
                  <NumericInput
                    ariaLabel="Segundos de cooldown"
                    min={0.05}
                    step={0.1}
                    value={Number(activeMechanic.cooldownSec ?? 1)}
                    onChange={(cooldownSec) =>
                      updateMechanic(activeMechanic.id, (m) => ({ ...m, cooldownSec }))
                    }
                    className="w-16 rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 font-mono text-xs text-zinc-100"
                    title="Cooldown (s)"
                  />
                )}

                <button
                  type="button"
                  onClick={() => setShowLocalVars((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-medium ${
                    showLocalVars || (activeMechanic.localVariables?.length ?? 0) > 0
                      ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                      : 'border-[#32323c] bg-[#141416] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {showLocalVars ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  <span>Locales ({activeMechanic.localVariables?.length ?? 0})</span>
                </button>
              </div>

              {/* Resumen legible natural */}
              <div className="flex items-center gap-1.5 rounded border border-[#272734] bg-[#121218] px-2.5 py-1 text-[10.5px] text-zinc-300">
                <Sparkles className="h-3 w-3 shrink-0 text-sky-400" />
                <span className="truncate font-mono">
                  {formatRuleNaturalSentence(activeMechanic, objects)}
                </span>
              </div>

              {/* Variables locales por regla ($local.*) */}
              {showLocalVars && (
                <div className="rounded border border-indigo-500/30 bg-[#14141f] p-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-indigo-200">
                      Variables locales de esta regla (accesibles como <code className="font-mono">$local.nombre</code>)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextLv: RuleLocalVariableDef = {
                          id: createId('lvar'),
                          name: `temp_${(activeMechanic.localVariables?.length ?? 0) + 1}`,
                          type: 'number',
                          initialValue: 0,
                        };
                        updateMechanic(activeMechanic.id, (m) => ({
                          ...m,
                          localVariables: [...(m.localVariables ?? []), nextLv],
                        }));
                      }}
                      className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200 hover:bg-indigo-500/25"
                    >
                      + Local
                    </button>
                  </div>
                  {(activeMechanic.localVariables ?? []).map((lv, lIdx) => (
                    <div key={`${lv.name}-${lIdx}`} className="grid grid-cols-4 gap-1 items-center">
                      <input
                        type="text"
                        placeholder="nombre"
                        value={lv.name}
                        onChange={(e) =>
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            localVariables: (m.localVariables ?? []).map((x, i) =>
                              i === lIdx ? { ...x, name: e.target.value } : x
                            ),
                          }))
                        }
                        className="rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 text-[11px] text-zinc-100"
                      />
                      <select
                        value={lv.type}
                        onChange={(e) =>
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            localVariables: (m.localVariables ?? []).map((x, i) =>
                              i === lIdx
                                ? { ...x, type: e.target.value as RuleLocalVariableDef['type'] }
                                : x
                            ),
                          }))
                        }
                        className="rounded border border-[#32323c] bg-[#1a1a1e] px-1 py-0.5 text-[11px] text-zinc-100"
                      >
                        <option value="number">Número</option>
                        <option value="boolean">Booleano</option>
                        <option value="string">Texto</option>
                        <option value="list">Lista</option>
                        <option value="table">Tabla</option>
                        <option value="vector">Vector</option>
                        <option value="color">Color</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Valor inicial"
                        value={String(lv.initialValue ?? '')}
                        onChange={(e) =>
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            localVariables: (m.localVariables ?? []).map((x, i) =>
                              i === lIdx ? { ...x, initialValue: e.target.value } : x
                            ),
                          }))
                        }
                        className="rounded border border-[#32323c] bg-[#1a1a1e] px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            localVariables: (m.localVariables ?? []).filter((_, i) => i !== lIdx),
                          }))
                        }
                        className="justify-self-end rounded p-1 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Grid Principal: CUANDO | SI | ENTONCES */}
            <div className="grid grid-cols-1 gap-3 2xl:grid-cols-3">
              {/* 1. CUANDO */}
              <div className="min-w-0 rounded border border-sky-500/30 bg-[#15171e] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-sky-400">
                    <Zap className="h-3.5 w-3.5 shrink-0" />
                    <span>1. CUANDO (Disparador)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPicker({ kind: 'trigger', mechId: activeMechanic.id })}
                    className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25"
                  >
                    <Search className="h-2.5 w-2.5" />
                    <span>Catálogo ({ALL_TRIGGERS.length})</span>
                  </button>
                </div>

                <select
                  aria-label="Evento disparador"
                  value={activeMechanic.trigger.event}
                  onChange={(e) =>
                    updateMechanic(activeMechanic.id, (m) => ({
                      ...m,
                      trigger: {
                        ...m.trigger,
                        event: e.target.value as MechanicTriggerEvent,
                      },
                    }))
                  }
                  className="w-full min-w-0 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
                >
                  {groupedTriggers.map((grp) => (
                    <optgroup key={grp.cat} label={`— ${grp.meta.label} —`}>
                      {grp.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label} ({item.id})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                {renderTriggerInputs(activeMechanic)}
              </div>

              {/* 2. SI */}
              <div className="min-w-0 rounded border border-amber-500/30 bg-[#191713] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-amber-400">
                    2. SI ({activeMechanic.conditionGroup ? 'Árbol Y/O/NO' : activeMechanic.conditions.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {!activeMechanic.conditionGroup && (
                      <>
                        <select
                          aria-label="Lógica de condiciones"
                          value={activeMechanic.conditionCombinator ?? 'all'}
                          onChange={(e) =>
                            updateMechanic(activeMechanic.id, (m) => ({
                              ...m,
                              conditionCombinator: e.target.value as ConditionCombinator,
                            }))
                          }
                          className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 text-[10px] text-amber-200"
                        >
                          <option value="all">Todas (AND)</option>
                          <option value="any">Cualquiera (OR)</option>
                          <option value="none">Ninguna (NOT)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const nextCond: ConditionDefinition = {
                              id: createId('cond'),
                              type: 'object.visible',
                              target: objects[0]?.id,
                              value: true,
                            };
                            updateMechanic(activeMechanic.id, (m) => ({
                              ...m,
                              conditions: [...m.conditions, nextCond],
                            }));
                          }}
                          className="shrink-0 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25"
                        >
                          + Condición
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (activeMechanic.conditionGroup) {
                          const flat = activeMechanic.conditionGroup.conditions;
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            conditionGroup: undefined,
                            conditions: flat,
                            conditionCombinator: m.conditionGroup?.combinator ?? 'all',
                          }));
                        } else {
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            conditionGroup: {
                              id: createId('cgrp'),
                              combinator: m.conditionCombinator ?? 'all',
                              conditions: [...m.conditions],
                              groups: [],
                            },
                          }));
                        }
                      }}
                      className="shrink-0 rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300 hover:bg-violet-500/25"
                    >
                      {activeMechanic.conditionGroup ? 'Modo Simple' : '+ Grupos Y/O/NO'}
                    </button>
                  </div>
                </div>

                {activeMechanic.conditionGroup ? (
                  renderConditionGroupEditor(activeMechanic.conditionGroup, (nextGrp) =>
                    updateMechanic(activeMechanic.id, (m) => ({
                      ...m,
                      conditionGroup: nextGrp,
                      conditions: nextGrp.conditions,
                    }))
                  )
                ) : activeMechanic.conditions.length === 0 ? (
                  <p className="text-[11px] text-zinc-400">
                    Sin condiciones adicionales (se ejecuta siempre que ocurra el disparador).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeMechanic.conditions.map((cond) =>
                      renderConditionCard(
                        cond,
                        (patch) =>
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            conditions: m.conditions.map((c) =>
                              c.id === cond.id ? { ...c, ...patch } : c
                            ),
                          })),
                        () =>
                          updateMechanic(activeMechanic.id, (m) => ({
                            ...m,
                            conditions: m.conditions.filter((c) => c.id !== cond.id),
                          }))
                      )
                    )}
                  </div>
                )}
              </div>

              {/* 3. ENTONCES */}
              <div className="min-w-0 rounded border border-emerald-500/30 bg-[#131917] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-400">
                    3. ENTONCES ({activeMechanic.actions.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        openPicker({
                          kind: 'action',
                          apply: (actionType) => {
                            const nextAct: ActionDefinition = {
                              id: createId('act'),
                              type: actionType,
                              parameters: defaultActionParams(actionType),
                            };
                            updateMechanic(activeMechanic.id, (m) => ({
                              ...m,
                              actions: [...m.actions, nextAct],
                            }));
                          },
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-[#18221e] px-1.5 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <Search className="h-2.5 w-2.5" />
                      <span>Catálogo ({ALL_ACTIONS.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextAct: ActionDefinition = {
                          id: createId('act'),
                          type: 'audio.beep',
                          parameters: { preset: 'coin', channel: 'sfx' },
                        };
                        updateMechanic(activeMechanic.id, (m) => ({
                          ...m,
                          actions: [...m.actions, nextAct],
                        }));
                      }}
                      className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      + Acción
                    </button>
                  </div>
                </div>

                {renderActionListEditor(activeMechanic.actions, (nextActions) =>
                  updateMechanic(activeMechanic.id, (m) => ({ ...m, actions: nextActions }))
                )}
              </div>
            </div>

            {/* 4. RAMAS SI NO, SI... (ELSE IF) y EN CASO CONTRARIO (ELSE) */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* SI NO, SI... */}
              <div className="rounded border border-indigo-500/30 bg-[#14141d] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-300">
                    4. SI NO, SI... ({activeMechanic.elseIfBranches?.length ?? 0})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextBranch: MechanicElseIfBranch = {
                        id: createId('elif'),
                        conditionCombinator: 'all',
                        conditions: [
                          {
                            id: createId('cond'),
                            type: 'variable.compare',
                            variable: variables[0]?.name ?? 'puntos',
                            operator: '>=',
                            value: 10,
                          },
                        ],
                        actions: [
                          {
                            id: createId('act'),
                            type: 'audio.beep',
                            parameters: { preset: 'powerup', channel: 'sfx' },
                          },
                        ],
                      };
                      updateMechanic(activeMechanic.id, (m) => ({
                        ...m,
                        elseIfBranches: [...(m.elseIfBranches ?? []), nextBranch],
                      }));
                    }}
                    className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200 hover:bg-indigo-500/25"
                  >
                    + Rama ELSE IF
                  </button>
                </div>

                {(activeMechanic.elseIfBranches?.length ?? 0) === 0 ? (
                  <p className="text-[10.5px] text-zinc-500">
                    Opcional: si las condiciones principales fallan, prueba estas ramas en orden.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(activeMechanic.elseIfBranches ?? []).map((branch, bIdx) => (
                      <div
                        key={branch.id}
                        className="rounded border border-indigo-500/25 bg-[#101018] p-2 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-semibold text-indigo-300">
                            Rama SI NO, SI #{bIdx + 1}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateMechanic(activeMechanic.id, (m) => ({
                                  ...m,
                                  elseIfBranches: (m.elseIfBranches ?? []).map((b) =>
                                    b.id === branch.id
                                      ? {
                                          ...b,
                                          conditions: [
                                            ...b.conditions,
                                            {
                                              id: createId('cond'),
                                              type: 'variable.compare',
                                              variable: variables[0]?.name ?? 'puntos',
                                              operator: '>=',
                                              value: 1,
                                            },
                                          ],
                                        }
                                      : b
                                  ),
                                }))
                              }
                              className="rounded border border-amber-500/35 px-1.5 py-0.5 text-[9.5px] text-amber-300"
                            >
                              + SI
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateMechanic(activeMechanic.id, (m) => ({
                                  ...m,
                                  elseIfBranches: (m.elseIfBranches ?? []).map((b) =>
                                    b.id === branch.id
                                      ? {
                                          ...b,
                                          actions: [
                                            ...b.actions,
                                            {
                                              id: createId('act'),
                                              type: 'audio.beep',
                                              parameters: { preset: 'coin', channel: 'sfx' },
                                            },
                                          ],
                                        }
                                      : b
                                  ),
                                }))
                              }
                              className="rounded border border-emerald-500/35 px-1.5 py-0.5 text-[9.5px] text-emerald-300"
                            >
                              + ENTONCES
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateMechanic(activeMechanic.id, (m) => ({
                                  ...m,
                                  elseIfBranches: (m.elseIfBranches ?? []).filter(
                                    (b) => b.id !== branch.id
                                  ),
                                }))
                              }
                              className="rounded p-0.5 text-zinc-500 hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          {branch.conditions.map((c) =>
                            renderConditionCard(
                              c,
                              (patch) =>
                                updateMechanic(activeMechanic.id, (m) => ({
                                  ...m,
                                  elseIfBranches: (m.elseIfBranches ?? []).map((b) =>
                                    b.id === branch.id
                                      ? {
                                          ...b,
                                          conditions: b.conditions.map((x) =>
                                            x.id === c.id ? { ...x, ...patch } : x
                                          ),
                                        }
                                      : b
                                  ),
                                })),
                              () =>
                                updateMechanic(activeMechanic.id, (m) => ({
                                  ...m,
                                  elseIfBranches: (m.elseIfBranches ?? []).map((b) =>
                                    b.id === branch.id
                                      ? {
                                          ...b,
                                          conditions: b.conditions.filter((x) => x.id !== c.id),
                                        }
                                      : b
                                  ),
                                }))
                            )
                          )}
                        </div>

                        {renderActionListEditor(
                          branch.actions,
                          (nextActs) =>
                            updateMechanic(activeMechanic.id, (m) => ({
                              ...m,
                              elseIfBranches: (m.elseIfBranches ?? []).map((b) =>
                                b.id === branch.id ? { ...b, actions: nextActs } : b
                              ),
                            })),
                          1
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* EN CASO CONTRARIO (ELSE) */}
              <div className="rounded border border-rose-500/30 bg-[#1a1316] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-rose-300">
                    5. EN CASO CONTRARIO ({activeMechanic.elseActions?.length ?? 0})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateMechanic(activeMechanic.id, (m) => ({
                        ...m,
                        elseActions: [
                          ...(m.elseActions ?? []),
                          {
                            id: createId('act'),
                            type: 'audio.beep',
                            parameters: { preset: 'hit', channel: 'sfx' },
                          },
                        ],
                      }))
                    }
                    className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    + Acción ELSE
                  </button>
                </div>

                {(activeMechanic.elseActions?.length ?? 0) === 0 ? (
                  <p className="text-[10.5px] text-zinc-500">
                    Opcional: acciones a ejecutar cuando el disparador ocurra pero ninguna condición se cumpla.
                  </p>
                ) : (
                  renderActionListEditor(
                    activeMechanic.elseActions ?? [],
                    (nextElse) =>
                      updateMechanic(activeMechanic.id, (m) => ({ ...m, elseActions: nextElse })),
                    1
                  )
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal / Drawer Buscador del Catálogo Completo (113 CUANDO / 71 SI / 169 ENTONCES) */}
      {pickerTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPickerTarget(null)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#323240] bg-[#14141a] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#282834] px-4 py-2.5">
              <div className="text-sm font-semibold text-zinc-100">
                {pickerTarget.kind === 'trigger'
                  ? `Catálogo de Disparadores CUANDO (${ALL_TRIGGERS.length})`
                  : pickerTarget.kind === 'condition'
                    ? `Catálogo de Condiciones SI (${ALL_CONDITIONS.length})`
                    : `Catálogo de Acciones ENTONCES (${ALL_ACTIONS.length})`}
              </div>
              <button
                type="button"
                aria-label="Cerrar catálogo"
                onClick={() => setPickerTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#282834] p-3 space-y-2">
              <div className="flex items-center gap-2 rounded border border-[#343444] bg-[#0e0e13] px-2.5 py-1.5">
                <Search className="h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Busca en español: inventario, misión, diálogo, clima, ritmo, partícula, guardar..."
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setPickerCat('all')}
                  className={`rounded border px-2 py-0.5 text-[10.5px] font-medium ${
                    pickerCat === 'all'
                      ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                      : 'border-[#2e2e3a] bg-[#1a1a22] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Todas
                </button>
                {CATEGORY_ORDER.map((cat) => {
                  const meta = MECHANIC_CATEGORIES[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPickerCat(cat)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] font-medium ${
                        pickerCat === cat
                          ? meta.badgeClass
                          : 'border-[#2e2e3a] bg-[#1a1a22] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <CategoryIcon cat={cat} className="h-3 w-3" />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid flex-1 grid-cols-1 sm:grid-cols-2 gap-1.5 overflow-y-auto p-3">
              {pickerItems.map((item) => {
                const meta = MECHANIC_CATEGORIES[item.category];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (pickerTarget.kind === 'trigger') {
                        updateMechanic(pickerTarget.mechId, (m) => ({
                          ...m,
                          trigger: {
                            ...m.trigger,
                            event: item.id as MechanicTriggerEvent,
                          },
                        }));
                      } else if (pickerTarget.kind === 'condition') {
                        pickerTarget.apply(item.id as ConditionType);
                      } else {
                        pickerTarget.apply(item.id as ActionType);
                      }
                      setPickerTarget(null);
                    }}
                    className="flex flex-col items-start rounded border border-[#282834] bg-[#191922] p-2 text-left hover:border-blue-500/60 hover:bg-[#1e1e2c]"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">{item.label}</span>
                      <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] ${meta.badgeClass}`}>
                        <CategoryIcon cat={item.category} className="h-2.5 w-2.5" />
                        <span>{meta.label.split(' ')[0]}</span>
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-zinc-400">{item.id}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
