import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  DataTableDef,
  DialogueGraph,
  GameObjectData,
  I18nConfig,
  ProjectVariable,
} from '../../engine/core/types';
import {
  analyzeCodeOffline,
  applyAllOfflineCodeFixes,
  formatCodeOffline,
  type OfflineCodeDiagnostic,
  type OfflineCodeLanguage,
  type OfflineCodeScope,
  type OfflineSuggestedParam,
} from '../../engine/scripting/offlineCodeBot';
import type { ForgeParamSchema, ForgePortDef } from '../../forge/model/forgeTypes';

export interface NexusProCodeEditorProps {
  id?: string;
  ariaLabel?: string;
  title?: string;
  code: string;
  onChange: (nextCode: string) => void;
  language?: OfflineCodeLanguage;
  scope?: OfflineCodeScope;
  securityMode?: 'safe_sandbox' | 'trusted_js';
  variables?: ProjectVariable[];
  dataTables?: DataTableDef[];
  i18n?: I18nConfig;
  dialogues?: DialogueGraph[];
  objects?: GameObjectData[];
  declaredPorts?: ForgePortDef[];
  declaredParams?: Array<ForgeParamSchema | { key: string; label?: string }>;
  onAddSuggestedParam?: (param: OfflineSuggestedParam) => void;
  minHeightClass?: string;
  extraHeaderRight?: React.ReactNode;
  footerExtra?: React.ReactNode;
}

interface AutocompleteItem {
  insertText: string;
  label: string;
  detail: string;
  category:
    | 'Nexus API'
    | 'Self'
    | 'Puerto'
    | 'Parámetro'
    | 'Variable'
    | 'Tabla'
    | 'Diálogo'
    | 'Objeto'
    | 'i18n'
    | 'UI Attr'
    | 'CSS';
}

interface Token {
  text: string;
  className: string;
}

const JS_KEYWORDS = new Set([
  'export',
  'default',
  'import',
  'from',
  'function',
  'const',
  'let',
  'var',
  'if',
  'else',
  'return',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'class',
  'new',
  'typeof',
  'instanceof',
  'true',
  'false',
  'null',
  'undefined',
  'async',
  'await',
  'try',
  'catch',
  'finally',
  'throw',
  'this',
]);

const JS_ENGINE_GLOBALS = new Set([
  'nexus',
  'self',
  'api',
  'Math',
  'Number',
  'String',
  'Boolean',
  'Array',
  'Object',
  'JSON',
  'console',
]);

const JS_HOOKS = new Set([
  'onStart',
  'onUpdate',
  'onCollisionEnter',
  'onClick',
  'onDestroy',
  'onMount',
  'onAction',
]);

function tokenizeJsLine(line: string, inBlockCommentStart: boolean): {
  tokens: Token[];
  endsInBlockComment: boolean;
} {
  const tokens: Token[] = [];
  let i = 0;
  let inBlockComment = inBlockCommentStart;

  const pushToken = (text: string, className: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.className === className) {
      prev.text += text;
    } else {
      tokens.push({ text, className });
    }
  };

  while (i < line.length) {
    if (inBlockComment) {
      const endIdx = line.indexOf('*/', i);
      if (endIdx === -1) {
        pushToken(line.slice(i), 'text-emerald-400/75 italic');
        return { tokens, endsInBlockComment: true };
      }
      pushToken(line.slice(i, endIdx + 2), 'text-emerald-400/75 italic');
      i = endIdx + 2;
      inBlockComment = false;
      continue;
    }

    const ch = line[i];
    const next = line[i + 1] ?? '';

    if (ch === '/' && next === '/') {
      pushToken(line.slice(i), 'text-emerald-400/75 italic');
      break;
    }
    if (ch === '/' && next === '*') {
      const endIdx = line.indexOf('*/', i + 2);
      if (endIdx === -1) {
        pushToken(line.slice(i), 'text-emerald-400/75 italic');
        return { tokens, endsInBlockComment: true };
      }
      pushToken(line.slice(i, endIdx + 2), 'text-emerald-400/75 italic');
      i = endIdx + 2;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      pushToken(line.slice(i, j), 'text-amber-300');
      i = j;
      continue;
    }

    if (/\d/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[\d.xXa-fA-F]/.test(line[j])) j++;
      pushToken(line.slice(i, j), 'text-orange-300');
      i = j;
      continue;
    }

    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_$]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (JS_KEYWORDS.has(word)) {
        pushToken(word, 'text-fuchsia-400 font-medium');
      } else if (JS_ENGINE_GLOBALS.has(word)) {
        pushToken(word, 'text-cyan-300 font-semibold');
      } else if (JS_HOOKS.has(word)) {
        pushToken(word, 'text-sky-300 font-semibold');
      } else if (line[j] === '(') {
        pushToken(word, 'text-blue-300');
      } else {
        pushToken(word, 'text-zinc-100');
      }
      i = j;
      continue;
    }

    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /\s/.test(line[j])) j++;
      pushToken(line.slice(i, j), 'text-zinc-100');
      i = j;
      continue;
    }

    pushToken(ch, 'text-zinc-400');
    i++;
  }

  return { tokens, endsInBlockComment: inBlockComment };
}

