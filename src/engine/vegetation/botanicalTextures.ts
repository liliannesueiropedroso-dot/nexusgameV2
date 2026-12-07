import * as THREE from 'three';
import type { VegetationLeafCardConfig } from '../core/types';

export type BotanicalPattern = VegetationLeafCardConfig['pattern'];

const textureCache = new Map<string, THREE.Texture>();

function paintOakLeafCard(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.clearRect(0, 0, s, s);
  const clusters: Array<[number, number, number, string]> = [
    [0.5, 0.52, 0.24, '#2e7d32'],
    [0.34, 0.44, 0.19, '#388e3c'],
    [0.66, 0.45, 0.19, '#388e3c'],
    [0.42, 0.28, 0.18, '#4caf50'],
    [0.6, 0.28, 0.17, '#66bb6a'],
    [0.5, 0.2, 0.16, '#81c784'],
    [0.25, 0.58, 0.16, '#2e7d32'],
    [0.74, 0.58, 0.16, '#2e7d32'],
  ];
  for (const [cx, cy, r, col] of clusters) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx * s, cy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#a5d6a7';
  ctx.lineWidth = Math.max(1.5, s * 0.018);
  ctx.beginPath();
  ctx.moveTo(0.5 * s, 0.85 * s);
  ctx.lineTo(0.5 * s, 0.24 * s);
  ctx.stroke();
}

function paintPineNeedleCard(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = '#3e2723';
  ctx.lineWidth = Math.max(2, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(0.5 * s, 0.92 * s);
  ctx.lineTo(0.5 * s, 0.12 * s);
  ctx.stroke();
  for (let row = 0; row < 12; row++) {
    const t = row / 11;
    const y = (0.86 - t * 0.72) * s;
    const span = (0.42 - t * 0.28) * s;
    ctx.strokeStyle = row > 7 ? '#4caf50' : row > 3 ? '#2e7d32' : '#1b5e20';
    ctx.lineWidth = Math.max(2, s * 0.025);
    ctx.beginPath();
    ctx.moveTo(0.5 * s, y);
    ctx.lineTo(0.5 * s - span, y - span * 0.42);
    ctx.moveTo(0.5 * s, y);
    ctx.lineTo(0.5 * s + span, y - span * 0.42);
    ctx.stroke();
  }
}

function paintPalmFrondCard(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = Math.max(2, s * 0.026);
  ctx.beginPath();
  ctx.moveTo(0.5 * s, 0.95 * s);
  ctx.quadraticCurveTo(0.52 * s, 0.5 * s, 0.5 * s, 0.08 * s);
  ctx.stroke();
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const y = (0.86 - t * 0.74) * s;
    const len = (0.18 + Math.sin(t * Math.PI) * 0.28) * s;
    ctx.fillStyle = t > 0.6 ? '#a3e635' : '#4d7c0f';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0.5 * s, y);
      ctx.quadraticCurveTo(0.5 * s + dir * len * 0.65, y - len * 0.12, 0.5 * s + dir * len, y + len * 0.22);
      ctx.quadraticCurveTo(0.5 * s + dir * len * 0.5, y + s * 0.03, 0.5 * s, y + s * 0.025);
      ctx.fill();
    }
  }
}

