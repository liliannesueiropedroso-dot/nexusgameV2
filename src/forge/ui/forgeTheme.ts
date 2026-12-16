import type { GroupBoundaryPort } from '../graph/graphOperations';
import { evaluatePortCompatibility } from '../graph/portMatcher';
import type {
  ForgeCapabilityDef,
  ForgeCategoryId,
  ForgeDocument,
  ForgeGroupDef,
  ForgeNode,
  ForgePortDef,
  PortFlow,
} from '../model/forgeTypes';

export interface CategoryColorTheme {
  accentHex: string;
  headerBg: string;
  headerText: string;
  borderIdle: string;
  dotClass: string;
  shortLabel: string;
}

export const FORGE_CATEGORY_THEMES: Record<ForgeCategoryId, CategoryColorTheme> = {
  entidades: {
    accentHex: '#10b981',
    headerBg: 'bg-emerald-950/75',
    headerText: 'text-emerald-200',
    borderIdle: 'border-emerald-500/35',
    dotClass: 'bg-emerald-400',
    shortLabel: 'Entidades',
  },
  movimiento: {
    accentHex: '#0ea5e9',
    headerBg: 'bg-sky-950/75',
    headerText: 'text-sky-200',
    borderIdle: 'border-sky-500/35',
    dotClass: 'bg-sky-400',
    shortLabel: 'Movimiento',
  },
  interaccion: {
    accentHex: '#14b8a6',
    headerBg: 'bg-teal-950/75',
    headerText: 'text-teal-200',
    borderIdle: 'border-teal-500/35',
    dotClass: 'bg-teal-400',
    shortLabel: 'Interacción',
  },
  combate: {
    accentHex: '#f43f5e',
    headerBg: 'bg-rose-950/75',
    headerText: 'text-rose-200',
    borderIdle: 'border-rose-500/35',
    dotClass: 'bg-rose-400',
    shortLabel: 'Combate',
  },
  estado: {
    accentHex: '#f59e0b',
    headerBg: 'bg-amber-950/75',
    headerText: 'text-amber-200',
    borderIdle: 'border-amber-500/35',
    dotClass: 'bg-amber-400',
    shortLabel: 'Estado',
  },
  economia: {
    accentHex: '#eab308',
    headerBg: 'bg-yellow-950/70',
    headerText: 'text-yellow-200',
    borderIdle: 'border-yellow-500/35',
    dotClass: 'bg-yellow-400',
    shortLabel: 'Economía',
  },
  tiempo: {
    accentHex: '#a855f7',
    headerBg: 'bg-purple-950/75',
    headerText: 'text-purple-200',
    borderIdle: 'border-purple-500/35',
    dotClass: 'bg-purple-400',
    shortLabel: 'Tiempo',
  },
  presentacion: {
    accentHex: '#6366f1',
    headerBg: 'bg-indigo-950/75',
    headerText: 'text-indigo-200',
    borderIdle: 'border-indigo-500/35',
    dotClass: 'bg-indigo-400',
    shortLabel: 'Cámara y UI',
  },
  sistemico: {
    accentHex: '#f97316',
    headerBg: 'bg-orange-950/75',
    headerText: 'text-orange-200',
    borderIdle: 'border-orange-500/35',
    dotClass: 'bg-orange-400',
    shortLabel: 'Reglas y Metas',
  },
  compuestos: {
    accentHex: '#3b82f6',
    headerBg: 'bg-blue-950/75',
    headerText: 'text-blue-200',
    borderIdle: 'border-blue-500/35',
    dotClass: 'bg-blue-400',
    shortLabel: 'Bloques Rápidos',
  },
  personalizadas: {
    accentHex: '#06b6d4',
    headerBg: 'bg-cyan-950/75',
    headerText: 'text-cyan-200',
    borderIdle: 'border-cyan-500/35',
    dotClass: 'bg-cyan-400',
    shortLabel: 'Tarjetas Código JS',
  },
};

export const PORT_FLOW_COLORS: Record<PortFlow, { hex: string; label: string }> = {
  event: { hex: '#38bdf8', label: 'Evento' },
  capability: { hex: '#10b981', label: 'Actor / Capacidad' },
  control: { hex: '#60a5fa', label: 'Control' },
  data: { hex: '#f59e0b', label: 'Datos' },
  visual: { hex: '#a78bfa', label: 'Visual / HUD' },
};

export type LivePinMatchStatus = 'same' | 'direct' | 'adapter' | 'incompatible';

