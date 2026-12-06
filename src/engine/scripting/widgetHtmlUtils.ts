import type { ProjectVariable, SceneData } from '../core/types';
import type { NexusScriptAsset } from '../../project/models/project';
import {
  compileNexusScript,
  sanitizeWidgetHtml,
  type NexusScriptAPI,
  type NexusObjectHandle,
} from './scriptRuntime';

export interface DynamicUiWidgetItem {
  id: string;
  html?: string;
  text?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  css?: string;
  visible?: boolean;
  style?: Record<string, string>;
}

export function computeDynamicWidgetsSignature(widgets: ReadonlyArray<DynamicUiWidgetItem>): string {
  return widgets
    .map(
      (w) =>
        `${w.id}:${w.visible !== false}:${w.x ?? 24},${w.y ?? 24},${w.width ?? ''},${w.height ?? ''}:${w.html ?? ''}:${w.text ?? ''}:${w.css ?? ''}:${JSON.stringify(w.style ?? {})}`
    )
    .join('|');
}

/**
 * Aisla selectores CSS simples bajo el atributo data-nx-widget="id" para evitar
 * contaminación con los estilos del editor mientras conserva @keyframes y @media.
 */
export function scopeWidgetCss(rawCss: string, scopeAttr: string): string {
  if (!rawCss || !rawCss.trim()) return '';
  const scopePrefix = `[data-nx-widget="${scopeAttr}"]`;
  return rawCss.replace(/(^|\})\s*([^{}@]+)\{/g, (_m, brace, selectorGroup: string) => {
    const trimmed = selectorGroup.trim();
    if (!trimmed) return `${brace} {`;
    if (/^(from|to|\d+%)$/.test(trimmed)) {
      return `${brace}\n${trimmed} {`;
    }
    const scopedSelectors = trimmed
      .split(',')
      .map((s) => {
        const part = s.trim();
        if (!part) return '';
        if (part === ':host' || part === ':root' || part === 'body') {
          return scopePrefix;
        }
        if (part.includes(scopePrefix)) return part;
        return `${scopePrefix} ${part}`;
      })
      .filter(Boolean)
      .join(', ');
    return `${brace}\n${scopedSelectors} {`;
  });
}

/**
 * Normaliza HTML + CSS de interfaces y widgets codificados:
 * - Extrae etiquetas `<style>...</style>` embebidas dentro del HTML para que no
 *   contaminen al editor ni se muestren como texto plano.
 * - Sanitiza HTML contra `<script>`, `<iframe>`, `on*=` y URLs `javascript:`.
 * - Aísla el CSS extraído + `rawCss` bajo `[data-nx-widget="scopeId"]`.
 * - Añade valores base con `:where(...)` (especificidad 0) para que el Preflight
 *   de Tailwind en el editor no aplaste etiquetas HTML estándar respecto al export.
 */
export function extractAndScopeWidgetHtmlCss(
  rawHtml: string,
  rawCss: string,
  scopeId: string
): { html: string; css: string } {
  const inlineStyles: string[] = [];
  const htmlWithoutStyles = String(rawHtml ?? '').replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (_m, body: string) => {
      if (body && body.trim()) inlineStyles.push(body);
      return '';
    }
  );
  const cleanHtml = sanitizeWidgetHtml(htmlWithoutStyles).trim();
  const combinedCss = [...inlineStyles, String(rawCss ?? '')]
    .filter((s) => s.trim().length > 0)
    .join('\n');
  const scopedAuthorCss = scopeWidgetCss(combinedCss, scopeId);

  const scopeSel = `[data-nx-widget="${scopeId}"]`;
  const zeroSpecificityBase = [
    `:where(${scopeSel}, ${scopeSel} *) { box-sizing: border-box; }`,
    `:where(${scopeSel} h1) { font-size: 1.5em; font-weight: 700; margin: 0 0 0.35em; }`,
    `:where(${scopeSel} h2) { font-size: 1.25em; font-weight: 700; margin: 0 0 0.35em; }`,
    `:where(${scopeSel} h3) { font-size: 1.08em; font-weight: 700; margin: 0 0 0.3em; }`,
    `:where(${scopeSel} p) { margin: 0 0 0.45em; }`,
    `:where(${scopeSel} button) { cursor: pointer; font: inherit; }`,
    `:where(${scopeSel} ul, ${scopeSel} ol) { margin: 0; padding-left: 1.25em; }`,
  ].join('\n');

  return {
    html: cleanHtml,
    css: scopedAuthorCss ? `${zeroSpecificityBase}\n${scopedAuthorCss}` : zeroSpecificityBase,
  };
}

/**
 * Ejecuta en frío de forma segura los `onStart` de los scripts activos en la escena
 * que invocan `nexus.ui.createWidget(...)` para previsualizar el diseño HTML/CSS
 * directamente dentro del editor 2D/3D tal como se verá al ejecutar o exportar.
 */