function paintBushOrFernCard(ctx: CanvasRenderingContext2D, s: number, fern: boolean): void {
  ctx.clearRect(0, 0, s, s);
  if (fern) {
    for (let k = -2; k <= 2; k++) {
      const ang = -Math.PI / 2 + k * 0.34;
      const tipX = 0.5 * s + Math.cos(ang) * 0.42 * s;
      const tipY = 0.92 * s + Math.sin(ang) * 0.72 * s;
      ctx.strokeStyle = '#4d7c0f';
      ctx.lineWidth = Math.max(2, s * 0.022);
      ctx.beginPath();
      ctx.moveTo(0.5 * s, 0.94 * s);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      for (let j = 1; j <= 8; j++) {
        const f = j / 9;
        const bx = 0.5 * s + (tipX - 0.5 * s) * f;
        const by = 0.94 * s + (tipY - 0.94 * s) * f;
        const w = (1 - f * 0.65) * 0.11 * s;
        ctx.fillStyle = j > 5 ? '#a3e635' : '#2e7d32';
        ctx.beginPath();
        ctx.ellipse(bx - w * 0.6, by, w, s * 0.026, ang - 1.2, 0, Math.PI * 2);
        ctx.ellipse(bx + w * 0.6, by, w, s * 0.026, ang + 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }
  const blobs: Array<[number, number, number, string]> = [
    [0.5, 0.64, 0.23, '#1b5e20'],
    [0.32, 0.58, 0.19, '#2e7d32'],
    [0.68, 0.58, 0.19, '#2e7d32'],
    [0.4, 0.39, 0.2, '#388e3c'],
    [0.6, 0.39, 0.2, '#43a047'],
    [0.5, 0.25, 0.18, '#66bb6a'],
  ];
  for (const [cx, cy, r, col] of blobs) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx * s, cy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintReedCard(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.clearRect(0, 0, s, s);
  const stalks = [0.28, 0.5, 0.72];
  stalks.forEach((sx, idx) => {
    ctx.strokeStyle = '#65a30d';
    ctx.lineWidth = Math.max(2, s * 0.026);
    ctx.beginPath();
    ctx.moveTo(sx * s, 0.98 * s);
    ctx.quadraticCurveTo((sx + (idx - 1) * 0.04) * s, 0.55 * s, sx * s, 0.12 * s);
    ctx.stroke();
    // Espiga / Totora marrón
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect((sx - 0.045) * s, 0.14 * s, 0.09 * s, 0.22 * s, 4);
    ctx.fill();
    // Hoja lateral
    ctx.strokeStyle = '#84cc16';
    ctx.lineWidth = Math.max(1.5, s * 0.022);
    ctx.beginPath();
    ctx.moveTo(sx * s, 0.72 * s);
    ctx.quadraticCurveTo((sx + (idx === 1 ? 0.16 : -0.15)) * s, 0.45 * s, (sx + (idx === 1 ? 0.22 : -0.2)) * s, 0.28 * s);
    ctx.stroke();
  });
}

function paintFlowerCard(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = Math.max(2, s * 0.028);
  ctx.beginPath();
  ctx.moveTo(0.5 * s, 0.96 * s);
  ctx.lineTo(0.5 * s, 0.34 * s);
  ctx.stroke();
  // Hojas basales
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.ellipse(0.36 * s, 0.7 * s, 0.14 * s, 0.05 * s, -0.5, 0, Math.PI * 2);
  ctx.ellipse(0.64 * s, 0.72 * s, 0.14 * s, 0.05 * s, 0.5, 0, Math.PI * 2);
  ctx.fill();
  // Pétalos en blanco para admitir tinte de instancia
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(
      0.5 * s + Math.cos(a) * 0.13 * s,
      0.28 * s + Math.sin(a) * 0.13 * s,
      0.09 * s,
      0.065 * s,
      a,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0.5 * s, 0.28 * s, 0.075 * s, 0, Math.PI * 2);
  ctx.fill();
}

function paintGrassCard(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.clearRect(0, 0, s, s);
  const blades = [
    { bx: 0.32, tx: 0.18, h: 0.22, col: '#4ade80' },
    { bx: 0.44, tx: 0.38, h: 0.1, col: '#86efac' },
    { bx: 0.56, tx: 0.62, h: 0.12, col: '#86efac' },
    { bx: 0.68, tx: 0.82, h: 0.24, col: '#4ade80' },
  ];
  for (const b of blades) {
    ctx.fillStyle = b.col;
    ctx.beginPath();
    ctx.moveTo((b.bx - 0.05) * s, 0.98 * s);
    ctx.quadraticCurveTo(b.bx * s, 0.55 * s, b.tx * s, b.h * s);
    ctx.quadraticCurveTo((b.bx + 0.05) * s, 0.55 * s, (b.bx + 0.05) * s, 0.98 * s);
    ctx.closePath();
    ctx.fill();
  }
}

export function getBotanicalAlphaTexture(pattern: BotanicalPattern): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cached = textureCache.get(pattern);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  switch (pattern) {
    case 'oak':
      paintOakLeafCard(ctx, size);
      break;
    case 'pine':
      paintPineNeedleCard(ctx, size);
      break;
    case 'palm':
      paintPalmFrondCard(ctx, size);
      break;
    case 'fern':
      paintBushOrFernCard(ctx, size, true);
      break;
    case 'bush':
      paintBushOrFernCard(ctx, size, false);
      break;
    case 'reed':
      paintReedCard(ctx, size);
      break;
    case 'flower':
      paintFlowerCard(ctx, size);
      break;
    case 'grass':
    default:
      paintGrassCard(ctx, size);
      break;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  textureCache.set(pattern, tex);
  return tex;
}
