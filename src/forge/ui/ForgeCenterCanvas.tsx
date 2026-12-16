import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  ChevronRight,
  Code2,
  Compass,
  FolderOpen,
  GitCompare,
  Hand,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  StepForward,
  Target,
  Trash2,
  Ungroup,
  Unlock,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatRuleNaturalSentence } from '../../engine/mechanics/mechanicsSchema';
import { createId } from '../../utils/id';
import type {
  BotRunResult,
  ClassicalBotProfile,
  ForgeCompositeDef,
  ForgeDiagnostic,
  ForgeDocument,
  ForgeGoalDef,
  ForgeGroupDef,
  ForgeIntent,
  ForgeNode,
  ForgeSimulationSessionResult,
  ForgeValidationReport,
  ForgeVariantRecord,
} from '../model/forgeTypes';
import { describeForgeIntentInSpanish } from '../model/forgeSchema';
import { getAdapterById } from '../registry/adaptersRegistry';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { BUILTIN_COMPOSITES } from '../registry/compoundBlocks';
import {
  autoLayoutForgeGraph,
  computeFocusedSubgraph,
  computeGroupBoundaryPorts,
  groupSelectedNodes,
  renameGroup,
  toggleGroupCollapsed,
  ungroupPreservingConnections,
  type GroupBoundaryPort,
} from '../graph/graphOperations';
import { planGoalDependencies, type AutoWireStepExplanation } from '../solver/dependencySolver';
import { compareVariants, type VariantComparisonDiff } from '../solver/variationEngine';
import { BOT_PROFILES_META } from '../simulation/classicalBots';
import {
  BLUEPRINT_CARD_WIDTH,
  evaluateLivePinComparison,
  FORGE_CATEGORY_THEMES,
  formatNodeSummaryLine,
  getBlueprintPinAnchor,
  getCollapsedGroupHeight,
  getGroupAnchorPosition,
  MOTHER_CARD_WIDTH,
  PORT_FLOW_COLORS,
  resolveForgeEndpointAnchor,
} from './forgeTheme';
import type {
  WireBridgeAction,
  WireCompanionBind,
  WireCompanionSpawn,
} from '../graph/contextWireMenu';
import { ForgeWireContextMenu, type WireMenuOpenState } from './ForgeWireContextMenu';

export type ForgeCenterTab = 'sistemas' | 'reglas' | 'ejecucion' | 'guiada';

interface ForgeCenterCanvasProps {
  doc: ForgeDocument;
  validation: ForgeValidationReport;
  activeTab: ForgeCenterTab;
  onChangeTab: (tab: ForgeCenterTab) => void;
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  onSelectNode: (nodeId: string | null) => void;
  onSelectNodes: (nodeIds: string[]) => void;
  onToggleNodeSelection: (nodeId: string) => void;
  onEditNodeProperties: (nodeId: string) => void;
  onRemoveNode: (nodeId: string) => void;
  onUpdateDocument: (updater: (prev: ForgeDocument) => ForgeDocument) => void;
  onConnectPorts: (fromNodeId: string, fromPortId: string, toNodeId: string, toPortId: string) => void;
  onRemoveConnection: (connectionId: string) => void;
  onInsertComposite: (comp: ForgeCompositeDef) => void;
  onInsertCapabilityById: (capId: string) => void;
  onDropCardAt: (kind: 'capability' | 'composite', id: string, pos: { x: number; y: number }) => void;
  onSpawnAndConnectFromPin: (
    originNodeId: string,
    originPortId: string,
    capId: string,
    targetPortId: string,
    dropCanvasPos: { x: number; y: number },
    companion?: { bind?: WireCompanionBind; spawn?: WireCompanionSpawn }
  ) => void;
  onBridgeExistingFromPin?: (
    originNodeId: string,
    originPortId: string,
    targetNodeId: string,
    targetPortId: string,
    bridge: WireBridgeAction,
    dropCanvasPos: { x: number; y: number }
  ) => void;
  onAutoWireAndFix: () => void;
  onApplyQuickFix: (diag: ForgeDiagnostic) => void;
  onOpenCustomCardBuilder: () => void;
  onOpenNativeMechanics: () => void;
  autoWireExplanations: AutoWireStepExplanation[];
  simSessionSummary: {
    active: boolean;
    tick: number;
    timeSec: number;
    outcome: string;
    variables: Record<string, unknown>;
    runtimeLabel: string;
    honestyBanner: string;
  };
  lastSimSuite: ForgeSimulationSessionResult | null;
  onStartOrResetSim: () => void;
  onStepSim: (steps: number, hint?: { left?: boolean; right?: boolean; jump?: boolean }) => void;
  onRunBotProfile: (profile: ClassicalBotProfile) => void;
  onGenerateBatchVariations: () => void;
  onStopVariations: () => void;
  isGeneratingVariations: boolean;
  onApplyVariant: (variant: ForgeVariantRecord) => void;
  onMergeVariantNodes: (variant: ForgeVariantRecord, nodeIds: string[]) => void;
}

