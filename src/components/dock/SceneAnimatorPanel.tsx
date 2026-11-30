import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Copy,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Spline,
  Trash2,
  Video,
  Zap,
} from 'lucide-react';
import type {
  GameObjectData,
  KeyframeInterpolation,
  KeyframePoint,
  SceneData,
  SceneSequence,
  SceneSequenceTrack,
  SequenceCameraCutClip,
  SequenceRigPoint,
  SequenceTrackKind,
  TweenEasing,
  TweenKeyframeTrack,
  TweenProperty,
} from '../../engine/core/types';
import {
  evaluateKeyframeCurve,
  evaluateSequenceAtTime,
  normalizeSequenceTime,
  sortKeyframes,
} from '../../engine/animation/sequencer';
import { evaluateEasing } from '../../engine/runtime/behaviorRuntime';
import { NumericInput } from '../common/NumericInput';
import { createId } from '../../utils/id';

interface SceneAnimatorPanelProps {
  objects: GameObjectData[];
  scenes?: SceneData[];
  activeScene?: SceneData;
  selectedObjectId?: string | null;
  onUpdateObject?: (id: string, updater: (obj: GameObjectData) => GameObjectData) => void;
  onUpdateScene?: (updater: (scene: SceneData) => SceneData) => void;
  onSelectObjectById: (id: string) => void;
}

const PROPERTY_OPTIONS: Array<{ value: TweenProperty; label: string }> = [
  { value: 'x', label: 'Posición X' },
  { value: 'y', label: 'Posición Y' },
  { value: 'z', label: 'Posición Z (3D)' },
  { value: 'rx', label: 'Rotación X 3D (°)' },
  { value: 'ry', label: 'Rotación Y 3D (°)' },
  { value: 'rz', label: 'Rotación Z 3D (°)' },
  { value: 'rotation', label: 'Rotación 2D (°)' },
  { value: 'scaleX', label: 'Escala X' },
  { value: 'scaleY', label: 'Escala Y' },
  { value: 'scaleZ', label: 'Escala Z (3D)' },
  { value: 'opacity', label: 'Opacidad (0..1)' },
  { value: 'fov', label: 'FOV Cámara (°)' },
];

const INTERP_OPTIONS: Array<{ value: KeyframeInterpolation; label: string }> = [
  { value: 'smooth', label: 'Suave (Smooth)' },
  { value: 'bezier', label: 'Bezier (Tangentes)' },
  { value: 'linear', label: 'Lineal' },
  { value: 'step', label: 'Escalonado (Step)' },
];

const EASING_OPTIONS: Array<{ value: TweenEasing; label: string }> = [
  { value: 'linear', label: 'Lineal' },
  { value: 'easeIn', label: 'Acelerar (Ease In)' },
  { value: 'easeOut', label: 'Frenar (Ease Out)' },
  { value: 'easeInOut', label: 'Suave (Ease In-Out)' },
  { value: 'bounce', label: 'Rebote (Bounce)' },
];

const TRACK_META: Record<
  SequenceTrackKind,
  { label: string; badge: string; color: string }
> = {
  camera_carousel: { label: 'Carrusel Cámara', badge: 'CARRUSEL', color: '#22d3ee' },
  camera_rail: { label: 'Riel / Spline', badge: 'RIEL', color: '#e879f9' },
  camera_cut: { label: 'Corte de Cámara', badge: 'CORTE', color: '#f59e0b' },
  transform: { label: 'Curva Objeto', badge: 'CURVA', color: '#8b5cf6' },
  camera_shake: { label: 'Sacudida Cámara', badge: 'SHAKE', color: '#f43f5e' },
  vfx_burst: { label: 'Disparo VFX', badge: 'VFX', color: '#fb923c' },
};

function readObjectTweenProp(obj: GameObjectData, prop: TweenProperty): number {
  const t3 = obj.transform3d;
  if (prop === 'x') return Number((t3 ? t3.x : obj.transform.x).toFixed(2));
  if (prop === 'y') return Number((t3 ? t3.y : obj.transform.y).toFixed(2));
  if (prop === 'z') return Number((t3 ? t3.z : 0).toFixed(2));
  if (prop === 'rotation') return Number(obj.transform.rotation.toFixed(2));
  if (prop === 'rx') return Number((t3 ? t3.rx : 0).toFixed(2));
  if (prop === 'ry') return Number((t3 ? t3.ry : 0).toFixed(2));
  if (prop === 'rz') return Number((t3 ? t3.rz : 0).toFixed(2));
  if (prop === 'scaleX') return Number((t3 ? t3.sx : obj.transform.scaleX).toFixed(2));
  if (prop === 'scaleY') return Number((t3 ? t3.sy : obj.transform.scaleY).toFixed(2));
  if (prop === 'scaleZ') return Number((t3 ? t3.sz : 1).toFixed(2));
  if (prop === 'opacity') return Number(obj.opacity.toFixed(2));
  if (prop === 'fov') return Number((obj.camera3d?.fov ?? 60).toFixed(1));
  return 0;
}

function readObjectWorldPos(obj: GameObjectData): { x: number; y: number; z: number } {
  if (obj.transform3d) {
    return { x: obj.transform3d.x, y: obj.transform3d.y, z: obj.transform3d.z };
  }
  return { x: obj.transform.x, y: obj.transform.y, z: 0 };
}