function tokenizeHtmlLine(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < line.length) {
    if (line.startsWith('<!--', i)) {
      const end = line.indexOf('-->', i + 4);
      const sliceEnd = end === -1 ? line.length : end + 3;
      tokens.push({ text: line.slice(i, sliceEnd), className: 'text-emerald-400/75 italic' });
      i = sliceEnd;
      continue;
    }
    if (line[i] === '<') {
      const tagMatch = line.slice(i).match(/^<\/?[a-zA-Z][a-zA-Z0-9-]*/);
      if (tagMatch) {
        tokens.push({ text: tagMatch[0], className: 'text-sky-400 font-medium' });
        i += tagMatch[0].length;
        continue;
      }
    }
    if (line[i] === '>' || line.startsWith('/>', i)) {
      const len = line.startsWith('/>', i) ? 2 : 1;
      tokens.push({ text: line.slice(i, i + len), className: 'text-sky-400' });
      i += len;
      continue;
    }
    if (line[i] === '"' || line[i] === "'") {
      const q = line[i];
      let j = i + 1;
      while (j < line.length && line[j] !== q) j++;
      if (j < line.length) j++;
      tokens.push({ text: line.slice(i, j), className: 'text-amber-300' });
      i = j;
      continue;
    }
    const nexusAttr = line.slice(i).match(/^data-nexus-[a-zA-Z0-9-]+/);
    if (nexusAttr) {
      tokens.push({ text: nexusAttr[0], className: 'text-cyan-300 font-semibold' });
      i += nexusAttr[0].length;
      continue;
    }
    const attrMatch = line.slice(i).match(/^[a-zA-Z-:]+(?=\s*=)/);
    if (attrMatch) {
      tokens.push({ text: attrMatch[0], className: 'text-violet-300' });
      i += attrMatch[0].length;
      continue;
    }
    tokens.push({ text: line[i], className: 'text-zinc-200' });
    i++;
  }
  return tokens;
}