export interface LivePinMatchResult {
  status: LivePinMatchStatus;
  reason: string;
  adapterName?: string;
}

/**
 * Compara en vivo dos pines mientras el usuario arrastra o selecciona un cable Blueprint,
 * resaltando conexiones positivas directas (verde), adaptadas (cian) o incompatibles con su razón.
 */
export function evaluateLivePinComparison(
  doc: ForgeDocument,
  sourceNode: ForgeNode,
  sourcePort: ForgePortDef,
  targetNode: ForgeNode,
  targetPort: ForgePortDef
): LivePinMatchResult {
  if (sourceNode.id === targetNode.id && sourcePort.id === targetPort.id) {
    return { status: 'same', reason: 'Puerto de origen activo' };
  }
  if (sourceNode.id === targetNode.id) {
    return { status: 'incompatible', reason: 'Misma tarjeta' };
  }
  if (sourcePort.direction === targetPort.direction) {
    return {
      status: 'incompatible',
      reason:
        sourcePort.direction === 'out'
          ? 'Necesita un pin de entrada (izquierda)'
          : 'Necesita un pin de salida (derecha)',
    };
  }

  const check =
    sourcePort.direction === 'out'
      ? evaluatePortCompatibility(doc, sourceNode, sourcePort, targetNode, targetPort)
      : evaluatePortCompatibility(doc, targetNode, targetPort, sourceNode, sourcePort);

  if (!check.compatible) {
    return { status: 'incompatible', reason: check.explanation };
  }
  if (check.adapter) {
    return {
      status: 'adapter',
      adapterName: check.adapter.name,
      reason: `Auto-adapta (${check.adapter.name})`,
    };
  }
  return {
    status: 'direct',
    reason: check.explanation,
  };
}

export const BLUEPRINT_CARD_WIDTH = 248;
const CARD_HEADER_HEIGHT = 34;
const CARD_SUMMARY_HEIGHT = 24;
const PIN_ROW_HEIGHT = 24;

/**
 * Calcula la coordenada exacta (x, y) de cada pin en la tarjeta Blueprint
 * para que las curvas Bezier entren y salgan exactamente de su conector circular/flecha.
 */
export function getBlueprintPinAnchor(
  node: ForgeNode,
  cap: ForgeCapabilityDef | undefined,
  portId: string
): { x: number; y: number; direction: 'in' | 'out' } {
  const ports = cap?.ports ?? [];
  const ins = ports.filter((p) => p.direction === 'in');
  const outs = ports.filter((p) => p.direction === 'out');

  const inIdx = ins.findIndex((p) => p.id === portId);
  if (inIdx >= 0) {
    return {
      x: node.position.x + 8,
      y: node.position.y + CARD_HEADER_HEIGHT + CARD_SUMMARY_HEIGHT + 12 + inIdx * PIN_ROW_HEIGHT,
      direction: 'in',
    };
  }

  const outIdx = outs.findIndex((p) => p.id === portId);
  if (outIdx >= 0) {
    return {
      x: node.position.x + BLUEPRINT_CARD_WIDTH - 8,
      y: node.position.y + CARD_HEADER_HEIGHT + CARD_SUMMARY_HEIGHT + 12 + outIdx * PIN_ROW_HEIGHT,
      direction: 'out',
    };
  }

  return {
    x: node.position.x + BLUEPRINT_CARD_WIDTH * 0.5,
    y: node.position.y + 48,
    direction: 'out',
  };
}

export const MOTHER_CARD_WIDTH = 276;
const MOTHER_CARD_HEADER_HEIGHT = 36;
const MOTHER_CARD_ACTIONS_HEIGHT = 28;
const MOTHER_CARD_CHIPS_HEIGHT = 24;
const MOTHER_CARD_PIN_TOP =
  MOTHER_CARD_HEADER_HEIGHT + MOTHER_CARD_ACTIONS_HEIGHT + MOTHER_CARD_CHIPS_HEIGHT;

export function getGroupAnchorPosition(
  doc: ForgeDocument,
  group: ForgeGroupDef
): { x: number; y: number } {
  if (
    group.position &&
    Number.isFinite(group.position.x) &&
    Number.isFinite(group.position.y)
  ) {
    return group.position;
  }
  const memberSet = new Set(group.nodeIds);
  const members = doc.nodes.filter((n) => memberSet.has(n.id) || n.groupId === group.id);
  if (members.length === 0) return { x: 120, y: 120 };
  const sumX = members.reduce((acc, m) => acc + m.position.x, 0);
  const sumY = members.reduce((acc, m) => acc + m.position.y, 0);
  return {
    x: Math.round(sumX / members.length),
    y: Math.round(sumY / members.length),
  };
}

