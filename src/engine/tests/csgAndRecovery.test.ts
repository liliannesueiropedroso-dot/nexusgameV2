import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGameObject } from '../objects/factory';
import { performCsgOperation } from '../three3d/csgOperations';
import {
  buildArchGeometry,
  buildModularGeometry,
  deserializeBufferGeometry,
} from '../three3d/geometryBuilders';
import { isValidProjectRecord, summarizeProject, type NexusProject } from '../../project/models/project';
import type { GameObjectData } from '../core/types';

function computeSignedVolume(geom: THREE.BufferGeometry): number {
  const pos = geom.getAttribute('position');
  const idx = geom.getIndex();
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let sum = 0;

  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cross.crossVectors(b, c);
    sum += a.dot(cross);
  }
  return sum / 6;
}

function countOddRayParityHits(geom: THREE.BufferGeometry): number {
  geom.computeBoundingBox();
  const box = geom.boundingBox!;
  const size = new THREE.Vector3();
  box.getSize(size);
  const center = new THREE.Vector3();
  box.getCenter(center);

  const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const raycaster = new THREE.Raycaster();
  const dir = new THREE.Vector3(0.37, 0.51, 0.776).normalize();

  let oddCount = 0;
  // Dispara una rejilla determinista desde fuera del bounding box atravesando la malla
  for (let ix = -3; ix <= 3; ix++) {
    for (let iy = -3; iy <= 3; iy++) {
      const origin = new THREE.Vector3(
        center.x + (ix / 3.5) * size.x * 0.45 - dir.x * 12,
        center.y + (iy / 3.5) * size.y * 0.45 - dir.y * 12,
        center.z - dir.z * 12
      );
      raycaster.set(origin, dir);
      const hits = raycaster.intersectObject(mesh, false);
      // Desduplica impactos casi coplanares a la misma distancia
      const uniqueDists: number[] = [];
      for (const h of hits) {
        if (uniqueDists.every((d) => Math.abs(d - h.distance) > 1e-4)) {
          uniqueDists.push(h.distance);
        }
      }
      if (uniqueDists.length % 2 !== 0) {
        oddCount++;
      }
    }
  }
  return oddCount;
}

function assertValidWatertightMesh(geom: THREE.BufferGeometry, label: string): void {
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  assert.ok(pos && pos.count >= 12, `${label}: debe tener vértices suficientes`);
  assert.equal(pos.count % 3, 0, `${label}: vértices no-indexados múltiplos de 3`);
  assert.ok(norm && norm.count === pos.count, `${label}: normales completas`);

  const arr = pos.array as Float32Array;
  const nArr = norm.array as Float32Array;
  for (let i = 0; i < arr.length; i++) {
    assert.ok(Number.isFinite(arr[i]), `${label}: posición finita en índice ${i}`);
    assert.ok(Number.isFinite(nArr[i]), `${label}: normal finita en índice ${i}`);
  }

  const oddHits = countOddRayParityHits(geom);
  assert.equal(oddHits, 0, `${label}: paridad de rayos debe ser cerrada (0 impactos impares, obtuvo ${oddHits})`);
}

function makeMeshObj(
  name: string,
  shape3d: NonNullable<GameObjectData['mesh3d']>['shape'],
  t: Partial<NonNullable<GameObjectData['transform3d']>> = {},
  existing: GameObjectData[] = []
): GameObjectData {
  const obj = createGameObject('mesh_3d', existing, { name, shape3d });
  obj.transform3d = {
    x: 0,
    y: 0,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
    ...t,
  };
  return obj;
}

test('CSG perforación Box - Box produce volumen exacto y malla cerrada sin paredes faltantes', () => {
  const wall = makeMeshObj('Muro', 'box', { sx: 6, sy: 4, sz: 1 });
  const hole = makeMeshObj('Ventana', 'box', { sx: 2, sy: 2, sz: 2 }, [wall]);

  const res = performCsgOperation(wall, [hole], 'subtract');
  const geom = deserializeBufferGeometry(res.geometryJson);
  try {
    const vol = computeSignedVolume(geom);
    assert.ok(Math.abs(vol - 20) < 0.01, `Volumen esperado 20, obtenido ${vol}`);
    assertValidWatertightMesh(geom, 'Box - Box');
  } finally {
    geom.dispose();
  }
});

