import type { Mesh3DProperties, PbrMaterialPresetId } from '../core/types';

export interface PbrGeneratedPixelBuffers {
  width: number;
  height: number;
  normalRgba: Uint8ClampedArray;
  roughnessRgba: Uint8ClampedArray;
  metalnessRgba: Uint8ClampedArray;
  aoRgba: Uint8ClampedArray;
}

export interface PbrSobelOptions {
  /** Intensidad de relieve del filtro Sobel (por defecto 2.4) */
  strength?: number;
  /** Invertir luminosidad al generar rugosidad (útil para superficies húmedas/brillantes) */
  invertRoughness?: boolean;
  /** Rugosidad base media [0..1] */
  baseRoughness?: number;
  /** Metalicidad base media [0..1] */
  baseMetalness?: number;
  /** Invertir luminosidad al generar metalness */
  invertMetalness?: boolean;
  /** Intensidad de cavidades para Ambient Occlusion [0.2..2.5] */
  aoStrength?: number;
  /** Subconjunto de mapas a exportar como Blobs PNG (por defecto todos activos) */
  include?: {
    normal?: boolean;
    roughness?: boolean;
    metalness?: boolean;
    ao?: boolean;
  };
}

export interface PbrMaterialPresetSpec {
  id: PbrMaterialPresetId;
  label: string;
  description: string;
  patch: Partial<Mesh3DProperties>;
}

export const PBR_MATERIAL_PRESETS: PbrMaterialPresetSpec[] = [
  {
    id: 'car_paint',
    label: 'Pintura de Auto',
    description: 'Laca automotriz metálica con barniz Clearcoat brillante',
    patch: {
      materialPreset: 'car_paint',
      color: '#dc2626',
      metalness: 0.72,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transmission: 0,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    id: 'crystal_water',
    label: 'Agua Cristalina',
    description: 'Superficie dieléctrica especular con reflejos frescos',
    patch: {
      materialPreset: 'crystal_water',
      color: '#38bdf8',
      metalness: 0.05,
      roughness: 0.06,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
      transmission: 0.65,
      emissive: '#082f49',
      emissiveIntensity: 0.15,
    },
  },
  {
    id: 'worn_metal',
    label: 'Metal Desgastado',
    description: 'Acero cepillado con pátina mate y reflejos anchos',
    patch: {
      materialPreset: 'worn_metal',
      color: '#64748b',
      metalness: 0.88,
      roughness: 0.44,
      clearcoat: 0.1,
      clearcoatRoughness: 0.4,
      transmission: 0,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    id: 'rock',
    label: 'Roca Natural',
    description: 'Superficie mineral mate sin metalicidad',
    patch: {
      materialPreset: 'rock',
      color: '#78716c',
      metalness: 0.02,
      roughness: 0.92,
      clearcoat: 0,
      clearcoatRoughness: 0.5,
      transmission: 0,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    id: 'glass',
    label: 'Cristal / Vidrio',
    description: 'Refracción limpia con especular nítido y clearcoat',
    patch: {
      materialPreset: 'glass',
      color: '#e0f2fe',
      metalness: 0.0,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transmission: 0.88,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    id: 'neon',
    label: 'Neón Emisivo',
    description: 'Cian eléctrico autoiluminado ideal para sci-fi y propulsores',
    patch: {
      materialPreset: 'neon',
      color: '#22d3ee',
      metalness: 0.15,
      roughness: 0.2,
      clearcoat: 0.6,
      clearcoatRoughness: 0.1,
      transmission: 0,
      emissive: '#06b6d4',
      emissiveIntensity: 2.2,
    },
  },
];

/**
 * Genera mapas reales de Normal (filtro Sobel 3x3 en espacio tangente), Rugosidad,
 * Metalness y Ambient Occlusion a partir de un buffer RGBA de textura Albedo.
 */
export function generatePbrMapsFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: PbrSobelOptions
): PbrGeneratedPixelBuffers {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const strength = Math.max(0.1, options?.strength ?? 2.4);
  const baseRough = Math.max(0.05, Math.min(0.95, options?.baseRoughness ?? 0.55));
  const invertRough = Boolean(options?.invertRoughness);
  const baseMetal = Math.max(0, Math.min(1, options?.baseMetalness ?? 0.35));
  const invertMetal = Boolean(options?.invertMetalness);
  const aoStrength = Math.max(0.1, Math.min(3.0, options?.aoStrength ?? 1.0));

  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    const r = rgba[o] ?? 128;
    const g = rgba[o + 1] ?? 128;
    const b = rgba[o + 2] ?? 128;
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const sampleLum = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    return lum[cy * w + cx];
  };

  const normalRgba = new Uint8ClampedArray(w * h * 4);
  const roughnessRgba = new Uint8ClampedArray(w * h * 4);
  const metalnessRgba = new Uint8ClampedArray(w * h * 4);
  const aoRgba = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleLum(x - 1, y - 1);
      const tc = sampleLum(x, y - 1);
      const tr = sampleLum(x + 1, y - 1);
      const ml = sampleLum(x - 1, y);
      const mc = sampleLum(x, y);
      const mr = sampleLum(x + 1, y);
      const bl = sampleLum(x - 1, y + 1);
      const bc = sampleLum(x, y + 1);
      const br = sampleLum(x + 1, y + 1);

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;

      let nx = -gx * strength;
      let ny = -gy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      normalRgba[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      normalRgba[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      normalRgba[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      normalRgba[idx + 3] = 255;

      // Mapa de rugosidad: grietas oscuras más rugosas, crestas iluminadas algo más lisas + micro-contraste Sobel
      const edgeMag = Math.min(1, Math.hypot(gx, gy) * 1.35);
      const lumaTerm = invertRough ? mc : 1 - mc;
      const roughVal = Math.max(
        0.08,
        Math.min(0.96, baseRough * 0.55 + lumaTerm * 0.35 + edgeMag * 0.2)
      );
      const rByte = Math.round(roughVal * 255);
      roughnessRgba[idx] = rByte;
      roughnessRgba[idx + 1] = rByte;
      roughnessRgba[idx + 2] = rByte;
      roughnessRgba[idx + 3] = 255;

      // Mapa de metalness: zonas neutras/desaturadas + contraste de bordes respecto al sesgo baseMetal
      const rPx = (rgba[idx] ?? 128) / 255;
      const gPx = (rgba[idx + 1] ?? 128) / 255;
      const bPx = (rgba[idx + 2] ?? 128) / 255;
      const maxC = Math.max(rPx, gPx, bPx);
      const minC = Math.min(rPx, gPx, bPx);
      const desat = 1 - (maxC - minC);
      const metalLuma = invertMetal ? 1 - mc : mc;
      const metalVal = Math.max(
        0,
        Math.min(1, baseMetal * 0.65 + (metalLuma * 0.65 + desat * 0.35 - 0.5) * 0.55 + edgeMag * 0.12)
      );
      const mByte = Math.round(metalVal * 255);
      metalnessRgba[idx] = mByte;
      metalnessRgba[idx + 1] = mByte;
      metalnessRgba[idx + 2] = mByte;
      metalnessRgba[idx + 3] = 255;

      // Mapa de Ambient Occlusion (cavidades locales oscuras frente al vecindario 3x3)
      const avgNeigh = (tl + tc + tr + ml + mc + mr + bl + bc + br) / 9;
      const cavity = Math.max(0, avgNeigh - mc);
      const aoVal = Math.max(
        0.1,
        Math.min(1.0, 1.0 - cavity * 2.4 * aoStrength - (1 - mc) * 0.22 * aoStrength)
      );
      const aByte = Math.round(aoVal * 255);
      aoRgba[idx] = aByte;
      aoRgba[idx + 1] = aByte;
      aoRgba[idx + 2] = aByte;
      aoRgba[idx + 3] = 255;
    }
  }

  return { width: w, height: h, normalRgba, roughnessRgba, metalnessRgba, aoRgba };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo codificar el mapa PBR en PNG'))),
      'image/png'
    );
  });
}

