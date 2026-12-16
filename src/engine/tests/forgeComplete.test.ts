import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { NexusProject } from '../../project/models/project';
import { buildProjectFromTemplate } from '../../project/templates/projectTemplates';
import {
  normalizeProjectData,
  serializeProjectToManifest,
} from '../../project/serialization/projectSerializer';
import { validateProjectData, type ValidationIssue } from '../../project/validation/projectValidator';
import {
  createEmptyForgeDocument,
  createSeededRng,
  sanitizeSeed,
  validateNodeConfigAgainstSchema,
} from '../../forge/model/forgeSchema';
import type { ForgeCustomCardDef, ForgeDocument } from '../../forge/model/forgeTypes';
import {
  BLUEPRINT_CARD_WIDTH,
  evaluateLivePinComparison,
  FORGE_CATEGORY_THEMES,
  formatNodeSummaryLine,
  getBlueprintPinAnchor,
  resolveForgeEndpointAnchor,
} from '../../forge/ui/forgeTheme';
import {
  BUILTIN_CAPABILITIES,
  getCapabilityDef,
  resolveAllCapabilities,
  searchCapabilities,
} from '../../forge/registry/capacityRegistry';
import {
  BUILTIN_COMPOSITES,
  createUserCompositeFromSelection,
  instantiateCompositeIntoDocument,
} from '../../forge/registry/compoundBlocks';
import {
  compileCustomCardToScriptAsset,
  CUSTOM_CARD_CODE_TEMPLATES,
  customCardToCapabilityDef,
  validateCustomCardDefinition,
} from '../../forge/registry/customCardRuntime';
import {
  computeGroupBoundaryPorts,
  connectPortsExplicitly,
  groupSelectedNodes,
  insertCapabilityNode,
  previewDimensionChangeImpact,
  toggleGroupCollapsed,
  ungroupPreservingConnections,
} from '../../forge/graph/graphOperations';
import {
  bridgeExistingNodesFromWireMenu,
  buildWireContextMenuData,
  spawnAndConnectFromWireMenu,
} from '../../forge/graph/contextWireMenu';
import {
  evaluatePortCompatibility,
  wouldConnectionCreateCycle,
} from '../../forge/graph/portMatcher';
import {
  planGoalDependencies,
  solveDependenciesAndAutoWire,
} from '../../forge/solver/dependencySolver';
import {
  compareVariants,
  generateSingleVariation,
  generateVariationFamily,
  mergeVariantNodesIntoDocument,
} from '../../forge/solver/variationEngine';
import { evaluateForgeValidation } from '../../forge/validation/forgeValidator';
import { analyzeAbstractStateReachability } from '../../forge/validation/stateAnalyzer';
import { buildForgeIR } from '../../forge/compiler/forgeIR';
import {
  applyForgePlanTransactionally,
  detectExternalDivergences,
  planForgeApplication,
  resolveExternalDivergenceInForge,
} from '../../forge/compiler/compileToNexus';
import {
  ensureProjectForgeDocument,
  exportForgePackageJson,
  importForgePackageJson,
} from '../../forge/persistence/forgePackage';
import {
  startHeadlessForgeSimulation,
  stepHeadlessForgeSession,
} from '../../forge/simulation/headlessRunner';
import {
  runClassicalBotEvaluation,
  runForgeVerificationSuite,
} from '../../forge/simulation/classicalBots';
import { BEHAVIOR_REGISTRY } from '../../engine/components/behaviorRegistry';
import { createGameObject } from '../../engine/objects/factory';
import { buildCompositeVehicleObjects } from '../../engine/three3d/vehiclePrefabs';
import { importSceneObjectsToForge } from '../../forge/persistence/sceneSync';
import { createSimulation3DState } from '../../engine/physics3d/physics3d';
import {
  createSimulationState,
  stepSimulationFixed,
  type InputState,
} from '../../engine/runtime/stepGameSimulation';

function createBaseTestProject(mode: '2d' | '3d' = '2d'): NexusProject {
  return buildProjectFromTemplate({
    name: 'Proyecto Prueba Forge',
    mode,
    width: 1280,
    height: 720,
    orientation: 'horizontal',
    backgroundColor: '#121218',
    template: 'empty_single',
  });
}

// 1. Pruebas de definición y catálogo
test('Catálogo Forge: IDs únicos, versiones válidas, puertos declarados y búsqueda semántica española', () => {
  const seenIds = new Set<string>();
  for (const cap of BUILTIN_CAPABILITIES) {
    assert.ok(!seenIds.has(cap.id), `ID duplicado en catálogo: ${cap.id}`);
    seenIds.add(cap.id);
    assert.ok(cap.version && /^\d+\.\d+\.\d+$/.test(cap.version), `Versión inválida en ${cap.id}`);
    assert.ok(cap.dimensions.length > 0, `${cap.id} debe declarar dimensiones`);
    assert.ok(cap.servesFor.length > 5 && cap.needsSummary.length > 3);

    const seenPorts = new Set<string>();
    for (const p of cap.ports) {
      assert.ok(!seenPorts.has(p.id), `Puerto duplicado ${p.id} en ${cap.id}`);
      seenPorts.add(p.id);
    }

    const defaultCfg: Record<string, string | number | boolean | null | number[] | string[]> = {};
    for (const param of cap.params) {
      defaultCfg[param.key] = param.defaultValue;
    }
    const check = validateNodeConfigAgainstSchema(defaultCfg, cap.params);
    assert.equal(check.warnings.length, 0);
  }

  // Sinónimos en español ("moneda" -> entity.collectible, "brincar" -> mov.jump, "morir" -> goal.health_zero_lose)
  const coinSearch = searchCapabilities(BUILTIN_CAPABILITIES, { query: 'moneda' });
  assert.ok(coinSearch.some((c) => c.id === 'entity.collectible'));

  const jumpSearch = searchCapabilities(BUILTIN_CAPABILITIES, { query: 'brincar' });
  assert.ok(jumpSearch.some((c) => c.id === 'move.double_jump'));

  const loseSearch = searchCapabilities(BUILTIN_CAPABILITIES, { query: 'morir' });
  assert.ok(loseSearch.some((c) => c.id === 'goal.health_zero_lose'));
});

