import { hashStringFnv1a } from '../../engine/core/deterministicSim';
import {
  FORGE_SCHEMA_VERSION,
  type ForgeCapabilityDef,
  type ForgeConfigPrimitive,
  type ForgeCustomCardDef,
  type ForgeDimension,
  type ForgeDocument,
  type ForgeIntent,
  type ForgeNodeConfig,
  type ForgeParamSchema,
  type ForgePersistedState,
  type ForgeUnknownSchemaDocument,
} from './forgeTypes';

export function createDefaultForgeIntent(): ForgeIntent {
  return {
    pace: 55,
    exploration: 50,
    challenge: 50,
    tacticalDepth: 45,
    socialDepth: 20,
    economyWeight: 40,
    controlComplexity: 40,
    sessionLengthSec: 180,
    interactionMode: 'solo',
    platforms: ['desktop', 'web'],
    constraints: [],
  };
}

export function createEmptyForgeDocument(
  projectId: string,
  dimension: ForgeDimension = '2d',
  seed = 104729
): ForgeDocument {
  return {
    schemaVersion: FORGE_SCHEMA_VERSION,
    projectId,
    dimension,
    seed: sanitizeSeed(seed),
    intent: createDefaultForgeIntent(),
    nodes: [],
    connections: [],
    groups: [],
    goals: [],
    provenance: {
      generatedToNative: {},
      nativeToForge: {},
      nativeHashes: {},
    },
    customCards: [],
    userComposites: [],
    variants: [],
    favoriteCardIds: [],
    recentCardIds: [],
    historyLog: [],
  };
}

export function sanitizeSeed(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(Math.abs(raw)) : 104729;
  return n > 0 ? n : 104729;
}

/** PRNG determinista Mulberry32 para reproducibilidad garantizada por semilla */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isUnknownForgeDocument(doc: ForgePersistedState | undefined): doc is ForgeUnknownSchemaDocument {
  return Boolean(doc && typeof doc === 'object' && 'preservedRaw' in doc);
}

export function isSupportedForgeSchemaVersion(version: unknown): boolean {
  if (typeof version !== 'string') return false;
  return version.startsWith('1.');
}

/**
 * Valida parámetros de un nodo contra su esquema tipado. Rechaza claves arbitrarias no declaradas
 * y normaliza rangos numéricos/tipos.
 */
export function validateNodeConfigAgainstSchema(
  rawConfig: Record<string, unknown>,
  paramsSchema: ForgeParamSchema[]
): { config: ForgeNodeConfig; warnings: string[] } {
  const clean: ForgeNodeConfig = {};
  const warnings: string[] = [];
  const schemaByKey = new Map(paramsSchema.map((p) => [p.key, p]));

  for (const field of paramsSchema) {
    const incoming = rawConfig[field.key];
    clean[field.key] = coerceParamValue(field, incoming, warnings);
  }

  for (const key of Object.keys(rawConfig)) {
    if (!schemaByKey.has(key)) {
      warnings.push(`Parámetro no declarado "${key}" ignorado para mantener tipado estricto.`);
    }
  }

  return { config: clean, warnings };
}

function coerceParamValue(
  field: ForgeParamSchema,
  incoming: unknown,
  warnings: string[]
): ForgeConfigPrimitive {
  if (incoming === undefined || incoming === null) {
    return Array.isArray(field.defaultValue) ? [...field.defaultValue] : field.defaultValue;
  }
  switch (field.type) {
    case 'number': {
      const n = typeof incoming === 'number' ? incoming : Number(incoming);
      if (!Number.isFinite(n)) {
        warnings.push(`Valor inválido en "${field.label}"; restaurado a ${field.defaultValue}.`);
        return field.defaultValue;
      }
      let clamped = n;
      if (field.min !== undefined) clamped = Math.max(field.min, clamped);
      if (field.max !== undefined) clamped = Math.min(field.max, clamped);
      return clamped;
    }
    case 'boolean':
      return Boolean(incoming);
    case 'string':
    case 'color':
    case 'keyCode':
    case 'asset': {
      const s = String(incoming);
      if (field.type === 'string' && field.maxLength !== undefined && s.length > field.maxLength) {
        return s.slice(0, field.maxLength);
      }
      return s;
    }
    case 'enum': {
      const s = String(incoming);
      if (field.options.some((opt) => opt.value === s)) return s;
      warnings.push(`Opción "${s}" no válida en "${field.label}"; restaurada a ${field.defaultValue}.`);
      return field.defaultValue;
    }
    case 'vector': {
      if (Array.isArray(incoming)) {
        const vec = incoming
          .slice(0, field.dimensions)
          .map((v, idx) => (Number.isFinite(Number(v)) ? Number(v) : field.defaultValue[idx] ?? 0));
        while (vec.length < field.dimensions) {
          vec.push(field.defaultValue[vec.length] ?? 0);
        }
        return vec;
      }
      return [...field.defaultValue];
    }
  }
}

