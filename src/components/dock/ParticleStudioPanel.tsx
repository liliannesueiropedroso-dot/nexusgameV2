import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Flame,
  ImagePlus,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type {
  GameObjectData,
  ParticleEmitterConfig,
  ParticleEmitterLayer,
  ParticleEmitterShape,
  ParticlePresetId,
  ParticleRenderShape,
} from '../../engine/core/types';
import { getParticlePresetDefaults } from '../../engine/runtime/behaviorRuntime';
import { interpolateHexColor, sampleVfxCurve } from '../../engine/vfx/particlePool';
import { createId } from '../../utils/id';
import { NumericInput } from '../common/NumericInput';
import type { ProjectAssetMeta } from '../../project/models/project';

interface CurvePt {
  t: number;
  v: number;
}

function toCurvePts(curve?: number[]): CurvePt[] {
  const arr = curve && curve.length >= 2 ? curve : [1, 0.78, 0.55, 0.3, 0.1];
  const n = arr.length - 1;
  return arr.map((v, i) => ({ t: Number((i / n).toFixed(2)), v }));
}

function resampleCurvePts(pts: CurvePt[], samples = 6): number[] {
  const sorted = [...pts].sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return [1, 0.5, 0.1];
  if (sorted.length === 1) return [sorted[0].v, sorted[0].v];
  const out: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    if (t <= sorted[0].t) {
      out.push(Number(sorted[0].v.toFixed(2)));
      continue;
    }
    if (t >= sorted[sorted.length - 1].t) {
      out.push(Number(sorted[sorted.length - 1].v.toFixed(2)));
      continue;
    }
    let val = sorted[0].v;
    for (let j = 0; j < sorted.length - 1; j++) {
      const a = sorted[j];
      const b = sorted[j + 1];
      if (t >= a.t && t <= b.t) {
        const span = Math.max(0.0001, b.t - a.t);
        const f = (t - a.t) / span;
        val = a.v + (b.v - a.v) * f;
        break;
      }
    }
    out.push(Number(val.toFixed(2)));
  }
  return out;
}

interface ParticleStudioPanelProps {
  objects: GameObjectData[];
  selectedObjectId?: string | null;
  assets?: ProjectAssetMeta[];
  assetBlobs?: Map<string, Blob>;
  onUpdateObject?: (id: string, updater: (obj: GameObjectData) => GameObjectData) => void;
  onSelectObjectById: (id: string) => void;
  onImportFiles?: (files: File[]) => Promise<ProjectAssetMeta[] | void> | void;
  onCreateAsset?: (meta: ProjectAssetMeta, blob: Blob) => Promise<void> | void;
}

const PRESET_LIST: Array<{ id: ParticlePresetId; label: string }> = [
  { id: 'explosion', label: 'Explosión' },
  { id: 'fire', label: 'Fuego' },
  { id: 'smoke', label: 'Humo' },
  { id: 'sparks', label: 'Chispas' },
  { id: 'magic', label: 'Magia' },
  { id: 'dust', label: 'Polvo' },
  { id: 'rain', label: 'Lluvia' },
  { id: 'snow', label: 'Nieve' },
  { id: 'liquid', label: 'Líquido' },
  { id: 'waterfall', label: 'Cascada' },
  { id: 'ripple', label: 'Ondas' },
];

const DEFAULT_CURVE_LINEAR_DOWN: number[] = [1, 0.78, 0.55, 0.3, 0.1];

const CURVE_PRESETS: Record<string, number[]> = {
  Campana: [0.15, 0.85, 1, 0.8, 0.35, 0.05],
  Decaer: [1, 0.78, 0.55, 0.3, 0.05],
  Crecer: [0.2, 0.45, 0.7, 0.9, 1],
  Pulso: [0.25, 1, 0.45, 0.95, 0.1],
};

const DEFAULT_EMITTER: ParticleEmitterConfig = {
  enabled: false,
  preset: 'fire',
  rate: 28,
  maxParticles: 240,
  speedMin: 40,
  speedMax: 110,
  angleDeg: -90,
  spreadDeg: 36,
  gravity: -40,
  gravityX: 0,
  sizeStart: 8,
  sizeEnd: 2,
  lifetime: 0.65,
  colorStart: '#facc15',
  colorEnd: '#ef4444',
  blendAlpha: 0.9,
  alphaStart: 1,
  alphaEnd: 0,
  emitterShape: 'point',
  particleShape: 'circle',
  emitterRadius: 18,
  drag: 0,
  turbulence: 0,
  spritesheetFps: 12,
  burstCount: 0,
  emitDelay: 0,
  layers: [],
};

interface StudioParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  gravityX: number;
  drag: number;
  turbulence: number;
  sizeStart: number;
  sizeEnd: number;
  colorStart: string;
  colorMid?: string;
  colorEnd: string;
  blendAlpha: number;
  alphaStart: number;
  alphaEnd: number;
  additive: boolean;
  shape: ParticleRenderShape;
  textureAssetId?: string | null;
  cols: number;
  rows: number;
  spritesheetFps: number;
  sizeCurve?: number[];
  alphaCurve?: number[];
  speedCurve?: number[];
  rotation: number;
  rotationSpeed: number;
  age: number;
  maxAge: number;
}