export const ForgeCenterCanvas: React.FC<ForgeCenterCanvasProps> = ({
  doc,
  validation,
  activeTab,
  onChangeTab,
  selectedNodeId,
  selectedNodeIds,
  onSelectNode,
  onSelectNodes,
  onToggleNodeSelection,
  onEditNodeProperties,
  onRemoveNode,
  onUpdateDocument,
  onConnectPorts,
  onRemoveConnection,
  onInsertComposite,
  onInsertCapabilityById,
  onDropCardAt,
  onSpawnAndConnectFromPin,
  onBridgeExistingFromPin,
  onAutoWireAndFix,
  onApplyQuickFix,
  onOpenCustomCardBuilder,
  onOpenNativeMechanics,
  autoWireExplanations,
  simSessionSummary,
  lastSimSuite,
  onStartOrResetSim,
  onStepSim,
  onRunBotProfile,
  onGenerateBatchVariations,
  onStopVariations,
  isGeneratingVariations,
  onApplyVariant,
  onMergeVariantNodes,
}) => {
  // Herramientas y cámara del lienzo Blueprint (idéntico al patrón de Máquina de Estados)
  const [canvasTool, setCanvasTool] = useState<'select' | 'hand'>('select');
  const [canvasPan, setCanvasPan] = useState<{ x: number; y: number }>({ x: 24, y: 24 });
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [spacePanHeld, setSpacePanHeld] = useState(false);

  const [focusSystemOnly, setFocusSystemOnly] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupLabel, setEditingGroupLabel] = useState('');
  const [marqueeRect, setMarqueeRect] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Estado de cableado Blueprint (tanto arrastrar pin-a-pin como clic-a-clic)
  const [wiringOrigin, setWiringOrigin] = useState<{
    nodeId: string;
    portId: string;
    label: string;
    isDragging: boolean;
    startClientX: number;
    startClientY: number;
    cursorCanvasX: number;
    cursorCanvasY: number;
  } | null>(null);
  const [wireMenuState, setWireMenuState] = useState<WireMenuOpenState | null>(null);

  const [newGoalText, setNewGoalText] = useState('');
  const [newConstraintText, setNewConstraintText] = useState('');
  const [comparingVariantId, setComparingVariantId] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const nodeDragRef = useRef<{
    primaryNodeId: string;
    startX: number;
    startY: number;
    moved: boolean;
    startPositions: Record<string, { x: number; y: number }>;
  } | null>(null);
  const groupDragRef = useRef<{
    groupId: string;
    startX: number;
    startY: number;
    moved: boolean;
    origGroupPos: { x: number; y: number };
    memberStartPositions: Record<string, { x: number; y: number }>;
  } | null>(null);
  const marqueeDragRef = useRef<{
    startCanvasX: number;
    startCanvasY: number;
    additive: boolean;
  } | null>(null);

  const activeOpenGroup = useMemo(
    () => (openGroupId ? doc.groups.find((g) => g.id === openGroupId) ?? null : null),
    [doc.groups, openGroupId]
  );
  const effectiveOpenGroupId = activeOpenGroup?.id ?? null;

  const groupMembersMap = useMemo(() => {
    const map = new Map<string, ForgeNode[]>();
    for (const grp of doc.groups) {
      const idSet = new Set(grp.nodeIds);
      map.set(
        grp.id,
        doc.nodes.filter((n) => n.groupId === grp.id || idSet.has(n.id))
      );
    }
    return map;
  }, [doc.groups, doc.nodes]);

  const groupBoundaryPortsMap = useMemo(() => {
    const map = new Map<string, { ins: GroupBoundaryPort[]; outs: GroupBoundaryPort[] }>();
    for (const grp of doc.groups) {
      map.set(grp.id, computeGroupBoundaryPorts(doc, grp));
    }
    return map;
  }, [doc]);

  // Atajos teclado para paneo con Espacio / Mano (H) / Seleccionar (V) / Ctrl+G Agrupar / Escape
  useEffect(() => {
    if (activeTab !== 'sistemas') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        const idsToGroup = selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : [];
        if (idsToGroup.length > 0) {
          onUpdateDocument((prev) => groupSelectedNodes(prev, idsToGroup, '').nextDoc);
          onSelectNodes([]);
          setSelectedGroupIds([]);
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePanHeld(true);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'v') {
        setCanvasTool('select');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'h') {
        setCanvasTool('hand');
      } else if (e.key === 'Escape') {
        setWiringOrigin(null);
        setWireMenuState(null);
        setSelectedConnId(null);
        setMarqueeRect(null);
        setEditingGroupId(null);
        setCanvasTool('select');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePanHeld(false);
    };
    const onBlurOrUp = () => {
      panDragRef.current = null;
      nodeDragRef.current = null;
      groupDragRef.current = null;
      marqueeDragRef.current = null;
      setMarqueeRect(null);
      setIsPanning(false);
      setSpacePanHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerup', onBlurOrUp);
    window.addEventListener('blur', onBlurOrUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onBlurOrUp);
      window.removeEventListener('blur', onBlurOrUp);
    };
  }, [activeTab, onSelectNodes, onUpdateDocument, selectedNodeId, selectedNodeIds]);

  const clientToCanvas = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 120, y: 120 };
    return {
      x: Math.round((clientX - rect.left - canvasPan.x) / zoom),
      y: Math.round((clientY - rect.top - canvasPan.y) / zoom),
    };
  };

  const goalPlans = useMemo(() => planGoalDependencies(doc), [doc]);

  const focusedSubgraph = useMemo(
    () =>
      focusSystemOnly
        ? computeFocusedSubgraph(doc, selectedNodeId)
        : {
            visibleNodeIds: new Set(doc.nodes.map((n) => n.id)),
            visibleConnectionIds: new Set(doc.connections.map((c) => c.id)),
          },
    [doc, focusSystemOnly, selectedNodeId]
  );

  const collapsedGroupIds = useMemo(
    () => new Set(doc.groups.filter((g) => g.collapsed).map((g) => g.id)),
    [doc.groups]
  );

  const visibleNodes = useMemo(() => {
    return doc.nodes.filter((n) => {
      if (!focusedSubgraph.visibleNodeIds.has(n.id)) return false;
      if (effectiveOpenGroupId) {
        return n.groupId === effectiveOpenGroupId;
      }
      if (n.groupId && collapsedGroupIds.has(n.groupId)) return false;
      return true;
    });
  }, [collapsedGroupIds, doc.nodes, effectiveOpenGroupId, focusedSubgraph.visibleNodeIds]);

  const visibleCollapsedGroups = useMemo(() => {
    if (effectiveOpenGroupId) return [];
    return doc.groups.filter((g) => {
      if (!g.collapsed) return false;
      if (!focusSystemOnly) return true;
      const members = groupMembersMap.get(g.id) ?? [];
      return members.some((m) => focusedSubgraph.visibleNodeIds.has(m.id));
    });
  }, [doc.groups, effectiveOpenGroupId, focusSystemOnly, focusedSubgraph.visibleNodeIds, groupMembersMap]);

  const visibleExpandedGroups = useMemo(() => {
    if (effectiveOpenGroupId) return [];
    return doc.groups.filter((g) => {
      if (g.collapsed) return false;
      const members = groupMembersMap.get(g.id) ?? [];
      return members.some((m) => visibleNodes.some((vn) => vn.id === m.id));
    });
  }, [doc.groups, effectiveOpenGroupId, groupMembersMap, visibleNodes]);

  const visibleConnections = useMemo(() => {
    const allNodeById = new Map(doc.nodes.map((n) => [n.id, n]));
    return doc.connections.filter((c) => {
      if (!focusedSubgraph.visibleConnectionIds.has(c.id)) return false;
      const fn = allNodeById.get(c.from.nodeId);
      const tn = allNodeById.get(c.to.nodeId);
      if (!fn || !tn) return false;

      if (effectiveOpenGroupId) {
        return fn.groupId === effectiveOpenGroupId && tn.groupId === effectiveOpenGroupId;
      }
      // En vista principal, ocultar cables internos entre miembros del MISMO grupo colapsado
      if (
        fn.groupId &&
        fn.groupId === tn.groupId &&
        collapsedGroupIds.has(fn.groupId)
      ) {
        return false;
      }
      return true;
    });
  }, [collapsedGroupIds, doc.connections, doc.nodes, effectiveOpenGroupId, focusedSubgraph.visibleConnectionIds]);

  // Puentes externos cuando estamos DENTRO de una tarjeta madre (openGroupId !== null)
  const externalBridges = useMemo(() => {
    if (!effectiveOpenGroupId) return [];
    const allNodeById = new Map(doc.nodes.map((n) => [n.id, n]));
    const visMembers = visibleNodes;
    const minX = visMembers.length > 0 ? Math.min(...visMembers.map((m) => m.position.x)) : 320;
    const maxX =
      visMembers.length > 0
        ? Math.max(...visMembers.map((m) => m.position.x + BLUEPRINT_CARD_WIDTH))
        : 600;
    const minY = visMembers.length > 0 ? Math.min(...visMembers.map((m) => m.position.y)) : 100;

    let leftIdx = 0;
    let rightIdx = 0;
    const items: Array<{
      connId: string;
      side: 'left' | 'right';
      bridgeX: number;
      bridgeY: number;
      externalNodeId: string;
      externalNodeLabel: string;
      externalGroupId: string | null;
      externalGroupLabel: string | null;
      externalPortLabel: string;
      innerNodeId: string;
      innerPortId: string;
      adapterId?: string;
    }> = [];

    for (const c of doc.connections) {
      const fn = allNodeById.get(c.from.nodeId);
      const tn = allNodeById.get(c.to.nodeId);
      if (!fn || !tn) continue;
      const fromInside = fn.groupId === effectiveOpenGroupId;
      const toInside = tn.groupId === effectiveOpenGroupId;
      if (fromInside === toInside) continue;

      if (!fromInside && toInside) {
        const fCap = getCapabilityDef(fn.definitionId, doc);
        const fPort = fCap?.ports.find((p) => p.id === c.from.portId);
        const fGrp = fn.groupId ? doc.groups.find((g) => g.id === fn.groupId) : null;
        items.push({
          connId: c.id,
          side: 'left',
          bridgeX: Math.round(minX - 246),
          bridgeY: Math.round(minY + leftIdx * 82),
          externalNodeId: fn.id,
          externalNodeLabel: fn.label,
          externalGroupId: fGrp?.id ?? null,
          externalGroupLabel: fGrp?.label ?? null,
          externalPortLabel: fPort?.label ?? c.from.portId,
          innerNodeId: tn.id,
          innerPortId: c.to.portId,
          adapterId: c.adapterId,
        });
        leftIdx++;
      } else if (fromInside && !toInside) {
        const tCap = getCapabilityDef(tn.definitionId, doc);
        const tPort = tCap?.ports.find((p) => p.id === c.to.portId);
        const tGrp = tn.groupId ? doc.groups.find((g) => g.id === tn.groupId) : null;
        items.push({
          connId: c.id,
          side: 'right',
          bridgeX: Math.round(maxX + 60),
          bridgeY: Math.round(minY + rightIdx * 82),
          externalNodeId: tn.id,
          externalNodeLabel: tn.label,
          externalGroupId: tGrp?.id ?? null,
          externalGroupLabel: tGrp?.label ?? null,
          externalPortLabel: tPort?.label ?? c.to.portId,
          innerNodeId: fn.id,
          innerPortId: c.from.portId,
          adapterId: c.adapterId,
        });
        rightIdx++;
      }
    }
    return items;
  }, [doc, effectiveOpenGroupId, visibleNodes]);

  const nodeById = useMemo(
    () => new Map(visibleNodes.map((n) => [n.id, n])),
    [visibleNodes]
  );
  const allNodeById = useMemo(
    () => new Map(doc.nodes.map((n) => [n.id, n])),
    [doc.nodes]
  );

  const diagnosticsByNodeId = useMemo(() => {
    const map = new Map<string, ForgeDiagnostic[]>();
    for (const d of validation.diagnostics) {
      if (!d.nodeId) continue;
      const arr = map.get(d.nodeId) ?? [];
      arr.push(d);
      map.set(d.nodeId, arr);
    }
    return map;
  }, [validation.diagnostics]);

  const comparingVariant =
    doc.variants.find((v) => v.id === comparingVariantId) ?? doc.variants[0] ?? null;

  const comparisonDiff: VariantComparisonDiff | null = useMemo(
    () => (comparingVariant ? compareVariants(doc, comparingVariant.snapshot) : null),
    [doc, comparingVariant]
  );

  const ruleNodes = useMemo(
    () => doc.nodes.filter((n) => n.ruleSpec !== undefined || n.kind === 'rule'),
    [doc.nodes]
  );

  const updateIntentAxis = (key: keyof ForgeIntent, value: number) => {
    onUpdateDocument((prev) => ({
      ...prev,
      intent: { ...prev.intent, [key]: value },
    }));
  };

  const centerCanvasOnNodes = () => {
    panDragRef.current = null;
    setIsPanning(false);
    if (visibleNodes.length === 0 && visibleCollapsedGroups.length === 0) {
      setCanvasPan({ x: 24, y: 24 });
      setZoom(1);
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of visibleNodes) {
      if (n.position.x < minX) minX = n.position.x;
      if (n.position.x + BLUEPRINT_CARD_WIDTH > maxX) maxX = n.position.x + BLUEPRINT_CARD_WIDTH;
      if (n.position.y < minY) minY = n.position.y;
      if (n.position.y + 130 > maxY) maxY = n.position.y + 130;
    }
    for (const grp of visibleCollapsedGroups) {
      const gp = getGroupAnchorPosition(doc, grp);
      const bp = groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] };
      const gh = getCollapsedGroupHeight(bp);
      if (gp.x < minX) minX = gp.x;
      if (gp.x + MOTHER_CARD_WIDTH > maxX) maxX = gp.x + MOTHER_CARD_WIDTH;
      if (gp.y < minY) minY = gp.y;
      if (gp.y + gh > maxY) maxY = gp.y + gh;
    }
    const rect = viewportRef.current?.getBoundingClientRect();
    const vw = rect?.width ?? 860;
    const vh = rect?.height ?? 560;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    setCanvasPan({
      x: Math.round(vw * 0.5 - cx),
      y: Math.round(vh * 0.5 - cy),
    });
    setZoom(1);
  };

  const tryFinishWiring = (targetNodeId: string, targetPortId: string) => {
    if (!wiringOrigin) return;
    if (wiringOrigin.nodeId === targetNodeId && wiringOrigin.portId === targetPortId) {
      setWiringOrigin(null);
      return;
    }
    const originNode = doc.nodes.find((n) => n.id === wiringOrigin.nodeId);
    const originCap = originNode ? getCapabilityDef(originNode.definitionId, doc) : undefined;
    const originPort = originCap?.ports.find((p) => p.id === wiringOrigin.portId);
    if (!originPort) {
      setWiringOrigin(null);
      return;
    }
    if (originPort.direction === 'out') {
      onConnectPorts(wiringOrigin.nodeId, wiringOrigin.portId, targetNodeId, targetPortId);
    } else {
      onConnectPorts(targetNodeId, targetPortId, wiringOrigin.nodeId, wiringOrigin.portId);
    }
    setWiringOrigin(null);
    setWireMenuState(null);
  };

  const activeGroupSelectionCount =
    selectedNodeIds.length > 0 ? selectedNodeIds.length : selectedNodeId ? 1 : 0;

  const quickFixCount = validation.diagnostics.filter((d) => Boolean(d.quickFix)).length;

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-[#101015]">
      {/* Barra superior compacta de vistas */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b2b34] bg-[#16161c] px-3 py-1.5"
        role="tablist"
        aria-label="Vistas de NEXUS Forge"
      >
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'sistemas', label: 'Lienzo Blueprint', icon: Layers },
              { id: 'reglas', label: 'Reglas', icon: Sliders },
              { id: 'ejecucion', label: 'Probar y Variar', icon: Activity },
              { id: 'guiada', label: 'Objetivos', icon: Compass },
            ] as Array<{ id: ForgeCenterTab; label: string; icon: React.FC<{ className?: string }> }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:bg-[#22222b] hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Acciones directas de Blueprint cuando estás en el lienzo */}
        {activeTab === 'sistemas' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {activeOpenGroup && (
              <div className="inline-flex items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-950/50 px-2 py-0.5 text-cyan-100">
                <button
                  type="button"
                  onClick={() => setOpenGroupId(null)}
                  className="hover:text-white hover:underline whitespace-nowrap"
                >
                  Lienzo Principal
                </button>
                <ChevronRight className="h-3 w-3 text-cyan-400" />
                <span className="font-semibold text-cyan-200 whitespace-nowrap">
                  {activeOpenGroup.label}
                </span>
                <button
                  type="button"
                  onClick={() => setOpenGroupId(null)}
                  className="ml-1 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/35 whitespace-nowrap"
                >
                  Salir del bloque
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onUpdateDocument((prev) => autoLayoutForgeGraph(prev));
                setTimeout(centerCanvasOnNodes, 20);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#30303b] bg-[#1e1e26] px-2 py-1 text-zinc-200 hover:bg-[#292934] whitespace-nowrap"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Ordenar</span>
            </button>

            <button
              type="button"
              aria-pressed={focusSystemOnly}
              onClick={() => setFocusSystemOnly((v) => !v)}
              className={`rounded border px-2 py-1 whitespace-nowrap ${
                focusSystemOnly
                  ? 'border-blue-500/60 bg-blue-600/20 text-blue-200'
                  : 'border-[#30303b] bg-[#1e1e26] text-zinc-300 hover:bg-[#292934]'
              }`}
            >
              Enfocar
            </button>

            <button
              type="button"
              disabled={activeGroupSelectionCount === 0}
              title="Agrupar tarjetas seleccionadas en una tarjeta padre (Ctrl+G)"
              onClick={() => {
                const ids =
                  selectedNodeIds.length > 0
                    ? selectedNodeIds
                    : selectedNodeId
                      ? [selectedNodeId]
                      : [];
                if (ids.length === 0) return;
                onUpdateDocument((prev) => groupSelectedNodes(prev, ids, '').nextDoc);
                onSelectNodes([]);
                setSelectedGroupIds([]);
              }}
              className="rounded border border-[#30303b] bg-[#1e1e26] px-2 py-1 text-zinc-300 hover:bg-[#292934] disabled:opacity-40 whitespace-nowrap"
            >
              {activeGroupSelectionCount > 1
                ? `Agrupar (${activeGroupSelectionCount})`
                : 'Agrupar'}
            </button>

            {quickFixCount > 0 && (
              <button
                type="button"
                onClick={onAutoWireAndFix}
                className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-600/20 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-600/35 whitespace-nowrap"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>Auto-corregir ({quickFixCount})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cuerpo principal */}
      <div className="min-h-0 flex-1 overflow-hidden flex flex-col">
        {activeTab === 'sistemas' && (
          <div
            ref={viewportRef}
            data-blueprint-bg="1"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/x-nexus-forge-card')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }
            }}
            onDrop={(e) => {
              const raw = e.dataTransfer.getData('application/x-nexus-forge-card');
              if (!raw) return;
              e.preventDefault();
              try {
                const parsed = JSON.parse(raw) as { kind: 'capability' | 'composite'; id: string };
                const pos = clientToCanvas(e.clientX, e.clientY);
                onDropCardAt(parsed.kind, parsed.id, {
                  x: Math.round(pos.x - BLUEPRINT_CARD_WIDTH * 0.5),
                  y: Math.round(pos.y - 24),
                });
              } catch {
                // Ignorar payload inválido
              }
            }}
            onPointerDown={(e) => {
              const targetEl = e.target as HTMLElement | null;
              if (
                !targetEl ||
                targetEl.closest('button, input, select, textarea, a, [data-bp-card="1"], [data-bp-hud="1"]')
              ) {
                return;
              }
              const isBg =
                targetEl === e.currentTarget ||
                targetEl.dataset?.blueprintBg === '1' ||
                targetEl.tagName.toLowerCase() === 'svg';

              // Clic izquierdo sobre fondo en herramienta Seleccionar -> Recuadro de selección múltiple (Marquee)
              if (canvasTool === 'select' && !spacePanHeld && e.button === 0 && isBg) {
                setSelectedConnId(null);
                setWiringOrigin(null);
                setWireMenuState(null);
                e.preventDefault();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                const c = clientToCanvas(e.clientX, e.clientY);
                const additive = e.ctrlKey || e.metaKey || e.shiftKey;
                marqueeDragRef.current = {
                  startCanvasX: c.x,
                  startCanvasY: c.y,
                  additive,
                };
                setMarqueeRect({ x1: c.x, y1: c.y, x2: c.x, y2: c.y });
                return;
              }

              // Paneo con Mano (H), Espacio, clic central o clic derecho
              if (
                canvasTool === 'hand' ||
                e.button === 1 ||
                e.button === 2 ||
                spacePanHeld
              ) {
                e.preventDefault();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                panDragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  panX: canvasPan.x,
                  panY: canvasPan.y,
                };
                setIsPanning(true);
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            onPointerMove={(e) => {
              // 1. Cableado arrastrado pin-a-pin
              if (wiringOrigin) {
                const c = clientToCanvas(e.clientX, e.clientY);
                const movedDist = Math.hypot(
                  e.clientX - wiringOrigin.startClientX,
                  e.clientY - wiringOrigin.startClientY
                );
                setWiringOrigin((prev) =>
                  prev
                    ? {
                        ...prev,
                        isDragging: prev.isDragging || movedDist > 6,
                        cursorCanvasX: c.x,
                        cursorCanvasY: c.y,
                      }
                    : null
                );
                return;
              }
              // 2. Recuadro de selección múltiple (Marquee)
              const mq = marqueeDragRef.current;
              if (mq) {
                const c = clientToCanvas(e.clientX, e.clientY);
                setMarqueeRect({
                  x1: mq.startCanvasX,
                  y1: mq.startCanvasY,
                  x2: c.x,
                  y2: c.y,
                });
                return;
              }
              // 3. Arrastrar tarjeta padre colapsada
              const gd = groupDragRef.current;
              if (gd) {
                const dx = Math.round((e.clientX - gd.startX) / zoom);
                const dy = Math.round((e.clientY - gd.startY) / zoom);
                if (Math.abs(dx) > 2 || Math.abs(dy) > 2) gd.moved = true;
                onUpdateDocument((prev) => ({
                  ...prev,
                  groups: prev.groups.map((g) =>
                    g.id === gd.groupId
                      ? {
                          ...g,
                          position: {
                            x: gd.origGroupPos.x + dx,
                            y: gd.origGroupPos.y + dy,
                          },
                        }
                      : g
                  ),
                  nodes: prev.nodes.map((n) => {
                    const startPos = gd.memberStartPositions[n.id];
                    return startPos
                      ? { ...n, position: { x: startPos.x + dx, y: startPos.y + dy } }
                      : n;
                  }),
                }));
                return;
              }
              // 4. Arrastrar nodo(s) seleccionado(s) en el canvas
              const nd = nodeDragRef.current;
              if (nd) {
                const dx = Math.round((e.clientX - nd.startX) / zoom);
                const dy = Math.round((e.clientY - nd.startY) / zoom);
                if (Math.abs(dx) > 2 || Math.abs(dy) > 2) nd.moved = true;
                onUpdateDocument((prev) => ({
                  ...prev,
                  nodes: prev.nodes.map((n) => {
                    const startPos = nd.startPositions[n.id];
                    return startPos
                      ? { ...n, position: { x: startPos.x + dx, y: startPos.y + dy } }
                      : n;
                  }),
                }));
                return;
              }
              // 5. Paneo del lienzo
              const pd = panDragRef.current;
              if (pd) {
                setCanvasPan({
                  x: Math.round(pd.panX + (e.clientX - pd.startX)),
                  y: Math.round(pd.panY + (e.clientY - pd.startY)),
                });
              }
            }}
            onPointerUp={(e) => {
              if (wiringOrigin?.isDragging) {
                const elem = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
                const pinBtn = elem?.closest('[data-forge-pin-id]') as HTMLElement | null;
                if (pinBtn) {
                  const tNodeId = pinBtn.dataset.forgePinNode;
                  const tPortId = pinBtn.dataset.forgePinId;
                  if (tNodeId && tPortId) {
                    tryFinishWiring(tNodeId, tPortId);
                  } else {
                    setWiringOrigin(null);
                  }
                } else {
                  const dropCanvas = clientToCanvas(e.clientX, e.clientY);
                  const rect = viewportRef.current?.getBoundingClientRect();
                  const viewportX = rect ? Math.round(e.clientX - rect.left) : 260;
                  const viewportY = rect ? Math.round(e.clientY - rect.top) : 180;
                  setWireMenuState({
                    originNodeId: wiringOrigin.nodeId,
                    originPortId: wiringOrigin.portId,
                    canvasX: dropCanvas.x,
                    canvasY: dropCanvas.y,
                    viewportX,
                    viewportY,
                  });
                  setWiringOrigin(null);
                }
              }

              // Finalizar recuadro de selección múltiple
              const mq = marqueeDragRef.current;
              if (mq) {
                const c = clientToCanvas(e.clientX, e.clientY);
                const minX = Math.min(mq.startCanvasX, c.x);
                const maxX = Math.max(mq.startCanvasX, c.x);
                const minY = Math.min(mq.startCanvasY, c.y);
                const maxY = Math.max(mq.startCanvasY, c.y);
                const isTinyClick = maxX - minX < 5 && maxY - minY < 5;

                if (isTinyClick) {
                  if (!mq.additive) {
                    onSelectNodes([]);
                    setSelectedGroupIds([]);
                  }
                } else {
                  const hitNodes = visibleNodes
                    .filter((n) => {
                      const nx1 = n.position.x;
                      const ny1 = n.position.y;
                      const nx2 = nx1 + BLUEPRINT_CARD_WIDTH;
                      const ny2 = ny1 + 138;
                      return nx1 <= maxX && nx2 >= minX && ny1 <= maxY && ny2 >= minY;
                    })
                    .map((n) => n.id);

                  const hitGroups = visibleCollapsedGroups
                    .filter((g) => {
                      const gp = getGroupAnchorPosition(doc, g);
                      const bp = groupBoundaryPortsMap.get(g.id) ?? { ins: [], outs: [] };
                      const gh = getCollapsedGroupHeight(bp);
                      return (
                        gp.x <= maxX &&
                        gp.x + MOTHER_CARD_WIDTH >= minX &&
                        gp.y <= maxY &&
                        gp.y + gh >= minY
                      );
                    })
                    .map((g) => g.id);

                  if (mq.additive) {
                    const mergedNodes = Array.from(new Set([...selectedNodeIds, ...hitNodes]));
                    const mergedGroups = Array.from(new Set([...selectedGroupIds, ...hitGroups]));
                    onSelectNodes(mergedNodes);
                    setSelectedGroupIds(mergedGroups);
                  } else {
                    onSelectNodes(hitNodes);
                    setSelectedGroupIds(hitGroups);
                  }
                }
                marqueeDragRef.current = null;
                setMarqueeRect(null);
              }

              nodeDragRef.current = null;
              groupDragRef.current = null;
              if (panDragRef.current) {
                panDragRef.current = null;
                setIsPanning(false);
              }
              if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              }
            }}
            onWheel={(e) => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.08 : 0.92;
              setZoom((prevZ) => Math.max(0.4, Math.min(1.75, Number((prevZ * factor).toFixed(2)))));
            }}
            className={`relative flex-1 overflow-hidden bg-[#0f1015] ${
              isPanning
                ? 'cursor-grabbing'
                : canvasTool === 'hand' || spacePanHeld
                  ? 'cursor-grab'
                  : wiringOrigin?.isDragging
                    ? 'cursor-crosshair'
                    : 'cursor-default'
            }`}
          >
            {/* Cuadrícula Blueprint desplazable con el paneo y el zoom */}
            <div
              data-blueprint-bg="1"
              className="pointer-events-none absolute inset-0 opacity-30"
              style={{
                backgroundImage:
                  'radial-gradient(#3b4254 1.25px, transparent 1.25px)',
                backgroundSize: `${Math.max(10, 22 * zoom)}px ${Math.max(10, 22 * zoom)}px`,
                backgroundPosition: `${canvasPan.x}px ${canvasPan.y}px`,
              }}
            />

            {/* Controles flotantes de navegación sobre el lienzo (estilo Máquina de Estados) */}
            <div
              data-bp-hud="1"
              className="pointer-events-none absolute left-3 right-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center rounded border border-[#2f3240] bg-[#161822]/95 p-0.5 backdrop-blur">
                  <button
                    type="button"
                    aria-pressed={canvasTool === 'select'}
                    onClick={() => setCanvasTool('select')}
                    title="Seleccionar, arrastrar tarjetas y cablear pines (V)"
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                      canvasTool === 'select'
                        ? 'bg-blue-600 text-white'
                        : 'text-zinc-300 hover:bg-[#232634]'
                    }`}
                  >
                    <MousePointer2 className="h-3.5 w-3.5" />
                    <span>Seleccionar</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={canvasTool === 'hand'}
                    onClick={() => setCanvasTool('hand')}
                    title="Mano para desplazar el lienzo (H · o arrastra el fondo / Espacio)"
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                      canvasTool === 'hand'
                        ? 'bg-emerald-600 text-white'
                        : 'text-zinc-300 hover:bg-[#232634]'
                    }`}
                  >
                    <Hand className="h-3.5 w-3.5" />
                    <span>Mano</span>
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 rounded border border-[#2f3240] bg-[#161822]/95 px-1.5 py-0.5 text-[11px] backdrop-blur">
                  <button
                    type="button"
                    aria-label="Alejar lienzo Blueprint"
                    onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
                    className="rounded p-0.5 text-zinc-300 hover:bg-[#262938] hover:text-white"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[36px] text-center font-mono text-[10px] tabular-nums text-zinc-300">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Acercar lienzo Blueprint"
                    onClick={() => setZoom((z) => Math.min(1.75, Number((z + 0.1).toFixed(2))))}
                    className="rounded p-0.5 text-zinc-300 hover:bg-[#262938] hover:text-white"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={centerCanvasOnNodes}
                    title="Centrar vista en las tarjetas"
                    className="inline-flex items-center gap-1 rounded border border-[#323646] bg-[#1f2230] px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:border-blue-400"
                  >
                    <Compass className="h-3 w-3" />
                    <span>Centrar</span>
                  </button>
                </div>

                {/* Grupos compactos desplegables */}
                {doc.groups.length > 0 && !openGroupId && (
                  <div className="flex flex-wrap items-center gap-1">
                    {doc.groups.map((grp) => (
                      <div
                        key={grp.id}
                        className="inline-flex items-center gap-1.5 rounded border border-[#2f3240] bg-[#161822]/95 px-2 py-1 text-[11px] backdrop-blur"
                      >
                        <span className="font-medium text-zinc-200">
                          {grp.label} ({grp.nodeIds.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenGroupId(grp.id)}
                          title="Abrir interior del bloque"
                          className="rounded bg-[#252836] px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-blue-600 hover:text-white"
                        >
                          <FolderOpen className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDocument((prev) => ungroupPreservingConnections(prev, grp.id))
                          }
                          title="Desagrupar manteniendo conexiones"
                          className="rounded bg-[#252836] px-1.5 py-0.5 text-[10px] text-amber-200 hover:bg-amber-600/30"
                        >
                          <Ungroup className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Aviso activo durante cableado */}
              {wiringOrigin && (
                <div className="pointer-events-auto flex items-center gap-2 rounded border border-emerald-500/50 bg-emerald-950/90 px-3 py-1 text-[11px] text-emerald-100 shadow-lg backdrop-blur">
                  <span>
                    Conectando <strong>{wiringOrigin.label}</strong> → suelta en el lienzo para abrir{' '}
                    <span className="font-semibold text-emerald-300">sugerencias</span> o en un pin{' '}
                    <span className="font-semibold text-cyan-300">compatible</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const oNode = allNodeById.get(wiringOrigin.nodeId);
                      const oCap = oNode ? getCapabilityDef(oNode.definitionId, doc) : undefined;
                      const oPort = oCap?.ports.find((p) => p.id === wiringOrigin.portId);
                      const anchor =
                        oNode && oPort
                          ? resolveForgeEndpointAnchor(
                              doc,
                              wiringOrigin.nodeId,
                              wiringOrigin.portId,
                              oPort.direction,
                              effectiveOpenGroupId,
                              (defId) => getCapabilityDef(defId, doc),
                              (grp) => groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] }
                            )
                          : null;
                      const ax = anchor?.x ?? 240;
                      const ay = anchor?.y ?? 180;
                      const tipX = ax + ((anchor?.direction ?? 'out') === 'out' ? 120 : -120);
                      const tipY = ay;
                      setWireMenuState({
                        originNodeId: wiringOrigin.nodeId,
                        originPortId: wiringOrigin.portId,
                        canvasX: tipX,
                        canvasY: tipY,
                        viewportX: Math.round(tipX * zoom + canvasPan.x),
                        viewportY: Math.round(tipY * zoom + canvasPan.y),
                      });
                      setWiringOrigin(null);
                    }}
                    className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                  >
                    Ver compatibles
                  </button>
                  <button
                    type="button"
                    onClick={() => setWiringOrigin(null)}
                    className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] hover:bg-black/50"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>

            {/* Estado vacío limpio y directo */}
            {visibleNodes.length === 0 && visibleCollapsedGroups.length === 0 && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
                <div className="pointer-events-auto max-w-lg rounded-xl border border-[#2b2e3b] bg-[#151720]/95 p-6 text-center shadow-2xl backdrop-blur">
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Lienzo Blueprint listo
                  </h2>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    Arrastra tarjetas de colores desde el panel derecho o inicia con un bloque rápido y conecta sus pines.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInsertComposite(BUILTIN_COMPOSITES[0])}
                      className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      + Jugador Base
                    </button>
                    <button
                      type="button"
                      onClick={() => onInsertComposite(BUILTIN_COMPOSITES[1])}
                      className="rounded border border-[#343848] bg-[#1f222e] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-amber-400"
                    >
                      + Moneda y Meta
                    </button>
                    <button
                      type="button"
                      onClick={() => onInsertComposite(BUILTIN_COMPOSITES[2])}
                      className="rounded border border-[#343848] bg-[#1f222e] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-rose-400"
                    >
                      + Enemigo Patrulla
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCustomCardBuilder}
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-600/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-600/30"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>Crear tarjeta JS</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Capa transformable (paneo + zoom) con cables SVG animados y tarjetas Blueprint */}
            <div
              data-blueprint-bg="1"
              className="absolute left-0 top-0"
              style={{
                width: '4000px',
                height: '4000px',
                transform: `translate(${canvasPan.x}px, ${canvasPan.y}px) scale(${zoom})`,
                transformOrigin: '0 0',
              }}
            >
              {/* Capa SVG de cables Blueprint con rayitas/luces animadas en conexiones positivas */}
              <svg
                data-blueprint-bg="1"
                className="absolute left-0 top-0 overflow-visible"
                width={4000}
                height={4000}
              >
                <defs>
                  <marker
                    id="bp-arrow-pos"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0 L7,3.5 L0,7 Z" fill="#10b981" />
                  </marker>
                  <marker
                    id="bp-arrow-adapt"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <path d="M0,0 L7,3.5 L0,7 Z" fill="#38bdf8" />
                  </marker>
                  <marker
                    id="bp-arrow-sel"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,0 L8,4 L0,8 Z" fill="#fbbf24" />
                  </marker>
                </defs>

                {visibleConnections.map((conn) => {
                  const p1 = resolveForgeEndpointAnchor(
                    doc,
                    conn.from.nodeId,
                    conn.from.portId,
                    'out',
                    effectiveOpenGroupId,
                    (defId) => getCapabilityDef(defId, doc),
                    (grp) => groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] }
                  );
                  const p2 = resolveForgeEndpointAnchor(
                    doc,
                    conn.to.nodeId,
                    conn.to.portId,
                    'in',
                    effectiveOpenGroupId,
                    (defId) => getCapabilityDef(defId, doc),
                    (grp) => groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] }
                  );
                  if (!p1 || !p2) return null;

                  const dx = Math.max(60, Math.abs(p2.x - p1.x) * 0.55);
                  const pathD = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;
                  const isSel = selectedConnId === conn.id;
                  const isAdapted = Boolean(conn.adapterId);
                  const strokeHex = isSel ? '#fbbf24' : isAdapted ? '#38bdf8' : '#10b981';
                  const midX = (p1.x + p2.x) * 0.5;
                  const midY = (p1.y + p2.y) * 0.5;
                  const adapter = getAdapterById(conn.adapterId);

                  return (
                    <g
                      key={conn.id}
                      className="cursor-pointer"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedConnId((prev) => (prev === conn.id ? null : conn.id));
                      }}
                    >
                      {/* Área invisible ancha para clic cómodo sobre el cable */}
                      <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />

                      {/* Halo suave de conexión positiva */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke={strokeHex}
                        strokeOpacity={isSel ? 0.35 : 0.18}
                        strokeWidth={6}
                      />

                      {/* Rayitas animadas direccionales ("salitas / flujo vivo") */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke={strokeHex}
                        strokeWidth={isSel ? 2.8 : 2.2}
                        strokeDasharray="8 6"
                        markerEnd={
                          isSel
                            ? 'url(#bp-arrow-sel)'
                            : isAdapted
                              ? 'url(#bp-arrow-adapt)'
                              : 'url(#bp-arrow-pos)'
                        }
                      >
                        <animate
                          attributeName="stroke-dashoffset"
                          from="28"
                          to="0"
                          dur="0.85s"
                          repeatCount="indefinite"
                        />
                      </path>

                      {/* Pulso luminoso viajando por el cable positivo */}
                      <circle r={isSel ? 3.5 : 2.6} fill={isSel ? '#fde68a' : '#ecfdf5'}>
                        <animateMotion dur="1.7s" repeatCount="indefinite" path={pathD} />
                      </circle>

                      {/* Etiqueta compacta cuando tiene adaptador o está seleccionada */}
                      {(adapter || isSel) && (
                        <g transform={`translate(${midX}, ${midY})`}>
                          <rect
                            x={-48}
                            y={-10}
                            width={96}
                            height={20}
                            rx={4}
                            fill="#14161f"
                            stroke={strokeHex}
                            strokeWidth={1}
                          />
                          <text
                            x={0}
                            y={3.5}
                            textAnchor="middle"
                            fontSize="9.5"
                            fill="#e4e4e7"
                            fontFamily="sans-serif"
                          >
                            {isSel ? 'Seleccionado' : adapter ? adapter.name.slice(0, 14) : ''}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Cables puente desde fuera del grupo hacia las tarjetas internas cuando openGroupId está abierto */}
                {externalBridges.map((br) => {
                  const innerNode = nodeById.get(br.innerNodeId);
                  if (!innerNode) return null;
                  const innerCap = getCapabilityDef(innerNode.definitionId, doc);
                  const innerAnchor = getBlueprintPinAnchor(innerNode, innerCap, br.innerPortId);
                  const bx = br.side === 'left' ? br.bridgeX + 186 : br.bridgeX;
                  const by = br.bridgeY + 27;
                  const x1 = br.side === 'left' ? bx : innerAnchor.x;
                  const y1 = br.side === 'left' ? by : innerAnchor.y;
                  const x2 = br.side === 'left' ? innerAnchor.x : bx;
                  const y2 = br.side === 'left' ? innerAnchor.y : by;
                  const dx = Math.max(48, Math.abs(x2 - x1) * 0.55);
                  const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  const strokeHex = br.adapterId ? '#38bdf8' : '#22d3ee';
                  return (
                    <path
                      key={`br_wire_${br.connId}`}
                      d={pathD}
                      fill="none"
                      stroke={strokeHex}
                      strokeWidth={2.2}
                      strokeDasharray="6 4"
                      markerEnd="url(#bp-arrow-adapt)"
                    />
                  );
                })}

                {/* Cable provisional siguiendo al cursor mientras arrastras o mientras está abierto el menú en la punta */}
                {(wiringOrigin || wireMenuState) &&
                  (() => {
                    const activeOriginNodeId = wiringOrigin?.nodeId ?? wireMenuState?.originNodeId;
                    const activeOriginPortId = wiringOrigin?.portId ?? wireMenuState?.originPortId;
                    if (!activeOriginNodeId || !activeOriginPortId) return null;
                    const oNode = allNodeById.get(activeOriginNodeId);
                    if (!oNode) return null;
                    const oCap = getCapabilityDef(oNode.definitionId, doc);
                    const oPort = oCap?.ports.find((p) => p.id === activeOriginPortId);
                    const anchor = resolveForgeEndpointAnchor(
                      doc,
                      activeOriginNodeId,
                      activeOriginPortId,
                      oPort?.direction ?? 'out',
                      effectiveOpenGroupId,
                      (defId) => getCapabilityDef(defId, doc),
                      (grp) => groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] }
                    );
                    if (!anchor) return null;
                    const x1 = anchor.x;
                    const y1 = anchor.y;
                    const x2 = wiringOrigin ? wiringOrigin.cursorCanvasX : (wireMenuState?.canvasX ?? x1);
                    const y2 = wiringOrigin ? wiringOrigin.cursorCanvasY : (wireMenuState?.canvasY ?? y1);
                    const dx = Math.max(48, Math.abs(x2 - x1) * 0.5);
                    const d =
                      anchor.direction === 'out'
                        ? `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
                        : `M ${x2} ${y2} C ${x2 + dx} ${y2}, ${x1 - dx} ${y1}, ${x1} ${y1}`;
                    return (
                      <g>
                        <path
                          d={d}
                          fill="none"
                          stroke="#34d399"
                          strokeWidth={2.5}
                          strokeDasharray="6 4"
                        />
                        <circle
                          cx={x2}
                          cy={y2}
                          r={4.5}
                          fill="#10b981"
                          stroke="#ecfdf5"
                          strokeWidth={1.5}
                        />
                      </g>
                    );
                  })()}
              </svg>

              {/* Toolbar flotante sobre cable seleccionado para ver explicación o desconectar */}
              {selectedConnId &&
                (() => {
                  const conn = visibleConnections.find((c) => c.id === selectedConnId);
                  if (!conn) return null;
                  const fn = allNodeById.get(conn.from.nodeId);
                  const tn = allNodeById.get(conn.to.nodeId);
                  if (!fn || !tn) return null;
                  const p1 = resolveForgeEndpointAnchor(
                    doc,
                    conn.from.nodeId,
                    conn.from.portId,
                    'out',
                    effectiveOpenGroupId,
                    (defId) => getCapabilityDef(defId, doc),
                    (grp) => groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] }
                  );
                  const p2 = resolveForgeEndpointAnchor(
                    doc,
                    conn.to.nodeId,
                    conn.to.portId,
                    'in',
                    effectiveOpenGroupId,
                    (defId) => getCapabilityDef(defId, doc),
                    (grp) => groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] }
                  );
                  if (!p1 || !p2) return null;
                  return (
                    <div
                      data-bp-card="1"
                      style={{
                        left: Math.round((p1.x + p2.x) * 0.5 - 125),
                        top: Math.round((p1.y + p2.y) * 0.5 + 14),
                      }}
                      className="absolute z-30 w-[250px] rounded-lg border border-amber-400/50 bg-[#171923] p-2.5 text-[11px] shadow-2xl"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-zinc-100">
                          {fn.label} → {tn.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedConnId(null)}
                          className="text-zinc-400 hover:text-white"
                          aria-label="Cerrar detalle de cable"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {conn.explanation && (
                        <p className="mt-1 text-[10px] leading-snug text-zinc-300">
                          {conn.explanation}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveConnection(conn.id);
                          setSelectedConnId(null);
                        }}
                        className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded bg-red-600/20 px-2 py-1 text-[10px] font-semibold text-red-200 hover:bg-red-600/35"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Desconectar cable</span>
                      </button>
                    </div>
                  );
                })()}

              {/* Contenedores punteados para tarjetas padre DESCONTRAÍDAS (!group.collapsed) */}
              {visibleExpandedGroups.map((grp: ForgeGroupDef) => {
                const members = (groupMembersMap.get(grp.id) ?? []).filter((m) =>
                  visibleNodes.some((vn) => vn.id === m.id)
                );
                if (members.length === 0) return null;
                const minX = Math.min(...members.map((m) => m.position.x)) - 22;
                const maxX =
                  Math.max(...members.map((m) => m.position.x + BLUEPRINT_CARD_WIDTH)) + 22;
                const minY = Math.min(...members.map((m) => m.position.y)) - 48;
                const maxY = Math.max(...members.map((m) => m.position.y + 150)) + 24;
                return (
                  <div
                    key={`exp_${grp.id}`}
                    data-bp-card="1"
                    style={{
                      left: minX,
                      top: minY,
                      width: Math.max(300, maxX - minX),
                      height: Math.max(200, maxY - minY),
                    }}
                    className="pointer-events-none absolute rounded-xl border-2 border-dashed border-indigo-400/50 bg-indigo-950/10"
                  >
                    <div className="pointer-events-auto flex h-9 items-center justify-between gap-2 rounded-t-[10px] border-b border-indigo-400/30 bg-indigo-950/75 px-3 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-indigo-400" />
                        {editingGroupId === grp.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingGroupLabel}
                            onChange={(e) => setEditingGroupLabel(e.target.value)}
                            onBlur={() => {
                              onUpdateDocument((prev) =>
                                renameGroup(prev, grp.id, editingGroupLabel)
                              );
                              setEditingGroupId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                onUpdateDocument((prev) =>
                                  renameGroup(prev, grp.id, editingGroupLabel)
                                );
                                setEditingGroupId(null);
                              } else if (e.key === 'Escape') {
                                setEditingGroupId(null);
                              }
                            }}
                            className="rounded border border-indigo-400 bg-[#0e1018] px-1.5 py-0.5 text-xs text-white focus:outline-none"
                          />
                        ) : (
                          <span className="truncate font-semibold text-indigo-100">
                            {grp.label} ({members.length})
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDocument((prev) => toggleGroupCollapsed(prev, grp.id))
                          }
                          className="inline-flex items-center gap-1 rounded bg-indigo-500/25 px-2 py-0.5 font-medium text-indigo-100 hover:bg-indigo-500/45"
                        >
                          <Minimize2 className="h-3 w-3" />
                          <span>Contraer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpenGroupId(grp.id)}
                          className="inline-flex items-center gap-1 rounded bg-cyan-500/20 px-2 py-0.5 font-medium text-cyan-200 hover:bg-cyan-500/35"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Entrar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDocument((prev) => ungroupPreservingConnections(prev, grp.id))
                          }
                          className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-500/35"
                        >
                          <Ungroup className="h-3 w-3" />
                          <span>Desagrupar</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Tarjetas Padre COLAPSADAS (Mother Cards) con pines de frontera */}
              {visibleCollapsedGroups.map((grp: ForgeGroupDef) => {
                const pos = getGroupAnchorPosition(doc, grp);
                const members = groupMembersMap.get(grp.id) ?? [];
                const boundaryPorts = groupBoundaryPortsMap.get(grp.id) ?? { ins: [], outs: [] };
                const maxRows = Math.max(1, boundaryPorts.ins.length, boundaryPorts.outs.length);
                const isGroupSelected = selectedGroupIds.includes(grp.id);

                const activeOriginId = wiringOrigin?.nodeId ?? wireMenuState?.originNodeId;
                const activeOriginPortId = wiringOrigin?.portId ?? wireMenuState?.originPortId;
                const wiringSourceNode = activeOriginId ? allNodeById.get(activeOriginId) : undefined;
                const wiringSourcePort =
                  activeOriginPortId && wiringSourceNode
                    ? getCapabilityDef(wiringSourceNode.definitionId, doc)?.ports.find(
                        (p) => p.id === activeOriginPortId
                      )
                    : undefined;

                return (
                  <div
                    key={grp.id}
                    data-bp-card="1"
                    data-testid={`forge-mother-card-${grp.id}`}
                    style={{ left: pos.x, top: pos.y, width: MOTHER_CARD_WIDTH }}
                    onDoubleClick={() => setOpenGroupId(grp.id)}
                    className={`absolute select-none rounded-lg border-2 bg-[#161926] shadow-2xl transition-shadow ${
                      isGroupSelected
                        ? 'border-blue-400 ring-2 ring-blue-500/40'
                        : 'border-indigo-400/65 hover:border-indigo-300/80'
                    }`}
                  >
                    {/* Cabecera arrastrable de la Tarjeta Padre (36px) */}
                    <div
                      onPointerDown={(e) => {
                        if (canvasTool === 'hand' || spacePanHeld || e.button === 1) return;
                        if ((e.target as HTMLElement).closest('button, input')) return;
                        e.stopPropagation();
                        setSelectedGroupIds((prev) =>
                          e.ctrlKey || e.metaKey || e.shiftKey
                            ? prev.includes(grp.id)
                              ? prev.filter((x) => x !== grp.id)
                              : [...prev, grp.id]
                            : [grp.id]
                        );
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        const memberStarts: Record<string, { x: number; y: number }> = {};
                        for (const m of members) {
                          memberStarts[m.id] = { x: m.position.x, y: m.position.y };
                        }
                        groupDragRef.current = {
                          groupId: grp.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          moved: false,
                          origGroupPos: { x: pos.x, y: pos.y },
                          memberStartPositions: memberStarts,
                        };
                      }}
                      className={`flex h-[36px] items-center justify-between gap-1.5 rounded-t-[6px] border-b border-indigo-400/30 bg-indigo-950/85 px-2.5 ${
                        canvasTool === 'hand' || spacePanHeld ? 'cursor-grab' : 'cursor-move'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-indigo-400" />
                        {editingGroupId === grp.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingGroupLabel}
                            onChange={(e) => setEditingGroupLabel(e.target.value)}
                            onBlur={() => {
                              onUpdateDocument((prev) =>
                                renameGroup(prev, grp.id, editingGroupLabel)
                              );
                              setEditingGroupId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                onUpdateDocument((prev) =>
                                  renameGroup(prev, grp.id, editingGroupLabel)
                                );
                                setEditingGroupId(null);
                              } else if (e.key === 'Escape') {
                                setEditingGroupId(null);
                              }
                            }}
                            className="w-full rounded border border-indigo-400 bg-[#0e1018] px-1.5 py-0.5 text-xs text-white focus:outline-none"
                          />
                        ) : (
                          <span className="truncate text-xs font-bold text-indigo-100">
                            {grp.label}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-100">
                          {members.length}
                        </span>
                        <button
                          type="button"
                          aria-label={`Renombrar ${grp.label}`}
                          title="Renombrar tarjeta padre"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingGroupId(grp.id);
                            setEditingGroupLabel(grp.label);
                          }}
                          className="rounded p-1 text-indigo-200/80 hover:bg-white/10 hover:text-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Acciones rápidas: Descontraer | Entrar | Desagrupar (28px) */}
                    <div className="flex h-[28px] items-center justify-between gap-1 border-b border-[#25293a] bg-[#131622] px-2 text-[10px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateDocument((prev) => toggleGroupCollapsed(prev, grp.id));
                        }}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-indigo-200 hover:bg-indigo-500/20"
                      >
                        <Maximize2 className="h-3 w-3" />
                        <span>Descontraer</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenGroupId(grp.id);
                        }}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-cyan-200 hover:bg-cyan-500/20"
                      >
                        <FolderOpen className="h-3 w-3" />
                        <span>Entrar</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateDocument((prev) => ungroupPreservingConnections(prev, grp.id));
                          setSelectedGroupIds((prev) => prev.filter((id) => id !== grp.id));
                        }}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-amber-200 hover:bg-amber-500/20"
                      >
                        <Ungroup className="h-3 w-3" />
                        <span>Desagrupar</span>
                      </button>
                    </div>

                    {/* Resumen compacto de tarjetas contenidas (24px) */}
                    <div className="flex h-[24px] items-center gap-1 overflow-hidden border-b border-[#242838] px-2 text-[9.5px] text-zinc-300">
                      {members.slice(0, 3).map((m) => (
                        <span
                          key={m.id}
                          className="truncate rounded bg-[#232737] px-1.5 py-0.5 text-zinc-200"
                        >
                          {m.label}
                        </span>
                      ))}
                      {members.length > 3 && (
                        <span className="shrink-0 text-zinc-400">+{members.length - 3}</span>
                      )}
                    </div>

                    {/* Pines de frontera conectados al exterior */}
                    <div
                      className="grid grid-cols-2 gap-1 py-1.5"
                      style={{ minHeight: `${maxRows * 24 + 8}px` }}
                    >
                      {/* Entradas desde fuera */}
                      <div className="space-y-0">
                        {boundaryPorts.ins.map((bp) => {
                          const targetNode = allNodeById.get(bp.nodeId);
                          const targetCap = targetNode
                            ? getCapabilityDef(targetNode.definitionId, doc)
                            : undefined;
                          const realPort = targetCap?.ports.find((p) => p.id === bp.innerPortId);
                          const liveMatch =
                            wiringSourceNode && wiringSourcePort && targetNode && realPort
                              ? evaluateLivePinComparison(
                                  doc,
                                  wiringSourceNode,
                                  wiringSourcePort,
                                  targetNode,
                                  realPort
                                )
                              : null;
                          const flowColor = PORT_FLOW_COLORS[bp.flow].hex;
                          return (
                            <button
                              key={bp.portId}
                              type="button"
                              data-forge-pin-node={bp.nodeId}
                              data-forge-pin-id={bp.innerPortId}
                              title={liveMatch ? liveMatch.reason : `Entrada externa → ${bp.label}`}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin) return;
                                setWireMenuState(null);
                                const c = clientToCanvas(e.clientX, e.clientY);
                                setWiringOrigin({
                                  nodeId: bp.nodeId,
                                  portId: bp.innerPortId,
                                  label: bp.label,
                                  isDragging: false,
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  cursorCanvasX: c.x,
                                  cursorCanvasY: c.y,
                                });
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin && !wiringOrigin.isDragging) {
                                  tryFinishWiring(bp.nodeId, bp.innerPortId);
                                }
                              }}
                              className={`flex h-[24px] w-full items-center gap-1.5 px-1.5 text-left text-[10px] transition-opacity ${
                                liveMatch?.status === 'incompatible'
                                  ? 'opacity-35'
                                  : liveMatch?.status === 'direct'
                                    ? 'bg-emerald-500/20 text-emerald-100'
                                    : liveMatch?.status === 'adapter'
                                      ? 'bg-cyan-500/20 text-cyan-100'
                                      : 'text-zinc-200 hover:bg-white/5'
                              }`}
                            >
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full border-2"
                                style={{
                                  borderColor: flowColor,
                                  backgroundColor:
                                    bp.connectedExternalCount > 0 ? flowColor : '#10121a',
                                }}
                              />
                              <span className="truncate">{bp.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Salidas hacia fuera */}
                      <div className="space-y-0">
                        {boundaryPorts.outs.map((bp) => {
                          const targetNode = allNodeById.get(bp.nodeId);
                          const targetCap = targetNode
                            ? getCapabilityDef(targetNode.definitionId, doc)
                            : undefined;
                          const realPort = targetCap?.ports.find((p) => p.id === bp.innerPortId);
                          const liveMatch =
                            wiringSourceNode && wiringSourcePort && targetNode && realPort
                              ? evaluateLivePinComparison(
                                  doc,
                                  wiringSourceNode,
                                  wiringSourcePort,
                                  targetNode,
                                  realPort
                                )
                              : null;
                          const flowColor = PORT_FLOW_COLORS[bp.flow].hex;
                          return (
                            <button
                              key={bp.portId}
                              type="button"
                              data-forge-pin-node={bp.nodeId}
                              data-forge-pin-id={bp.innerPortId}
                              title={liveMatch ? liveMatch.reason : `Salida externa ← ${bp.label}`}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin) return;
                                setWireMenuState(null);
                                const c = clientToCanvas(e.clientX, e.clientY);
                                setWiringOrigin({
                                  nodeId: bp.nodeId,
                                  portId: bp.innerPortId,
                                  label: bp.label,
                                  isDragging: false,
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  cursorCanvasX: c.x,
                                  cursorCanvasY: c.y,
                                });
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin && !wiringOrigin.isDragging) {
                                  tryFinishWiring(bp.nodeId, bp.innerPortId);
                                }
                              }}
                              className={`flex h-[24px] w-full items-center justify-end gap-1.5 px-1.5 text-right text-[10px] transition-opacity ${
                                liveMatch?.status === 'incompatible'
                                  ? 'opacity-35'
                                  : liveMatch?.status === 'direct'
                                    ? 'bg-emerald-500/20 text-emerald-100'
                                    : liveMatch?.status === 'adapter'
                                      ? 'bg-cyan-500/20 text-cyan-100'
                                      : 'text-zinc-200 hover:bg-white/5'
                              }`}
                            >
                              <span className="truncate">{bp.label}</span>
                              <span
                                className={`h-2.5 w-2.5 shrink-0 border-2 ${
                                  bp.flow === 'event' ? 'rotate-45 rounded-[2px]' : 'rounded-full'
                                }`}
                                style={{
                                  borderColor: flowColor,
                                  backgroundColor:
                                    bp.connectedExternalCount > 0 ? flowColor : '#10121a',
                                }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Tiras puente externas dentro de una tarjeta padre abierta */}
              {externalBridges.map((br) => (
                <div
                  key={`br_strip_${br.connId}`}
                  data-bp-card="1"
                  style={{ left: br.bridgeX, top: br.bridgeY, width: 186, height: 54 }}
                  className="absolute flex flex-col justify-between rounded-lg border border-cyan-500/45 bg-[#121a24]/95 px-2.5 py-1.5 text-[10px] shadow-lg"
                >
                  <div className="flex items-center justify-between gap-1 text-cyan-200">
                    <span className="inline-flex items-center gap-1 truncate font-semibold">
                      {br.side === 'left' ? (
                        <ArrowRight className="h-3 w-3 shrink-0 text-cyan-300" />
                      ) : (
                        <ArrowLeft className="h-3 w-3 shrink-0 text-emerald-300" />
                      )}
                      <span className="truncate">
                        {br.externalGroupLabel
                          ? `${br.externalGroupLabel} · ${br.externalNodeLabel}`
                          : br.externalNodeLabel}
                      </span>
                    </span>
                    <button
                      type="button"
                      title="Desconectar cable externo"
                      onClick={() => onRemoveConnection(br.connId)}
                      className="rounded p-0.5 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[9.5px] text-zinc-400">
                    <span className="truncate">{br.externalPortLabel}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenGroupId(br.externalGroupId ?? null);
                        onSelectNode(br.externalNodeId);
                      }}
                      className="shrink-0 font-medium text-cyan-300 hover:underline"
                    >
                      Ver fuera
                    </button>
                  </div>
                </div>
              ))}

              {/* Tarjetas Blueprint arrastrables */}
              {visibleNodes.map((node: ForgeNode) => {
                const cap = getCapabilityDef(node.definitionId, doc);
                const theme = FORGE_CATEGORY_THEMES[cap?.category ?? 'entidades'];
                const selected = selectedNodeIds.includes(node.id) || node.id === selectedNodeId;
                const ports = cap?.ports ?? [];
                const inPorts = ports.filter((p) => p.direction === 'in');
                const outPorts = ports.filter((p) => p.direction === 'out');
                const maxRows = Math.max(1, inPorts.length, outPorts.length);
                const nodeDiags = diagnosticsByNodeId.get(node.id) ?? [];
                const fixableDiag = nodeDiags.find((d) => Boolean(d.quickFix));
                const hasError = nodeDiags.some((d) => d.severity === 'error');
                const hasWarn = nodeDiags.some((d) => d.severity === 'warning');
                const connectedInCount = doc.connections.filter((c) => c.to.nodeId === node.id).length;
                const connectedOutCount = doc.connections.filter((c) => c.from.nodeId === node.id).length;
                const isPositiveNode = connectedInCount > 0 || connectedOutCount > 0;

                const activeOriginId = wiringOrigin?.nodeId ?? wireMenuState?.originNodeId;
                const activeOriginPortId = wiringOrigin?.portId ?? wireMenuState?.originPortId;
                const wiringSourceNode = activeOriginId ? allNodeById.get(activeOriginId) : undefined;
                const wiringSourcePort =
                  activeOriginPortId && wiringSourceNode
                    ? getCapabilityDef(wiringSourceNode.definitionId, doc)?.ports.find(
                        (p) => p.id === activeOriginPortId
                      )
                    : undefined;

                return (
                  <div
                    key={node.id}
                    data-bp-card="1"
                    data-testid={`forge-node-${node.id}`}
                    style={{ left: node.position.x, top: node.position.y, width: BLUEPRINT_CARD_WIDTH }}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                        onToggleNodeSelection(node.id);
                        return;
                      }
                      if (!nodeDragRef.current?.moved) {
                        onSelectNode(node.id);
                      }
                    }}
                    onDoubleClick={() => onEditNodeProperties(node.id)}
                    className={`absolute select-none rounded-lg border bg-[#171923] shadow-xl transition-shadow ${
                      selected
                        ? 'border-blue-400 ring-2 ring-blue-500/35'
                        : hasError
                          ? 'border-red-500/70'
                          : hasWarn
                            ? 'border-amber-500/60'
                            : isPositiveNode
                              ? 'border-emerald-500/40'
                              : theme.borderIdle
                    }`}
                  >
                    {/* Cabecera coloreada arrastrable estilo Unreal Blueprint */}
                    <div
                      onPointerDown={(e) => {
                        if (canvasTool === 'hand' || spacePanHeld || e.button === 1) return;
                        if ((e.target as HTMLElement).closest('button')) return;
                        e.stopPropagation();
                        if (e.ctrlKey || e.metaKey || e.shiftKey) {
                          return;
                        }
                        const dragGroupIds = selectedNodeIds.includes(node.id)
                          ? selectedNodeIds
                          : [node.id];
                        if (!selectedNodeIds.includes(node.id)) {
                          onSelectNode(node.id);
                        }
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        const startPositions: Record<string, { x: number; y: number }> = {};
                        for (const id of dragGroupIds) {
                          const targetNode = allNodeById.get(id);
                          if (targetNode) {
                            startPositions[id] = {
                              x: targetNode.position.x,
                              y: targetNode.position.y,
                            };
                          }
                        }
                        nodeDragRef.current = {
                          primaryNodeId: node.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          moved: false,
                          startPositions,
                        };
                      }}
                      className={`flex h-[34px] items-center justify-between gap-1.5 rounded-t-[7px] border-b border-white/10 px-2.5 ${theme.headerBg} ${
                        canvasTool === 'hand' || spacePanHeld ? 'cursor-grab' : 'cursor-move'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${theme.dotClass}`}
                          aria-hidden="true"
                        />
                        <span className={`truncate text-xs font-semibold ${theme.headerText}`}>
                          {node.label}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Editar ${node.label}`}
                          title="Editar parámetros (o doble clic)"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditNodeProperties(node.id);
                          }}
                          className="rounded p-1 text-zinc-300/80 hover:bg-white/10 hover:text-white"
                        >
                          <Sliders className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={node.locked ? `Desbloquear ${node.label}` : `Bloquear ${node.label}`}
                          aria-pressed={node.locked}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateDocument((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === node.id ? { ...n, locked: !n.locked } : n
                              ),
                            }));
                          }}
                          title={node.locked ? 'Bloqueado en variaciones' : 'Libre para variaciones'}
                          className={`rounded p-1 ${
                            node.locked ? 'text-amber-300' : 'text-zinc-300/70 hover:text-white'
                          }`}
                        >
                          {node.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Eliminar ${node.label}`}
                          title="Eliminar tarjeta"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveNode(node.id);
                          }}
                          className="rounded p-1 text-zinc-300/70 hover:bg-red-500/20 hover:text-red-300"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Resumen limpio de configuración */}
                    <div className="flex h-[24px] items-center justify-between border-b border-[#242736] px-2.5 text-[10px] text-zinc-400">
                      <span className="truncate font-mono tabular-nums">
                        {formatNodeSummaryLine(node, cap)}
                      </span>
                      {cap?.kind === 'custom-code' && (
                        <span className="shrink-0 font-mono text-cyan-300">JS</span>
                      )}
                    </div>

                    {/* Pines Blueprint: Entradas a la izquierda, Salidas a la derecha */}
                    <div
                      className="grid grid-cols-2 gap-1 py-1.5"
                      style={{ minHeight: `${maxRows * 24 + 8}px` }}
                    >
                      {/* Columna Izquierda (Entradas) */}
                      <div className="space-y-0">
                        {inPorts.map((port) => {
                          const isConnected = doc.connections.some(
                            (c) => c.to.nodeId === node.id && c.to.portId === port.id
                          );
                          const liveMatch =
                            wiringSourceNode && wiringSourcePort
                              ? evaluateLivePinComparison(
                                  doc,
                                  wiringSourceNode,
                                  wiringSourcePort,
                                  node,
                                  port
                                )
                              : null;
                          const isOrigin =
                            wiringOrigin?.nodeId === node.id && wiringOrigin?.portId === port.id;
                          const flowColor = PORT_FLOW_COLORS[port.flow].hex;

                          return (
                            <button
                              key={port.id}
                              type="button"
                              data-forge-pin-node={node.id}
                              data-forge-pin-id={port.id}
                              title={
                                liveMatch
                                  ? liveMatch.reason
                                  : `Entrada (${PORT_FLOW_COLORS[port.flow].label}): ${port.label}`
                              }
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin) return;
                                setWireMenuState(null);
                                const c = clientToCanvas(e.clientX, e.clientY);
                                setWiringOrigin({
                                  nodeId: node.id,
                                  portId: port.id,
                                  label: `${node.label}.${port.label}`,
                                  isDragging: false,
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  cursorCanvasX: c.x,
                                  cursorCanvasY: c.y,
                                });
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin && !wiringOrigin.isDragging) {
                                  tryFinishWiring(node.id, port.id);
                                }
                              }}
                              className={`flex h-[24px] w-full items-center gap-1.5 px-1.5 text-left text-[10.5px] transition-opacity ${
                                liveMatch?.status === 'incompatible'
                                  ? 'opacity-35'
                                  : liveMatch?.status === 'direct'
                                    ? 'bg-emerald-500/20 text-emerald-100'
                                    : liveMatch?.status === 'adapter'
                                      ? 'bg-cyan-500/20 text-cyan-100'
                                      : isOrigin
                                        ? 'bg-blue-500/25 text-white'
                                        : 'text-zinc-300 hover:bg-white/5'
                              }`}
                            >
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full border-2 transition-transform"
                                style={{
                                  borderColor:
                                    liveMatch?.status === 'direct'
                                      ? '#10b981'
                                      : liveMatch?.status === 'adapter'
                                        ? '#38bdf8'
                                        : flowColor,
                                  backgroundColor: isConnected ? flowColor : '#10121a',
                                  transform:
                                    liveMatch?.status === 'direct' || liveMatch?.status === 'adapter'
                                      ? 'scale(1.25)'
                                      : undefined,
                                }}
                              />
                              <span className="truncate">{port.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Columna Derecha (Salidas) */}
                      <div className="space-y-0">
                        {outPorts.map((port) => {
                          const isConnected = doc.connections.some(
                            (c) => c.from.nodeId === node.id && c.from.portId === port.id
                          );
                          const liveMatch =
                            wiringSourceNode && wiringSourcePort
                              ? evaluateLivePinComparison(
                                  doc,
                                  wiringSourceNode,
                                  wiringSourcePort,
                                  node,
                                  port
                                )
                              : null;
                          const isOrigin =
                            wiringOrigin?.nodeId === node.id && wiringOrigin?.portId === port.id;
                          const flowColor = PORT_FLOW_COLORS[port.flow].hex;

                          return (
                            <button
                              key={port.id}
                              type="button"
                              data-forge-pin-node={node.id}
                              data-forge-pin-id={port.id}
                              title={
                                liveMatch
                                  ? liveMatch.reason
                                  : `Salida (${PORT_FLOW_COLORS[port.flow].label}): ${port.label}`
                              }
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin) return;
                                setWireMenuState(null);
                                const c = clientToCanvas(e.clientX, e.clientY);
                                setWiringOrigin({
                                  nodeId: node.id,
                                  portId: port.id,
                                  label: `${node.label}.${port.label}`,
                                  isDragging: false,
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  cursorCanvasX: c.x,
                                  cursorCanvasY: c.y,
                                });
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (wiringOrigin && !wiringOrigin.isDragging) {
                                  tryFinishWiring(node.id, port.id);
                                }
                              }}
                              className={`flex h-[24px] w-full items-center justify-end gap-1.5 px-1.5 text-right text-[10.5px] transition-opacity ${
                                liveMatch?.status === 'incompatible'
                                  ? 'opacity-35'
                                  : liveMatch?.status === 'direct'
                                    ? 'bg-emerald-500/20 text-emerald-100'
                                    : liveMatch?.status === 'adapter'
                                      ? 'bg-cyan-500/20 text-cyan-100'
                                      : isOrigin
                                        ? 'bg-blue-500/25 text-white'
                                        : 'text-zinc-300 hover:bg-white/5'
                              }`}
                            >
                              <span className="truncate">{port.label}</span>
                              <span
                                className={`h-2.5 w-2.5 shrink-0 border-2 transition-transform ${
                                  port.flow === 'event' ? 'rotate-45 rounded-[2px]' : 'rounded-full'
                                }`}
                                style={{
                                  borderColor:
                                    liveMatch?.status === 'direct'
                                      ? '#10b981'
                                      : liveMatch?.status === 'adapter'
                                        ? '#38bdf8'
                                        : flowColor,
                                  backgroundColor: isConnected ? flowColor : '#10121a',
                                  transform:
                                    liveMatch?.status === 'direct' || liveMatch?.status === 'adapter'
                                      ? 'scale(1.25)'
                                      : undefined,
                                }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Botón rápido de auto-corrección directo en la tarjeta si le falta algo */}
                    {(hasError || hasWarn) && (
                      <div className="flex items-center justify-between gap-1.5 rounded-b-[7px] border-t border-amber-500/25 bg-amber-950/30 px-2.5 py-1 text-[10px]">
                        <span className="flex items-center gap-1 truncate text-amber-200">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            {nodeDiags[0]?.explanation}
                          </span>
                        </span>
                        {fixableDiag && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onApplyQuickFix(fixableDiag);
                            }}
                            className="shrink-0 rounded bg-emerald-600 px-1.5 py-0.5 font-semibold text-white hover:bg-emerald-500"
                          >
                            Corregir
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Recuadro azul de selección múltiple (Marquee) */}
              {marqueeRect && (
                <div
                  data-testid="forge-marquee-rect"
                  style={{
                    left: Math.min(marqueeRect.x1, marqueeRect.x2),
                    top: Math.min(marqueeRect.y1, marqueeRect.y2),
                    width: Math.abs(marqueeRect.x2 - marqueeRect.x1),
                    height: Math.abs(marqueeRect.y2 - marqueeRect.y1),
                  }}
                  className="pointer-events-none absolute z-30 rounded border-2 border-blue-400 bg-blue-500/15"
                />
              )}
            </div>

            {/* Menú flotante inteligente en la punta del cable soltado */}
            {wireMenuState && (
              <ForgeWireContextMenu
                doc={doc}
                state={wireMenuState}
                viewportSize={{
                  width: viewportRef.current?.clientWidth ?? 900,
                  height: viewportRef.current?.clientHeight ?? 600,
                }}
                onSelectExisting={(targetNodeId, targetPortId, bridge) => {
                  if (bridge && onBridgeExistingFromPin) {
                    onBridgeExistingFromPin(
                      wireMenuState.originNodeId,
                      wireMenuState.originPortId,
                      targetNodeId,
                      targetPortId,
                      bridge,
                      { x: wireMenuState.canvasX, y: wireMenuState.canvasY }
                    );
                    setWireMenuState(null);
                    return;
                  }
                  const oNode = doc.nodes.find((n) => n.id === wireMenuState.originNodeId);
                  const oCap = oNode ? getCapabilityDef(oNode.definitionId, doc) : undefined;
                  const oPort = oCap?.ports.find((p) => p.id === wireMenuState.originPortId);
                  if (oPort?.direction === 'out') {
                    onConnectPorts(
                      wireMenuState.originNodeId,
                      wireMenuState.originPortId,
                      targetNodeId,
                      targetPortId
                    );
                  } else {
                    onConnectPorts(
                      targetNodeId,
                      targetPortId,
                      wireMenuState.originNodeId,
                      wireMenuState.originPortId
                    );
                  }
                  setWireMenuState(null);
                }}
                onSelectSpawn={(capId, targetPortId, dropCanvasPos, companion) => {
                  onSpawnAndConnectFromPin(
                    wireMenuState.originNodeId,
                    wireMenuState.originPortId,
                    capId,
                    targetPortId,
                    dropCanvasPos,
                    companion
                  );
                  setWireMenuState(null);
                }}
                onOpenCustomCardBuilder={onOpenCustomCardBuilder}
                onClose={() => setWireMenuState(null)}
              />
            )}
          </div>
        )}

        {activeTab === 'reglas' && (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="mx-auto max-w-4xl space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Reglas en lenguaje natural (CUANDO → SI → ENTONCES)
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Compilan directamente a GameMechanic reales de NEXUS sin ocultar la lógica.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onInsertCapabilityById('rule.custom')}
                    className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Nueva regla</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNativeMechanics}
                    className="inline-flex items-center gap-1 rounded border border-[#343440] bg-[#202028] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#2a2a35]"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Mecánicas nativas</span>
                  </button>
                </div>
              </div>

              {ruleNodes.length === 0 ? (
                <div className="rounded border border-dashed border-[#343440] bg-[#161822] p-5 text-center text-zinc-400">
                  No hay nodos de regla explícitos aún. Pulsa &quot;Nueva regla&quot; o conecta tarjetas en el Lienzo Blueprint.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {ruleNodes.map((rn) => {
                    const mechPreview = rn.ruleSpec
                      ? {
                          id: rn.ruleSpec.id,
                          name: rn.ruleSpec.name,
                          enabled: rn.enabled,
                          trigger: rn.ruleSpec.trigger,
                          conditionCombinator: rn.ruleSpec.conditionCombinator,
                          conditions: rn.ruleSpec.conditions,
                          conditionGroup: rn.ruleSpec.conditionGroup,
                          actions: rn.ruleSpec.actions,
                          elseActions: rn.ruleSpec.elseActions,
                          executionMode: rn.ruleSpec.executionMode,
                          cooldownSec: rn.ruleSpec.cooldownSec,
                          priority: rn.ruleSpec.priority ?? 0,
                        }
                      : null;

                    return (
                      <div
                        key={rn.id}
                        className="rounded-lg border border-[#2f2f39] bg-[#171923] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onEditNodeProperties(rn.id)}
                            className="font-semibold text-zinc-100 hover:text-blue-300"
                          >
                            {rn.label}
                          </button>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-mono text-zinc-400">
                              Cooldown: {Number(rn.ruleSpec?.cooldownSec ?? rn.config.cooldownSec ?? 0)}s
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateDocument((prev) => ({
                                  ...prev,
                                  nodes: prev.nodes.map((n) =>
                                    n.id === rn.id ? { ...n, enabled: !n.enabled } : n
                                  ),
                                }))
                              }
                              className={`rounded px-2 py-0.5 ${
                                rn.enabled
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-zinc-700 text-zinc-400'
                              }`}
                            >
                              {rn.enabled ? 'Activa' : 'Pausada'}
                            </button>
                          </div>
                        </div>
                        <p className="rounded border border-[#272732] bg-[#11131b] px-2.5 py-2 font-mono text-[11px] text-cyan-200">
                          {mechPreview
                            ? formatRuleNaturalSentence(mechPreview, [])
                            : `CUANDO se active "${rn.label}" → ENTONCES ejecuta su acción configurada.`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'ejecucion' && (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-1 gap-4 text-xs lg:grid-cols-2">
              <div className="space-y-3">
                <div className="rounded-lg border border-[#2e2e36] bg-[#171923] p-3 space-y-2.5">
                  <div>
                    <h3 className="font-semibold text-zinc-100">{simSessionSummary.runtimeLabel}</h3>
                    <p className="text-[11px] text-zinc-400">{simSessionSummary.honestyBanner}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onStartOrResetSim}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      {simSessionSummary.active ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{simSessionSummary.active ? 'Reiniciar' : 'Iniciar sesión'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStepSim(1)}
                      className="inline-flex items-center gap-1 rounded border border-[#32323d] bg-[#212128] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#2a2a35]"
                    >
                      <StepForward className="h-3.5 w-3.5" />
                      <span>+1 Tick</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStepSim(30, { right: true })}
                      className="rounded border border-[#32323d] bg-[#212128] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#2a2a35]"
                    >
                      Avanzar 0.5s →
                    </button>
                    <button
                      type="button"
                      onClick={() => onStepSim(30, { right: true, jump: true })}
                      className="rounded border border-[#32323d] bg-[#212128] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#2a2a35]"
                    >
                      Saltar +0.5s
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded border border-[#2a2a33] bg-[#121217] p-2 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="text-zinc-500">Tick:</span> {simSessionSummary.tick}
                    </div>
                    <div>
                      <span className="text-zinc-500">Tiempo:</span> {simSessionSummary.timeSec}s
                    </div>
                    <div>
                      <span className="text-zinc-500">Estado:</span>{' '}
                      <span className="text-emerald-300">{simSessionSummary.outcome}</span>
                    </div>
                  </div>

                  {Object.keys(simSessionSummary.variables).length > 0 && (
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {Object.entries(simSessionSummary.variables).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded border border-[#2e2e38] bg-[#14141a] px-2 py-0.5 font-mono tabular-nums text-zinc-200"
                        >
                          {k}: <strong>{String(v)}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-[#2e2e36] bg-[#171923] p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <Bot className="h-4 w-4 text-sky-400" />
                    <h3 className="font-semibold text-zinc-100">
                      Agentes de prueba clásicos
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {BOT_PROFILES_META.map((b) => (
                      <button
                        key={b.profile}
                        type="button"
                        title={b.description}
                        onClick={() => onRunBotProfile(b.profile)}
                        className="rounded border border-[#30303b] bg-[#12141c] px-2 py-1.5 text-left text-[11px] text-zinc-200 hover:border-sky-500/60"
                      >
                        Probar: <strong>{b.label}</strong>
                      </button>
                    ))}
                  </div>

                  {lastSimSuite && lastSimSuite.botReports.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {lastSimSuite.botReports.map((rep: BotRunResult, idx) => (
                        <div
                          key={`${rep.profile}_${idx}`}
                          className="rounded border border-[#2c2c35] bg-[#12141c] p-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span className="text-zinc-100">{rep.profile}</span>
                            <span className="font-mono text-[10px] text-emerald-300">
                              {rep.outcome} · {rep.ticksSimulated} ticks · {rep.runtimeModeUsed}
                            </span>
                          </div>
                          <p className="mt-0.5 text-zinc-400">
                            Recursos: {rep.resourcesCollected}/{rep.resourcesTotal} · Daño: {rep.damageEvents} · Bucles:{' '}
                            {rep.loopDetected ? 'Sí' : 'No'} · Bloqueo: {rep.deadlockDetected ? 'Sí' : 'No'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-lg border border-[#2e2e36] bg-[#171923] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      <h3 className="font-semibold text-zinc-100">
                        Variaciones y Auto-comparación (MAP-Elites)
                      </h3>
                    </div>
                    {isGeneratingVariations ? (
                      <button
                        type="button"
                        onClick={onStopVariations}
                        className="inline-flex items-center gap-1 rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <Square className="h-3 w-3" />
                        <span>Detener</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onGenerateBatchVariations}
                        className="inline-flex items-center gap-1 rounded bg-amber-600/25 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-600/40"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{doc.variants.length > 0 ? 'Continuar búsqueda' : 'Generar lote (4)'}</span>
                      </button>
                    )}
                  </div>

                  {doc.variants.length === 0 ? (
                    <p className="text-[11px] text-zinc-400">
                      Genera variaciones deterministas con la semilla actual manteniendo tus tarjetas bloqueadas.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {doc.variants.map((v) => (
                        <div
                          key={v.id}
                          className={`rounded border p-2.5 ${
                            doc.activeVariantId === v.id
                              ? 'border-blue-500/60 bg-blue-950/20'
                              : 'border-[#2f2f38] bg-[#12141c]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-zinc-100">
                              {v.label}{' '}
                              <span className="font-mono text-[10px] text-zinc-400">
                                (semilla {v.seed})
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setComparingVariantId(v.id)}
                                className="inline-flex items-center gap-1 rounded border border-[#32323d] px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-[#24242f]"
                              >
                                <GitCompare className="h-3 w-3" />
                                <span>Comparar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onApplyVariant(v)}
                                className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-500"
                              >
                                Adoptar
                              </button>
                            </div>
                          </div>
                          <p className="mt-1 text-[11px] text-zinc-400">{v.mutationSummary}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {comparingVariant && comparisonDiff && (
                    <div className="rounded border border-[#32323f] bg-[#121217] p-2.5 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-zinc-200">
                          Comparativa contra {comparingVariant.label}
                        </span>
                        {comparingVariant.snapshot.nodes.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onMergeVariantNodes(
                                comparingVariant,
                                comparingVariant.snapshot.nodes.slice(0, 2).map((n) => n.id)
                              )
                            }
                            className="rounded bg-emerald-600/25 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-600/40"
                          >
                            Fusionar compatibles
                          </button>
                        )}
                      </div>
                      <p className="text-zinc-400">
                        Añadidos: {comparisonDiff.addedNodes.length} · Quitados:{' '}
                        {comparisonDiff.removedNodes.length} · Ajustados:{' '}
                        {comparisonDiff.modifiedParams.length}
                      </p>
                      {comparisonDiff.modifiedParams.slice(0, 4).map((mp, idx) => (
                        <div key={idx} className="font-mono text-[10px] text-cyan-200">
                          {mp.nodeLabel}.{mp.paramKey}: {mp.fromVal} → {mp.toVal}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'guiada' && (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="mx-auto max-w-4xl space-y-4 text-xs">
              <section className="rounded-lg border border-[#2e2e36] bg-[#171923] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-200">
                      Perfil de intención para variaciones
                    </h3>
                    <p className="text-[11px] text-cyan-300">
                      {describeForgeIntentInSpanish(doc.intent)}
                    </p>
                  </div>
                  <select
                    aria-label="Modo de interacción"
                    value={doc.intent.interactionMode}
                    onChange={(e) =>
                      onUpdateDocument((prev) => ({
                        ...prev,
                        intent: {
                          ...prev.intent,
                          interactionMode: e.target.value as ForgeIntent['interactionMode'],
                        },
                      }))
                    }
                    className="rounded border border-[#32323d] bg-[#121217] px-2 py-1 text-[11px]"
                  >
                    <option value="solo">Un jugador</option>
                    <option value="local">Multijugador local</option>
                    <option value="network">Red</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      { key: 'pace', label: 'Ritmo' },
                      { key: 'exploration', label: 'Exploración' },
                      { key: 'challenge', label: 'Desafío' },
                      { key: 'tacticalDepth', label: 'Táctica' },
                      { key: 'economyWeight', label: 'Economía' },
                      { key: 'controlComplexity', label: 'Controles' },
                    ] as Array<{ key: keyof ForgeIntent; label: string }>
                  ).map((axis) => (
                    <label key={axis.key} className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-zinc-300">{axis.label}</span>
                        <span className="font-mono tabular-nums text-zinc-400">
                          {String(doc.intent[axis.key])}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Number(doc.intent[axis.key])}
                        onChange={(e) => updateIntentAxis(axis.key, Number(e.target.value))}
                        className="w-full accent-blue-500"
                      />
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2b2b34] pt-2">
                  <span className="text-[11px] text-zinc-400">Restricciones:</span>
                  {['sin combate', 'sin temporizadores', 'una sola escena', 'control táctil'].map((preset) => {
                    const active = doc.intent.constraints.includes(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateDocument((prev) => ({
                            ...prev,
                            intent: {
                              ...prev.intent,
                              constraints: active
                                ? prev.intent.constraints.filter((c) => c !== preset)
                                : [...prev.intent.constraints, preset],
                            },
                          }))
                        }
                        className={`rounded border px-2 py-0.5 text-[11px] ${
                          active
                            ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                            : 'border-[#31313c] bg-[#131318] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                  <div className="ml-auto flex items-center gap-1">
                    <input
                      type="text"
                      value={newConstraintText}
                      onChange={(e) => setNewConstraintText(e.target.value)}
                      placeholder="Otra restricción..."
                      aria-label="Nueva restricción"
                      className="rounded border border-[#31313c] bg-[#121217] px-2 py-0.5 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = newConstraintText.trim();
                        if (!val) return;
                        onUpdateDocument((prev) => ({
                          ...prev,
                          intent: {
                            ...prev.intent,
                            constraints: prev.intent.constraints.includes(val)
                              ? prev.intent.constraints
                              : [...prev.intent.constraints, val],
                          },
                        }));
                        setNewConstraintText('');
                      }}
                      className="rounded bg-[#282834] px-2 py-0.5 text-[11px] hover:bg-blue-600"
                    >
                      Añadir
                    </button>
                  </div>
                </div>
              </section>

              <section className="rounded-lg border border-[#2e2e36] bg-[#171923] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Target className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-200">
                      Objetivos y dependencias (Planificador hacia atrás)
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newGoalText}
                      onChange={(e) => setNewGoalText(e.target.value)}
                      placeholder="Ej: Abrir salida con llaves"
                      aria-label="Nuevo objetivo de juego"
                      className="w-52 rounded border border-[#31313c] bg-[#121217] px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const label = newGoalText.trim();
                        if (!label) return;
                        const goal: ForgeGoalDef = {
                          id: createId('fgoal'),
                          label,
                          expression: 'puntos >= 1',
                          kind: 'win',
                          variableName: 'puntos',
                          operator: '>=',
                          targetValue: 1,
                        };
                        onUpdateDocument((prev) => ({ ...prev, goals: [...prev.goals, goal] }));
                        setNewGoalText('');
                      }}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600/25 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-600/40"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Agregar meta</span>
                    </button>
                  </div>
                </div>

                {goalPlans.length === 0 ? (
                  <p className="text-[11px] text-zinc-400">
                    Sin metas aún. Añade una arriba o arrastra tarjetas de Objetivo desde el panel derecho.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {goalPlans.map((plan, idx) => (
                      <div
                        key={`${plan.goalTitle}_${idx}`}
                        className="rounded border border-[#2f2f39] bg-[#12141c] p-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-zinc-100">{plan.goalTitle}</span>
                          <span
                            className={`font-mono text-[10px] ${
                              plan.allSatisfied ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {plan.allSatisfied ? 'Completo' : 'Faltan piezas'}
                          </span>
                        </div>
                        <ul className="mt-2 space-y-1">
                          {plan.steps.map((st, sIdx) => (
                            <li key={sIdx} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className={st.satisfied ? 'text-zinc-300' : 'text-amber-200'}>
                                {st.satisfied ? '✓ ' : '○ '}
                                <strong>{st.requirement}:</strong> {st.detail}
                              </span>
                              {!st.satisfied && st.capabilitySuggestionId && (
                                <button
                                  type="button"
                                  onClick={() => onInsertCapabilityById(st.capabilitySuggestionId!)}
                                  className="shrink-0 rounded bg-blue-600/25 px-2 py-0.5 text-[10px] font-medium text-blue-200 hover:bg-blue-600/40"
                                >
                                  + Añadir
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {autoWireExplanations.length > 0 && (
                <section className="rounded-lg border border-cyan-500/30 bg-cyan-950/15 p-3 space-y-1">
                  <h3 className="text-[11px] font-semibold text-cyan-200">
                    Últimas conexiones automáticas explicadas
                  </h3>
                  <ul className="space-y-1 text-[11px] text-zinc-300">
                    {autoWireExplanations.map((ex) => (
                      <li key={ex.connectionId}>
                        <strong>
                          {ex.fromLabel} → {ex.toLabel}
                        </strong>
                        : {ex.explanation}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