// 2. Tarjetas personalizadas con código ("Tarjetas con Código")
test('Tarjetas con código: validación sandbox, compilación a NexusScriptAsset y ejecución real en RuntimeSceneManager', () => {
  const unsafeCard: Partial<ForgeCustomCardDef> = {
    id: 'custom.bad_fetch',
    name: 'Mala red',
    dimensions: ['2d'],
    targetScope: 'object',
    securityMode: 'safe_sandbox',
    code: 'export function onStart() { fetch("https://evil.example"); }',
    ports: [],
    params: [],
  };
  const badCheck = validateCustomCardDefinition(unsafeCard);
  assert.equal(badCheck.valid, false);
  assert.ok(badCheck.blockedIdentifiers.includes('fetch'));

  const goodCard: ForgeCustomCardDef = {
    id: 'custom.tick_points',
    version: '1.0.0',
    name: 'Sumador de Energía',
    kind: 'custom-code',
    description: 'Incrementa energiaCustom al iniciar y en cada actualización.',
    servesFor: 'Sumar energiaCustom al presionar KeyE.',
    needsSummary: 'Sin dependencias obligatorias; opcionalmente conectable a eventos.',
    category: 'personalizadas',
    dimensions: ['2d', '3d'],
    targetScope: 'scene',
    securityMode: 'safe_sandbox',
    supportsHtml5: true,
    code: `export function onStart(self, nexus) {
  nexus.vars.set('energiaCustom', 10);
}
export function onUpdate(self, dt, nexus) {
  if (nexus.input.justPressed('KeyE')) {
    nexus.vars.add('energiaCustom', Number(self.params.bonus || 5));
  }
}`,
    ports: [
      {
        id: 'signal_out',
        label: 'Energía actualizada',
        direction: 'out',
        flow: 'event',
        valueType: 'custom_signal',
        cardinality: 'many',
        dimension: 'any',
      },
    ],
    params: [
      { key: 'bonus', label: 'Bono', type: 'number', defaultValue: 5, min: 1, max: 100 },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    provenance: 'user',
  };

  assert.equal(validateCustomCardDefinition(goodCard).valid, true);
  const capDef = customCardToCapabilityDef(goodCard);
  assert.equal(capDef.kind, 'custom-code');
  assert.equal(capDef.support.html5Export, 'supported');

  const asset = compileCustomCardToScriptAsset(goodCard);
  assert.ok(asset.code.includes('// @param bonus:number=5'));
  assert.equal(asset.securityMode, 'safe_sandbox');

  let doc = createEmptyForgeDocument('proj_card', '2d', 123);
  doc = { ...doc, customCards: [goodCard] };
  assert.ok(resolveAllCapabilities(doc).some((c) => c.id === 'custom.tick_points'));

  const playerCap = getCapabilityDef('entity.player', doc)!;
  const groundCap = getCapabilityDef('entity.platform_ground', doc)!;
  doc = insertCapabilityNode(doc, playerCap).nextDoc;
  doc = insertCapabilityNode(doc, groundCap).nextDoc;
  doc = insertCapabilityNode(doc, capDef).nextDoc;

  const project = createBaseTestProject('2d');
  const simRes = startHeadlessForgeSimulation(project, doc);
  assert.equal(simRes.ok, true);
  if (simRes.ok && simRes.session.kind === '2d') {
    // Tick inicial sin tecla E -> energiaCustom debe valer 10 (onStart ejecutado)
    stepHeadlessForgeSession(simRes.session, doc);
    assert.equal(simRes.session.manager.activeTopState.variables.get('energiaCustom'), 10);
    // Pulsar KeyE -> onUpdate añade bonus (5) -> 15
    stepHeadlessForgeSession(simRes.session, doc, { justPressedKeys: ['KeyE'] });
    assert.equal(simRes.session.manager.activeTopState.variables.get('energiaCustom'), 15);
  }
});

// 3. Emparejamiento de puertos: directa, adaptador, inválida, ciclo y ambigüedad
test('Emparejamiento de puertos: conexión directa, con adaptador, rechazo de dirección/tipo, detección de ciclos y ambigüedad', () => {
  let doc = createEmptyForgeDocument('p_ports', '2d', 11);
  const coin1 = insertCapabilityNode(doc, getCapabilityDef('entity.collectible')!, { label: 'Moneda A' });
  doc = coin1.nextDoc;
  const score1 = insertCapabilityNode(doc, getCapabilityDef('sys.score')!);
  doc = score1.nextDoc;
  const door = insertCapabilityNode(doc, getCapabilityDef('entity.door')!);
  doc = door.nextDoc;

  // Conexión con adaptador explícito: Moneda.on_collected -> Puntuación.delta_in
  const wireAdapter = connectPortsExplicitly(doc, coin1.node.id, 'on_collected', score1.node.id, 'delta_in');
  assert.equal(wireAdapter.ok, true);
  if (wireAdapter.ok) {
    assert.equal(wireAdapter.connection.adapterId, 'adapter.collected_to_score');
    doc = wireAdapter.nextDoc;
  }

  // Rechazo de ciclo directo e inválido por dirección/dimensión
  assert.equal(wouldConnectionCreateCycle(doc.connections, score1.node.id, coin1.node.id), true);
  const reverseBad = connectPortsExplicitly(doc, score1.node.id, 'score_value_out', coin1.node.id, 'on_collected');
  assert.equal(reverseBad.ok, false);

  // Ambigüedad cuando hay dos inventarios candidatos y 1 recolectable
  let ambDoc = createEmptyForgeDocument('p_amb', '2d', 99);
  const coinAmb = insertCapabilityNode(ambDoc, getCapabilityDef('entity.collectible')!);
  ambDoc = coinAmb.nextDoc;
  ambDoc = insertCapabilityNode(ambDoc, getCapabilityDef('econ.inventory')!, { label: 'Mochila A' }).nextDoc;
  ambDoc = insertCapabilityNode(ambDoc, getCapabilityDef('econ.inventory')!, { label: 'Mochila B' }).nextDoc;

  const solved = solveDependenciesAndAutoWire(ambDoc, { allowInsertMissingDependencies: false });
  assert.ok(solved.ambiguities.length > 0, 'Debe detectar ambigüedad entre dos inventarios candidatos sin conectar arbitrariamente');
  // Ninguna conexión ambigua a econ.inventory debió crearse automáticamente
  assert.equal(
    solved.nextDoc.connections.filter((c) => c.from.nodeId === coinAmb.node.id).length,
    0
  );

  // Compatibilidad 2D vs 3D detectada antes de cambiar dimensión
  let camDoc = createEmptyForgeDocument('p_dim', '3d', 5);
  camDoc = insertCapabilityNode(camDoc, getCapabilityDef('cam.third_person_3d')!).nextDoc;
  const preview2d = previewDimensionChangeImpact(camDoc, '2d');
  assert.equal(preview2d.incompatibleNodes.length, 1);
  assert.ok(evaluatePortCompatibility);
});

// 4. Solucionador de dependencias + planificador hacia atrás + bloques compuestos editables/desarmables
test('Solucionador MRV, planificación hacia atrás y desagrupado sin pérdida de conexiones', () => {
  let doc = createEmptyForgeDocument('p_comp', '2d', 500);
  const playerBundle = BUILTIN_COMPOSITES[0]; // Jugador controlable
  const inst = instantiateCompositeIntoDocument(doc, playerBundle, { x: 80, y: 80 });
  doc = inst.nextDoc;
  assert.equal(doc.groups.length, 1);
  const connBefore = doc.connections.length;
  assert.ok(connBefore >= 2);

  // Añadir meta de recolección y verificar planificador hacia atrás
  doc = insertCapabilityNode(doc, getCapabilityDef('goal.collect_win')!).nextDoc;
  const plans = planGoalDependencies(doc);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].allSatisfied, false); // Falta recolectable

  // Desagrupar grupo preservando TODAS las conexiones
  doc = ungroupPreservingConnections(doc, doc.groups[0].id);
  assert.equal(doc.groups.length, 0);
  assert.equal(doc.connections.length, connBefore);

  // Auto-cableado añade explicación
  const jumpOnly = insertCapabilityNode(createEmptyForgeDocument('p_req', '2d', 1), getCapabilityDef('move.double_jump')!);
  const autoRes = solveDependenciesAndAutoWire(jumpOnly.nextDoc, { allowInsertMissingDependencies: true });
  assert.ok(autoRes.addedNodes.length >= 1, 'Debe insertar entidad Jugador requerida por move.double_jump');
  assert.ok(autoRes.addedConnections.length >= 1);
  assert.ok(autoRes.addedConnections[0].explanation.length > 10);

  // Crear composición de usuario con límite de profundidad
  const userComp = createUserCompositeFromSelection(
    doc,
    doc.nodes.slice(0, 2).map((n) => n.id),
    { name: 'Mi Bloque', description: 'Subsistema de prueba reutilizable' }
  );
  assert.equal(userComp.ok, true);
});

// 5. Variaciones reproducibles, respeto estricto a locked, caché, cancelación y fusión
test('Variaciones: misma semilla produce mismo resultado, respeta locked, soporta caché/cancelación y comparación', () => {
  let doc = createEmptyForgeDocument('p_var', '2d', 777);
  const inst = instantiateCompositeIntoDocument(doc, BUILTIN_COMPOSITES[0], { x: 60, y: 60 });
  doc = inst.nextDoc;
  doc = instantiateCompositeIntoDocument(doc, BUILTIN_COMPOSITES[1], { x: 360, y: 60 }).nextDoc;

  // Bloquear nodo "Movimiento Plataformas" para que nunca varíe
  const jumpNode = doc.nodes.find((n) => n.definitionId === 'move.platformer')!;
  const originalJumpConfig = { ...jumpNode.config };
  doc = {
    ...doc,
    nodes: doc.nodes.map((n) => (n.id === jumpNode.id ? { ...n, locked: true } : n)),
  };

  const varA = generateSingleVariation(doc, 777, 'mutate_values');
  const varB = generateSingleVariation(doc, 777, 'mutate_values');
  assert.deepEqual(varA.snapshot.nodes, varB.snapshot.nodes);
  assert.equal(varA.documentHash, varB.documentHash);

  const jumpAfter = varA.snapshot.nodes.find((n) => n.id === jumpNode.id)!;
  assert.deepEqual(jumpAfter.config, originalJumpConfig);

  // Familia con presupuesto, MAP-Elites y caché
  const fam = generateVariationFamily(doc, 9001, { batchSize: 4, maxTimeMs: 1000 });
  assert.ok(fam.variants.length >= 1 && fam.variants.length <= 4);

  // Cancelación inmediata
  const cancelled = generateVariationFamily(doc, 9001, {
    batchSize: 6,
    maxTimeMs: 500,
    isCancelled: () => true,
  });
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.variants.length, 0);

  // Comparar y fusionar solo 1 nodo no bloqueado
  if (fam.variants[0]) {
    const diff = compareVariants(doc, fam.variants[0].snapshot);
    assert.ok(Array.isArray(diff.modifiedParams));
    const unlockedIds = doc.nodes.filter((n) => !n.locked).map((n) => n.id);
    const merged = mergeVariantNodesIntoDocument(doc, fam.variants[0], [jumpNode.id, ...unlockedIds.slice(0, 1)]);
    assert.equal(merged.skippedLockedCount, 1);
  }
});

// 6. Compilación IR -> Plan con Diff -> Aplicación transaccional + divergencia manual fuera de Forge
test('Compilación ForgeIR, plan sin mutación, aplicación transaccional y detección de ediciones manuales externas', () => {
  const project = createBaseTestProject('2d');
  let doc = createEmptyForgeDocument(project.id, '2d', 55);
  doc = instantiateCompositeIntoDocument(doc, BUILTIN_COMPOSITES[0], { x: 40, y: 40 }).nextDoc;
  doc = instantiateCompositeIntoDocument(doc, BUILTIN_COMPOSITES[1], { x: 340, y: 40 }).nextDoc;

  const ir = buildForgeIR(doc, project.activeSceneId);
  assert.ok(ir.entities.length >= 3);
  assert.ok(ir.mechanics.length >= 2);
  assert.ok(ir.variables.some((v) => v.name === 'puntos'));

  // planForgeApplication NO debe mutar project original
  const objectsBefore = project.scenes[0].objects.length;
  const plan = planForgeApplication(project, doc);
  assert.equal(plan.valid, true);
  assert.ok(plan.diff.length > 0);
  assert.equal(project.scenes[0].objects.length, objectsBefore);

  // Aplicación transaccional válida
  const applied = applyForgePlanTransactionally(project, doc, plan);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.ok(applied.nextProject.scenes[0].objects.length > objectsBefore);
  assert.ok((applied.nextProject.scenes[0].mechanics ?? []).length >= 2);

  // Plan inválido no altera proyecto
  const invalidPlan = { ...plan, valid: false, errors: ['Fallo simulado'] };
  const failedApply = applyForgePlanTransactionally(project, doc, invalidPlan);
  assert.equal(failedApply.ok, false);
  assert.equal(project.scenes[0].objects.length, objectsBefore);

  // Simular edición manual externa en Escena -> Forge debe detectarla sin sobrescribirla silenciosamente
  const mutatedProj = structuredClone(applied.nextProject);
  const compiledPlayer = mutatedProj.scenes[0].objects.find((o) => o.tags?.includes('player'))!;
  compiledPlayer.name = 'Héroe Editado Manualmente';

  const divs = detectExternalDivergences(mutatedProj, mutatedProj.forge as ForgeDocument, mutatedProj.scenes[0]);
  assert.ok(divs.some((d) => d.kind === 'object' && d.name === 'Héroe Editado Manualmente'));

  // Adoptar cambios hacia Forge actualiza el label del nodo Forge
  const adoptedDoc = resolveExternalDivergenceInForge(
    mutatedProj,
    mutatedProj.forge as ForgeDocument,
    divs[0],
    'adopt'
  );
  const playerNode = adoptedDoc.nodes.find((n) => n.id === divs[0].sourceForgeNodeId);
  assert.equal(playerNode?.label, 'Héroe Editado Manualmente');
});

