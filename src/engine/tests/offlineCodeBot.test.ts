import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCodeOffline,
  applyAllOfflineCodeFixes,
  formatCodeOffline,
} from '../scripting/offlineCodeBot';
import type { ForgePortDef } from '../../forge/model/forgeTypes';

test('offlineCodeBot detecta y repara errores tipográficos, llaves y firmas NEXUS', () => {
  const broken = `functoin onUpdate(dt) {
  if (self.x = 10) {
    nexus.setVar('puntos', 5);
    self.anim.setState('run');
  }
`;
  const diags = analyzeCodeOffline(broken, {
    language: 'js',
    scope: 'script',
    securityMode: 'safe_sandbox',
  });

  assert.ok(diags.some((d) => d.id === 'js-typo-function'));
  assert.ok(diags.some((d) => d.id === 'js-unclosed-delimiters'));
  assert.ok(diags.some((d) => d.id === 'js-if-single-equals'));
  assert.ok(diags.some((d) => d.id === 'js-hook-onupdate-sig'));
  assert.ok(diags.some((d) => d.id === 'api-setVar'));
  assert.ok(diags.some((d) => d.id === 'api-anim-setState'));

  const repaired = applyAllOfflineCodeFixes(broken, {
    language: 'js',
    scope: 'script',
    securityMode: 'safe_sandbox',
  });

  assert.ok(repaired.appliedCount >= 5);
  assert.ok(repaired.code.includes('function onUpdate(self, dt, nexus)'));
  assert.ok(repaired.code.includes('if (self.x === 10)'));
  assert.ok(repaired.code.includes("nexus.vars.set('puntos', 5);"));
  assert.ok(repaired.code.includes("self.setAnimState('run');"));

  const postDiags = analyzeCodeOffline(repaired.code, {
    language: 'js',
    scope: 'script',
    securityMode: 'safe_sandbox',
  });
  assert.equal(postDiags.filter((d) => d.severity === 'error').length, 0);
});

test('offlineCodeBot inyecta guarda null y protege división por dist', () => {
  const unsafe = `function onUpdate(self, dt, nexus) {
  const player = nexus.findByName('Jugador');
  const dx = player.x - self.x;
  const dist = Math.hypot(dx, 0);
  self.x += (dx / dist) * 100 * dt;
}`;
  const diags = analyzeCodeOffline(unsafe, {
    language: 'js',
    scope: 'script',
  });
  assert.ok(diags.some((d) => d.id.startsWith('js-null-guard-player')));
  assert.ok(diags.some((d) => d.id === 'js-div-zero-guard'));

  const fixed = applyAllOfflineCodeFixes(unsafe, {
    language: 'js',
    scope: 'script',
  });
  assert.ok(fixed.code.includes('if (!player) return;'));
  assert.ok(fixed.code.includes('Math.max(0.0001, dist)'));
});

test('offlineCodeBot repara llamadas bloqueadas en safe_sandbox', () => {
  const sandboxBlocked = `function onStart(self, nexus) {
  const best = localStorage.getItem('best');
  localStorage.setItem('best', '100');
  window.alert('Listo');
}`;
  const fixed = applyAllOfflineCodeFixes(sandboxBlocked, {
    language: 'js',
    scope: 'script',
    securityMode: 'safe_sandbox',
  });
  assert.ok(fixed.code.includes("nexus.vars.get('best')"));
  assert.ok(fixed.code.includes("nexus.vars.set('best', '100')"));
  assert.ok(fixed.code.includes("nexus.ui.showToast('Listo')"));
});

test('offlineCodeBot valida puertos y parámetros faltantes en tarjetas custom de Forge', () => {
  const ports: ForgePortDef[] = [
    {
      id: 'terrain_in',
      label: 'Terreno',
      direction: 'in',
      flow: 'capability',
      valueType: 'world_surface',
      cardinality: 'many',
      dimension: 'any',
    },
    {
      id: 'rider_in',
      label: 'Conductor',
      direction: 'in',
      flow: 'capability',
      valueType: 'actor_entity',
      cardinality: 'one',
      dimension: 'any',
    },
  ];
  const cardCode = `function onUpdate(self, dt, nexus) {
  const rider = nexus.getLinkedObject(self, 'rider_inn');
  if (!rider) return;
  const h = self.params.hoverHeight || 2;
}`;
  const diags = analyzeCodeOffline(cardCode, {
    language: 'js',
    scope: 'custom_card',
    declaredPorts: ports,
    declaredParams: [],
  });

  const portDiag = diags.find((d) => d.id === 'js-unknown-port-rider_inn');
  assert.ok(portDiag, 'Debe detectar el puerto mal escrito');
  assert.ok(portDiag?.patchCode);
  assert.ok(portDiag!.patchCode!(cardCode).includes("nexus.getLinkedObject(self, 'rider_in')"));

  const paramDiag = diags.find((d) => d.id === 'cc-missing-param-hoverHeight');
  assert.ok(paramDiag?.suggestedParam);
  assert.equal(paramDiag?.suggestedParam?.key, 'hoverHeight');
});

test('offlineCodeBot analiza HTML/CSS y formatCodeOffline respeta cadenas y comentarios', () => {
  const htmlBad = `<div class="hud">\n  <button>Pausa</button>`;
  const htmlFixed = applyAllOfflineCodeFixes(htmlBad, { language: 'html' });
  assert.ok(htmlFixed.code.includes('data-nexus-action="event.emit"'));
  assert.ok(htmlFixed.code.includes('</div>'));

  const cssBad = `.hud {\n  color: #fff\n  padding: 8px;`;
  const cssFixed = applyAllOfflineCodeFixes(cssBad, { language: 'css' });
  assert.ok(cssFixed.code.includes('color: #fff;'));
  assert.ok(cssFixed.code.trimEnd().endsWith('}'));

  const uglyJs = `function test(self, nexus) {\nconst text = "{ no tocar }"; // { comentario\n if (self.x > 0) {\nself.x += 1;\n}\n}`;
  const formatted = formatCodeOffline(uglyJs, 'js');
  assert.ok(formatted.includes('const text = "{ no tocar }"; // { comentario'));
  assert.ok(formatted.includes('  if (self.x > 0) {'));
  assert.ok(formatted.includes('    self.x += 1;'));
});
