import * as THREE from 'three';
import type { GameObjectData } from '../core/types';
import { createGameObject } from '../objects/factory';
import { createId } from '../../utils/id';
import type { ResourceDisposer } from './resourceDisposer';

export type EquipmentTemplateId =
  | 'sword'
  | 'staff'
  | 'shield'
  | 'axe'
  | 'torch'
  | 'orb';

export interface EquipmentTemplatePartSpec {
  name: string;
  shape: 'box' | 'cylinder' | 'sphere';
  color: string;
  metalness: number;
  roughness: number;
  emissive?: string;
  emissiveIntensity?: number;
  pos: [number, number, number];
  rot?: [number, number, number];
  scale: [number, number, number];
}

export interface EquipmentTemplateDefinition {
  id: EquipmentTemplateId;
  name: string;
  defaultLabel: string;
  category: 'arma' | 'defensa' | 'herramienta' | 'luz';
  recommendedSlot: 'right_hand' | 'left_hand' | 'back';
  parts: EquipmentTemplatePartSpec[];
}

export const EQUIPMENT_TEMPLATES: EquipmentTemplateDefinition[] = [
  {
    id: 'sword',
    name: 'Espada de Caballero',
    defaultLabel: 'Espada',
    category: 'arma',
    recommendedSlot: 'right_hand',
    parts: [
      {
        name: 'Hoja',
        shape: 'box',
        color: '#e2e8f0',
        metalness: 0.88,
        roughness: 0.2,
        pos: [0, 0.38, 0],
        scale: [0.055, 0.68, 0.018],
      },
      {
        name: 'Punta',
        shape: 'box',
        color: '#f1f5f9',
        metalness: 0.9,
        roughness: 0.18,
        pos: [0, 0.72, 0],
        rot: [0, 0, 45],
        scale: [0.039, 0.039, 0.017],
      },
      {
        name: 'Guarda',
        shape: 'box',
        color: '#f59e0b',
        metalness: 0.82,
        roughness: 0.28,
        pos: [0, 0.04, 0],
        scale: [0.22, 0.035, 0.048],
      },
      {
        name: 'Empunadura',
        shape: 'cylinder',
        color: '#451a03',
        metalness: 0.1,
        roughness: 0.82,
        pos: [0, -0.06, 0],
        scale: [0.038, 0.19, 0.038],
      },
      {
        name: 'Pomo',
        shape: 'sphere',
        color: '#fbbf24',
        metalness: 0.85,
        roughness: 0.25,
        pos: [0, -0.17, 0],
        scale: [0.06, 0.06, 0.06],
      },
    ],
  },
  {
    id: 'staff',
    name: 'Palo / Bastón Largo',
    defaultLabel: 'Palo_Baston',
    category: 'arma',
    recommendedSlot: 'right_hand',
    parts: [
      {
        name: 'Vara_Madera',
        shape: 'cylinder',
        color: '#78350f',
        metalness: 0.08,
        roughness: 0.78,
        pos: [0, 0.22, 0],
        scale: [0.048, 1.25, 0.048],
      },
      {
        name: 'Agarre_Cuero',
        shape: 'cylinder',
        color: '#292524',
        metalness: 0.12,
        roughness: 0.9,
        pos: [0, 0.0, 0],
        scale: [0.058, 0.24, 0.058],
      },
      {
        name: 'Casquillo_Sup',
        shape: 'cylinder',
        color: '#d97706',
        metalness: 0.75,
        roughness: 0.32,
        pos: [0, 0.84, 0],
        scale: [0.06, 0.06, 0.06],
      },
    ],
  },
  {
    id: 'shield',
    name: 'Escudo Redondo',
    defaultLabel: 'Escudo',
    category: 'defensa',
    recommendedSlot: 'left_hand',
    parts: [
      {
        name: 'Placa_Escudo',
        shape: 'cylinder',
        color: '#1e3a8a',
        metalness: 0.45,
        roughness: 0.45,
        pos: [0, 0, 0.04],
        rot: [90, 0, 0],
        scale: [0.58, 0.04, 0.58],
      },
      {
        name: 'Borde_Acero',
        shape: 'cylinder',
        color: '#cbd5e1',
        metalness: 0.85,
        roughness: 0.25,
        pos: [0, 0, 0.03],
        rot: [90, 0, 0],
        scale: [0.62, 0.025, 0.62],
      },
      {
        name: 'Umbo_Central',
        shape: 'sphere',
        color: '#f59e0b',
        metalness: 0.85,
        roughness: 0.24,
        pos: [0, 0, 0.06],
        scale: [0.16, 0.16, 0.08],
      },
    ],
  },
  {
    id: 'axe',
    name: 'Hacha de Combate',
    defaultLabel: 'Hacha',
    category: 'herramienta',
    recommendedSlot: 'right_hand',
    parts: [
      {
        name: 'Mango_Hacha',
        shape: 'cylinder',
        color: '#7c2d12',
        metalness: 0.1,
        roughness: 0.8,
        pos: [0, 0.22, 0],
        scale: [0.045, 0.74, 0.045],
      },
      {
        name: 'Cabeza_Hierro',
        shape: 'box',
        color: '#475569',
        metalness: 0.82,
        roughness: 0.32,
        pos: [0, 0.52, 0],
        scale: [0.06, 0.12, 0.11],
      },
      {
        name: 'Filo_Hacha',
        shape: 'box',
        color: '#e2e8f0',
        metalness: 0.92,
        roughness: 0.16,
        pos: [0, 0.52, 0.1],
        scale: [0.025, 0.22, 0.16],
      },
    ],
  },
  {
    id: 'torch',
    name: 'Antorcha Encendida',
    defaultLabel: 'Antorcha',
    category: 'luz',
    recommendedSlot: 'left_hand',
    parts: [
      {
        name: 'Mango_Antorcha',
        shape: 'cylinder',
        color: '#57534e',
        metalness: 0.1,
        roughness: 0.86,
        pos: [0, 0.14, 0],
        scale: [0.048, 0.5, 0.048],
      },
      {
        name: 'Cazoleta',
        shape: 'cylinder',
        color: '#1f2937',
        metalness: 0.75,
        roughness: 0.4,
        pos: [0, 0.4, 0],
        scale: [0.095, 0.08, 0.095],
      },
      {
        name: 'Llama',
        shape: 'sphere',
        color: '#fb923c',
        metalness: 0.05,
        roughness: 0.35,
        emissive: '#f97316',
        emissiveIntensity: 2.2,
        pos: [0, 0.49, 0],
        scale: [0.11, 0.17, 0.11],
      },
    ],
  },
  {
    id: 'orb',
    name: 'Orbe Arcano',
    defaultLabel: 'Orbe',
    category: 'luz',
    recommendedSlot: 'right_hand',
    parts: [
      {
        name: 'Cristal',
        shape: 'sphere',
        color: '#38bdf8',
        metalness: 0.25,
        roughness: 0.12,
        emissive: '#0ea5e9',
        emissiveIntensity: 1.6,
        pos: [0, 0.1, 0],
        scale: [0.22, 0.22, 0.22],
      },
      {
        name: 'Anillo',
        shape: 'cylinder',
        color: '#fbbf24',
        metalness: 0.88,
        roughness: 0.22,
        pos: [0, 0.1, 0],
        rot: [32, 0, 24],
        scale: [0.28, 0.018, 0.28],
      },
    ],
  },
];

