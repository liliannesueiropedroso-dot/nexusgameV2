import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDynamicWidgetsSignature,
  extractAndScopeWidgetHtmlCss,
  extractEditorPreviewWidgetsFromScripts,
  scopeWidgetCss,
} from '../scripting/widgetHtmlUtils';
import { createSimulationState, stepSimulation } from '../runtime/stepGameSimulation';
import { createSimulation3DState } from '../physics3d/physics3d';
import { generateNexusRuntimeJs } from '../../export/html5/runtimeTemplate';
import { generateNexus3DRuntimeJs } from '../../export/html5/threeRuntimeTemplate';
import type { SceneData } from '../core/types';
import type { NexusScriptAsset } from '../../project/models/project';

test('scopeWidgetCss isolates selectors and preserves keyframes', () => {
  const raw = `
    :host { background: #111; }
    .menu-card, button { color: #fff; border-radius: 8px; }
    @keyframes pulse { from { opacity: 0.8; } to { opacity: 1; } }
  `;
  const scoped = scopeWidgetCss(raw, 'menu_1');
  assert.ok(scoped.includes('[data-nx-widget="menu_1"] { background: #111; }'));
  assert.ok(scoped.includes('[data-nx-widget="menu_1"] .menu-card, [data-nx-widget="menu_1"] button'));
  assert.ok(scoped.includes('from { opacity: 0.8; }'));
});

test('extractAndScopeWidgetHtmlCss extracts inline <style> blocks, sanitizes XSS, and adds :where base defaults', () => {
  const rawHtml = `
    <style>
      .hud-menu { background: linear-gradient(#1e293b, #0f172a); padding: 12px; }
      h1 { color: #38bdf8; }
    </style>
    <div class="hud-menu" onclick="alert(1)">
      <h1>Menú Principal</h1>
      <button data-nexus-action="scene.load" data-nexus-param="Nivel1">Jugar</button>
    </div>
    <script>window.hacked = true;</script>
  `;
  const res = extractAndScopeWidgetHtmlCss(rawHtml, '.extra { border: 1px solid #38bdf8; }', 'w_menu');

  assert.ok(!res.html.includes('<style'));
  assert.ok(!res.html.includes('<script'));
  assert.ok(!res.html.includes('onclick='));
  assert.ok(res.html.includes('<h1>Menú Principal</h1>'));
  assert.ok(res.html.includes('data-nexus-action="scene.load"'));
  assert.ok(res.css.includes(':where([data-nx-widget="w_menu"] h1)'));
  assert.ok(res.css.includes('[data-nx-widget="w_menu"] .hud-menu'));
  assert.ok(res.css.includes('[data-nx-widget="w_menu"] .extra'));
});

test('computeDynamicWidgetsSignature detects changes in html, css, width, height, and style', () => {
  const base = [{ id: 'm1', html: '<div>A</div>', x: 10, y: 20, visible: true }];
  const s1 = computeDynamicWidgetsSignature(base);
  const s2 = computeDynamicWidgetsSignature([{ ...base[0], html: '<div class="styled">A</div>' }]);
  const s3 = computeDynamicWidgetsSignature([{ ...base[0], css: '.styled { color: red; }' }]);
  const s4 = computeDynamicWidgetsSignature([{ ...base[0], width: 320, height: 180 }]);
  const s5 = computeDynamicWidgetsSignature([{ ...base[0], style: { background: '#000' } }]);

  assert.notEqual(s1, s2);
  assert.notEqual(s1, s3);
  assert.notEqual(s1, s4);
  assert.notEqual(s1, s5);
});

