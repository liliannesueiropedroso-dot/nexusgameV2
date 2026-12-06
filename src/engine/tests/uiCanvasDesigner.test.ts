import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileUiCanvasDesign,
  createDefaultUiCanvasDesign,
  createDefaultUiElement,
  parseUiCanvasDesignFromHtml,
  UI_CANVAS_TEMPLATES,
} from '../ui/uiCanvasDesignerModel';
import { extractAndScopeWidgetHtmlCss } from '../scripting/widgetHtmlUtils';

test('UI Canvas templates compile cleanly and round-trip via parseUiCanvasDesignFromHtml', () => {
  for (const tpl of UI_CANVAS_TEMPLATES) {
    const compiled = compileUiCanvasDesign(tpl.design);
    assert.ok(compiled.html.includes('nx-ui-canvas-root'), `missing root for ${tpl.id}`);
    assert.ok(compiled.css.includes('@keyframes nxUiFloat'), `missing keyframes for ${tpl.id}`);

    const reparsed = parseUiCanvasDesignFromHtml(compiled.html);
    assert.ok(reparsed, `failed to reparse ${tpl.id}`);
    assert.equal(reparsed.canvasWidth, tpl.design.canvasWidth);
    assert.equal(reparsed.canvasHeight, tpl.design.canvasHeight);
    assert.equal(reparsed.elements.length, tpl.design.elements.length);
  }
});

test('UI Canvas emits working data-nexus attributes for buttons, variables, bars, audio, and animations', () => {
  const design = createDefaultUiCanvasDesign();
  const btn = createDefaultUiElement('button', 10, design.canvasWidth, design.canvasHeight);
  btn.text = 'IR NIVEL 2';
  btn.actionType = 'scene.load';
  btn.actionParam = 'Nivel 2';
  btn.entranceAnim = 'slideUp';
  btn.loopAnim = 'pulse';

  const bar = createDefaultUiElement('progress_bar', 11, design.canvasWidth, design.canvasHeight);
  bar.variableName = 'energia';
  bar.progressMax = 250;

  const slider = createDefaultUiElement('audio_slider', 12, design.canvasWidth, design.canvasHeight);
  slider.audioBus = 'sfx';

  design.elements = [btn, bar, slider];
  const { html, css } = compileUiCanvasDesign(design);

  assert.ok(html.includes('data-nexus-action="scene.load"'));
  assert.ok(html.includes('data-nexus-param="Nivel 2"'));
  assert.ok(html.includes('data-nexus-progress="energia"'));
  assert.ok(html.includes('data-nexus-max="250"'));
  assert.ok(html.includes('data-nexus-audio-bus="sfx"'));
  assert.ok(css.includes('nxUiSlideUp'));
  assert.ok(css.includes('nxUiPulse'));

  const scoped = extractAndScopeWidgetHtmlCss(html, css, 'test-scope');
  assert.ok(scoped.css.includes('[data-nx-widget="test-scope"] .nx-ui-canvas-root'));
  assert.ok(!scoped.css.includes('[data-nx-widget="test-scope"] 0%'));
  assert.ok(!scoped.css.includes('[data-nx-widget="test-scope"] from'));
});
