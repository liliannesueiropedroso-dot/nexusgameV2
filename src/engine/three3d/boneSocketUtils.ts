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

const _wsParent = new THREE.Vector3();
const _wsBone = new THREE.Vector3();

function safePositiveScale(v: number, fallback = 1): number {
  if (!Number.isFinite(v)) return fallback;
  const av = Math.abs(v);
  return av < 1e-4 ? fallback : av;
}

/**
 * Calcula el factor de compensación para que un accesorio hijo de un hueso
 * mantenga su tamaño real en metros aunque el esqueleto interno del GLB/FBX
 * esté escalado a cm (0.01) o normalizado por `normalizeModelRoot3D` (ej. 0.0055).
 */
export function computeBoneRigCompensationFromScales(
  parentWorldScale: { x: number; y: number; z: number },
  boneWorldScale: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  const px = safePositiveScale(parentWorldScale.x, 1);
  const py = safePositiveScale(parentWorldScale.y, 1);
  const pz = safePositiveScale(parentWorldScale.z, 1);

  const bx = Math.abs(boneWorldScale.x);
  const by = Math.abs(boneWorldScale.y);
  const bz = Math.abs(boneWorldScale.z);

  const relX = Number.isFinite(bx) && bx > 1e-5 ? bx / px : 1;
  const relY = Number.isFinite(by) && by > 1e-5 ? by / py : 1;
  const relZ = Number.isFinite(bz) && bz > 1e-5 ? bz / pz : 1;

  const clampComp = (rel: number) =>
    Math.max(0.001, Math.min(2000, 1 / Math.max(1e-4, rel)));

  return {
    x: clampComp(relX),
    y: clampComp(relY),
    z: clampComp(relZ),
  };
}

export function computeBoneRigCompensation(
  parentRoot: THREE.Object3D,
  boneObj: THREE.Object3D
): { x: number; y: number; z: number } {
  parentRoot.updateMatrixWorld(true);
  boneObj.updateMatrixWorld(true);
  parentRoot.getWorldScale(_wsParent);
  boneObj.getWorldScale(_wsBone);
  return computeBoneRigCompensationFromScales(
    { x: _wsParent.x, y: _wsParent.y, z: _wsParent.z },
    { x: _wsBone.x, y: _wsBone.y, z: _wsBone.z }
  );
}

export function detachFromBoneCompensator(childNode: THREE.Object3D): void {
  const oldParent = childNode.parent;
  if (oldParent && oldParent.userData?.isBoneRigCompensator) {
    oldParent.remove(childNode);
    if (oldParent.children.length === 0 && oldParent.parent) {
      oldParent.parent.remove(oldParent);
    }
  }
}

export function attachChildToBoneCompensated(
  parentRoot: THREE.Object3D,
  boneObj: THREE.Object3D,
  childNode: THREE.Object3D,
  childTransform?: Pick<Transform3D, 'sx' | 'sy' | 'sz'> | null,
  sock?: BoneSocketAttachment3D | null
): THREE.Group {
  const existingComp =
    childNode.parent && childNode.parent.userData?.isBoneRigCompensator
      ? (childNode.parent as THREE.Group)
      : (childNode.userData._boneCompensatorGroup as THREE.Group | undefined);

  let compGroup: THREE.Group;
  if (existingComp) {
    compGroup = existingComp;
    if (compGroup.parent !== boneObj) {
      compGroup.parent?.remove(compGroup);
      boneObj.add(compGroup);
    }
  } else {
    compGroup = new THREE.Group();
    compGroup.name = '__nexusBoneCompensator__';
    compGroup.userData.isBoneRigCompensator = true;
    boneObj.add(compGroup);
  }

  childNode.userData._boneCompensatorGroup = compGroup;
  const comp = computeBoneRigCompensation(parentRoot, boneObj);
  compGroup.position.set(0, 0, 0);
  compGroup.rotation.set(0, 0, 0);
  compGroup.scale.set(comp.x, comp.y, comp.z);

  if (childNode.parent !== compGroup) {
    compGroup.add(childNode);
  }

  childNode.userData.boneAttached = true;
  if (sock) {
    childNode.position.set(sock.offsetX ?? 0, sock.offsetY ?? 0, sock.offsetZ ?? 0);
    childNode.rotation.set(
      THREE.MathUtils.degToRad(sock.rotX ?? 0),
      THREE.MathUtils.degToRad(sock.rotY ?? 0),
      THREE.MathUtils.degToRad(sock.rotZ ?? 0)
    );
  }
  const sc = resolveBoneSocketScale(childTransform ?? { sx: 1, sy: 1, sz: 1 }, sock);
  childNode.scale.set(
    safePositiveScale(sc.x, 1),
    safePositiveScale(sc.y, 1),
    safePositiveScale(sc.z, 1)
  );
  compGroup.updateMatrixWorld(true);
  return compGroup;
}