test('CSG perforación Box - Cilindro y Box - Esfera generan cortes limpios cerrados', () => {
  const wall = makeMeshObj('Muro', 'box', { sx: 4, sy: 4, sz: 2 });
  const cyl = makeMeshObj('Taladro', 'cylinder', { rx: 90, sx: 1.5, sy: 4, sz: 1.5 }, [wall]);

  const cylRaw = buildModularGeometry(cyl.mesh3d!);
  cylRaw.scale(1.5, 4, 1.5);
  const cylCrossArea = computeSignedVolume(cylRaw) / 4;
  cylRaw.dispose();
  const expectedCylCutVol = 4 * 4 * 2 - cylCrossArea * 2;

  const cylRes = performCsgOperation(wall, [cyl], 'subtract');
  const cylGeom = deserializeBufferGeometry(cylRes.geometryJson);
  try {
    const vol = computeSignedVolume(cylGeom);
    assert.ok(
      Math.abs(vol - expectedCylCutVol) < 0.05,
      `Volumen Box-Cyl esperado ~${expectedCylCutVol.toFixed(3)}, obtenido ${vol.toFixed(3)}`
    );
    assertValidWatertightMesh(cylGeom, 'Box - Cilindro');
  } finally {
    cylGeom.dispose();
  }

  const block = makeMeshObj('Bloque', 'box', { sx: 4, sy: 4, sz: 4 });
  const sphere = makeMeshObj('Esfera', 'sphere', { x: 1, sx: 3, sy: 3, sz: 3 }, [block]);
  const sphereRes = performCsgOperation(block, [sphere], 'subtract');
  const sphereGeom = deserializeBufferGeometry(sphereRes.geometryJson);
  try {
    const vol = computeSignedVolume(sphereGeom);
    assert.ok(
      Math.abs(vol - 51.126) < 0.25,
      `Volumen Box-Esfera esperado ~51.126, obtenido ${vol}`
    );
    assertValidWatertightMesh(sphereGeom, 'Box - Esfera');
  } finally {
    sphereGeom.dispose();
  }
});

test('CSG encadenado multi-herramienta y CSG-sobre-CSG permanece limpio y cerrado', () => {
  const wall = makeMeshObj('MuroLargo', 'box', { sx: 10, sy: 4, sz: 1 });
  const c1 = makeMeshObj('C1', 'cylinder', { x: -3, rx: 90, sx: 1.2, sy: 2, sz: 1.2 }, [wall]);
  const c2 = makeMeshObj('C2', 'cylinder', { x: 0, rx: 90, sx: 1.2, sy: 2, sz: 1.2 }, [wall, c1]);
  const c3 = makeMeshObj('C3', 'cylinder', { x: 3, rx: 90, sx: 1.2, sy: 2, sz: 1.2 }, [wall, c1, c2]);

  const multiRes = performCsgOperation(wall, [c1, c2, c3], 'subtract');
  const multiGeom = deserializeBufferGeometry(multiRes.geometryJson);
  try {
    assertValidWatertightMesh(multiGeom, 'Multi-tool subtract');
  } finally {
    multiGeom.dispose();
  }

  // Ahora perforar el objeto CSG resultante con una caja adicional
  const csgObj = makeMeshObj('MuroCSG', 'csg', {
    x: multiRes.center.x,
    y: multiRes.center.y,
    z: multiRes.center.z,
  });
  csgObj.mesh3d!.csgGeometryJson = multiRes.geometryJson;
  const extraCut = makeMeshObj('Puerta', 'box', { x: 0, y: -1, z: 0, sx: 1.5, sy: 2, sz: 2 }, [csgObj]);

  const chainedRes = performCsgOperation(csgObj, [extraCut], 'subtract');
  const chainedGeom = deserializeBufferGeometry(chainedRes.geometryJson);
  try {
    assertValidWatertightMesh(chainedGeom, 'CSG -> CSG chained subtract');
  } finally {
    chainedGeom.dispose();
  }
});