export function buildDefaultConfigForCapability(def: Pick<ForgeCapabilityDef, 'params'>): ForgeNodeConfig {
  const out: ForgeNodeConfig = {};
  for (const field of def.params) {
    out[field.key] = Array.isArray(field.defaultValue) ? [...field.defaultValue] : field.defaultValue;
  }
  return out;
}

export function computeForgeDocumentHash(doc: Pick<
  ForgeDocument,
  'schemaVersion' | 'dimension' | 'seed' | 'intent' | 'nodes' | 'connections' | 'groups' | 'goals'
>): string {
  const canonical = {
    schemaVersion: doc.schemaVersion,
    dimension: doc.dimension,
    seed: doc.seed,
    intent: doc.intent,
    nodes: [...doc.nodes]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((n) => ({
        id: n.id,
        definitionId: n.definitionId,
        definitionVersion: n.definitionVersion,
        kind: n.kind,
        label: n.label,
        config: n.config,
        locked: n.locked,
        enabled: n.enabled,
        origin: n.origin,
        ruleSpec: n.ruleSpec,
        targetEntityNodeId: n.targetEntityNodeId,
      })),
    connections: [...doc.connections]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => ({
        id: c.id,
        from: c.from,
        to: c.to,
        adapterId: c.adapterId ?? null,
        origin: c.origin,
      })),
    groups: [...doc.groups].sort((a, b) => a.id.localeCompare(b.id)),
    goals: [...doc.goals].sort((a, b) => a.id.localeCompare(b.id)),
  };
  return hashStringFnv1a(JSON.stringify(canonical));
}

export interface ForgeMigrationResult {
  document: ForgePersistedState;
  status: 'ok' | 'migrated' | 'unknown_version_preserved';
  notice?: string;
}

/**
 * Migra o conserva con seguridad cualquier estado persistido de Forge.
 * Si la versión es futura/desconocida, NO elimina ni sobrescribe silenciosamente.
 */