// 7. Round-trip de persistencia, compatibilidad hacia atrás, versión futura desconocida y paquete .forge.json
test('Round-trip serialización NexusProject + ForgeDocument, versión desconocida conservada y rechazo seguro de paquetes inválidos', () => {
  const project = createBaseTestProject('2d');
  let doc = createEmptyForgeDocument(project.id, '2d', 888);
  doc = instantiateCompositeIntoDocument(doc, BUILTIN_COMPOSITES[0], { x: 40, y: 40 }).nextDoc;
  project.forge = doc;

  const manifest = serializeProjectToManifest(project);
  const restored = normalizeProjectData(manifest.project as unknown as NexusProject);
  assert.ok(restored.forge);
  assert.equal((restored.forge as ForgeDocument).seed, 888);
  assert.equal((restored.forge as ForgeDocument).nodes.length, doc.nodes.length);

  // Proyecto heredado sin forge abre exactamente igual
  const legacy = createBaseTestProject('2d');
  delete legacy.forge;
  const restoredLegacy = normalizeProjectData(serializeProjectToManifest(legacy).project as unknown as NexusProject);
  assert.equal(restoredLegacy.forge, undefined);

  // Versión futura desconocida se conserva intacta y avisa sin borrar
  const futureProj = createBaseTestProject('2d');
  futureProj.forge = {
    schemaVersion: '9.4.0',
    preservedRaw: { customFutureField: 42 },
  };
  const valRes = validateProjectData(futureProj);
  assert.equal(valRes.valid, true);
  assert.ok(valRes.issues.some((i: ValidationIssue) => i.severity === 'warning' && i.message.includes('9.4.0')));
  const ensureFuture = ensureProjectForgeDocument(futureProj);
  assert.equal(ensureFuture.readOnlyPreserved, true);

  // Export/import .forge.json y rechazo de capacidad inexistente
  const pkgJson = exportForgePackageJson(doc, true);
  const importedOk = importForgePackageJson(pkgJson, createEmptyForgeDocument('target', '2d', 1));
  assert.equal(importedOk.ok, true);

  const tamperedPkg = JSON.stringify({
    format: 'nexus-forge-package',
    schemaVersion: '1.0.0',
    customCards: [],
    composites: [],
    document: {
      ...doc,
      nodes: [{ ...doc.nodes[0], definitionId: 'capability.inexistente_999' }],
    },
  });
  const importedBad = importForgePackageJson(tamperedPkg, doc);
  assert.equal(importedBad.ok, false);
});

// 8. Validación honesta en 7 niveles, análisis de estados abstracto y runtime real 2D y 3D + bots clásicos
test('Validación honesta (nunca 100% sin simulación real) + simulación 2D/3D y bots en runtime real', () => {
  // 2D con recolección + meta
  const proj2d = createBaseTestProject('2d');
  let doc2d = createEmptyForgeDocument(proj2d.id, '2d', 314);
  doc2d = instantiateCompositeIntoDocument(doc2d, BUILTIN_COMPOSITES[0], { x: 40, y: 40 }).nextDoc;
  doc2d = instantiateCompositeIntoDocument(doc2d, BUILTIN_COMPOSITES[1], { x: 300, y: 40 }).nextDoc;

  const preSimVal = evaluateForgeValidation(doc2d, proj2d, null);
  assert.notEqual(preSimVal.tiers.tested, 'pass');
  assert.ok(!preSimVal.highestReliableClaim.includes('100% funciona'));

  // Si bajamos la moneda a valor 1 para meta 3 puntos, el analizador debe detectar bloqueo honesto
  const docInsufficient = {
    ...doc2d,
    nodes: doc2d.nodes.map((n) =>
      n.definitionId === 'entity.collectible' ? { ...n, config: { ...n.config, amount: 1 } } : n
    ),
  };
  const preFixReach = analyzeAbstractStateReachability(docInsufficient);
  assert.equal(preFixReach.deadlockDetected, true);

  // Con el valor por defecto amount: 3, la meta es alcanzable desde el inicio
  const reach = analyzeAbstractStateReachability(doc2d);
  assert.ok(reach.reachableGoalCount >= 1);
  assert.equal(reach.unreachableGoals.length, 0);

  const suite2d = runForgeVerificationSuite(proj2d, doc2d);
  assert.equal(suite2d.startedClean, true);
  assert.equal(suite2d.mode, '2d');
  assert.ok(suite2d.botReports.length >= 2);
  assert.ok(suite2d.traces.length > 0);

  const postSimVal = evaluateForgeValidation(doc2d, proj2d, suite2d);
  assert.equal(postSimVal.tiers.simulable, 'pass');
  assert.equal(postSimVal.tiers.tested, 'pass');

  // 3D con player + suelo + cámara tercera persona en runtime real 3D
  const proj3d = createBaseTestProject('3d');
  let doc3d = createEmptyForgeDocument(proj3d.id, '3d', 271);
  doc3d = insertCapabilityNode(doc3d, getCapabilityDef('entity.player')!).nextDoc;
  doc3d = insertCapabilityNode(doc3d, getCapabilityDef('entity.platform_ground')!).nextDoc;
  doc3d = insertCapabilityNode(doc3d, getCapabilityDef('cam.third_person_3d')!).nextDoc;
  doc3d = insertCapabilityNode(doc3d, getCapabilityDef('goal.survive_win')!, { config: { surviveSec: 10 } }).nextDoc;

  const bot3d = runClassicalBotEvaluation(proj3d, doc3d, 'random_valid');
  assert.equal(bot3d.startedClean, true);
  assert.ok(bot3d.ticksSimulated > 0);

  // Capacidad no soportada en 3D (e.g. move.platformer 2D) debe reportarse honestamente
  const docBad3d = insertCapabilityNode(doc3d, getCapabilityDef('move.platformer')!).nextDoc;
  const val3d = evaluateForgeValidation(docBad3d, proj3d);
  assert.ok(val3d.diagnostics.some((d) => d.code === 'FORGE_UNSUPPORTED_IN_3D'));
  assert.equal(val3d.tiers.compatible, 'fail');

  // RNG determinista
  assert.equal(sanitizeSeed(-12), 12);
  const r1 = createSeededRng(42);
  const r2 = createSeededRng(42);
  assert.equal(r1(), r2());
});

// 9. Auditoría de operación offline (sin fetch, axios, XMLHttpRequest, WebSocket ni llamadas IA en src/forge)
test('Forge opera 100% offline sin llamadas de red ni IA neuronal', () => {
  const forgeRoot = path.resolve(process.cwd(), 'src/forge');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(full);
    }
  };
  walk(forgeRoot);
  assert.ok(files.length >= 15);

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!/\bfetch\s*\(/.test(content), `Prohibido fetch() en ${file}`);
    assert.ok(!/\bXMLHttpRequest\b/.test(content), `Prohibido XMLHttpRequest en ${file}`);
    assert.ok(!/@google\/genai/.test(content), `Prohibido @google/genai en ${file}`);
  }
});

// 10. Auto-comparación en vivo de pines Blueprint, anclajes exactos y paleta de categorías
test('Auto-comparación en vivo de pines Blueprint detecta coincidencias directas, adaptadas e incompatibles', () => {
  const proj = createBaseTestProject('2d');
  let doc = createEmptyForgeDocument(proj.id, '2d', 501);
  const playerIns = insertCapabilityNode(doc, getCapabilityDef('entity.player')!, {
    position: { x: 100, y: 120 },
  });
  doc = playerIns.nextDoc;
  const moveIns = insertCapabilityNode(doc, getCapabilityDef('move.platformer')!, {
    position: { x: 420, y: 120 },
  });
  doc = moveIns.nextDoc;
  const camIns = insertCapabilityNode(doc, getCapabilityDef('cam.follow')!, {
    position: { x: 420, y: 300 },
  });
  doc = camIns.nextDoc;

  const playerCap = getCapabilityDef('entity.player')!;
  const moveCap = getCapabilityDef('move.platformer')!;
  const camCap = getCapabilityDef('cam.follow')!;

  const playerActorPort = playerCap.ports.find((p) => p.id === 'actor')!;
  const moveActorIn = moveCap.ports.find((p) => p.id === 'actor_in')!;
  const camTargetIn = camCap.ports.find((p) => p.id === 'target_in')!;

  // Mismo pin
  assert.equal(
    evaluateLivePinComparison(doc, playerIns.node, playerActorPort, playerIns.node, playerActorPort).status,
    'same'
  );
  // Directo positivo: Player.actor -> Move.actor_in
  const direct = evaluateLivePinComparison(doc, playerIns.node, playerActorPort, moveIns.node, moveActorIn);
  assert.equal(direct.status, 'direct');

  // Adaptador positivo: Player.actor -> Cam.target_in
  const adapted = evaluateLivePinComparison(doc, playerIns.node, playerActorPort, camIns.node, camTargetIn);
  assert.equal(adapted.status, 'adapter');
  assert.ok(adapted.adapterName);

  // Misma dirección (out -> out) incompatible con explicación
  const moveOutPort = moveCap.ports.find((p) => p.direction === 'out')!;
  const sameDir = evaluateLivePinComparison(doc, playerIns.node, playerActorPort, moveIns.node, moveOutPort);
  assert.equal(sameDir.status, 'incompatible');
  assert.ok(sameDir.reason.includes('entrada'));

  // Anclajes exactos en bordes izquierdo (in) y derecho (out)
  const inAnchor = getBlueprintPinAnchor(moveIns.node, moveCap, moveActorIn.id);
  const outAnchor = getBlueprintPinAnchor(playerIns.node, playerCap, playerActorPort.id);
  assert.equal(inAnchor.direction, 'in');
  assert.equal(inAnchor.x, moveIns.node.position.x + 8);
  assert.equal(outAnchor.direction, 'out');
  assert.equal(outAnchor.x, playerIns.node.position.x + BLUEPRINT_CARD_WIDTH - 8);

  // Temas y resumen legible
  assert.ok(FORGE_CATEGORY_THEMES.entidades.accentHex);
  assert.ok(FORGE_CATEGORY_THEMES.personalizadas.accentHex);
  const summary = formatNodeSummaryLine(playerIns.node, playerCap);
  assert.ok(summary.length > 0);
});

