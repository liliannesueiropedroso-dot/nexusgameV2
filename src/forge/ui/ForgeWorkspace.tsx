import React, { useCallback, useMemo, useRef, useState } from 'react';
import { triggerBlobDownload } from '../../export/zipExporter';
import type { NexusProject } from '../../project/models/project';
import { createId } from '../../utils/id';
import {
  applyForgePlanTransactionally,
  detectExternalDivergences,
  planForgeApplication,
  resolveExternalDivergenceInForge,
} from '../compiler/compileToNexus';
import {
  connectPortsExplicitly,
  insertCapabilityNode,
  removeNodeFromDocument,
} from '../graph/graphOperations';
import {
  bridgeExistingNodesFromWireMenu,
  spawnAndConnectFromWireMenu,
} from '../graph/contextWireMenu';
import { sanitizeSeed } from '../model/forgeSchema';
import type {
  ClassicalBotProfile,
  ForgeCapabilityDef,
  ForgeCompositeDef,
  ForgeCustomCardDef,
  ForgeDiagnostic,
  ForgeDocument,
  ForgeExternalDivergence,
  ForgeSimulationSessionResult,
  ForgeVariantRecord,
} from '../model/forgeTypes';
import { ensureProjectForgeDocument, exportForgePackageJson, importForgePackageJson } from '../persistence/forgePackage';
import { importSceneObjectsToForge } from '../persistence/sceneSync';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { BUILTIN_COMPOSITES, instantiateCompositeIntoDocument } from '../registry/compoundBlocks';
import { loadPersonalCustomCards, savePersonalCustomCards } from '../registry/customCardRuntime';
import {
  runClassicalBotEvaluation,
  runForgeVerificationSuite,
} from '../simulation/classicalBots';
import {
  describeForgeRuntimeHonesty,
  getHeadlessSessionSnapshotSummary,
  startHeadlessForgeSimulation,
  stepHeadlessForgeSession,
  type HeadlessForgeSession,
} from '../simulation/headlessRunner';
import {
  solveDependenciesAndAutoWire,
  type AmbiguousPortChoice,
  type AutoWireStepExplanation,
} from '../solver/dependencySolver';
import {
  generateVariationFamily,
  mergeVariantNodesIntoDocument,
} from '../solver/variationEngine';
import { evaluateForgeValidation } from '../validation/forgeValidator';
import { ForgeBottomTray } from './ForgeBottomTray';
import { ForgeCenterCanvas, type ForgeCenterTab } from './ForgeCenterCanvas';
import { ForgeCustomCardModal } from './ForgeCustomCardModal';
import { ForgeDiffApplyModal } from './ForgeDiffApplyModal';
import { ForgeInspectorPanel } from './ForgeInspectorPanel';
import { ForgeLibraryPanel } from './ForgeLibraryPanel';
import { ForgeTopBar } from './ForgeTopBar';

interface ForgeWorkspaceProps {
  project: NexusProject;
  onCommitProject: (nextProject: NexusProject) => void;
  onOpenRealPreview?: (nextProject: NexusProject) => void;
  onOpenVehicleBuilderForNode?: (nodeId: string) => void;
  onOpenAnimFsmForNode?: (nodeId: string) => void;
  onBackToScene: () => void;
  onOpenNativeMechanics: () => void;
  onNotify: (type: 'info' | 'success' | 'error', text: string) => void;
}

