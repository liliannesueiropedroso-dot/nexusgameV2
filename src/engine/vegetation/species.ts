import type {
  VegetationBranchConfig,
  VegetationKind,
  VegetationLeafCardConfig,
  VegetationPlacementRules,
  VegetationSpecies,
  VegetationTrunkConfig,
  VegetationWindProfile,
  WindFoliageConfig,
} from '../core/types';

/**
 * PRNG determinista Mulberry32: dado un seed entero produce números uniformes en [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let a = (Math.floor(seed) | 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2DSeed(ix: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix | 0, 374761393) +
    Math.imul(iz | 0, 668265263) +
    Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

export function normalizeVegetationKind(kind?: string): Exclude<VegetationKind, 'grass'> {
  switch (kind) {
    case 'short_lawn':
    case 'tall_grass':
    case 'reed':
    case 'flower':
    case 'bush':
    case 'tree':
      return kind;
    case 'grass':
    default:
      return 'tall_grass';
  }
}

export const VEGETATION_SPECIES_PRESETS: Record<string, VegetationSpecies> = {
  tall_grass: {
    id: 'tall_grass',
    name: 'Hierba Alta de Pradera',
    kind: 'tall_grass',
    colorBase: '#15803d',
    colorTip: '#86efac',
    interactionRadius: 1.9,
    alignToNormal: true,
    trunkCollider: false,
    trunkColliderRadius: 0,
    leaves: {
      pattern: 'grass',
      cardSize: 0.9,
      cardCount: 3,
      alphaCutoff: 0.4,
    },
    wind: {
      strength: 0.42,
      speed: 2.5,
      dirDeg: 35,
      gustStrength: 0.34,
      gustFreq: 1.35,
      stiffness: 0.85,
      gustResponse: 1.25,
      shakeVsBend: 0.25,
      trampleRecoverySec: 2.6,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 40,
      maxDirtWeight: 0.45,
      maxRockWeight: 0.55,
      allowSand: false,
      minScale: 0.8,
      maxScale: 1.45,
      densityPerStroke: 20,
    },
    lodNear: 25,
    lodMid: 55,
    lodFar: 110,
  },
  short_lawn: {
    id: 'short_lawn',
    name: 'Prado Corto',
    kind: 'short_lawn',
    colorBase: '#166534',
    colorTip: '#4ade80',
    interactionRadius: 1.4,
    alignToNormal: true,
    trunkCollider: false,
    trunkColliderRadius: 0,
    leaves: {
      pattern: 'grass',
      cardSize: 0.52,
      cardCount: 4,
      alphaCutoff: 0.4,
    },
    wind: {
      strength: 0.18,
      speed: 2.8,
      dirDeg: 35,
      gustStrength: 0.18,
      gustFreq: 1.5,
      stiffness: 1.55,
      gustResponse: 0.8,
      shakeVsBend: 0.35,
      trampleRecoverySec: 1.8,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 35,
      maxDirtWeight: 0.42,
      maxRockWeight: 0.5,
      allowSand: false,
      minScale: 0.65,
      maxScale: 1.05,
      densityPerStroke: 24,
    },
    lodNear: 20,
    lodMid: 45,
    lodFar: 90,
  },
  reed: {
    id: 'reed',
    name: 'Junco de Orilla',
    kind: 'reed',
    colorBase: '#3f6212',
    colorTip: '#a3e635',
    interactionRadius: 2.0,
    alignToNormal: false,
    trunkCollider: false,
    trunkColliderRadius: 0,
    leaves: {
      pattern: 'reed',
      cardSize: 1.35,
      cardCount: 3,
      alphaCutoff: 0.38,
    },
    wind: {
      strength: 0.48,
      speed: 2.1,
      dirDeg: 35,
      gustStrength: 0.4,
      gustFreq: 1.15,
      stiffness: 0.95,
      gustResponse: 1.35,
      shakeVsBend: 0.18,
      trampleRecoverySec: 3.2,
    },
    placement: {
      avoidRoads: true,
      avoidWater: false,
      maxSlopeDeg: 28,
      maxDirtWeight: 0.68,
      maxRockWeight: 0.45,
      allowSand: true,
      shorelineOnly: true,
      minScale: 0.85,
      maxScale: 1.5,
      densityPerStroke: 14,
    },
    lodNear: 26,
    lodMid: 58,
    lodFar: 115,
  },
  flower: {
    id: 'flower',
    name: 'Flores Silvestres',
    kind: 'flower',
    colorBase: '#15803d',
    colorTip: '#f472b6',
    interactionRadius: 1.5,
    alignToNormal: true,
    trunkCollider: false,
    trunkColliderRadius: 0,
    leaves: {
      pattern: 'flower',
      cardSize: 0.72,
      cardCount: 2,
      alphaCutoff: 0.38,
    },
    wind: {
      strength: 0.3,
      speed: 2.9,
      dirDeg: 35,
      gustStrength: 0.25,
      gustFreq: 1.6,
      stiffness: 1.15,
      gustResponse: 1.0,
      shakeVsBend: 0.52,
      trampleRecoverySec: 2.4,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 36,
      maxDirtWeight: 0.4,
      maxRockWeight: 0.45,
      allowSand: false,
      minScale: 0.7,
      maxScale: 1.25,
      densityPerStroke: 16,
    },
    lodNear: 22,
    lodMid: 48,
    lodFar: 95,
  },
  bush: {
    id: 'bush',
    name: 'Arbusto Denso',
    kind: 'bush',
    colorBase: '#14532d',
    colorTip: '#4ade80',
    interactionRadius: 2.0,
    alignToNormal: true,
    trunkCollider: false,
    trunkColliderRadius: 0,
    leaves: {
      pattern: 'bush',
      cardSize: 1.15,
      cardCount: 3,
      alphaCutoff: 0.4,
    },
    wind: {
      strength: 0.16,
      speed: 3.1,
      dirDeg: 35,
      gustStrength: 0.16,
      gustFreq: 1.4,
      stiffness: 1.75,
      gustResponse: 0.75,
      shakeVsBend: 0.75,
      trampleRecoverySec: 1.5,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 42,
      maxDirtWeight: 0.48,
      maxRockWeight: 0.55,
      allowSand: false,
      minScale: 0.85,
      maxScale: 1.45,
      densityPerStroke: 8,
    },
    lodNear: 28,
    lodMid: 60,
    lodFar: 120,
  },
  fern: {
    id: 'fern',
    name: 'Helecho de Bosque',
    kind: 'bush',
    colorBase: '#166534',
    colorTip: '#84cc16',
    interactionRadius: 1.8,
    alignToNormal: true,
    trunkCollider: false,
    trunkColliderRadius: 0,
    leaves: {
      pattern: 'fern',
      cardSize: 1.05,
      cardCount: 4,
      alphaCutoff: 0.38,
    },
    wind: {
      strength: 0.24,
      speed: 2.6,
      dirDeg: 35,
      gustStrength: 0.22,
      gustFreq: 1.4,
      stiffness: 1.3,
      gustResponse: 0.95,
      shakeVsBend: 0.58,
      trampleRecoverySec: 2.2,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 44,
      maxDirtWeight: 0.55,
      maxRockWeight: 0.5,
      allowSand: false,
      minScale: 0.75,
      maxScale: 1.35,
      densityPerStroke: 12,
    },
    lodNear: 25,
    lodMid: 55,
    lodFar: 110,
  },
  oak: {
    id: 'oak',
    name: 'Roble Frondoso',
    kind: 'tree',
    colorBase: '#166534',
    colorTip: '#65a30d',
    interactionRadius: 2.4,
    alignToNormal: false,
    trunkCollider: true,
    trunkColliderRadius: 0.36,
    trunk: {
      height: 3.3,
      baseRadius: 0.36,
      topRadius: 0.14,
      curve: 0.35,
      flare: 1.45,
      color: '#5c4033',
    },
    branches: {
      levels: 2,
      count: 4,
      angleDeg: 44,
      lengthRatio: 0.58,
      spreadDeg: 32,
      hangingFoliage: 0.2,
    },
    leaves: {
      pattern: 'oak',
      cardSize: 1.85,
      cardCount: 16,
      alphaCutoff: 0.4,
    },
    wind: {
      strength: 0.16,
      speed: 2.2,
      dirDeg: 35,
      gustStrength: 0.18,
      gustFreq: 1.1,
      stiffness: 2.2,
      gustResponse: 0.85,
      shakeVsBend: 0.8,
      trampleRecoverySec: 0,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 35,
      maxDirtWeight: 0.4,
      maxRockWeight: 0.45,
      allowSand: false,
      minScale: 0.85,
      maxScale: 1.35,
      densityPerStroke: 3,
    },
    lodNear: 26,
    lodMid: 58,
    lodFar: 140,
  },
  pine: {
    id: 'pine',
    name: 'Pino Nórdico',
    kind: 'tree',
    colorBase: '#064e3b',
    colorTip: '#15803d',
    interactionRadius: 2.2,
    alignToNormal: false,
    trunkCollider: true,
    trunkColliderRadius: 0.3,
    trunk: {
      height: 4.5,
      baseRadius: 0.3,
      topRadius: 0.07,
      curve: 0.1,
      flare: 1.35,
      color: '#4a3525',
    },
    branches: {
      levels: 2,
      count: 6,
      angleDeg: 58,
      lengthRatio: 0.45,
      spreadDeg: 18,
      hangingFoliage: 0.1,
    },
    leaves: {
      pattern: 'pine',
      cardSize: 1.65,
      cardCount: 20,
      alphaCutoff: 0.4,
    },
    wind: {
      strength: 0.14,
      speed: 2.4,
      dirDeg: 35,
      gustStrength: 0.16,
      gustFreq: 1.15,
      stiffness: 2.5,
      gustResponse: 0.8,
      shakeVsBend: 0.72,
      trampleRecoverySec: 0,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 42,
      maxDirtWeight: 0.45,
      maxRockWeight: 0.6,
      allowSand: false,
      minScale: 0.85,
      maxScale: 1.45,
      densityPerStroke: 3,
    },
    lodNear: 28,
    lodMid: 64,
    lodFar: 150,
  },
  palm: {
    id: 'palm',
    name: 'Palmera Costera',
    kind: 'tree',
    colorBase: '#15803d',
    colorTip: '#84cc16',
    interactionRadius: 2.1,
    alignToNormal: false,
    trunkCollider: true,
    trunkColliderRadius: 0.26,
    trunk: {
      height: 4.4,
      baseRadius: 0.26,
      topRadius: 0.12,
      curve: 0.85,
      flare: 1.3,
      color: '#7c5d41',
    },
    branches: {
      levels: 1,
      count: 7,
      angleDeg: 70,
      lengthRatio: 0.48,
      spreadDeg: 14,
      hangingFoliage: 0.35,
    },
    leaves: {
      pattern: 'palm',
      cardSize: 2.1,
      cardCount: 14,
      alphaCutoff: 0.38,
    },
    wind: {
      strength: 0.24,
      speed: 2.0,
      dirDeg: 35,
      gustStrength: 0.26,
      gustFreq: 1.0,
      stiffness: 1.75,
      gustResponse: 1.1,
      shakeVsBend: 0.62,
      trampleRecoverySec: 0,
    },
    placement: {
      avoidRoads: true,
      avoidWater: true,
      maxSlopeDeg: 34,
      maxDirtWeight: 0.5,
      maxRockWeight: 0.4,
      allowSand: true,
      minScale: 0.85,
      maxScale: 1.3,
      densityPerStroke: 2,
    },
    lodNear: 28,
    lodMid: 65,
    lodFar: 150,
  },
};

export const VEGETATION_SPECIES_LIST: VegetationSpecies[] = [
  VEGETATION_SPECIES_PRESETS.tall_grass,
  VEGETATION_SPECIES_PRESETS.short_lawn,
  VEGETATION_SPECIES_PRESETS.reed,
  VEGETATION_SPECIES_PRESETS.flower,
  VEGETATION_SPECIES_PRESETS.bush,
  VEGETATION_SPECIES_PRESETS.fern,
  VEGETATION_SPECIES_PRESETS.oak,
  VEGETATION_SPECIES_PRESETS.pine,
  VEGETATION_SPECIES_PRESETS.palm,
];

export function getSpeciesPreset(speciesIdOrKind?: string | null): VegetationSpecies {
  if (speciesIdOrKind && VEGETATION_SPECIES_PRESETS[speciesIdOrKind]) {
    return VEGETATION_SPECIES_PRESETS[speciesIdOrKind];
  }
  const nk = normalizeVegetationKind(speciesIdOrKind ?? undefined);
  if (nk === 'tree') return VEGETATION_SPECIES_PRESETS.oak;
  return VEGETATION_SPECIES_PRESETS[nk] ?? VEGETATION_SPECIES_PRESETS.tall_grass;
}

export interface ResolvedWindFoliageConfig {
  kind: Exclude<VegetationKind, 'grass'>;
  speciesId: string;
  seed: number;
  colorBase: string;
  colorTip: string;
  assetId: string | null;
  modelAssetId: string | null;
  alignToNormal: boolean;
  windStrength: number;
  windSpeed: number;
  windDirDeg: number;
  gustStrength: number;
  gustFreq: number;
  stiffness: number;
  gustResponse: number;
  shakeVsBend: number;
  interactionRadius: number;
  trampleRecoverySec: number;
  interactionMode: 'player_auto' | 'selected' | 'all_actors';
  interactionTargetIds: string[];
  avoidRoads: boolean;
  avoidWater: boolean;
  maxSlopeDeg: number;
  lodNear: number;
  lodMid: number;
  lodFar: number;
  trunkCollider: boolean;
  trunkColliderRadius: number;
  trunk: VegetationTrunkConfig;
  branches: VegetationBranchConfig;
  leaves: VegetationLeafCardConfig;
  placement: VegetationPlacementRules;
  instances: WindFoliageConfig['instances'];
}

export function resolveWindFoliageConfig(
  cfg?: Partial<WindFoliageConfig> | null
): ResolvedWindFoliageConfig {
  const normKind = cfg?.kind ? normalizeVegetationKind(cfg.kind) : undefined;
  const preset =
    cfg?.speciesId && VEGETATION_SPECIES_PRESETS[cfg.speciesId]
      ? VEGETATION_SPECIES_PRESETS[cfg.speciesId]
      : getSpeciesPreset(normKind ?? 'tall_grass');

  const kind = normKind ?? preset.kind;
  const defTrunk: VegetationTrunkConfig = preset.trunk ?? {
    height: 3.3,
    baseRadius: 0.34,
    topRadius: 0.12,
    curve: 0.3,
    flare: 1.4,
    color: '#5c4033',
    assetId: null,
  };
  const defBranches: VegetationBranchConfig = preset.branches ?? {
    levels: 2,
    count: 4,
    angleDeg: 45,
    lengthRatio: 0.55,
    spreadDeg: 28,
    hangingFoliage: 0.15,
  };
  const defLeaves: VegetationLeafCardConfig = preset.leaves ?? {
    pattern: kind === 'tree' ? 'oak' : kind === 'short_lawn' || kind === 'tall_grass' ? 'grass' : kind,
    cardSize: 1.6,
    cardCount: 14,
    alphaCutoff: 0.4,
    assetId: null,
  };

  const wind: VegetationWindProfile = preset.wind;
  const placement: VegetationPlacementRules = {
    ...preset.placement,
    avoidRoads: cfg?.avoidRoads ?? preset.placement.avoidRoads,
    avoidWater: cfg?.avoidWater ?? preset.placement.avoidWater,
    maxSlopeDeg: cfg?.maxSlopeDeg ?? preset.placement.maxSlopeDeg,
  };

  return {
    kind,
    speciesId: cfg?.speciesId ?? preset.id,
    seed: Math.floor(cfg?.seed ?? 4219),
    colorBase: cfg?.colorBase || preset.colorBase,
    colorTip: cfg?.colorTip || preset.colorTip,
    assetId: cfg?.assetId ?? null,
    modelAssetId: cfg?.modelAssetId ?? null,
    alignToNormal: cfg?.alignToNormal ?? preset.alignToNormal,
    windStrength: cfg?.windStrength ?? wind.strength,
    windSpeed: cfg?.windSpeed ?? wind.speed,
    windDirDeg: cfg?.windDirDeg ?? wind.dirDeg,
    gustStrength: cfg?.gustStrength ?? wind.gustStrength,
    gustFreq: cfg?.gustFreq ?? wind.gustFreq,
    stiffness: Math.max(0.25, cfg?.stiffness ?? wind.stiffness),
    gustResponse: cfg?.gustResponse ?? wind.gustResponse,
    shakeVsBend: Math.max(0, Math.min(1, cfg?.shakeVsBend ?? wind.shakeVsBend)),
    interactionRadius: cfg?.interactionRadius ?? preset.interactionRadius,
    trampleRecoverySec: Math.max(0, cfg?.trampleRecoverySec ?? wind.trampleRecoverySec),
    interactionMode:
      cfg?.interactionMode === 'selected' || cfg?.interactionMode === 'all_actors'
        ? cfg.interactionMode
        : 'player_auto',
    interactionTargetIds: Array.isArray(cfg?.interactionTargetIds)
      ? cfg!.interactionTargetIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [],
    avoidRoads: placement.avoidRoads,
    avoidWater: placement.avoidWater,
    maxSlopeDeg: placement.maxSlopeDeg,
    lodNear: Math.max(6, cfg?.lodNear ?? preset.lodNear),
    lodMid: Math.max(12, cfg?.lodMid ?? preset.lodMid),
    lodFar: Math.max(24, cfg?.lodFar ?? preset.lodFar),
    trunkCollider: cfg?.trunkCollider ?? (kind === 'tree' ? preset.trunkCollider : false),
    trunkColliderRadius: Math.max(0.08, cfg?.trunkColliderRadius ?? (preset.trunkColliderRadius || 0.34)),
    trunk: { ...defTrunk, ...(cfg?.trunk ?? {}) },
    branches: { ...defBranches, ...(cfg?.branches ?? {}) },
    leaves: {
      ...defLeaves,
      ...(cfg?.leaves ?? {}),
      assetId: cfg?.leaves?.assetId ?? cfg?.assetId ?? defLeaves.assetId ?? null,
    },
    placement,
    instances: Array.isArray(cfg?.instances) ? cfg!.instances : [],
  };
}

export interface VegetationActorCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  radius?: number;
  isPlayer?: boolean;
  isDynamic?: boolean;
}

/**
 * Filtra qué personajes/objetos de la escena interactúan realmente con este parche de vegetación.
 * - 'player_auto': jugador principal + cualquier objeto añadido explícitamente en interactionTargetIds.
 * - 'selected': únicamente los objetos elegidos con + en interactionTargetIds.
 * - 'all_actors': todos los actores dinámicos (jugadores, NPCs, vehículos) + añadidos.
 */
export function resolveVegetationInteractingActors(
  cfg: Pick<ResolvedWindFoliageConfig, 'interactionMode' | 'interactionTargetIds'>,
  candidates: ReadonlyArray<VegetationActorCandidate>
): VegetationActorCandidate[] {
  const mode = cfg.interactionMode ?? 'player_auto';
  const selectedSet = new Set(cfg.interactionTargetIds ?? []);
  if (mode === 'selected') {
    if (selectedSet.size === 0) return [];
    return candidates.filter((c) => selectedSet.has(c.id));
  }
  if (mode === 'all_actors') {
    return candidates.filter((c) => Boolean(c.isPlayer || c.isDynamic || selectedSet.has(c.id)));
  }
  return candidates.filter((c) => Boolean(c.isPlayer || selectedSet.has(c.id)));
}
