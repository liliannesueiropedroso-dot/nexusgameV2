import type { NexusProject } from '../../project/models/project';
import {
  createEmptyForgeDocument,
  isUnknownForgeDocument,
  normalizeOrPreserveForgeState,
} from '../model/forgeSchema';
import {
  FORGE_SCHEMA_VERSION,
  type ForgeCompositeDef,
  type ForgeCustomCardDef,
  type ForgeDocument,
  type ForgePackageFile,
} from '../model/forgeTypes';
import { getCapabilityDef } from '../registry/capacityRegistry';
import { validateCustomCardDefinition } from '../registry/customCardRuntime';

export interface ForgePackageImportResult {
  ok: true;
  pkg: ForgePackageFile;
  warnings: string[];
}

export interface ForgePackageImportError {
  ok: false;
  errors: string[];
}

export function ensureProjectForgeDocument(project: NexusProject): {
  doc: ForgeDocument;
  readOnlyPreserved: boolean;
  notice?: string;
} {
  if (!project.forge) {
    return {
      doc: createEmptyForgeDocument(project.id, project.mode === '3d' ? '3d' : '2d', project.seed ?? 104729),
      readOnlyPreserved: false,
    };
  }

  if (isUnknownForgeDocument(project.forge)) {
    return {
      doc: createEmptyForgeDocument(project.id, project.mode === '3d' ? '3d' : '2d', project.seed ?? 104729),
      readOnlyPreserved: true,
      notice: `El proyecto contiene datos Forge de versión desconocida ("${project.forge.schemaVersion}"). Se conservan intactos y no se sobrescriben.`,
    };
  }

  const migrated = normalizeOrPreserveForgeState(
    project.forge,
    project.id,
    project.mode === '3d' ? '3d' : '2d'
  );
  if (!migrated || isUnknownForgeDocument(migrated.document)) {
    return {
      doc: createEmptyForgeDocument(project.id, project.mode === '3d' ? '3d' : '2d', project.seed ?? 104729),
      readOnlyPreserved: true,
      notice: migrated?.notice,
    };
  }

  return {
    doc: migrated.document,
    readOnlyPreserved: false,
    notice: migrated.notice,
  };
}

export function exportForgePackageJson(doc: ForgeDocument, includeDocument = true): string {
  const pkg: ForgePackageFile = {
    format: 'nexus-forge-package',
    schemaVersion: FORGE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    customCards: structuredClone(doc.customCards),
    composites: structuredClone(doc.userComposites),
    document: includeDocument ? structuredClone(doc) : undefined,
  };
  return JSON.stringify(pkg, null, 2);
}

/**
 * Valida estrictamente un paquete `.forge.json` antes de importarlo:
 * - Verifica esquema, versión y duplicados de ID.
 * - Valida tarjetas con código usando AST y análisis estático SIN ejecutar su JS.
 * - Rechaza referencias a capacidades inexistentes sin corromper datos previos.
 */
export function importForgePackageJson(
  rawText: string,
  targetDoc: ForgeDocument
): ForgePackageImportResult | ForgePackageImportError {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errors: ['El archivo no contiene JSON válido.'] };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, errors: ['El paquete Forge debe ser un objeto JSON.'] };
  }

  const obj = parsed as Partial<ForgePackageFile>;
  if (obj.format !== 'nexus-forge-package') {
    return { ok: false, errors: ['El archivo no tiene formato "nexus-forge-package".'] };
  }

  const ver = typeof obj.schemaVersion === 'string' ? obj.schemaVersion : '';
  if (!ver.startsWith('1.')) {
    return {
      ok: false,
      errors: [`Versión de paquete Forge "${ver || 'desconocida'}" no compatible con esta versión (1.x).`],
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const existingCardIds = new Set(targetDoc.customCards.map((c) => c.id));
  const existingCompIds = new Set(targetDoc.userComposites.map((c) => c.id));

  const validCards: ForgeCustomCardDef[] = [];
  const seenCardIds = new Set<string>();
  for (const card of Array.isArray(obj.customCards) ? obj.customCards : []) {
    if (!card || typeof card !== 'object') continue;
    if (seenCardIds.has(card.id)) {
      errors.push(`ID de tarjeta duplicado en el paquete: "${card.id}".`);
      continue;
    }
    seenCardIds.add(card.id);
    if (existingCardIds.has(card.id)) {
      warnings.push(`La tarjeta "${card.name}" (${card.id}) ya existe en el proyecto; se actualizará al fusionar.`);
    }
    const check = validateCustomCardDefinition(card);
    if (!check.valid) {
      errors.push(`Tarjeta "${card.name ?? card.id}" rechazada: ${check.errors.join(' ')}`);
      continue;
    }
    warnings.push(...check.warnings);
    validCards.push({
      ...card,
      provenance: 'imported',
    });
  }

  const validComposites: ForgeCompositeDef[] = [];
  const seenCompIds = new Set<string>();
  for (const comp of Array.isArray(obj.composites) ? obj.composites : []) {
    if (!comp || typeof comp !== 'object' || typeof comp.id !== 'string') continue;
    if (seenCompIds.has(comp.id)) {
      errors.push(`ID de compuesto duplicado en el paquete: "${comp.id}".`);
      continue;
    }
    seenCompIds.add(comp.id);
    if (existingCompIds.has(comp.id)) {
      warnings.push(`Compuesto "${comp.name}" ya existente; se reemplazará con el importado.`);
    }
    const missingDefs = (comp.nodes ?? [])
      .map((n) => n.definitionId)
      .filter(
        (defId) =>
          !validCards.some((vc) => vc.id === defId) && !getCapabilityDef(defId, targetDoc)
      );
    if (missingDefs.length > 0) {
      errors.push(
        `El compuesto "${comp.name}" referencia capacidades inexistentes: ${missingDefs.join(', ')}.`
      );
      continue;
    }
    validComposites.push({ ...comp, provenance: 'imported' });
  }

  let importedDoc: ForgeDocument | undefined;
  if (obj.document) {
    const tempDocForLookup: ForgeDocument = {
      ...targetDoc,
      customCards: [...targetDoc.customCards, ...validCards],
      userComposites: [...targetDoc.userComposites, ...validComposites],
    };
    for (const n of obj.document.nodes ?? []) {
      if (!getCapabilityDef(n.definitionId, tempDocForLookup)) {
        errors.push(`El documento importado referencia la capacidad inexistente "${n.definitionId}".`);
      }
    }
    const mig = normalizeOrPreserveForgeState(obj.document, targetDoc.projectId, targetDoc.dimension);
    if (mig && !isUnknownForgeDocument(mig.document)) {
      importedDoc = {
        ...mig.document,
        customCards: validCards,
        userComposites: validComposites,
      };
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    pkg: {
      format: 'nexus-forge-package',
      schemaVersion: ver,
      exportedAt: obj.exportedAt ?? new Date().toISOString(),
      customCards: validCards,
      composites: validComposites,
      document: importedDoc,
    },
    warnings,
  };
}