export const ForgeWorkspace: React.FC<ForgeWorkspaceProps> = ({
  project,
  onCommitProject,
  onOpenRealPreview,
  onOpenVehicleBuilderForNode,
  onOpenAnimFsmForNode,
  onBackToScene,
  onOpenNativeMechanics,
  onNotify,
}) => {
  const { doc: baseDoc, readOnlyPreserved, notice } = useMemo(() => {
    const res = ensureProjectForgeDocument(project);
    // Fusionar tarjetas personalizadas personales guardadas localmente si no existen ya en el documento
    const personal = loadPersonalCustomCards();
    const existingIds = new Set(res.doc.customCards.map((c) => c.id));
    const mergedCards = [...res.doc.customCards];
    for (const pc of personal) {
      if (!existingIds.has(pc.id)) mergedCards.push(pc);
    }
    return {
      ...res,
      doc: mergedCards.length !== res.doc.customCards.length ? { ...res.doc, customCards: mergedCards } : res.doc,
    };
  }, [project]);

  const [centerTab, setCenterTab] = useState<ForgeCenterTab>('sistemas');
  const [rightTab, setRightTab] = useState<'cards' | 'inspector'>('cards');
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const selectedNodeId = selectedNodeIds.length > 0 ? selectedNodeIds[selectedNodeIds.length - 1] : null;
  const setSelectedNodeId = useCallback((id: string | null) => {
    setSelectedNodeIds(id ? [id] : []);
  }, []);
  const handleToggleNodeSelection = useCallback((id: string) => {
    setSelectedNodeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);
  const [autoWireExplanations, setAutoWireExplanations] = useState<AutoWireStepExplanation[]>([]);
  const [ambiguities, setAmbiguities] = useState<AmbiguousPortChoice[]>([]);
  const [isCustomCardModalOpen, setIsCustomCardModalOpen] = useState(false);
  const [editingCustomCardId, setEditingCustomCardId] = useState<string | null>(null);
  const [isApplyDiffOpen, setIsApplyDiffOpen] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isGeneratingVariations, setIsGeneratingVariations] = useState(false);
  const cancelVarRef = useRef(false);

  const [lastSimSuite, setLastSimSuite] = useState<ForgeSimulationSessionResult | null>(null);
  const simSessionRef = useRef<HeadlessForgeSession | null>(null);
  const [simTickStamp, setSimTickStamp] = useState(0);

  const importFileRef = useRef<HTMLInputElement | null>(null);

  const commitDoc = useCallback(
    (updater: (prev: ForgeDocument) => ForgeDocument) => {
      if (readOnlyPreserved) {
        onNotify('error', notice ?? 'Documento Forge de versión desconocida en modo solo lectura.');
        return;
      }
      const nextDoc = updater(baseDoc);
      onCommitProject({
        ...project,
        forge: nextDoc,
      });
    },
    [baseDoc, onCommitProject, project, readOnlyPreserved, notice, onNotify]
  );

  const activeScene = useMemo(
    () => project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0],
    [project]
  );

  const divergences = useMemo(
    () => (activeScene ? detectExternalDivergences(project, baseDoc, activeScene) : []),
    [project, baseDoc, activeScene]
  );

  const validation = useMemo(
    () => evaluateForgeValidation(baseDoc, project, lastSimSuite),
    [baseDoc, project, lastSimSuite]
  );

  const pendingPlan = useMemo(
    () => (isApplyDiffOpen || baseDoc.nodes.length > 0 ? planForgeApplication(project, baseDoc) : null),
    [isApplyDiffOpen, project, baseDoc]
  );

  const simHonesty = useMemo(() => describeForgeRuntimeHonesty(baseDoc), [baseDoc]);

  const simSummary = useMemo(() => {
    void simTickStamp;
    if (!simSessionRef.current) {
      return {
        active: false,
        tick: 0,
        timeSec: 0,
        outcome: 'sin iniciar',
        variables: {},
        runtimeLabel: simHonesty.runtimeLabel,
        honestyBanner: simHonesty.honestyBanner,
      };
    }
    const snap = getHeadlessSessionSnapshotSummary(simSessionRef.current);
    return {
      active: true,
      tick: snap.tick,
      timeSec: snap.timeSec,
      outcome: snap.outcome,
      variables: snap.variables,
      runtimeLabel: simHonesty.runtimeLabel,
      honestyBanner: simHonesty.honestyBanner,
    };
  }, [simHonesty, simTickStamp]);

  const handleInsertCapability = useCallback(
    (cap: ForgeCapabilityDef, position?: { x: number; y: number }) => {
      let insertedId = '';
      commitDoc((prev) => {
        const res = insertCapabilityNode(prev, cap, position ? { position } : undefined);
        insertedId = res.node.id;
        return res.nextDoc;
      });
      if (insertedId) setSelectedNodeId(insertedId);
      setCenterTab((prevTab) => (prevTab === 'guiada' || prevTab === 'reglas' ? 'sistemas' : prevTab));
    },
    [commitDoc, setSelectedNodeId]
  );

  const handleInsertComposite = useCallback(
    (comp: ForgeCompositeDef, position?: { x: number; y: number }) => {
      let createdIds: string[] = [];
      commitDoc((prev) => {
        const targetPos =
          position ??
          (() => {
            const nextY =
              prev.nodes.length === 0
                ? 60
                : Math.max(...prev.nodes.map((n) => n.position.y)) + 165;
            return { x: 60, y: nextY };
          })();
        const res = instantiateCompositeIntoDocument(prev, comp, targetPos);
        createdIds = res.insertedNodeIds;
        return res.nextDoc;
      });
      if (createdIds[0]) setSelectedNodeIds(createdIds);
      setCenterTab('sistemas');
      onNotify('success', `Bloque "${comp.name}" añadido al lienzo.`);
    },
    [commitDoc, onNotify]
  );

  const handleDropCardAt = useCallback(
    (kind: 'capability' | 'composite', id: string, pos: { x: number; y: number }) => {
      if (kind === 'capability') {
        const cap = getCapabilityDef(id, baseDoc);
        if (cap) handleInsertCapability(cap, pos);
      } else {
        const comp =
          BUILTIN_COMPOSITES.find((c) => c.id === id) ??
          baseDoc.userComposites.find((c) => c.id === id);
        if (comp) handleInsertComposite(comp, pos);
      }
    },
    [baseDoc, handleInsertCapability, handleInsertComposite]
  );

  const applyQuickFixToDoc = useCallback((prev: ForgeDocument, diag: ForgeDiagnostic): ForgeDocument => {
    if (!diag.quickFix) return prev;
    const existingNodeIds = new Set(prev.nodes.map((n) => n.id));
    const existingConnIds = new Set(prev.connections.map((c) => c.id));
    const existingGoalIds = new Set(prev.goals.map((g) => g.id));

    const addNodes = (diag.quickFix.addNodes ?? []).filter((n) => !existingNodeIds.has(n.id));
    const removeSet = new Set(diag.quickFix.removeConnectionIds ?? []);
    const addConns = (diag.quickFix.addConnections ?? []).filter((c) => !existingConnIds.has(c.id));
    const addGoals = (diag.quickFix.addGoals ?? []).filter((g) => !existingGoalIds.has(g.id));

    return {
      ...prev,
      nodes: [...prev.nodes, ...addNodes],
      connections: [...prev.connections.filter((c) => !removeSet.has(c.id)), ...addConns],
      goals: [...prev.goals, ...addGoals],
    };
  }, []);

  const handleApplyQuickFix = useCallback(
    (diag: ForgeDiagnostic) => {
      if (!diag.quickFix) return;
      commitDoc((prev) => applyQuickFixToDoc(prev, diag));
      onNotify('success', `Corrección aplicada: ${diag.quickFix.label}`);
    },
    [applyQuickFixToDoc, commitDoc, onNotify]
  );

  const handleAutoWireAndFix = useCallback(() => {
    const res = solveDependenciesAndAutoWire(baseDoc, { allowInsertMissingDependencies: true });
    const postWireValidation = evaluateForgeValidation(res.nextDoc, project, lastSimSuite);
    const fixableDiags = postWireValidation.diagnostics.filter((d) => Boolean(d.quickFix));

    let finalDoc = res.nextDoc;
    for (const diag of fixableDiags) {
      finalDoc = applyQuickFixToDoc(finalDoc, diag);
    }

    commitDoc(() => finalDoc);
    setAutoWireExplanations(res.addedConnections);
    setAmbiguities(res.ambiguities);

    if (
      res.addedConnections.length === 0 &&
      fixableDiags.length === 0 &&
      res.ambiguities.length === 0
    ) {
      onNotify('info', 'El grafo ya está conectado y validado.');
    } else {
      onNotify(
        res.ambiguities.length > 0 ? 'info' : 'success',
        `Auto-corregido: ${res.addedConnections.length} cable(s) y ${fixableDiags.length} ajuste(s) aplicados${
          res.ambiguities.length > 0 ? ` · ${res.ambiguities.length} elección(es) pendientes` : ''
        }.`
      );
    }
  }, [applyQuickFixToDoc, baseDoc, commitDoc, lastSimSuite, onNotify, project]);

  const handleImportScene = useCallback(() => {
    if (!activeScene) {
      onNotify('error', 'No hay escena activa para importar.');
      return;
    }
    const { nextDoc, importedCount } = importSceneObjectsToForge(activeScene, baseDoc);
    if (importedCount === 0) {
      onNotify('info', 'Todos los objetos compatibles de la escena ya están en el lienzo Forge.');
      return;
    }
    commitDoc(() => nextDoc);
    setCenterTab('sistemas');
    onNotify('success', `${importedCount} objeto(s) reales importados desde "${activeScene.name}".`);
  }, [activeScene, baseDoc, commitDoc, onNotify]);

  const handlePlayRealPreview = useCallback(() => {
    if (baseDoc.nodes.length === 0) {
      if (onOpenRealPreview) {
        onOpenRealPreview(project);
      } else {
        onNotify('info', 'Añade tarjetas al lienzo o importa la escena antes de probar.');
      }
      return;
    }
    const plan = planForgeApplication(project, baseDoc);
    if (!plan.valid) {
      setIsApplyDiffOpen(true);
      onNotify('error', `Corrige antes de ejecutar: ${plan.errors.join(' ')}`);
      return;
    }
    const applied = applyForgePlanTransactionally(project, baseDoc, plan);
    if (!applied.ok) {
      onNotify('error', applied.error);
      return;
    }
    if (onOpenRealPreview) {
      onOpenRealPreview(applied.nextProject);
    } else {
      onCommitProject(applied.nextProject);
    }
  }, [baseDoc, onCommitProject, onNotify, onOpenRealPreview, project]);

  const handleRunSimulation = useCallback(() => {
    setIsSimulating(true);
    try {
      const suite = runForgeVerificationSuite(project, baseDoc);
      setLastSimSuite(suite);
      const started = startHeadlessForgeSimulation(project, baseDoc);
      if (started.ok) {
        simSessionRef.current = started.session;
        setSimTickStamp((x) => x + 1);
      }
      setCenterTab('ejecucion');
      if (suite.startedClean) {
        onNotify('success', `Simulación completada sobre ${suite.runtimeLabel}.`);
      } else {
        onNotify('error', suite.error ?? 'Error al iniciar simulación.');
      }
    } finally {
      setIsSimulating(false);
    }
  }, [baseDoc, onNotify, project]);

  const handleGenerateBatch = useCallback(() => {
    cancelVarRef.current = false;
    setIsGeneratingVariations(true);
    try {
      const batch = generateVariationFamily(
        baseDoc,
        baseDoc.seed + baseDoc.variants.length * 997,
        {
          batchSize: 4,
          maxTimeMs: 120,
          isCancelled: () => cancelVarRef.current,
        }
      );
      commitDoc((prev) => ({
        ...prev,
        variants: [...batch.variants, ...prev.variants].slice(0, 20),
        historyLog: [
          {
            id: createId('fhist'),
            timestamp: Date.now(),
            summary: `Generado lote de ${batch.variants.length} variaciones reproducibles (${batch.cacheHits} caché).`,
            kind: 'variation',
          },
          ...prev.historyLog.slice(0, 49),
        ],
      }));
      setCenterTab('ejecucion');
      onNotify('success', `${batch.variants.length} variaciones generadas respetando nodos bloqueados.`);
    } finally {
      setIsGeneratingVariations(false);
    }
  }, [baseDoc, commitDoc, onNotify]);

  const handleSaveCustomCard = useCallback(
    (card: ForgeCustomCardDef, alsoInsert: boolean) => {
      // Guardar en librería personal localStorage + ForgeDocument actual
      const personal = loadPersonalCustomCards().filter((c) => c.id !== card.id);
      savePersonalCustomCards([card, ...personal]);

      let nextInsertedId = '';
      commitDoc((prev) => {
        const updatedCards = [card, ...prev.customCards.filter((c) => c.id !== card.id)];
        let nextDoc: ForgeDocument = {
          ...prev,
          customCards: updatedCards,
          historyLog: [
            {
              id: createId('fhist'),
              timestamp: Date.now(),
              summary: `Guardada tarjeta con código "${card.name}".`,
              kind: 'edit',
            },
            ...prev.historyLog.slice(0, 49),
          ],
        };
        if (alsoInsert) {
          const cap = getCapabilityDef(card.id, nextDoc);
          if (cap) {
            const ins = insertCapabilityNode(nextDoc, cap);
            nextDoc = ins.nextDoc;
            nextInsertedId = ins.node.id;
          }
        }
        return nextDoc;
      });

      if (nextInsertedId) {
        setSelectedNodeId(nextInsertedId);
        setCenterTab('sistemas');
      }
      setIsCustomCardModalOpen(false);
      setEditingCustomCardId(null);
      onNotify('success', `Tarjeta "${card.name}" añadida al catálogo Forge.`);
    },
    [commitDoc, onNotify]
  );

  const selectedNode = baseDoc.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const editingCard = editingCustomCardId
    ? baseDoc.customCards.find((c) => c.id === editingCustomCardId) ?? null
    : null;

  const currentTraces = useMemo(() => {
    void simTickStamp;
    if (simSessionRef.current) return simSessionRef.current.traces;
    return lastSimSuite?.traces ?? [];
  }, [lastSimSuite, simTickStamp]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#141418] text-zinc-100">
      <ForgeTopBar
        doc={baseDoc}
        validation={validation}
        divergences={divergences}
        hasPendingDiffCount={pendingPlan?.diff.length ?? 0}
        isSimulating={isSimulating}
        onChangeDimension={(dimension) => commitDoc((prev) => ({ ...prev, dimension }))}
        onChangeSeed={(seed) => commitDoc((prev) => ({ ...prev, seed: sanitizeSeed(seed) }))}
        onImportScene={handleImportScene}
        onAutoWire={handleAutoWireAndFix}
        onValidate={() => {
          onNotify(
            validation.errorCount > 0 ? 'error' : 'success',
            `${validation.highestReliableClaim} (${validation.errorCount} errores, ${validation.warningCount} avisos).`
          );
        }}
        onGenerateVariations={handleGenerateBatch}
        onRunSimulation={handleRunSimulation}
        onPlayRealPreview={handlePlayRealPreview}
        onOpenApplyDiff={() => setIsApplyDiffOpen(true)}
        onExportPackage={() => {
          const jsonText = exportForgePackageJson(baseDoc, true);
          const blob = new Blob([jsonText], { type: 'application/json' });
          triggerBlobDownload(blob, `${project.name.replace(/\s+/g, '_')}.forge.json`);
          onNotify('success', 'Paquete .forge.json exportado offline.');
        }}
        onImportPackage={() => importFileRef.current?.click()}
        onBackToScene={onBackToScene}
      />

      {readOnlyPreserved && notice && (
        <div className="border-b border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs text-amber-200">
          {notice}
        </div>
      )}

      {/* Cuerpo Blueprint de 2 columnas: Lienzo amplio a la izquierda | Tarjetas y Propiedades a la derecha */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ForgeCenterCanvas
          doc={baseDoc}
          validation={validation}
          activeTab={centerTab}
          onChangeTab={setCenterTab}
          selectedNodeId={selectedNodeId}
          selectedNodeIds={selectedNodeIds}
          onSelectNode={setSelectedNodeId}
          onSelectNodes={setSelectedNodeIds}
          onToggleNodeSelection={handleToggleNodeSelection}
          onEditNodeProperties={(nodeId) => {
            setSelectedNodeId(nodeId);
            setRightTab('inspector');
          }}
          onRemoveNode={(nodeId) => {
            commitDoc((prev) => removeNodeFromDocument(prev, nodeId));
            setSelectedNodeIds((prev) => prev.filter((id) => id !== nodeId));
            if (selectedNodeId === nodeId) {
              setRightTab('cards');
            }
          }}
          onUpdateDocument={commitDoc}
          onConnectPorts={(fromNodeId, fromPortId, toNodeId, toPortId) => {
            const res = connectPortsExplicitly(baseDoc, fromNodeId, fromPortId, toNodeId, toPortId, 'user');
            if (!res.ok) {
              onNotify('error', res.reason);
              return;
            }
            commitDoc(() => res.nextDoc);
          }}
          onRemoveConnection={(connectionId) =>
            commitDoc((prev) => ({
              ...prev,
              connections: prev.connections.filter((c) => c.id !== connectionId),
            }))
          }
          onInsertComposite={(comp) => handleInsertComposite(comp)}
          onInsertCapabilityById={(capId) => {
            const cap = getCapabilityDef(capId, baseDoc);
            if (cap) handleInsertCapability(cap);
          }}
          onDropCardAt={handleDropCardAt}
          onSpawnAndConnectFromPin={(
            originNodeId,
            originPortId,
            capId,
            targetPortId,
            dropCanvasPos,
            companion
          ) => {
            const res = spawnAndConnectFromWireMenu(
              baseDoc,
              originNodeId,
              originPortId,
              capId,
              targetPortId,
              dropCanvasPos,
              companion
            );
            if (!res.ok) {
              onNotify('error', res.reason);
              return;
            }
            commitDoc(() => res.nextDoc);
            setSelectedNodeId(res.newNodeId);
            setCenterTab('sistemas');
            onNotify('success', res.summary);
          }}
          onBridgeExistingFromPin={(
            originNodeId,
            originPortId,
            targetNodeId,
            targetPortId,
            bridge,
            dropCanvasPos
          ) => {
            const res = bridgeExistingNodesFromWireMenu(
              baseDoc,
              originNodeId,
              originPortId,
              targetNodeId,
              targetPortId,
              bridge,
              dropCanvasPos
            );
            if (!res.ok) {
              onNotify('error', res.reason);
              return;
            }
            commitDoc(() => res.nextDoc);
            setSelectedNodeId(res.bridgeNodeId);
            setCenterTab('sistemas');
            onNotify('success', res.summary);
          }}
          onAutoWireAndFix={handleAutoWireAndFix}
          onApplyQuickFix={handleApplyQuickFix}
          onOpenCustomCardBuilder={() => {
            setEditingCustomCardId(null);
            setIsCustomCardModalOpen(true);
          }}
          onOpenNativeMechanics={onOpenNativeMechanics}
          autoWireExplanations={autoWireExplanations}
          simSessionSummary={simSummary}
          lastSimSuite={lastSimSuite}
          onStartOrResetSim={() => {
            const started = startHeadlessForgeSimulation(project, baseDoc);
            if (!started.ok) {
              onNotify('error', started.error);
              return;
            }
            simSessionRef.current = started.session;
            setSimTickStamp((x) => x + 1);
          }}
          onStepSim={(steps, hint) => {
            if (!simSessionRef.current) {
              const started = startHeadlessForgeSimulation(project, baseDoc);
              if (!started.ok) {
                onNotify('error', started.error);
                return;
              }
              simSessionRef.current = started.session;
            }
            for (let i = 0; i < steps; i++) {
              stepHeadlessForgeSession(simSessionRef.current, baseDoc, hint);
            }
            setSimTickStamp((x) => x + 1);
          }}
          onRunBotProfile={(profile: ClassicalBotProfile) => {
            const report = runClassicalBotEvaluation(project, baseDoc, profile);
            setLastSimSuite((prev) => ({
              mode: baseDoc.dimension === '3d' ? '3d' : '2d',
              runtimeLabel: simHonesty.runtimeLabel,
              honestyBanner: simHonesty.honestyBanner,
              startedClean: report.startedClean,
              ticksRun: report.ticksSimulated,
              finalVariables: {},
              traces: report.traces,
              botReports: [
                report,
                ...(prev?.botReports ?? []).filter((b) => b.profile !== profile),
              ],
            }));
          }}
          onGenerateBatchVariations={handleGenerateBatch}
          onStopVariations={() => {
            cancelVarRef.current = true;
          }}
          isGeneratingVariations={isGeneratingVariations}
          onApplyVariant={(variant: ForgeVariantRecord) => {
            commitDoc((prev) => ({
              ...prev,
              seed: variant.seed,
              nodes: structuredClone(variant.snapshot.nodes),
              connections: structuredClone(variant.snapshot.connections),
              groups: structuredClone(variant.snapshot.groups),
              goals: structuredClone(variant.snapshot.goals),
              activeVariantId: variant.id,
              historyLog: [
                {
                  id: createId('fhist'),
                  timestamp: Date.now(),
                  summary: `Adoptada ${variant.label} (semilla ${variant.seed}).`,
                  kind: 'variation',
                },
                ...prev.historyLog.slice(0, 49),
              ],
            }));
            onNotify('success', `Variante ${variant.label} cargada en el lienzo.`);
          }}
          onMergeVariantNodes={(variant, nodeIds) => {
            const merged = mergeVariantNodesIntoDocument(baseDoc, variant, nodeIds);
            commitDoc(() => merged.nextDoc);
            onNotify(
              'success',
              `Fusionados ${merged.mergedCount} nodos (${merged.skippedLockedCount} bloqueados protegidos).`
            );
          }}
        />

        {/* Barra lateral derecha unificada: Tarjetas por color/tipo o Propiedades de la tarjeta */}
        <aside
          aria-label="Panel lateral derecho de tarjetas y propiedades Forge"
          className="flex w-84 shrink-0 flex-col border-l border-[#262936] bg-[#161822]"
        >
          <div className="flex items-center gap-1 border-b border-[#262936] bg-[#13151d] p-1.5">
            <button
              type="button"
              onClick={() => setRightTab('cards')}
              className={`flex-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                rightTab === 'cards'
                  ? 'bg-[#262a3a] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Tarjetas
            </button>
            <button
              type="button"
              onClick={() => setRightTab('inspector')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                rightTab === 'inspector'
                  ? 'bg-[#262a3a] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <span>Propiedades</span>
              {(ambiguities.length > 0 || divergences.length > 0) && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              )}
            </button>
          </div>

          {rightTab === 'cards' ? (
            <ForgeLibraryPanel
              doc={baseDoc}
              selectedNodeId={selectedNodeId}
              onInsertCapability={(cap) => handleInsertCapability(cap)}
              onInsertComposite={(comp) => handleInsertComposite(comp)}
              onToggleFavorite={(cardId) =>
                commitDoc((prev) => ({
                  ...prev,
                  favoriteCardIds: prev.favoriteCardIds.includes(cardId)
                    ? prev.favoriteCardIds.filter((x) => x !== cardId)
                    : [...prev.favoriteCardIds, cardId],
                }))
              }
              onOpenCustomCardBuilder={(editingId) => {
                setEditingCustomCardId(editingId ?? null);
                setIsCustomCardModalOpen(true);
              }}
            />
          ) : (
            <ForgeInspectorPanel
              project={project}
              doc={baseDoc}
              selectedNode={selectedNode}
              ambiguities={ambiguities}
              divergences={divergences}
              onBackToPalette={() => setRightTab('cards')}
              onEditCustomCard={(cardId) => {
                setEditingCustomCardId(cardId);
                setIsCustomCardModalOpen(true);
              }}
              onOpenVehicleBuilder={onOpenVehicleBuilderForNode}
              onOpenAnimFsm={onOpenAnimFsmForNode}
              onOpenNativeMechanics={onOpenNativeMechanics}
              onUpdateNode={(nodeId, updater) =>
                commitDoc((prev) => ({
                  ...prev,
                  nodes: prev.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
                }))
              }
              onRemoveNode={(nodeId) => {
                commitDoc((prev) => removeNodeFromDocument(prev, nodeId));
                if (selectedNodeId === nodeId) {
                  setSelectedNodeId(null);
                  setRightTab('cards');
                }
              }}
              onResolveAmbiguity={(fromNodeId, fromPortId, toNodeId, toPortId) => {
                const res = connectPortsExplicitly(baseDoc, fromNodeId, fromPortId, toNodeId, toPortId, 'user');
                if (!res.ok) {
                  onNotify('error', res.reason);
                  return;
                }
                commitDoc(() => res.nextDoc);
                setAmbiguities((prev) => prev.filter((a) => a.nodeId !== fromNodeId && a.nodeId !== toNodeId));
              }}
              onResolveDivergence={(div: ForgeExternalDivergence, action: 'adopt' | 'unlink') => {
                commitDoc((prev) => resolveExternalDivergenceInForge(project, prev, div, action));
                onNotify(
                  'info',
                  action === 'adopt'
                    ? `Cambios de "${div.name}" adoptados desde Escena hacia Forge.`
                    : `"${div.name}" desvinculado para mantener su edición manual.`
                );
              }}
            />
          )}
        </aside>
      </div>

      <ForgeBottomTray
        validation={validation}
        traces={currentTraces}
        onApplyQuickFix={handleApplyQuickFix}
        onAutoFixAll={handleAutoWireAndFix}
        onJumpToNodeFromTrace={(nodeId) => {
          if (!nodeId) return;
          setSelectedNodeId(nodeId);
          setCenterTab('sistemas');
        }}
      />

      {/* Input oculto para importar paquete .forge.json */}
      <input
        ref={importFileRef}
        type="file"
        accept=".json,.forge.json"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const text = await file.text();
          const imported = importForgePackageJson(text, baseDoc);
          if (!imported.ok) {
            onNotify('error', imported.errors.join(' '));
            return;
          }
          const personal = loadPersonalCustomCards();
          const mergedPersonal = [...personal];
          for (const card of imported.pkg.customCards) {
            if (!mergedPersonal.some((c) => c.id === card.id)) mergedPersonal.push(card);
          }
          savePersonalCustomCards(mergedPersonal);

          commitDoc((prev) => {
            if (imported.pkg.document) {
              return {
                ...imported.pkg.document,
                projectId: prev.projectId,
                customCards: [
                  ...prev.customCards.filter(
                    (c) => !imported.pkg.customCards.some((ic) => ic.id === c.id)
                  ),
                  ...imported.pkg.customCards,
                ],
                userComposites: [
                  ...prev.userComposites.filter(
                    (c) => !imported.pkg.composites.some((ic) => ic.id === c.id)
                  ),
                  ...imported.pkg.composites,
                ],
              };
            }
            return {
              ...prev,
              customCards: [
                ...prev.customCards.filter(
                  (c) => !imported.pkg.customCards.some((ic) => ic.id === c.id)
                ),
                ...imported.pkg.customCards,
              ],
              userComposites: [
                ...prev.userComposites.filter(
                  (c) => !imported.pkg.composites.some((ic) => ic.id === c.id)
                ),
                ...imported.pkg.composites,
              ],
            };
          });
          onNotify(
            'success',
            `Paquete Forge importado (${imported.pkg.customCards.length} tarjetas, ${imported.pkg.composites.length} compuestos).`
          );
        }}
      />

      {/* Modal crear / editar tarjeta con código */}
      <ForgeCustomCardModal
        open={isCustomCardModalOpen}
        editingCard={editingCard}
        onClose={() => {
          setIsCustomCardModalOpen(false);
          setEditingCustomCardId(null);
        }}
        onSaveCard={handleSaveCustomCard}
      />

      {/* Modal Diff transaccional antes de aplicar al proyecto nativo */}
      <ForgeDiffApplyModal
        open={isApplyDiffOpen}
        plan={pendingPlan}
        onClose={() => setIsApplyDiffOpen(false)}
        onConfirmApply={(conflictResolution) => {
          const plan = planForgeApplication(project, baseDoc, { conflictResolution });
          const applied = applyForgePlanTransactionally(project, baseDoc, plan);
          if (!applied.ok) {
            onNotify('error', applied.error);
            return;
          }
          onCommitProject(applied.nextProject);
          setIsApplyDiffOpen(false);
          onNotify(
            'success',
            `Compilado a proyecto NEXUS nativo (${plan.diff.length} cambios). Ya puedes editarlo en Escena o probarlo.`
          );
        }}
      />
    </div>
  );
};
