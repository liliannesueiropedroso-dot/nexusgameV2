import JSZip from 'jszip';
import type { NexusProject } from '../../project/models/project';
import { buildAssetArchivePath } from '../../project/serialization/projectSerializer';
import { sanitizeFilename } from '../../utils/id';
import { PORTAL_TARGETS, type Html5CompileOptions } from './portalSdks';
import {
  generateGameCss,
  generateIndexHtml,
  generateNexusRuntimeJs,
  generatePlaygamaConfig,
  generatePortalSdkJs,
} from './runtimeTemplate';
import { generateNexus3DRuntimeJs } from './threeRuntimeTemplate';

export interface CompiledHtml5Package {
  blob: Blob;
  filename: string;
  filesIncluded: string[];
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (typeof btoa === 'function') {
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  const g = globalThis as { Buffer?: { from: (arr: Uint8Array) => { toString: (enc: string) => string } } };
  if (g.Buffer) {
    return g.Buffer.from(bytes).toString('base64');
  }
  return '';
}

async function blobToDataUrl(blob: Blob, fallbackMimeType?: string): Promise<string> {
  const mime = (blob.type || fallbackMimeType || 'application/octet-stream').trim();
  const ab = await blob.arrayBuffer();
  const b64 = arrayBufferToBase64(ab);
  return `data:${mime};base64,${b64}`;
}

async function loadLocalVendorScript(filename: string): Promise<string | null> {
  if (typeof fetch === 'undefined') return null;
  for (const candidate of [`./vendor/${filename}`, `/vendor/${filename}`]) {
    try {
      const res = await fetch(candidate);
      if (res.ok) return await res.text();
    } catch {
      // Probar siguiente ruta local
    }
  }
  return null;
}

export async function loadBundledPixiScript(): Promise<string | null> {
  return loadLocalVendorScript('pixi.min.js');
}

export async function loadBundledThreeScript(): Promise<string | null> {
  return loadLocalVendorScript('three.min.js');
}

export async function compileProjectToHtml5Zip(
  project: NexusProject,
  assetBlobs: Map<string, Blob>,
  options: Html5CompileOptions,
  pixiBundleText?: string | null,
  threeBundleText?: string | null
): Promise<CompiledHtml5Package> {
  const zip = new JSZip();
  const filesIncluded: string[] = [];
  const projectMode = project.mode ?? '2d';
  const includeOfflineAssets = options.offlineAssets !== false;
  const normalizedOptions: Html5CompileOptions = {
    ...options,
    offlineAssets: includeOfflineAssets,
  };

  // 1. index.html con inyección real del SDK de la plataforma seleccionada y motor 2D/3D
  zip.file('index.html', generateIndexHtml(project.name, normalizedOptions, projectMode));
  filesIncluded.push('index.html');

  // 2. Estilos CSS
  zip.file('css/style.css', generateGameCss());
  filesIncluded.push('css/style.css');

  // 3. Motor 2D (PixiJS) o Motor 3D (Three.js) empaquetado localmente sin CDN externo
  zip.file('js/portal-sdk.js', generatePortalSdkJs(normalizedOptions));
  filesIncluded.push('js/portal-sdk.js');

  if (projectMode === '3d') {
    const threeCode =
      threeBundleText !== undefined ? threeBundleText : await loadBundledThreeScript();
    if (!threeCode) {
      throw new Error(
        'No se encontró el paquete local de Three.js (/vendor/three.min.js) necesario para compilar el juego 3D autónomo.'
      );
    }
    zip.file('js/three.min.js', threeCode);
    filesIncluded.push('js/three.min.js');

    zip.file('js/nexus-3d-runtime.js', generateNexus3DRuntimeJs(normalizedOptions));
    filesIncluded.push('js/nexus-3d-runtime.js');
  } else {
    const pixiCode =
      pixiBundleText !== undefined ? pixiBundleText : await loadBundledPixiScript();
    if (!pixiCode) {
      throw new Error(
        'No se encontró el paquete local de PixiJS (/vendor/pixi.min.js) necesario para compilar el juego autónomo.'
      );
    }
    zip.file('js/pixi.min.js', pixiCode);
    filesIncluded.push('js/pixi.min.js');

    zip.file('js/nexus-runtime.js', generateNexusRuntimeJs(normalizedOptions));
    filesIncluded.push('js/nexus-runtime.js');
  }

  // 4. Archivo de configuración requerido por Playgama Bridge
  if (normalizedOptions.portal === 'playgama') {
    zip.file('playgama-bridge-config.json', generatePlaygamaConfig(project.name));
    filesIncluded.push('playgama-bridge-config.json');
  }

  // 5. Datos compilados del juego y carpeta de recursos
  const compiledGameData = {
    engine: 'NEXUS GAME ENGINE',
    formatVersion: '1.0.0',
    mode: projectMode,
    portal: normalizedOptions.portal,
    ...(normalizedOptions.portal === 'playboost' && normalizedOptions.playboostGameId
      ? { playboostGameId: normalizedOptions.playboostGameId }
      : {}),
    name: project.name,
    settings: structuredClone(project.settings),
    initialSceneId: project.initialSceneId ?? project.activeSceneId,
    activeSceneId: project.activeSceneId,
    scenes: structuredClone(project.scenes),
    scripts: project.scripts ? structuredClone(project.scripts) : [],
    plugins: (project.plugins ?? [])
      .filter((p) => p.enabled && p.scope !== 'editor')
      .map((p) => ({
        id: p.id,
        name: p.name,
        version: p.version,
        scope: p.scope,
        enabled: p.enabled,
        permissions: [...p.permissions],
        code: p.code,
      })),
    dialogues: project.dialogues ? structuredClone(project.dialogues) : [],
    dataTables: project.dataTables ? structuredClone(project.dataTables) : [],
    i18n: project.i18n ? structuredClone(project.i18n) : undefined,
    prefabs: project.prefabs ? structuredClone(project.prefabs) : [],
    folders: project.folders ? structuredClone(project.folders) : [],
    variables: project.variables ? structuredClone(project.variables) : [],
    audioBuses: project.audioBuses ? structuredClone(project.audioBuses) : undefined,
    assets: project.assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      filename: asset.filename,
      mimeType: asset.mimeType,
      kind: asset.kind ?? 'image',
      format: asset.format,
      width: asset.width,
      height: asset.height,
      path: buildAssetArchivePath(asset.id, asset.filename),
    })),
  };

  const compiledGameJson = JSON.stringify(compiledGameData, null, 2);
  zip.file('data/game.json', compiledGameJson);
  filesIncluded.push('data/game.json');

  // Respaldo JS clásico de game.json para ejecución directa sin servidor (file://)
  zip.file(
    'js/game-data.js',
    `window.__NEXUS_GAME_DATA__ = ${JSON.stringify(compiledGameData)};\n`
  );
  filesIncluded.push('js/game-data.js');

  const offlineAssetMap: Record<string, string> = {};
  const assetsFolder = zip.folder('assets');
  if (assetsFolder) {
    for (const asset of project.assets) {
      const blob = assetBlobs.get(asset.id);
      if (!blob) {
        throw new Error(
          `Falta el archivo binario del recurso "${asset.filename}" (${asset.id}).`
        );
      }
      const archivePath = buildAssetArchivePath(asset.id, asset.filename);
      const rel = archivePath.replace(/^assets\//, '');
      assetsFolder.file(rel, blob);
      filesIncluded.push(archivePath);

      if (includeOfflineAssets) {
        offlineAssetMap[asset.id] = await blobToDataUrl(blob, asset.mimeType);
      }
    }
  }

  if (includeOfflineAssets) {
    zip.file(
      'js/nexus-offline-assets.js',
      `window.__NEXUS_OFFLINE_ASSETS__ = ${JSON.stringify(offlineAssetMap)};\n`
    );
    filesIncluded.push('js/nexus-offline-assets.js');
  }

  const portalSpec = PORTAL_TARGETS.find((p) => p.id === normalizedOptions.portal);
  const deployReadme = `NEXUS GAME ENGINE — Compilación HTML5
======================================
Proyecto: ${project.name}
Plataforma destino: ${portalSpec?.name ?? normalizedOptions.portal}
Resolución base: ${project.settings.width} x ${project.settings.height}
Ejecución sin servidor (file://): ${includeOfflineAssets ? 'Activada (respaldo offline completo)' : 'Desactivada (solo HTTP / portales)'}

Archivos generados:
${filesIncluded.map((f) => `- ${f}`).join('\n')}

Notas de integración:
${portalSpec?.lifecycleNotes ?? ''}

Uso local sin servidor:
${includeOfflineAssets
  ? 'Descomprime este ZIP y abre index.html directamente haciendo doble clic en tu navegador; todos los datos, imágenes, audio y modelos 3D cargarán sin errores CORS.'
  : 'Descomprime y sirve esta carpeta con cualquier servidor HTTP estático (ej. npx serve . o python3 -m http.server 8080).'}

Publicación en portales HTML5 (GamePix, itch.io, Poki, CrazyGames, Playgama, Yandex, GameDistribution):
Sube este archivo .zip directamente al panel del portal seleccionado (index.html está en la raíz y todas las rutas son relativas).
`;
  zip.file('README_DEPLOY.txt', deployReadme);
  filesIncluded.push('README_DEPLOY.txt');

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const safeName = sanitizeFilename(project.name.trim() || 'nexus_game').toLowerCase();
  return {
    blob,
    filename: `${safeName}_${normalizedOptions.portal}_html5.zip`,
    filesIncluded,
  };
}
