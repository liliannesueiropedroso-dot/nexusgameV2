import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Archive, Check, CheckCircle2, Code2, Download, Globe, Upload, X } from 'lucide-react';
import { validateScriptSyntax } from '../../engine/scripting/scriptRuntime';
import {
  PORTAL_TARGETS,
  type Html5CompileOptions,
  type PortalTargetId,
} from '../../export/html5/portalSdks';
import type { NexusProject } from '../../project/models/project';

interface ExportModalProps {
  open: boolean;
  projectName: string;
  project?: NexusProject;
  assetBlobs?: Map<string, Blob>;
  compiling: boolean;
  defaultTouchControls?: boolean;
  onClose: () => void;
  onCompileHtml5: (options: Html5CompileOptions) => void;
  onPublishPlayboost?: (options: Html5CompileOptions) => void;
  onExportEditableZip: () => void;
}

type ExportTab = 'html5' | 'editable';

const PORTAL_MAX_MB: Record<string, number> = {
  playboost: 250,
  gamepix: 100,
  crazygames: 50,
  poki: 100,
  playgama: 100,
  yandex: 100,
  gamedistribution: 100,
  itch: 200,
  newgrounds: 100,
  web: 250,
  custom: 250,
};

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  projectName,
  project,
  assetBlobs,
  compiling,
  defaultTouchControls = true,
  onClose,
  onCompileHtml5,
  onPublishPlayboost,
  onExportEditableZip,
}) => {
  const [tab, setTab] = useState<ExportTab>('html5');
  const [portal, setPortal] = useState<PortalTargetId>('web');
  const [customSdkUrl, setCustomSdkUrl] = useState('');
  const [gameDistributionId, setGameDistributionId] = useState('');
  const [playboostGameId, setPlayboostGameId] = useState('');
  const [playboostStudioUrl, setPlayboostStudioUrl] = useState(() => {
    try {
      return window.localStorage.getItem('nexus_playboost_url') || '';
    } catch {
      return '';
    }
  });
  const [scaleMode, setScaleMode] = useState<'letterbox' | 'cover'>('letterbox');
  const [touchControls, setTouchControls] = useState(defaultTouchControls);
  const [showFullscreenButton, setShowFullscreenButton] = useState(false);
  const [showPauseButton, setShowPauseButton] = useState(false);
  const [offlineAssets, setOfflineAssets] = useState(true);

  useEffect(() => {
    if (open) {
      setTouchControls(defaultTouchControls);
      const slug = (projectName || 'nexus-game')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'nexus-game';
      setPlayboostGameId((prev) => prev || slug);
    }
  }, [open, defaultTouchControls, projectName]);

  const preCheck = useMemo(() => {
    if (!project) return null;
    const assetIds = new Set((project.assets ?? []).map((a) => a.id));
    let totalAssetBytes = 0;
    if (assetBlobs) {
      for (const b of assetBlobs.values()) totalAssetBytes += b.size;
    } else {
      for (const a of project.assets ?? []) totalAssetBytes += a.size ?? 0;
    }
    const jsonBytes = JSON.stringify(project).length;
    const assetsWeight = offlineAssets ? totalAssetBytes * 2.34 : totalAssetBytes;
    const estimatedMb = Number(((assetsWeight + jsonBytes * 2 + 450_000) / (1024 * 1024)).toFixed(2));
    const maxMb = PORTAL_MAX_MB[portal] ?? 250;

    const brokenRefs: string[] = [];
    const syntaxErrors: string[] = [];

    for (const sc of project.scripts ?? []) {
      const src = sc.kind === 'interface' ? sc.js : sc.code;
      if (src && src.trim()) {
        const res = validateScriptSyntax(src);
        if (!res.valid) syntaxErrors.push(`Script "${sc.name}": ${res.error}`);
      }
    }
    for (const scn of project.scenes ?? []) {
      if (scn.backgroundMusic?.assetId && !assetIds.has(scn.backgroundMusic.assetId)) {
        brokenRefs.push(`${scn.name}: Música de fondo faltante`);
      }
      if (scn.lighting?.skyDomeAssetId && !assetIds.has(scn.lighting.skyDomeAssetId)) {
        brokenRefs.push(`${scn.name}: SkyDome 360 faltante`);
      }
      for (const o of scn.objects) {
        const checkAsset = (id: string | null | undefined, label: string) => {
          if (id && !assetIds.has(id)) brokenRefs.push(`${o.name}: ${label}`);
        };
        checkAsset(o.sprite?.assetId, 'Sprite');
        checkAsset(o.tilemap?.assetId, 'Tileset');
        checkAsset(o.mesh3d?.glbAssetId, 'Modelo 3D');
        checkAsset(o.mesh3d?.foliageConfig?.modelAssetId, 'Modelo scatter');
        checkAsset(o.mesh3d?.foliageConfig?.leaves?.assetId ?? o.mesh3d?.foliageConfig?.assetId, 'Textura hoja vegetación');
        checkAsset(o.mesh3d?.foliageConfig?.trunk?.assetId, 'Textura corteza vegetación');
        checkAsset(o.optimization?.lodAssetId, 'Modelo LOD');
        if (o.uiWidget?.js?.trim()) {
          const res = validateScriptSyntax(o.uiWidget.js);
          if (!res.valid) syntaxErrors.push(`Widget "${o.name}": ${res.error}`);
        }
      }
    }

    const warnings: string[] = [];
    if (estimatedMb > maxMb) {
      warnings.push(
        offlineAssets
          ? `Peso estimado (${estimatedMb} MB) supera el límite de ${portal.toUpperCase()} (${maxMb} MB). Desactiva el modo sin servidor (file://) para ahorrar ~57% de peso al publicar en el portal.`
          : `Peso estimado (${estimatedMb} MB) supera límite sugerido de ${portal.toUpperCase()} (${maxMb} MB).`
      );
    }
    if (!touchControls) {
      warnings.push('Controles táctiles móviles desactivados.');
    }

    return {
      estimatedMb,
      maxMb,
      brokenRefs,
      syntaxErrors,
      warnings,
      allGreen: brokenRefs.length === 0 && syntaxErrors.length === 0 && warnings.length === 0,
    };
  }, [project, assetBlobs, portal, touchControls, offlineAssets]);

  if (!open) return null;

  const selectedSpec =
    PORTAL_TARGETS.find((p) => p.id === portal) ?? PORTAL_TARGETS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#32323c] bg-[#1b1b1f] shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-[#303038] px-5 py-3.5">
          <div>
            <h2 id="export-modal-title" className="text-sm font-semibold text-zinc-100">
              Exportar · {projectName}
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Compila el juego HTML5 listo para publicar o guarda una copia editable del proyecto.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar exportación"
            className="rounded p-1 text-zinc-400 hover:bg-[#2c2c33] hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selector de tipo de exportación */}
        <div className="grid grid-cols-2 border-b border-[#2e2e36] bg-[#16161a]" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'html5'}
            onClick={() => setTab('html5')}
            className={`flex items-center justify-center gap-2 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'html5'
                ? 'border-blue-500 bg-[#1b1b1f] text-zinc-100'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            <span>Compilar juego HTML5 (.zip)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'editable'}
            onClick={() => setTab('editable')}
            className={`flex items-center justify-center gap-2 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'editable'
                ? 'border-blue-500 bg-[#1b1b1f] text-zinc-100'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Archive className="h-3.5 w-3.5 text-blue-400" />
            <span>Proyecto editable (.nexus.zip)</span>
          </button>
        </div>

        {tab === 'html5' ? (
          <>
            <div className="max-h-[62vh] space-y-4 overflow-y-auto px-5 py-4 text-xs">
              {/* Selección de plataforma */}
              <div>
                <div className="mb-2 font-semibold text-zinc-200">
                  Plataforma destino (Inyección automática de SDK)
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {PORTAL_TARGETS.map((target) => {
                    const active = portal === target.id;
                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => setPortal(target.id)}
                        className={`flex items-center justify-between rounded border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-blue-500 bg-blue-600/20 text-white'
                            : 'border-[#32323c] bg-[#222228] text-zinc-300 hover:bg-[#2a2a32]'
                        }`}
                      >
                        <span className="font-medium truncate">{target.shortLabel}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-blue-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detalles del SDK real inyectado */}
              <div className="rounded border border-[#2f2f38] bg-[#141417] p-3 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-zinc-200">
                  <Code2 className="h-3.5 w-3.5 text-blue-400" />
                  <span>{selectedSpec.name}</span>
                </div>
                <p className="text-zinc-400 leading-relaxed">{selectedSpec.description}</p>
                {selectedSpec.sdkScriptUrl && (
                  <div className="rounded bg-[#1c1c22] px-2.5 py-1.5 font-mono text-[11px] text-emerald-400 break-all space-y-1">
                    {portal === 'gamepix' && (
                      <div className="text-sky-300">
                        &lt;script&gt;window.GamePixConfig = &#123; lifecycle: &apos;manual&apos; &#125;;&lt;/script&gt;
                      </div>
                    )}
                    <div>&lt;script src=&quot;{selectedSpec.sdkScriptUrl}&quot;&gt;&lt;/script&gt;</div>
                  </div>
                )}
                {portal === 'playboost' && (
                  <div className="space-y-2 pt-1">
                    <div>
                      <label htmlFor="pb-game-id" className="mb-1 block text-[11px] text-zinc-300">
                        Slug / Game ID en Playboost
                      </label>
                      <input
                        id="pb-game-id"
                        type="text"
                        value={playboostGameId}
                        onChange={(e) => setPlayboostGameId(e.target.value)}
                        placeholder="mi-juego-3d"
                        className="w-full rounded border border-[#383844] bg-[#222228] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="pb-studio-url" className="mb-1 block text-[11px] text-zinc-300">
                        Endpoint de publicación Playboost (opcional, si no está embebido)
                      </label>
                      <input
                        id="pb-studio-url"
                        type="url"
                        value={playboostStudioUrl}
                        onChange={(e) => {
                          const v = e.target.value;
                          setPlayboostStudioUrl(v);
                          try {
                            window.localStorage.setItem('nexus_playboost_url', v);
                          } catch {}
                        }}
                        placeholder="https://playboost.tudominio.com/api/publish"
                        className="w-full rounded border border-[#383844] bg-[#222228] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
                {portal === 'gamedistribution' && (
                  <div className="pt-1">
                    <label htmlFor="gd-game-id" className="mb-1 block text-[11px] text-zinc-300">
                      Game ID de GameDistribution (GD_OPTIONS)
                    </label>
                    <input
                      id="gd-game-id"
                      type="text"
                      value={gameDistributionId}
                      onChange={(e) => setGameDistributionId(e.target.value)}
                      placeholder="Ej. 4f3e2d1c0b9a87654321..."
                      className="w-full rounded border border-[#383844] bg-[#222228] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}
                {portal === 'custom' && (
                  <div className="pt-1">
                    <label htmlFor="custom-sdk-url" className="mb-1 block text-[11px] text-zinc-300">
                      URL del script SDK externo (opcional)
                    </label>
                    <input
                      id="custom-sdk-url"
                      type="url"
                      value={customSdkUrl}
                      onChange={(e) => setCustomSdkUrl(e.target.value)}
                      placeholder="https://cdn.miportal.com/sdk.js"
                      className="w-full rounded border border-[#383844] bg-[#222228] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}
                <div className="text-[11px] text-zinc-400">
                  <span className="font-medium text-zinc-300">Archivos empaquetados:</span>{' '}
                  <span className="font-mono">{selectedSpec.injectedFiles.join(' · ')}</span>
                </div>
              </div>

              {/* Pre-Check Automático de Exportación */}
              {preCheck && (
                <div
                  aria-label="Pre-Check Automático de Exportación"
                  className={`rounded border p-3 space-y-1.5 ${
                    preCheck.syntaxErrors.length > 0 || preCheck.brokenRefs.length > 0
                      ? 'border-red-500/45 bg-red-500/10'
                      : preCheck.warnings.length > 0
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : 'border-emerald-500/40 bg-emerald-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-1.5 text-zinc-100">
                      {preCheck.allGreen ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span>Pre-Check Automático</span>
                    </span>
                    <span className="font-mono text-[10.5px] text-zinc-300">
                      Peso est.: {preCheck.estimatedMb} MB / {preCheck.maxMb} MB máx
                    </span>
                  </div>

                  {preCheck.syntaxErrors.length === 0 &&
                    preCheck.brokenRefs.length === 0 &&
                    preCheck.warnings.length === 0 && (
                      <div className="text-[11px] text-emerald-300">
                        ✓ Sin errores de sintaxis JS, todas las referencias válidas y controles táctiles listos.
                      </div>
                    )}

                  {preCheck.syntaxErrors.map((err, i) => (
                    <div key={i} className="font-mono text-[10.5px] text-red-300">
                      ✗ {err}
                    </div>
                  ))}
                  {preCheck.brokenRefs.map((ref, i) => (
                    <div key={i} className="text-[10.5px] text-amber-200">
                      ⚠ Referencia rota: {ref}
                    </div>
                  ))}
                  {preCheck.warnings.map((w, i) => (
                    <div key={i} className="text-[10.5px] text-amber-200">
                      ⚠ {w}
                    </div>
                  ))}
                </div>
              )}

              {/* Opciones de compilación */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="html5-scale-mode" className="mb-1.5 block font-medium text-zinc-300">
                    Escalado en pantalla
                  </label>
                  <select
                    id="html5-scale-mode"
                    value={scaleMode}
                    onChange={(e) => setScaleMode(e.target.value as 'letterbox' | 'cover')}
                    className="w-full rounded border border-[#383844] bg-[#232328] px-2.5 py-2 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="letterbox">Ajustar manteniendo proporción (Letterbox)</option>
                    <option value="cover">Cubrir pantalla completa</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={touchControls}
                      onChange={(e) => setTouchControls(e.target.checked)}
                      className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                    />
                    <span>Joystick virtual móvil 360° + Gamepad</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showFullscreenButton}
                      onChange={(e) => setShowFullscreenButton(e.target.checked)}
                      className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                    />
                    <span>Mostrar botón flotante de pantalla completa</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPauseButton}
                      onChange={(e) => setShowPauseButton(e.target.checked)}
                      className="rounded border-zinc-600 bg-[#141416] accent-blue-500"
                    />
                    <span>Mostrar botón flotante de pausa</span>
                  </label>
                </div>
              </div>

              <div className="rounded border border-emerald-500/30 bg-emerald-500/5 p-3">
                <label className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer">
                  <input
                    id="html5-offline-assets"
                    type="checkbox"
                    checked={offlineAssets}
                    onChange={(e) => setOfflineAssets(e.target.checked)}
                    className="mt-0.5 rounded border-zinc-600 bg-[#141416] accent-emerald-500"
                  />
                  <span>
                    <span className="font-semibold text-emerald-300">
                      Ejecución local sin servidor (file://) + carga híbrida de recursos
                    </span>
                    <span className="mt-0.5 block text-[11px] text-zinc-400">
                      Incrusta respaldo local de datos y assets (imágenes, audio y modelos 3D) además de la carpeta <span className="font-mono text-zinc-300">assets/</span> para poder abrir <span className="font-mono text-zinc-300">index.html</span> con doble clic sin servidor y subir el mismo ZIP a portales HTML5.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#303038] bg-[#1b1b1f] px-5 py-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[#3a3a45] bg-[#232328] px-4 py-1.5 text-xs font-medium text-zinc-200 hover:bg-[#2c2c33]"
              >
                Cancelar
              </button>
              {portal === 'playboost' && onPublishPlayboost && (
                <button
                  type="button"
                  disabled={compiling}
                  onClick={() =>
                    onPublishPlayboost({
                      portal: 'playboost',
                      playboostGameId: playboostGameId.trim() || undefined,
                      playboostStudioUrl: playboostStudioUrl.trim() || undefined,
                      scaleMode,
                      touchControls,
                      showFullscreenButton,
                      showPauseButton,
                      offlineAssets,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {compiling ? 'Publicando...' : 'Publicar en Playboost'}
                </button>
              )}
              <button
                type="button"
                disabled={compiling}
                onClick={() =>
                  onCompileHtml5({
                    portal,
                    playboostGameId: portal === 'playboost' ? playboostGameId.trim() || undefined : undefined,
                    playboostStudioUrl: portal === 'playboost' ? playboostStudioUrl.trim() || undefined : undefined,
                    customSdkUrl: portal === 'custom' ? customSdkUrl : undefined,
                    gameDistributionId: portal === 'gamedistribution' ? gameDistributionId : undefined,
                    scaleMode,
                    touchControls,
                    showFullscreenButton,
                    showPauseButton,
                    offlineAssets,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {compiling ? 'Compilando...' : 'Compilar y descargar HTML5 (.zip)'}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-4 px-5 py-5 text-xs">
            <div className="rounded border border-[#2f2f38] bg-[#141417] p-4 space-y-2">
              <h3 className="font-semibold text-zinc-100">
                Paquete fuente editable (.nexus.zip)
              </h3>
              <p className="text-zinc-400 leading-relaxed">
                Guarda una copia portátil con <span className="font-mono text-zinc-300">project.json</span> (v1.0.0) y todos los archivos originales de imágenes y spritesheets en la carpeta <span className="font-mono text-zinc-300">assets/</span>. Puedes reimportar este archivo en cualquier momento desde el Administrador de proyectos.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#303038] pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[#3a3a45] bg-[#232328] px-4 py-1.5 text-xs font-medium text-zinc-200 hover:bg-[#2c2c33]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportEditableZip();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Archive className="h-3.5 w-3.5" />
                Descargar proyecto (.nexus.zip)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