// 11. Cobertura total de BEHAVIOR_REGISTRY + contratos reales 3D (Jugador, Cámara 3D, Vehículo compuesto + Tecla E, Enemigo Patrulla/Ataque)
test('Forge ejecuta contratos reales de Jugador, Cámara 3D, Vehículo compuesto (Tecla E) y Enemigo IA en simulación 3D real', () => {
  // Verificar cobertura 100% de BEHAVIOR_REGISTRY sin duplicados
  const allCaps = resolveAllCapabilities();
  const capIdSet = new Set(allCaps.map((c) => c.id));
  assert.equal(capIdSet.size, allCaps.length, 'Todas las capacidades deben tener ID único');
  for (const entry of BEHAVIOR_REGISTRY) {
    const represented = allCaps.some((cap) =>
      cap.nativeBehaviors?.some((nb) => nb.type === entry.type)
    );
    assert.ok(represented, `Falta adaptador Forge para BEHAVIOR_REGISTRY "${entry.type}"`);
  }

  // Escena 3D real: Jugador (player_3d) + Suelo + Cámara 3ra persona + Vehículo + Enemigo con Patrulla y Daño
  const proj3d = createBaseTestProject('3d');
  let doc = createEmptyForgeDocument(proj3d.id, '3d', 2026);
  doc = insertCapabilityNode(doc, getCapabilityDef('entity.platform_ground', doc)!).nextDoc;

  const pIns = insertCapabilityNode(doc, getCapabilityDef('entity.player', doc)!, {
    config: { name: 'Heroe3D', defaultController: 'player_3d', startX: 640, startY: 360 },
  });
  doc = pIns.nextDoc;

  const camIns = insertCapabilityNode(doc, getCapabilityDef('cam.third_person_3d', doc)!);
  doc = camIns.nextDoc;

  const vehIns = insertCapabilityNode(doc, getCapabilityDef('entity.vehicle', doc)!, {
    config: { name: 'Buggy3D', kind: 'car', cameraEnabled: true, startX: 640, startY: 500 },
  });
  doc = vehIns.nextDoc;

  const enemyIns = insertCapabilityNode(doc, getCapabilityDef('entity.enemy', doc)!, {
    config: { name: 'Guardia3D', startX: 735, startY: 360 },
  });
  doc = enemyIns.nextDoc;

  const patrolIns = insertCapabilityNode(doc, getCapabilityDef('move.patrol_chase', doc)!, {
    config: { patrolDistance: 120, detectRadius: 360, attackRange: 70 },
  });
  doc = patrolIns.nextDoc;

  const dmgIns = insertCapabilityNode(doc, getCapabilityDef('combat.contact_damage', doc)!, {
    config: { damage: 15, cooldownSec: 0.25 },
  });
  doc = dmgIns.nextDoc;

  const hpIns = insertCapabilityNode(doc, getCapabilityDef('stat.health', doc)!);
  doc = hpIns.nextDoc;

  // Auto-cablear debe unir Jugador -> Cámara / Vehículo / Salud y Enemigo -> Patrulla / Daño sin falsas ambigüedades
  const solved = solveDependenciesAndAutoWire(doc, { allowInsertMissingDependencies: false });
  doc = solved.nextDoc;

  const patrolWiredToEnemy = doc.connections.some(
    (c) => c.from.nodeId === enemyIns.node.id && c.to.nodeId === patrolIns.node.id && c.to.portId === 'actor_in'
  );
  assert.ok(patrolWiredToEnemy, 'Auto-cableado debe conectar Patrulla al Enemigo');

  const camWiredToPlayer = doc.connections.some(
    (c) => c.from.nodeId === pIns.node.id && c.to.nodeId === camIns.node.id && c.to.portId === 'target_in'
  );
  assert.ok(camWiredToPlayer, 'Auto-cableado debe conectar Cámara 3D al Jugador');

  const vehWiredToPlayer = doc.connections.some(
    (c) => c.from.nodeId === pIns.node.id && c.to.nodeId === vehIns.node.id && c.to.portId === 'rider_in'
  );
  assert.ok(vehWiredToPlayer, 'Auto-cableado debe conectar Jugador como chofer del Vehículo');

  // Compilar al proyecto real de NEXUS
  const plan = planForgeApplication(proj3d, doc);
  assert.equal(plan.valid, true, `Errores inesperados: ${plan.errors.join('; ')}`);
  const applied = applyForgePlanTransactionally(proj3d, doc, plan);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;

  const compiledScene = applied.nextProject.scenes[0];
  assert.ok(compiledScene.activeCameraId, 'Debe asignar activeCameraId en escena 3D');
  const compiledVehRoot = compiledScene.objects.find((o) => o.name === 'Buggy3D');
  assert.ok(compiledVehRoot?.vehicle?.enabled, 'Vehículo Forge debe instanciar Vehicle4WConfig real');
  assert.ok(
    Boolean(
      compiledVehRoot.vehicle?.parts?.wheelFL &&
      compiledVehRoot.vehicle?.parts?.wheelFR &&
      compiledVehRoot.vehicle?.parts?.wheelRL &&
      compiledVehRoot.vehicle?.parts?.wheelRR
    ),
    'Auto 4x4 debe tener 4 ruedas vinculadas'
  );
  assert.ok(
    (compiledScene.mechanics ?? []).some(
      (m) => m.trigger.key === 'KeyE' && m.actions.some((a) => a.type === 'vehicle.enterExit')
    ),
    'Debe generar mecánica real Tecla E (vehicle.enterExit)'
  );

  // Ejecutar simulación real 3D: verificar movimiento jugador, seguimiento de cámara y daño de enemigo
  const simRes = startHeadlessForgeSimulation(proj3d, doc);
  assert.equal(simRes.ok, true);
  if (!simRes.ok || simRes.session.kind !== '3d') return;

  const s3d = simRes.session.sim3d;
  const startPlayer = s3d.objects.find((o) => o.name === 'Heroe3D')!;
  const startPx = startPlayer.t3.x;
  const startPz = startPlayer.t3.z;
  const startCamX = s3d.cameraState.posX;
  const startCamZ = s3d.cameraState.posZ;

  for (let t = 0; t < 30; t++) {
    stepHeadlessForgeSession(simRes.session, doc, { right: true });
  }
  const midPlayer = s3d.objects.find((o) => o.name === 'Heroe3D')!;
  assert.ok(
    Math.hypot(midPlayer.t3.x - startPx, midPlayer.t3.z - startPz) > 0.4,
    'Jugador 3D debe desplazarse al recibir input'
  );
  assert.ok(
    Math.hypot(s3d.cameraState.posX - startCamX, s3d.cameraState.posZ - startCamZ) > 0.1,
    'Cámara 3ra persona 3D debe moverse siguiendo al Jugador'
  );

  // Paso extra para que el Enemigo persiga y dañe al jugador por contacto / ataque FSM
  for (let t = 0; t < 90; t++) {
    stepHeadlessForgeSession(simRes.session, doc);
  }
  const saludNow = Number(s3d.variables.get('salud') ?? 100);
  assert.ok(saludNow < 100, `Enemigo 3D debe perseguir y dañar al jugador (salud=${saludNow})`);

  // Pulsar KeyE cerca del vehículo debe subir al jugador al vehículo
  const vehObjNow = s3d.objects.find((o) => o.name === 'Buggy3D')!;
  midPlayer.t3.x = vehObjNow.t3.x;
  midPlayer.t3.z = vehObjNow.t3.z;
  stepHeadlessForgeSession(simRes.session, doc, { justPressedKeys: ['KeyE'] });
  assert.equal(
    s3d.getMountedVehicleId(),
    vehObjNow.id,
    'Tecla E debe montar al jugador dentro del vehículo 3D real'
  );
});

