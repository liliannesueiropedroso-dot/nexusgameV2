import * as THREE from 'three';
import type { SoftBodySimulationState } from '../physics/softBodyPhysics';

export interface ClothVisualHandle {
  kind: 'cloth';
  group: THREE.Group;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  skeletonRoot?: THREE.Bone;
  bones: THREE.Bone[];
  skeleton?: THREE.Skeleton;
  skeletonHelper?: THREE.SkeletonHelper;
  targetModelRoot?: THREE.Object3D;
}

export function buildClothVisualHandle(
  sim: SoftBodySimulationState,
  options?: {
    texture?: THREE.Texture | null;
    showSkeletonHelper?: boolean;
    localOriginOffset?: { x: number; y: number; z: number };
  }
): ClothVisualHandle {
  const group = new THREE.Group();
  const count = sim.nodes.length;
  const cols = Math.max(2, sim.cols);
  const rows = Math.max(2, sim.rows);

  const posArr = new Float32Array(count * 3);
  const uvArr = new Float32Array(count * 2);
  const ox = options?.localOriginOffset?.x ?? 0;
  const oy = options?.localOriginOffset?.y ?? 0;
  const oz = options?.localOriginOffset?.z ?? 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const n = sim.nodes[idx];
      if (!n) continue;
      posArr[idx * 3] = n.x - ox;
      posArr[idx * 3 + 1] = n.y - oy;
      posArr[idx * 3 + 2] = n.z - oz;
      uvArr[idx * 2] = c / Math.max(1, cols - 1);
      uvArr[idx * 2 + 1] = 1 - r / Math.max(1, rows - 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  if (sim.clothIndices.length >= 3) {
    geometry.setIndex(sim.clothIndices);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const tex = options?.texture ?? null;
  const material = new THREE.MeshStandardMaterial({
    color: tex ? '#ffffff' : sim.color || '#e11d48',
    map: tex,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);

  const bones: THREE.Bone[] = [];
  let skeletonRoot: THREE.Bone | undefined;
  let skeleton: THREE.Skeleton | undefined;
  let skeletonHelper: THREE.SkeletonHelper | undefined;

  if (sim.useDynamicSkeleton) {
    skeletonRoot = new THREE.Bone();
    skeletonRoot.name = 'ClothRootBone';
    const midCol = Math.floor(cols * 0.5);
    let parentBone: THREE.Bone = skeletonRoot;
    for (let r = 0; r < rows; r++) {
      const b = new THREE.Bone();
      b.name = `ClothSpine_${r}`;
      const n = sim.nodes[r * cols + midCol];
      if (r === 0) {
        b.position.set(n.x - ox, n.y - oy, n.z - oz);
      } else {
        const prev = sim.nodes[(r - 1) * cols + midCol];
        b.position.set(n.x - prev.x, n.y - prev.y, n.z - prev.z);
      }
      parentBone.add(b);
      bones.push(b);
      parentBone = b;
    }
    skeleton = new THREE.Skeleton(bones);
    group.add(skeletonRoot);
    if (options?.showSkeletonHelper) {
      skeletonHelper = new THREE.SkeletonHelper(skeletonRoot);
      group.add(skeletonHelper);
    }
  }

  return {
    kind: 'cloth',
    group,
    mesh,
    geometry,
    material,
    skeletonRoot,
    bones,
    skeleton,
    skeletonHelper,
  };
}

export function syncClothVisualHandle(
  handle: ClothVisualHandle,
  sim: SoftBodySimulationState,
  localOriginOffset?: { x: number; y: number; z: number }
): void {
  const posAttr = handle.geometry.getAttribute('position') as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const ox = localOriginOffset?.x ?? 0;
  const oy = localOriginOffset?.y ?? 0;
  const oz = localOriginOffset?.z ?? 0;

  const limit = Math.min(sim.nodes.length, Math.floor(arr.length / 3));
  for (let i = 0; i < limit; i++) {
    const n = sim.nodes[i];
    arr[i * 3] = n.x - ox;
    arr[i * 3 + 1] = n.y - oy;
    arr[i * 3 + 2] = n.z - oz;
  }
  posAttr.needsUpdate = true;
  handle.geometry.computeVertexNormals();

  // Actualizar cadena de huesos dinámicos y SkinnedMesh externo si existe
  if (sim.useDynamicSkeleton && handle.bones.length > 0) {
    const cols = Math.max(2, sim.cols);
    const midCol = Math.floor(cols * 0.5);
    for (let r = 0; r < handle.bones.length; r++) {
      const b = handle.bones[r];
      const n = sim.nodes[Math.min(sim.nodes.length - 1, r * cols + midCol)];
      if (r === 0) {
        b.position.set(n.x - ox, n.y - oy, n.z - oz);
      } else {
        const prev = sim.nodes[Math.min(sim.nodes.length - 1, (r - 1) * cols + midCol)];
        b.position.set(n.x - prev.x, n.y - prev.y, n.z - prev.z);
      }
      b.updateMatrixWorld(true);
    }
    if (handle.targetModelRoot) {
      let boneCursor = 0;
      handle.targetModelRoot.traverse((child) => {
        if ((child as THREE.Bone).isBone && child.name !== 'ClothRootBone') {
          const sampleNode =
            sim.nodes[
              Math.min(
                sim.nodes.length - 1,
                Math.floor(((boneCursor + 1) / Math.max(2, handle.bones.length + 1)) * sim.nodes.length)
              )
            ];
          const rest =
            sim.restOffsets[
              Math.min(
                sim.restOffsets.length - 1,
                Math.floor(((boneCursor + 1) / Math.max(2, handle.bones.length + 1)) * sim.restOffsets.length)
              )
            ];
          if (sampleNode && rest) {
            const dx = sampleNode.x - (sim.originX + rest.dx);
            const dz = sampleNode.z - (sim.originZ + rest.dz);
            child.rotation.x = THREE.MathUtils.clamp(dz * 0.45, -0.75, 0.75);
            child.rotation.z = THREE.MathUtils.clamp(-dx * 0.45, -0.75, 0.75);
          }
          boneCursor += 1;
        }
      });
    }
  }
}
