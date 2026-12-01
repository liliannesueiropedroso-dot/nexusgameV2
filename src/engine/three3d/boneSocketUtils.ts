import * as THREE from 'three';
import type {
  BoneSocketAttachment3D,
  BoneSocketConditionRule,
  BoneSocketSlotPreset,
  Transform3D,
} from '../core/types';

export interface BoneSocketPresetInfo {
  id: BoneSocketSlotPreset;
  label: string;
  patterns: string[];
  defaultOffset: { x: number; y: number; z: number };
  defaultRot: { x: number; y: number; z: number };
}

export const BONE_SOCKET_PRESETS: BoneSocketPresetInfo[] = [
  {
    id: 'right_hand',
    label: 'Mano Derecha',
    patterns: ['righthand', 'handr', 'hand_r', 'rhand', 'r_hand', 'weapon_r', 'mixamorigrighthand'],
    defaultOffset: { x: 0, y: 0.04, z: 0.06 },
    defaultRot: { x: 90, y: 0, z: 0 },
  },
  {
    id: 'left_hand',
    label: 'Mano Izquierda',
    patterns: ['lefthand', 'handl', 'hand_l', 'lhand', 'l_hand', 'weapon_l', 'mixamoriglefthand'],
    defaultOffset: { x: 0, y: 0.04, z: 0.06 },
    defaultRot: { x: 90, y: 0, z: 0 },
  },
  {
    id: 'back',
    label: 'Espalda',
    patterns: ['spine2', 'spine_02', 'spine02', 'upperchest', 'chest', 'spine1', 'back'],
    defaultOffset: { x: 0, y: 0.1, z: -0.18 },
    defaultRot: { x: 0, y: 0, z: -35 },
  },
  {
    id: 'head',
    label: 'Cabeza / Casco',
    patterns: ['head', 'mixamorighead', 'headtop'],
    defaultOffset: { x: 0, y: 0.14, z: 0 },
    defaultRot: { x: 0, y: 0, z: 0 },
  },
  {
    id: 'chest',
    label: 'Pecho / Chaleco',
    patterns: ['upperchest', 'chest', 'spine2', 'spine1', 'torso'],
    defaultOffset: { x: 0, y: 0.06, z: 0.14 },
    defaultRot: { x: 0, y: 0, z: 0 },
  },
  {
    id: 'waist',
    label: 'Cintura / Funda',
    patterns: ['hips', 'pelvis', 'spine', 'waist'],
    defaultOffset: { x: 0.18, y: 0, z: 0.05 },
    defaultRot: { x: 90, y: 0, z: 10 },
  },
];

function normalizeBoneLookupKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function matchBonePresetToNames(
  boneNames: string[],
  preset: BoneSocketSlotPreset
): string | null {
  if (boneNames.length === 0) return null;
  const info = BONE_SOCKET_PRESETS.find((p) => p.id === preset);
  if (!info) return null;
  for (const pat of info.patterns) {
    const pNorm = normalizeBoneLookupKey(pat);
    const exact = boneNames.find((bn) => normalizeBoneLookupKey(bn) === pNorm);
    if (exact) return exact;
  }
  for (const pat of info.patterns) {
    const pNorm = normalizeBoneLookupKey(pat);
    const partial = boneNames.find((bn) => normalizeBoneLookupKey(bn).includes(pNorm));
    if (partial) return partial;
  }
  return null;
}

export function findBoneObjectInRoot(
  root: THREE.Object3D,
  boneName: string
): THREE.Object3D | null {
  if (!boneName) return null;
  const exact = root.getObjectByName(boneName);
  if (exact) return exact;
  const targetNorm = normalizeBoneLookupKey(boneName);
  let fallback: THREE.Object3D | null = null;
  root.traverse((ch) => {
    if (fallback) return;
    if (ch.name && normalizeBoneLookupKey(ch.name) === targetNorm) {
      fallback = ch;
    }
  });
  return fallback;
}

export function resolveBoneSocketScale(
  t3: Pick<Transform3D, 'sx' | 'sy' | 'sz'>,
  sock?: BoneSocketAttachment3D | null
): { x: number; y: number; z: number } {
  const bx = sock?.scaleX ?? 1;
  const by = sock?.scaleY ?? 1;
  const bz = sock?.scaleZ ?? 1;
  return {
    x: (Number.isFinite(t3.sx) ? t3.sx : 1) * (Number.isFinite(bx) ? bx : 1),
    y: (Number.isFinite(t3.sy) ? t3.sy : 1) * (Number.isFinite(by) ? by : 1),
    z: (Number.isFinite(t3.sz) ? t3.sz : 1) * (Number.isFinite(bz) ? bz : 1),
  };
}

function parseComparableValue(raw: unknown): string | number | boolean {
  if (typeof raw === 'boolean' || typeof raw === 'number') return raw;
  const s = String(raw ?? '').trim();
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s !== '' && !Number.isNaN(Number(s))) return Number(s);
  return s;
}

/**
 * Evalúa si un objeto acoplado a un hueso debe ser visible según su regla condicional
 * (ej. `arma == "espada"` o `tieneLinterna == true`).
 */
export function evaluateBoneSocketVisibility(
  rule: BoneSocketConditionRule | undefined | null,
  variables: Map<string, unknown>,
  defaultVisible = true
): boolean {
  if (!rule || !rule.enabled || !rule.variableName.trim()) {
    return defaultVisible;
  }
  const actualRaw = variables.get(rule.variableName.trim());
  const actual = parseComparableValue(actualRaw ?? false);
  const expected = parseComparableValue(rule.value);

  switch (rule.operator) {
    case '==':
      return actual === expected || String(actual) === String(expected);
    case '!=':
      return actual !== expected && String(actual) !== String(expected);
    case '>':
      return Number(actual) > Number(expected);
    case '>=':
      return Number(actual) >= Number(expected);
    case '<':
      return Number(actual) < Number(expected);
    case '<=':
      return Number(actual) <= Number(expected);
    default:
      return defaultVisible;
  }
}
