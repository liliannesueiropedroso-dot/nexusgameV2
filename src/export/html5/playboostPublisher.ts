import type { NexusProject } from '../../project/models/project';
import { triggerBlobDownload } from '../zipExporter';
import { compileProjectToHtml5Zip, type CompiledHtml5Package } from './html5Compiler';
import type { Html5CompileOptions } from './portalSdks';

export interface PlayboostPublishResult {
  delivery: 'parent-bridge' | 'remote-endpoint' | 'zip-download';
  gameId: string;
  compiled: CompiledHtml5Package;
  message: string;
}

export function normalizePlayboostGameId(rawId?: string, projectName?: string): string {
  const cleaned = (rawId || projectName || 'nexus-game')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'nexus-game';
}

export function isValidPlayboostEndpointUrl(rawUrl?: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function publishProjectToPlayboost(
  project: NexusProject,
  assetBlobs: Map<string, Blob>,
  options: Html5CompileOptions
): Promise<PlayboostPublishResult> {
  const gameId = normalizePlayboostGameId(options.playboostGameId, project.name);
  const compiled = await compileProjectToHtml5Zip(project, assetBlobs, {
    ...options,
    portal: 'playboost',
    playboostGameId: gameId,
  });

  const studioUrl = (options.playboostStudioUrl || '').trim();
  if (studioUrl && isValidPlayboostEndpointUrl(studioUrl)) {
    try {
      const formData = new FormData();
      formData.append('file', compiled.blob, compiled.filename);
      formData.append('gameId', gameId);
      formData.append('projectName', project.name || 'Nexus Game');
      formData.append('mode', project.mode ?? '2d');
      formData.append('engine', 'NEXUS GAME ENGINE');
      const res = await fetch(studioUrl, { method: 'POST', body: formData });
      if (res.ok) {
        return {
          delivery: 'remote-endpoint',
          gameId,
          compiled,
          message: `Juego "${project.name}" publicado en Playboost (${gameId}) con ${compiled.filesIncluded.length} archivos.`,
        };
      }
    } catch {
      // Si el endpoint remoto no responde, continuar con puente o descarga directa del paquete Playboost
    }
  }

  const hasParentHost =
    typeof window !== 'undefined' &&
    typeof window.parent !== 'undefined' &&
    window.parent !== window;

  if (hasParentHost) {
    try {
      window.parent.postMessage(
        {
          source: 'nexus-engine-studio',
          type: 'portal:publishPackage',
          gameId,
          projectName: project.name || 'Nexus Game',
          mode: project.mode ?? '2d',
          filename: compiled.filename,
          sizeBytes: compiled.blob.size,
          blob: compiled.blob,
        },
        '*'
      );
      return {
        delivery: 'parent-bridge',
        gameId,
        compiled,
        message: `Paquete Playboost (${gameId}, ${compiled.filesIncluded.length} archivos) enviado directamente al estudio de Playboost.`,
      };
    } catch {
      // Continuar con descarga directa si el entorno bloquea postMessage con Blob
    }
  }

  triggerBlobDownload(compiled.blob, compiled.filename);
  return {
    delivery: 'zip-download',
    gameId,
    compiled,
    message: `Paquete Playboost listo y descargado (${compiled.filename}) con SDK window.NexusPortal para "${gameId}".`,
  };
}