test('extractEditorPreviewWidgetsFromScripts executes onStart safely to preview coded UIs in the editor', () => {
  const menuScript: NexusScriptAsset = {
    id: 'sc_menu_hud',
    name: 'MenuScript.js',
    kind: 'script',
    updatedAt: Date.now(),
    code: `
      export function onStart(self, nexus) {
        nexus.ui.createWidget(
          'menu_codigo',
          '<style>.card{color:#fff}</style><div class="card"><h2>Puntos: <span data-nexus-var="puntos">0</span></h2><button data-nexus-action="var.add">Sumar</button></div>',
          { x: 40, y: 50, width: 320, height: 140, css: '.card h2{font-size:20px}', style: { zIndex: '30' } }
        );
        nexus.ui.updateWidget('menu_codigo', { x: 48 });
      }
    `,
  };
  const scene: SceneData = {
    id: 'sc_1',
    name: 'Main',
    backgroundColor: '#111827',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    scriptIds: [menuScript.id],
    objects: [],
    mechanics: [],
  };

  const widgets = extractEditorPreviewWidgetsFromScripts(scene, [menuScript], [
    { id: 'v1', name: 'puntos', type: 'number', initialValue: 42, scope: 'global' },
  ]);

  assert.equal(widgets.length, 1);
  assert.equal(widgets[0]?.id, 'menu_codigo');
  assert.equal(widgets[0]?.x, 48);
  assert.equal(widgets[0]?.y, 50);
  assert.equal(widgets[0]?.width, 320);
  assert.equal(widgets[0]?.height, 140);
  assert.equal(widgets[0]?.css, '.card h2{font-size:20px}');
  assert.deepEqual(widgets[0]?.style, { zIndex: '30' });
  assert.ok((widgets[0]?.html ?? '').includes('Menú') || (widgets[0]?.html ?? '').includes('Puntos'));
});

test('2D and 3D runtimes preserve createWidget/updateWidget dimensions, style, and css', () => {
  const uiScript: NexusScriptAsset = {
    id: 'sc_ui_opts',
    name: 'UiOpts.js',
    kind: 'script',
    updatedAt: Date.now(),
    code: `
      export function onStart(self, nexus) {
        nexus.ui.createWidget('panel', '<div class="box">Hola</div>', {
          x: 20, y: 30, width: 300, height: 120,
          css: '.box { background: #1e293b; }',
          style: { borderRadius: '12px' }
        });
        nexus.ui.updateWidget('panel', { width: 340, css: '.box { background: #0f172a; }' });
      }
    `,
  };
  const scene: SceneData = {
    id: 'sc_ui',
    name: 'UiScene',
    backgroundColor: '#000000',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    scriptIds: [uiScript.id],
    objects: [],
    mechanics: [],
  };

  const sim2d = createSimulationState(scene, [], { scripts: [uiScript] });
  stepSimulation(sim2d, 0.016, { left: false, right: false, up: false, down: false, jump: false });
  const dyn2d = sim2d.dynamicWidgets ?? [];
  assert.equal(dyn2d.length, 1);
  assert.equal(dyn2d[0]?.width, 340);
  assert.equal(dyn2d[0]?.height, 120);
  assert.equal(dyn2d[0]?.css, '.box { background: #0f172a; }');
  assert.deepEqual(dyn2d[0]?.style, { borderRadius: '12px' });

  const sim3d = createSimulation3DState(scene, [uiScript]);
  sim3d.step({ dt: 0.016, heldKeys: new Set(), justPressedKeys: new Set() });
  const w3d = sim3d.getUiOverlayState().widgets;
  assert.equal(w3d.length, 1);
  assert.equal(w3d[0]?.width, 340);
  assert.equal(w3d[0]?.height, 120);
  assert.equal(w3d[0]?.css, '.box { background: #0f172a; }');
  assert.deepEqual(w3d[0]?.style, { borderRadius: '12px' });
});

test('2D and 3D HTML5 export runtime templates generate syntactically valid JS with coded UI style extraction & dynamic interactions', () => {
  const opts = {
    portal: 'web' as const,
    scaleMode: 'letterbox' as const,
    touchControls: false,
    showFullscreenButton: false,
  };
  const js2d = generateNexusRuntimeJs(opts);
  const js3d = generateNexus3DRuntimeJs(opts);

  assert.doesNotThrow(() => new Function(js2d));
  assert.doesNotThrow(() => new Function(js3d));

  assert.ok(js2d.includes('extractWidgetHtmlAndCss2D'));
  assert.ok(js2d.includes('syncVarsAndBars2D(dynWidgetsHost2D, sim)'));
  assert.ok(js2d.includes("dynWidgetsHost2D.addEventListener('click'"));

  assert.ok(js3d.includes('extractWidgetHtmlAndCss3D'));
  assert.ok(js3d.includes('syncVarsAndBars3D(dynWidgetsHost)'));
  assert.ok(js3d.includes("dynWidgetsHost.addEventListener('click'"));
});