export function getEquipmentTemplate(id: string): EquipmentTemplateDefinition {
  return EQUIPMENT_TEMPLATES.find((t) => t.id === id) ?? EQUIPMENT_TEMPLATES[0];
}

function buildPartGeometry(shape: EquipmentTemplatePartSpec['shape']): THREE.BufferGeometry {
  switch (shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 16, 12);
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

/**
 * Construye una vista previa 3D Three.js exactamente fiel (escala 1:1 con `buildModularGeometry`)
 * a una plantilla de equipamiento.
 */
export function buildEquipmentTemplatePreviewGroup(
  templateId: EquipmentTemplateId,
  disposer?: ResourceDisposer
): THREE.Group {
  const tpl = getEquipmentTemplate(templateId);
  const root = new THREE.Group();
  root.name = tpl.name;

  for (const part of tpl.parts) {
    const geom = buildPartGeometry(part.shape);
    const mat = new THREE.MeshStandardMaterial({
      color: part.color,
      metalness: part.metalness,
      roughness: part.roughness,
      emissive: new THREE.Color(part.emissive ?? '#000000'),
      emissiveIntensity: part.emissiveIntensity ?? 0,
    });
    if (disposer) {
      disposer.trackGeometry(geom);
      disposer.trackMaterial(mat);
    }
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = part.name;
    mesh.position.set(part.pos[0], part.pos[1], part.pos[2]);
    if (part.rot) {
      mesh.rotation.set(
        THREE.MathUtils.degToRad(part.rot[0]),
        THREE.MathUtils.degToRad(part.rot[1]),
        THREE.MathUtils.degToRad(part.rot[2])
      );
    }
    mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
    root.add(mesh);
  }

  return root;
}

/**
 * Instancia los objetos reales de escena (`container` + `mesh_3d` hijos) para una plantilla
 * de equipamiento, de modo que al confirmar el anclaje en la escena el jugador reciba el mismo
 * modelo multi-pieza que vio en el estudio.
 */
export function buildEquipmentTemplateSceneObjects(
  templateId: EquipmentTemplateId,
  existingObjects: GameObjectData[],
  anchorPos: { x: number; y: number; z: number } = { x: 0, y: 0.5, z: 0 }
): { rootObject: GameObjectData; createdObjects: GameObjectData[] } {
  const tpl = getEquipmentTemplate(templateId);
  const working = [...existingObjects];
  const rootObj = createGameObject('container', working, {
    name: tpl.defaultLabel,
    x3d: anchorPos.x,
    y3d: anchorPos.y,
    z3d: anchorPos.z,
  });
  rootObj.transform3d = {
    x: anchorPos.x,
    y: anchorPos.y,
    z: anchorPos.z,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
  };
  rootObj.physics3d = {
    enabled: false,
    bodyType: 'kinematic',
    shape: 'box',
    isTrigger: true,
    mass: 0.2,
    gravityScale: 0,
    friction: 0.3,
    restitution: 0.1,
    cameraCollision: 'never',
  };
  working.push(rootObj);

  const created: GameObjectData[] = [rootObj];
  for (const part of tpl.parts) {
    const child = createGameObject('mesh_3d', working, {
      name: `${tpl.defaultLabel}_${part.name}`,
      shape3d: part.shape,
      x3d: part.pos[0],
      y3d: part.pos[1],
      z3d: part.pos[2],
    });
    child.id = createId('obj');
    child.parentId = rootObj.id;
    child.transform3d = {
      x: part.pos[0],
      y: part.pos[1],
      z: part.pos[2],
      rx: part.rot?.[0] ?? 0,
      ry: part.rot?.[1] ?? 0,
      rz: part.rot?.[2] ?? 0,
      sx: part.scale[0],
      sy: part.scale[1],
      sz: part.scale[2],
    };
    if (child.mesh3d) {
      child.mesh3d.color = part.color;
      child.mesh3d.metalness = part.metalness;
      child.mesh3d.roughness = part.roughness;
      if (part.emissive) child.mesh3d.emissive = part.emissive;
      if (part.emissiveIntensity !== undefined) {
        child.mesh3d.emissiveIntensity = part.emissiveIntensity;
      }
    }
    child.physics3d = {
      enabled: false,
      bodyType: 'kinematic',
      shape: 'box',
      isTrigger: true,
      mass: 0.1,
      gravityScale: 0,
      friction: 0.2,
      restitution: 0,
      cameraCollision: 'never',
    };
    working.push(child);
    created.push(child);
  }

  return { rootObject: rootObj, createdObjects: created };
}