export function extractEditorPreviewWidgetsFromScripts(
  scene: SceneData | undefined,
  scripts: NexusScriptAsset[] | undefined,
  variables: ProjectVariable[] | undefined
): DynamicUiWidgetItem[] {
  if (!scene || !scripts || scripts.length === 0) return [];

  const scriptMap = new Map<string, NexusScriptAsset>();
  for (const s of scripts) {
    if (s.kind === 'script') scriptMap.set(s.id, s);
  }
  if (scriptMap.size === 0) return [];

  const attachedJobs: Array<{ script: NexusScriptAsset; objName?: string; params?: Record<string, unknown> }> = [];
  for (const sid of scene.scriptIds ?? []) {
    const sc = scriptMap.get(sid);
    if (sc && (sc.code ?? '').includes('createWidget')) {
      attachedJobs.push({ script: sc });
    }
  }
  for (const obj of scene.objects) {
    for (const binding of obj.scriptBindings ?? []) {
      if (binding.enabled === false) continue;
      const sc = scriptMap.get(binding.scriptId);
      if (sc && (sc.code ?? '').includes('createWidget')) {
        attachedJobs.push({ script: sc, objName: obj.name, params: binding.params });
      }
    }
  }
  if (attachedJobs.length === 0) return [];

  const varStore = new Map<string, unknown>([
    ['puntos', 0],
    ['salud', 100],
  ]);
  for (const v of variables ?? []) {
    varStore.set(v.name, v.initialValue);
  }

  const widgets: DynamicUiWidgetItem[] = [];

  const makeHandle = (id: string, name: string): NexusObjectHandle => ({
    id,
    name,
    type: 'container',
    tags: [],
    x: 0,
    y: 0,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    rotation: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    opacity: 1,
    visible: true,
    isGrounded: true,
    speed: 0,
    data: {},
    params: {},
    hasTag: () => false,
    addTag: () => {},
    removeTag: () => {},
    moveTowards: () => {},
    applyImpulse: () => {},
    setVelocity: () => {},
    playAnim: () => {},
    setAnimState: () => {},
    playState: () => {},
    call: () => undefined,
    destroy: () => {},
  });

  const noopVec = () => ({ x: 0, y: 0, z: 0 });
  const stubNexus: NexusScriptAPI = {
    dt: 0,
    time: 0,
    findByName: (name) => {
      const m = scene.objects.find((o) => o.name === name);
      return m ? makeHandle(m.id, m.name) : null;
    },
    findById: (id) => {
      const m = scene.objects.find((o) => o.id === id);
      return m ? makeHandle(m.id, m.name) : null;
    },
    findByTag: () => [],
    getAll: () => [],
    show: () => null,
    hide: () => null,
    setVisible: () => null,
    spawnPrefab: () => null,
    destroyById: () => {},
    emitEvent: () => {},
    log: () => {},
    vars: {
      get: (k) => varStore.get(k) as string | number | boolean | undefined,
      set: (k, v) => {
        varStore.set(k, v);
      },
      add: (k, d) => {
        const next = Number(varStore.get(k) ?? 0) + d;
        varStore.set(k, next);
        return next;
      },
    },
    audio: {
      play: () => {},
      playSfx: () => {},
      playMusic: () => {},
      stopMusic: () => {},
      setBusVolume: () => {},
      setBusMuted: () => {},
    },
    particles: { burst: () => {} },
    vfx: { emit: () => {}, spawnBurst: () => {} },
    tween: () => {},
    camera: {
      shake: () => {},
      switchCamera: () => {},
      getForward: noopVec,
      getRight: noopVec,
      setPosition: () => {},
      lookAt: () => {},
      blendTo: () => {},
    },
    scene: {
      load: () => {},
      restart: () => {},
      nextLevel: () => {},
    },
    ui: {
      open: () => {},
      close: () => {},
      toggle: () => {},
      showToast: () => {},
      createWidget: (id, html, opts) => {
        const cleanId = String(id || '').trim();
        if (!cleanId) return;
        const idx = widgets.findIndex((w) => w.id === cleanId);
        const entry: DynamicUiWidgetItem = {
          id: cleanId,
          html: String(html ?? ''),
          x: opts?.x ?? 24,
          y: opts?.y ?? 24,
          width: opts?.width,
          height: opts?.height,
          css: opts?.css,
          style: opts?.style,
          visible: opts?.visible !== false,
        };
        if (idx >= 0) widgets[idx] = entry;
        else widgets.push(entry);
      },
      updateWidget: (id, patch) => {
        const w = widgets.find((item) => item.id === id);
        if (!w || !patch) return;
        if (patch.html !== undefined) w.html = String(patch.html);
        if (patch.text !== undefined) w.html = String(patch.text);
        if (patch.css !== undefined) w.css = patch.css;
        if (patch.x !== undefined) w.x = patch.x;
        if (patch.y !== undefined) w.y = patch.y;
        if (patch.width !== undefined) w.width = patch.width;
        if (patch.height !== undefined) w.height = patch.height;
        if (patch.style !== undefined) w.style = patch.style;
        if (patch.visible !== undefined) w.visible = Boolean(patch.visible);
      },
      removeWidget: (id) => {
        const idx = widgets.findIndex((item) => item.id === id);
        if (idx >= 0) widgets.splice(idx, 1);
      },
      clearWidgets: () => {
        widgets.length = 0;
      },
    },
    spawn: { clone: () => null, primitive: () => null },
    world: {
      raycast: () => ({ hit: false, distance: 0, x: 0, y: 0, z: 0 }),
      getTerrainHeight: () => 0,
    },
    lights: { setSun: () => {}, setLight: () => {} },
    input: {
      isHeld: () => false,
      justPressed: () => false,
      getAxis: () => ({ x: 0, y: 0 }),
    },
  };

  for (const job of attachedJobs) {
    try {
      const compiled = compileNexusScript(job.script, {
        mode: job.script.securityMode ?? 'safe_sandbox',
        maxMsPerFrame: 12,
      });
      if (!compiled.error && typeof compiled.hooks.onStart === 'function') {
        const self = makeHandle(`preview_${job.script.id}`, job.objName ?? scene.name);
        if (compiled.hooks.params || job.params) {
          self.params = { ...(compiled.hooks.params ?? {}), ...(job.params ?? {}) };
        }
        compiled.hooks.onStart(self, stubNexus);
      }
    } catch {
      // Ignorar errores en vista previa estática del editor
    }
  }

  return widgets;
}