// 12. Importar escena nativa de NEXUS hacia Forge sin duplicar objetos ni perder enlaces
test('importSceneObjectsToForge importa Jugador, Vehículo, Cámara 3D y Agua preservando IDs nativos', () => {
  const proj3d = createBaseTestProject('3d');
  const scene = proj3d.scenes[0];
  scene.objects = [];

  const player = createGameObject('mesh_3d', scene.objects, { name: 'HeroNativo' });
  player.role = 'player';
  player.components.push({ id: 'cp_nat', type: 'player_3d', enabled: true, config: { speed: 7 } });

  const cam = createGameObject('camera_3d', [...scene.objects, player], { name: 'CamaraNativa' });
  cam.camera3d = {
    ...cam.camera3d!,
    isMainCamera: true,
    mode: 'third_person_orbit',
    targetObjectId: player.id,
    distance: 8,
    offsetY: 2.5,
    dampingFactor: 0.15,
    collideWithWalls: true,
  };

  const water = createGameObject('mesh_3d', [...scene.objects, player, cam], { name: 'MarNativo', shape3d: 'water' });
  const builtVeh = buildCompositeVehicleObjects(
    { name: 'CocheNativo', kind: 'car', cameraEnabled: true, createEnterMechanic: true, playerObjectId: player.id },
    [...scene.objects, player, cam, water]
  );

  scene.objects.push(player, cam, water, ...builtVeh.objects);

  const baseDoc = createEmptyForgeDocument(proj3d.id, '3d', 1234);
  const imported = importSceneObjectsToForge(scene, baseDoc);
  assert.equal(imported.importedCount, 4, 'Debe importar HeroNativo, CamaraNativa, MarNativo y CocheNativo (sin duplicar piezas)');

  const playerNode = imported.nextDoc.nodes.find((n) => n.label === 'HeroNativo');
  const camNode = imported.nextDoc.nodes.find((n) => n.label === 'CamaraNativa');
  assert.ok(playerNode && camNode);
  assert.equal(playerNode.origin, 'imported');
  assert.equal(playerNode.nativeIds?.[0], player.id);

  // La cámara importada debe mantener el cableado hacia HeroNativo
  assert.ok(
    imported.nextDoc.connections.some(
      (c) => c.from.nodeId === playerNode.id && c.to.nodeId === camNode.id && c.to.portId === 'target_in'
    )
  );

  // Compilar de vuelta NO debe duplicar HeroNativo
  const plan = planForgeApplication(proj3d, imported.nextDoc);
  assert.equal(plan.valid, true);
  const heroMatches = plan.nextSceneSnapshot.objects.filter((o) => o.name === 'HeroNativo');
  assert.equal(heroMatches.length, 1, 'No debe duplicar objetos nativos importados al compilar');
});