function buildLayerFromPreset(preset: ParticlePresetId, name: string): ParticleEmitterLayer {
  const defs = getParticlePresetDefaults(preset);
  return {
    id: createId('vfx'),
    name,
    enabled: true,
    preset,
    rate: defs.rate ?? 24,
    maxParticles: defs.maxParticles ?? 160,
    speedMin: defs.speedMin ?? 40,
    speedMax: defs.speedMax ?? 120,
    angleDeg: defs.angleDeg ?? -90,
    spreadDeg: defs.spreadDeg ?? 45,
    gravity: defs.gravity ?? 0,
    gravityX: defs.gravityX ?? 0,
    sizeStart: defs.sizeStart ?? 6,
    sizeEnd: defs.sizeEnd ?? 1,
    lifetime: defs.lifetime ?? 0.65,
    colorStart: defs.colorStart ?? '#fef08a',
    colorMid: defs.colorMid,
    colorEnd: defs.colorEnd ?? '#f97316',
    blendAlpha: defs.blendAlpha ?? 0.9,
    alphaStart: defs.alphaStart ?? 1,
    alphaEnd: defs.alphaEnd ?? 0,
    rotationSpeed: 0,
    textureAssetId: null,
    cols: 1,
    rows: 1,
    spritesheetFps: 12,
    additive: preset === 'sparks' || preset === 'fire' || preset === 'magic',
    emitterShape: defs.emitterShape ?? 'point',
    particleShape: defs.particleShape ?? 'circle',
    emitterRadius: defs.emitterRadius ?? 18,
    burstCount: 0,
    emitDelay: 0,
    offsetX: 0,
    offsetY: 0,
  };
}