export const SceneAnimatorPanel: React.FC<SceneAnimatorPanelProps> = ({
  objects,
  activeScene,
  selectedObjectId,
  onUpdateObject,
  onUpdateScene,
  onSelectObjectById,
}) => {
  const [subMode, setSubMode] = useState<'sequencer' | 'tweens'>('sequencer');
  const [targetId, setTargetId] = useState<string>(
    selectedObjectId ?? objects[0]?.id ?? ''
  );
  const [selectedSeqId, setSelectedSeqId] = useState<string>(
    activeScene?.sequences?.[0]?.id ?? ''
  );
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');
  const [selectedKfId, setSelectedKfId] = useState<string>('');
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [previewPhase, setPreviewPhase] = useState(0);
  const [scrubOverride, setScrubOverride] = useState<number | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  const is3DScene = useMemo(
    () =>
      objects.some(
        (o) => Boolean(o.transform3d) || o.type === 'camera_3d' || o.type === 'mesh_3d'
      ) || Boolean(activeScene?.splines3d?.length || activeScene?.lighting),
    [activeScene?.splines3d, activeScene?.lighting, objects]
  );

  const sequences = activeScene?.sequences ?? [];

  useEffect(() => {
    if (selectedObjectId && objects.some((o) => o.id === selectedObjectId)) {
      setTargetId(selectedObjectId);
    } else if (!objects.some((o) => o.id === targetId)) {
      setTargetId(objects[0]?.id ?? '');
    }
  }, [selectedObjectId, objects, targetId]);

  useEffect(() => {
    if (!sequences.some((s) => s.id === selectedSeqId)) {
      setSelectedSeqId(sequences[0]?.id ?? '');
    }
  }, [sequences, selectedSeqId]);

  const activeSeq = sequences.find((s) => s.id === selectedSeqId) ?? null;

  useEffect(() => {
    if (!activeSeq) {
      setSelectedTrackId('');
      return;
    }
    if (!activeSeq.tracks.some((t) => t.id === selectedTrackId)) {
      setSelectedTrackId(activeSeq.tracks[0]?.id ?? '');
    }
  }, [activeSeq, selectedTrackId]);

  const activeTrack =
    activeSeq?.tracks.find((t) => t.id === selectedTrackId) ?? null;

  useEffect(() => {
    if (!activeTrack?.keyframes?.length) {
      setSelectedKfId('');
      return;
    }
    if (!activeTrack.keyframes.some((k) => k.id === selectedKfId)) {
      setSelectedKfId(activeTrack.keyframes[0].id);
    }
  }, [activeTrack, selectedKfId]);

  // Reproducción en vivo del Secuenciador
  useEffect(() => {
    if (!isPlaying || !activeSeq) return;
    let rafId = 0;
    let last = performance.now();
    let accum = playheadSec;
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      accum += dt;
      const norm = normalizeSequenceTime(activeSeq, accum);
      setPlayheadSec(Number(norm.timeSec.toFixed(2)));
      if (norm.finished) {
        setIsPlaying(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, activeSeq?.id, activeSeq?.duration, activeSeq?.loop, activeSeq?.pingPong]);

  // Fase continua para vista previa de tweens rápidos
  useEffect(() => {
    if (subMode !== 'tweens') return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      setPreviewPhase((elapsed * 0.65) % 1);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [subMode]);

  const updateSequences = (next: SceneSequence[]) => {
    if (!onUpdateScene) return;
    onUpdateScene((scene) => ({
      ...scene,
      sequences: next,
    }));
  };

  const updateActiveSeq = (patch: Partial<SceneSequence>) => {
    if (!activeSeq) return;
    updateSequences(sequences.map((s) => (s.id === activeSeq.id ? { ...s, ...patch } : s)));
  };

  const updateActiveTrack = (patch: Partial<SceneSequenceTrack>) => {
    if (!activeSeq || !activeTrack) return;
    updateActiveSeq({
      tracks: activeSeq.tracks.map((t) =>
        t.id === activeTrack.id ? { ...t, ...patch } : t
      ),
    });
  };

  const handleCreateSequence = () => {
    const firstObj = objects.find((o) => o.id === targetId) ?? objects[0];
    const p = firstObj ? readObjectWorldPos(firstObj) : { x: 0, y: 0, z: 0 };
    const defaultTrack: SceneSequenceTrack = {
      id: createId('tr'),
      name: is3DScene ? 'Carrusel Orbital 360°' : 'Paneo Cámara 2D',
      kind: 'camera_carousel',
      enabled: true,
      color: TRACK_META.camera_carousel.color,
      carousel: {
        pivotObjectId: firstObj?.id ?? null,
        pivotX: p.x,
        pivotY: p.y,
        pivotZ: p.z,
        radius: is3DScene ? 9 : 220,
        height: is3DScene ? 3.5 : 0,
        startAngleDeg: 0,
        sweepDeg: 360,
        tiltDeg: is3DScene ? 12 : 0,
        fov: 55,
        zoom2d: 1,
      },
    };
    const nextSeq: SceneSequence = {
      id: createId('seq'),
      name: `Cinemática ${sequences.length + 1}`,
      duration: 6,
      fps: 30,
      loop: true,
      pingPong: false,
      autoPlay: true,
      tracks: [defaultTrack],
    };
    updateSequences([...sequences, nextSeq]);
    setSelectedSeqId(nextSeq.id);
    setSelectedTrackId(defaultTrack.id);
    setPlayheadSec(0);
  };

  const handleDuplicateSequence = () => {
    if (!activeSeq) return;
    const clone: SceneSequence = {
      ...structuredClone(activeSeq),
      id: createId('seq'),
      name: `${activeSeq.name} copia`,
    };
    updateSequences([...sequences, clone]);
    setSelectedSeqId(clone.id);
  };

  const handleDeleteSequence = (seqId: string) => {
    const next = sequences.filter((s) => s.id !== seqId);
    updateSequences(next);
    if (selectedSeqId === seqId) {
      setSelectedSeqId(next[0]?.id ?? '');
    }
  };

  const handleAddTrackToSeq = (kind: SequenceTrackKind) => {
    if (!activeSeq) return;
    const dur = Math.max(0.5, activeSeq.duration || 6);
    const refObj = objects.find((o) => o.id === targetId) ?? objects[0];
    const p = refObj ? readObjectWorldPos(refObj) : { x: 0, y: 0, z: 0 };
    const camObj =
      objects.find((o) => o.type === 'camera_3d') ?? refObj ?? null;

    let newTrack: SceneSequenceTrack;
    if (kind === 'camera_carousel') {
      newTrack = {
        id: createId('tr'),
        name: `Carrusel ${activeSeq.tracks.length + 1}`,
        kind,
        enabled: true,
        color: TRACK_META[kind].color,
        carousel: {
          pivotObjectId: refObj?.id ?? null,
          pivotX: p.x,
          pivotY: p.y,
          pivotZ: p.z,
          radius: is3DScene ? 9 : 200,
          height: is3DScene ? 3.5 : 0,
          startAngleDeg: 0,
          sweepDeg: 360,
          tiltDeg: is3DScene ? 10 : 0,
          fov: 55,
          zoom2d: 1,
        },
      };
    } else if (kind === 'camera_rail') {
      const pts: SequenceRigPoint[] = is3DScene
        ? [
            { id: createId('rp'), x: p.x - 8, y: p.y + 3, z: p.z + 10, fov: 58 },
            { id: createId('rp'), x: p.x, y: p.y + 5.5, z: p.z + 6, fov: 50 },
            { id: createId('rp'), x: p.x + 8, y: p.y + 3.5, z: p.z - 4, fov: 55 },
          ]
        : [
            { id: createId('rp'), x: p.x - 180, y: p.y - 60, z: 0 },
            { id: createId('rp'), x: p.x, y: p.y - 120, z: 0 },
            { id: createId('rp'), x: p.x + 180, y: p.y - 40, z: 0 },
          ];
      newTrack = {
        id: createId('tr'),
        name: `Riel Cámara ${activeSeq.tracks.length + 1}`,
        kind,
        enabled: true,
        color: TRACK_META[kind].color,
        rail: {
          splineId: null,
          points: pts,
          closed: false,
          lookAtObjectId: refObj?.id ?? null,
          lookAtOffsetY: is3DScene ? 0.8 : 0,
          followTangent: false,
          fov: 55,
          zoom2d: 1,
          driveTargetObjectId: null,
        },
      };
    } else if (kind === 'camera_cut') {
      const half = Number((dur * 0.5).toFixed(2));
      newTrack = {
        id: createId('tr'),
        name: 'Director / Cortes',
        kind,
        enabled: true,
        color: TRACK_META[kind].color,
        cuts: [
          {
            id: createId('cut'),
            name: 'Plano 1',
            startTime: 0,
            endTime: half,
            cameraObjectId: camObj?.id ?? null,
            blendDuration: 0.35,
            fovOverride: 55,
          },
          {
            id: createId('cut'),
            name: 'Plano 2',
            startTime: half,
            endTime: dur,
            cameraObjectId: camObj?.id ?? null,
            blendDuration: 0.4,
            fovOverride: 42,
          },
        ],
      };
    } else if (kind === 'camera_shake') {
      newTrack = {
        id: createId('tr'),
        name: 'Sacudida Orgánica',
        kind,
        enabled: true,
        color: TRACK_META[kind].color,
        shakeFrequency: 16,
        keyframes: [
          { id: createId('kf'), time: 0, value: 0, interpolation: 'smooth' },
          { id: createId('kf'), time: Number((dur * 0.25).toFixed(2)), value: 0.45, interpolation: 'smooth' },
          { id: createId('kf'), time: Number((dur * 0.75).toFixed(2)), value: 0, interpolation: 'smooth' },
        ],
      };
    } else if (kind === 'vfx_burst') {
      newTrack = {
        id: createId('tr'),
        name: 'Disparo VFX',
        kind,
        enabled: true,
        color: TRACK_META[kind].color,
        targetObjectId: refObj?.id ?? null,
        burstCount: 36,
        keyframes: [
          { id: createId('kf'), time: Number((dur * 0.2).toFixed(2)), value: 36, interpolation: 'step' },
        ],
      };
    } else {
      const prop: TweenProperty = is3DScene ? 'y' : 'x';
      const baseVal = refObj ? readObjectTweenProp(refObj, prop) : 0;
      const delta = is3DScene ? 2.5 : 140;
      newTrack = {
        id: createId('tr'),
        name: `${refObj?.name ?? 'Objeto'}.${prop}`,
        kind: 'transform',
        enabled: true,
        color: TRACK_META.transform.color,
        targetObjectId: refObj?.id ?? null,
        property: prop,
        keyframes: [
          { id: createId('kf'), time: 0, value: baseVal, interpolation: 'smooth' },
          { id: createId('kf'), time: Number((dur * 0.5).toFixed(2)), value: Number((baseVal + delta).toFixed(2)), interpolation: 'smooth' },
          { id: createId('kf'), time: dur, value: baseVal, interpolation: 'smooth' },
        ],
      };
    }

    updateActiveSeq({ tracks: [...activeSeq.tracks, newTrack] });
    setSelectedTrackId(newTrack.id);
    if (newTrack.keyframes?.length) setSelectedKfId(newTrack.keyframes[0].id);
  };

  // Pose en vivo evaluada por el motor puro en el playhead actual
  const liveEval = useMemo(() => {
    if (!activeSeq || !activeScene) return null;
    return evaluateSequenceAtTime(
      activeSeq,
      activeScene,
      playheadSec,
      (id) => {
        const found = objects.find((o) => o.id === id);
        return found ? readObjectWorldPos(found) : null;
      }
    );
  }, [activeSeq, activeScene, playheadSec, objects]);

  const activeObj = objects.find((o) => o.id === targetId) ?? null;
  const tweenTracks = activeObj?.tweens ?? [];
  const updateTweenTracks = (next: TweenKeyframeTrack[]) => {
    if (!activeObj || !onUpdateObject) return;
    onUpdateObject(activeObj.id, (prev) => ({
      ...prev,
      tweens: next,
    }));
  };

  const handleAddTweenTrack = (preset?: 'camera_fov' | 'multi_curve') => {
    if (!activeObj) return;
    if (preset === 'camera_fov') {
      const fovNow = readObjectTweenProp(activeObj, 'fov');
      updateTweenTracks([
        ...tweenTracks,
        {
          id: createId('tw'),
          name: `cam_zoom_${tweenTracks.length + 1}`,
          property: 'fov',
          from: fovNow,
          to: Math.max(30, fovNow - 18),
          duration: 1.5,
          delay: 0,
          easing: 'easeInOut',
          loop: false,
          pingPong: false,
          autoPlay: true,
        },
      ]);
      return;
    }
    const prop: TweenProperty = activeObj.transform3d ? 'ry' : 'y';
    const baseVal = readObjectTweenProp(activeObj, prop);
    const delta = prop === 'ry' ? 180 : -60;
    updateTweenTracks([
      ...tweenTracks,
      {
        id: createId('tw'),
        name: `anim_${tweenTracks.length + 1}`,
        property: prop,
        from: Math.round(baseVal),
        to: prop === 'ry' ? Math.round(baseVal + 360) : Math.round(baseVal - 40),
        duration: 2.0,
        delay: 0,
        easing: 'easeInOut',
        loop: true,
        pingPong: prop !== 'ry',
        autoPlay: true,
        ...(preset === 'multi_curve'
          ? {
              keyframes: [
                { id: createId('kf'), time: 0, value: baseVal, interpolation: 'smooth' },
                { id: createId('kf'), time: 1.0, value: Number((baseVal + delta).toFixed(2)), interpolation: 'bezier' },
                { id: createId('kf'), time: 2.0, value: baseVal, interpolation: 'smooth' },
              ],
            }
          : {}),
      },
    ]);
  };

  const selectedKeyframe =
    activeTrack?.keyframes?.find((k) => k.id === selectedKfId) ?? null;

  const seqDuration = Math.max(0.5, activeSeq?.duration || 6);
  const clampedPlayhead = Math.max(0, Math.min(seqDuration, playheadSec));

  const seekFromPointer = (clientX: number) => {
    const el = timelineRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    setPlayheadSec(Number((u * seqDuration).toFixed(2)));
  };

  // Prepara SVG de curva de keyframes para la pista activa
  const curveSvg = useMemo(() => {
    const kfs = activeTrack?.keyframes ? sortKeyframes(activeTrack.keyframes) : [];
    if (kfs.length === 0) return null;
    let minV = Math.min(...kfs.map((k) => k.value));
    let maxV = Math.max(...kfs.map((k) => k.value));
    if (Math.abs(maxV - minV) < 0.001) {
      minV -= 1;
      maxV += 1;
    } else {
      const pad = (maxV - minV) * 0.14;
      minV -= pad;
      maxV += pad;
    }
    const w = 360;
    const h = 68;
    const pts: string[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * seqDuration;
      const v = evaluateKeyframeCurve(kfs, t, kfs[0].value);
      const px = (t / seqDuration) * w;
      const py = h - 6 - ((v - minV) / (maxV - minV)) * (h - 12);
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    return { w, h, minV, maxV, path: pts.join(' '), kfs };
  }, [activeTrack?.keyframes, seqDuration]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#131318] text-zinc-100">
      {/* Barra superior de modo y acciones */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#282832] bg-[#17171d] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <Film className="h-3.5 w-3.5 text-violet-400" />
          <div className="inline-flex rounded border border-[#2f2f3b] bg-[#121216] p-0.5">
            <button
              type="button"
              data-testid="anim-tab-sequencer"
              onClick={() => setSubMode('sequencer')}
              className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                subMode === 'sequencer'
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Secuenciador 3D/2D (Unreal)
            </button>
            <button
              type="button"
              data-testid="anim-tab-tweens"
              onClick={() => setSubMode('tweens')}
              className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                subMode === 'tweens'
                  ? 'bg-violet-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Tweens por Objeto ({tweenTracks.length})
            </button>
          </div>
        </div>

        {subMode === 'sequencer' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Secuencia activa"
              value={activeSeq?.id ?? ''}
              onChange={(e) => setSelectedSeqId(e.target.value)}
              className="rounded border border-[#32323c] bg-[#121216] px-2 py-0.5 text-[11px] text-zinc-100"
            >
              {sequences.length === 0 && <option value="">Sin secuencias</option>}
              {sequences.map((seq) => (
                <option key={seq.id} value={seq.id}>
                  {seq.name} ({seq.tracks.length} pistas)
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="seq-create-btn"
              onClick={handleCreateSequence}
              className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>Nueva Secuencia</span>
            </button>
            {activeSeq && (
              <>
                <button
                  type="button"
                  onClick={handleDuplicateSequence}
                  title="Duplicar secuencia"
                  aria-label="Duplicar secuencia"
                  className="rounded border border-[#32323c] bg-[#1c1c23] p-1 text-zinc-300 hover:bg-[#262630]"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSequence(activeSeq.id)}
                  title="Eliminar secuencia"
                  aria-label="Eliminar secuencia"
                  className="rounded border border-[#32323c] bg-[#1c1c23] p-1 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Objeto a animar"
              value={activeObj?.id ?? ''}
              onChange={(e) => {
                setTargetId(e.target.value);
                onSelectObjectById(e.target.value);
              }}
              className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 text-[11px] text-zinc-100"
            >
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleAddTweenTrack('camera_fov')}
              className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-600/20 px-2 py-0.5 text-[11px] font-semibold text-violet-200 hover:bg-violet-600/35 whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>Zoom FOV</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddTweenTrack('multi_curve')}
              className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-600/20 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-600/35 whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>Curva Multi-KF</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddTweenTrack()}
              className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>Pista Tween</span>
            </button>
          </div>
        )}
      </div>

      {/* MODO SECUENCIADOR ESTILO UNREAL */}
      {subMode === 'sequencer' && (
        <>
          {!activeSeq ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4 text-center">
              <p className="text-xs text-zinc-400">
                Crea una Secuencia Cinemática para animar cámaras 3D/2D con{' '}
                <span className="text-cyan-300 font-semibold">Carrusel 360°</span>,{' '}
                <span className="text-fuchsia-300 font-semibold">Rieles / Splines</span>,{' '}
                <span className="text-amber-300 font-semibold">Cortes de Director</span> y{' '}
                <span className="text-violet-300 font-semibold">Curvas Keyframe Bezier</span>.
              </p>
              <button
                type="button"
                data-testid="seq-empty-create-btn"
                onClick={handleCreateSequence}
                className="inline-flex items-center gap-1.5 rounded bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Crear Primera Secuencia Cinemática</span>
              </button>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              {/* Sub-barra de transporte y creación rápida de capas */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#25252f] bg-[#15151b] px-2.5 py-1 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Rebobinar secuencia"
                    onClick={() => {
                      setIsPlaying(false);
                      setPlayheadSec(0);
                    }}
                    className="rounded border border-[#30303b] bg-[#1c1c24] p-1 text-zinc-300 hover:bg-[#262632]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    data-testid="seq-play-btn"
                    aria-label={isPlaying ? 'Pausar secuencia' : 'Reproducir secuencia'}
                    onClick={() => setIsPlaying((p) => !p)}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                      isPlaying
                        ? 'bg-amber-600 text-white'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
                    }`}
                  >
                    {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    <span>{isPlaying ? 'Pausa' : 'Reproducir'}</span>
                  </button>
                  <span className="rounded border border-[#2d2d37] bg-[#101014] px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                    {clampedPlayhead.toFixed(2)}s / {seqDuration.toFixed(2)}s
                  </span>

                  <label className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                    <span>Dur (s)</span>
                    <NumericInput
                      ariaLabel="Duración secuencia"
                      min={0.5}
                      max={300}
                      step={0.5}
                      value={activeSeq.duration}
                      onChange={(duration) =>
                        updateActiveSeq({ duration: Math.max(0.5, duration) })
                      }
                      className="w-12 rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-[10px] text-zinc-100"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeSeq.autoPlay}
                      onChange={(e) => updateActiveSeq({ autoPlay: e.target.checked })}
                      className="accent-violet-500"
                    />
                    <span>AutoPlay</span>
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeSeq.loop}
                      onChange={(e) => updateActiveSeq({ loop: e.target.checked })}
                      className="accent-violet-500"
                    />
                    <span>Bucle</span>
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeSeq.pingPong)}
                      onChange={(e) => updateActiveSeq({ pingPong: e.target.checked })}
                      className="accent-violet-500"
                    />
                    <span>Ping-Pong</span>
                  </label>
                </div>

                {/* Botones añadir pista multicapa */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    data-testid="add-track-carousel"
                    onClick={() => handleAddTrackToSeq('camera_carousel')}
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/30 whitespace-nowrap"
                  >
                    <Camera className="h-3 w-3" />
                    <span>+ Carrusel</span>
                  </button>
                  <button
                    type="button"
                    data-testid="add-track-rail"
                    onClick={() => handleAddTrackToSeq('camera_rail')}
                    className="inline-flex items-center gap-1 rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/30 whitespace-nowrap"
                  >
                    <Spline className="h-3 w-3" />
                    <span>+ Riel</span>
                  </button>
                  <button
                    type="button"
                    data-testid="add-track-cut"
                    onClick={() => handleAddTrackToSeq('camera_cut')}
                    className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap"
                  >
                    <Video className="h-3 w-3" />
                    <span>+ Corte</span>
                  </button>
                  <button
                    type="button"
                    data-testid="add-track-transform"
                    onClick={() => handleAddTrackToSeq('transform')}
                    className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200 hover:bg-violet-500/30 whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3" />
                    <span>+ Curva Obj</span>
                  </button>
                  <button
                    type="button"
                    data-testid="add-track-shake"
                    onClick={() => handleAddTrackToSeq('camera_shake')}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/30 whitespace-nowrap"
                  >
                    <Zap className="h-3 w-3" />
                    <span>+ Sacudida</span>
                  </button>
                  <button
                    type="button"
                    data-testid="add-track-vfx"
                    onClick={() => handleAddTrackToSeq('vfx_burst')}
                    className="inline-flex items-center gap-1 rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-orange-200 hover:bg-orange-500/30 whitespace-nowrap"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>+ VFX</span>
                  </button>
                </div>
              </div>

              {/* Cuerpo principal 3 columnas */}
              <div className="flex min-h-0 flex-1 overflow-hidden">
                {/* Columna 1: Lista de Pistas */}
                <div className="w-52 shrink-0 overflow-y-auto border-r border-[#262630] bg-[#141419] p-1.5 space-y-1">
                  {activeSeq.tracks.length === 0 ? (
                    <div className="p-2 text-[10px] text-zinc-500">
                      Añade capas arriba (Carrusel, Riel, Cortes o Curvas).
                    </div>
                  ) : (
                    activeSeq.tracks.map((tr) => {
                      const meta = TRACK_META[tr.kind];
                      const selected = tr.id === activeTrack?.id;
                      return (
                        <div
                          key={tr.id}
                          onClick={() => setSelectedTrackId(tr.id)}
                          className={`flex cursor-pointer items-center gap-1.5 rounded border px-1.5 py-1 text-[11px] transition-colors ${
                            selected
                              ? 'border-violet-500/70 bg-violet-500/15 text-white'
                              : 'border-[#282832] bg-[#191920] text-zinc-300 hover:bg-[#202029]'
                          }`}
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: tr.color ?? meta.color }}
                          />
                          <button
                            type="button"
                            aria-label={`Alternar visibilidad ${tr.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              updateActiveSeq({
                                tracks: activeSeq.tracks.map((x) =>
                                  x.id === tr.id ? { ...x, enabled: !x.enabled } : x
                                ),
                              });
                            }}
                            className="text-zinc-400 hover:text-zinc-100"
                          >
                            {tr.enabled ? (
                              <Eye className="h-3 w-3" />
                            ) : (
                              <EyeOff className="h-3 w-3 opacity-50" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium leading-tight">{tr.name}</div>
                            <div className="text-[9px] font-semibold tracking-wide opacity-70">
                              {meta.badge}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Eliminar pista ${tr.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              updateActiveSeq({
                                tracks: activeSeq.tracks.filter((x) => x.id !== tr.id),
                              });
                            }}
                            className="rounded p-0.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Columna 2: Dope Sheet Timeline + Gráfica de Curvas */}
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden border-r border-[#262630] bg-[#101015]">
                  {/* Regla interactiva */}
                  <div
                    ref={timelineRef}
                    onClick={(e) => seekFromPointer(e.clientX)}
                    className="relative h-6 shrink-0 cursor-ew-resize border-b border-[#272732] bg-[#17171f] select-none"
                    title="Clic para mover el cabezal de tiempo"
                  >
                    {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                      <div
                        key={f}
                        className="absolute top-0 bottom-0 border-l border-[#2d2d39] pl-1 text-[9px] font-mono text-zinc-400"
                        style={{ left: `${f * 100}%`, transform: f === 1 ? 'translateX(-100%)' : undefined }}
                      >
                        {(f * seqDuration).toFixed(1)}s
                      </div>
                    ))}
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-cyan-400"
                      style={{ left: `${(clampedPlayhead / seqDuration) * 100}%` }}
                    />
                  </div>

                  {/* Carriles de pistas */}
                  <div className="relative min-h-0 flex-1 overflow-y-auto divide-y divide-[#20202a]">
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-cyan-400/75"
                      style={{ left: `${(clampedPlayhead / seqDuration) * 100}%` }}
                    />
                    {activeSeq.tracks.map((tr) => {
                      const meta = TRACK_META[tr.kind];
                      const selected = tr.id === activeTrack?.id;
                      const kfs = tr.keyframes ? sortKeyframes(tr.keyframes) : [];
                      return (
                        <div
                          key={tr.id}
                          onClick={(e) => {
                            setSelectedTrackId(tr.id);
                            seekFromPointer(e.clientX);
                          }}
                          className={`relative h-8 cursor-pointer ${
                            selected ? 'bg-violet-500/10' : 'hover:bg-[#16161e]'
                          }`}
                        >
                          {(tr.kind === 'camera_carousel' || tr.kind === 'camera_rail') && (
                            <div
                              className="absolute top-2 bottom-2 left-0 right-0 mx-1 rounded border border-white/15 opacity-60"
                              style={{ backgroundColor: `${meta.color}33` }}
                            />
                          )}
                          {tr.kind === 'camera_cut' &&
                            (tr.cuts ?? []).map((clip) => {
                              const leftPct = Math.max(0, (clip.startTime / seqDuration) * 100);
                              const widthPct = Math.max(
                                3,
                                ((clip.endTime - clip.startTime) / seqDuration) * 100
                              );
                              return (
                                <div
                                  key={clip.id}
                                  className="absolute top-1.5 bottom-1.5 flex items-center overflow-hidden rounded border border-amber-400/60 bg-amber-500/25 px-1.5 text-[9px] font-semibold text-amber-100"
                                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                >
                                  <span className="truncate">{clip.name ?? 'Corte'}</span>
                                </div>
                              );
                            })}
                          {kfs.map((kf) => {
                            const leftPct = Math.max(
                              0,
                              Math.min(100, (kf.time / seqDuration) * 100)
                            );
                            const isKfSel = kf.id === selectedKfId && selected;
                            return (
                              <button
                                key={kf.id}
                                type="button"
                                aria-label={`Keyframe en ${kf.time}s`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTrackId(tr.id);
                                  setSelectedKfId(kf.id);
                                  setPlayheadSec(kf.time);
                                }}
                                className={`absolute top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-transform ${
                                  isKfSel
                                    ? 'scale-125 border-white bg-cyan-400'
                                    : 'border-zinc-900 bg-violet-400 hover:scale-110'
                                }`}
                                style={{ left: `${leftPct}%` }}
                                title={`${kf.time.toFixed(2)}s = ${kf.value}`}
                              />
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* Gráfica de Curvas de Keyframes */}
                  {curveSvg && activeTrack && (
                    <div className="mt-auto border-t border-[#262630] bg-[#131319] p-2">
                      <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="font-semibold text-violet-300">
                          Curva Keyframe: {activeTrack.name}
                        </span>
                        <span className="font-mono">
                          Valor en {clampedPlayhead.toFixed(2)}s:{' '}
                          <strong className="text-cyan-300">
                            {evaluateKeyframeCurve(activeTrack.keyframes, clampedPlayhead, 0).toFixed(2)}
                          </strong>
                        </span>
                      </div>
                      <svg
                        viewBox={`0 0 ${curveSvg.w} ${curveSvg.h}`}
                        className="h-16 w-full rounded border border-[#2a2a36] bg-[#0b0b10]"
                        aria-label="Gráfica de curva de animación"
                      >
                        <line
                          x1={(clampedPlayhead / seqDuration) * curveSvg.w}
                          y1={0}
                          x2={(clampedPlayhead / seqDuration) * curveSvg.w}
                          y2={curveSvg.h}
                          stroke="#22d3ee"
                          strokeOpacity={0.55}
                          strokeDasharray="3 3"
                        />
                        <polyline
                          fill="none"
                          stroke={activeTrack.color ?? '#8b5cf6'}
                          strokeWidth={2}
                          points={curveSvg.path}
                        />
                        {curveSvg.kfs.map((kf) => {
                          const cx = (kf.time / seqDuration) * curveSvg.w;
                          const cy =
                            curveSvg.h -
                            6 -
                            ((kf.value - curveSvg.minV) /
                              (curveSvg.maxV - curveSvg.minV)) *
                              (curveSvg.h - 12);
                          return (
                            <circle
                              key={kf.id}
                              cx={cx}
                              cy={cy}
                              r={kf.id === selectedKfId ? 4.5 : 3.2}
                              fill={kf.id === selectedKfId ? '#22d3ee' : '#e9d5ff'}
                              stroke="#1e1b4b"
                              strokeWidth={1}
                              className="cursor-pointer"
                              onClick={() => {
                                setSelectedKfId(kf.id);
                                setPlayheadSec(kf.time);
                              }}
                            />
                          );
                        })}
                      </svg>
                    </div>
                  )}
                </div>

                {/* Columna 3: Inspector de Pista / Rig */}
                <div className="w-72 shrink-0 overflow-y-auto bg-[#15151b] p-2 space-y-2 text-[11px]">
                  {!activeTrack ? (
                    <p className="text-zinc-500 text-xs">
                      Selecciona una pista para editar sus parámetros de cámara o keyframes.
                    </p>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label="Nombre de pista de secuencia"
                          value={activeTrack.name}
                          onChange={(e) => updateActiveTrack({ name: e.target.value })}
                          className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#111116] px-2 py-0.5 text-xs font-semibold text-zinc-100"
                        />
                        <span
                          className="rounded px-1.5 py-0.5 text-[9px] font-bold text-black"
                          style={{
                            backgroundColor:
                              activeTrack.color ?? TRACK_META[activeTrack.kind].color,
                          }}
                        >
                          {TRACK_META[activeTrack.kind].badge}
                        </span>
                      </div>

                      {/* Inspector CARRUSEL */}
                      {activeTrack.kind === 'camera_carousel' && activeTrack.carousel && (
                        <div className="space-y-1.5">
                          <label className="flex flex-col gap-0.5 text-zinc-400">
                            <span>Pivote / Objeto central</span>
                            <select
                              aria-label="Pivote de carrusel"
                              value={activeTrack.carousel.pivotObjectId ?? ''}
                              onChange={(e) =>
                                updateActiveTrack({
                                  carousel: {
                                    ...activeTrack.carousel!,
                                    pivotObjectId: e.target.value || null,
                                  },
                                })
                              }
                              className="rounded border border-[#32323c] bg-[#111116] px-2 py-1 text-zinc-100"
                            >
                              <option value="">Coordenadas fijas XYZ</option>
                              {objects.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="grid grid-cols-3 gap-1">
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Radio</span>
                              <NumericInput
                                ariaLabel="Radio carrusel"
                                min={0.5}
                                step={0.5}
                                value={activeTrack.carousel.radius}
                                onChange={(radius) =>
                                  updateActiveTrack({
                                    carousel: { ...activeTrack.carousel!, radius },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Altura</span>
                              <NumericInput
                                ariaLabel="Altura carrusel"
                                step={0.5}
                                value={activeTrack.carousel.height}
                                onChange={(height) =>
                                  updateActiveTrack({
                                    carousel: { ...activeTrack.carousel!, height },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>FOV (°)</span>
                              <NumericInput
                                ariaLabel="FOV carrusel"
                                min={15}
                                max={120}
                                value={activeTrack.carousel.fov ?? 55}
                                onChange={(fov) =>
                                  updateActiveTrack({
                                    carousel: { ...activeTrack.carousel!, fov },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Áng. Ini (°)</span>
                              <NumericInput
                                ariaLabel="Ángulo inicial carrusel"
                                step={5}
                                value={activeTrack.carousel.startAngleDeg}
                                onChange={(startAngleDeg) =>
                                  updateActiveTrack({
                                    carousel: { ...activeTrack.carousel!, startAngleDeg },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Barrido (°)</span>
                              <NumericInput
                                ariaLabel="Barrido angular carrusel"
                                step={15}
                                value={activeTrack.carousel.sweepDeg}
                                onChange={(sweepDeg) =>
                                  updateActiveTrack({
                                    carousel: { ...activeTrack.carousel!, sweepDeg },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Inclin. (°)</span>
                              <NumericInput
                                ariaLabel="Inclinación carrusel"
                                step={1}
                                value={activeTrack.carousel.tiltDeg ?? 0}
                                onChange={(tiltDeg) =>
                                  updateActiveTrack({
                                    carousel: { ...activeTrack.carousel!, tiltDeg },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                          </div>
                        </div>
                      )}

                      {/* Inspector RIEL / SPLINE */}
                      {activeTrack.kind === 'camera_rail' && activeTrack.rail && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-1">
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Mirar a Objeto</span>
                              <select
                                aria-label="Objetivo de mirada del riel"
                                value={activeTrack.rail.lookAtObjectId ?? ''}
                                onChange={(e) =>
                                  updateActiveTrack({
                                    rail: {
                                      ...activeTrack.rail!,
                                      lookAtObjectId: e.target.value || null,
                                    },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 text-zinc-100"
                              >
                                <option value="">Tangente / Dirección</option>
                                {objects.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Mover Objeto</span>
                              <select
                                aria-label="Objeto conducido por el riel"
                                value={activeTrack.rail.driveTargetObjectId ?? ''}
                                onChange={(e) =>
                                  updateActiveTrack({
                                    rail: {
                                      ...activeTrack.rail!,
                                      driveTargetObjectId: e.target.value || null,
                                    },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 text-zinc-100"
                              >
                                <option value="">Cámara principal</option>
                                {objects.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>

                          {(activeScene?.splines3d?.length ?? 0) > 0 && (
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Usar Spline 3D existente</span>
                              <select
                                aria-label="Spline 3D del riel"
                                value={activeTrack.rail.splineId ?? ''}
                                onChange={(e) =>
                                  updateActiveTrack({
                                    rail: {
                                      ...activeTrack.rail!,
                                      splineId: e.target.value || null,
                                    },
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-1.5 py-0.5 text-zinc-100"
                              >
                                <option value="">Puntos propios del riel</option>
                                {(activeScene?.splines3d ?? []).map((sp) => (
                                  <option key={sp.id} value={sp.id}>
                                    {sp.name} ({sp.points.length} pts)
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          <div className="flex items-center justify-between">
                            <label className="inline-flex items-center gap-1 text-[10px] text-zinc-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(activeTrack.rail.closed)}
                                onChange={(e) =>
                                  updateActiveTrack({
                                    rail: { ...activeTrack.rail!, closed: e.target.checked },
                                  })
                                }
                                className="accent-fuchsia-500"
                              />
                              <span>Circuito cerrado</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                const pts = activeTrack.rail?.points ?? [];
                                const last = pts[pts.length - 1] ?? {
                                  x: 0,
                                  y: is3DScene ? 3 : 0,
                                  z: 0,
                                  fov: 55,
                                };
                                updateActiveTrack({
                                  rail: {
                                    ...activeTrack.rail!,
                                    points: [
                                      ...pts,
                                      {
                                        id: createId('rp'),
                                        x: Number((last.x + (is3DScene ? 4 : 100)).toFixed(2)),
                                        y: last.y,
                                        z: last.z,
                                        fov: last.fov ?? 55,
                                      },
                                    ],
                                  },
                                });
                              }}
                              className="inline-flex items-center gap-0.5 rounded bg-fuchsia-600/25 border border-fuchsia-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-600/40"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              Punto
                            </button>
                          </div>

                          <div className="max-h-24 overflow-y-auto space-y-1">
                            {(activeTrack.rail.points ?? []).map((pt, idx) => (
                              <div key={pt.id} className="grid grid-cols-5 items-center gap-1">
                                <span className="text-[9px] text-zinc-500">P{idx + 1}</span>
                                <NumericInput
                                  ariaLabel={`Riel P${idx + 1} X`}
                                  step={0.5}
                                  value={pt.x}
                                  onChange={(x) =>
                                    updateActiveTrack({
                                      rail: {
                                        ...activeTrack.rail!,
                                        points: (activeTrack.rail!.points ?? []).map((p) =>
                                          p.id === pt.id ? { ...p, x } : p
                                        ),
                                      },
                                    })
                                  }
                                  className="rounded border border-[#32323c] bg-[#111116] px-1 py-0.5 font-mono text-[10px] text-zinc-100"
                                />
                                <NumericInput
                                  ariaLabel={`Riel P${idx + 1} Y`}
                                  step={0.5}
                                  value={pt.y}
                                  onChange={(y) =>
                                    updateActiveTrack({
                                      rail: {
                                        ...activeTrack.rail!,
                                        points: (activeTrack.rail!.points ?? []).map((p) =>
                                          p.id === pt.id ? { ...p, y } : p
                                        ),
                                      },
                                    })
                                  }
                                  className="rounded border border-[#32323c] bg-[#111116] px-1 py-0.5 font-mono text-[10px] text-zinc-100"
                                />
                                <NumericInput
                                  ariaLabel={`Riel P${idx + 1} Z`}
                                  step={0.5}
                                  value={pt.z}
                                  onChange={(z) =>
                                    updateActiveTrack({
                                      rail: {
                                        ...activeTrack.rail!,
                                        points: (activeTrack.rail!.points ?? []).map((p) =>
                                          p.id === pt.id ? { ...p, z } : p
                                        ),
                                      },
                                    })
                                  }
                                  className="rounded border border-[#32323c] bg-[#111116] px-1 py-0.5 font-mono text-[10px] text-zinc-100"
                                />
                                <button
                                  type="button"
                                  aria-label={`Eliminar punto ${idx + 1}`}
                                  onClick={() =>
                                    updateActiveTrack({
                                      rail: {
                                        ...activeTrack.rail!,
                                        points: (activeTrack.rail!.points ?? []).filter(
                                          (p) => p.id !== pt.id
                                        ),
                                      },
                                    })
                                  }
                                  className="rounded p-0.5 text-zinc-500 hover:text-red-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Inspector CORTES DE CÁMARA */}
                      {activeTrack.kind === 'camera_cut' && (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const cuts = activeTrack.cuts ?? [];
                              const start = Number(clampedPlayhead.toFixed(2));
                              const end = Number(Math.min(seqDuration, start + 1.5).toFixed(2));
                              const camObj =
                                objects.find((o) => o.type === 'camera_3d') ?? objects[0];
                              const nextCut: SequenceCameraCutClip = {
                                id: createId('cut'),
                                name: `Plano ${cuts.length + 1}`,
                                startTime: start,
                                endTime: Math.max(start + 0.25, end),
                                cameraObjectId: camObj?.id ?? null,
                                blendDuration: 0.3,
                                fovOverride: 50,
                              };
                              updateActiveTrack({ cuts: [...cuts, nextCut] });
                            }}
                            className="inline-flex w-full items-center justify-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30"
                          >
                            <Plus className="h-3 w-3" />
                            <span>+ Añadir Corte en {clampedPlayhead.toFixed(1)}s</span>
                          </button>
                          <div className="max-h-32 overflow-y-auto space-y-1.5">
                            {(activeTrack.cuts ?? []).map((clip) => (
                              <div
                                key={clip.id}
                                className="rounded border border-[#2d2d37] bg-[#111116] p-1.5 space-y-1"
                              >
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={clip.name ?? ''}
                                    onChange={(e) =>
                                      updateActiveTrack({
                                        cuts: (activeTrack.cuts ?? []).map((c) =>
                                          c.id === clip.id ? { ...c, name: e.target.value } : c
                                        ),
                                      })
                                    }
                                    className="w-20 rounded border border-[#32323c] bg-[#18181f] px-1 py-0.5 text-[10px] text-zinc-100"
                                  />
                                  <select
                                    value={clip.cameraObjectId ?? ''}
                                    onChange={(e) =>
                                      updateActiveTrack({
                                        cuts: (activeTrack.cuts ?? []).map((c) =>
                                          c.id === clip.id
                                            ? { ...c, cameraObjectId: e.target.value || null }
                                            : c
                                        ),
                                      })
                                    }
                                    className="min-w-0 flex-1 rounded border border-[#32323c] bg-[#18181f] px-1 py-0.5 text-[10px] text-zinc-100"
                                  >
                                    <option value="">Cámara Escena</option>
                                    {objects.map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateActiveTrack({
                                        cuts: (activeTrack.cuts ?? []).filter((c) => c.id !== clip.id),
                                      })
                                    }
                                    className="text-zinc-500 hover:text-red-300"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  <NumericInput
                                    ariaLabel="Inicio corte"
                                    min={0}
                                    step={0.1}
                                    value={clip.startTime}
                                    onChange={(startTime) =>
                                      updateActiveTrack({
                                        cuts: (activeTrack.cuts ?? []).map((c) =>
                                          c.id === clip.id ? { ...c, startTime } : c
                                        ),
                                      })
                                    }
                                    className="rounded border border-[#32323c] bg-[#18181f] px-1 py-0.5 font-mono text-[10px]"
                                  />
                                  <NumericInput
                                    ariaLabel="Fin corte"
                                    min={0.1}
                                    step={0.1}
                                    value={clip.endTime}
                                    onChange={(endTime) =>
                                      updateActiveTrack({
                                        cuts: (activeTrack.cuts ?? []).map((c) =>
                                          c.id === clip.id ? { ...c, endTime } : c
                                        ),
                                      })
                                    }
                                    className="rounded border border-[#32323c] bg-[#18181f] px-1 py-0.5 font-mono text-[10px]"
                                  />
                                  <NumericInput
                                    ariaLabel="FOV corte"
                                    min={15}
                                    max={120}
                                    value={clip.fovOverride ?? 55}
                                    onChange={(fovOverride) =>
                                      updateActiveTrack({
                                        cuts: (activeTrack.cuts ?? []).map((c) =>
                                          c.id === clip.id ? { ...c, fovOverride } : c
                                        ),
                                      })
                                    }
                                    className="rounded border border-[#32323c] bg-[#18181f] px-1 py-0.5 font-mono text-[10px]"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Inspector CURVA / SHAKE / VFX */}
                      {(activeTrack.kind === 'transform' ||
                        activeTrack.kind === 'camera_shake' ||
                        activeTrack.kind === 'vfx_burst') && (
                        <div className="space-y-1.5">
                          {activeTrack.kind !== 'camera_shake' && (
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Objeto objetivo</span>
                              <select
                                aria-label="Objeto objetivo de pista"
                                value={activeTrack.targetObjectId ?? ''}
                                onChange={(e) =>
                                  updateActiveTrack({
                                    targetObjectId: e.target.value || null,
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-2 py-0.5 text-zinc-100"
                              >
                                <option value="">Selecciona objeto</option>
                                {objects.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          {activeTrack.kind === 'transform' && (
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Propiedad animada</span>
                              <select
                                aria-label="Propiedad animada de pista"
                                value={activeTrack.property ?? 'y'}
                                onChange={(e) =>
                                  updateActiveTrack({
                                    property: e.target.value as TweenProperty,
                                  })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-2 py-0.5 text-zinc-100"
                              >
                                {PROPERTY_OPTIONS.map((p) => (
                                  <option key={p.value} value={p.value}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          {activeTrack.kind === 'camera_shake' && (
                            <label className="flex flex-col gap-0.5 text-zinc-400">
                              <span>Frecuencia sacudida (Hz)</span>
                              <NumericInput
                                ariaLabel="Frecuencia sacudida"
                                min={1}
                                max={60}
                                value={activeTrack.shakeFrequency ?? 16}
                                onChange={(shakeFrequency) =>
                                  updateActiveTrack({ shakeFrequency })
                                }
                                className="rounded border border-[#32323c] bg-[#111116] px-2 py-0.5 font-mono text-zinc-100"
                              />
                            </label>
                          )}

                          <button
                            type="button"
                            data-testid="seq-add-kf-btn"
                            onClick={() => {
                              const kfs = activeTrack.keyframes ?? [];
                              const tgtObj = objects.find(
                                (o) => o.id === activeTrack.targetObjectId
                              );
                              const defaultVal =
                                activeTrack.kind === 'transform' && tgtObj && activeTrack.property
                                  ? readObjectTweenProp(tgtObj, activeTrack.property)
                                  : activeTrack.kind === 'vfx_burst'
                                  ? activeTrack.burstCount ?? 36
                                  : evaluateKeyframeCurve(kfs, clampedPlayhead, 0);
                              const nextKf: KeyframePoint = {
                                id: createId('kf'),
                                time: Number(clampedPlayhead.toFixed(2)),
                                value: Number(defaultVal.toFixed(2)),
                                interpolation:
                                  activeTrack.kind === 'vfx_burst' ? 'step' : 'smooth',
                              };
                              updateActiveTrack({ keyframes: sortKeyframes([...kfs, nextKf]) });
                              setSelectedKfId(nextKf.id);
                            }}
                            className="inline-flex w-full items-center justify-center gap-1 rounded bg-violet-600/30 border border-violet-500/40 py-1 text-[10px] font-semibold text-violet-200 hover:bg-violet-600/45"
                          >
                            <Plus className="h-3 w-3" />
                            <span>+ Keyframe en {clampedPlayhead.toFixed(2)}s</span>
                          </button>

                          {selectedKeyframe && (
                            <div className="rounded border border-[#2f2b40] bg-[#111116] p-1.5 space-y-1">
                              <div className="flex items-center justify-between text-[10px] text-violet-300 font-semibold">
                                <span>Keyframe seleccionado</span>
                                <button
                                  type="button"
                                  aria-label="Eliminar keyframe seleccionado"
                                  onClick={() =>
                                    updateActiveTrack({
                                      keyframes: (activeTrack.keyframes ?? []).filter(
                                        (k) => k.id !== selectedKeyframe.id
                                      ),
                                    })
                                  }
                                  className="text-zinc-500 hover:text-red-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-1">
                                <label className="flex flex-col gap-0.5 text-zinc-400">
                                  <span>Tiempo (s)</span>
                                  <NumericInput
                                    ariaLabel="Tiempo del keyframe"
                                    min={0}
                                    max={seqDuration}
                                    step={0.05}
                                    value={selectedKeyframe.time}
                                    onChange={(time) =>
                                      updateActiveTrack({
                                        keyframes: sortKeyframes(
                                          (activeTrack.keyframes ?? []).map((k) =>
                                            k.id === selectedKeyframe.id ? { ...k, time } : k
                                          )
                                        ),
                                      })
                                    }
                                    className="rounded border border-[#32323c] bg-[#181820] px-1.5 py-0.5 font-mono text-[10px]"
                                  />
                                </label>
                                <label className="flex flex-col gap-0.5 text-zinc-400">
                                  <span>Valor</span>
                                  <NumericInput
                                    ariaLabel="Valor del keyframe"
                                    step={0.1}
                                    value={selectedKeyframe.value}
                                    onChange={(value) =>
                                      updateActiveTrack({
                                        keyframes: (activeTrack.keyframes ?? []).map((k) =>
                                          k.id === selectedKeyframe.id ? { ...k, value } : k
                                        ),
                                      })
                                    }
                                    className="rounded border border-[#32323c] bg-[#181820] px-1.5 py-0.5 font-mono text-[10px]"
                                  />
                                </label>
                              </div>
                              <label className="flex flex-col gap-0.5 text-zinc-400">
                                <span>Interpolación</span>
                                <select
                                  aria-label="Interpolación de keyframe"
                                  value={selectedKeyframe.interpolation ?? 'smooth'}
                                  onChange={(e) =>
                                    updateActiveTrack({
                                      keyframes: (activeTrack.keyframes ?? []).map((k) =>
                                        k.id === selectedKeyframe.id
                                          ? {
                                              ...k,
                                              interpolation: e.target
                                                .value as KeyframeInterpolation,
                                            }
                                          : k
                                      ),
                                    })
                                  }
                                  className="rounded border border-[#32323c] bg-[#181820] px-1.5 py-0.5 text-[10px] text-zinc-100"
                                >
                                  {INTERP_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Lectura de pose evaluada en vivo */}
                      {liveEval?.cameraPose && (
                        <div className="rounded border border-cyan-500/25 bg-cyan-500/10 px-2 py-1 font-mono text-[9px] text-cyan-200">
                          Cam({liveEval.cameraPose.posX.toFixed(1)},{' '}
                          {liveEval.cameraPose.posY.toFixed(1)},{' '}
                          {liveEval.cameraPose.posZ.toFixed(1)})
                          {liveEval.activeCameraCutId ? ' · Corte activo' : ''}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODO TWEENS POR OBJETO */}
      {subMode === 'tweens' && (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Objeto: {activeObj?.name ?? 'Ninguno'}</span>
            <label className="flex items-center gap-1.5">
              <span>Scrubber:</span>
              <input
                type="range"
                aria-label="Scrubber de línea de tiempo"
                min={0}
                max={100}
                value={Math.round((scrubOverride ?? previewPhase) * 100)}
                onChange={(e) => setScrubOverride(Number(e.target.value) / 100)}
                className="w-24 accent-violet-500 cursor-pointer"
              />
              {scrubOverride !== null && (
                <button
                  type="button"
                  onClick={() => setScrubOverride(null)}
                  className="rounded border border-[#32323c] px-1.5 py-0.5 text-[9px] text-violet-300"
                >
                  Auto
                </button>
              )}
            </label>
          </div>

          {tweenTracks.length === 0 ? (
            <p className="rounded border border-dashed border-[#32323c] p-4 text-center text-xs text-zinc-500">
              Sin pistas Tween en &ldquo;{activeObj?.name}&rdquo;. Crea una pista o usa el Secuenciador 3D/2D.
            </p>
          ) : (
            tweenTracks.map((tr) => {
              const patchTrack = (patch: Partial<TweenKeyframeTrack>) =>
                updateTweenTracks(
                  tweenTracks.map((t) => (t.id === tr.id ? { ...t, ...patch } : t))
                );
              const phase = scrubOverride ?? previewPhase;
              const easedPos = evaluateEasing(tr.easing, phase);
              const liveValue =
                tr.keyframes && tr.keyframes.length >= 2
                  ? evaluateKeyframeCurve(tr.keyframes, phase * Math.max(0.05, tr.duration), tr.from).toFixed(2)
                  : (tr.from + (tr.to - tr.from) * easedPos).toFixed(2);

              return (
                <div
                  key={tr.id}
                  className="rounded border border-[#2f2b3c] bg-[#16151c] p-2 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Nombre de pista Tween"
                      value={tr.name}
                      onChange={(e) => patchTrack({ name: e.target.value })}
                      className="w-32 rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 text-xs font-semibold text-zinc-100"
                    />
                    <select
                      aria-label="Propiedad animada"
                      value={tr.property}
                      onChange={(e) =>
                        patchTrack({ property: e.target.value as TweenProperty })
                      }
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 text-xs text-zinc-100"
                    >
                      {PROPERTY_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Curva Easing"
                      value={tr.easing}
                      onChange={(e) => patchTrack({ easing: e.target.value as TweenEasing })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 text-xs text-zinc-100"
                    >
                      {EASING_OPTIONS.map((es) => (
                        <option key={es.value} value={es.value}>
                          {es.label}
                        </option>
                      ))}
                    </select>
                    <div className="ml-auto flex items-center gap-2 text-[11px] text-zinc-300">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tr.autoPlay}
                          onChange={(e) => patchTrack({ autoPlay: e.target.checked })}
                          className="accent-violet-500"
                        />
                        <span>Auto</span>
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tr.loop}
                          onChange={(e) => patchTrack({ loop: e.target.checked })}
                          className="accent-violet-500"
                        />
                        <span>Bucle</span>
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tr.pingPong}
                          onChange={(e) => patchTrack({ pingPong: e.target.checked })}
                          className="accent-violet-500"
                        />
                        <span>Ping-Pong</span>
                      </label>
                      <span className="font-mono text-[10px] text-violet-300">
                        = {liveValue}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateTweenTracks(tweenTracks.filter((t) => t.id !== tr.id))
                        }
                        aria-label={`Eliminar pista ${tr.name}`}
                        className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                    <NumericInput
                      ariaLabel="Valor inicial tween"
                      step={0.1}
                      value={tr.from}
                      onChange={(from) => patchTrack({ from })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
                    />
                    <NumericInput
                      ariaLabel="Valor final tween"
                      step={0.1}
                      value={tr.to}
                      onChange={(to) => patchTrack({ to })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
                    />
                    <NumericInput
                      ariaLabel="Duración tween"
                      min={0.05}
                      step={0.05}
                      value={tr.duration}
                      onChange={(duration) => patchTrack({ duration })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
                    />
                    <NumericInput
                      ariaLabel="Retardo tween"
                      min={0}
                      step={0.05}
                      value={tr.delay}
                      onChange={(delay) => patchTrack({ delay })}
                      className="rounded border border-[#32323c] bg-[#141416] px-2 py-0.5 font-mono text-zinc-100"
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
