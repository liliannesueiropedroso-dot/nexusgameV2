import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Check,
  Grid3X3,
  ImagePlus,
  Link2,
  Link2Off,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  GameObjectData,
  Mesh3DProperties,
  UvProjectionMode,
  UvTransformConfig,
} from '../../engine/core/types';
import type { ProjectAssetMeta } from '../../project/models/project';
import { buildModularGeometry } from '../../engine/three3d/geometryBuilders';
import { loadModel3DFromBlob } from '../../engine/three3d/modelLoader';
import { ResourceDisposer } from '../../engine/three3d/resourceDisposer';
import {
  extractUnpackedNodeVisual,
  safeCloneObject3D,
  safeScaleComponent3D,
} from '../../engine/three3d/glbSceneUnpacker';
import {
  applyUvTransformToMaterial,
  applyUvTransformToTexture,
  cloneGeometryWithUvProjection,
  createUvCheckerTexture,
  DEFAULT_UV_TRANSFORM,
} from '../../engine/three3d/uvMapping';

interface UvMaterialEditorModalProps {
  open: boolean;
  onClose: () => void;
  targetObject: GameObjectData;
  assets: ProjectAssetMeta[];
  assetBlobs: Map<string, Blob>;
  onImportFiles?: (files: FileList) => void;
  onApplyUvAndMaterial: (patch: Partial<Mesh3DProperties>) => void;
}

const PROJECTION_OPTIONS: Array<{ id: UvProjectionMode; label: string; hint: string }> = [
  { id: 'mesh_uv', label: 'Original UV', hint: 'Usa las UV originales de la malla o modelo' },
  { id: 'box_triplanar', label: 'Caja Auto (Triplanar)', hint: 'Ideal para bloques, prefabs y arquitectura' },
  { id: 'planar_xz', label: 'Plano Superior (XZ)', hint: 'Ideal para suelos, mesas y techos' },
  { id: 'planar_xy', label: 'Plano Frontal (XY)', hint: 'Ideal para muros, carteles y paneles' },
  { id: 'cylindrical', label: 'Cilíndrico', hint: 'Envuelve columnas, botellas y barriles' },
];