export const ParticleStudioPanel: React.FC<ParticleStudioPanelProps> = ({
  objects,
  selectedObjectId,
  assets = [],
  assetBlobs,
  onUpdateObject,
  onSelectObjectById,
  onImportFiles,
  onCreateAsset,
}) => {
  const [targetId, setTargetId] = useState<string>(
    selectedObjectId ?? objects[0]?.id ?? ''
  );
  const [activeLayerId, setActiveLayerId] = useState<'base' | string>('base');
  const [activeCurveKind, setActiveCurveKind] = useState<'sizeCurve' | 'alphaCurve' | 'speedCurve'>('sizeCurve');
  const [uploadingPng, setUploadingPng] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewBurstTriggerRef = useRef<number>(0);

  // Cache de imágenes decodificadas desde assetBlobs para vista previa real con PNG/Spritesheets
  const imgCacheRef = useRef<Map<string, { url: string; img: HTMLImageElement; ready: boolean }>>(
    new Map()
  );

  useEffect(() => {
    if (selectedObjectId && objects.some((o) => o.id === selectedObjectId)) {
      setTargetId(selectedObjectId);
    } else if (!objects.some((o) => o.id === targetId)) {
      setTargetId(objects[0]?.id ?? '');
    }
  }, [selectedObjectId, objects, targetId]);

  const activeObj = objects.find((o) => o.id === targetId) ?? null;
  const emitter: ParticleEmitterConfig = useMemo(
    () =>
      activeObj?.particleEmitter
        ? { ...DEFAULT_EMITTER, ...activeObj.particleEmitter }
        : DEFAULT_EMITTER,
    [activeObj?.particleEmitter]
  );

  const extraLayers = emitter.layers ?? [];

  useEffect(() => {
    if (activeLayerId !== 'base' && !extraLayers.some((l) => l.id === activeLayerId)) {
      setActiveLayerId('base');
    }
  }, [activeLayerId, extraLayers]);

  const selectedExtraLayer =
    activeLayerId === 'base'
      ? null
      : extraLayers.find((l) => l.id === activeLayerId) ?? null;

  const activeConfig = selectedExtraLayer ?? emitter;

  const emitterRef = useRef(emitter);
  emitterRef.current = emitter;

  // Sincroniza URLs de blobs de texturas usadas en partículas
  const activeTexBlobUrl = useMemo(() => {
    const texId = activeConfig.textureAssetId;
    if (!texId || !assetBlobs) return null;
    const blob = assetBlobs.get(texId);
    if (!blob) return null;
    return URL.createObjectURL(blob);
  }, [activeConfig.textureAssetId, assetBlobs]);

  useEffect(() => {
    return () => {
      if (activeTexBlobUrl) URL.revokeObjectURL(activeTexBlobUrl);
    };
  }, [activeTexBlobUrl]);

  useEffect(() => {
    if (!assetBlobs) return;
    const neededIds = new Set<string>();
    if (emitter.textureAssetId) neededIds.add(emitter.textureAssetId);
    for (const l of extraLayers) {
      if (l.textureAssetId) neededIds.add(l.textureAssetId);
    }
    const cache = imgCacheRef.current;
    for (const id of neededIds) {
      if (cache.has(id)) continue;
      const blob = assetBlobs.get(id);
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      const img = new Image();
      const entry = { url, img, ready: false };
      img.onload = () => {
        entry.ready = true;
      };
      img.src = url;
      cache.set(id, entry);
    }
  }, [assetBlobs, emitter.textureAssetId, extraLayers]);

  useEffect(() => {
    const cache = imgCacheRef.current;
    return () => {
      for (const entry of cache.values()) {
        URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    };
  }, []);

  const updateEmitter = (patch: Partial<ParticleEmitterConfig>) => {
    if (!activeObj || !onUpdateObject) return;
    onUpdateObject(activeObj.id, (prev) => ({
      ...prev,
      particleEmitter: {
        ...DEFAULT_EMITTER,
        ...(prev.particleEmitter ?? {}),
        ...patch,
      },
    }));
  };

  const updateActiveTarget = (patch: Partial<ParticleEmitterLayer>) => {
    if (!selectedExtraLayer) {
      updateEmitter(patch);
      return;
    }
    const nextLayers = extraLayers.map((layer) =>
      layer.id === selectedExtraLayer.id ? { ...layer, ...patch } : layer
    );
    updateEmitter({ layers: nextLayers });
  };

  const handleUploadPngForLayer = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeObj) return;
    setUploadingPng(true);
    try {
      if (onImportFiles) {
        const result = await onImportFiles([file]);
        if (Array.isArray(result) && result.length > 0) {
          updateActiveTarget({
            textureAssetId: result[0].id,
            enabled: true,
          });
          return;
        }
      }
      if (onCreateAsset) {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? 'png';
        const fmt =
          ext === 'webp' || ext === 'jpg' || ext === 'jpeg' || ext === 'gif' || ext === 'svg'
            ? (ext === 'jpeg' ? 'jpg' : ext)
            : 'png';
        const meta: ProjectAssetMeta = {
          id: createId('asset'),
          name: file.name.replace(/\.[^.]+$/, '') || 'vfx_sprite',
          filename: file.name,
          kind: 'image',
          format: fmt as ProjectAssetMeta['format'],
          mimeType: file.type || 'image/png',
          width: 128,
          height: 128,
          size: file.size,
          thumbnailDataUrl: '',
          createdAt: Date.now(),
          folderId: null,
        };
        await onCreateAsset(meta, file);
        updateActiveTarget({
          textureAssetId: meta.id,
          enabled: true,
        });
      }
    } finally {
      setUploadingPng(false);
    }
  };

  const applyPreset = (preset: ParticlePresetId) => {
    const defs = getParticlePresetDefaults(preset);
    if (!selectedExtraLayer) {
      updateEmitter({
        ...defs,
        preset,
        enabled: true,
      });
    } else {
      updateActiveTarget({
        ...defs,
        preset,
        enabled: true,
      });
    }
  };

  const handleAddLayer = () => {
    if (!activeObj || !onUpdateObject) return;
    const defaultPreset: ParticlePresetId =
      emitter.preset === 'fire' ? 'sparks' : emitter.preset === 'explosion' ? 'smoke' : 'magic';
    const nextLayer = buildLayerFromPreset(
      defaultPreset,
      `Capa ${extraLayers.length + 2}`
    );
    updateEmitter({
      enabled: true,
      layers: [...extraLayers, nextLayer],
    });
    setActiveLayerId(nextLayer.id);
  };

  const handleDuplicateLayer = () => {
    if (!activeObj || !onUpdateObject) return;
    const src = selectedExtraLayer;
    const cloned: ParticleEmitterLayer = src
      ? {
          ...src,
          id: createId('vfx'),
          name: `${src.name} copia`,
        }
      : {
          id: createId('vfx'),
          name: `Capa ${extraLayers.length + 2}`,
          enabled: true,
          preset: emitter.preset,
          rate: emitter.rate,
          maxParticles: emitter.maxParticles,
          speedMin: emitter.speedMin,
          speedMax: emitter.speedMax,
          angleDeg: emitter.angleDeg,
          spreadDeg: emitter.spreadDeg,
          gravity: emitter.gravity,
          gravityX: emitter.gravityX ?? 0,
          sizeStart: emitter.sizeStart,
          sizeEnd: emitter.sizeEnd,
          lifetime: emitter.lifetime,
          colorStart: emitter.colorStart,
          colorMid: emitter.colorMid,
          colorEnd: emitter.colorEnd,
          blendAlpha: emitter.blendAlpha,
          alphaStart: emitter.alphaStart ?? 1,
          alphaEnd: emitter.alphaEnd ?? 0,
          rotationSpeed: emitter.rotationSpeed ?? 0,
          rotInitialMin: emitter.rotInitialMin,
          rotInitialMax: emitter.rotInitialMax,
          textureAssetId: emitter.textureAssetId ?? null,
          cols: emitter.cols ?? 1,
          rows: emitter.rows ?? 1,
          spritesheetFps: emitter.spritesheetFps ?? 12,
          additive: emitter.additive ?? false,
          emitterShape: emitter.emitterShape ?? 'point',
          particleShape: emitter.particleShape ?? 'circle',
          emitterRadius: emitter.emitterRadius ?? 18,
          burstCount: emitter.burstCount ?? 0,
          emitDelay: emitter.emitDelay ?? 0,
          offsetX: 0,
          offsetY: 0,
        };
    updateEmitter({
      enabled: true,
      layers: [...extraLayers, cloned],
    });
    setActiveLayerId(cloned.id);
  };

  const handleDeleteLayer = (layerId: string) => {
    const nextLayers = extraLayers.filter((l) => l.id !== layerId);
    updateEmitter({ layers: nextLayers });
    if (activeLayerId === layerId) {
      setActiveLayerId(nextLayers[0]?.id ?? 'base');
    }
  };

  // Vista previa animada en tiempo real (capa base + todas las capas activas + PNG reales)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles: StudioParticle[] = [];
    const accumulators = new Map<string, number>();
    const elapsedMap = new Map<string, number>();
    let lastTime = performance.now();
    let lastBurstSeq = previewBurstTriggerRef.current;
    let rafId = 0;

    const spawnParticlesFromSource = (
      src: ParticleEmitterConfig | ParticleEmitterLayer,
      ox: number,
      oy: number,
      toSpawn: number
    ) => {
      if (toSpawn <= 0) return;
      const angleBase = (src.angleDeg * Math.PI) / 180;
      const spreadRad = (src.spreadDeg * Math.PI) / 180;
      const sMin = Math.min(src.speedMin, src.speedMax);
      const sMax = Math.max(src.speedMin, src.speedMax);
      const cap = Math.min(2400, Math.max(80, (emitterRef.current.maxParticles || 200) * 2));
      const rad = Math.max(1, src.emitterRadius ?? 18);

      for (let i = 0; i < toSpawn; i++) {
        if (particles.length >= cap) break;
        const ang = angleBase + (Math.random() - 0.5) * spreadRad;
        const spd = sMin + Math.random() * (sMax - sMin);
        const eshape = src.emitterShape ?? 'point';
        let sxOff = 0;
        let syOff = 0;
        if (eshape === 'ring') {
          const ra = Math.random() * Math.PI * 2;
          sxOff = Math.cos(ra) * rad;
          syOff = Math.sin(ra) * rad;
        } else if (eshape === 'sphere' || eshape === 'box') {
          sxOff = (Math.random() - 0.5) * rad * 2;
          syOff = (Math.random() - 0.5) * rad * 1.4;
        } else if (eshape === 'line') {
          const perp = angleBase + Math.PI / 2;
          const d = (Math.random() - 0.5) * rad * 2;
          sxOff = Math.cos(perp) * d;
          syOff = Math.sin(perp) * d;
        } else if (eshape === 'cone') {
          sxOff = (Math.random() - 0.5) * Math.min(18, rad * 0.4);
        }

        const initRot =
          src.rotInitialMin !== undefined || src.rotInitialMax !== undefined
            ? (((src.rotInitialMin ?? 0) +
                Math.random() * ((src.rotInitialMax ?? src.rotInitialMin ?? 0) - (src.rotInitialMin ?? 0))) *
                Math.PI) /
              180
            : ang;

        particles.push({
          x: canvas.width / 2 + ox * 0.55 + sxOff,
          y: canvas.height * 0.68 + oy * 0.55 + syOff,
          vx: Math.cos(ang) * spd * 0.65,
          vy: Math.sin(ang) * spd * 0.65,
          gravity: src.gravity,
          gravityX: src.gravityX ?? 0,
          drag: src.drag ?? 0,
          turbulence: src.turbulence ?? 0,
          sizeStart: src.sizeStart,
          sizeEnd: src.sizeEnd,
          colorStart: src.colorStart,
          colorMid: src.colorMid,
          colorEnd: src.colorEnd,
          blendAlpha: src.blendAlpha,
          alphaStart: src.alphaStart ?? 1,
          alphaEnd: src.alphaEnd ?? 0,
          additive: Boolean(src.additive),
          shape: src.particleShape ?? 'circle',
          textureAssetId: src.textureAssetId ?? null,
          cols: Math.max(1, src.cols ?? 1),
          rows: Math.max(1, src.rows ?? 1),
          spritesheetFps: Math.max(1, src.spritesheetFps ?? 12),
          sizeCurve: src.sizeCurve,
          alphaCurve: src.alphaCurve,
          speedCurve: src.speedCurve,
          rotation: initRot,
          rotationSpeed: ((src.rotationSpeed ?? 0) * Math.PI) / 180,
          age: 0,
          maxAge: Math.max(0.05, src.lifetime),
        });
      }
    };

    const tickSource = (
      key: string,
      src: ParticleEmitterConfig | ParticleEmitterLayer,
      ox: number,
      oy: number,
      dt: number
    ) => {
      const prevEl = elapsedMap.get(key) ?? 0;
      const nextEl = prevEl + dt;
      elapsedMap.set(key, nextEl);
      const delay = Math.max(0, src.emitDelay ?? 0);
      if (nextEl < delay) return;

      const rate = Math.max(0, src.rate);
      const acc = (accumulators.get(key) ?? 0) + dt * rate;
      const toSpawn = Math.min(48, Math.floor(acc));
      accumulators.set(key, acc - toSpawn);
      spawnParticlesFromSource(src, ox, oy, toSpawn);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cur = emitterRef.current;
      if (previewBurstTriggerRef.current !== lastBurstSeq) {
        lastBurstSeq = previewBurstTriggerRef.current;
        spawnParticlesFromSource(cur, 0, 0, Math.max(12, cur.burstCount || 28));
        for (const layer of cur.layers ?? []) {
          if (!layer.enabled) continue;
          spawnParticlesFromSource(
            layer,
            layer.offsetX ?? 0,
            layer.offsetY ?? 0,
            Math.max(8, layer.burstCount || 20)
          );
        }
      }

      tickSource('base', cur, 0, 0, dt);
      for (const layer of cur.layers ?? []) {
        if (!layer.enabled) continue;
        tickSource(layer.id, layer, layer.offsetX ?? 0, layer.offsetY ?? 0, dt);
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0c0d12';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Cruz de origen
      ctx.strokeStyle = '#262734';
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2 - 8, canvas.height * 0.68);
      ctx.lineTo(canvas.width / 2 + 8, canvas.height * 0.68);
      ctx.moveTo(canvas.width / 2, canvas.height * 0.68 - 8);
      ctx.lineTo(canvas.width / 2, canvas.height * 0.68 + 8);
      ctx.stroke();

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          particles.splice(i, 1);
          continue;
        }
        const t = p.age / p.maxAge;
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx = p.vx * damp + p.gravityX * 0.65 * dt;
        p.vy = p.vy * damp + p.gravity * 0.65 * dt;
        if (p.turbulence > 0) {
          p.vx += Math.sin(p.age * 11 + i) * p.turbulence * 0.6 * dt;
          p.vy += Math.cos(p.age * 9 + i) * p.turbulence * 0.35 * dt;
        }
        const spdMul = p.speedCurve?.length ? sampleVfxCurve(p.speedCurve, t, 1, 1) : 1;
        p.x += p.vx * spdMul * dt;
        p.y += p.vy * spdMul * dt;
        p.rotation += p.rotationSpeed * dt;

        const size = Math.max(1, sampleVfxCurve(p.sizeCurve, t, p.sizeStart, p.sizeEnd));
        const alphaMul = sampleVfxCurve(p.alphaCurve, t, p.alphaStart, p.alphaEnd);
        const alpha = Math.max(0, Math.min(1, p.blendAlpha * alphaMul));

        ctx.globalCompositeOperation = p.additive ? 'lighter' : 'source-over';
        ctx.globalAlpha = alpha;

        const cachedImg = p.textureAssetId
          ? imgCacheRef.current.get(p.textureAssetId)
          : undefined;
        if (cachedImg && cachedImg.ready && cachedImg.img.naturalWidth > 0) {
          const totalFrames = Math.max(1, p.cols * p.rows);
          const frameIdx =
            totalFrames > 1
              ? Math.floor(p.age * p.spritesheetFps) % totalFrames
              : 0;
          const col = frameIdx % p.cols;
          const row = Math.floor(frameIdx / p.cols);
          const sw = cachedImg.img.naturalWidth / p.cols;
          const sh = cachedImg.img.naturalHeight / p.rows;
          const drawSize = Math.max(2, size * 2);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.drawImage(
            cachedImg.img,
            col * sw,
            row * sh,
            sw,
            sh,
            -drawSize / 2,
            -drawSize / 2,
            drawSize,
            drawSize
          );
          ctx.restore();
          continue;
        }

        const color = interpolateHexColor(p.colorStart, p.colorMid, p.colorEnd, t);
        ctx.fillStyle = color;
        ctx.strokeStyle = color;

        if (p.shape === 'ring') {
          ctx.lineWidth = Math.max(1.5, size * 0.22);
          ctx.beginPath();
          ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.shape === 'spark') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.fillRect(-size * 1.4, -Math.max(1, size * 0.25), size * 2.8, Math.max(2, size * 0.5));
          ctx.restore();
        } else if (p.shape === 'liquid') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.scale(1.15, 0.85);
          ctx.beginPath();
          ctx.arc(0, 0, size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  if (objects.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-xs text-zinc-500">
        Añade primero un objeto a la escena para asociarle un emisor de partículas.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 gap-3 overflow-y-auto p-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg,image/gif,image/svg+xml"
        aria-label="Archivo de imagen PNG para capa de partículas"
        data-testid="vfx-png-file-input"
        onChange={handleUploadPngForLayer}
        className="hidden"
      />

      {/* Barra lateral de capas multicapa ilimitadas */}
      <div className="flex w-48 shrink-0 flex-col gap-1.5 rounded border border-[#2c2c34] bg-[#16161b] p-2">
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-orange-300">
            <Layers className="h-3 w-3" />
            Capas ({1 + extraLayers.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleDuplicateLayer}
              title="Duplicar capa actual"
              aria-label="Duplicar capa de partículas"
              className="rounded border border-[#32323c] bg-[#202028] p-1 text-zinc-300 hover:bg-[#2a2a35]"
            >
              <Copy className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              data-testid="vfx-add-layer-btn"
              onClick={handleAddLayer}
              title="Añadir nueva capa simultánea"
              aria-label="Añadir capa de partículas"
              className="inline-flex items-center gap-0.5 rounded bg-orange-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-orange-500 whitespace-nowrap"
            >
              <Plus className="h-2.5 w-2.5" />
              Capa
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => setActiveLayerId('base')}
            className={`flex items-center justify-between gap-1 rounded border px-2 py-1 text-left text-[11px] transition-colors ${
              activeLayerId === 'base'
                ? 'border-orange-500/70 bg-orange-500/15 text-orange-200'
                : 'border-[#2b2b34] bg-[#1b1b22] text-zinc-300 hover:bg-[#22222b]'
            }`}
          >
            <span className="truncate font-medium">1. Capa Base</span>
            <div className="flex items-center gap-1 shrink-0">
              {emitter.textureAssetId && (
                <span className="rounded bg-emerald-500/20 px-1 text-[8px] font-bold text-emerald-300">
                  PNG
                </span>
              )}
              <span className="text-[9px] text-zinc-400">{emitter.preset}</span>
            </div>
          </button>

          {extraLayers.map((layer, idx) => (
            <div
              key={layer.id}
              className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[11px] ${
                activeLayerId === layer.id
                  ? 'border-orange-500/70 bg-orange-500/15 text-orange-200'
                  : 'border-[#2b2b34] bg-[#1b1b22] text-zinc-300'
              }`}
            >
              <input
                type="checkbox"
                aria-label={`Activar ${layer.name}`}
                checked={layer.enabled}
                onChange={(e) => {
                  const next = extraLayers.map((l) =>
                    l.id === layer.id ? { ...l, enabled: e.target.checked } : l
                  );
                  updateEmitter({ layers: next });
                }}
                className="accent-orange-500 shrink-0"
              />
              <button
                type="button"
                onClick={() => setActiveLayerId(layer.id)}
                className="min-w-0 flex-1 truncate text-left"
              >
                {idx + 2}. {layer.name}
              </button>
              {layer.textureAssetId && (
                <span className="rounded bg-emerald-500/20 px-1 text-[8px] font-bold text-emerald-300 shrink-0">
                  PNG
                </span>
              )}
              <button
                type="button"
                aria-label={`Eliminar ${layer.name}`}
                onClick={() => handleDeleteLayer(layer.id)}
                className="rounded p-0.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Configuración, Textura PNG directa y Parámetros Avanzados */}
      <div className="flex-1 space-y-2 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Estudio VFX Multicapa</span>
          </div>
          <select
            aria-label="Objeto con emisor de partículas"
            value={activeObj?.id ?? ''}
            onChange={(e) => {
              setTargetId(e.target.value);
              onSelectObjectById(e.target.value);
            }}
            className="rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
          >
            {objects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 rounded border border-[#32323c] bg-[#1a1a20] px-2.5 py-1 text-xs text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={emitter.enabled}
              onChange={(e) => updateEmitter({ enabled: e.target.checked })}
              className="accent-orange-500"
            />
            <span>Emisor activo</span>
          </label>

          {selectedExtraLayer && (
            <input
              type="text"
              aria-label="Nombre de la capa de partículas"
              value={selectedExtraLayer.name}
              onChange={(e) => updateActiveTarget({ name: e.target.value })}
              className="w-32 rounded border border-[#32323c] bg-[#141416] px-2 py-1 text-xs text-zinc-100"
            />
          )}
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1">
          {PRESET_LIST.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                activeConfig.preset === p.id && emitter.enabled
                  ? 'border-orange-500/70 bg-orange-500/20 text-orange-200'
                  : 'border-[#30303a] bg-[#1c1c22] text-zinc-300 hover:bg-[#26262f]'
              }`}
            >
              <Flame className="h-3 w-3 text-orange-400" />
              <span>{p.label}</span>
            </button>
          ))}
        </div>

        {/* Bloque directo de Imagen PNG / Spritesheet por capa */}
        <div className="flex flex-wrap items-center gap-2 rounded border border-[#2c2c38] bg-[#16161e] px-2.5 py-1.5 text-[11px]">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-[#343442] bg-[#0e0f14]">
            {activeTexBlobUrl ? (
              <>
                <img
                  src={activeTexBlobUrl}
                  alt="Textura PNG de capa VFX"
                  className="h-full w-full object-contain"
                />
                {((activeConfig.cols ?? 1) > 1 || (activeConfig.rows ?? 1) > 1) && (
                  <div
                    className="pointer-events-none absolute inset-0 grid opacity-65"
                    style={{
                      gridTemplateColumns: `repeat(${activeConfig.cols ?? 1}, 1fr)`,
                      gridTemplateRows: `repeat(${activeConfig.rows ?? 1}, 1fr)`,
                    }}
                  >
                    {Array.from({
                      length: (activeConfig.cols ?? 1) * (activeConfig.rows ?? 1),
                    }).map((_, idx) => (
                      <div key={idx} className="border border-orange-400/50" />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <Sparkles className="h-4 w-4 text-zinc-600" />
            )}
          </div>

          <div className="flex flex-1 flex-wrap items-center gap-1.5 min-w-[210px]">
            <select
              aria-label="Textura de partícula"
              value={activeConfig.textureAssetId ?? ''}
              onChange={(e) => updateActiveTarget({ textureAssetId: e.target.value || null })}
              className="min-w-[120px] flex-1 rounded border border-[#32323c] bg-[#121217] px-2 py-1 text-zinc-100"
            >
              <option value="">Vectorial GPU (sin imagen)</option>
              {assets
                .filter((a) => (a.kind ?? 'image') === 'image')
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}.{a.format}
                  </option>
                ))}
            </select>

            <button
              type="button"
              data-testid="vfx-upload-png-btn"
              disabled={uploadingPng}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>{uploadingPng ? 'Subiendo...' : 'Subir PNG'}</span>
            </button>

            {activeConfig.textureAssetId && (
              <button
                type="button"
                data-testid="vfx-clear-png-btn"
                onClick={() => updateActiveTarget({ textureAssetId: null })}
                title="Quitar textura de esta capa"
                aria-label="Quitar imagen PNG de esta capa"
                className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[#3a2a2e] bg-[#24181c] px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
              >
                <X className="h-3 w-3" />
                <span>Quitar</span>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-zinc-400">
            <span className="whitespace-nowrap">Cols</span>
            <NumericInput
              ariaLabel="Columnas de textura"
              min={1}
              max={32}
              value={activeConfig.cols ?? 1}
              onChange={(cols) => updateActiveTarget({ cols: Math.max(1, Math.round(cols)) })}
              className="w-10 rounded border border-[#32323c] bg-[#121217] px-1.5 py-0.5 font-mono text-zinc-100"
            />
            <span className="whitespace-nowrap">Filas</span>
            <NumericInput
              ariaLabel="Filas de textura"
              min={1}
              max={32}
              value={activeConfig.rows ?? 1}
              onChange={(rows) => updateActiveTarget({ rows: Math.max(1, Math.round(rows)) })}
              className="w-10 rounded border border-[#32323c] bg-[#121217] px-1.5 py-0.5 font-mono text-zinc-100"
            />
            <span className="whitespace-nowrap">FPS</span>
            <NumericInput
              ariaLabel="FPS spritesheet de partícula"
              min={1}
              max={120}
              value={activeConfig.spritesheetFps ?? 12}
              onChange={(spritesheetFps) =>
                updateActiveTarget({ spritesheetFps: Math.max(1, Math.round(spritesheetFps)) })
              }
              className="w-10 rounded border border-[#32323c] bg-[#121217] px-1.5 py-0.5 font-mono text-zinc-100"
            />
          </div>
        </div>

        {/* Parámetros numéricos avanzados (sin topes artificiales bajos) */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6 text-[11px]">
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Tasa (/seg)</span>
            <NumericInput
              ariaLabel="Tasa de partículas por segundo"
              min={0}
              max={2000}
              value={activeConfig.rate}
              onChange={(rate) => updateActiveTarget({ rate })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Máx. Partículas</span>
            <NumericInput
              ariaLabel="Máximo de partículas"
              min={10}
              max={5000}
              value={activeConfig.maxParticles}
              onChange={(maxParticles) =>
                updateActiveTarget({ maxParticles: Math.max(10, Math.round(maxParticles)) })
              }
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Burst Inicial</span>
            <NumericInput
              ariaLabel="Ráfaga inicial burst"
              min={0}
              max={1000}
              value={activeConfig.burstCount ?? 0}
              onChange={(burstCount) =>
                updateActiveTarget({ burstCount: Math.max(0, Math.round(burstCount)) })
              }
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Retardo (s)</span>
            <NumericInput
              ariaLabel="Retardo de emisión"
              min={0}
              max={10}
              step={0.05}
              value={activeConfig.emitDelay ?? 0}
              onChange={(emitDelay) => updateActiveTarget({ emitDelay })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Vel. mín</span>
            <NumericInput
              ariaLabel="Velocidad mínima"
              value={activeConfig.speedMin}
              onChange={(speedMin) => updateActiveTarget({ speedMin })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Vel. máx</span>
            <NumericInput
              ariaLabel="Velocidad máxima"
              value={activeConfig.speedMax}
              onChange={(speedMax) => updateActiveTarget({ speedMax })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Ángulo (°)</span>
            <NumericInput
              ariaLabel="Ángulo de emisión"
              value={activeConfig.angleDeg}
              onChange={(angleDeg) => updateActiveTarget({ angleDeg })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Apertura (°)</span>
            <NumericInput
              ariaLabel="Apertura de emisión"
              min={0}
              max={360}
              value={activeConfig.spreadDeg}
              onChange={(spreadDeg) => updateActiveTarget({ spreadDeg })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Gravedad Y</span>
            <NumericInput
              ariaLabel="Gravedad de partículas"
              value={activeConfig.gravity}
              onChange={(gravity) => updateActiveTarget({ gravity })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Viento X</span>
            <NumericInput
              ariaLabel="Viento horizontal gravedad X"
              value={activeConfig.gravityX ?? 0}
              onChange={(gravityX) => updateActiveTarget({ gravityX })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Tam. inicio</span>
            <NumericInput
              ariaLabel="Tamaño inicial"
              min={0.5}
              max={512}
              value={activeConfig.sizeStart}
              onChange={(sizeStart) => updateActiveTarget({ sizeStart })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Tam. fin</span>
            <NumericInput
              ariaLabel="Tamaño final"
              min={0}
              max={512}
              value={activeConfig.sizeEnd}
              onChange={(sizeEnd) => updateActiveTarget({ sizeEnd })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Vida (s)</span>
            <NumericInput
              ariaLabel="Duración de vida"
              min={0.05}
              max={30}
              step={0.05}
              value={activeConfig.lifetime}
              onChange={(lifetime) => updateActiveTarget({ lifetime })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Radio Emisor</span>
            <NumericInput
              ariaLabel="Radio de emisión"
              min={0}
              max={500}
              value={activeConfig.emitterRadius ?? 18}
              onChange={(emitterRadius) => updateActiveTarget({ emitterRadius })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Opacidad</span>
            <NumericInput
              ariaLabel="Opacidad mezcla"
              min={0}
              max={1}
              step={0.05}
              value={activeConfig.blendAlpha}
              onChange={(blendAlpha) => updateActiveTarget({ blendAlpha })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Rot. (°/s)</span>
            <NumericInput
              ariaLabel="Rotación grados por segundo"
              value={activeConfig.rotationSpeed ?? 0}
              onChange={(rotationSpeed) => updateActiveTarget({ rotationSpeed })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Color inicio</span>
            <input
              type="color"
              aria-label="Color inicio partículas"
              value={activeConfig.colorStart}
              onChange={(e) => updateActiveTarget({ colorStart: e.target.value })}
              className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
            />
          </label>
          <div className="flex flex-col gap-0.5 text-zinc-400">
            <label className="flex items-center justify-between cursor-pointer">
              <span>Color medio</span>
              <input
                type="checkbox"
                aria-label="Usar color intermedio"
                checked={Boolean(activeConfig.colorMid)}
                onChange={(e) =>
                  updateActiveTarget({
                    colorMid: e.target.checked ? activeConfig.colorMid ?? '#ffffff' : undefined,
                  })
                }
                className="accent-orange-500"
              />
            </label>
            <input
              type="color"
              aria-label="Color medio partículas"
              disabled={!activeConfig.colorMid}
              value={activeConfig.colorMid ?? '#ffffff'}
              onChange={(e) => updateActiveTarget({ colorMid: e.target.value })}
              className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5 disabled:opacity-35"
            />
          </div>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Color fin</span>
            <input
              type="color"
              aria-label="Color fin partículas"
              value={activeConfig.colorEnd}
              onChange={(e) => updateActiveTarget({ colorEnd: e.target.value })}
              className="h-7 w-full cursor-pointer rounded border border-[#32323c] bg-[#141416] p-0.5"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Forma Emisor</span>
            <select
              aria-label="Forma de emisor"
              value={activeConfig.emitterShape ?? 'point'}
              onChange={(e) =>
                updateActiveTarget({ emitterShape: e.target.value as ParticleEmitterShape })
              }
              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-zinc-100"
            >
              <option value="point">Punto</option>
              <option value="sphere">Esfera</option>
              <option value="ring">Anillo</option>
              <option value="cone">Cono</option>
              <option value="box">Caja</option>
              <option value="line">Línea / Cortina</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Forma Vectorial</span>
            <select
              aria-label="Forma de partícula"
              value={activeConfig.particleShape ?? 'circle'}
              onChange={(e) =>
                updateActiveTarget({ particleShape: e.target.value as ParticleRenderShape })
              }
              className="rounded border border-[#32323c] bg-[#141416] px-1.5 py-1 text-zinc-100"
            >
              <option value="circle">Círculo</option>
              <option value="liquid">Líquido / Gota</option>
              <option value="spark">Chispa</option>
              <option value="smoke">Humo suave</option>
              <option value="ring">Onda / Anillo</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Fricción (Drag)</span>
            <NumericInput
              ariaLabel="Fricción o drag"
              min={0}
              max={20}
              step={0.1}
              value={activeConfig.drag ?? 0}
              onChange={(drag) => updateActiveTarget({ drag })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-zinc-400">
            <span>Turbulencia</span>
            <NumericInput
              ariaLabel="Turbulencia"
              min={0}
              max={1000}
              value={activeConfig.turbulence ?? 0}
              onChange={(turbulence) => updateActiveTarget({ turbulence })}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
            />
          </label>
          {selectedExtraLayer && (
            <label className="flex flex-col gap-0.5 text-zinc-400">
              <span>Desfase X / Y</span>
              <div className="flex gap-1">
                <NumericInput
                  ariaLabel="Desfase horizontal de capa"
                  value={selectedExtraLayer.offsetX ?? 0}
                  onChange={(offsetX) => updateActiveTarget({ offsetX })}
                  className="w-1/2 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-zinc-100"
                />
                <NumericInput
                  ariaLabel="Desfase vertical de capa"
                  value={selectedExtraLayer.offsetY ?? 0}
                  onChange={(offsetY) => updateActiveTarget({ offsetY })}
                  className="w-1/2 rounded border border-[#32323c] bg-[#141416] px-1.5 py-0.5 font-mono text-zinc-100"
                />
              </div>
            </label>
          )}
          <label className="flex items-center gap-1.5 pt-4 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(activeConfig.additive)}
              onChange={(e) => updateActiveTarget({ additive: e.target.checked })}
              className="accent-orange-500"
            />
            <span>Brillo Aditivo</span>
          </label>
        </div>

        {/* Curvas de Vida interactivas SVG */}
        {(() => {
          const curCurveArr = activeConfig[activeCurveKind]?.length
            ? activeConfig[activeCurveKind]!
            : DEFAULT_CURVE_LINEAR_DOWN;
          const curCurve: CurvePt[] = toCurvePts(curCurveArr);
          const ptsAttr = curCurve
            .map((pt) => `${Math.round(pt.t * 220)},${Math.round((1 - Math.max(0, Math.min(1, pt.v))) * 48 + 4)}`)
            .join(' ');
          return (
            <div className="flex flex-wrap items-center gap-3 rounded border border-[#292933] bg-[#141419] px-2.5 py-1.5 text-[10px]">
              <div className="flex flex-col gap-1">
                <span className="font-semibold uppercase tracking-wide text-orange-300">
                  Curvas de Vida (clic en gráfica)
                </span>
                <div className="flex gap-1">
                  {(
                    [
                      ['sizeCurve', 'Tamaño'],
                      ['alphaCurve', 'Opacidad'],
                      ['speedCurve', 'Velocidad'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setActiveCurveKind(k)}
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        activeCurveKind === k
                          ? 'bg-orange-600 text-white'
                          : 'bg-[#1e1e26] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  {Object.entries(CURVE_PRESETS).map(([pName, pts]) => (
                    <button
                      key={pName}
                      type="button"
                      onClick={() => updateActiveTarget({ [activeCurveKind]: pts })}
                      className="rounded border border-[#2f2f3b] bg-[#1a1a22] px-1.5 py-0.5 text-[9px] text-zinc-300 hover:border-orange-400"
                    >
                      {pName}
                    </button>
                  ))}
                </div>
              </div>

              <svg
                width={220}
                height={56}
                aria-label="Editor SVG de curva de vida VFX"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const clickT = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const clickV = Math.max(0, Math.min(1.5, 1 - (e.clientY - rect.top - 4) / 48));
                  const nextPts = [
                    ...curCurve.filter((p) => Math.abs(p.t - clickT) > 0.09),
                    { t: Number(clickT.toFixed(2)), v: Number(clickV.toFixed(2)) },
                  ]
                    .sort((a, b) => a.t - b.t)
                    .slice(0, 6);
                  updateActiveTarget({ [activeCurveKind]: resampleCurvePts(nextPts, 6) });
                }}
                className="cursor-crosshair rounded border border-[#2f2f3c] bg-[#0e0f14]"
              >
                <polyline
                  fill="none"
                  stroke="#fb923c"
                  strokeWidth={2}
                  points={ptsAttr}
                />
                {curCurve.map((pt, i) => (
                  <circle
                    key={i}
                    cx={pt.t * 220}
                    cy={(1 - Math.max(0, Math.min(1, pt.v))) * 48 + 4}
                    r={3.5}
                    fill="#fed7aa"
                    stroke="#ea580c"
                  />
                ))}
              </svg>
            </div>
          );
        })()}
      </div>

      {/* Vista previa en vivo */}
      <div className="hidden sm:flex w-52 shrink-0 flex-col items-center justify-between rounded border border-[#2c2c34] bg-[#0d0e12] p-1.5">
        <canvas
          ref={canvasRef}
          width={196}
          height={186}
          className="rounded"
        />
        <div className="mt-1 flex w-full items-center justify-between gap-1 px-1">
          <span className="text-[10px] text-zinc-500">
            {1 + extraLayers.filter((l) => l.enabled).length} capas activas
          </span>
          <button
            type="button"
            data-testid="vfx-burst-preview-btn"
            onClick={() => {
              previewBurstTriggerRef.current += 1;
            }}
            className="inline-flex items-center gap-0.5 rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-orange-200 hover:bg-orange-500/30 whitespace-nowrap"
          >
            <Zap className="h-2.5 w-2.5" />
            Burst
          </button>
        </div>
      </div>
    </div>
  );
};