function tokenizeCssLine(line: string, inBlockCommentStart: boolean): {
  tokens: Token[];
  endsInBlockComment: boolean;
} {
  const tokens: Token[] = [];
  let i = 0;
  let inBlock = inBlockCommentStart;
  while (i < line.length) {
    if (inBlock) {
      const end = line.indexOf('*/', i);
      if (end === -1) {
        tokens.push({ text: line.slice(i), className: 'text-emerald-400/75 italic' });
        return { tokens, endsInBlockComment: true };
      }
      tokens.push({ text: line.slice(i, end + 2), className: 'text-emerald-400/75 italic' });
      i = end + 2;
      inBlock = false;
      continue;
    }
    if (line.startsWith('/*', i)) {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) {
        tokens.push({ text: line.slice(i), className: 'text-emerald-400/75 italic' });
        return { tokens, endsInBlockComment: true };
      }
      tokens.push({ text: line.slice(i, end + 2), className: 'text-emerald-400/75 italic' });
      i = end + 2;
      continue;
    }
    const atRule = line.slice(i).match(/^@[a-zA-Z-]+/);
    if (atRule) {
      tokens.push({ text: atRule[0], className: 'text-fuchsia-400 font-medium' });
      i += atRule[0].length;
      continue;
    }
    const hexColor = line.slice(i).match(/^#[0-9a-fA-F]{3,8}\b/);
    if (hexColor) {
      tokens.push({ text: hexColor[0], className: 'text-amber-300' });
      i += hexColor[0].length;
      continue;
    }
    const propMatch = line.slice(i).match(/^[a-zA-Z-]+(?=\s*:)/);
    if (propMatch && !line.slice(0, i).includes('{')) {
      tokens.push({ text: propMatch[0], className: 'text-cyan-300' });
      i += propMatch[0].length;
      continue;
    }
    const numUnit = line.slice(i).match(/^-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms|deg)?\b/);
    if (numUnit) {
      tokens.push({ text: numUnit[0], className: 'text-orange-300' });
      i += numUnit[0].length;
      continue;
    }
    const selMatch = line.slice(i).match(/^[.#][a-zA-Z0-9_-]+/);
    if (selMatch) {
      tokens.push({ text: selMatch[0], className: 'text-sky-300 font-medium' });
      i += selMatch[0].length;
      continue;
    }
    tokens.push({ text: line[i], className: 'text-zinc-200' });
    i++;
  }
  return { tokens, endsInBlockComment: inBlock };
}

const CATEGORY_BADGE_CLASSES: Record<AutocompleteItem['category'], string> = {
  'Nexus API': 'bg-cyan-500/20 text-cyan-200',
  Self: 'bg-sky-500/20 text-sky-200',
  Puerto: 'bg-emerald-500/20 text-emerald-200',
  'Parámetro': 'bg-violet-500/20 text-violet-200',
  Variable: 'bg-amber-500/20 text-amber-200',
  Tabla: 'bg-indigo-500/20 text-indigo-200',
  'Diálogo': 'bg-pink-500/20 text-pink-200',
  Objeto: 'bg-blue-500/20 text-blue-200',
  i18n: 'bg-teal-500/20 text-teal-200',
  'UI Attr': 'bg-cyan-500/20 text-cyan-200',
  CSS: 'bg-sky-500/20 text-sky-200',
};

export const NexusProCodeEditor: React.FC<NexusProCodeEditorProps> = ({
  id,
  ariaLabel,
  title,
  code,
  onChange,
  language = 'js',
  scope = 'script',
  securityMode = 'safe_sandbox',
  variables = [],
  dataTables = [],
  i18n,
  dialogues = [],
  objects = [],
  declaredPorts = [],
  declaredParams = [],
  onAddSuggestedParam,
  minHeightClass = 'min-h-[260px]',
  extraHeaderRight,
  footerExtra,
}) => {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [botPanelOpen, setBotPanelOpen] = useState(true);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [botNotice, setBotNotice] = useState<string | null>(null);
  const [cursorInfo, setCursorInfo] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [scrollPos, setScrollPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const [menuOpen, setMenuOpen] = useState(false);
  const [prefix, setPrefix] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const analysisContext = useMemo(
    () => ({
      language,
      scope,
      securityMode,
      declaredPorts,
      declaredParams,
    }),
    [language, scope, securityMode, declaredPorts, declaredParams]
  );

  const diagnostics = useMemo(
    () => analyzeCodeOffline(code, analysisContext),
    [code, analysisContext]
  );

  const errorCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'error').length,
    [diagnostics]
  );
  const warningCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'warning').length,
    [diagnostics]
  );
  const fixableCount = useMemo(
    () => diagnostics.filter((d) => Boolean(d.patchCode)).length,
    [diagnostics]
  );

  const diagByLine = useMemo(() => {
    const map = new Map<number, OfflineCodeDiagnostic[]>();
    for (const d of diagnostics) {
      const list = map.get(d.line) ?? [];
      list.push(d);
      map.set(d.line, list);
    }
    return map;
  }, [diagnostics]);

  const highlightedLines = useMemo(() => {
    const rawLines = code.split('\n');
    if (language === 'html') {
      return rawLines.map((line) => tokenizeHtmlLine(line));
    }
    if (language === 'css') {
      let inBlock = false;
      return rawLines.map((line) => {
        const res = tokenizeCssLine(line, inBlock);
        inBlock = res.endsInBlockComment;
        return res.tokens;
      });
    }
    let inBlock = false;
    return rawLines.map((line) => {
      const res = tokenizeJsLine(line, inBlock);
      inBlock = res.endsInBlockComment;
      return res.tokens;
    });
  }, [code, language]);

  const allSuggestions = useMemo<AutocompleteItem[]>(() => {
    if (language === 'html') {
      return [
        { insertText: `data-nexus-var=""`, label: 'data-nexus-var="nombre"', detail: 'Vincula texto a variable', category: 'UI Attr' },
        { insertText: `data-nexus-progress="" data-nexus-max="100"`, label: 'data-nexus-progress="var"', detail: 'Barra de progreso viva', category: 'UI Attr' },
        { insertText: `data-nexus-action="pause.toggle"`, label: 'data-nexus-action="pause.toggle"', detail: 'Alterna pausa del juego', category: 'UI Attr' },
        { insertText: `data-nexus-action="scene.restart"`, label: 'data-nexus-action="scene.restart"', detail: 'Reinicia escena actual', category: 'UI Attr' },
        { insertText: `data-nexus-action="ui.closeSelf"`, label: 'data-nexus-action="ui.closeSelf"', detail: 'Cierra este widget', category: 'UI Attr' },
        { insertText: `data-nexus-action="event.emit" data-nexus-param=""`, label: 'data-nexus-action="event.emit"', detail: 'Emite evento al motor', category: 'UI Attr' },
        { insertText: `data-nexus-audio-bus="sfx"`, label: 'data-nexus-audio-bus="sfx|music"', detail: 'Slider volumen real', category: 'UI Attr' },
        ...variables.map((v) => ({
          insertText: `data-nexus-var="${v.name}"`,
          label: `var HTML: ${v.name}`,
          detail: `Variable (${v.type})`,
          category: 'Variable' as const,
        })),
      ];
    }

    if (language === 'css') {
      return [
        { insertText: `display: flex;\nalign-items: center;\njustify-content: space-between;`, label: 'display: flex (centrado)', detail: 'Distribución flexible', category: 'CSS' },
        { insertText: `background: linear-gradient(135deg, rgba(16, 22, 36, 0.92), rgba(28, 39, 62, 0.88));`, label: 'background: linear-gradient(...)', detail: 'Fondo degradado HUD', category: 'CSS' },
        { insertText: `border: 1px solid rgba(56, 189, 248, 0.45);\nborder-radius: 10px;`, label: 'border + radius', detail: 'Borde HUD NEXUS', category: 'CSS' },
        { insertText: `transition: transform 0.18s ease, opacity 0.18s ease;`, label: 'transition suave', detail: 'Transición animada', category: 'CSS' },
        { insertText: `@keyframes popIn {\n  from { transform: scale(0.94); opacity: 0; }\n  to { transform: scale(1); opacity: 1; }\n}`, label: '@keyframes popIn', detail: 'Animación de entrada', category: 'CSS' },
      ];
    }

    const base: AutocompleteItem[] = [
      { insertText: `nexus.vars.get('')`, label: 'nexus.vars.get(nombre)', detail: 'Lee variable global', category: 'Nexus API' },
      { insertText: `nexus.vars.set('', 0)`, label: 'nexus.vars.set(nombre, valor)', detail: 'Asigna variable global', category: 'Nexus API' },
      { insertText: `nexus.vars.add('', 1)`, label: 'nexus.vars.add(nombre, delta)', detail: 'Suma a variable numérica', category: 'Nexus API' },
      { insertText: `nexus.getLinkedObject(self, '')`, label: 'nexus.getLinkedObject(self, puerto)', detail: 'Primer objeto conectado en Forge', category: 'Nexus API' },
      { insertText: `nexus.getLinkedObjects(self, '')`, label: 'nexus.getLinkedObjects(self, puerto)', detail: 'Lista conectada al puerto', category: 'Nexus API' },
      { insertText: `nexus.world.getSurfaceHeight(self.x, self.z, [])`, label: 'nexus.world.getSurfaceHeight(x, z, list)', detail: 'Altura real del terreno/suelo', category: 'Nexus API' },
      { insertText: `nexus.world.raycast(self.x, self.y, self.z, 0, -1, 0, 20)`, label: 'nexus.world.raycast(...)', detail: 'Rayo físico en el mundo', category: 'Nexus API' },
      { insertText: `nexus.input.isHeld('KeyE')`, label: 'nexus.input.isHeld(tecla)', detail: 'Tecla mantenida', category: 'Nexus API' },
      { insertText: `nexus.input.justPressed('KeyE')`, label: 'nexus.input.justPressed(tecla)', detail: 'Pulsación única', category: 'Nexus API' },
      { insertText: `nexus.input.getAxis()`, label: 'nexus.input.getAxis()', detail: 'Vector { x, y } WASD/Flechas', category: 'Nexus API' },
      { insertText: `nexus.findByName('')`, label: 'nexus.findByName(nombre)', detail: 'Busca objeto en escena', category: 'Nexus API' },
      { insertText: `nexus.findByTag('Player')`, label: 'nexus.findByTag(tag)', detail: 'Objetos por etiqueta', category: 'Nexus API' },
      { insertText: `nexus.audio.playSfx('coin', 1)`, label: 'nexus.audio.playSfx(id, vol)', detail: 'Reproduce SFX', category: 'Nexus API' },
      { insertText: `nexus.particles.burst(self.x, self.y, '#38bdf8', 16)`, label: 'nexus.particles.burst(...)', detail: 'Explosión de partículas', category: 'Nexus API' },
      { insertText: `nexus.ui.showToast('Mensaje', 2)`, label: 'nexus.ui.showToast(texto, seg)', detail: 'Aviso HUD en pantalla', category: 'Nexus API' },
      { insertText: `nexus.emitEvent('')`, label: 'nexus.emitEvent(evento)', detail: 'Emite evento global', category: 'Nexus API' },
      { insertText: `nexus.scene.load('')`, label: 'nexus.scene.load(escena)', detail: 'Cambia de escena', category: 'Nexus API' },
      { insertText: `nexus.dialogue.start('')`, label: 'nexus.dialogue.start(id)', detail: 'Inicia diálogo ramificado', category: 'Nexus API' },
      { insertText: `nexus.data.get('', '')`, label: 'nexus.data.get(tabla, fila)', detail: 'Consulta tabla de datos', category: 'Nexus API' },
      { insertText: `nexus.i18n.t('')`, label: 'nexus.i18n.t(clave)', detail: 'Traduce clave i18n', category: 'Nexus API' },
      { insertText: `self.moveTowards(target, speed, dt)`, label: 'self.moveTowards(objetivo, vel, dt)', detail: 'Mover hacia objetivo', category: 'Self' },
      { insertText: `self.setVelocity(vx, vy, vz)`, label: 'self.setVelocity(vx, vy, vz)', detail: 'Asigna velocidad física', category: 'Self' },
      { insertText: `self.applyImpulse(0, 8, 0)`, label: 'self.applyImpulse(ix, iy, iz)', detail: 'Impulso físico instantáneo', category: 'Self' },
      { insertText: `self.setAnimState('run')`, label: 'self.setAnimState(estado)', detail: 'Cambia estado de animación', category: 'Self' },
      { insertText: `self.hasTag('Player')`, label: 'self.hasTag(tag)', detail: 'Comprueba etiqueta', category: 'Self' },
      { insertText: `self.destroy()`, label: 'self.destroy()', detail: 'Destruye este objeto', category: 'Self' },
    ];

    for (const p of declaredPorts) {
      const fnName = p.cardinality === 'many' ? 'getLinkedObjects' : 'getLinkedObject';
      base.push({
        insertText: `nexus.${fnName}(self, '${p.id}')`,
        label: `puerto: ${p.id} (${p.label})`,
        detail: `${p.direction === 'in' ? 'Entrada' : 'Salida'} · ${p.valueType}`,
        category: 'Puerto',
      });
    }

    for (const pr of declaredParams) {
      base.push({
        insertText: `self.params.${pr.key}`,
        label: `self.params.${pr.key}`,
        detail: pr.label ?? 'Parámetro editable',
        category: 'Parámetro',
      });
    }

    for (const v of variables) {
      base.push({
        insertText: `nexus.vars.get('${v.name}')`,
        label: `var: ${v.name}`,
        detail: `Variable (${v.type})`,
        category: 'Variable',
      });
    }
    for (const dt of dataTables) {
      base.push({
        insertText: `nexus.data.get('${dt.name}')`,
        label: `tabla: ${dt.name}`,
        detail: `${dt.rows.length} filas`,
        category: 'Tabla',
      });
    }
    for (const dg of dialogues) {
      base.push({
        insertText: `nexus.dialogue.start('${dg.id}')`,
        label: `diálogo: ${dg.name}`,
        detail: `${dg.nodes.length} nodos`,
        category: 'Diálogo',
      });
    }
    for (const k of Object.keys(i18n?.entries ?? {})) {
      base.push({
        insertText: `nexus.i18n.t('${k}')`,
        label: `i18n: ${k}`,
        detail: 'Clave de idioma',
        category: 'i18n',
      });
    }
    for (const o of objects.slice(0, 20)) {
      base.push({
        insertText: `nexus.findByName('${o.name}')`,
        label: `obj: ${o.name}`,
        detail: o.type,
        category: 'Objeto',
      });
    }

    return base;
  }, [language, declaredPorts, declaredParams, variables, dataTables, dialogues, i18n, objects]);

  const filtered = useMemo(() => {
    const q = prefix.trim().toLowerCase();
    if (!q) return allSuggestions.slice(0, 14);
    return allSuggestions
      .filter(
        (s) =>
          s.label.toLowerCase().includes(q) ||
          s.insertText.toLowerCase().includes(q) ||
          s.detail.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [allSuggestions, prefix]);

  const syncScroll = useCallback(() => {
    const ta = taRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
    setScrollPos({ top: ta.scrollTop, left: ta.scrollLeft });
  }, []);

  const updateCursorFromTa = useCallback(() => {
    const ta = taRef.current;
    if (!ta) return;
    const pos = ta.selectionStart ?? 0;
    const before = ta.value.slice(0, pos);
    const linesBefore = before.split('\n');
    setCursorInfo({
      line: linesBefore.length,
      col: (linesBefore[linesBefore.length - 1]?.length ?? 0) + 1,
    });
  }, []);

  const extractPrefixAtCursor = (text: string, pos: number): string => {
    const slice = text.slice(Math.max(0, pos - 48), pos);
    const m = slice.match(/([a-zA-Z0-9_.-]+)$/);
    return m ? m[1] : '';
  };

  const pushCodeChangeWithUndo = useCallback(
    (nextCode: string, reasonLabel?: string) => {
      if (nextCode === code) return;
      setUndoStack((prev) => [...prev.slice(-11), code]);
      onChange(nextCode);
      if (reasonLabel) {
        setBotNotice(reasonLabel);
      }
    },
    [code, onChange]
  );

  const applySuggestion = (sug: AutocompleteItem) => {
    const ta = taRef.current;
    const pos = ta?.selectionStart ?? code.length;
    const pfx = extractPrefixAtCursor(code, pos);
    const start = pos - pfx.length;
    const next = code.slice(0, start) + sug.insertText + code.slice(pos);
    const caret = start + sug.insertText.length;
    pendingSelectionRef.current = { start: caret, end: caret };
    onChange(next);
    setMenuOpen(false);
  };

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const ta = taRef.current;
    if (!pending || !ta) return;
    pendingSelectionRef.current = null;
    ta.focus();
    ta.setSelectionRange(pending.start, pending.end);
    updateCursorFromTa();
  }, [code, updateCursorFromTa]);

  const jumpToLine = useCallback((lineNum: number) => {
    const ta = taRef.current;
    if (!ta) return;
    const lines = code.split('\n');
    const clampedLine = Math.max(1, Math.min(lines.length, lineNum));
    let offset = 0;
    for (let i = 0; i < clampedLine - 1; i++) {
      offset += lines[i].length + 1;
    }
    ta.focus();
    ta.setSelectionRange(offset, offset + (lines[clampedLine - 1]?.length ?? 0));
    const targetTop = Math.max(0, (clampedLine - 3) * 20);
    ta.scrollTop = targetTop;
    syncScroll();
    updateCursorFromTa();
  }, [code, syncScroll, updateCursorFromTa]);

  useEffect(() => {
    if (!botNotice) return;
    const timer = setTimeout(() => setBotNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [botNotice]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !menuOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onGlobalKey, true);
    return () => window.removeEventListener('keydown', onGlobalKey, true);
  }, [isFullscreen, menuOpen]);

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'F11') {
      e.preventDefault();
      setIsFullscreen((v) => !v);
      return;
    }

    if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault();
      const pos = e.currentTarget.selectionStart ?? code.length;
      setPrefix(extractPrefixAtCursor(code, pos));
      setActiveIdx(0);
      setMenuOpen(true);
      return;
    }

    if (menuOpen && filtered.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % filtered.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySuggestion(filtered[Math.min(activeIdx, filtered.length - 1)]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMenuOpen(false);
        return;
      }
    }

    const ta = e.currentTarget;
    const selStart = ta.selectionStart ?? 0;
    const selEnd = ta.selectionEnd ?? selStart;

    // Comentar / descomentar línea con Ctrl+/
    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
      e.preventDefault();
      const lineStart = code.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
      const lineEndIdx = code.indexOf('\n', selEnd);
      const blockEnd = lineEndIdx === -1 ? code.length : lineEndIdx;
      const segment = code.slice(lineStart, blockEnd);
      const commentPrefix = language === 'js' ? '// ' : '';
      if (language === 'js') {
        const segLines = segment.split('\n');
        const allCommented = segLines.every((l) => l.trim() === '' || /^\s*\/\//.test(l));
        const nextLines = segLines.map((l) =>
          allCommented ? l.replace(/^(\s*)\/\/\s?/, '$1') : l.replace(/^(\s*)/, `$1${commentPrefix}`)
        );
        const replacement = nextLines.join('\n');
        const nextCode = code.slice(0, lineStart) + replacement + code.slice(blockEnd);
        pendingSelectionRef.current = { start: lineStart, end: lineStart + replacement.length };
        onChange(nextCode);
      }
      return;
    }

    // Tab / Shift+Tab para sangría de 2 espacios
    if (e.key === 'Tab') {
      e.preventDefault();
      if (selStart === selEnd && !e.shiftKey) {
        const next = code.slice(0, selStart) + '  ' + code.slice(selEnd);
        pendingSelectionRef.current = { start: selStart + 2, end: selStart + 2 };
        onChange(next);
      } else {
        const lineStart = code.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
        const lineEndIdx = code.indexOf('\n', selEnd);
        const blockEnd = lineEndIdx === -1 ? code.length : lineEndIdx;
        const block = code.slice(lineStart, blockEnd);
        const transformed = block
          .split('\n')
          .map((line) => (e.shiftKey ? line.replace(/^ {1,2}/, '') : `  ${line}`))
          .join('\n');
        const next = code.slice(0, lineStart) + transformed + code.slice(blockEnd);
        pendingSelectionRef.current = { start: lineStart, end: lineStart + transformed.length };
        onChange(next);
      }
      return;
    }

    // Auto-sangría inteligente al pulsar Enter
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const lineStart = code.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
      const beforeOnLine = code.slice(lineStart, selStart);
      const indent = (beforeOnLine.match(/^(\s*)/)?.[1] ?? '');
      const extra = /\{\s*$/.test(beforeOnLine) ? '  ' : '';
      const insertion = `\n${indent}${extra}`;
      const next = code.slice(0, selStart) + insertion + code.slice(selEnd);
      const nextCaret = selStart + insertion.length;
      pendingSelectionRef.current = { start: nextCaret, end: nextCaret };
      onChange(next);
    }
  };

  const langBadge =
    language === 'js'
      ? { label: 'JS', cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40' }
      : language === 'html'
        ? { label: 'HTML', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40' }
        : { label: 'CSS', cls: 'bg-sky-500/20 text-sky-200 border-sky-500/40' };

  return (
    <div
      data-testid="nexus-pro-code-editor"
      data-fullscreen={isFullscreen ? 'true' : 'false'}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[70] flex flex-col bg-[#0c0d12] text-zinc-100'
          : `flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-[#2d3040] bg-[#0e1017] text-zinc-100 ${minHeightClass}`
      }
    >
      {/* Barra de herramientas del IDE */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252836] bg-[#161822] px-2.5 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${langBadge.cls}`}
          >
            {langBadge.label}
          </span>
          {title && (
            <span className="truncate font-medium text-zinc-200">{title}</span>
          )}
          <span className="font-mono text-[10px] text-zinc-400">
            Ln {cursorInfo.line}, Col {cursorInfo.col}
          </span>
          {botNotice && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
              <Sparkles className="h-3 w-3" />
              {botNotice}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {extraHeaderRight}

          <button
            type="button"
            onClick={() =>
              pushCodeChangeWithUndo(formatCodeOffline(code, language), 'Código formateado.')
            }
            title="Formatear sangría automáticamente (offline)"
            className="inline-flex items-center gap-1 rounded border border-[#303445] bg-[#1d202d] px-2 py-1 text-[10.5px] font-medium text-zinc-200 hover:border-cyan-500/50 hover:text-white"
          >
            <Wand2 className="h-3 w-3 text-cyan-300" />
            <span>Formatear</span>
          </button>

          {fixableCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = applyAllOfflineCodeFixes(code, analysisContext);
                if (res.appliedCount > 0) {
                  pushCodeChangeWithUndo(
                    res.code,
                    `Bot aplicó ${res.appliedCount} corrección(es).`
                  );
                }
              }}
              className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-600/25 px-2 py-1 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-600/40"
            >
              <Sparkles className="h-3 w-3" />
              <span>Corregir todo ({fixableCount})</span>
            </button>
          )}

          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const prev = undoStack[undoStack.length - 1];
                if (prev === undefined) return;
                setUndoStack((s) => s.slice(0, -1));
                onChange(prev);
                setBotNotice('Arreglo deshecho.');
              }}
              className="inline-flex items-center gap-1 rounded border border-[#303445] bg-[#1d202d] px-2 py-1 text-[10.5px] text-amber-200 hover:border-amber-500/50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Deshacer arreglo</span>
            </button>
          )}

          <button
            type="button"
            aria-expanded={botPanelOpen}
            onClick={() => setBotPanelOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-medium ${
              errorCount > 0
                ? 'border-red-500/50 bg-red-500/15 text-red-200'
                : warningCount > 0
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-[#303445] bg-[#1d202d] text-emerald-200'
            }`}
          >
            <Bot className="h-3 w-3" />
            <span>Bot ({diagnostics.length})</span>
            {botPanelOpen ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronUp className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            title={isFullscreen ? 'Salir de pantalla completa (Esc / F11)' : 'Maximizar editor a pantalla completa (F11)'}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-semibold ${
              isFullscreen
                ? 'border-cyan-400/60 bg-cyan-600 text-white hover:bg-cyan-500'
                : 'border-[#303445] bg-[#1d202d] text-zinc-200 hover:border-cyan-500/50 hover:text-white'
            }`}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>Salir</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>Pantalla completa</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Área principal del editor con números de línea, resaltado sintáctico y textarea superpuesto */}
      <div
        className={`relative flex flex-1 overflow-hidden bg-[#0c0e14] ${
          isFullscreen ? 'min-h-0' : 'min-h-[120px]'
        }`}
      >
        {/* Margen izquierdo de números de línea */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 select-none overflow-hidden border-r border-[#202330] bg-[#11131b] py-3 text-right font-mono text-[11px] leading-[20px] text-zinc-500"
        >
          {highlightedLines.map((_, idx) => {
            const lineNum = idx + 1;
            const lineDiags = diagByLine.get(lineNum);
            const hasErr = lineDiags?.some((d) => d.severity === 'error');
            const hasWarn = !hasErr && lineDiags?.some((d) => d.severity === 'warning');
            const isActive = cursorInfo.line === lineNum;
            return (
              <div
                key={lineNum}
                className={`flex h-[20px] items-center justify-end gap-1 pr-2 ${
                  isActive ? 'bg-white/[0.05] text-zinc-200 font-semibold' : ''
                }`}
              >
                {hasErr ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                ) : hasWarn ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                ) : null}
                <span>{lineNum}</span>
              </div>
            );
          })}
        </div>

        {/* Capa visual coloreada + textarea transparente sincronizados */}
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            style={{ tabSize: 2 }}
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-3 font-mono text-xs leading-[20px]"
          >
            {highlightedLines.map((lineTokens, idx) => {
              const lineNum = idx + 1;
              const isActive = cursorInfo.line === lineNum;
              const lineDiags = diagByLine.get(lineNum);
              const hasErr = lineDiags?.some((d) => d.severity === 'error');
              return (
                <div
                  key={lineNum}
                  className={`h-[20px] ${
                    hasErr
                      ? 'bg-red-500/10'
                      : isActive
                        ? 'bg-white/[0.04]'
                        : ''
                  }`}
                >
                  {lineTokens.length > 0 ? (
                    lineTokens.map((tok, ti) => (
                      <span key={ti} className={tok.className}>
                        {tok.text}
                      </span>
                    ))
                  ) : (
                    '\u00A0'
                  )}
                </div>
              );
            })}
          </pre>

          <textarea
            ref={taRef}
            id={id}
            aria-label={ariaLabel ?? 'Editor de código profesional'}
            spellCheck={false}
            wrap="off"
            value={code}
            style={{ tabSize: 2, caretColor: '#38bdf8' }}
            onScroll={syncScroll}
            onClick={updateCursorFromTa}
            onKeyUp={updateCursorFromTa}
            onChange={(e) => {
              const val = e.target.value;
              const pos = e.target.selectionStart ?? val.length;
              onChange(val);
              updateCursorFromTa();
              const pfx = extractPrefixAtCursor(val, pos);
              if (
                pfx.endsWith('nexus.') ||
                pfx.endsWith('self.') ||
                pfx.startsWith('data-nexus') ||
                (menuOpen && pfx.length > 0)
              ) {
                setPrefix(pfx);
                setActiveIdx(0);
                setMenuOpen(true);
              } else if (menuOpen && pfx.length === 0) {
                setMenuOpen(false);
              }
            }}
            onKeyDown={handleEditorKeyDown}
            className="relative z-10 h-full w-full resize-none overflow-auto bg-transparent p-3 font-mono text-xs leading-[20px] text-transparent selection:bg-indigo-500/35 focus:outline-none"
          />

          {/* Popup de Autocompletado inteligente */}
          {menuOpen && filtered.length > 0 && (
            <div
              role="listbox"
              aria-label="Autocompletado NEXUS"
              style={{
                top: Math.min(240, Math.max(28, cursorInfo.line * 20 - scrollPos.top + 14)),
                left: 16,
              }}
              className="absolute z-30 max-h-56 w-[400px] max-w-[92%] overflow-y-auto rounded-lg border border-cyan-500/45 bg-[#151824]/98 p-1 shadow-2xl backdrop-blur"
            >
              <div className="mb-1 flex items-center justify-between border-b border-[#272b3b] px-2 py-1 text-[9.5px] text-zinc-400">
                <span>Autocompletado inteligente ({language.toUpperCase()})</span>
                <span>↑/↓ · Enter/Tab inserta · Esc cierra</span>
              </div>
              {filtered.map((item, idx) => (
                <button
                  key={`${item.label}-${idx}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(item);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] ${
                    idx === activeIdx
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-200 hover:bg-[#232738]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold ${
                        idx === activeIdx
                          ? 'bg-white/20 text-white'
                          : CATEGORY_BADGE_CLASSES[item.category]
                      }`}
                    >
                      {item.category}
                    </span>
                    <span className="truncate font-mono">{item.label}</span>
                  </div>
                  <span
                    className={`shrink-0 text-[9.5px] ${
                      idx === activeIdx ? 'text-indigo-100' : 'text-zinc-400'
                    }`}
                  >
                    {item.detail}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Panel inferior del Bot Corrector Offline */}
      {botPanelOpen && (
        <div
          data-testid="nexus-offline-code-bot"
          className={`${
            isFullscreen ? 'max-h-48' : 'max-h-24'
          } shrink-0 overflow-y-auto border-t border-[#252836] bg-[#13151e] px-2.5 py-1.5 text-[11px]`}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
              <Bot className="h-3.5 w-3.5 text-cyan-400" />
              <span>Bot Corrector Offline</span>
              {diagnostics.length === 0 ? (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Sin problemas detectados
                </span>
              ) : (
                <span className="text-[10px] font-normal text-zinc-400">
                  {errorCount} error(es) · {warningCount} aviso(s) · {diagnostics.length} hallazgo(s)
                </span>
              )}
            </div>
            <span className="text-[10px] text-zinc-500">
              Ctrl+Espacio autocompleta · Ctrl+/ comenta · F11 pantalla completa
            </span>
          </div>

          {diagnostics.length > 0 && (
            <div className="space-y-1">
              {diagnostics.map((d) => (
                <div
                  key={d.id}
                  className={`flex flex-wrap items-start justify-between gap-2 rounded border px-2 py-1.5 ${
                    d.severity === 'error'
                      ? 'border-red-500/35 bg-red-950/20'
                      : d.severity === 'warning'
                        ? 'border-amber-500/35 bg-amber-950/20'
                        : 'border-cyan-500/30 bg-cyan-950/15'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-1.5">
                    {d.severity === 'error' ? (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    ) : d.severity === 'warning' ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                    ) : (
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => jumpToLine(d.line)}
                          className="rounded bg-white/5 px-1 py-0.5 font-mono text-[9.5px] text-zinc-300 hover:bg-white/15"
                        >
                          Ln {d.line}
                        </button>
                        <span className="font-semibold text-zinc-100">{d.title}</span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-zinc-400">{d.explanation}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {d.patchCode && (
                      <button
                        type="button"
                        onClick={() => {
                          const patched = d.patchCode!(code);
                          pushCodeChangeWithUndo(
                            patched,
                            `Aplicado: ${d.fixLabel ?? d.title}`
                          );
                        }}
                        className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                      >
                        {d.fixLabel ?? 'Aplicar arreglo'}
                      </button>
                    )}
                    {d.suggestedParam && onAddSuggestedParam && (
                      <button
                        type="button"
                        onClick={() => {
                          onAddSuggestedParam(d.suggestedParam!);
                          setBotNotice(`Parámetro "${d.suggestedParam!.key}" añadido.`);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-violet-500"
                      >
                        <Plus className="h-2.5 w-2.5" />
                        <span>Añadir parámetro</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {footerExtra}
    </div>
  );
};