test('CSG unión y buildArchGeometry cerrado', () => {
  const a = makeMeshObj('A', 'box', { x: 0, sx: 2, sy: 2, sz: 2 });
  const b = makeMeshObj('B', 'box', { x: 1, sx: 2, sy: 2, sz: 2 }, [a]);
  const unionRes = performCsgOperation(a, [b], 'union');
  const unionGeom = deserializeBufferGeometry(unionRes.geometryJson);
  try {
    const vol = computeSignedVolume(unionGeom);
    assert.ok(Math.abs(vol - 12) < 0.01, `Volumen unión esperado 12, obtenido ${vol}`);
    assertValidWatertightMesh(unionGeom, 'Box + Box Union');
  } finally {
    unionGeom.dispose();
  }

  const archGeom = buildArchGeometry();
  try {
    const oddArch = countOddRayParityHits(archGeom);
    assert.equal(oddArch, 0, `buildArchGeometry debe ser sólido cerrado (0 impactos impares, obtuvo ${oddArch})`);
  } finally {
    archGeom.dispose();
  }

  const archObj = makeMeshObj('Arco', 'arch', { sx: 4, sy: 4, sz: 1 });
  const sideHole = makeMeshObj('Hueco', 'box', { x: 1.4, y: 0, z: 0, sx: 0.6, sy: 1, sz: 2 }, [archObj]);
  const archCutRes = performCsgOperation(archObj, [sideHole], 'subtract');
  const archCutGeom = deserializeBufferGeometry(archCutRes.geometryJson);
  try {
    assertValidWatertightMesh(archCutGeom, 'Arch - Box');
  } finally {
    archCutGeom.dispose();
  }
});

test('CSG resuelve jerarquía parentId y rechaza no-sólidos o resultados vacíos', () => {
  const parent = makeMeshObj('GrupoPadre', 'box', { x: 10, y: 0, z: 0 });
  const wall = makeMeshObj('Muro', 'box', { x: 10, y: 0, z: 0, sx: 4, sy: 4, sz: 1 }, [parent]);
  const childTool = makeMeshObj('TaladroHijo', 'box', { x: 0, y: 0, z: 0, sx: 2, sy: 2, sz: 2 }, [parent, wall]);
  childTool.parentId = parent.id;

  const res = performCsgOperation(wall, [childTool], 'subtract', [parent, wall, childTool]);
  const geom = deserializeBufferGeometry(res.geometryJson);
  try {
    const vol = computeSignedVolume(geom);
    assert.ok(Math.abs(vol - 12) < 0.01, `Volumen con parentId esperado 12, obtenido ${vol}`);
    assertValidWatertightMesh(geom, 'CSG con parentId');
  } finally {
    geom.dispose();
  }

  const terrain = makeMeshObj('Terreno', 'terrain');
  assert.throws(
    () => performCsgOperation(wall, [terrain], 'subtract'),
    /no es un sólido cerrado/i
  );

  const tiny = makeMeshObj('Pequeño', 'box', { sx: 1, sy: 1, sz: 1 });
  const huge = makeMeshObj('Enorme', 'box', { sx: 10, sy: 10, sz: 10 }, [tiny]);
  assert.throws(
    () => performCsgOperation(tiny, [huge], 'subtract'),
    /no dejó geometría resultante/i
  );
});

test('Aislamiento ante geometría CSG corrupta y proyectos dañados', () => {
  const fallback = deserializeBufferGeometry({
    positions: [Number.NaN, 0, 0],
    normals: [],
    indices: [99, 100, 101],
  });
  try {
    assert.ok((fallback.getAttribute('position')?.count ?? 0) >= 24, 'Debe recuperar con BoxGeometry válido');
  } finally {
    fallback.dispose();
  }

  const damaged = {
    id: 'proj_broken',
    name: 'Proyecto Roto',
    scenes: null,
    settings: undefined,
    assets: null,
  } as unknown as NexusProject;

  assert.equal(isValidProjectRecord(damaged), false);
  const summary = summarizeProject(damaged);
  assert.equal(summary.id, 'proj_broken');
  assert.equal(summary.name, 'Proyecto Roto');
  assert.equal(summary.corrupted, true);
  assert.equal(summary.sceneCount, 0);
  assert.equal(summary.objectCount, 0);
});