export function normalizeOrPreserveForgeState(
  raw: unknown,
  projectId: string,
  fallbackDimension: ForgeDimension = '2d'
): ForgeMigrationResult | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object') {
    return {
      document: {
        schemaVersion: 'unknown',
        preservedRaw: { rawValue: String(raw) },
      },
      status: 'unknown_version_preserved',
      notice: 'Se detectaron datos Forge con formato no estándar; se han conservado sin eliminarlos.',
    };
  }

  const obj = raw as Record<string, unknown>;
  if ('preservedRaw' in obj && typeof obj.preservedRaw === 'object' && obj.preservedRaw !== null) {
    const rawVer = String(obj.schemaVersion ?? 'unknown');
    if (isSupportedForgeSchemaVersion(rawVer)) {
      return normalizeOrPreserveForgeState(obj.preservedRaw, projectId, fallbackDimension);
    }
    return {
      document: {
        schemaVersion: rawVer,
        preservedRaw: structuredClone(obj.preservedRaw as Record<string, unknown>),
      },
      status: 'unknown_version_preserved',
      notice: `El documento Forge usa la versión "${rawVer}" no soportada aún por esta versión del editor. Se conserva intacto.`,
    };
  }

  const ver = typeof obj.schemaVersion === 'string' ? obj.schemaVersion : '';
  if (ver && !isSupportedForgeSchemaVersion(ver)) {
    return {
      document: {
        schemaVersion: ver,
        preservedRaw: structuredClone(obj),
      },
      status: 'unknown_version_preserved',
      notice: `Documento Forge versión "${ver}" detectado (futura o externa). Conservado sin modificaciones destructivas.`,
    };
  }

  const base = createEmptyForgeDocument(projectId, fallbackDimension, sanitizeSeed(obj.seed));
  const intentObj = (obj.intent && typeof obj.intent === 'object' ? obj.intent : {}) as Partial<ForgeIntent>;
  const provObj = (obj.provenance && typeof obj.provenance === 'object'
    ? obj.provenance
    : {}) as Partial<ForgeDocument['provenance']>;

  const migrated = !ver || ver !== FORGE_SCHEMA_VERSION;
  const doc: ForgeDocument = {
    schemaVersion: FORGE_SCHEMA_VERSION,
    projectId: typeof obj.projectId === 'string' && obj.projectId ? obj.projectId : projectId,
    dimension:
      obj.dimension === '2d' || obj.dimension === '3d' || obj.dimension === 'hybrid'
        ? obj.dimension
        : fallbackDimension,
    seed: sanitizeSeed(obj.seed),
    intent: {
      ...base.intent,
      ...intentObj,
      platforms: Array.isArray(intentObj.platforms) ? intentObj.platforms : base.intent.platforms,
      constraints: Array.isArray(intentObj.constraints) ? intentObj.constraints : [],
    },
    nodes: Array.isArray(obj.nodes) ? structuredClone(obj.nodes as ForgeDocument['nodes']) : [],
    connections: Array.isArray(obj.connections)
      ? structuredClone(obj.connections as ForgeDocument['connections'])
      : [],
    groups: Array.isArray(obj.groups)
      ? (structuredClone(obj.groups) as ForgeDocument['groups']).map((g) => ({
          ...g,
          collapsed: Boolean(g.collapsed),
          nodeIds: Array.isArray(g.nodeIds) ? g.nodeIds : [],
          position:
            g.position &&
            typeof g.position.x === 'number' &&
            typeof g.position.y === 'number'
              ? { x: g.position.x, y: g.position.y }
              : undefined,
        }))
      : [],
    goals: Array.isArray(obj.goals) ? structuredClone(obj.goals as ForgeDocument['goals']) : [],
    generation:
      obj.generation && typeof obj.generation === 'object'
        ? structuredClone(obj.generation as ForgeDocument['generation'])
        : undefined,
    provenance: {
      generatedToNative:
        provObj.generatedToNative && typeof provObj.generatedToNative === 'object'
          ? structuredClone(provObj.generatedToNative)
          : {},
      nativeToForge:
        provObj.nativeToForge && typeof provObj.nativeToForge === 'object'
          ? structuredClone(provObj.nativeToForge)
          : {},
      compiledAt: typeof provObj.compiledAt === 'number' ? provObj.compiledAt : undefined,
      targetSceneId: typeof provObj.targetSceneId === 'string' ? provObj.targetSceneId : undefined,
      nativeHashes:
        provObj.nativeHashes && typeof provObj.nativeHashes === 'object'
          ? structuredClone(provObj.nativeHashes)
          : {},
    },
    customCards: Array.isArray(obj.customCards)
      ? structuredClone(obj.customCards as ForgeCustomCardDef[])
      : [],
    userComposites: Array.isArray(obj.userComposites)
      ? structuredClone(obj.userComposites as ForgeDocument['userComposites'])
      : [],
    variants: Array.isArray(obj.variants)
      ? structuredClone(obj.variants as ForgeDocument['variants'])
      : [],
    favoriteCardIds: Array.isArray(obj.favoriteCardIds)
      ? obj.favoriteCardIds.filter((x): x is string => typeof x === 'string')
      : [],
    recentCardIds: Array.isArray(obj.recentCardIds)
      ? obj.recentCardIds.filter((x): x is string => typeof x === 'string')
      : [],
    historyLog: Array.isArray(obj.historyLog)
      ? structuredClone(obj.historyLog as ForgeDocument['historyLog'])
      : [],
    activeVariantId: typeof obj.activeVariantId === 'string' ? obj.activeVariantId : undefined,
  };

  return {
    document: doc,
    status: migrated ? 'migrated' : 'ok',
    notice: migrated ? `Documento Forge migrado automáticamente a esquema ${FORGE_SCHEMA_VERSION}.` : undefined,
  };
}

export function describeForgeIntentInSpanish(intent: ForgeIntent): string {
  const parts: string[] = [];
  parts.push(
    intent.exploration >= 65
      ? 'exploración alta'
      : intent.exploration <= 35
        ? 'exploración compacta'
        : 'exploración media'
  );
  parts.push(
    intent.challenge >= 65
      ? 'riesgo alto'
      : intent.challenge <= 35
        ? 'riesgo bajo'
        : 'riesgo equilibrado'
  );
  parts.push(
    intent.sessionLengthSec <= 120
      ? 'sesiones cortas'
      : intent.sessionLengthSec >= 420
        ? 'sesiones largas'
        : 'sesiones medias'
  );
  if (intent.economyWeight >= 60) parts.push('énfasis en recursos y economía');
  if (intent.tacticalDepth >= 60) parts.push('profundidad táctica');
  if (intent.constraints.length > 0) {
    parts.push(`restricciones: ${intent.constraints.join(', ')}`);
  }
  return parts.join(', ');
}