export function getCollapsedGroupHeight(boundaryPorts: {
  ins: GroupBoundaryPort[];
  outs: GroupBoundaryPort[];
}): number {
  const rows = Math.max(1, boundaryPorts.ins.length, boundaryPorts.outs.length);
  return MOTHER_CARD_PIN_TOP + 12 + rows * PIN_ROW_HEIGHT;
}

export function getCollapsedGroupPinAnchor(
  doc: ForgeDocument,
  group: ForgeGroupDef,
  boundaryPorts: { ins: GroupBoundaryPort[]; outs: GroupBoundaryPort[] },
  underlyingNodeId: string,
  underlyingPortId: string,
  directionHint?: 'in' | 'out'
): { x: number; y: number; direction: 'in' | 'out' } {
  const pos = getGroupAnchorPosition(doc, group);
  if (directionHint !== 'out') {
    const inIdx = boundaryPorts.ins.findIndex(
      (p) => p.nodeId === underlyingNodeId && p.innerPortId === underlyingPortId
    );
    if (inIdx >= 0) {
      return {
        x: pos.x + 8,
        y: pos.y + MOTHER_CARD_PIN_TOP + 6 + 12 + inIdx * PIN_ROW_HEIGHT,
        direction: 'in',
      };
    }
  }
  if (directionHint !== 'in') {
    const outIdx = boundaryPorts.outs.findIndex(
      (p) => p.nodeId === underlyingNodeId && p.innerPortId === underlyingPortId
    );
    if (outIdx >= 0) {
      return {
        x: pos.x + MOTHER_CARD_WIDTH - 8,
        y: pos.y + MOTHER_CARD_PIN_TOP + 6 + 12 + outIdx * PIN_ROW_HEIGHT,
        direction: 'out',
      };
    }
  }
  return {
    x: directionHint === 'in' ? pos.x + 8 : pos.x + MOTHER_CARD_WIDTH - 8,
    y: pos.y + MOTHER_CARD_PIN_TOP + 18,
    direction: directionHint ?? 'out',
  };
}

export function resolveForgeEndpointAnchor(
  doc: ForgeDocument,
  nodeId: string,
  portId: string,
  direction: 'in' | 'out',
  openGroupId: string | null,
  getCap: (definitionId: string) => ForgeCapabilityDef | undefined,
  getBoundaryPorts: (group: ForgeGroupDef) => { ins: GroupBoundaryPort[]; outs: GroupBoundaryPort[] }
): { x: number; y: number; direction: 'in' | 'out'; collapsedGroupId?: string } | null {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node) return null;

  if (!openGroupId && node.groupId) {
    const grp = doc.groups.find((g) => g.id === node.groupId);
    if (grp?.collapsed) {
      const bp = getBoundaryPorts(grp);
      const anchor = getCollapsedGroupPinAnchor(doc, grp, bp, nodeId, portId, direction);
      return { ...anchor, collapsedGroupId: grp.id };
    }
  }

  const cap = getCap(node.definitionId);
  return getBlueprintPinAnchor(node, cap, portId);
}

/**
 * Resume brevemente la configuración principal de una tarjeta en una línea legible.
 */
export function formatNodeSummaryLine(node: ForgeNode, cap?: ForgeCapabilityDef): string {
  const c = node.config;
  const parts: string[] = [];
  if (typeof c.speed === 'number') parts.push(`Vel ${c.speed}`);
  if (typeof c.jumpForce === 'number') parts.push(`Salto ${c.jumpForce}`);
  if (typeof c.maxHealth === 'number') parts.push(`Salud ${c.maxHealth}`);
  if (typeof c.amount === 'number') parts.push(`×${c.amount}`);
  if (typeof c.targetValue === 'number') parts.push(`Meta ${c.targetValue}`);
  if (typeof c.damage === 'number') parts.push(`Daño ${c.damage}`);
  if (typeof c.intervalSec === 'number') parts.push(`Cada ${c.intervalSec}s`);
  if (typeof c.surviveSec === 'number') parts.push(`${c.surviveSec}s`);
  if (parts.length > 0) return parts.slice(0, 3).join(' · ');
  if (cap) return FORGE_CATEGORY_THEMES[cap.category].shortLabel;
  return node.kind;
}