// 13. Menú contextual en punta de cable: inteligencia por lo conectado antes y detrás
test('buildWireContextMenuData y spawnAndConnectFromWireMenu recomiendan según contexto arriba/abajo y evitan redundancias', () => {
  let doc = createEmptyForgeDocument('proj_ctx_menu', '3d', 99);
  const playerCap = getCapabilityDef('entity.player', doc)!;
  const colCap = getCapabilityDef('entity.collectible', doc)!;

  const pRes = insertCapabilityNode(doc, playerCap, { position: { x: 100, y: 120 } });
  doc = pRes.nextDoc;
  const cRes = insertCapabilityNode(doc, colCap, { position: { x: 100, y: 320 } });
  doc = cRes.nextDoc;

  // A) Desde Jugador.actor sin movimiento ni cámara en 3D: debe recomendar Controlador 3D y Cámara 3D, NO Plataformas 2D
  const playerMenuEmpty = buildWireContextMenuData(doc, pRes.node.id, 'actor');
  assert.ok(playerMenuEmpty);
  assert.ok(
    playerMenuEmpty.recommendedOptions.some((o) => o.cap.id === 'move.player_3d'),
    'Debe recomendar Controlador 3D cuando el jugador 3D no tiene movimiento'
  );
  assert.ok(
    playerMenuEmpty.recommendedOptions.some((o) => o.cap.id === 'cam.third_person_3d'),
    'Debe recomendar Cámara 3D cuando el jugador 3D no tiene cámara'
  );
  assert.ok(
    !playerMenuEmpty.recommendedOptions.some((o) => o.cap.id === 'move.platformer') &&
      !playerMenuEmpty.compatibleOptions.some((o) => o.cap.id === 'move.platformer'),
    'No debe ofrecer Plataformas 2D en escena 3D'
  );
  assert.ok(
    playerMenuEmpty.existingTargets.some(
      (t) => t.nodeId === cRes.node.id && t.port.id === 'collector_in'
    ),
    'Debe ofrecer conectar al Recolectable ya presente en el lienzo'
  );

  // B) Crear y conectar Cámara 3D desde la punta del cable del Jugador
  const camSpawn = spawnAndConnectFromWireMenu(
    doc,
    pRes.node.id,
    'actor',
    'cam.third_person_3d',
    'target_in',
    { x: 460, y: 150 }
  );
  assert.equal(camSpawn.ok, true);
  if (!camSpawn.ok) throw new Error('spawn cam failed');
  doc = camSpawn.nextDoc;

  // Asignar además controlador en configuración del jugador -> ahora tanto cámara como movimiento están cubiertos
  doc = {
    ...doc,
    nodes: doc.nodes.map((n) =>
      n.id === pRes.node.id
        ? { ...n, config: { ...n.config, defaultController: 'player_3d' } }
        : n
    ),
  };

  const playerMenuCovered = buildWireContextMenuData(doc, pRes.node.id, 'actor');
  assert.ok(playerMenuCovered);
  assert.ok(
    playerMenuCovered.redundantOptions.some((o) => o.cap.id === 'move.player_3d'),
    'Al ya tener controlador asignado, otro movimiento debe pasar a cubierto/redundante'
  );
  assert.ok(
    !playerMenuCovered.recommendedOptions.some((o) => o.cap.id === 'cam.third_person_3d') &&
      !playerMenuCovered.compatibleOptions.some((o) => o.cap.id === 'cam.third_person_3d') &&
      !playerMenuCovered.redundantOptions.some((o) => o.cap.id === 'cam.third_person_3d'),
    'Al ya existir Cámara 3D en escena y estar conectada, no debe ofrecer duplicarla'
  );

  // C) Desde Objeto Recolectable (Al recogerse) -> recomienda Puntuación e Inventario
  const colMenu = buildWireContextMenuData(doc, cRes.node.id, 'on_collected');
  assert.ok(colMenu);
  assert.ok(
    colMenu.recommendedOptions.some((o) => o.cap.id === 'sys.score'),
    'Desde on_collected debe recomendar Sistema de Puntuación'
  );
  assert.ok(
    colMenu.recommendedOptions.some((o) => o.cap.id === 'econ.inventory'),
    'Desde on_collected debe recomendar Inventario / Mochila'
  );

  // Conectar Puntuación desde el menú -> ahora sys.score ya existe en escena, no se duplica y un segundo recolectable lo enlaza como existente
  const scoreSpawn = spawnAndConnectFromWireMenu(
    doc,
    cRes.node.id,
    'on_collected',
    'sys.score',
    'delta_in',
    { x: 480, y: 340 }
  );
  assert.equal(scoreSpawn.ok, true);
  if (!scoreSpawn.ok) throw new Error('spawn score failed');
  doc = scoreSpawn.nextDoc;

  const colMenuAfterScore = buildWireContextMenuData(doc, cRes.node.id, 'on_collected');
  assert.ok(colMenuAfterScore);
  assert.ok(
    !colMenuAfterScore.recommendedOptions.some((o) => o.cap.id === 'sys.score') &&
      !colMenuAfterScore.compatibleOptions.some((o) => o.cap.id === 'sys.score'),
    'Si Puntuación ya existe y alimenta a este recolectable, no debe ofrecer crear un segundo sys.score'
  );
  assert.ok(
    colMenuAfterScore.recommendedOptions.some((o) => o.cap.id === 'econ.inventory'),
    'Mochila sigue recomendada como alternativa'
  );

  const cRes2 = insertCapabilityNode(doc, colCap, { position: { x: 100, y: 480 }, label: 'Moneda 2' });
  const col2Menu = buildWireContextMenuData(cRes2.nextDoc, cRes2.node.id, 'on_collected');
  assert.ok(
    col2Menu?.existingTargets.some((t) => t.definitionId === 'sys.score' && t.alreadyInScene),
    'Un segundo recolectable debe enlazar al Sistema de Puntuación ya existente en escena'
  );

  // D) Cableado inverso desde puerto de ENTRADA (ej. Vehículo.Conductor <- Jugador.Actor) y tarjetas personalizadas JS
  const vehCap = getCapabilityDef('entity.vehicle', doc)!;
  const vehIns = insertCapabilityNode(doc, vehCap, { position: { x: 520, y: 480 } });
  doc = vehIns.nextDoc;
  const vehMenu = buildWireContextMenuData(doc, vehIns.node.id, 'rider_in');
  assert.ok(vehMenu);
  assert.ok(
    vehMenu.existingTargets.some((t) => t.nodeId === pRes.node.id && t.port.id === 'actor'),
    'Desde pin de entrada Conductor debe ofrecer conectar al Jugador existente'
  );

  const customCard: ForgeCustomCardDef = {
    id: 'custom.teleporter',
    version: '1.0.0',
    name: 'Portal JS Personalizado',
    category: 'personalizadas',
    kind: 'custom-code',
    description: 'Teletransporta al actor cuando entra.',
    servesFor: 'Teletransportar actor al colisionar.',
    needsSummary: 'Conecta un actor.',
    dimensions: ['2d', '3d'],
    ports: [
      { id: 'actor_in', label: 'Actor portal', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
    ],
    params: [],
    code: '// onTrigger',
    securityMode: 'safe_sandbox',
    targetScope: 'scene',
    provenance: 'user',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  doc = { ...doc, customCards: [customCard] };
  const playerWithCustom = buildWireContextMenuData(doc, pRes.node.id, 'actor', 'portal js');
  assert.ok(playerWithCustom);
  assert.ok(
    playerWithCustom.recommendedOptions.some((o) => o.cap.id === 'custom.teleporter') ||
      playerWithCustom.compatibleOptions.some((o) => o.cap.id === 'custom.teleporter'),
    'Las tarjetas personalizadas con código JS deben aparecer filtrables y conectables en el menú del cable'
  );
});

// 14. Menú de cable cero-duplicados para entidades únicas ya presentes en la escena
test('Menú de cable evita duplicar Jugador/Cámara y prioriza enlazar el nodo existente en escena', () => {
  let doc = createEmptyForgeDocument('proj_singleton_ctx', '3d', 55);
  const playerCap = getCapabilityDef('entity.player', doc)!;
  const enemyCap = getCapabilityDef('entity.enemy', doc)!;
  const chaseCap = getCapabilityDef('move.patrol_chase', doc)!;
  const colCap = getCapabilityDef('entity.collectible', doc)!;

  const pRes = insertCapabilityNode(doc, playerCap, { position: { x: 80, y: 120 } });
  doc = pRes.nextDoc;
  const eRes = insertCapabilityNode(doc, enemyCap, { position: { x: 480, y: 120 } });
  doc = eRes.nextDoc;
  const chRes = insertCapabilityNode(doc, chaseCap, { position: { x: 480, y: 340 } });
  doc = chRes.nextDoc;
  const cRes = insertCapabilityNode(doc, colCap, { position: { x: 80, y: 360 } });
  doc = cRes.nextDoc;

  // Desde Enemigo -> Patrulla/Persecución -> necesita Objetivo (target_in: ai_target <- Jugador.actor)
  const chaseMenu = buildWireContextMenuData(doc, chRes.node.id, 'target_in');
  assert.ok(chaseMenu);
  assert.ok(
    chaseMenu.existingTargets.some(
      (t) => t.nodeId === pRes.node.id && t.port.id === 'actor' && t.alreadyInScene
    ),
    'El Jugador existente debe aparecer en existingTargets marcado con alreadyInScene'
  );
  assert.ok(
    !chaseMenu.recommendedOptions.some((o) => o.cap.id === 'entity.player') &&
      !chaseMenu.compatibleOptions.some((o) => o.cap.id === 'entity.player'),
    'No debe ofrecer crear un segundo Jugador nuevo cuando ya hay uno en escena'
  );

  // Desde Recolectable.collector_in -> Jugador ya existe -> conectar al existente y ocultar spawn duplicado
  const colMenu = buildWireContextMenuData(doc, cRes.node.id, 'collector_in');
  assert.ok(colMenu);
  assert.ok(
    colMenu.existingTargets.some((t) => t.nodeId === pRes.node.id && t.alreadyInScene),
    'collector_in debe proponer al Jugador existente en escena'
  );
  assert.ok(
    !colMenu.recommendedOptions.some((o) => o.cap.id === 'entity.player') &&
      !colMenu.compatibleOptions.some((o) => o.cap.id === 'entity.player'),
    'No debe ofrecer duplicar entity.player desde collector_in'
  );
});

// 15. Agrupación en Tarjeta Padre: puertos frontera, anclajes padre↔padre y desagrupar sin perder cables
test('groupSelectedNodes crea Tarjeta Padre con puertos frontera, resuelve anclas en canvas y preserva conexiones al desagrupar', () => {
  let doc = createEmptyForgeDocument('proj_mother_card', '3d', 77);
  const playerCap = getCapabilityDef('entity.player', doc)!;
  const moveCap = getCapabilityDef('move.player_3d', doc)!;
  const enemyCap = getCapabilityDef('entity.enemy', doc)!;
  const chaseCap = getCapabilityDef('move.patrol_chase', doc)!;

  const pRes = insertCapabilityNode(doc, playerCap, { position: { x: 100, y: 120 } });
  doc = pRes.nextDoc;
  const mRes = insertCapabilityNode(doc, moveCap, { position: { x: 420, y: 120 } });
  doc = mRes.nextDoc;
  const eRes = insertCapabilityNode(doc, enemyCap, { position: { x: 820, y: 120 } });
  doc = eRes.nextDoc;
  const cRes = insertCapabilityNode(doc, chaseCap, { position: { x: 820, y: 360 } });
  doc = cRes.nextDoc;

  const w1 = connectPortsExplicitly(doc, pRes.node.id, 'actor', mRes.node.id, 'actor_in');
  assert.equal(w1.ok, true);
  if (!w1.ok) return;
  doc = w1.nextDoc;

  const w2 = connectPortsExplicitly(doc, eRes.node.id, 'actor', cRes.node.id, 'actor_in');
  assert.equal(w2.ok, true);
  if (!w2.ok) return;
  doc = w2.nextDoc;

  const crossWire = connectPortsExplicitly(doc, pRes.node.id, 'actor', cRes.node.id, 'target_in');
  assert.equal(crossWire.ok, true);
  if (!crossWire.ok) return;
  doc = crossWire.nextDoc;

  // Agrupar Jugador + Movimiento en "Sistema Jugador"
  const grp1Res = groupSelectedNodes(doc, [pRes.node.id, mRes.node.id], 'Sistema Jugador');
  doc = grp1Res.nextDoc;
  assert.ok(grp1Res.group);
  assert.equal(grp1Res.group.collapsed, true, 'La Tarjeta Padre nace colapsada para simplificar el lienzo');

  // Agrupar Enemigo + Persecución en "Sistema Enemigo"
  const grp2Res = groupSelectedNodes(doc, [eRes.node.id, cRes.node.id], 'Sistema Enemigo');
  doc = grp2Res.nextDoc;
  assert.ok(grp2Res.group);

  // Verificar puertos frontera de ambas tarjetas padre y conexión padre ↔ padre
  const ports1 = computeGroupBoundaryPorts(doc, grp1Res.group);
  const ports2 = computeGroupBoundaryPorts(doc, grp2Res.group);
  assert.ok(
    ports1.outs.some((bp) => bp.direction === 'out' && bp.nodeId === pRes.node.id && bp.innerPortId === 'actor'),
    'La Tarjeta Padre 1 debe exponer el puerto de salida que cruza hacia fuera'
  );
  assert.ok(
    ports2.ins.some((bp) => bp.direction === 'in' && bp.nodeId === cRes.node.id && bp.innerPortId === 'target_in'),
    'La Tarjeta Padre 2 debe exponer el puerto de entrada conectado desde fuera'
  );

  const wireAnchor = crossWire.connection;
  const getCap = (defId: string) => getCapabilityDef(defId, doc);
  const getBoundary = (grp: Parameters<typeof computeGroupBoundaryPorts>[1]) =>
    computeGroupBoundaryPorts(doc, grp);

  const resolvedRootFrom = resolveForgeEndpointAnchor(
    doc,
    wireAnchor.from.nodeId,
    wireAnchor.from.portId,
    'out',
    null,
    getCap,
    getBoundary
  );
  const resolvedRootTo = resolveForgeEndpointAnchor(
    doc,
    wireAnchor.to.nodeId,
    wireAnchor.to.portId,
    'in',
    null,
    getCap,
    getBoundary
  );
  assert.ok(resolvedRootFrom && resolvedRootTo);
  assert.equal(resolvedRootFrom.collapsedGroupId, grp1Res.group.id);
  assert.equal(resolvedRootTo.collapsedGroupId, grp2Res.group.id);
  assert.notEqual(
    resolvedRootFrom.collapsedGroupId,
    resolvedRootTo.collapsedGroupId,
    'Cada extremo colapsado debe anclarse a su propia Tarjeta Padre'
  );

  // Al entrar dentro de Tarjeta Padre 1, el ancla interna apunta directamente al nodo real sin proxy colapsado
  const insideFrom = resolveForgeEndpointAnchor(
    doc,
    wireAnchor.from.nodeId,
    wireAnchor.from.portId,
    'out',
    grp1Res.group.id,
    getCap,
    getBoundary
  );
  assert.ok(insideFrom);
  assert.equal(insideFrom.collapsedGroupId, undefined);

  // Descontraer y desagrupar manteniendo el cable intacto
  doc = toggleGroupCollapsed(doc, grp1Res.group.id);
  assert.equal(doc.groups.find((g) => g.id === grp1Res.group!.id)?.collapsed, false);
  doc = ungroupPreservingConnections(doc, grp1Res.group.id);
  assert.ok(
    doc.connections.some((c) => c.from.nodeId === pRes.node.id && c.to.nodeId === cRes.node.id && c.to.portId === 'target_in'),
    'Desagrupar debe conservar todas las conexiones externas e internas'
  );
});

// 16. Tarjeta JS con puertos y ámbito entidad física: Vehículo Levitante en 2D, 3D y Export HTML5
test('Plantilla Vehículo Levitante JS compila puertos tipados y levita/inclina/empuja en 2D, 3D y Export HTML5', () => {
  const tpl = CUSTOM_CARD_CODE_TEMPLATES.find((t) => t.id === 'custom_hover_vehicle')!;
  assert.ok(tpl);
  const hoverCard: ForgeCustomCardDef = {
    id: 'custom.hover_vehicle_test',
    version: '1.0.0',
    name: tpl.label,
    category: 'personalizadas',
    kind: 'custom-code',
    description: tpl.description,
    servesFor: tpl.description,
    needsSummary: 'Conectar Jugador, Terreno y Objetos en ruta',
    dimensions: ['2d', '3d'],
    ports: tpl.ports,
    params: tpl.params,
    code: tpl.code,
    securityMode: 'safe_sandbox',
    targetScope: tpl.targetScope ?? 'entity',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    provenance: 'user',
    supportsHtml5: true,
  };
  assert.equal(hoverCard.targetScope, 'entity');
  assert.equal(validateCustomCardDefinition(hoverCard).valid, true);

  // A) Grafo Forge 3D -> IR -> Proyecto Nativo -> Simulación Física 3D real
  let doc3d = createEmptyForgeDocument('proj_hover_3d', '3d', 303);
  doc3d = { ...doc3d, customCards: [hoverCard] };

  const playerCap3 = getCapabilityDef('entity.player', doc3d)!;
  const terrainCap3 = getCapabilityDef('entity.terrain_3d', doc3d)!;
  const enemyCrateCap3 = getCapabilityDef('entity.enemy', doc3d)!;
  const hoverCap3 = getCapabilityDef(hoverCard.id, doc3d)!;
  assert.ok(hoverCap3);

  const p3 = insertCapabilityNode(doc3d, playerCap3, { position: { x: 100, y: 100 } });
  doc3d = p3.nextDoc;
  const t3 = insertCapabilityNode(doc3d, terrainCap3, { position: { x: 100, y: 280 } });
  doc3d = t3.nextDoc;
  const o3 = insertCapabilityNode(doc3d, enemyCrateCap3, { position: { x: 100, y: 460 }, label: 'CajaDinamica' });
  doc3d = o3.nextDoc;
  const h3 = insertCapabilityNode(doc3d, hoverCap3, { position: { x: 460, y: 240 } });
  doc3d = h3.nextDoc;

  const cRider3 = connectPortsExplicitly(doc3d, p3.node.id, 'actor', h3.node.id, 'rider_in');
  assert.equal(cRider3.ok, true);
  if (!cRider3.ok) return;
  doc3d = cRider3.nextDoc;

  const cTerr3 = connectPortsExplicitly(doc3d, t3.node.id, 'surface_out', h3.node.id, 'terrain_in');
  assert.equal(cTerr3.ok, true);
  if (!cTerr3.ok) return;
  doc3d = cTerr3.nextDoc;

  const cObj3 = connectPortsExplicitly(doc3d, o3.node.id, 'actor', h3.node.id, 'objects_in');
  assert.equal(cObj3.ok, true);
  if (!cObj3.ok) return;
  doc3d = cObj3.nextDoc;

  const proj3d = createBaseTestProject('3d');
  const targetSceneId3 = proj3d.scenes[0].id;
  const ir3d = buildForgeIR(doc3d, targetSceneId3);
  const hoverIrEntity = ir3d.entities.find((e) => e.nodeId === h3.node.id);
  assert.ok(hoverIrEntity, 'La tarjeta JS de ámbito entity debe compilar una entidad propia en ForgeIR');
  assert.equal(hoverIrEntity.physics3d?.gravityScale, 0);
  const irParams3 = hoverIrEntity.scriptBindings?.[0]?.params;
  assert.ok(typeof irParams3?.__port_rider_in === 'string' && irParams3.__port_rider_in.length > 0);
  assert.ok(typeof irParams3?.__port_terrain_in === 'string' && irParams3.__port_terrain_in.length > 0);
  assert.ok(typeof irParams3?.__port_objects_in === 'string' && irParams3.__port_objects_in.length > 0);

  const plan3d = planForgeApplication(proj3d, doc3d);
  assert.equal(plan3d.valid, true, plan3d.errors.join(' | '));
  const applied3d = applyForgePlanTransactionally(proj3d, doc3d, plan3d);
  assert.equal(applied3d.ok, true);
  if (!applied3d.ok) return;
  const nextProj3d = applied3d.nextProject;
  const scene3d = nextProj3d.scenes[0];

  const hoverObj3 = scene3d.objects.find((o) => o.tags?.includes('hover_vehicle'));
  const crateObj3 = scene3d.objects.find((o) => o.tags?.includes('enemy'));
  const playerObj3 = scene3d.objects.find((o) => o.tags?.includes('player'));
  assert.ok(hoverObj3 && crateObj3 && playerObj3);

  // Acercar el jugador al vehículo y poner el objeto dinámico conectado delante (+Z)
  hoverObj3.transform3d!.x = 0;
  hoverObj3.transform3d!.z = 0;
  playerObj3.transform3d!.x = hoverObj3.transform3d!.x;
  playerObj3.transform3d!.z = hoverObj3.transform3d!.z - 1.5;
  crateObj3.transform3d!.x = hoverObj3.transform3d!.x;
  crateObj3.transform3d!.z = hoverObj3.transform3d!.z + 2.4;
  crateObj3.transform3d!.y = 0.65;
  crateObj3.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'box',
    mass: 1,
    restitution: 0.2,
    friction: 0.3,
    isTrigger: false,
    gravityScale: 1,
  };
  const initialCrateZ = crateObj3.transform3d!.z;

  const sim3d = createSimulation3DState(scene3d, nextProj3d.scripts);
  // Sin pulsar teclas, levita sobre el terreno sin caer al suelo
  for (let i = 0; i < 30; i++) {
    sim3d.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
  }
  const simHover3 = sim3d.objects.find((o) => o.id === hoverObj3.id)!;
  const terrainHeightAtHover = sim3d.getApi().world.getSurfaceHeight?.(simHover3.t3.x, simHover3.t3.z) ?? 0;
  assert.ok(
    simHover3.t3.y > terrainHeightAtHover + 0.7,
    `El vehículo 3D debe levitar sobre el terreno (y=${simHover3.t3.y}, terreno=${terrainHeightAtHover})`
  );

  // Montar con Tecla E
  sim3d.step({ dt: 1 / 60, heldKeys: new Set(['KeyE']), justPressedKeys: new Set(['KeyE']) });
  // Acelerar hacia adelante (+Z) y girar levemente para verificar cabeceo/balanceo y empuje dinámico
  for (let i = 0; i < 45; i++) {
    sim3d.step({
      dt: 1 / 60,
      heldKeys: new Set(['KeyW', 'KeyD']),
      justPressedKeys: new Set(),
      moveAxisX: 1,
      moveAxisY: -1,
    });
  }
  const simCrate3 = sim3d.objects.find((o) => o.id === crateObj3.id)!;
  assert.ok(simHover3.t3.z > 1.2, `El vehículo levitante debe avanzar al acelerar (z=${simHover3.t3.z})`);
  assert.ok(
    Math.abs(simHover3.t3.rx) > 0.5 && Math.abs(simHover3.t3.rz) > 0.5,
    `Debe inclinarse lateral y frontalmente (rx=${simHover3.t3.rx}, rz=${simHover3.t3.rz})`
  );
  assert.ok(
    simCrate3.t3.z > initialCrateZ + 0.1,
    `Debe empujar dinámicamente el obstáculo en su camino (antes=${initialCrateZ}, ahora=${simCrate3.t3.z})`
  );

  // B) Equivalente en 2D: levitación sobre suelo + montar con E + avanzar y empujar
  let doc2d = createEmptyForgeDocument('proj_hover_2d', '2d', 404);
  doc2d = { ...doc2d, customCards: [hoverCard] };
  const p2 = insertCapabilityNode(doc2d, getCapabilityDef('entity.player', doc2d)!, { position: { x: 80, y: 100 } });
  doc2d = p2.nextDoc;
  const t2 = insertCapabilityNode(doc2d, getCapabilityDef('entity.platform_ground', doc2d)!, { position: { x: 80, y: 260 } });
  doc2d = t2.nextDoc;
  const o2 = insertCapabilityNode(doc2d, getCapabilityDef('entity.enemy', doc2d)!, { position: { x: 80, y: 420 }, label: 'Caja2D' });
  doc2d = o2.nextDoc;
  const h2 = insertCapabilityNode(doc2d, getCapabilityDef(hoverCard.id, doc2d)!, { position: { x: 420, y: 220 } });
  doc2d = h2.nextDoc;

  const cRider2 = connectPortsExplicitly(doc2d, p2.node.id, 'actor', h2.node.id, 'rider_in');
  assert.equal(cRider2.ok, true);
  if (!cRider2.ok) return;
  doc2d = cRider2.nextDoc;

  const cTerr2 = connectPortsExplicitly(doc2d, t2.node.id, 'surface_out', h2.node.id, 'terrain_in');
  assert.equal(cTerr2.ok, true);
  if (!cTerr2.ok) return;
  doc2d = cTerr2.nextDoc;

  const cObj2 = connectPortsExplicitly(doc2d, o2.node.id, 'actor', h2.node.id, 'objects_in');
  assert.equal(cObj2.ok, true);
  if (!cObj2.ok) return;
  doc2d = cObj2.nextDoc;

  const proj2d = createBaseTestProject('2d');
  const plan2d = planForgeApplication(proj2d, doc2d);
  assert.equal(plan2d.valid, true, plan2d.errors.join(' | '));
  const applied2d = applyForgePlanTransactionally(proj2d, doc2d, plan2d);
  assert.equal(applied2d.ok, true);
  if (!applied2d.ok) return;
  const nextProj2d = applied2d.nextProject;
  const scene2d = nextProj2d.scenes[0];

  const hoverObj2 = scene2d.objects.find((o) => o.tags?.includes('hover_vehicle'));
  const crateObj2 = scene2d.objects.find((o) => o.tags?.includes('enemy'));
  const playerObj2 = scene2d.objects.find((o) => o.tags?.includes('player'));
  const groundObj2 = scene2d.objects.find((o) => o.tags?.includes('ground'));
  assert.ok(hoverObj2 && crateObj2 && playerObj2 && groundObj2);

  hoverObj2.transform.x = 300;
  hoverObj2.transform.y = groundObj2.transform.y - groundObj2.transform.height * 0.5 - 75;
  playerObj2.transform.x = 270;
  playerObj2.transform.y = hoverObj2.transform.y;
  crateObj2.transform.x = 345;
  crateObj2.transform.y = hoverObj2.transform.y;
  if (crateObj2.rigidbody) crateObj2.rigidbody.gravityScale = 0;
  const initialCrate2X = crateObj2.transform.x;

  const sim2d = createSimulationState(scene2d, nextProj2d.variables, { scripts: nextProj2d.scripts });
  const emptyIn2d: InputState = { left: false, right: false, up: false, down: false, jump: false };
  for (let i = 0; i < 20; i++) {
    stepSimulationFixed(sim2d, 1 / 60, emptyIn2d);
  }
  const simHover2 = sim2d.scene.objects.find((o) => o.id === hoverObj2.id)!;
  const floorTop2 = groundObj2.transform.y - groundObj2.transform.height * 0.5;
  assert.ok(simHover2.transform.y < floorTop2 - 18, `El hovercraft 2D debe mantenerse levitando sobre el suelo (y=${simHover2.transform.y}, suelo=${floorTop2})`);

  // Montar con KeyE y avanzar a la derecha
  stepSimulationFixed(sim2d, 1 / 60, { ...emptyIn2d, pressedKeys: ['KeyE'], justPressedKeys: ['KeyE'] });
  for (let i = 0; i < 25; i++) {
    stepSimulationFixed(sim2d, 1 / 60, { ...emptyIn2d, right: true, pressedKeys: ['KeyD'], axisX: 1 });
  }
  const simCrate2 = sim2d.scene.objects.find((o) => o.id === crateObj2.id)!;
  assert.ok(simHover2.transform.x > 335, `El vehículo levitante 2D debe avanzar hacia la derecha (x=${simHover2.transform.x})`);
  assert.ok(simCrate2.transform.x > initialCrate2X + 5, `El vehículo 2D debe empujar objetos en su trayectoria (antes=${initialCrate2X}, ahora=${simCrate2.transform.x})`);

  // C) Paridad en plantillas HTML5 2D y 3D
  const threeTplSrc = fs.readFileSync(path.resolve('src/export/html5/threeRuntimeTemplate.ts'), 'utf8');
  const twoTplSrc = fs.readFileSync(path.resolve('src/export/html5/runtimeTemplate.ts'), 'utf8');
  for (const sym of ['getLinkedObjects', 'getLinkedObject', 'getSurfaceHeight', 'is3D']) {
    assert.ok(threeTplSrc.includes(sym), `threeRuntimeTemplate debe incluir ${sym}`);
    assert.ok(twoTplSrc.includes(sym), `runtimeTemplate debe incluir ${sym}`);
  }
});

test('17. Menú contextual de cable detecta cadenas existentes, acompañantes sin duplicar y puente de 1 salto', () => {
  let doc = createEmptyForgeDocument('proj_wire_chain', '2d', 505);
  const playerIns = insertCapabilityNode(doc, getCapabilityDef('entity.player', doc)!, { position: { x: 80, y: 120 } });
  doc = playerIns.nextDoc;
  const enemyIns = insertCapabilityNode(doc, getCapabilityDef('entity.enemy', doc)!, { position: { x: 640, y: 120 } });
  doc = enemyIns.nextDoc;
  const patrolIns = insertCapabilityNode(doc, getCapabilityDef('move.patrol_chase', doc)!, { position: { x: 360, y: 240 } });
  doc = patrolIns.nextDoc;

  // Enemigo -> Patrulla IA -> Jugador
  const cEnemyPatrol = connectPortsExplicitly(doc, enemyIns.node.id, 'actor', patrolIns.node.id, 'actor_in');
  assert.equal(cEnemyPatrol.ok, true);
  if (!cEnemyPatrol.ok) return;
  doc = cEnemyPatrol.nextDoc;

  const cPatrolPlayer = connectPortsExplicitly(doc, patrolIns.node.id, 'target_in', playerIns.node.id, 'actor');
  // Fallback si la dirección es player.actor -> patrol.target_in
  if (cPatrolPlayer.ok) {
    doc = cPatrolPlayer.nextDoc;
  } else {
    const cPlayerPatrol = connectPortsExplicitly(doc, playerIns.node.id, 'actor', patrolIns.node.id, 'target_in');
    assert.equal(cPlayerPatrol.ok, true, cPlayerPatrol.ok ? '' : cPlayerPatrol.reason);
    if (!cPlayerPatrol.ok) return;
    doc = cPlayerPatrol.nextDoc;
  }

  // 1) Consultar menú contextual al sacar cable desde Jugador.damage_in ("Recibir daño")
  const menu = buildWireContextMenuData(doc, playerIns.node.id, 'damage_in');
  assert.ok(menu, 'Debe construir menú contextual desde damage_in');

  // Debe existir puente de 1 salto directo hacia Enemigo sin crear otro Jugador
  const bridgeToEnemy = menu.existingTargets.find(
    (ex) => ex.nodeId === enemyIns.node.id && ex.matchType === 'bridge' && ex.bridge?.viaCapId === 'combat.contact_damage'
  );
  assert.ok(bridgeToEnemy && bridgeToEnemy.bridge, 'Debe proponer puente de 1 salto hacia Enemigo vía Daño por contacto');

  // Debe recomendar Daño por contacto enlazado automáticamente al Enemigo existente
  const bindContactOpt = menu.recommendedOptions.find(
    (opt) => opt.cap.id === 'combat.contact_damage' && opt.companionBind?.existingNodeId === enemyIns.node.id
  );
  assert.ok(bindContactOpt && bindContactOpt.companionBind, 'Debe recomendar combat.contact_damage enlazado al Enemigo existente');

  // Debe ofrecer la alternativa explícita de crear un nuevo Enemigo (no singleton) sin duplicar Jugador
  const spawnEnemyContactOpt = [...menu.recommendedOptions, ...menu.compatibleOptions].find(
    (opt) => opt.cap.id === 'combat.contact_damage' && opt.companionSpawn?.capId === 'entity.enemy'
  );
  assert.ok(spawnEnemyContactOpt, 'Debe ofrecer alternativa explícita + Nuevo Enemigo para combat.contact_damage');
  assert.equal(
    [...menu.recommendedOptions, ...menu.compatibleOptions, ...menu.redundantOptions].some(
      (opt) => opt.cap.id === 'entity.player'
    ),
    false,
    'No debe duplicar singleton entity.player'
  );

  // 2) Al elegir companionBind, se crea la cadena Enemigo -> Daño por contacto -> Jugador con 1 solo Enemigo
  const spawnedChain = spawnAndConnectFromWireMenu(
    doc,
    playerIns.node.id,
    'damage_in',
    bindContactOpt.cap.id,
    bindContactOpt.targetPort.id,
    { x: 360, y: 80 },
    { bind: bindContactOpt.companionBind }
  );
  assert.equal(spawnedChain.ok, true, spawnedChain.ok ? '' : spawnedChain.reason);
  if (!spawnedChain.ok) return;

  assert.equal(
    spawnedChain.nextDoc.nodes.filter((n) => n.definitionId === 'entity.enemy').length,
    1,
    'No debe duplicar Enemigo al usar companionBind'
  );
  assert.ok(
    spawnedChain.nextDoc.connections.some(
      (c) => c.from.nodeId === enemyIns.node.id && c.to.nodeId === spawnedChain.newNodeId
    ),
    'Enemigo debe conectarse a la nueva tarjeta Daño por contacto'
  );
  assert.ok(
    spawnedChain.nextDoc.connections.some(
      (c) => c.from.nodeId === spawnedChain.newNodeId && c.to.nodeId === playerIns.node.id
    ),
    'Daño por contacto debe conectarse a Jugador.damage_in'
  );

  // 3) Cuando Enemigo ya tiene Daño por contacto sin conectar aún al Jugador, las sugerencias existentes muestran ownerLabel
  const docEnemyWithContact: ForgeDocument = {
    ...spawnedChain.nextDoc,
    connections: spawnedChain.nextDoc.connections.filter(
      (c) => !(c.from.nodeId === spawnedChain.newNodeId && c.to.nodeId === playerIns.node.id)
    ),
  };
  const menuOwnedExisting = buildWireContextMenuData(docEnemyWithContact, playerIns.node.id, 'damage_in');
  assert.ok(menuOwnedExisting);
  const ownedContactTarget = menuOwnedExisting.existingTargets.find(
    (ex) => ex.nodeId === spawnedChain.newNodeId && ex.matchType !== 'bridge'
  );
  assert.ok(ownedContactTarget, 'Debe listar la tarjeta combat.contact_damage existente');
  assert.equal(ownedContactTarget.ownerLabel, enemyIns.node.label, 'Debe atribuir ownerLabel al Enemigo');

  // 4) En un documento sin Daño por contacto previo, bridgeExistingNodesFromWireMenu tiende la cadena completa
  const bridged = bridgeExistingNodesFromWireMenu(
    doc,
    playerIns.node.id,
    'damage_in',
    bridgeToEnemy.nodeId,
    bridgeToEnemy.port.id,
    bridgeToEnemy.bridge,
    { x: 360, y: 120 }
  );
  assert.equal(bridged.ok, true, bridged.ok ? '' : bridged.reason);
  if (!bridged.ok) return;
  assert.equal(
    bridged.nextDoc.nodes.filter((n) => n.definitionId === 'entity.enemy').length,
    1,
    'Puente de 1 salto debe reutilizar el Enemigo existente'
  );
  assert.ok(
    bridged.nextDoc.connections.some(
      (c) => c.from.nodeId === enemyIns.node.id && c.to.nodeId === bridged.bridgeNodeId
    ) &&
      bridged.nextDoc.connections.some(
        (c) => c.from.nodeId === bridged.bridgeNodeId && c.to.nodeId === playerIns.node.id
      ),
    'bridgeExistingNodesFromWireMenu debe enlazar Enemigo -> puente -> Jugador'
  );
});