export const UvMaterialEditorModal: React.FC<UvMaterialEditorModalProps> = ({
  open,
  onClose,
  targetObject,
  assets,
  assetBlobs,
  onImportFiles,
  onApplyUvAndMaterial,
}) => {
  const m3 = targetObject.mesh3d ?? {
    shape: 'box',
    color: '#cbd5e1',
    metalness: 0.2,
    roughness: 0.65,
    castShadow: true,
    receiveShadow: true,
  };

  const initialUv: UvTransformConfig = {
    ...DEFAULT_UV_TRANSFORM,
    ...(m3.uvTransform ?? {}),
  };

  const [projection, setProjection] = useState<UvProjectionMode>(
    initialUv.projection ?? 'mesh_uv'
  );
  const [repeatX, setRepeatX] = useState<number>(initialUv.repeatX);
  const [repeatY, setRepeatY] = useState<number>(initialUv.repeatY);
  const [offsetX, setOffsetX] = useState<number>(initialUv.offsetX);
  const [offsetY, setOffsetY] = useState<number>(initialUv.offsetY);
  const [rotationDeg, setRotationDeg] = useState<number>(initialUv.rotationDeg);
  const [wrapMode, setWrapMode] = useState<'repeat' | 'clamp' | 'mirror'>(
    initialUv.wrapMode ?? 'repeat'
  );
  const [lockAspect, setLockAspect] = useState<boolean>(
    Math.abs(initialUv.repeatX - initialUv.repeatY) < 0.01
  );

  const [textureAssetId, setTextureAssetId] = useState<string>(m3.textureAssetId ?? '');
  const [color, setColor] = useState<string>(m3.color ?? '#ffffff');
  const [metalness, setMetalness] = useState<number>(m3.metalness ?? 0.2);
  const [roughness, setRoughness] = useState<number>(m3.roughness ?? 0.65);
  const [showChecker, setShowChecker] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<boolean>(false);

  const imageAssets = useMemo(
    () => assets.filter((a) => a.kind === 'image'),
    [assets]
  );

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const prevAssetCountRef = useRef<number>(imageAssets.length);
  const pendingAutoSelectRef = useRef<boolean>(false);

  useEffect(() => {
    if (pendingAutoSelectRef.current && imageAssets.length > prevAssetCountRef.current) {
      const newest = imageAssets[imageAssets.length - 1];
      if (newest) {
        setTextureAssetId(newest.id);
        setShowChecker(false);
      }
      pendingAutoSelectRef.current = false;
    }
    prevAssetCountRef.current = imageAssets.length;
  }, [imageAssets]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const padDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const currentUvConfig: UvTransformConfig = useMemo(
    () => ({
      repeatX,
      repeatY,
      offsetX,
      offsetY,
      rotationDeg,
      wrapMode,
      projection,
    }),
    [repeatX, repeatY, offsetX, offsetY, rotationDeg, wrapMode, projection]
  );

  // Refs para refresco de malla/material sin reiniciar el contexto WebGL
  const assetBlobsRef = useRef(assetBlobs);
  assetBlobsRef.current = assetBlobs;
  const rebuildPreviewMeshRef = useRef<(() => void) | null>(null);
  const previewStateRef = useRef({
    uvConfig: currentUvConfig,
    textureAssetId,
    color,
    metalness,
    roughness,
    showChecker,
  });
  previewStateRef.current = {
    uvConfig: currentUvConfig,
    textureAssetId,
    color,
    metalness,
    roughness,
    showChecker,
  };

  // Montar escena 3D en tiempo real
  useEffect(() => {
    if (!open) return;
    const host = viewportRef.current;
    if (!host) return;

    const disposer = new ResourceDisposer();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'low-power',
      });
    } catch {
      setWebglError(true);
      return;
    }
    setWebglError(false);

    const gl = renderer.getContext();
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    const glName = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftware = /swiftshader|llvmpipe|mesa|software/i.test(glName);

    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setSize(Math.max(320, host.clientWidth), Math.max(280, host.clientHeight));

    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    const threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color('#0b0f19');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    threeScene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.05,
      150
    );
    camera.position.set(1.8, 1.35, 2.2);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;

    threeScene.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 1.15));
    const key = new THREE.DirectionalLight('#fff7ed', 2.0);
    key.position.set(5, 8, 6);
    threeScene.add(key);
    const rim = new THREE.DirectionalLight('#38bdf8', 0.8);
    rim.position.set(-5, 3, -5);
    threeScene.add(rim);

    const grid = new THREE.GridHelper(12, 24, '#334155', '#1e293b');
    grid.position.y = -0.6;
    threeScene.add(grid);

    const previewGroup = new THREE.Group();
    threeScene.add(previewGroup);

    const checkerTex = createUvCheckerTexture();
    if (checkerTex) disposer.trackTexture(checkerTex);

    const texLoader = new THREE.TextureLoader();
    const loadedTexCache = new Map<string, THREE.Texture>();
    let cachedGlbRoot: THREE.Group | null = null;
    let glbChecked = false;
    let disposed = false;
    let localDisposer = new ResourceDisposer();
    let framedOnce = false;

    const resolveTexFromBlob = async (assetId: string): Promise<THREE.Texture | null> => {
      if (!assetId) return null;
      const existing = loadedTexCache.get(assetId);
      if (existing) return existing;
      const blob = assetBlobsRef.current.get(assetId);
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      try {
        const tex = await texLoader.loadAsync(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        disposer.trackTexture(tex);
        loadedTexCache.set(assetId, tex);
        return tex;
      } catch {
        return null;
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    const rebuildVisual = async () => {
      if (disposed) return;
      const st = previewStateRef.current;

      if (m3.shape === 'glb' && m3.glbAssetId && !glbChecked) {
        glbChecked = true;
        const blob = assetBlobs.get(m3.glbAssetId);
        const meta = assets.find((a) => a.id === m3.glbAssetId);
        if (blob) {
          try {
            const loaded = await loadModel3DFromBlob(blob, meta?.format ?? meta?.name, {
              normalizeSize: m3.glbNodePath ? false : 1.0,
            });
            if (!disposed) {
              cachedGlbRoot = loaded.root;
              disposer.trackObject3D(cachedGlbRoot);
            } else {
              disposer.trackObject3D(loaded.root);
            }
          } catch {
            // Fallback modular abajo
          }
        }
      }

      const activeTex = st.showChecker
        ? checkerTex
        : await resolveTexFromBlob(st.textureAssetId);

      if (disposed) return;

      previewGroup.clear();
      localDisposer.disposeAll();
      localDisposer = new ResourceDisposer();

      const t3 = targetObject.transform3d ?? { sx: 1, sy: 1, sz: 1 };
      const previewHolder = new THREE.Group();
      previewHolder.scale.set(
        safeScaleComponent3D(t3.sx),
        safeScaleComponent3D(t3.sy),
        safeScaleComponent3D(t3.sz)
      );

      if (m3.shape === 'glb' && cachedGlbRoot) {
        const patchedCfg: Mesh3DProperties = {
          ...m3,
          color: st.showChecker ? '#ffffff' : st.color,
          metalness: st.metalness,
          roughness: st.roughness,
          textureAssetId: st.textureAssetId || undefined,
          uvTransform: st.uvConfig,
        };

        if (m3.glbNodePath) {
          const isolated = extractUnpackedNodeVisual(
            cachedGlbRoot,
            patchedCfg,
            targetObject.opacity ?? 1,
            {
              textureMap: activeTex ?? undefined,
            },
            isSoftware,
            localDisposer
          );
          if (isolated) {
            previewHolder.add(isolated);
          }
        } else {
          const cloneRoot = safeCloneObject3D(cachedGlbRoot);
          cloneRoot.traverse((ch) => {
            if ((ch as THREE.Mesh).isMesh) {
              const mesh = ch as THREE.Mesh;
              if (
                !(mesh as THREE.SkinnedMesh).isSkinnedMesh &&
                st.uvConfig.projection !== 'mesh_uv' &&
                mesh.geometry
              ) {
                const projG = cloneGeometryWithUvProjection(
                  mesh.geometry,
                  st.uvConfig.projection
                );
                localDisposer.trackGeometry(projG);
                mesh.geometry = projG;
              }
              if (mesh.material) {
                const clonedMats = Array.isArray(mesh.material)
                  ? mesh.material.map((mm) => mm.clone())
                  : [mesh.material.clone()];
                clonedMats.forEach((cm) => {
                  localDisposer.trackMaterial(cm);
                  const std = cm as THREE.MeshStandardMaterial;
                  if (activeTex) {
                    std.map = activeTex;
                  }
                  if (std.color) {
                    std.color.set(st.showChecker ? '#ffffff' : st.color || '#ffffff');
                  }
                  if (typeof std.metalness === 'number') std.metalness = st.metalness;
                  if (typeof std.roughness === 'number') std.roughness = st.roughness;
                });
                const nextMat = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
                applyUvTransformToMaterial(nextMat, st.uvConfig, localDisposer);
                mesh.material = nextMat;
              }
            }
          });
          previewHolder.add(cloneRoot);
        }
      } else {
        const baseGeo = buildModularGeometry(m3);
        const finalGeo =
          st.uvConfig.projection !== 'mesh_uv'
            ? cloneGeometryWithUvProjection(baseGeo, st.uvConfig.projection)
            : baseGeo;
        if (finalGeo !== baseGeo) baseGeo.dispose();
        localDisposer.trackGeometry(finalGeo);

        const matTex = activeTex
          ? applyUvTransformToTexture(activeTex, st.uvConfig, localDisposer)
          : null;
        const mat = localDisposer.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: st.showChecker || matTex ? '#ffffff' : st.color,
            map: matTex,
            metalness: st.metalness,
            roughness: st.roughness,
          })
        );
        if (matTex && !st.showChecker) {
          mat.color.set(st.color || '#ffffff');
        }
        const mesh = new THREE.Mesh(finalGeo, mat);
        previewHolder.add(mesh);
      }

      previewGroup.add(previewHolder);

      if (!framedOnce) {
        previewHolder.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(previewHolder);
        if (!bb.isEmpty()) {
          const center = new THREE.Vector3();
          const size = new THREE.Vector3();
          bb.getCenter(center);
          bb.getSize(size);
          const rad = Math.max(0.75, size.length() * 1.15);
          orbit.target.copy(center);
          camera.position.set(center.x + rad, center.y + rad * 0.55, center.z + rad * 1.15);
          orbit.update();
          grid.position.y = bb.min.y - 0.05;
          framedOnce = true;
        }
      }
    };

    rebuildPreviewMeshRef.current = () => {
      void rebuildVisual();
    };
    void rebuildVisual();

    const onResize = () => {
      if (!host || disposed) return;
      const w = Math.max(320, host.clientWidth);
      const h = Math.max(280, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);

    let rafId = 0;
    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(threeScene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      orbit.dispose();
      localDisposer.disposeAll();
      disposer.disposeAll();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [open, targetObject.id]);

  // Refrescar 3D al instante ante cualquier ajuste
  useEffect(() => {
    if (!open) return;
    rebuildPreviewMeshRef.current?.();
  }, [open, currentUvConfig, textureAssetId, assetBlobs, color, metalness, roughness, showChecker]);

  // Dibujar Pad 2D interactivo para arrastrar/rotar/escalar visualmente
  useEffect(() => {
    if (!open) return;
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    const drawPad = (img: HTMLImageElement | null) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, w, h);

      // Cuadrícula de referencia UV (0..1)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const p = (w / 4) * i;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }

      // Representación aproximada de mosaico / escala / rotación / offset
      ctx.save();
      const tileW = w / Math.max(0.15, repeatX);
      const tileH = h / Math.max(0.15, repeatY);
      const rad = (-rotationDeg * Math.PI) / 180;
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(rad);

      const cols = Math.min(8, Math.ceil(repeatX) + 2);
      const rows = Math.min(8, Math.ceil(repeatY) + 2);
      const shiftX = (offsetX % 1) * tileW;
      const shiftY = (offsetY % 1) * tileH;

      for (let ry = -rows; ry <= rows; ry++) {
        for (let rx = -cols; rx <= cols; rx++) {
          const x = rx * tileW - tileW * 0.5 - shiftX;
          const y = ry * tileH - tileH * 0.5 + shiftY;
          if (img) {
            ctx.globalAlpha = rx === 0 && ry === 0 ? 0.95 : 0.42;
            ctx.drawImage(img, x, y, tileW, tileH);
          } else {
            ctx.globalAlpha = rx === 0 && ry === 0 ? 0.85 : 0.35;
            ctx.fillStyle = (rx + ry) % 2 === 0 ? '#1e293b' : '#334155';
            ctx.fillRect(x, y, tileW, tileH);
          }
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = '#38bdf8';
          ctx.strokeRect(x, y, tileW, tileH);
        }
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
    };

    const blob = textureAssetId ? assetBlobs.get(textureAssetId) : undefined;
    if (blob && !showChecker) {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        drawPad(img);
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        drawPad(null);
        URL.revokeObjectURL(url);
      };
      img.src = url;
    } else {
      drawPad(null);
    }
  }, [open, textureAssetId, assetBlobs, repeatX, repeatY, offsetX, offsetY, rotationDeg, showChecker]);

  if (!open) return null;

  const handleRepeatXChange = (val: number) => {
    const clean = Math.max(0.05, Math.min(20, Math.round(val * 100) / 100));
    setRepeatX(clean);
    if (lockAspect) setRepeatY(clean);
  };

  const handleRepeatYChange = (val: number) => {
    const clean = Math.max(0.05, Math.min(20, Math.round(val * 100) / 100));
    setRepeatY(clean);
    if (lockAspect) setRepeatX(clean);
  };

  const handleResetUv = () => {
    setProjection('mesh_uv');
    setRepeatX(1);
    setRepeatY(1);
    setOffsetX(0);
    setOffsetY(0);
    setRotationDeg(0);
    setWrapMode('repeat');
    setLockAspect(true);
  };

  const handleConfirm = () => {
    onApplyUvAndMaterial({
      textureAssetId: textureAssetId || undefined,
      color,
      metalness,
      roughness,
      uvTransform: {
        repeatX,
        repeatY,
        offsetX,
        offsetY,
        rotationDeg,
        wrapMode,
        projection,
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#111622] text-slate-100 shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0d111a] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Editor Visual de UV y Textura en Tiempo Real —{' '}
                <span className="text-sky-400">{targetObject.name}</span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Proyecta el mapa UV, escala, rota y posiciona tu textura en vivo sobre el modelo 3D.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Visor 3D en vivo */}
          <div className="relative flex-1 bg-[#0b0f19]">
            {webglError ? (
              <div className="flex h-full items-center justify-center p-6 text-center text-xs text-rose-300">
                No se pudo inicializar WebGL para la vista previa 3D.
              </div>
            ) : (
              <div ref={viewportRef} className="h-full w-full" />
            )}

            <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0f172a]/90 p-1.5 backdrop-blur">
              <button
                type="button"
                onClick={() => setShowChecker((v) => !v)}
                className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-medium ${
                  showChecker
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Grid3X3 className="h-3.5 w-3.5" />
                {showChecker ? 'Cuadrícula UV Activa' : 'Ver Cuadrícula UV'}
              </button>
              <button
                type="button"
                onClick={handleResetUv}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restablecer UV
              </button>
            </div>
          </div>

          {/* Controles derechos */}
          <div className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-800 bg-[#141a26] p-3.5 md:w-[375px]">
            {/* Textura Base + Upload */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                  Textura y Material
                </span>
                {onImportFiles && (
                  <>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          pendingAutoSelectRef.current = true;
                          onImportFiles(e.target.files);
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="flex items-center gap-1 rounded bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      Subir PNG/JPG
                    </button>
                  </>
                )}
              </div>

              <select
                value={textureAssetId}
                onChange={(e) => {
                  setTextureAssetId(e.target.value);
                  setShowChecker(false);
                }}
                className="w-full rounded-lg border border-slate-700 bg-[#0d111a] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">(Sin textura extra — usar color / textura del modelo)</option>
                {imageAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 gap-2 pt-1 text-[10px]">
                <label className="block">
                  <span className="text-slate-400">Tinte</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="mt-0.5 h-7 w-full cursor-pointer rounded border border-slate-700 bg-[#0d111a]"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Metal ({metalness.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={metalness}
                    onChange={(e) => setMetalness(Number(e.target.value))}
                    className="mt-2 w-full accent-sky-500"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Rugos. ({roughness.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={roughness}
                    onChange={(e) => setRoughness(Number(e.target.value))}
                    className="mt-2 w-full accent-sky-500"
                  />
                </label>
              </div>
            </div>

            {/* Proyección UV */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-300">
                Generar Mapa UV (Proyección)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PROJECTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setProjection(opt.id)}
                    title={opt.hint}
                    className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition ${
                      projection === opt.id
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700/80 bg-[#0d111a] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Pad 2D Interactivo + Transformación UV */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                  Escalar, Rotar y Posicionar
                </span>
                <button
                  type="button"
                  onClick={() => setLockAspect((v) => !v)}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium ${
                    lockAspect
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {lockAspect ? <Link2 className="h-3 w-3" /> : <Link2Off className="h-3 w-3" />}
                  {lockAspect ? 'Proporcional' : 'Libre'}
                </button>
              </div>

              <div className="flex items-center gap-3">
                <canvas
                  ref={padCanvasRef}
                  width={132}
                  height={132}
                  className="shrink-0 cursor-move rounded-lg border border-slate-700 bg-[#090d16]"
                  title="Arrastra para mover textura · Rueda para escalar"
                  onPointerDown={(e) => {
                    (e.target as HTMLElement).setPointerCapture(e.pointerId);
                    padDragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
                  }}
                  onPointerMove={(e) => {
                    if (!padDragRef.current.active) return;
                    const dx = (e.clientX - padDragRef.current.lastX) / 132;
                    const dy = (e.clientY - padDragRef.current.lastY) / 132;
                    padDragRef.current.lastX = e.clientX;
                    padDragRef.current.lastY = e.clientY;
                    setOffsetX((v) => Math.round((v - dx) * 100) / 100);
                    setOffsetY((v) => Math.round((v + dy) * 100) / 100);
                  }}
                  onPointerUp={() => {
                    padDragRef.current.active = false;
                  }}
                  onWheel={(e) => {
                    e.preventDefault();
                    const factor = e.deltaY < 0 ? 1.1 : 0.9;
                    setRepeatX((v) => Math.max(0.1, Math.min(20, Math.round(v * factor * 100) / 100)));
                    setRepeatY((v) => Math.max(0.1, Math.min(20, Math.round(v * factor * 100) / 100)));
                  }}
                />
                <div className="flex-1 space-y-1.5 text-[10px]">
                  <p className="text-slate-400">
                    Arrastra en el cuadro para posicionar o gira la rueda para escalar.
                  </p>
                  <label className="block">
                    <span className="text-slate-300">Escala U ({repeatX.toFixed(2)}x)</span>
                    <input
                      type="range"
                      min={0.1}
                      max={12}
                      step={0.05}
                      value={repeatX}
                      onChange={(e) => handleRepeatXChange(Number(e.target.value))}
                      className="w-full accent-sky-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-300">Escala V ({repeatY.toFixed(2)}x)</span>
                    <input
                      type="range"
                      min={0.1}
                      max={12}
                      step={0.05}
                      value={repeatY}
                      onChange={(e) => handleRepeatYChange(Number(e.target.value))}
                      className="w-full accent-sky-500"
                    />
                  </label>
                </div>
              </div>

              {/* Rotación */}
              <div className="space-y-1 text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Rotación ({Math.round(rotationDeg)}°)</span>
                  <div className="flex gap-1">
                    {[0, 45, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => setRotationDeg(deg)}
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          Math.round(rotationDeg) === deg
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={rotationDeg}
                  onChange={(e) => setRotationDeg(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>

              {/* Offset & Bordes */}
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <label className="block">
                  <span className="text-slate-400">Despl. X</span>
                  <input
                    type="number"
                    step={0.05}
                    value={offsetX}
                    onChange={(e) => setOffsetX(Number(e.target.value) || 0)}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-1.5 py-1 text-[11px] text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Despl. Y</span>
                  <input
                    type="number"
                    step={0.05}
                    value={offsetY}
                    onChange={(e) => setOffsetY(Number(e.target.value) || 0)}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-1.5 py-1 text-[11px] text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-400">Bordes</span>
                  <select
                    value={wrapMode}
                    onChange={(e) =>
                      setWrapMode(e.target.value as 'repeat' | 'clamp' | 'mirror')
                    }
                    className="mt-0.5 w-full rounded border border-slate-700 bg-[#0d111a] px-1 py-1 text-[11px] text-white"
                  >
                    <option value="repeat">Repetir</option>
                    <option value="mirror">Espejo</option>
                    <option value="clamp">Estirar</option>
                  </select>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-[#0d111a] px-4 py-2.5">
          <span className="text-[11px] text-slate-400">
            Proyección: <strong className="text-sky-300">{projection}</strong> · Repetición:{' '}
            <strong className="text-white">
              {repeatX.toFixed(2)} × {repeatY.toFixed(2)}
            </strong>{' '}
            · Rotación: <strong className="text-amber-300">{Math.round(rotationDeg)}°</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Check className="h-3.5 w-3.5" />
              Aplicar UV y Material al Modelo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
