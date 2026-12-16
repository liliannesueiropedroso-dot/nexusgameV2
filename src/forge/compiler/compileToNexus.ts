import { hashStringFnv1a } from '../../engine/core/deterministicSim';
import type {
  GameMechanic,
  GameObjectData,
  ProjectVariable,
  SceneData,
  SmartCameraConfig,
  WiringLink,
} from '../../engine/core/types';
import { createGameObject } from '../../engine/objects/factory';
import { buildCompositeVehicleObjects } from '../../engine/three3d/vehiclePrefabs';
import type { NexusProject, NexusScriptAsset } from '../../project/models/project';
import { createId } from '../../utils/id';
import type {
  ForgeApplicationPlan,
  ForgeDocument,
  ForgeExternalDivergence,
  ForgeExternalHashRecord,
  ForgePlanDiffItem,
} from '../model/forgeTypes';
import { evaluateForgeValidation } from '../validation/forgeValidator';
import { buildForgeIR, stableNativeId } from './forgeIR';

function hashNativeEntity(value: unknown): string {
  return hashStringFnv1a(JSON.stringify(value));
}

function stableNativeObjectId(forgeNodeId: string): string {
  return `fg_obj_${forgeNodeId.replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

/**
 * Detecta si algún elemento generado previamente por Forge fue editado manualmente
 * en el editor normal de NEXUS comparando su hash guardado contra el estado actual.
 */
export function detectExternalDivergences(
  project: NexusProject,
  doc: ForgeDocument,
  targetScene: SceneData
): ForgeExternalDivergence[] {
  const divergences: ForgeExternalDivergence[] = [];
  const hashes = doc.provenance.nativeHashes ?? {};

  for (const [nativeId, rec] of Object.entries(hashes)) {
    let currentObj: unknown = null;
    let displayName = nativeId;
    if (rec.kind === 'object') {
      const found = targetScene.objects.find((o) => o.id === nativeId);
      if (found) {
        currentObj = found;
        displayName = found.name;
      }
    } else if (rec.kind === 'mechanic') {
      const found = (targetScene.mechanics ?? []).find((m) => m.id === nativeId);
      if (found) {
        currentObj = found;
        displayName = found.name;
      }
    } else if (rec.kind === 'variable') {
      const found = (project.variables ?? []).find((v) => v.id === nativeId);
      if (found) {
        currentObj = found;
        displayName = found.name;
      }
    } else if (rec.kind === 'script') {
      const found = (project.scripts ?? []).find((s) => s.id === nativeId);
      if (found) {
        currentObj = found;
        displayName = found.name;
      }
    }
    if (!currentObj) continue;
    const nowHash = hashNativeEntity(currentObj);
    if (nowHash !== rec.hashAtCompile) {
      divergences.push({
        nativeId,
        kind: rec.kind,
        name: displayName,
        sourceForgeNodeId: rec.sourceForgeId,
        expectedHash: rec.hashAtCompile,
        currentHash: nowHash,
      });
    }
  }

  return divergences;
}

/**
 * Construye un plan de aplicación transaccional (NO muta el proyecto original) con Diff explícito,
 * detección de conflictos con ediciones manuales externas y mapa de procedencia.
 */
export function planForgeApplication(
  project: NexusProject,
  doc: ForgeDocument,
  options?: { conflictResolution?: 'preserve_manual' | 'regenerate_from_forge' }
): ForgeApplicationPlan {
  const resolution = options?.conflictResolution ?? 'preserve_manual';
  const targetScene =
    project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0];

  if (!targetScene) {
    return {
      valid: false,
      errors: ['El proyecto no contiene ninguna escena activa donde compilar.'],
      warnings: [],
      ir: buildForgeIR(doc, 'missing'),
      diff: [],
      divergences: [],
      nextSceneSnapshot: {
        sceneId: 'missing',
        objects: [],
        mechanics: [],
        wiringLinks: [],
        scriptIds: [],
      },
      nextVariables: [...(project.variables ?? [])],
      nextScripts: [...(project.scripts ?? [])],
      nextProvenance: structuredClone(doc.provenance),
    };
  }

  const validation = evaluateForgeValidation(doc, project);
  const ir = buildForgeIR(doc, targetScene.id);
  const divergences = detectExternalDivergences(project, doc, targetScene);
  const divergentIds = new Set(divergences.map((d) => d.nativeId));

  const diff: ForgePlanDiffItem[] = [];
  const nextObjects: GameObjectData[] = structuredClone(targetScene.objects);
  const nextMechanics: GameMechanic[] = structuredClone(targetScene.mechanics ?? []);
  const nextWiringLinks: WiringLink[] = structuredClone(targetScene.wiringLinks ?? []);
  const nextSceneScriptIds: string[] = [...(targetScene.scriptIds ?? [])];
  const nextVariables: ProjectVariable[] = structuredClone(project.variables ?? []);
  const nextScripts: NexusScriptAsset[] = structuredClone(project.scripts ?? []);

  const nextGeneratedToNative: Record<string, string[]> = {};
  const nextNativeToForge: Record<string, string> = {};
  const nextNativeHashes: Record<string, ForgeExternalHashRecord> = {};

  const recordProvenance = (
    forgeId: string,
    nativeId: string,
    kind: ForgeExternalHashRecord['kind'],
    payload: unknown
  ) => {
    if (!nextGeneratedToNative[forgeId]) nextGeneratedToNative[forgeId] = [];
    if (!nextGeneratedToNative[forgeId].includes(nativeId)) {
      nextGeneratedToNative[forgeId].push(nativeId);
    }
    nextNativeToForge[nativeId] = forgeId;
    nextNativeHashes[nativeId] = {
      nativeId,
      kind,
      sourceForgeId: forgeId,
      hashAtCompile: hashNativeEntity(payload),
    };
  };

  // 1. Variables del IR
  for (const irVar of ir.variables) {
    const existingIdx = nextVariables.findIndex(
      (v) => v.id === irVar.id || v.name === irVar.name
    );
    if (existingIdx < 0) {
      nextVariables.push(structuredClone(irVar));
      diff.push({
        kind: 'create',
        targetType: 'variable',
        targetId: irVar.id,
        label: `Variable "${irVar.name}"`,
        detail: `Inicializada en ${String(irVar.initialValue)}`,
      });
      recordProvenance('forge_vars', irVar.id, 'variable', irVar);
    } else if (divergentIds.has(nextVariables[existingIdx].id) && resolution === 'preserve_manual') {
      diff.push({
        kind: 'conflict',
        targetType: 'variable',
        targetId: nextVariables[existingIdx].id,
        label: `Variable "${nextVariables[existingIdx].name}" modificada manualmente`,
        detail: 'Se conserva tu edición manual.',
      });
    } else {
      const existing = nextVariables[existingIdx];
      recordProvenance('forge_vars', existing.id, 'variable', existing);
    }
  }

  // 2. Scripts compilados desde Tarjetas con Código
  for (const scr of ir.scripts) {
    const existingIdx = nextScripts.findIndex((s) => s.id === scr.id);
    if (existingIdx < 0) {
      nextScripts.push(structuredClone(scr));
      diff.push({
        kind: 'create',
        targetType: 'script',
        targetId: scr.id,
        label: `Script "${scr.name}"`,
        detail: `Modo ${scr.securityMode ?? 'safe_sandbox'} compilado desde tarjeta con código`,
      });
      recordProvenance(scr.id, scr.id, 'script', scr);
    } else if (divergentIds.has(scr.id) && resolution === 'preserve_manual') {
      diff.push({
        kind: 'conflict',
        targetType: 'script',
        targetId: scr.id,
        label: `Script "${nextScripts[existingIdx].name}" editado fuera de Forge`,
        detail: 'Conservado sin sobrescribir.',
      });
    } else {
      nextScripts[existingIdx] = structuredClone(scr);
      diff.push({
        kind: 'modify',
        targetType: 'script',
        targetId: scr.id,
        label: `Script "${scr.name}"`,
        detail: 'Actualizado desde tarjeta Forge.',
      });
      recordProvenance(scr.id, scr.id, 'script', scr);
    }
  }

  for (const sid of ir.sceneScriptIds) {
    if (!nextSceneScriptIds.includes(sid)) nextSceneScriptIds.push(sid);
  }

  // 3. Entidades -> GameObjectData reales (incluyendo vehículos compuestos 3D, cámaras, luces, agua, terreno, FSM)
  const touchedObjIds = new Set<string>();
  const extraVehicleMechanics: GameMechanic[] = [];

  for (const ent of ir.entities) {
    const nodeRef = doc.nodes.find((n) => n.id === ent.nodeId);
    const targetId =
      nodeRef?.origin === 'imported' && nodeRef.nativeIds?.[0]
        ? nodeRef.nativeIds[0]
        : stableNativeObjectId(ent.nodeId);
    touchedObjIds.add(targetId);
    const existingIdx = nextObjects.findIndex((o) => o.id === targetId);

    if (existingIdx >= 0 && divergentIds.has(targetId) && resolution === 'preserve_manual') {
      diff.push({
        kind: 'conflict',
        targetType: 'object',
        targetId,
        label: `Objeto "${nextObjects[existingIdx].name}" editado en escena`,
        detail: 'Modificado fuera de Forge. Elige Adoptar, Desvincular o Regenerar.',
      });
      continue;
    }

    // 3a. Vehículo compuesto real 3D mediante buildCompositeVehicleObjects
    if (ent.dimension === '3d' && ent.isVehicle && ent.vehicleBuildSpec) {
      const prevPreserveManual = existingIdx >= 0 ? nextObjects[existingIdx] : null;
      const builtVehicle = buildCompositeVehicleObjects(ent.vehicleBuildSpec, nextObjects);
      const oldParentId = builtVehicle.parentId;
      const idMap = new Map<string, string>();
      idMap.set(oldParentId, targetId);
      builtVehicle.objects.forEach((o, idx) => {
        if (idx > 0 && o.id !== oldParentId) {
          idMap.set(o.id, `${targetId}_part_${idx}`);
        }
      });

      const remapPartId = (id?: string | null): string | undefined =>
        id ? (idMap.get(id) ?? id) : undefined;

      // Retirar piezas hijas previas de este vehículo antes de reconstruirlo
      for (let oi = nextObjects.length - 1; oi >= 0; oi--) {
        const o = nextObjects[oi];
        if (o.parentId === targetId || o.id.startsWith(`${targetId}_part_`)) {
          nextObjects.splice(oi, 1);
        }
      }

      const refreshedRootIdx = nextObjects.findIndex((o) => o.id === targetId);
      const nodeSpeed = Number(nodeRef?.config.maxSpeed ?? 340);

      const remappedObjects: GameObjectData[] = builtVehicle.objects.map((o, idx) => {
        const mappedId = idMap.get(o.id) ?? o.id;
        touchedObjIds.add(mappedId);

        if (idx === 0) {
          const baseVeh = o.vehicle!;
          const remappedParts = baseVeh.parts
            ? {
                wheelFL: remapPartId(baseVeh.parts.wheelFL),
                wheelFR: remapPartId(baseVeh.parts.wheelFR),
                wheelRL: remapPartId(baseVeh.parts.wheelRL),
                wheelRR: remapPartId(baseVeh.parts.wheelRR),
                propellerId: remapPartId(baseVeh.parts.propellerId),
                tailRotorId: remapPartId(baseVeh.parts.tailRotorId),
                landingGearId: remapPartId(baseVeh.parts.landingGearId),
                cameraId: remapPartId(baseVeh.parts.cameraId),
              }
            : undefined;

          const mergedVeh = ent.vehicleCustomConfig
            ? {
                ...baseVeh,
                ...structuredClone(ent.vehicleCustomConfig),
                enabled: true,
                waterObjectId: ent.vehicleBuildSpec?.waterObjectId ?? baseVeh.waterObjectId,
                parts: remappedParts,
              }
            : {
                ...baseVeh,
                parts: remappedParts,
              };

          if (nodeSpeed !== 340 && Number.isFinite(nodeSpeed) && nodeSpeed > 0) {
            mergedVeh.maxSpeed = nodeSpeed > 60 ? Number((nodeSpeed / 20).toFixed(2)) : nodeSpeed;
          }

          return {
            ...o,
            id: mappedId,
            name: ent.name,
            role: ent.role,
            tags: Array.from(new Set([...(o.tags ?? []), ...ent.tags])),
            components: structuredClone(ent.components),
            scriptBindings: ent.scriptBindings.map((sb, sbi) => ({
              id: `${targetId}_sb_${sbi}`,
              scriptId: sb.scriptId,
              enabled: true,
              params: { ...sb.params },
            })),
            animStateMachine: ent.animStateMachine
              ? structuredClone(ent.animStateMachine)
              : prevPreserveManual?.animStateMachine ?? o.animStateMachine,
            vehicle: mergedVeh,
          };
        }

        return {
          ...o,
          id: mappedId,
          parentId: remapPartId(o.parentId) ?? targetId,
          tags: Array.from(new Set([...(o.tags ?? []), 'forge_generated', 'vehicle_part'])),
        };
      });

      const rootObj = remappedObjects[0];
      if (refreshedRootIdx >= 0) {
        nextObjects[refreshedRootIdx] = rootObj;
        diff.push({
          kind: 'modify',
          targetType: 'object',
          targetId,
          label: `Vehículo "${rootObj.name}" (${rootObj.vehicle?.vehicleKind ?? 'car'})`,
          detail: `${remappedObjects.length - 1} piezas vinculadas · Tecla E para conducir`,
        });
      } else {
        nextObjects.push(rootObj);
        diff.push({
          kind: 'create',
          targetType: 'object',
          targetId,
          label: `Vehículo "${rootObj.name}" (${rootObj.vehicle?.vehicleKind ?? 'car'})`,
          detail: `${remappedObjects.length - 1} piezas vinculadas · Tecla E para conducir`,
        });
      }

      for (let ci = 1; ci < remappedObjects.length; ci++) {
        nextObjects.push(remappedObjects[ci]);
        if (!nextGeneratedToNative[ent.nodeId]) nextGeneratedToNative[ent.nodeId] = [];
        nextGeneratedToNative[ent.nodeId].push(remappedObjects[ci].id);
        nextNativeToForge[remappedObjects[ci].id] = ent.nodeId;
      }

      if (builtVehicle.addedMechanic) {
        const enterMechId = stableNativeId('mech', `veh_enter_${ent.nodeId}`);
        extraVehicleMechanics.push({
          ...builtVehicle.addedMechanic,
          id: enterMechId,
          ownerObjectId: targetId,
          actions: builtVehicle.addedMechanic.actions.map((act, ai) => ({
            ...act,
            id: `${enterMechId}_act_${ai}`,
            parameters: {
              ...act.parameters,
              vehicleId: targetId,
            },
          })),
        });
      }

      recordProvenance(ent.nodeId, targetId, 'object', rootObj);
      continue;
    }

    // 3b. Entidades estándar 2D y 3D
    const templateObj = createGameObject(ent.objectType, nextObjects, {
      name: ent.name,
      x: ent.position2d.x,
      y: ent.position2d.y,
      width: ent.nodeId.includes('platform') ? 960 : 56,
      height: ent.nodeId.includes('platform') ? 56 : 56,
      shape3d: ent.meshShape3d,
      html: ent.uiWidgetSpec?.html,
    });

    const widthCfg = Number(nodeRef?.config.width ?? 0);
    const heightCfg = Number(nodeRef?.config.height ?? 0);
    const preserveSpecialShapeColor =
      ent.meshShape3d === 'water' ||
      ent.meshShape3d === 'terrain' ||
      ent.meshShape3d === 'grass_field';

    const builtObj: GameObjectData = {
      ...templateObj,
      id: targetId,
      name: ent.name,
      tags: [...ent.tags],
      role: ent.role,
      components: structuredClone(ent.components),
      scriptBindings: ent.scriptBindings.map((sb, sbi) => ({
        id: `${targetId}_sb_${sbi}`,
        scriptId: sb.scriptId,
        enabled: true,
        params: { ...sb.params },
      })),
      rigidbody: ent.rigidbody2d ?? templateObj.rigidbody,
      physics3d: ent.physics3d ?? templateObj.physics3d,
      transform: {
        ...templateObj.transform,
        x: ent.position2d.x,
        y: ent.position2d.y,
        width: widthCfg > 0 ? widthCfg : templateObj.transform.width,
        height: heightCfg > 0 ? heightCfg : templateObj.transform.height,
      },
      transform3d:
        ent.dimension === '3d'
          ? {
              ...(templateObj.transform3d ?? { rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }),
              x: ent.position3d.x,
              y: ent.position3d.y,
              z: ent.position3d.z,
              sx: ent.scale3d?.x ?? templateObj.transform3d?.sx ?? (ent.nodeId.includes('platform') ? 22 : 1),
              sy: ent.scale3d?.y ?? templateObj.transform3d?.sy ?? 1,
              sz: ent.scale3d?.z ?? templateObj.transform3d?.sz ?? (ent.nodeId.includes('platform') ? 22 : 1),
            }
          : templateObj.transform3d,
    };

    if (ent.visual?.color) {
      if (builtObj.rectangle) builtObj.rectangle.fillColor = ent.visual.color;
      if (builtObj.circle) builtObj.circle.fillColor = ent.visual.color;
      if (builtObj.mesh3d && !preserveSpecialShapeColor) {
        builtObj.mesh3d.color = ent.visual.color;
      }
    }

    if (ent.camera3d) {
      builtObj.camera3d = {
        ...(templateObj.camera3d ?? {}),
        ...structuredClone(ent.camera3d),
      } as SmartCameraConfig;
    }
    if (ent.aiAgent) {
      builtObj.aiAgent = structuredClone(ent.aiAgent);
    }
    if (ent.animStateMachine) {
      builtObj.animStateMachine = structuredClone(ent.animStateMachine);
    }
    if (ent.waterConfig && builtObj.mesh3d) {
      builtObj.mesh3d.waterConfig = {
        ...(builtObj.mesh3d.waterConfig ?? {}),
        ...structuredClone(ent.waterConfig),
      } as NonNullable<GameObjectData['mesh3d']>['waterConfig'];
    }
    if (ent.light3d) {
      builtObj.light3d = {
        ...(builtObj.light3d ?? {}),
        ...structuredClone(ent.light3d),
      } as NonNullable<GameObjectData['light3d']>;
    }
    if (ent.light2d) {
      builtObj.light2d = {
        ...(builtObj.light2d ?? {}),
        ...structuredClone(ent.light2d),
      } as NonNullable<GameObjectData['light2d']>;
    }
    if (ent.uiWidgetSpec && builtObj.uiWidget) {
      builtObj.uiWidget = {
        ...builtObj.uiWidget,
        ...structuredClone(ent.uiWidgetSpec),
      };
    }

    // Preservar visual asignado manualmente en editor si era placeholder en Forge
    if (existingIdx >= 0) {
      const prevObj = nextObjects[existingIdx];
      if (prevObj.sprite?.assetId && ent.visual?.isPlaceholder) {
        builtObj.sprite = structuredClone(prevObj.sprite);
      }
      if (prevObj.mesh3d?.glbAssetId && ent.visual?.isPlaceholder) {
        builtObj.mesh3d = structuredClone(prevObj.mesh3d);
      }
      if (!ent.animStateMachine && prevObj.animStateMachine) {
        builtObj.animStateMachine = structuredClone(prevObj.animStateMachine);
      }
      nextObjects[existingIdx] = builtObj;
      diff.push({
        kind: 'modify',
        targetType: 'object',
        targetId,
        label: `Objeto "${builtObj.name}"`,
        detail: `${builtObj.components.length} comportamientos · ${builtObj.scriptBindings?.length ?? 0} scripts`,
      });
    } else {
      nextObjects.push(builtObj);
      diff.push({
        kind: 'create',
        targetType: 'object',
        targetId,
        label: `Objeto "${builtObj.name}"`,
        detail: `Tipo ${builtObj.type}${ent.visual?.isPlaceholder ? ' (placeholder visual)' : ''}`,
      });
    }

    recordProvenance(ent.nodeId, targetId, 'object', builtObj);
  }

  // Señalar eliminación solo de objetos anteriormente generados por Forge que ya fueron quitados del grafo Forge
  const previouslyOwnedObjIds = Object.entries(doc.provenance.nativeHashes ?? {})
    .filter(([, r]) => r.kind === 'object')
    .map(([id]) => id);
  for (const oldId of previouslyOwnedObjIds) {
    if (!touchedObjIds.has(oldId)) {
      const idx = nextObjects.findIndex((o) => o.id === oldId);
      if (idx >= 0) {
        if (divergentIds.has(oldId) && resolution === 'preserve_manual') {
          diff.push({
            kind: 'conflict',
            targetType: 'object',
            targetId: oldId,
            label: `Objeto "${nextObjects[idx].name}" eliminado en Forge pero modificado en escena`,
            detail: 'Se conserva en escena para no perder trabajo manual.',
          });
        } else {
          const [removed] = nextObjects.splice(idx, 1);
          // Limpiar piezas hijas si era un vehículo compuesto
          for (let ci = nextObjects.length - 1; ci >= 0; ci--) {
            if (nextObjects[ci].parentId === oldId || nextObjects[ci].id.startsWith(`${oldId}_part_`)) {
              nextObjects.splice(ci, 1);
            }
          }
          diff.push({
            kind: 'delete',
            targetType: 'object',
            targetId: oldId,
            label: `Objeto "${removed.name}"`,
            detail: 'Retirado porque fue eliminado del grafo Forge.',
          });
        }
      }
    }
  }

  // 4. Reglas nativas GameMechanic (incluidas las mecánicas Tecla E de vehículos 3D)
  const touchedMechIds = new Set<string>();
  const allMechanics = [...ir.mechanics, ...extraVehicleMechanics];
  for (const mech of allMechanics) {
    touchedMechIds.add(mech.id);
    const idx = nextMechanics.findIndex((m) => m.id === mech.id);
    if (idx >= 0 && divergentIds.has(mech.id) && resolution === 'preserve_manual') {
      diff.push({
        kind: 'conflict',
        targetType: 'mechanic',
        targetId: mech.id,
        label: `Regla "${nextMechanics[idx].name}" editada en Mecánicas`,
        detail: 'Conservada edición manual.',
      });
      continue;
    }
    if (idx >= 0) {
      nextMechanics[idx] = structuredClone(mech);
      diff.push({
        kind: 'modify',
        targetType: 'mechanic',
        targetId: mech.id,
        label: `Regla "${mech.name}"`,
        detail: `Disparador ${mech.trigger.event}`,
      });
    } else {
      nextMechanics.push(structuredClone(mech));
      diff.push({
        kind: 'create',
        targetType: 'mechanic',
        targetId: mech.id,
        label: `Regla "${mech.name}"`,
        detail: `Disparador ${mech.trigger.event}`,
      });
    }
    recordProvenance(mech.id, mech.id, 'mechanic', mech);
  }

  // Limpiar mecánicas previas de Forge retiradas (respetando ediciones manuales y mecánicas nativas externas)
  for (const [oldId, rec] of Object.entries(doc.provenance.nativeHashes ?? {})) {
    if (rec.kind === 'mechanic' && !touchedMechIds.has(oldId)) {
      const idx = nextMechanics.findIndex((m) => m.id === oldId);
      if (idx >= 0 && !(divergentIds.has(oldId) && resolution === 'preserve_manual')) {
        const [removed] = nextMechanics.splice(idx, 1);
        diff.push({
          kind: 'delete',
          targetType: 'mechanic',
          targetId: oldId,
          label: `Regla "${removed.name}"`,
          detail: 'Retirada por cambio en grafo Forge.',
        });
      }
    }
  }

  // 5. WiringLinks
  for (const wl of ir.wiringLinks) {
    if (!nextWiringLinks.some((w) => w.id === wl.id)) {
      nextWiringLinks.push(structuredClone(wl));
    }
  }

  const blockingErrors = validation.diagnostics
    .filter((d) => d.severity === 'error' && (d.tier === 'structural' || d.tier === 'compatible'))
    .map((d) => d.explanation);

  return {
    valid: blockingErrors.length === 0,
    errors: blockingErrors,
    warnings: [...ir.warnings, ...validation.diagnostics.filter((d) => d.severity === 'warning').map((d) => d.explanation)],
    ir,
    diff,
    divergences,
    nextSceneSnapshot: {
      sceneId: targetScene.id,
      objects: nextObjects,
      mechanics: nextMechanics,
      wiringLinks: nextWiringLinks,
      scriptIds: nextSceneScriptIds,
    },
    nextVariables,
    nextScripts,
    nextProvenance: {
      generatedToNative: nextGeneratedToNative,
      nativeToForge: nextNativeToForge,
      compiledAt: Date.now(),
      targetSceneId: targetScene.id,
      nativeHashes: nextNativeHashes,
    },
  };
}

/**
 * Aplica un plan válido transaccionalmente: no modifica objetos originales si el plan tiene errores
 * o si ocurre una excepción durante la construcción del siguiente NexusProject.
 */
export function applyForgePlanTransactionally(
  project: NexusProject,
  doc: ForgeDocument,
  plan: ForgeApplicationPlan
): { ok: true; nextProject: NexusProject; nextDoc: ForgeDocument } | { ok: false; error: string } {
  if (!plan.valid) {
    return {
      ok: false,
      error: `Compilación cancelada para proteger el proyecto: ${plan.errors.join(' ')}`,
    };
  }

  try {
    const nextDoc: ForgeDocument = {
      ...structuredClone(doc),
      provenance: structuredClone(plan.nextProvenance),
      historyLog: [
        {
          id: createId('fhist'),
          timestamp: Date.now(),
          summary: `Compilado a Nexus (${plan.diff.length} cambios aplicados).`,
          kind: 'compile',
        },
        ...doc.historyLog.slice(0, 49),
      ],
    };

    const resolveNodeNativeId = (nodeId: string): string => {
      const n = nextDoc.nodes.find((x) => x.id === nodeId);
      return n?.origin === 'imported' && n.nativeIds?.[0]
        ? n.nativeIds[0]
        : stableNativeObjectId(nodeId);
    };

    const nextScenes = project.scenes.map((sc) => {
      if (sc.id !== plan.nextSceneSnapshot.sceneId) return sc;
      return {
        ...sc,
        objects: structuredClone(plan.nextSceneSnapshot.objects),
        mechanics: structuredClone(plan.nextSceneSnapshot.mechanics),
        wiringLinks: structuredClone(plan.nextSceneSnapshot.wiringLinks),
        scriptIds: [...plan.nextSceneSnapshot.scriptIds],
        activeCameraId: plan.ir.activeCamera3dNodeId
          ? resolveNodeNativeId(plan.ir.activeCamera3dNodeId)
          : sc.activeCameraId,
        lighting:
          plan.ir.lightingPatch && sc.lighting
            ? { ...sc.lighting, ...plan.ir.lightingPatch }
            : sc.lighting,
        cameraConfig:
          plan.ir.cameraTargetEntityNodeId || plan.ir.camera2dConfigPatch
            ? {
                ...(sc.cameraConfig ?? {
                  followObjectId: null,
                  mode: 'follow' as const,
                  lerp: 0.14,
                  zoom: 1,
                }),
                ...(plan.ir.camera2dConfigPatch ?? {}),
                followObjectId: plan.ir.cameraTargetEntityNodeId
                  ? resolveNodeNativeId(plan.ir.cameraTargetEntityNodeId)
                  : sc.cameraConfig?.followObjectId ?? null,
              }
            : sc.cameraConfig,
      };
    });

    const nextProject: NexusProject = {
      ...structuredClone(project),
      mode: doc.dimension === '3d' ? '3d' : doc.dimension === '2d' ? '2d' : project.mode,
      updatedAt: Date.now(),
      scenes: nextScenes,
      variables: structuredClone(plan.nextVariables),
      scripts: structuredClone(plan.nextScripts),
      forge: nextDoc,
    };

    return { ok: true, nextProject, nextDoc };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Sincroniza modificaciones hechas fuera de Forge adoptando los valores editados del editor
 * de vuelta al ForgeNode o desvinculando la propiedad manual para no sobrescribirla.
 */
export function resolveExternalDivergenceInForge(
  project: NexusProject,
  doc: ForgeDocument,
  divergence: ForgeExternalDivergence,
  action: 'adopt' | 'unlink'
): ForgeDocument {
  const nextDoc = structuredClone(doc);
  const scene = project.scenes.find((s) => s.id === (doc.provenance.targetSceneId ?? project.activeSceneId));

  if (action === 'unlink') {
    delete nextDoc.provenance.nativeHashes[divergence.nativeId];
    delete nextDoc.provenance.nativeToForge[divergence.nativeId];
    const list = nextDoc.provenance.generatedToNative[divergence.sourceForgeNodeId] ?? [];
    nextDoc.provenance.generatedToNative[divergence.sourceForgeNodeId] = list.filter(
      (id) => id !== divergence.nativeId
    );
    nextDoc.historyLog.unshift({
      id: createId('fhist'),
      timestamp: Date.now(),
      summary: `Desvinculado "${divergence.name}" para conservar su edición manual en NEXUS.`,
      kind: 'sync',
    });
    return nextDoc;
  }

  // 'adopt': copiar nombre/posición/regla actualizada desde NEXUS hacia ForgeDocument
  if (divergence.kind === 'object' && scene) {
    const obj = scene.objects.find((o) => o.id === divergence.nativeId);
    const node = nextDoc.nodes.find((n) => n.id === divergence.sourceForgeNodeId);
    if (obj && node) {
      node.label = obj.name;
      node.config = {
        ...node.config,
        name: obj.name,
        startX: Math.round(obj.transform.x),
        startY: Math.round(obj.transform.y),
      };
      nextDoc.provenance.nativeHashes[divergence.nativeId] = {
        nativeId: obj.id,
        kind: 'object',
        sourceForgeId: node.id,
        hashAtCompile: hashNativeEntity(obj),
      };
    }
  } else if (divergence.kind === 'mechanic' && scene) {
    const mech = (scene.mechanics ?? []).find((m) => m.id === divergence.nativeId);
    const node = nextDoc.nodes.find((n) => n.id === divergence.sourceForgeNodeId);
    if (mech) {
      if (node && node.ruleSpec) {
        node.ruleSpec = {
          id: mech.id,
          name: mech.name,
          trigger: structuredClone(mech.trigger),
          conditionCombinator: mech.conditionCombinator,
          conditions: structuredClone(mech.conditions),
          conditionGroup: mech.conditionGroup ? structuredClone(mech.conditionGroup) : undefined,
          actions: structuredClone(mech.actions),
          elseActions: mech.elseActions ? structuredClone(mech.elseActions) : undefined,
          executionMode: mech.executionMode,
          cooldownSec: mech.cooldownSec,
          priority: mech.priority,
        };
      }
      nextDoc.provenance.nativeHashes[divergence.nativeId] = {
        nativeId: mech.id,
        kind: 'mechanic',
        sourceForgeId: divergence.sourceForgeNodeId,
        hashAtCompile: hashNativeEntity(mech),
      };
    }
  } else if (divergence.kind === 'variable') {
    const v = (project.variables ?? []).find((x) => x.id === divergence.nativeId);
    if (v) {
      nextDoc.provenance.nativeHashes[divergence.nativeId] = {
        nativeId: v.id,
        kind: 'variable',
        sourceForgeId: divergence.sourceForgeNodeId,
        hashAtCompile: hashNativeEntity(v),
      };
    }
  }

  nextDoc.historyLog.unshift({
    id: createId('fhist'),
    timestamp: Date.now(),
    summary: `Adoptados los cambios manuales de "${divergence.name}" en Forge.`,
    kind: 'sync',
  });

  return nextDoc;
}