function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo decodificar la imagen Albedo para generar PBR'));
    };
    img.src = url;
  });
}

function rgbaToCanvasBlob(rgba: Uint8ClampedArray, w: number, h: number): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return canvasToPngBlob(c);
}

/**
 * Genera en navegador los PNG reales de Normal, Roughness, Metalness y AO a partir de un Blob Albedo.
 */
export async function generatePbrAssetBlobsFromImage(
  albedoBlob: Blob,
  baseName: string,
  options?: PbrSobelOptions
): Promise<{
  normalBlob?: Blob;
  roughnessBlob?: Blob;
  metalnessBlob?: Blob;
  aoBlob?: Blob;
  normalFilename: string;
  roughnessFilename: string;
  metalnessFilename: string;
  aoFilename: string;
  width: number;
  height: number;
}> {
  const img = await loadImageElementFromBlob(albedoBlob);
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(1, img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(8, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(8, Math.round((img.naturalHeight || img.height) * scale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) throw new Error('Contexto 2D no disponible para filtro Sobel');
  sCtx.drawImage(img, 0, 0, w, h);
  const srcImg = sCtx.getImageData(0, 0, w, h);

  const maps = generatePbrMapsFromRgba(srcImg.data, w, h, options);
  const inc = options?.include;
  const wantNormal = inc?.normal !== false;
  const wantRoughness = inc?.roughness !== false;
  const wantMetalness = inc?.metalness !== false;
  const wantAo = inc?.ao !== false;

  const cleanBase = baseName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'textura';
  const [normalBlob, roughnessBlob, metalnessBlob, aoBlob] = await Promise.all([
    wantNormal ? rgbaToCanvasBlob(maps.normalRgba, w, h) : Promise.resolve(undefined),
    wantRoughness ? rgbaToCanvasBlob(maps.roughnessRgba, w, h) : Promise.resolve(undefined),
    wantMetalness ? rgbaToCanvasBlob(maps.metalnessRgba, w, h) : Promise.resolve(undefined),
    wantAo ? rgbaToCanvasBlob(maps.aoRgba, w, h) : Promise.resolve(undefined),
  ]);

  return {
    normalBlob,
    roughnessBlob,
    metalnessBlob,
    aoBlob,
    normalFilename: `${cleanBase}_normal.png`,
    roughnessFilename: `${cleanBase}_roughness.png`,
    metalnessFilename: `${cleanBase}_metalness.png`,
    aoFilename: `${cleanBase}_ao.png`,
    width: w,
    height: h,
  };
}
