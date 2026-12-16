/**
 * Runtime 3D completo e independiente para paquetes HTML5 exportados (Three.js + CSS/HTML Widgets + Scripts JS).
 * Usa `window.THREE` y `window.NEXUS_THREE_EXT` cargados desde `js/three.min.js`.
 */

import type { Html5CompileOptions } from './portalSdks';
import { buildHtml5RulesRuntimeScript } from './rulesExportRuntime';
import { buildHtml5VegetationRuntimeScript } from '../../engine/vegetation/exportRuntimeGenerator';

export function generateNexus3DRuntimeJs(options: Html5CompileOptions): string {
  return `(async function () {
  var SCALE_MODE = ${JSON.stringify(options.scaleMode)};
  var TOUCH_OPT = ${JSON.stringify(Boolean(options.touchControls))};
  var DEG2RAD = Math.PI / 180;
  var FIXED_DT = 1 / 60;
  var THREE = window.THREE;
  var EXT = window.NEXUS_THREE_EXT || {};
  if (!THREE) {
    console.error('[NEXUS 3D] No se encontró Three.js en window.THREE');
    return;
  }

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function detectSoftwareWebGL() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      var r = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      return /SwiftShader|llvmpipe|Software/i.test(r);
    } catch (_) {
      return false;
    }
  }

  function scopeWidgetCss(rawCss, scopeAttr) {
    if (!rawCss || !rawCss.trim()) return '';
    var prefix = '[data-nx-widget="' + scopeAttr + '"]';
    return rawCss.replace(/(^|\\})\\s*([^{}@]+)\\{/g, function (_, brace, sel) {
      var trimmed = sel.trim();
      if (!trimmed) return brace + ' {';
      if (/^(from|to|\\d+%)$/.test(trimmed)) return brace + '\\n' + trimmed + ' {';
      var parts = trimmed.split(',').map(function (s) {
        var p = s.trim();
        if (!p) return '';
        if (p === ':host' || p === ':root' || p === 'body') return prefix;
        if (p.indexOf(prefix) >= 0) return p;
        return prefix + ' ' + p;
      }).filter(Boolean).join(', ');
      return brace + '\\n' + parts + ' {';
    });
  }

  function extractWidgetHtmlAndCss3D(rawHtml, rawCss, scopeAttr) {
    var inlineStyles = [];
    var cleanHtml = String(rawHtml || '').replace(/<style\\b[^>]*>([\\s\\S]*?)<\\/style>/gi, function (_m, body) {
      if (body && body.trim()) inlineStyles.push(body);
      return '';
    });
    var mergedCss = inlineStyles.concat(rawCss ? [String(rawCss)] : []).filter(function (s) { return s.trim().length > 0; }).join('\\n');
    return {
      html: cleanHtml,
      css: mergedCss ? scopeWidgetCss(mergedCss, scopeAttr) : ''
    };
  }

  function computeJoystickVector(dx, dy, maxRadius, deadzone) {
    var rad = Math.max(8, maxRadius || 42);
    var dz = Math.max(0, Math.min(0.6, deadzone !== undefined ? deadzone : 0.16));
    var dist = Math.hypot(dx, dy);
    if (dist <= 0.0001) return { x: 0, y: 0, magnitude: 0 };
    var rawMag = Math.min(1, dist / rad);
    if (rawMag <= dz) return { x: 0, y: 0, magnitude: 0 };
    var rescaled = Math.min(1, (rawMag - dz) / Math.max(0.05, 1 - dz));
    return { x: (dx / dist) * rescaled, y: (dy / dist) * rescaled, magnitude: rescaled };
  }
${buildHtml5RulesRuntimeScript()}
  // ---- Geometrías Modulares y Terreno Procedural 3D ----
  function buildRampGeometry() {
    var s = new THREE.Shape();
    s.moveTo(-0.5, -0.5);
    s.lineTo(0.5, -0.5);
    s.lineTo(-0.5, 0.5);
    s.closePath();
    var g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, -0.5);
    g.computeVertexNormals();
    return g;
  }

  function buildStairsGeometry(steps) {
    var n = Math.max(3, Math.min(12, Math.round(steps || 6)));
    var s = new THREE.Shape();
    s.moveTo(0.5, -0.5);
    s.lineTo(-0.5, -0.5);
    s.lineTo(-0.5, 0.5);
    var stepW = 1 / n;
    var stepH = 1 / n;
    for (var i = 0; i < n; i++) {
      var xR = -0.5 + (i + 1) * stepW;
      var yTop = 0.5 - i * stepH;
      var yBot = 0.5 - (i + 1) * stepH;
      s.lineTo(xR, yTop);
      if (i < n - 1) s.lineTo(xR, yBot);
    }
    s.lineTo(0.5, -0.5);
    s.closePath();
    var g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, -0.5);
    g.computeVertexNormals();
    return g;
  }

  function buildArchGeometry() {
    var outer = new THREE.Shape();
    outer.moveTo(-0.5, -0.5);
    outer.lineTo(-0.28, -0.5);
    outer.lineTo(-0.28, 0.05);
    outer.absarc(0, 0.05, 0.28, Math.PI, 0, true);
    outer.lineTo(0.28, -0.5);
    outer.lineTo(0.5, -0.5);
    outer.lineTo(0.5, 0.5);
    outer.lineTo(-0.5, 0.5);
    outer.closePath();
    var g = new THREE.ExtrudeGeometry(outer, { depth: 1, bevelEnabled: false, curveSegments: 16 });
    g.translate(0, 0, -0.5);
    g.computeVertexNormals();
    return g;
  }

  function deserializeCsgGeometry(d) {
    var rawPos = d && Array.isArray(d.positions) ? d.positions : [];
    var vertCount = Math.floor(rawPos.length / 3);
    if (vertCount < 3) return new THREE.BoxGeometry(1, 1, 1);
    var safePos = new Float32Array(vertCount * 3);
    for (var i = 0; i < vertCount * 3; i++) {
      var v = Number(rawPos[i]);
      safePos[i] = Number.isFinite(v) ? v : 0;
    }
    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(safePos, 3));
    if (d.normals && d.normals.length === vertCount * 3) {
      var safeNorm = new Float32Array(vertCount * 3);
      for (var ni = 0; ni < vertCount * 3; ni++) {
        var nv = Number(d.normals[ni]);
        safeNorm[ni] = Number.isFinite(nv) ? nv : 0;
      }
      geom.setAttribute('normal', new THREE.BufferAttribute(safeNorm, 3));
    }
    if (d.uvs && d.uvs.length === vertCount * 2) {
      geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(d.uvs), 2));
    }
    if (d.indices && d.indices.length >= 3) geom.setIndex(d.indices);
    if (!geom.getAttribute('normal')) geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  function buildTerrainGeometry(td) {
    var seg = Math.max(1, td.segments || 32);
    var stride = seg + 1;
    var geom = new THREE.PlaneGeometry(td.width || 48, td.depth || 48, seg, seg);
    geom.rotateX(-Math.PI / 2);
    var pos = geom.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cGrass = new THREE.Color('#2d7a47');
    var cDirt = new THREE.Color('#6b4c35');
    var cRock = new THREE.Color('#64748b');
    var cSand = new THREE.Color('#d6b87c');
    var heights = td.heights || [];
    var splat = td.splatWeights || [];
    for (var i = 0; i < pos.count && i < stride * stride; i++) {
      pos.setY(i, heights[i] !== undefined ? heights[i] : 0);
      var si = i * 4;
      var wg = splat[si] !== undefined ? splat[si] : 1;
      var wd = splat[si + 1] !== undefined ? splat[si + 1] : 0;
      var wr = splat[si + 2] !== undefined ? splat[si + 2] : 0;
      var ws = splat[si + 3] !== undefined ? splat[si + 3] : 0;
      var sum = Math.max(0.0001, wg + wd + wr + ws);
      colors[i * 3] = (cGrass.r * wg + cDirt.r * wd + cRock.r * wr + cSand.r * ws) / sum;
      colors[i * 3 + 1] = (cGrass.g * wg + cDirt.g * wd + cRock.g * wr + cSand.g * ws) / sum;
      colors[i * 3 + 2] = (cGrass.b * wg + cDirt.b * wd + cRock.b * wr + cSand.b * ws) / sum;
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  function safeScale3D(v) {
    var n = Number(v);
    if (!isFinite(n)) return 1;
    if (Math.abs(n) < 1e-4) return n < 0 ? -1e-4 : 1e-4;
    return n;
  }

  function generateUvProjection3D(geometry, mode) {
    if (!mode || mode === 'mesh_uv' || !geometry) return;
    var posAttr = geometry.getAttribute('position');
    if (!posAttr || posAttr.count === 0) return;
    geometry.computeBoundingBox();
    var bb = geometry.boundingBox || new THREE.Box3();
    var size = new THREE.Vector3();
    bb.getSize(size);
    var sx = Math.max(1e-4, size.x);
    var sy = Math.max(1e-4, size.y);
    var sz = Math.max(1e-4, size.z);
    var min = bb.min;
    var normAttr = geometry.getAttribute('normal');
    if (!normAttr) {
      geometry.computeVertexNormals();
      normAttr = geometry.getAttribute('normal');
    }
    var uvArr = new Float32Array(posAttr.count * 2);
    var p = new THREE.Vector3();
    var n = new THREE.Vector3();
    for (var i = 0; i < posAttr.count; i++) {
      p.fromBufferAttribute(posAttr, i);
      if (normAttr) n.fromBufferAttribute(normAttr, i);
      else n.set(0, 1, 0);
      var nx = (p.x - min.x) / sx;
      var ny = (p.y - min.y) / sy;
      var nz = (p.z - min.z) / sz;
      var u = nx, v = ny;
      if (mode === 'planar_xz') {
        u = nx; v = 1 - nz;
      } else if (mode === 'planar_xy') {
        u = nx; v = ny;
      } else if (mode === 'cylindrical') {
        var cx = p.x - (min.x + sx * 0.5);
        var cz = p.z - (min.z + sz * 0.5);
        u = Math.atan2(cx, cz) / (Math.PI * 2) + 0.5;
        v = ny;
      } else {
        var ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
        if (ax >= ay && ax >= az) {
          u = n.x >= 0 ? 1 - nz : nz; v = ny;
        } else if (ay >= ax && ay >= az) {
          u = nx; v = n.y >= 0 ? 1 - nz : nz;
        } else {
          u = n.z >= 0 ? nx : 1 - nx; v = ny;
        }
      }
      uvArr[i * 2] = u;
      uvArr[i * 2 + 1] = v;
    }
    var uvAttr = new THREE.BufferAttribute(uvArr, 2);
    geometry.setAttribute('uv', uvAttr);
    if (geometry.getAttribute('uv2')) geometry.setAttribute('uv2', uvAttr.clone());
  }

  function applyUvTransformToTexture3D(baseTex, uvCfg) {
    if (!baseTex || !uvCfg) return baseTex;
    var rx = isFinite(uvCfg.repeatX) && Math.abs(uvCfg.repeatX) > 1e-4 ? Number(uvCfg.repeatX) : 1;
    var ry = isFinite(uvCfg.repeatY) && Math.abs(uvCfg.repeatY) > 1e-4 ? Number(uvCfg.repeatY) : 1;
    var ox = isFinite(uvCfg.offsetX) ? Number(uvCfg.offsetX) : 0;
    var oy = isFinite(uvCfg.offsetY) ? Number(uvCfg.offsetY) : 0;
    var rotRad = (isFinite(uvCfg.rotationDeg) ? Number(uvCfg.rotationDeg) : 0) * DEG2RAD;
    var wrap = uvCfg.wrapMode === 'clamp' ? THREE.ClampToEdgeWrapping : uvCfg.wrapMode === 'mirror' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    var isId = Math.abs(rx - 1) <= 1e-4 && Math.abs(ry - 1) <= 1e-4 && Math.abs(ox) <= 1e-4 && Math.abs(oy) <= 1e-4 && Math.abs(rotRad) <= 1e-4 && wrap === THREE.RepeatWrapping;
    if (isId) return baseTex;
    var cloneTex = baseTex.clone();
    cloneTex.wrapS = wrap;
    cloneTex.wrapT = wrap;
    cloneTex.center.set(0.5, 0.5);
    cloneTex.repeat.set(rx, ry);
    cloneTex.offset.set(ox, oy);
    cloneTex.rotation = rotRad;
    cloneTex.needsUpdate = true;
    return cloneTex;
  }

  function applyUvTransformToMaterial3D(matInput, uvCfg) {
    if (!matInput || !uvCfg) return;
    var mats = Array.isArray(matInput) ? matInput : [matInput];
    var keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
    for (var i = 0; i < mats.length; i++) {
      var m = mats[i];
      if (!m) continue;
      var chg = false;
      for (var k = 0; k < keys.length; k++) {
        var tx = m[keys[k]];
        if (tx && typeof tx.clone === 'function') {
          var nextTx = applyUvTransformToTexture3D(tx, uvCfg);
          if (nextTx !== tx) { m[keys[k]] = nextTx; chg = true; }
        }
      }
      if (chg) m.needsUpdate = true;
    }
  }

  function buildModularGeometry(m3) {
    var geom;
    if (m3.shape === 'csg' && m3.csgGeometryJson) geom = deserializeCsgGeometry(m3.csgGeometryJson);
    else if (m3.shape === 'terrain' && m3.terrainData) geom = buildTerrainGeometry(m3.terrainData);
    else if (m3.shape === 'sphere') geom = new THREE.SphereGeometry(0.5, 24, 18);
    else if (m3.shape === 'cylinder') geom = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
    else if (m3.shape === 'plane') geom = new THREE.BoxGeometry(1, 0.08, 1);
    else if (m3.shape === 'ramp') geom = buildRampGeometry();
    else if (m3.shape === 'stairs') geom = buildStairsGeometry(6);
    else if (m3.shape === 'arch') geom = buildArchGeometry();
    else geom = new THREE.BoxGeometry(1, 1, 1);
    if (m3 && m3.uvTransform && m3.uvTransform.projection && m3.uvTransform.projection !== 'mesh_uv') {
      generateUvProjection3D(geom, m3.uvTransform.projection);
    }
    return geom;
  }

  function sampleTerrainHeightAt(obj, worldX, worldZ) {
    var m3 = obj.source ? obj.source.mesh3d : obj.mesh3d;
    var td = m3 && m3.terrainData;
    if (!td || m3.shape !== 'terrain') return null;
    var t = obj.t3 || obj.transform3d || { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 };
    var sx = Math.max(1e-4, Math.abs(t.sx || 1));
    var sy = Math.max(1e-4, Math.abs(t.sy || 1));
    var sz = Math.max(1e-4, Math.abs(t.sz || 1));
    var lx = (worldX - t.x) / sx;
    var lz = (worldZ - t.z) / sz;
    var halfW = td.width * 0.5;
    var halfD = td.depth * 0.5;
    if (lx < -halfW || lx > halfW || lz < -halfD || lz > halfD) return null;
    var u = Math.max(0, Math.min(1, (lx + halfW) / td.width));
    var v = Math.max(0, Math.min(1, (lz + halfD) / td.depth));
    var seg = Math.max(1, td.segments);
    var gx = u * seg;
    var gz = v * seg;
    var x0 = Math.min(seg - 1, Math.floor(gx));
    var z0 = Math.min(seg - 1, Math.floor(gz));
    var fx = gx - x0;
    var fz = gz - z0;
    var stride = seg + 1;
    var hs = td.heights || [];
    var h00 = hs[z0 * stride + x0] || 0;
    var h10 = hs[z0 * stride + x0 + 1] || 0;
    var h01 = hs[(z0 + 1) * stride + x0] || 0;
    var h11 = hs[(z0 + 1) * stride + x0 + 1] || 0;
    var hx0 = h00 + (h10 - h00) * fx;
    var hx1 = h01 + (h11 - h01) * fx;
    return t.y + (hx0 + (hx1 - hx0) * fz) * sy;
  }

  function groundHeightAt(simObjs, worldX, worldZ) {
    var bestY = null;
    for (var i = 0; i < simObjs.length; i++) {
      var o = simObjs[i];
      if (!o.visible || o.type !== 'mesh_3d') continue;
      if (o.source && o.source.softBody && o.source.softBody.enabled) continue;
      var m3 = o.source && o.source.mesh3d;
      if (m3 && m3.shape === 'terrain') {
        var th = sampleTerrainHeightAt(o, worldX, worldZ);
        if (th !== null && (bestY === null || th > bestY)) bestY = th;
        continue;
      }
      if (m3 && (m3.shape === 'water' || m3.shape === 'grass_field')) continue;
      if (o.source.navRole === 'obstacle' || o.source.navRole === 'ignore') continue;
      if (o.source.physics3d && o.source.physics3d.bodyType === 'dynamic') continue;
      var t = o.t3;
      var hx = Math.max(0.1, Math.abs(t.sx) * 0.5);
      var hz = Math.max(0.1, Math.abs(t.sz) * 0.5);
      if (Math.abs(worldX - t.x) <= hx && Math.abs(worldZ - t.z) <= hz) {
        var topY = t.y + Math.abs(t.sy) * 0.5;
        if (bestY === null || topY > bestY) bestY = topY;
      }
    }
    return bestY !== null ? bestY : 0;
  }

  // ---- Ciclo Día/Noche & Domo de Cielo, Agua Reactiva, Hierba con Viento ----
  function computeDayNightLighting(lighting, overrideTime) {
    var rawH = overrideTime !== undefined ? overrideTime : (lighting && lighting.timeOfDay !== undefined ? lighting.timeOfDay : 12.5);
    var hour = ((rawH % 24) + 24) % 24;
    var sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    var elevation = Math.sin(sunAngle);
    var dist = 36;
    var sunX = Math.cos(sunAngle) * dist;
    var sunY = Math.max(-12, elevation * dist);
    var sunZ = 14;
    var sLen = Math.hypot(sunX, sunY, sunZ) || 1;
    var dayWeight = Math.max(0, Math.min(1, (elevation + 0.15) / 0.75));
    var duskWeight = Math.max(0, 1 - Math.abs(elevation) * 3.5);

    var zenith = new THREE.Color('#070b19').lerp(new THREE.Color('#1d4ed8'), dayWeight).lerp(new THREE.Color('#4c1d95'), duskWeight * 0.55);
    var horizon = new THREE.Color('#111827').lerp(new THREE.Color('#93c5fd'), dayWeight).lerp(new THREE.Color('#fb923c'), duskWeight * 0.75);
    var sunCol = new THREE.Color('#fef08a').lerp(new THREE.Color('#f97316'), duskWeight * 0.8);
    var ambCol = new THREE.Color('#1e293b').lerp(new THREE.Color((lighting && lighting.ambientColor) || '#c7d8f8'), dayWeight);

    return {
      zenithColor: '#' + zenith.getHexString(),
      horizonColor: '#' + horizon.getHexString(),
      sunColor: '#' + sunCol.getHexString(),
      sunIntensity: 0.12 + dayWeight * ((lighting && lighting.sunIntensity) !== undefined ? lighting.sunIntensity : 1.45),
      ambientColor: '#' + ambCol.getHexString(),
      ambientIntensity: 0.22 + dayWeight * ((lighting && lighting.ambientIntensity) !== undefined ? lighting.ambientIntensity : 0.5),
      fogColor: '#' + horizon.clone().lerp(zenith, 0.25).getHexString(),
      sunPosition: [sunX, sunY, sunZ],
      sunDirection: [sunX / sLen, sunY / sLen, sunZ / sLen],
      duskWeight: duskWeight
    };
  }

  function createSkyDomeMesh(zenithHex, horizonHex, cloudsOrOpts) {
    var opts = typeof cloudsOrOpts === 'boolean' ? { cloudsEnabled: cloudsOrOpts } : (cloudsOrOpts || {});
    var sp = opts.sunPosition || [12, 28, 14];
    var sunVec = new THREE.Vector3(sp[0], sp[1], sp[2]).normalize();
    var uniforms = {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uTime: { value: 0 },
      uClouds: { value: opts.cloudsEnabled !== false ? 1.0 : 0.0 },
      uCloudDensity: { value: Math.max(0, Math.min(1, opts.cloudDensity !== undefined ? opts.cloudDensity : 0.55)) },
      uCloudSpeed: { value: Math.max(0, Math.min(0.15, opts.cloudSpeed !== undefined ? opts.cloudSpeed : 0.006)) },
      uCloudScale: { value: Math.max(0.3, Math.min(3.5, opts.cloudScale !== undefined ? opts.cloudScale : 1.0)) },
      uCloudOpacity: { value: Math.max(0, Math.min(1, opts.cloudOpacity !== undefined ? opts.cloudOpacity : 0.55)) },
      uCloudColor: { value: new THREE.Color(opts.cloudTint || '#f8fafc') },
      uSunDir: { value: sunVec },
      uDusk: { value: Math.max(0, Math.min(1, opts.duskWeight || 0)) }
    };
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: uniforms,
      vertexShader: 'varying vec3 vLocalDir; void main() { vLocalDir = position; vec4 wp = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'uniform vec3 uZenith; uniform vec3 uHorizon; uniform float uTime; uniform float uClouds;',
        'uniform float uCloudDensity; uniform float uCloudSpeed; uniform float uCloudScale; uniform float uCloudOpacity;',
        'uniform vec3 uCloudColor; uniform vec3 uSunDir; uniform float uDusk; varying vec3 vLocalDir;',
        'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
        'float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }',
        'float fbmCloud(vec2 p) { float v = 0.0; float a = 0.52; for (int i = 0; i < 3; i++) { v += noise(p) * a; p = p * 2.12 + vec2(17.3, 9.2); a *= 0.48; } return v; }',
        'void main() {',
        '  vec3 dir = normalize(vLocalDir);',
        '  float h = clamp(dir.y, 0.0, 1.0);',
        '  vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));',
        '  float sunDot = max(0.0, dot(dir, normalize(uSunDir)));',
        '  float sunVis = smoothstep(-0.08, 0.12, uSunDir.y);',
        '  sky += mix(vec3(1.0, 0.94, 0.78), vec3(1.0, 0.58, 0.25), uDusk) * pow(sunDot, 10.0) * 0.28 * sunVis;',
        '  sky += vec3(1.0, 0.97, 0.88) * smoothstep(0.9965, 0.9994, sunDot) * 0.75 * sunVis;',
        '  if (uClouds > 0.5 && uCloudDensity > 0.02 && dir.y > 0.03) {',
        '    float drift = uTime * uCloudSpeed;',
        '    vec2 uv = dir.xz / (dir.y + 0.22) * (1.45 * uCloudScale) + vec2(drift, drift * 0.42);',
        '    float c = fbmCloud(uv);',
        '    float thresh = mix(0.76, 0.30, clamp(uCloudDensity, 0.0, 1.0));',
        '    float mask = smoothstep(thresh, thresh + 0.24, c) * smoothstep(0.03, 0.24, dir.y);',
        '    float cloudDetail = smoothstep(thresh, thresh + 0.35, c);',
        '    vec3 nightTint = mix(vec3(0.18, 0.23, 0.36), uCloudColor, smoothstep(-0.15, 0.25, uSunDir.y));',
        '    vec3 litCloud = mix(nightTint, vec3(1.0, 0.72, 0.48), uDusk * 0.55 + pow(sunDot, 4.0) * 0.22 * sunVis);',
        '    vec3 finalCloud = mix(litCloud * 0.84, litCloud, cloudDetail);',
        '    sky = mix(sky, finalCloud, clamp(mask * uCloudOpacity, 0.0, 0.92));',
        '  }',
        '  gl_FragColor = vec4(sky, 1.0);',
        '}'
      ].join('\\n')
    });
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 28, 18), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return { mesh: mesh, uniforms: uniforms };
  }

  var _procWaterTexCache = {};
  function getProcWaterFoamTex() {
    if (_procWaterTexCache.foam) return _procWaterTexCache.foam;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(224,242,254,0.12)'; ctx.fillRect(0, 0, 128, 128);
      var seed = 1337;
      function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
      for (var i = 0; i < 86; i++) {
        var cx = rnd() * 128, cy = rnd() * 128, r = 4 + rnd() * 9, al = 0.22 + rnd() * 0.48;
        ctx.strokeStyle = 'rgba(255,255,255,' + al.toFixed(2) + ')';
        ctx.lineWidth = 0.9 + rnd() * 1.6;
        for (var ox = -128; ox <= 128; ox += 128) for (var oy = -128; oy <= 128; oy += 128) {
          ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); ctx.stroke();
        }
      }
      for (var j = 0; j < 110; j++) {
        var bx = rnd() * 128, by = rnd() * 128, br = 0.8 + rnd() * 1.9, ba = 0.32 + rnd() * 0.55;
        ctx.fillStyle = 'rgba(255,255,255,' + ba.toFixed(2) + ')';
        for (var ox2 = -128; ox2 <= 128; ox2 += 128) for (var oy2 = -128; oy2 <= 128; oy2 += 128) {
          ctx.beginPath(); ctx.arc(bx + ox2, by + oy2, br, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.foam = tex;
    return tex;
  }
  function getProcWaterRippleTex() {
    if (_procWaterTexCache.ripple) return _procWaterTexCache.ripple;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      var g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.45, 'rgba(224,242,254,0.18)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.88)');
      g.addColorStop(0.72, 'rgba(186,230,253,0.4)');
      g.addColorStop(0.84, 'rgba(255,255,255,0.72)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.ripple = tex;
    return tex;
  }
  function getProcWaterSplashTex() {
    if (_procWaterTexCache.splash) return _procWaterTexCache.splash;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      for (var i = 0; i < 24; i++) {
        var ang = (i / 24) * Math.PI * 2 + (i % 2) * 0.11, dst = 18 + (i % 3) * 11;
        var px = 64 + Math.cos(ang) * dst, py = 64 + Math.sin(ang) * dst, r = 4 + (i % 4) * 2.5;
        var g = ctx.createRadialGradient(px, py, 1, px, py, r);
        g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.65, 'rgba(224,242,254,0.65)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.splash = tex;
    return tex;
  }
  function getProcWaterNormalTex() {
    if (_procWaterTexCache.normal) return _procWaterTexCache.normal;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      var img = ctx.createImageData(128, 128), d = img.data, twoPi = Math.PI * 2;
      for (var y = 0; y < 128; y++) {
        var v = (y / 128) * twoPi;
        for (var x = 0; x < 128; x++) {
          var u = (x / 128) * twoPi;
          var dx = Math.cos(u * 2 + Math.sin(v * 3)) * 0.45 + Math.cos(u * 5 - v * 4) * 0.25;
          var dy = Math.sin(v * 2 + Math.cos(u * 3)) * 0.45 + Math.sin(v * 5 + u * 3) * 0.25;
          var nx = -dx * 0.65, ny = -dy * 0.65, nz = 1.0, len = Math.hypot(nx, ny, nz) || 1;
          var idx = (y * 128 + x) * 4;
          d[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
          d[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
          d[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    _procWaterTexCache.normal = tex;
    return tex;
  }
  function getProcWaterfallTex() {
    if (_procWaterTexCache.waterfall) return _procWaterTexCache.waterfall;
    var c = document.createElement('canvas'); c.width = 128; c.height = 256;
    var ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(186,230,253,0.16)'; ctx.fillRect(0, 0, 128, 256);
      var seed = 4049;
      function rndW() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
      for (var i = 0; i < 65; i++) {
        var sx = rndW() * 128, sy = rndW() * 256, w = 2 + rndW() * 6, h = 28 + rndW() * 88, al = 0.2 + rndW() * 0.6;
        for (var oy = -256; oy <= 256; oy += 256) {
          var g = ctx.createLinearGradient(sx, sy + oy, sx, sy + oy + h);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.35, 'rgba(240,249,255,' + al.toFixed(2) + ')');
          g.addColorStop(0.7, 'rgba(224,242,254,' + (al * 0.7).toFixed(2) + ')');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.fillRect(sx, sy + oy, w, h);
        }
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.waterfall = tex;
    return tex;
  }
  function getProcBootTex3D(side) {
    var key = 'boot_' + (side || 'center');
    if (_procWaterTexCache[key]) return _procWaterTexCache[key];
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      if (side === 'R') { ctx.translate(128, 0); ctx.scale(-1, 1); }
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath();
      if (side === 'center') ctx.ellipse(64, 42, 22, 30, 0, 0, Math.PI * 2);
      else ctx.ellipse(61, 42, 21, 30, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath(); ctx.ellipse(side === 'center' ? 64 : 66, 92, 16, 17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      for (var y = 26; y <= 58; y += 10) ctx.fillRect(38, y, 48, 3);
      ctx.fillRect(46, 90, 38, 3);
      ctx.globalCompositeOperation = 'source-over';
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache[key] = tex;
    return tex;
  }
  function getProcPawTex3D() {
    if (_procWaterTexCache.paw) return _procWaterTexCache.paw;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath(); ctx.ellipse(64, 78, 22, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(52, 84, 11, 0, Math.PI * 2); ctx.arc(76, 84, 11, 0, Math.PI * 2); ctx.fill();
      var toes = [[34, 48, -0.28], [53, 30, -0.08], [75, 30, 0.08], [94, 48, 0.28]];
      for (var ti = 0; ti < toes.length; ti++) {
        ctx.beginPath(); ctx.ellipse(toes[ti][0], toes[ti][1], 9, 13, toes[ti][2], 0, Math.PI * 2); ctx.fill();
      }
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.paw = tex;
    return tex;
  }
  function getProcTireTex3D() {
    if (_procWaterTexCache.tire) return _procWaterTexCache.tire;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      for (var y = 10; y < 118; y += 22) {
        ctx.beginPath(); ctx.moveTo(26, y + 6); ctx.lineTo(58, y); ctx.lineTo(58, y + 12); ctx.lineTo(26, y + 18); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(102, y + 6); ctx.lineTo(70, y); ctx.lineTo(70, y + 12); ctx.lineTo(102, y + 18); ctx.closePath(); ctx.fill();
      }
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.tire = tex;
    return tex;
  }
  function getProcStepDustTex3D() {
    if (_procWaterTexCache.dust) return _procWaterTexCache.dust;
    var c = document.createElement('canvas'); c.width = 64; c.height = 64;
    var ctx = c.getContext('2d');
    if (ctx) {
      var gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 64, 64);
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _procWaterTexCache.dust = tex;
    return tex;
  }
  function resolveFpAssetId3D(cfg, slotKey) {
    if (slotKey === 'L') return cfg.leftTextureAssetId || cfg.textureAssetId || null;
    if (slotKey === 'R') return cfg.rightTextureAssetId || cfg.textureAssetId || null;
    if (slotKey === 'FL') return cfg.leftTextureAssetId || cfg.textureAssetId || null;
    if (slotKey === 'FR') return cfg.rightTextureAssetId || cfg.textureAssetId || null;
    if (slotKey === 'RL') return cfg.rearLeftTextureAssetId || cfg.leftTextureAssetId || cfg.textureAssetId || null;
    if (slotKey === 'RR') return cfg.rearRightTextureAssetId || cfg.rightTextureAssetId || cfg.textureAssetId || null;
    return cfg.textureAssetId || null;
  }
  function createFootprintTrailState3D(maxDecals) {
    var safeMax = Math.max(4, Math.min(240, Math.round(maxDecals || 48)));
    var decals = [];
    for (var i = 0; i < safeMax; i++) {
      decals.push({ active: false, x: 0, y: 0, z: 0, yawRad: 0, normalX: 0, normalY: 1, normalZ: 0, side: 1, slotKey: 'L', lengthScale: 1.35, age: 0, maxAge: 6, size: 0.42, opacity: 0, color: '#334155' });
    }
    return { decals: decals, lastX: 0, lastZ: 0, initialized: false, distAcc: 0, nextSide: -1, gaitIndex: 0 };
  }
  function sampleGroundNormal3D(objs, wx, wz) {
    var eps = 0.3;
    var hL = groundHeightAt(objs, wx - eps, wz), hR = groundHeightAt(objs, wx + eps, wz);
    var hD = groundHeightAt(objs, wx, wz - eps), hU = groundHeightAt(objs, wx, wz + eps);
    var nx = hL - hR, ny = 2 * eps, nz = hD - hU, len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }
  function sampleGroundSurfaceKind3D(objs, wx, wz) {
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      if (!o.visible || o.type !== 'mesh_3d') continue;
      if (o.source && o.source.softBody && o.source.softBody.enabled) continue;
      var m3 = o.source && o.source.mesh3d;
      if (!m3) continue;
      var t = o.t3 || { x: 0, y: 0, z: 0, sx: 1, sz: 1 };
      var nm = (o.name || '') + ' ' + ((o.tags || []).join(' '));
      if (m3.shape === 'terrain' && m3.terrainData) {
        var td = m3.terrainData;
        var sx = Math.max(0.05, Math.abs(t.sx || 1)), sz = Math.max(0.05, Math.abs(t.sz || 1));
        var lx = (wx - t.x) / sx, lz = (wz - t.z) / sz;
        var hw = td.width * 0.5, hd = td.depth * 0.5;
        if (lx >= -hw && lx <= hw && lz >= -hd && lz <= hd) {
          if (/nieve|snow|glaciar|hielo/i.test(nm)) return 'snow';
          var u = Math.max(0, Math.min(1, (lx + hw) / td.width)), v = Math.max(0, Math.min(1, (lz + hd) / td.depth));
          var seg = Math.max(1, td.segments), cx = Math.min(seg, Math.max(0, Math.round(u * seg))), rz = Math.min(seg, Math.max(0, Math.round(v * seg)));
          var si = (rz * (seg + 1) + cx) * 4;
          var wg = td.splatWeights[si] !== undefined ? td.splatWeights[si] : 1;
          var wd = td.splatWeights[si + 1] || 0, wr = td.splatWeights[si + 2] || 0, ws = td.splatWeights[si + 3] || 0;
          if (ws + wd >= wg && ws + wd >= wr) return 'sand_dirt';
          if (wr > wg) return 'rock';
          return 'grass';
        }
      }
      if (m3.shape === 'plane' || m3.shape === 'box') {
        var phw = Math.max(0.5, Math.abs(t.sx || 1) * 0.5), phd = Math.max(0.5, Math.abs(t.sz || 1) * 0.5);
        if (Math.abs(wx - t.x) <= phw && Math.abs(wz - t.z) <= phd) {
          var hx = m3.color || '';
          if (/nieve|snow|ice|hielo/i.test(nm) || (hx.indexOf('#') === 0 && hx.length >= 7 && parseInt(hx.slice(1, 3), 16) >= 185 && parseInt(hx.slice(3, 5), 16) >= 195 && parseInt(hx.slice(5, 7), 16) >= 205)) return 'snow';
          if (/arena|sand|tierra|dirt|lodo|mud/i.test(nm)) return 'sand_dirt';
        }
      }
    }
    return 'other';
  }
  function sampleFootprintGround3D(simObjs, wx, wz, actorY, excludeId) {
    var bestY = null, bestId = null, bestSurf = 'other', bestNorm = [0, 1, 0];
    var maxReachY = actorY + 1.05;
    for (var i = 0; i < simObjs.length; i++) {
      var o = simObjs[i];
      if (!o.visible || o.type !== 'mesh_3d') continue;
      if (excludeId && o.id === excludeId) continue;
      var src = o.source || {};
      if (src.softBody && src.softBody.enabled) continue;
      var m3 = src.mesh3d;
      if (!m3) continue;
      if (m3.shape === 'water' || m3.shape === 'grass_field') continue;
      if (src.navRole === 'ignore' || src.navRole === 'obstacle') continue;
      if (src.physics3d && src.physics3d.bodyType === 'dynamic') continue;
      var t = o.t3 || { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 };
      var nm = (o.name || '') + ' ' + ((o.tags || []).join(' '));
      if (m3.shape === 'terrain' && m3.terrainData) {
        var th = sampleTerrainHeightAt(o, wx, wz);
        if (th !== null && th <= maxReachY && (bestY === null || th > bestY)) {
          bestY = th; bestId = o.id;
          var eps = 0.3;
          var hL = sampleTerrainHeightAt(o, wx - eps, wz); if (hL === null) hL = th;
          var hR = sampleTerrainHeightAt(o, wx + eps, wz); if (hR === null) hR = th;
          var hD = sampleTerrainHeightAt(o, wx, wz - eps); if (hD === null) hD = th;
          var hU = sampleTerrainHeightAt(o, wx, wz + eps); if (hU === null) hU = th;
          var nx = hL - hR, ny = 2 * eps, nz = hD - hU, nLen = Math.hypot(nx, ny, nz) || 1;
          bestNorm = [nx / nLen, ny / nLen, nz / nLen];
          if (/nieve|snow|glaciar|hielo/i.test(nm)) bestSurf = 'snow';
          else {
            var td = m3.terrainData;
            var sx = Math.max(0.05, Math.abs(t.sx || 1)), sz = Math.max(0.05, Math.abs(t.sz || 1));
            var u = Math.max(0, Math.min(1, ((wx - t.x) / sx + td.width * 0.5) / td.width));
            var v = Math.max(0, Math.min(1, ((wz - t.z) / sz + td.depth * 0.5) / td.depth));
            var seg = Math.max(1, td.segments), cx = Math.min(seg, Math.max(0, Math.round(u * seg))), rz = Math.min(seg, Math.max(0, Math.round(v * seg)));
            var si = (rz * (seg + 1) + cx) * 4;
            var wg = td.splatWeights[si] !== undefined ? td.splatWeights[si] : 1;
            var wd = td.splatWeights[si + 1] || 0, wr = td.splatWeights[si + 2] || 0, ws = td.splatWeights[si + 3] || 0;
            bestSurf = (ws + wd >= wg && ws + wd >= wr) ? 'sand_dirt' : (wr > wg ? 'rock' : 'grass');
          }
        }
        continue;
      }
      var phw = Math.max(0.1, Math.abs(t.sx || 1) * 0.5), phd = Math.max(0.1, Math.abs(t.sz || 1) * 0.5);
      if (Math.abs(wx - t.x) <= phw && Math.abs(wz - t.z) <= phd) {
        var topY = t.y + Math.abs(t.sy || 1) * 0.5;
        if (topY <= maxReachY && (bestY === null || topY > bestY)) {
          bestY = topY; bestId = o.id; bestNorm = [0, 1, 0];
          var hx = m3.color || '';
          if (/nieve|snow|ice|hielo/i.test(nm) || (hx.indexOf('#') === 0 && hx.length >= 7 && parseInt(hx.slice(1, 3), 16) >= 185 && parseInt(hx.slice(3, 5), 16) >= 195 && parseInt(hx.slice(5, 7), 16) >= 205)) bestSurf = 'snow';
          else if (/arena|sand|tierra|dirt|lodo|mud/i.test(nm)) bestSurf = 'sand_dirt';
          else bestSurf = 'other';
        }
      }
    }
    return { groundY: bestY !== null ? bestY : 0, surfaceKind: bestSurf, surfaceObjectId: bestId, normal: bestNorm };
  }
  var QUADRUPED_GAIT_3D = [
    { slotKey: 'FL', sideSign: -1, fwdSign: 1 },
    { slotKey: 'RR', sideSign: 1, fwdSign: -1 },
    { slotKey: 'FR', sideSign: 1, fwdSign: 1 },
    { slotKey: 'RL', sideSign: -1, fwdSign: -1 }
  ];
  function allocDecalIdx3D(decals) {
    for (var i = 0; i < decals.length; i++) { if (!decals[i].active) return i; }
    var oldI = 0;
    for (var j = 1; j < decals.length; j++) { if (decals[j].age > decals[oldI].age) oldI = j; }
    return oldI;
  }
  function stepFootprintTrail3D(state, input, cfg, dt) {
    var safeDt = Math.max(0, Math.min(0.1, dt));
    for (var i = 0; i < state.decals.length; i++) {
      var d = state.decals[i];
      if (!d.active) continue;
      d.age += safeDt;
      if (d.age >= d.maxAge) { d.active = false; d.opacity = 0; continue; }
      var life = Math.max(0, 1 - d.age / Math.max(0.1, d.maxAge));
      d.opacity = Math.min(0.88, life * life * 0.9);
    }
    var noSpawn = { spawned: false, spawnX: input.x, spawnY: input.groundY, spawnZ: input.z, side: state.nextSide, slotKey: state.nextSide === -1 ? 'L' : 'R', spawnedDecals: [] };
    if (!cfg || !cfg.enabled) return noSpawn;
    if (!state.initialized) { state.initialized = true; state.lastX = input.x; state.lastZ = input.z; return noSpawn; }
    var dx = input.x - state.lastX, dz = input.z - state.lastZ, moved = Math.hypot(dx, dz);
    state.lastX = input.x; state.lastZ = input.z;
    if (input.onSoftBody) return noSpawn;
    var filter = cfg.surfaceFilter || 'all';
    var allowIds = cfg.allowedSurfaceObjectIds;
    var okObject = true;
    if (filter === 'selected_objects') {
      okObject = Boolean(allowIds && allowIds.length > 0 && input.surfaceObjectId && allowIds.indexOf(input.surfaceObjectId) >= 0);
    } else if (allowIds && allowIds.length > 0) {
      okObject = Boolean(input.surfaceObjectId && allowIds.indexOf(input.surfaceObjectId) >= 0);
    }
    var okSurf = okObject && (filter === 'all' || filter === 'selected_objects' || (filter === 'snow' && input.surfaceKind === 'snow') || (filter === 'sand_dirt' && input.surfaceKind === 'sand_dirt'));
    if (!input.isGrounded || !okSurf || moved < 0.002) return noSpawn;
    var mode = cfg.mode || 'biped';
    var baseStride = Math.max(0.2, cfg.strideDistance || (mode === 'vehicle' ? 0.52 : 0.9));
    var stepDist = mode === 'quadruped' ? Math.max(0.16, baseStride * 0.55) : baseStride;
    state.distAcc += moved;
    if (state.distAcc < stepDist) return noSpawn;
    state.distAcc -= stepDist;
    var mLen = Math.hypot(input.vx, input.vz);
    var actorYaw = ((input.yawDeg || 0) * Math.PI) / 180;
    var moveRad = mLen > 0.05 ? Math.atan2(input.vx, input.vz) : ((dx * dx + dz * dz > 1e-6) ? Math.atan2(dx, dz) : actorYaw);
    var headRad = cfg.alignToMovement === false ? actorYaw : moveRad;
    var decalYaw = headRad + ((cfg.yawOffsetDeg || 0) * Math.PI) / 180;
    var sz = Math.max(0.14, cfg.size || 0.42);
    var stanceW = Math.max(0.05, cfg.stanceWidth !== undefined ? cfg.stanceWidth : (mode === 'vehicle' ? 1.55 : mode === 'quadruped' ? 0.56 : sz * 0.85));
    var wheelB = Math.max(0.2, cfg.wheelBase !== undefined ? cfg.wheelBase : (mode === 'vehicle' ? 2.3 : 1.25));
    var halfW = stanceW * 0.5, halfB = wheelB * 0.5;
    var fwdX = Math.sin(headRad), fwdZ = Math.cos(headRad), rightX = Math.cos(headRad), rightZ = -Math.sin(headRad);
    var spawnedDecals = [];
    function writeSlot(slotKey, sideSign, latDist, fwdDist, lenScale) {
      var idx = allocDecalIdx3D(state.decals);
      var slot = state.decals[idx];
      if (!slot) return;
      var px = input.x + rightX * latDist + fwdX * fwdDist;
      var pz = input.z + rightZ * latDist + fwdZ * fwdDist;
      var py = input.groundY + 0.025;
      slot.active = true; slot.x = px; slot.y = py; slot.z = pz; slot.yawRad = decalYaw;
      slot.normalX = input.normal[0]; slot.normalY = input.normal[1]; slot.normalZ = input.normal[2];
      slot.side = sideSign; slot.slotKey = slotKey; slot.lengthScale = lenScale;
      slot.age = 0; slot.maxAge = Math.max(0.5, cfg.lifetimeSec || 6);
      slot.size = sz; slot.opacity = 0.88; slot.color = cfg.color || '#334155';
      spawnedDecals.push({ slotIndex: idx, slotKey: slotKey, x: px, y: py, z: pz });
    }
    var pSide = state.nextSide, pSlot = 'L';
    if (mode === 'vehicle') {
      if (stanceW <= 0.16) {
        writeSlot('FL', 1, 0, halfB, 1.48); writeSlot('RL', 1, 0, -halfB, 1.48);
      } else {
        writeSlot('FL', -1, -halfW, halfB, 1.48); writeSlot('FR', 1, halfW, halfB, 1.48);
        writeSlot('RL', -1, -halfW, -halfB, 1.48); writeSlot('RR', 1, halfW, -halfB, 1.48);
      }
      pSlot = 'RL'; pSide = 1;
    } else if (mode === 'quadruped') {
      var g = QUADRUPED_GAIT_3D[state.gaitIndex % QUADRUPED_GAIT_3D.length];
      state.gaitIndex = (state.gaitIndex + 1) % QUADRUPED_GAIT_3D.length;
      writeSlot(g.slotKey, g.sideSign, g.sideSign * halfW, g.fwdSign * halfB, 1.18);
      pSlot = g.slotKey; pSide = g.sideSign;
    } else {
      var side = state.nextSide;
      state.nextSide = side === -1 ? 1 : -1;
      var sk = side === -1 ? 'L' : 'R';
      writeSlot(sk, side, side * halfW, 0, 1.35);
      pSlot = sk; pSide = side;
    }
    var first = spawnedDecals[0];
    return {
      spawned: spawnedDecals.length > 0,
      spawnX: first ? first.x : input.x, spawnY: first ? first.y : input.groundY, spawnZ: first ? first.z : input.z,
      side: pSide, slotKey: pSlot, spawnedDecals: spawnedDecals
    };
  }

  function buildSceneWaterDepthTexture3D(sceneObjs, waterSrc, wt, gridSize) {
    var wc = waterSrc.mesh3d && waterSrc.mesh3d.waterConfig;
    if (!wc || wc.preset === 'waterfall') return null;
    var g = Math.max(16, Math.min(128, gridSize || 64));
    var w = Math.max(4, (wc.width || 24) * Math.max(0.2, Math.abs(wt.sx || 1)));
    var d = Math.max(4, (wc.depth || 24) * Math.max(0.2, Math.abs(wt.sz || 1)));
    var solids = [];
    for (var si = 0; si < sceneObjs.length; si++) {
      var o = sceneObjs[si];
      if (!o.visible || o.id === waterSrc.id || o.type !== 'mesh_3d') continue;
      var sh = o.mesh3d && o.mesh3d.shape;
      if (sh === 'water' || sh === 'terrain' || sh === 'grass_field') continue;
      if (o.physics3d && (o.physics3d.isTrigger || o.physics3d.bodyType === 'dynamic')) continue;
      var st = o.transform3d;
      if (!st) continue;
      if (sh === 'plane' && Math.abs(st.sx) >= wc.width * 0.75 && Math.abs(st.sz) >= wc.depth * 0.75) continue;
      var p3 = o.physics3d || {};
      solids.push({
        x: st.x, y: st.y, z: st.z,
        hx: (p3.halfExtents && p3.halfExtents.x) || Math.max(0.25, Math.abs(st.sx) * 0.5),
        hy: (p3.halfExtents && p3.halfExtents.y) || Math.max(0.15, Math.abs(st.sy) * 0.5),
        hz: (p3.halfExtents && p3.halfExtents.z) || Math.max(0.25, Math.abs(st.sz) * 0.5),
        isSphere: sh === 'sphere' || p3.shape === 'sphere'
      });
    }
    var data = new Uint8Array(g * g * 4);
    var hw = w * 0.5, hd = d * 0.5, maxDepth = 5.0;
    for (var row = 0; row < g; row++) {
      var wz = wt.z - hd + ((row + 0.5) / g) * d;
      for (var col = 0; col < g; col++) {
        var wx = wt.x - hw + ((col + 0.5) / g) * w;
        var terrainY = null;
        for (var ti = 0; ti < sceneObjs.length; ti++) {
          var to = sceneObjs[ti];
          if (to.visible && to.type === 'mesh_3d' && to.mesh3d && to.mesh3d.shape === 'terrain' && to.mesh3d.terrainData) {
            var th = sampleTerrainHeightAt({ source: to, t3: to.transform3d }, wx, wz);
            if (th !== null && (terrainY === null || th > terrainY)) terrainY = th;
          }
        }
        var rawDepth = terrainY !== null ? wt.y - terrainY : maxDepth;
        var normDepth = Math.max(0, Math.min(1, rawDepth / maxDepth));
        var shoreFactor = 0, terrainShore = 0;
        if (terrainY !== null) {
          if (rawDepth <= 0.05) { shoreFactor = 1.0; terrainShore = 1.0; }
          else if (rawDepth < 1.85) { shoreFactor = Math.max(shoreFactor, 1 - rawDepth / 1.85); terrainShore = 1.0; }
        }
        for (var oi = 0; oi < solids.length; oi++) {
          var sol = solids[oi];
          if (sol.y - sol.hy > wt.y + 1.2 || sol.y + sol.hy < wt.y - 2.5) continue;
          var distToEdge = sol.isSphere
            ? Math.hypot(wx - sol.x, wz - sol.z) - Math.max(sol.hx, sol.hz)
            : Math.hypot(Math.max(0, Math.abs(wx - sol.x) - sol.hx), Math.max(0, Math.abs(wz - sol.z) - sol.hz)) - (Math.abs(wx - sol.x) <= sol.hx && Math.abs(wz - sol.z) <= sol.hz ? 0.5 : 0);
          if (distToEdge < 1.65) {
            var prox = Math.max(0, Math.min(1, 1 - Math.max(0, distToEdge) / 1.65));
            shoreFactor = Math.max(shoreFactor, prox);
            if (distToEdge <= 0.05) normDepth = Math.min(normDepth, 0.08);
          }
        }
        var idx = (row * g + col) * 4;
        data[idx] = Math.round(normDepth * 255);
        data[idx + 1] = Math.round(Math.max(0, Math.min(1, shoreFactor)) * 255);
        data[idx + 2] = Math.round(terrainShore * 255);
        data[idx + 3] = 255;
      }
    }
    var tex = new THREE.DataTexture(data, g, g, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = false; tex.needsUpdate = true;
    return tex;
  }

  function createWaterSurfaceMesh(cfg, obstaclePositions, texOpts) {
    var isWaterfall = cfg.preset === 'waterfall';
    var padded = [];
    for (var i = 0; i < 8; i++) {
      padded.push(obstaclePositions[i] ? obstaclePositions[i].clone() : new THREE.Vector3(9999, -999, 9999));
    }
    var foamT = (texOpts && texOpts.foamTexture) || getProcWaterFoamTex();
    var normT = (texOpts && texOpts.normalTexture) || getProcWaterNormalTex();
    var wfT = (texOpts && texOpts.waterfallTexture) || getProcWaterfallTex();
    var depthT = (texOpts && texOpts.depthTexture) || null;
    if (foamT) { foamT.wrapS = THREE.RepeatWrapping; foamT.wrapT = THREE.RepeatWrapping; }
    if (normT) { normT.wrapS = THREE.RepeatWrapping; normT.wrapT = THREE.RepeatWrapping; }
    if (wfT) { wfT.wrapS = THREE.RepeatWrapping; wfT.wrapT = THREE.RepeatWrapping; }
    var w = Math.max(2, cfg.width || 24), d = Math.max(2, cfg.depth || 24);
    var wx = (texOpts && texOpts.waterWorldPos && texOpts.waterWorldPos.x) || 0;
    var wz = (texOpts && texOpts.waterWorldPos && texOpts.waterWorldPos.z) || 0;
    var uniforms = {
      uTime: { value: 0 },
      uFlow: { value: new THREE.Vector2(cfg.flowX !== undefined ? cfg.flowX : 0.6, cfg.flowZ !== undefined ? cfg.flowZ : 0.2) },
      uAmp: { value: cfg.waveAmplitude !== undefined ? cfg.waveAmplitude : 0.14 },
      uSpeed: { value: cfg.waveSpeed !== undefined ? cfg.waveSpeed : 1.8 },
      uShallow: { value: new THREE.Color(cfg.shallowColor || '#38bdf8') },
      uDeep: { value: new THREE.Color(cfg.deepColor || '#0c4a6e') },
      uFoam: { value: cfg.foamIntensity !== undefined ? cfg.foamIntensity : 0.85 },
      uPlayerPos: { value: new THREE.Vector3(9999, -999, 9999) },
      uSplashTime: { value: -10 },
      uObstacles: { value: padded },
      uObstacleCount: { value: Math.min(8, obstaclePositions.length) },
      uFoamTex: { value: foamT },
      uNormalTex: { value: normT },
      uWaterfallTex: { value: wfT },
      uDepthTex: { value: depthT },
      uHasFoamTex: { value: foamT ? 1.0 : 0.0 },
      uHasNormalTex: { value: normT ? 1.0 : 0.0 },
      uHasDepthTex: { value: depthT ? 1.0 : 0.0 },
      uWaterBounds: { value: new THREE.Vector4(wx - w * 0.5, wz - d * 0.5, 1 / w, 1 / d) },
      uShoreFoamWidth: { value: cfg.shoreFoamWidth !== undefined ? cfg.shoreFoamWidth : 1.6 },
      uShoreWaveSpeed: { value: cfg.shoreWaveSpeed !== undefined ? cfg.shoreWaveSpeed : 1.4 },
      uFoamScale: { value: cfg.foamScale !== undefined ? cfg.foamScale : 1.2 },
      uCaustics: { value: cfg.causticsIntensity !== undefined ? cfg.causticsIntensity : 0.8 },
      uFresnel: { value: cfg.fresnelIntensity !== undefined ? cfg.fresnelIntensity : 0.9 },
      uOpacity: { value: cfg.transparency !== undefined ? cfg.transparency : 0.84 }
    };
    if (isWaterfall) {
      var wGeo = new THREE.PlaneGeometry(w, d, 24, 32);
      var wPos = wGeo.attributes.position;
      var curveAmt = Math.max(0.05, Math.min(1.5, cfg.waterfallCurve !== undefined ? cfg.waterfallCurve : 0.45));
      for (var vi = 0; vi < wPos.count; vi++) {
        var py = wPos.getY(vi);
        var vTB = 1 - (py + d * 0.5) / d;
        var zC = vTB < 0.22 ? -curveAmt * 1.8 * (1 - vTB / 0.22) : Math.sin(((vTB - 0.22) / 0.78) * Math.PI * 0.5) * curveAmt * 1.35;
        wPos.setZ(vi, zC);
      }
      wGeo.computeVertexNormals();
      var wMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: uniforms,
        vertexShader: [
          'uniform float uTime; uniform float uAmp; uniform float uSpeed;',
          'varying vec2 vUv; varying vec3 vWorldPos; varying vec3 vNormalW;',
          'void main() {',
          '  vUv = uv; vec3 p = position; float dropProg = 1.0 - uv.y;',
          '  p.z += sin(uv.x * 10.0 + uTime * uSpeed * 1.8 - dropProg * 8.0) * (uAmp * 0.45) * smoothstep(0.05, 0.9, dropProg);',
          '  vec4 wp = modelMatrix * vec4(p, 1.0); vWorldPos = wp.xyz;',
          '  vNormalW = normalize(mat3(modelMatrix) * normal);',
          '  gl_Position = projectionMatrix * viewMatrix * wp;',
          '}'
        ].join('\\n'),
        fragmentShader: [
          'uniform float uTime; uniform float uSpeed; uniform vec3 uShallow; uniform vec3 uDeep;',
          'uniform float uFoam; uniform float uFoamScale; uniform float uFresnel; uniform float uOpacity;',
          'uniform sampler2D uWaterfallTex; uniform sampler2D uFoamTex;',
          'varying vec2 vUv; varying vec3 vWorldPos; varying vec3 vNormalW;',
          'void main() {',
          '  float fallSpeed = max(0.6, uSpeed) * 0.42;',
          '  vec4 wf1 = texture2D(uWaterfallTex, vec2(vUv.x * 1.6 * uFoamScale, vUv.y * 2.2 + uTime * fallSpeed));',
          '  vec4 wf2 = texture2D(uWaterfallTex, vec2(vUv.x * 1.05 * uFoamScale + 0.31, vUv.y * 1.35 + uTime * fallSpeed * 0.62));',
          '  float streak = clamp(wf1.a * 0.65 + wf2.a * 0.55, 0.0, 1.0);',
          '  float fCell = texture2D(uFoamTex, vec2(vUv.x * 2.4 * uFoamScale, vUv.y * 3.0 + uTime * fallSpeed * 0.85)).a;',
          '  float topLipFoam = smoothstep(0.78, 0.98, vUv.y);',
          '  float bottomMistFoam = smoothstep(0.28, 0.0, vUv.y);',
          '  float edgeFeather = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);',
          '  vec3 viewDir = normalize(cameraPosition - vWorldPos);',
          '  float fresnel = pow(1.0 - max(0.0, abs(dot(normalize(vNormalW), viewDir))), 2.6) * uFresnel;',
          '  vec3 waterBody = mix(uDeep, uShallow, 0.48 + streak * 0.42 + fresnel * 0.25);',
          '  float whitewater = clamp((streak * 0.72 + fCell * 0.38 + topLipFoam * 0.75 + bottomMistFoam * 0.95) * (0.45 + uFoam * 0.5), 0.0, 1.0);',
          '  vec3 col = mix(waterBody, vec3(0.95, 0.99, 1.0), whitewater * 0.85);',
          '  float alpha = clamp((uOpacity * 0.78 + whitewater * 0.3) * edgeFeather * (1.0 - bottomMistFoam * 0.25), 0.12, 0.96);',
          '  gl_FragColor = vec4(col, alpha);',
          '}'
        ].join('\\n')
      });
      return { mesh: new THREE.Mesh(wGeo, wMat), uniforms: uniforms };
    }
    var geo = new THREE.PlaneGeometry(w, d, 56, 56);
    geo.rotateX(-Math.PI / 2);
    var mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: uniforms,
      vertexShader: [
        'uniform float uTime; uniform vec2 uFlow; uniform float uAmp; uniform float uSpeed; uniform vec3 uPlayerPos; uniform float uSplashTime;',
        'varying vec3 vWorldPos; varying float vWaveH; varying vec3 vWaveNormal;',
        'void main() {',
        '  vec3 p = position; vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  float t = uTime * uSpeed; float px = wp.x; float pz = wp.z;',
        '  float p1 = px * 0.72 + t + uFlow.x * t * 0.7; float p2 = pz * 0.62 + uFlow.y * t * 0.7; float p3 = (px + pz) * 1.35 - t * 1.25;',
        '  float w1 = sin(p1) * cos(p2); float w2 = sin(p3) * 0.42;',
        '  float dHx = (cos(p1) * 0.72 * cos(p2) + cos(p3) * 1.35 * 0.42) * uAmp;',
        '  float dHz = (-sin(p1) * sin(p2) * 0.62 + cos(p3) * 1.35 * 0.42) * uAmp;',
        '  float dP = distance(wp.xz, uPlayerPos.xz); float age = uTime - uSplashTime; float ripple = 0.0;',
        '  if (age > 0.0 && age < 2.0 && dP < 6.5) ripple = sin(dP * 5.2 - age * 9.5) * exp(-age * 1.65) * exp(-dP * 0.42) * 0.24;',
        '  float h = (w1 + w2) * uAmp + ripple; p.y += h;',
        '  wp = modelMatrix * vec4(p, 1.0); vWorldPos = wp.xyz; vWaveH = h; vWaveNormal = normalize(vec3(-dHx, 1.0, -dHz));',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\\n'),
      fragmentShader: [
        'uniform float uTime; uniform vec2 uFlow; uniform vec3 uShallow; uniform vec3 uDeep; uniform float uFoam;',
        'uniform vec3 uPlayerPos; uniform float uSplashTime; uniform vec3 uObstacles[8]; uniform int uObstacleCount;',
        'uniform sampler2D uFoamTex; uniform sampler2D uNormalTex; uniform sampler2D uDepthTex;',
        'uniform float uHasFoamTex; uniform float uHasNormalTex; uniform float uHasDepthTex;',
        'uniform vec4 uWaterBounds; uniform float uShoreFoamWidth; uniform float uShoreWaveSpeed;',
        'uniform float uFoamScale; uniform float uCaustics; uniform float uFresnel; uniform float uOpacity;',
        'varying vec3 vWorldPos; varying float vWaveH; varying vec3 vWaveNormal;',
        'void main() {',
        '  vec2 uvA = vWorldPos.xz * (0.24 * uFoamScale) - uFlow * (uTime * 0.22);',
        '  vec2 uvB = vWorldPos.xz * (0.16 * uFoamScale) + vec2(uFlow.y, -uFlow.x) * (uTime * 0.16);',
        '  vec3 N = normalize(vWaveNormal); float normalShimmer = 0.0;',
        '  if (uHasNormalTex > 0.5) {',
        '    vec3 n1 = texture2D(uNormalTex, uvA * 1.15).xyz * 2.0 - 1.0;',
        '    vec3 n2 = texture2D(uNormalTex, uvB * 1.25).xyz * 2.0 - 1.0;',
        '    N = normalize(vec3(N.x + (n1.x + n2.x) * 0.38, 1.85, N.z + (n1.y + n2.y) * 0.38));',
        '    normalShimmer = (n1.x + n2.y) * 0.12;',
        '  } else { normalShimmer = sin(uvA.x * 4.5 + uTime * 1.7) * cos(uvA.y * 4.5 - uTime * 1.4) * 0.06; }',
        '  vec3 viewDir = normalize(cameraPosition - vWorldPos);',
        '  vec3 halfV = normalize(normalize(vec3(0.45, 0.82, 0.35)) + viewDir);',
        '  float specHighlight = pow(max(0.0, dot(N, halfV)), 42.0) * 0.62;',
        '  float fresnel = pow(1.0 - max(0.0, dot(N, viewDir)), 3.2) * clamp(uFresnel, 0.0, 1.5);',
        '  float waterDepth = 0.72; float shoreFactor = 0.0; float terrainShore = 0.0;',
        '  if (uHasDepthTex > 0.5) {',
        '    vec2 dUv = clamp((vWorldPos.xz - uWaterBounds.xy) * uWaterBounds.zw, vec2(0.002), vec2(0.998));',
        '    vec4 dSample = texture2D(uDepthTex, dUv);',
        '    waterDepth = dSample.r; shoreFactor = dSample.g; terrainShore = dSample.b;',
        '  }',
        '  float depthCurve = 1.0 - exp(-waterDepth * 3.6);',
        '  float crest = smoothstep(0.08, 0.27, vWaveH + normalShimmer);',
        '  vec3 base = mix(uShallow, uDeep, clamp(depthCurve * 0.86 - crest * 0.22, 0.0, 1.0));',
        '  if (uCaustics > 0.02) {',
        '    float c1 = sin(vWorldPos.x * 2.6 + uTime * 1.5 + cos(vWorldPos.z * 2.3 - uTime * 1.2));',
        '    float c2 = cos(vWorldPos.z * 2.8 - uTime * 1.4 + sin(vWorldPos.x * 2.1 + uTime * 1.1));',
        '    float caustics = pow(clamp(0.5 + 0.5 * (c1 * c2), 0.0, 1.0), 4.0);',
        '    float shallowMask = (1.0 - smoothstep(0.08, 0.78, waterDepth)) * 0.85 + 0.15;',
        '    base += uShallow * caustics * shallowMask * uCaustics * 0.38;',
        '  }',
        '  vec3 skyReflect = mix(uShallow * 0.9 + vec3(0.18, 0.25, 0.35), vec3(0.84, 0.93, 1.0), 0.55);',
        '  base = mix(base, skyReflect, clamp(fresnel * 0.48, 0.0, 0.65));',
        '  base += vec3(0.98, 0.99, 1.0) * specHighlight;',
        '  float foamCell = 0.70;',
        '  if (uHasFoamTex > 0.5) { foamCell = clamp(0.24 + (texture2D(uFoamTex, uvA * 2.15).a * 0.58 + texture2D(uFoamTex, uvB * 2.75).a * 0.42) * 1.15, 0.12, 1.35); }',
        '  float foam = crest * 0.22 * uFoam * foamCell;',
        '  if (shoreFactor > 0.04) {',
        '    float shoreMask = pow(clamp(shoreFactor, 0.0, 1.0), 1.45);',
        '    float shoreBand = smoothstep(0.18, 0.94, shoreMask * clamp(uShoreFoamWidth * 0.45, 0.25, 1.35));',
        '    float wavePhase = shoreFactor * (9.5 + uShoreFoamWidth * 2.0) + uTime * uShoreWaveSpeed * 2.6 + normalShimmer * 5.0;',
        '    float breakingBands = smoothstep(0.46, 0.94, 0.5 + 0.5 * sin(wavePhase));',
        '    float shorelineEdge = smoothstep(0.74, 0.98, shoreFactor);',
        '    foam += (shoreBand * breakingBands * 0.72 + shorelineEdge * 0.94) * foamCell * uFoam * 0.88;',
        '  }',
        '  for (int i = 0; i < 8; i++) {',
        '    if (i >= uObstacleCount) break;',
        '    float d = distance(vWorldPos.xz, uObstacles[i].xz);',
        '    float ring = 1.0 - smoothstep(0.5, 1.95, d);',
        '    float ringWave = 0.45 + 0.55 * sin(d * 7.5 - uTime * (2.6 + uShoreWaveSpeed));',
        '    foam += ring * ringWave * 0.72 * uFoam * foamCell;',
        '  }',
        '  float dp = distance(vWorldPos.xz, uPlayerPos.xz);',
        '  if (dp < 3.8) {',
        '    float age = max(0.0, uTime - uSplashTime);',
        '    float pulse = (1.0 - smoothstep(0.0, 3.4, dp)) * (0.45 + 0.55 * sin(dp * 6.0 - uTime * 7.0));',
        '    foam += pulse * (age < 1.5 ? 0.95 : 0.38) * uFoam * foamCell;',
        '  }',
        '  float foamClamp = clamp(foam, 0.0, 0.96);',
        '  vec3 finalCol = mix(base, vec3(0.95, 0.99, 1.0), foamClamp);',
        '  float beachFeather = uHasDepthTex > 0.5 && terrainShore > 0.5 ? smoothstep(0.0, 0.075, waterDepth + shoreFactor * 0.03) : 1.0;',
        '  float baseAlpha = clamp(mix(uOpacity * 0.72, 0.95, depthCurve * 0.65) + foamClamp * 0.22, 0.35, 0.96);',
        '  gl_FragColor = vec4(finalCol, baseAlpha * beachFeather);',
        '}'
      ].join('\\n')
    });
    return { mesh: new THREE.Mesh(geo, mat), uniforms: uniforms };
  }

${buildHtml5VegetationRuntimeScript()}

  // ---- Trimesh Exacto (Arches, Túneles, CSG, GLB) ----
  function extractTrimeshFromGeom(geom, mat4) {
    var posAttr = geom.getAttribute('position');
    if (!posAttr) return null;
    var index = geom.getIndex();
    var verts = [];
    var b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    var vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    function pushV(v) {
      verts.push(v.x, v.y, v.z);
      if (v.x < b.minX) b.minX = v.x; if (v.y < b.minY) b.minY = v.y; if (v.z < b.minZ) b.minZ = v.z;
      if (v.x > b.maxX) b.maxX = v.x; if (v.y > b.maxY) b.maxY = v.y; if (v.z > b.maxZ) b.maxZ = v.z;
    }
    if (index) {
      var arr = index.array;
      for (var i = 0; i + 2 < arr.length; i += 3) {
        vA.fromBufferAttribute(posAttr, arr[i]).applyMatrix4(mat4);
        vB.fromBufferAttribute(posAttr, arr[i + 1]).applyMatrix4(mat4);
        vC.fromBufferAttribute(posAttr, arr[i + 2]).applyMatrix4(mat4);
        pushV(vA); pushV(vB); pushV(vC);
      }
    } else {
      for (var j = 0; j + 2 < posAttr.count; j += 3) {
        vA.fromBufferAttribute(posAttr, j).applyMatrix4(mat4);
        vB.fromBufferAttribute(posAttr, j + 1).applyMatrix4(mat4);
        vC.fromBufferAttribute(posAttr, j + 2).applyMatrix4(mat4);
        pushV(vA); pushV(vB); pushV(vC);
      }
    }
    if (verts.length < 9) return null;
    return { triangles: new Float32Array(verts), minX: b.minX, minY: b.minY, minZ: b.minZ, maxX: b.maxX, maxY: b.maxY, maxZ: b.maxZ };
  }

  function buildWorldTrimeshForObject(obj) {
    var m3 = obj.source.mesh3d;
    if (!m3) return null;
    var geom = buildModularGeometry(m3);
    var t3 = obj.t3;
    var m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(t3.x, t3.y, t3.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(t3.rx * DEG2RAD, t3.ry * DEG2RAD, t3.rz * DEG2RAD, 'XYZ')),
      new THREE.Vector3(Math.max(1e-4, Math.abs(t3.sx)), Math.max(1e-4, Math.abs(t3.sy)), Math.max(1e-4, Math.abs(t3.sz)))
    );
    var res = extractTrimeshFromGeom(geom, m4);
    geom.dispose();
    return res;
  }

  function extractTrimeshFromObject3D(root) {
    root.updateMatrixWorld(true);
    var verts = [];
    var b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    root.traverse(function (ch) {
      if (ch.isMesh && ch.geometry) {
        var sub = extractTrimeshFromGeom(ch.geometry, ch.matrixWorld);
        if (sub) {
          for (var i = 0; i < sub.triangles.length; i++) verts.push(sub.triangles[i]);
          if (sub.minX < b.minX) b.minX = sub.minX; if (sub.minY < b.minY) b.minY = sub.minY; if (sub.minZ < b.minZ) b.minZ = sub.minZ;
          if (sub.maxX > b.maxX) b.maxX = sub.maxX; if (sub.maxY > b.maxY) b.maxY = sub.maxY; if (sub.maxZ > b.maxZ) b.maxZ = sub.maxZ;
        }
      }
    });
    if (verts.length < 9) return null;
    return { triangles: new Float32Array(verts), minX: b.minX, minY: b.minY, minZ: b.minZ, maxX: b.maxX, maxY: b.maxY, maxZ: b.maxZ };
  }

  var _triClosest = { x: 0, y: 0, z: 0 };
  function closestPointOnTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
    var abx = bx - ax, aby = by - ay, abz = bz - az;
    var acx = cx - ax, acy = cy - ay, acz = cz - az;
    var apx = px - ax, apy = py - ay, apz = pz - az;
    var d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) { out.x = ax; out.y = ay; out.z = az; return; }
    var bpx = px - bx, bpy = py - by, bpz = pz - bz;
    var d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { out.x = bx; out.y = by; out.z = bz; return; }
    var vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { var v = d1 / (d1 - d3 || 1e-8); out.x = ax + v * abx; out.y = ay + v * aby; out.z = az + v * abz; return; }
    var cpx = px - cx, cpy = py - cy, cpz = pz - cz;
    var d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) { out.x = cx; out.y = cy; out.z = cz; return; }
    var vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { var w = d2 / (d2 - d6 || 1e-8); out.x = ax + w * acx; out.y = ay + w * acy; out.z = az + w * acz; return; }
    var va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      var w2 = (d4 - d3) / ((d4 - d3) + (d5 - d6) || 1e-8);
      out.x = bx + w2 * (cx - bx); out.y = by + w2 * (cy - by); out.z = bz + w2 * (cz - bz); return;
    }
    var denom = 1 / (va + vb + vc || 1e-8), v3 = vb * denom, w3 = vc * denom;
    out.x = ax + abx * v3 + acx * w3; out.y = ay + aby * v3 + acy * w3; out.z = az + abz * v3 + acz * w3;
  }

  function resolveBodyVsTrimesh(cx, cy, cz, hx, hy, hz, tm) {
    var r = Math.max(0.04, Math.min(hx, hz));
    if (cx + hx < tm.minX || cx - hx > tm.maxX || cy + hy < tm.minY || cy - hy > tm.maxY || cz + hz < tm.minZ || cz - hz > tm.maxZ) {
      return { dx: 0, dy: 0, dz: 0, wallNx: 0, wallNz: 0, collided: false, hitFloor: false, hitCeiling: false, hitWall: false };
    }
    var capOff = Math.max(0, hy - r);
    var offs = capOff > 0.02 ? [-capOff, 0, capOff] : [0];
    var tris = tm.triangles, rSq = r * r;
    var curX = cx, curY = cy, curZ = cz;
    var maxStepUp = Math.min(0.45, hy * 0.75);
    var steppedUp = false;
    var collided = false, hitFloor = false, hitCeiling = false, hitWall = false;
    var accWNx = 0, accWNz = 0;
    for (var pass = 0; pass < 3; pass++) {
      for (var sIdx = 0; sIdx < offs.length; sIdx++) {
        var sy = curY + offs[sIdx];
        var isBottomSphere = sIdx === 0;
        for (var i = 0; i < tris.length; i += 9) {
          var ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
          var bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5];
          var tx = tris[i + 6], ty = tris[i + 7], tz = tris[i + 8];
          var minTx = ax < bx ? (ax < tx ? ax : tx) : bx < tx ? bx : tx;
          var maxTx = ax > bx ? (ax > tx ? ax : tx) : bx > tx ? bx : tx;
          if (curX + r < minTx || curX - r > maxTx) continue;
          var minTy = ay < by ? (ay < ty ? ay : ty) : by < ty ? by : ty;
          var maxTy = ay > by ? (ay > ty ? ay : ty) : by > ty ? by : ty;
          if (sy + r < minTy || sy - r > maxTy) continue;
          var minTz = az < bz ? (az < tz ? az : tz) : bz < tz ? bz : tz;
          var maxTz = az > bz ? (az > tz ? az : tz) : bz > tz ? bz : tz;
          if (curZ + r < minTz || curZ - r > maxTz) continue;
          closestPointOnTri(curX, sy, curZ, ax, ay, az, bx, by, bz, tx, ty, tz, _triClosest);
          var vx = curX - _triClosest.x, vy = sy - _triClosest.y, vz = curZ - _triClosest.z;
          var distSq = vx * vx + vy * vy + vz * vz;
          if (distSq < rSq) {
            var dist = Math.sqrt(distSq), nx = 0, ny = 1, nz = 0;
            if (dist > 1e-5) { nx = vx / dist; ny = vy / dist; nz = vz / dist; }
            else {
              var e1x = bx - ax, e1y = by - ay, e1z = bz - az;
              var e2x = tx - ax, e2y = ty - ay, e2z = tz - az;
              var crx = e1y * e2z - e1z * e2y, cry = e1z * e2x - e1x * e2z, crz = e1x * e2y - e1y * e2x;
              var cl = Math.hypot(crx, cry, crz);
              if (cl > 1e-6) { nx = crx / cl; ny = cry / cl; nz = crz / cl; }
            }
            var bottomY = curY - hy;
            var triTopH = maxTy - bottomY;
            if (isBottomSphere && ny < 0.45 && ny > -0.2 && triTopH > 0.01 && triTopH <= maxStepUp && (maxTy - minTy) <= maxStepUp + 0.12 && !steppedUp) {
              curY += triTopH + 0.015;
              collided = true;
              hitFloor = true;
              steppedUp = true;
              continue;
            }
            var pen = r - dist;
            curX += nx * pen; curY += ny * pen; curZ += nz * pen;
            collided = true;
            if (ny > 0.55) hitFloor = true;
            else if (ny < -0.55) hitCeiling = true;
            else { hitWall = true; accWNx += nx * pen; accWNz += nz * pen; }
          }
        }
      }
    }
    var wLen = Math.hypot(accWNx, accWNz);
    return { dx: curX - cx, dy: curY - cy, dz: curZ - cz, wallNx: wLen > 1e-5 ? accWNx / wLen : 0, wallNz: wLen > 1e-5 ? accWNz / wLen : 0, collided: collided, hitFloor: hitFloor, hitCeiling: hitCeiling, hitWall: hitWall };
  }

  function resolveBodyVsOBB3D(cx, cy, cz, hx, hy, hz, bcx, bcy, bcz, bhx, bhy, bhz, rxD, ryD, rzD, bodyShape) {
    var maxD = Math.hypot(bhx, bhy, bhz) + Math.hypot(hx, hy, hz) + 0.05;
    if ((cx - bcx) * (cx - bcx) + (cy - bcy) * (cy - bcy) + (cz - bcz) * (cz - bcz) > maxD * maxD) {
      return { dx: 0, dy: 0, dz: 0, wallNx: 0, wallNz: 0, collided: false, hitFloor: false, hitCeiling: false, hitWall: false };
    }
    var rx = (rxD || 0) * DEG2RAD, ry = (ryD || 0) * DEG2RAD, rz = (rzD || 0) * DEG2RAD;
    var cX = Math.cos(rx), sX = Math.sin(rx), cY = Math.cos(ry), sY = Math.sin(ry), cZ = Math.cos(rz), sZ = Math.sin(rz);
    var m00 = cY * cZ, m01 = -cY * sZ, m02 = sY;
    var m10 = cX * sZ + sX * sY * cZ, m11 = cX * cZ - sX * sY * sZ, m12 = -sX * cY;
    var m20 = sX * sZ - cX * sY * cZ, m21 = sX * cZ + cX * sY * sZ, m22 = cX * cY;
    if (bodyShape === 'box') {
      var uxX = m00, uxY = m10, uxZ = m20;
      var uyX = m01, uyY = m11, uyZ = m21;
      var uzX = m02, uzY = m12, uzZ = m22;
      var relX = cx - bcx, relY = cy - bcy, relZ = cz - bcz;
      var bestPen = Infinity, bestNx = 0, bestNy = 0, bestNz = 0;
      function testSatAxis(ax, ay, az, isEdge) {
        var lSq = ax * ax + ay * ay + az * az;
        if (lSq < 1e-8) return true;
        var inv = 1 / Math.sqrt(lSq);
        var nx = ax * inv, ny = ay * inv, nz = az * inv;
        var rA = hx * Math.abs(nx) + hy * Math.abs(ny) + hz * Math.abs(nz);
        var dU = nx * uxX + ny * uxY + nz * uxZ;
        var dV = nx * uyX + ny * uyY + nz * uyZ;
        var dW = nx * uzX + ny * uzY + nz * uzZ;
        var rB = bhx * Math.abs(dU) + bhy * Math.abs(dV) + bhz * Math.abs(dW);
        var dist = relX * nx + relY * ny + relZ * nz;
        var pen = rA + rB - Math.abs(dist);
        if (pen <= 0) return false;
        if ((isEdge ? pen * 1.02 : pen) < bestPen) {
          bestPen = pen;
          var sg = dist < 0 ? -1 : 1;
          bestNx = nx * sg; bestNy = ny * sg; bestNz = nz * sg;
        }
        return true;
      }
      if (!testSatAxis(1, 0, 0, false) || !testSatAxis(0, 1, 0, false) || !testSatAxis(0, 0, 1, false) ||
          !testSatAxis(uxX, uxY, uxZ, false) || !testSatAxis(uyX, uyY, uyZ, false) || !testSatAxis(uzX, uzY, uzZ, false)) {
        return { dx: 0, dy: 0, dz: 0, wallNx: 0, wallNz: 0, collided: false, hitFloor: false, hitCeiling: false, hitWall: false };
      }
      var oAxes = [[uxX, uxY, uxZ], [uyX, uyY, uyZ], [uzX, uzY, uzZ]];
      for (var aj = 0; aj < 3; aj++) {
        var oAx = oAxes[aj];
        if (!testSatAxis(0, -oAx[2], oAx[1], true) || !testSatAxis(oAx[2], 0, -oAx[0], true) || !testSatAxis(-oAx[1], oAx[0], 0, true)) {
          return { dx: 0, dy: 0, dz: 0, wallNx: 0, wallNz: 0, collided: false, hitFloor: false, hitCeiling: false, hitWall: false };
        }
      }
      if (!Number.isFinite(bestPen) || bestPen <= 0) {
        return { dx: 0, dy: 0, dz: 0, wallNx: 0, wallNz: 0, collided: false, hitFloor: false, hitCeiling: false, hitWall: false };
      }
      var satFloor = bestNy > 0.55, satCeil = bestNy < -0.55, satWall = !satFloor && !satCeil;
      var satWLen = Math.hypot(bestNx, bestNz);
      return {
        dx: bestNx * bestPen, dy: bestNy * bestPen, dz: bestNz * bestPen,
        wallNx: satWall && satWLen > 1e-5 ? bestNx / satWLen : 0,
        wallNz: satWall && satWLen > 1e-5 ? bestNz / satWLen : 0,
        collided: true, hitFloor: satFloor, hitCeiling: satCeil, hitWall: satWall
      };
    }
    var r = bodyShape === 'sphere' ? Math.max(0.04, Math.max(hx, hy, hz)) : Math.max(0.04, Math.min(hx, hz));
    var capOff = bodyShape === 'sphere' ? 0 : Math.max(0, hy - r);
    var offs = capOff > 0.02 ? [-capOff, 0, capOff] : [0], rSq = r * r;
    var obbWorldTopY = bcy + Math.abs(m10) * bhx + Math.abs(m11) * bhy + Math.abs(m12) * bhz;
    var curX = cx, curY = cy, curZ = cz, collided = false, hitFloor = false, hitCeiling = false, hitWall = false, accWNx = 0, accWNz = 0;
    for (var pass = 0; pass < 2; pass++) {
      for (var sIdx = 0; sIdx < offs.length; sIdx++) {
        var wx = curX - bcx, wy = curY + offs[sIdx] - bcy, wz = curZ - bcz;
        var lx = m00 * wx + m10 * wy + m20 * wz, ly = m01 * wx + m11 * wy + m21 * wz, lz = m02 * wx + m12 * wy + m22 * wz;
        var clX = Math.max(-bhx, Math.min(bhx, lx)), clY = Math.max(-bhy, Math.min(bhy, ly)), clZ = Math.max(-bhz, Math.min(bhz, lz));
        var dlx = lx - clX, dly = ly - clY, dlz = lz - clZ, dSq = dlx * dlx + dly * dly + dlz * dlz;
        if (dSq >= rSq) continue;
        var lnx = 0, lny = 0, lnz = 0, pen = 0;
        if (dSq > 1e-8) {
          var d = Math.sqrt(dSq); lnx = dlx / d; lny = dly / d; lnz = dlz / d; pen = r - d;
        } else {
          var mf = bhx - lx; lnx = 1;
          if (bhx + lx < mf) { mf = bhx + lx; lnx = -1; lny = 0; lnz = 0; }
          if (bhy - ly < mf) { mf = bhy - ly; lnx = 0; lny = 1; lnz = 0; }
          if (bhy + ly < mf) { mf = bhy + ly; lnx = 0; lny = -1; lnz = 0; }
          if (bhz - lz < mf) { mf = bhz - lz; lnx = 0; lny = 0; lnz = 1; }
          if (bhz + lz < mf) { mf = bhz + lz; lnx = 0; lny = 0; lnz = -1; }
          pen = mf + r;
        }
        var wnx = m00 * lnx + m01 * lny + m02 * lnz, wny = m10 * lnx + m11 * lny + m12 * lnz, wnz = m20 * lnx + m21 * lny + m22 * lnz;
        var feetY = curY - hy;
        if (Math.abs(rxD || 0) < 3 && Math.abs(rzD || 0) < 3 && obbWorldTopY - feetY > 0.45 && wny > 0.25 && (sIdx > 0 || wny < 0.92)) {
          var hLen = Math.hypot(wnx, wnz);
          if (hLen > 1e-4) {
            wnx /= hLen; wnz /= hLen; wny = 0;
            pen = Math.min(pen / Math.max(0.25, hLen), r * 0.95);
          }
        }
        curX += wnx * pen; curY += wny * pen; curZ += wnz * pen; collided = true;
        if (wny > 0.55) hitFloor = true; else if (wny < -0.55) hitCeiling = true; else { hitWall = true; accWNx += wnx * pen; accWNz += wnz * pen; }
      }
    }
    var wLen = Math.hypot(accWNx, accWNz);
    return { dx: curX - cx, dy: curY - cy, dz: curZ - cz, wallNx: wLen > 1e-5 ? accWNx / wLen : 0, wallNz: wLen > 1e-5 ? accWNz / wLen : 0, collided: collided, hitFloor: hitFloor, hitCeiling: hitCeiling, hitWall: hitWall };
  }

  function getColliderOffset3D(t3, off) {
    if (!off || (!off.x && !off.y && !off.z)) return { x: 0, y: 0, z: 0 };
    var rx = (t3.rx || 0) * DEG2RAD, ry = (t3.ry || 0) * DEG2RAD, rz = (t3.rz || 0) * DEG2RAD;
    if (!rx && !ry && !rz) return { x: off.x || 0, y: off.y || 0, z: off.z || 0 };
    var cX = Math.cos(rx), sX = Math.sin(rx), cY = Math.cos(ry), sY = Math.sin(ry), cZ = Math.cos(rz), sZ = Math.sin(rz);
    var ox = off.x || 0, oy = off.y || 0, oz = off.z || 0;
    return {
      x: cY * cZ * ox - cY * sZ * oy + sY * oz,
      y: (cX * sZ + sX * sY * cZ) * ox + (cX * cZ - sX * sY * sZ) * oy - sX * cY * oz,
      z: (sX * sZ - cX * sY * cZ) * ox + (sX * cZ + cX * sY * sZ) * oy + cX * cY * oz
    };
  }

  function getDynamicHalfExtents3D(o) {
    var p3 = o.source && o.source.physics3d;
    if (p3 && p3.shape === 'sphere' && typeof p3.radius === 'number' && p3.radius > 0) {
      var r = Math.max(0.1, p3.radius);
      return { x: r, y: r, z: r };
    }
    if (p3 && p3.halfExtents) return p3.halfExtents;
    return {
      x: Math.max(0.2, Math.abs(o.t3.sx || 1) * 0.5),
      y: Math.max(0.1, Math.abs(o.t3.sy || 1) * 0.5),
      z: Math.max(0.2, Math.abs(o.t3.sz || 1) * 0.5)
    };
  }

  function isDynamicSphereBody3D(o) {
    var pShp = o.source && o.source.physics3d && o.source.physics3d.shape;
    if (pShp === 'sphere') return true;
    if (pShp === 'box' || pShp === 'capsule' || pShp === 'mesh_exact') return false;
    return Boolean(o.source && o.source.mesh3d && o.source.mesh3d.shape === 'sphere');
  }

  function isControlledActorBody3D(o, primaryPlayerId, mountedVehicleId) {
    if (o.id === primaryPlayerId || o.id === mountedVehicleId) return true;
    if (o.source && o.source.vehicle && o.source.vehicle.enabled) return true;
    if (o.source && o.source.aiAgent && o.source.aiAgent.enabled && o.source.aiAgent.mode !== 'idle') return true;
    return ((o.source && o.source.components) || []).some(function (c) {
      return c.enabled && (
        c.type === 'player_3d' || c.type === 'player_platformer' || c.type === 'player_topdown' ||
        c.type === 'movement.platformer_pro' || c.type === 'movement.topdown_8dir' ||
        c.type === 'chase_player' || c.type === 'ai.enemy_chaser'
      );
    });
  }

  function detectDynamicPairContact3D(a, b, heA, heB) {
    var offA = getColliderOffset3D(a.t3, a.source && a.source.physics3d && a.source.physics3d.offset);
    var offB = getColliderOffset3D(b.t3, b.source && b.source.physics3d && b.source.physics3d.offset);
    var ax = a.t3.x + offA.x, ay = a.t3.y + offA.y, az = a.t3.z + offA.z;
    var bx = b.t3.x + offB.x, by = b.t3.y + offB.y, bz = b.t3.z + offB.z;
    var sphA = isDynamicSphereBody3D(a), sphB = isDynamicSphereBody3D(b);

    if (sphA && sphB) {
      var rA = Math.max(0.1, heA.x), rB = Math.max(0.1, heB.x);
      var dx = bx - ax, dy = by - ay, dz = bz - az;
      var d2 = dx * dx + dy * dy + dz * dz, rSum = rA + rB;
      if (d2 >= rSum * rSum) return null;
      var d = Math.sqrt(d2);
      return d > 1e-5 ? { nx: dx / d, ny: dy / d, nz: dz / d, depth: rSum - d } : { nx: 1, ny: 0, nz: 0, depth: rSum };
    }
    if (sphA && !sphB) {
      var r1 = Math.max(0.1, heA.x);
      var qx1 = Math.max(bx - heB.x, Math.min(bx + heB.x, ax));
      var qy1 = Math.max(by - heB.y, Math.min(by + heB.y, ay));
      var qz1 = Math.max(bz - heB.z, Math.min(bz + heB.z, az));
      var dx1 = qx1 - ax, dy1 = qy1 - ay, dz1 = qz1 - az, d21 = dx1 * dx1 + dy1 * dy1 + dz1 * dz1;
      if (d21 > 1e-8) {
        if (d21 >= r1 * r1) return null;
        var d1 = Math.sqrt(d21);
        return { nx: dx1 / d1, ny: dy1 / d1, nz: dz1 / d1, depth: r1 - d1 };
      }
      var px1 = heB.x + r1 - Math.abs(bx - ax), py1 = heB.y + r1 - Math.abs(by - ay), pz1 = heB.z + r1 - Math.abs(bz - az);
      if (px1 <= py1 && px1 <= pz1) return { nx: bx >= ax ? 1 : -1, ny: 0, nz: 0, depth: px1 };
      if (py1 <= pz1) return { nx: 0, ny: by >= ay ? 1 : -1, nz: 0, depth: py1 };
      return { nx: 0, ny: 0, nz: bz >= az ? 1 : -1, depth: pz1 };
    }
    if (!sphA && sphB) {
      var r2 = Math.max(0.1, heB.x);
      var qx2 = Math.max(ax - heA.x, Math.min(ax + heA.x, bx));
      var qy2 = Math.max(ay - heA.y, Math.min(ay + heA.y, by));
      var qz2 = Math.max(az - heA.z, Math.min(az + heA.z, bz));
      var dx2 = bx - qx2, dy2 = by - qy2, dz2 = bz - qz2, d22 = dx2 * dx2 + dy2 * dy2 + dz2 * dz2;
      if (d22 > 1e-8) {
        if (d22 >= r2 * r2) return null;
        var d2v = Math.sqrt(d22);
        return { nx: dx2 / d2v, ny: dy2 / d2v, nz: dz2 / d2v, depth: r2 - d2v };
      }
      var px2 = heA.x + r2 - Math.abs(bx - ax), py2 = heA.y + r2 - Math.abs(by - ay), pz2 = heA.z + r2 - Math.abs(bz - az);
      if (px2 <= py2 && px2 <= pz2) return { nx: bx >= ax ? 1 : -1, ny: 0, nz: 0, depth: px2 };
      if (py2 <= pz2) return { nx: 0, ny: by >= ay ? 1 : -1, nz: 0, depth: py2 };
      return { nx: 0, ny: 0, nz: bz >= az ? 1 : -1, depth: pz2 };
    }
    var ox = heA.x + heB.x - Math.abs(bx - ax);
    var oy = heA.y + heB.y - Math.abs(by - ay);
    var oz = heA.z + heB.z - Math.abs(bz - az);
    if (ox <= 0 || oy <= 0 || oz <= 0) return null;
    if (ox <= oy && ox <= oz) return { nx: bx >= ax ? 1 : -1, ny: 0, nz: 0, depth: ox };
    if (oy <= oz) return { nx: 0, ny: by >= ay ? 1 : -1, nz: 0, depth: oy };
    return { nx: 0, ny: 0, nz: bz >= az ? 1 : -1, depth: oz };
  }

  function sortDynamicBodiesBottomUp3D(bodies) {
    return bodies.sort(function (a, b) {
      var ba = a.t3.y - getDynamicHalfExtents3D(a).y;
      var bb = b.t3.y - getDynamicHalfExtents3D(b).y;
      return ba - bb;
    });
  }

  function resolveDynamicPair3D(a, b, primaryPlayerId, mountedVehicleId, applyImpulse) {
    var heA = getDynamicHalfExtents3D(a), heB = getDynamicHalfExtents3D(b);
    var contact = detectDynamicPairContact3D(a, b, heA, heB);
    if (!contact) return false;
    if ((a.source.physics3d && a.source.physics3d.isTrigger) || (b.source.physics3d && b.source.physics3d.isTrigger)) return true;

    var nx = contact.nx, ny = contact.ny, nz = contact.nz, depth = contact.depth;
    var ctrlA = isControlledActorBody3D(a, primaryPlayerId, mountedVehicleId);
    var ctrlB = isControlledActorBody3D(b, primaryPlayerId, mountedVehicleId);
    var rawMassA = Math.max(0.1, Number((a.source.physics3d && a.source.physics3d.mass) !== undefined ? a.source.physics3d.mass : 1));
    var rawMassB = Math.max(0.1, Number((b.source.physics3d && b.source.physics3d.mass) !== undefined ? b.source.physics3d.mass : 1));
    var effMassA = ctrlA && !ctrlB ? Math.max(rawMassA, 1.5) : rawMassA;
    var effMassB = ctrlB && !ctrlA ? Math.max(rawMassB, 1.5) : rawMassB;
    var invA = 1 / effMassA, invB = 1 / effMassB, invSum = invA + invB;
    var wA = invA / invSum, wB = invB / invSum;
    if (ny > 0.65 && a.isGrounded && !ctrlA && !ctrlB) { wA = 0.08; wB = 0.92; }
    else if (ny < -0.65 && b.isGrounded && !ctrlB && !ctrlA) { wB = 0.08; wA = 0.92; }
    var sep = Math.max(0, depth * 0.98);

    a.t3.x -= nx * sep * wA; a.t3.y -= ny * sep * wA; a.t3.z -= nz * sep * wA;
    b.t3.x += nx * sep * wB; b.t3.y += ny * sep * wB; b.t3.z += nz * sep * wB;
    var isStackBonA = ny > 0.6, isStackAonB = ny < -0.6;
    if (isStackAonB && a.vy <= Math.max(0.25, b.vy + 0.25)) {
      a.isGrounded = true; if (a.vy < b.vy) a.vy = b.vy;
    } else if (isStackBonA && b.vy <= Math.max(0.25, a.vy + 0.25)) {
      b.isGrounded = true; if (b.vy < a.vy) b.vy = a.vy;
    }

    if (applyImpulse) {
      var rvx = b.vx - a.vx, rvy = b.vy - a.vy, rvz = b.vz - a.vz;
      var velN = rvx * nx + rvy * ny + rvz * nz;
      if (velN < 0) {
        var rA = Math.max(0, Math.min(0.95, Number((a.source.physics3d && a.source.physics3d.restitution) !== undefined ? a.source.physics3d.restitution : 0.1)));
        var rB = Math.max(0, Math.min(0.95, Number((b.source.physics3d && b.source.physics3d.restitution) !== undefined ? b.source.physics3d.restitution : 0.1)));
        var isRestV = Math.abs(velN) < 1.15 && Math.abs(ny) > 0.6;
        var e = isRestV ? 0 : Math.max(0.15, Math.max(rA, rB));
        var j = (-(1 + e) * velN) / invSum;
        a.vx -= nx * j * invA; a.vy -= ny * j * invA; a.vz -= nz * j * invA;
        b.vx += nx * j * invB; b.vy += ny * j * invB; b.vz += nz * j * invB;
      }
      var fricS = Math.max(0.1, Math.min(1, Math.min(Number((a.source.physics3d && a.source.physics3d.friction) !== undefined ? a.source.physics3d.friction : 0.6), Number((b.source.physics3d && b.source.physics3d.friction) !== undefined ? b.source.physics3d.friction : 0.6))));
      if (isStackBonA && !ctrlB) {
        if (Math.hypot(a.vx, a.vz) > 0.05) { var cB = Math.max(0.05, Math.min(0.5, fricS * 0.45)); b.vx += (a.vx - b.vx) * cB; b.vz += (a.vz - b.vz) * cB; }
        var dxBA = b.t3.x - a.t3.x, dzBA = b.t3.z - a.t3.z;
        if (Math.abs(dxBA) > heA.x * 0.72) b.vx += Math.sign(dxBA) * Math.min(2.2, ((Math.abs(dxBA) - heA.x * 0.72) / Math.max(0.15, heB.x)) * 1.45);
        if (Math.abs(dzBA) > heA.z * 0.72) b.vz += Math.sign(dzBA) * Math.min(2.2, ((Math.abs(dzBA) - heA.z * 0.72) / Math.max(0.15, heB.z)) * 1.45);
      } else if (isStackAonB && !ctrlA) {
        if (Math.hypot(b.vx, b.vz) > 0.05) { var cA = Math.max(0.05, Math.min(0.5, fricS * 0.45)); a.vx += (b.vx - a.vx) * cA; a.vz += (b.vz - a.vz) * cA; }
        var dxAB = a.t3.x - b.t3.x, dzAB = a.t3.z - b.t3.z;
        if (Math.abs(dxAB) > heB.x * 0.72) a.vx += Math.sign(dxAB) * Math.min(2.2, ((Math.abs(dxAB) - heB.x * 0.72) / Math.max(0.15, heA.x)) * 1.45);
        if (Math.abs(dzAB) > heB.z * 0.72) a.vz += Math.sign(dzAB) * Math.min(2.2, ((Math.abs(dzAB) - heB.z * 0.72) / Math.max(0.15, heA.z)) * 1.45);
      }
      if (Math.abs(ny) < 0.6) {
        if (ctrlA && !ctrlB && Math.hypot(a.vx, a.vz) > 0.2) {
          b.vx += a.vx * 0.22 * wB; b.vz += a.vz * 0.22 * wB;
        } else if (ctrlB && !ctrlA && Math.hypot(b.vx, b.vz) > 0.2) {
          a.vx += b.vx * 0.22 * wA; a.vz += b.vz * 0.22 * wA;
        }
      }
    }
    return true;
  }

  function applyDynamicRollingAndDamping3D(body, dt, primaryPlayerId, mountedVehicleId) {
    if (isControlledActorBody3D(body, primaryPlayerId, mountedVehicleId)) return;
    var isSph = isDynamicSphereBody3D(body);
    var fric = Math.max(0.02, Math.min(1, Number((body.source.physics3d && body.source.physics3d.friction) !== undefined ? body.source.physics3d.friction : 0.6)));
    if (body.isGrounded) {
      var dampRate = isSph ? 0.65 + fric * 1.45 : 4.2 + fric * 6.5;
      var fac = Math.max(0, 1 - dampRate * dt);
      body.vx *= fac; body.vz *= fac;
      if (Math.hypot(body.vx, body.vz) < 0.025) { body.vx = 0; body.vz = 0; }
    }
    if (isSph) {
      var heS = getDynamicHalfExtents3D(body);
      var radS = Math.max(0.12, heS.x);
      var r2d = 180 / Math.PI;
      body.t3.rx = (body.t3.rx + ((body.vz * dt) / radS) * r2d) % 360;
      body.t3.rz = (body.t3.rz - ((body.vx * dt) / radS) * r2d) % 360;
    }
  }

  // ---- Verlet Soft-Body (Tela / Soga / Cadena sobre malla real) ----
  function normalizeSoftBodyKind3D(kind) {
    if (kind === 'cloth' || kind === 'gel') return 'cloth';
    if (kind === 'chain') return 'chain';
    return 'rope';
  }
  function resolveSoftBodyAxes3D(kind, deformAxis, bounds) {
    var sx = bounds ? Math.max(0.01, bounds.maxX - bounds.minX) : 4;
    var sy = bounds ? Math.max(0.01, bounds.maxY - bounds.minY) : 3;
    var sz = bounds ? Math.max(0.01, bounds.maxZ - bounds.minZ) : 0.05;
    var dims = [{ axis: 'x', size: sx }, { axis: 'y', size: sy }, { axis: 'z', size: sz }];
    dims.sort(function (a, b) { return b.size - a.size; });
    var primary = (deformAxis === 'x' || deformAxis === 'y' || deformAxis === 'z') ? deformAxis : dims[0].axis;
    var clothU = dims[0].axis, clothV = dims[1].axis, clothN = dims[2].axis;
    if (kind === 'cloth') {
      if (deformAxis === 'x') { clothU = 'x'; clothV = sy >= sz ? 'y' : 'z'; }
      else if (deformAxis === 'y') { clothU = sx >= sz ? 'x' : 'z'; clothV = 'y'; }
      else if (deformAxis === 'z') { clothU = sx >= sy ? 'x' : 'y'; clothV = 'z'; }
      clothN = (['x', 'y', 'z'].find(function (a) { return a !== clothU && a !== clothV; })) || 'z';
    }
    return { primaryAxis: primary, clothU: clothU, clothV: clothV, clothN: clothN };
  }
  function createSoftBodySimulation(cfg, ox, oy, oz, localBounds) {
    var normKind = normalizeSoftBodyKind3D(cfg.kind);
    var subDivs = Math.max(3, Math.min(24, Math.round(cfg.subdivisions !== undefined ? cfg.subdivisions : (cfg.segments || 10))));
    var totalLen = Math.max(0.6, cfg.length || 4);
    var damping = Math.max(0.85, Math.min(0.999, cfg.damping || 0.97));
    var gravity = cfg.gravity !== undefined ? cfg.gravity : -18;
    var stiffness = Math.max(0.1, Math.min(1, cfg.stiffness || 0.9));
    var cols = Math.max(4, Math.min(24, Math.round(cfg.subdivisions !== undefined ? subDivs : (cfg.cols !== undefined ? cfg.cols : subDivs))));
    var rows = Math.max(3, Math.min(24, Math.round(cfg.subdivisions !== undefined ? Math.max(4, Math.round(subDivs * 0.85)) : (cfg.rows !== undefined ? cfg.rows : Math.max(5, Math.round(subDivs * 0.8))))));
    var windStrength = Number(cfg.windStrength !== undefined ? cfg.windStrength : 8);
    var windDirDeg = Number(cfg.windDirDeg !== undefined ? cfg.windDirDeg : 25);
    var useDynamicSkeleton = Boolean(cfg.useDynamicSkeleton);
    var axes = resolveSoftBodyAxes3D(normKind, cfg.deformAxis || 'auto', localBounds);
    var anchorPreset = cfg.anchorPreset || (normKind === 'cloth'
      ? (cfg.anchorEnd && !cfg.anchorStart ? 'left_edge' : cfg.anchorStart && cfg.anchorEnd ? 'four_corners' : 'top_edge')
      : (cfg.anchorStart && cfg.anchorEnd ? 'both' : cfg.anchorEnd ? 'end' : 'start'));
    var customAnchors = Array.isArray(cfg.customAnchors) ? cfg.customAnchors : [];
    var nodes = [], constraints = [], clothIndices = [], restOffsets = [];
    if (normKind === 'cloth') {
      var minU = localBounds ? (axes.clothU === 'x' ? localBounds.minX : axes.clothU === 'y' ? localBounds.minY : localBounds.minZ) : -totalLen * 0.5;
      var maxU = localBounds ? (axes.clothU === 'x' ? localBounds.maxX : axes.clothU === 'y' ? localBounds.maxY : localBounds.maxZ) : totalLen * 0.5;
      var cHeightFallback = Math.max(0.8, totalLen * ((rows - 1) / Math.max(1, cols - 1)) * 0.88);
      var minV = localBounds ? (axes.clothV === 'x' ? localBounds.minX : axes.clothV === 'y' ? localBounds.minY : localBounds.minZ) : -cHeightFallback;
      var maxV = localBounds ? (axes.clothV === 'x' ? localBounds.maxX : axes.clothV === 'y' ? localBounds.maxY : localBounds.maxZ) : 0;
      var midN = localBounds ? 0.5 * ((axes.clothN === 'x' ? localBounds.minX + localBounds.maxX : axes.clothN === 'y' ? localBounds.minY + localBounds.maxY : localBounds.minZ + localBounds.maxZ)) : 0;
      for (var cr = 0; cr < rows; cr++) {
        var vf = rows > 1 ? cr / (rows - 1) : 0;
        var valV = maxV - vf * (maxV - minV);
        for (var cc = 0; cc < cols; cc++) {
          var uf = cols > 1 ? cc / (cols - 1) : 0;
          var valU = minU + uf * (maxU - minU);
          var cdx = axes.clothU === 'x' ? valU : axes.clothV === 'x' ? valV : midN;
          var cdy = axes.clothU === 'y' ? valU : axes.clothV === 'y' ? valV : midN;
          var cdz = axes.clothU === 'z' ? valU : axes.clothV === 'z' ? valV : midN;
          var cpin = false;
          if (anchorPreset === 'top_edge') cpin = cr === 0;
          else if (anchorPreset === 'left_edge') cpin = cc === 0;
          else if (anchorPreset === 'top_corners') cpin = cr === 0 && (cc === 0 || cc === cols - 1);
          else if (anchorPreset === 'four_corners') cpin = (cr === 0 || cr === rows - 1) && (cc === 0 || cc === cols - 1);
          else if (anchorPreset === 'center') cpin = Math.abs(uf - 0.5) <= 0.12 && Math.abs(vf - 0.5) <= 0.14;
          else if (anchorPreset === 'both') cpin = cc === 0 || cc === cols - 1;
          else if (anchorPreset === 'end') cpin = cc === cols - 1;
          else if (anchorPreset === 'custom' && customAnchors.length > 0) {
            for (var ai = 0; ai < customAnchors.length; ai++) {
              if (Math.hypot(uf - customAnchors[ai].u, vf - customAnchors[ai].v) <= 0.14) { cpin = true; break; }
            }
          } else { cpin = cr === 0; }
          var cwx = ox + cdx, cwy = oy + cdy, cwz = oz + cdz;
          nodes.push({ x: cwx, y: cwy, z: cwz, oldX: cwx, oldY: cwy, oldZ: cwz, pinned: cpin });
          restOffsets.push({ dx: cdx, dy: cdy, dz: cdz });
        }
      }
      function addSp3(a, b, stiff) {
        var na = nodes[a], nb = nodes[b];
        constraints.push({ a: a, b: b, restLen: Math.max(0.01, Math.hypot(nb.x - na.x, nb.y - na.y, nb.z - na.z)), stiffness: stiff });
      }
      for (var r2 = 0; r2 < rows; r2++) {
        for (var c2 = 0; c2 < cols; c2++) {
          var i0 = r2 * cols + c2;
          if (c2 + 1 < cols) addSp3(i0, r2 * cols + c2 + 1, stiffness);
          if (r2 + 1 < rows) addSp3(i0, (r2 + 1) * cols + c2, stiffness);
          if (r2 + 1 < rows && c2 + 1 < cols) {
            var iR = r2 * cols + c2 + 1, iD = (r2 + 1) * cols + c2, iDR = (r2 + 1) * cols + c2 + 1;
            addSp3(i0, iDR, Math.max(0.2, stiffness * 0.85));
            addSp3(iR, iD, Math.max(0.2, stiffness * 0.85));
            clothIndices.push(i0, iD, iR, iR, iD, iDR);
          }
          if (c2 + 2 < cols) addSp3(i0, r2 * cols + c2 + 2, Math.max(0.15, stiffness * 0.45));
          if (r2 + 2 < rows) addSp3(i0, (r2 + 2) * cols + c2, Math.max(0.15, stiffness * 0.45));
        }
      }
    } else {
      var pAx = axes.primaryAxis;
      var pMin = localBounds ? (pAx === 'x' ? localBounds.minX : pAx === 'y' ? localBounds.minY : localBounds.minZ) : (pAx === 'y' ? -totalLen : 0);
      var pMax = localBounds ? (pAx === 'x' ? localBounds.maxX : pAx === 'y' ? localBounds.maxY : localBounds.maxZ) : 0;
      var midX = localBounds ? (localBounds.minX + localBounds.maxX) * 0.5 : 0;
      var midY = localBounds ? (localBounds.minY + localBounds.maxY) * 0.5 : 0;
      var midZ = localBounds ? (localBounds.minZ + localBounds.maxZ) * 0.5 : 0;
      var segs = Math.max(4, subDivs);
      for (var k = 0; k <= segs; k++) {
        var tf = segs > 0 ? k / segs : 0;
        var pVal = pAx === 'y' ? (pMax - tf * (pMax - pMin)) : (pMin + tf * (pMax - pMin));
        var kdx = pAx === 'x' ? pVal : midX, kdy = pAx === 'y' ? pVal : midY, kdz = pAx === 'z' ? pVal : midZ;
        var pin = false;
        if (anchorPreset === 'both') pin = k === 0 || k === segs;
        else if (anchorPreset === 'end') pin = k === segs;
        else if (anchorPreset === 'center') pin = k === Math.floor(segs * 0.5);
        else if (anchorPreset === 'custom' && customAnchors.length > 0) {
          for (var ak = 0; ak < customAnchors.length; ak++) {
            if (Math.abs(tf - customAnchors[ak].u) <= 0.12) { pin = true; break; }
          }
        } else { pin = k === 0; }
        var kx = ox + kdx, ky = oy + kdy, kz = oz + kdz;
        nodes.push({ x: kx, y: ky, z: kz, oldX: kx, oldY: ky, oldZ: kz, pinned: pin });
        restOffsets.push({ dx: kdx, dy: kdy, dz: kdz });
      }
      for (var c3 = 0; c3 < segs; c3++) {
        var na3 = nodes[c3], nb3 = nodes[c3 + 1];
        constraints.push({ a: c3, b: c3 + 1, restLen: Math.max(0.02, Math.hypot(nb3.x - na3.x, nb3.y - na3.y, nb3.z - na3.z)), stiffness: stiffness });
        if (normKind === 'rope' && c3 + 2 <= segs) {
          var nc3 = nodes[c3 + 2];
          constraints.push({ a: c3, b: c3 + 2, restLen: Math.max(0.03, Math.hypot(nc3.x - na3.x, nc3.y - na3.y, nc3.z - na3.z)), stiffness: Math.max(0.15, stiffness * 0.35) });
        }
      }
    }
    return {
      kind: normKind, nodes: nodes, constraints: constraints,
      radius: Math.max(0.05, cfg.radius || (normKind === 'cloth' ? 0.08 : 0.16)),
      damping: damping, gravity: normKind === 'chain' ? gravity * 1.25 : gravity,
      color: cfg.color || (normKind === 'cloth' ? '#e11d48' : '#d97706'),
      cols: cols, rows: rows, windStrength: windStrength, windDirDeg: windDirDeg,
      useDynamicSkeleton: useDynamicSkeleton, time: 0,
      originX: ox, originY: oy, originZ: oz, originYawDeg: 0,
      clothIndices: clothIndices, restOffsets: restOffsets,
      deformAxis: axes.primaryAxis, clothAxisU: axes.clothU, clothAxisV: axes.clothV, clothAxisN: axes.clothN,
      subdivisions: subDivs, anchorPreset: anchorPreset
    };
  }

  function syncSoftBodyPinnedOrigin(sim, ox, oy, oz, yawDeg, worldMatrixElements) {
    if (worldMatrixElements && worldMatrixElements.length >= 16) {
      sim.originX = ox; sim.originY = oy; sim.originZ = oz; sim.originYawDeg = yawDeg || 0;
      var m = worldMatrixElements;
      for (var i = 0; i < sim.nodes.length; i++) {
        var n = sim.nodes[i], ro = sim.restOffsets[i];
        if (!n.pinned || !ro) continue;
        var wx = m[0] * ro.dx + m[4] * ro.dy + m[8] * ro.dz + m[12];
        var wy = m[1] * ro.dx + m[5] * ro.dy + m[9] * ro.dz + m[13];
        var wz = m[2] * ro.dx + m[6] * ro.dy + m[10] * ro.dz + m[14];
        n.x = wx; n.y = wy; n.z = wz; n.oldX = wx; n.oldY = wy; n.oldZ = wz;
      }
      return;
    }
    if (Math.abs(ox - sim.originX) < 1e-4 && Math.abs(oy - sim.originY) < 1e-4 && Math.abs(oz - sim.originZ) < 1e-4 && Math.abs((yawDeg || 0) - (sim.originYawDeg || 0)) < 1e-3) return;
    sim.originX = ox; sim.originY = oy; sim.originZ = oz; sim.originYawDeg = yawDeg || 0;
    var yr = ((yawDeg || 0) * Math.PI) / 180, cy = Math.cos(yr), sy = Math.sin(yr);
    for (var j = 0; j < sim.nodes.length; j++) {
      var nj = sim.nodes[j], roj = sim.restOffsets[j];
      if (!nj.pinned || !roj) continue;
      var xw = ox + roj.dx * cy + roj.dz * sy, yw = oy + roj.dy, zw = oz - roj.dx * sy + roj.dz * cy;
      nj.x = xw; nj.y = yw; nj.z = zw; nj.oldX = xw; nj.oldY = yw; nj.oldZ = zw;
    }
  }

  function eulerDegToOrthoBasis3D(rxDeg, ryDeg, rzDeg) {
    var rad = Math.PI / 180, x = rxDeg * rad, y = ryDeg * rad, z = rzDeg * rad;
    var cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    return {
      axX: [cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz],
      axY: [cy * -sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz],
      axZ: [sy, -sx * cy, cx * cy]
    };
  }
  function resolveSoftBodyNodeVsObstacle3D(n, rNode, obs) {
    var axX = obs.axX || [1, 0, 0], axY = obs.axY || [0, 1, 0], axZ = obs.axZ || [0, 0, 1];
    var relX = n.x - obs.x, relY = n.y - obs.y, relZ = n.z - obs.z;
    var boundR = obs.shape === 'sphere' ? obs.radius + rNode : Math.hypot(obs.hx, obs.hy, obs.hz) + rNode + 0.05;
    if (relX * relX + relY * relY + relZ * relZ > boundR * boundR) return;
    var lx = relX * axX[0] + relY * axX[1] + relZ * axX[2];
    var ly = relX * axY[0] + relY * axY[1] + relZ * axY[2];
    var lz = relX * axZ[0] + relY * axZ[1] + relZ * axZ[2];
    var pushLx = 0, pushLy = 0, pushLz = 0, hit = false;
    if (obs.shape === 'sphere') {
      var minR = Math.max(0.05, obs.radius) + rNode, d2 = lx * lx + ly * ly + lz * lz;
      if (d2 < minR * minR) {
        var d = Math.sqrt(d2);
        if (d > 1e-5) { var p = minR - d; pushLx = (lx / d) * p; pushLy = (ly / d) * p; pushLz = (lz / d) * p; }
        else { pushLy = minR; }
        hit = true;
      }
    } else if (obs.shape === 'capsule') {
      var cr = Math.max(0.05, obs.radius), segH = Math.max(0, obs.halfHeight - cr);
      var ccy = Math.max(-segH, Math.min(segH, ly)), dyC = ly - ccy, mRc = cr + rNode, d2c = lx * lx + dyC * dyC + lz * lz;
      if (d2c < mRc * mRc) {
        var dc = Math.sqrt(d2c);
        if (dc > 1e-5) { var pc = mRc - dc; pushLx = (lx / dc) * pc; pushLy = (dyC / dc) * pc; pushLz = (lz / dc) * pc; }
        else { pushLx = mRc; }
        hit = true;
      }
    } else if (obs.shape === 'cylinder') {
      var rCyl = Math.max(0.05, obs.radius), hH = Math.max(0.05, obs.halfHeight);
      var rXZ = Math.hypot(lx, lz), mRCyl = rCyl + rNode, mYCyl = hH + rNode;
      if (rXZ < mRCyl && Math.abs(ly) < mYCyl) {
        var penR = mRCyl - rXZ, penY = mYCyl - Math.abs(ly);
        if (penY < penR) pushLy = ly >= 0 ? penY : -penY;
        else if (rXZ > 1e-5) { pushLx = (lx / rXZ) * penR; pushLz = (lz / rXZ) * penR; }
        else { pushLx = penR; }
        hit = true;
      }
    } else {
      var hx = Math.max(0.04, obs.hx), hy = Math.max(0.04, obs.hy), hz = Math.max(0.04, obs.hz);
      var cxB = Math.max(-hx, Math.min(hx, lx)), cyB = Math.max(-hy, Math.min(hy, ly)), czB = Math.max(-hz, Math.min(hz, lz));
      var dxB = lx - cxB, dyB = ly - cyB, dzB = lz - czB, d2B = dxB * dxB + dyB * dyB + dzB * dzB;
      if (d2B > 1e-8) {
        if (d2B < rNode * rNode) {
          var dB = Math.sqrt(d2B), pB = rNode - dB;
          pushLx = (dxB / dB) * pB; pushLy = (dyB / dB) * pB; pushLz = (dzB / dB) * pB; hit = true;
        }
      } else {
        var px = hx + rNode - Math.abs(lx), py = hy + rNode - Math.abs(ly), pz = hz + rNode - Math.abs(lz);
        if (py <= px && py <= pz) pushLy = ly >= 0 ? py : -py;
        else if (px <= pz) pushLx = lx >= 0 ? px : -px;
        else pushLz = lz >= 0 ? pz : -pz;
        hit = true;
      }
    }
    if (!hit) return;
    n.x += axX[0] * pushLx + axY[0] * pushLy + axZ[0] * pushLz;
    n.y += axX[1] * pushLx + axY[1] * pushLy + axZ[1] * pushLz;
    n.z += axX[2] * pushLx + axY[2] * pushLy + axZ[2] * pushLz;
    n.oldX += (n.x - n.oldX) * 0.18;
    n.oldZ += (n.z - n.oldZ) * 0.18;
  }
  function buildSoftBodyObstacles3D(sbOwner, sbCfg, simObjs, excludeId) {
    var targetIds = (sbCfg && sbCfg.collisionTargetIds) || [];
    var colMode = (sbCfg && sbCfg.collisionMode) || (targetIds.length > 0 ? 'selected' : 'all_solids');
    if (colMode === 'floor_only') return [];
    var targetSet = colMode === 'selected' ? new Set(targetIds) : null;
    var out = [];
    for (var i = 0; i < simObjs.length; i++) {
      var cand = simObjs[i];
      if (!cand.visible || cand.id === sbOwner.id || (excludeId && cand.id === excludeId)) continue;
      var src = cand.source || {};
      if (cand.type !== 'mesh_3d' && !(src.vehicle && src.vehicle.enabled)) continue;
      var cm3 = src.mesh3d;
      if (cm3 && (cm3.shape === 'water' || cm3.shape === 'grass_field' || cm3.shape === 'terrain')) continue;
      if (targetSet) { if (!targetSet.has(cand.id)) continue; }
      else {
        if (src.softBody && src.softBody.enabled) continue;
        if (src.navRole === 'ignore') continue;
      }
      var ph3 = src.physics3d;
      var hx = (ph3 && ph3.halfExtents && ph3.halfExtents.x) || Math.max(0.1, Math.abs(cand.t3.sx || 1) * 0.5);
      var hy = (ph3 && ph3.halfExtents && ph3.halfExtents.y) || Math.max(0.1, Math.abs(cand.t3.sy || 1) * 0.5);
      var hz = (ph3 && ph3.halfExtents && ph3.halfExtents.z) || Math.max(0.1, Math.abs(cand.t3.sz || 1) * 0.5);
      var rawShape = ph3 && ph3.shape;
      var oShape = (rawShape === 'sphere' || (cm3 && cm3.shape === 'sphere')) ? 'sphere'
        : (rawShape === 'capsule' || (cm3 && cm3.shape === 'capsule')) ? 'capsule'
        : (cm3 && cm3.shape === 'cylinder') ? 'cylinder' : 'box';
      var obsRad = oShape === 'sphere' ? Math.max(hx, hy, hz) : Math.max(hx, hz);
      var basis = eulerDegToOrthoBasis3D(cand.t3.rx || 0, cand.t3.ry || 0, cand.t3.rz || 0);
      out.push({
        id: cand.id, shape: oShape,
        x: cand.t3.x, y: cand.t3.y, z: cand.t3.z,
        hx: hx, hy: hy, hz: hz,
        radius: obsRad, halfHeight: oShape === 'sphere' ? obsRad : hy,
        axX: basis.axX, axY: basis.axY, axZ: basis.axZ
      });
    }
    return out;
  }

  function stepSoftBody(sim, dt, sampleFloorY, actorPush, obstacles) {
    var sdt = Math.min(0.033, Math.max(0.001, dt)), dt2 = sdt * sdt;
    sim.time = (sim.time || 0) + sdt;
    var isCloth = sim.kind === 'cloth';
    var windStr = Math.max(0, sim.windStrength || 0);
    var windRad = ((sim.windDirDeg || 0) * Math.PI) / 180;
    var windX = Math.cos(windRad), windZ = Math.sin(windRad), perpX = -windZ, perpZ = windX;
    for (var i = 0; i < sim.nodes.length; i++) {
      var n = sim.nodes[i];
      if (n.pinned) continue;
      var vx = (n.x - n.oldX) * sim.damping, vy = (n.y - n.oldY) * sim.damping, vz = (n.z - n.oldZ) * sim.damping;
      n.oldX = n.x; n.oldY = n.y; n.oldZ = n.z;
      var axW = 0, ayW = 0, azW = 0;
      if (isCloth && windStr > 0.005) {
        var r = Math.floor(i / Math.max(1, sim.cols)), col = i % Math.max(1, sim.cols);
        var nL = sim.nodes[r * sim.cols + Math.max(0, col - 1)];
        var nR = sim.nodes[r * sim.cols + Math.min(sim.cols - 1, col + 1)];
        var nU = sim.nodes[Math.max(0, r - 1) * sim.cols + col];
        var nD = sim.nodes[Math.min(sim.rows - 1, r + 1) * sim.cols + col];
        var tx = nR.x - nL.x, ty = nR.y - nL.y, tz = nR.z - nL.z;
        var bx = nD.x - nU.x, by = nD.y - nU.y, bz = nD.z - nU.z;
        var nx = ty * bz - tz * by, ny = tz * bx - tx * bz, nz = tx * by - ty * bx;
        var nLen = Math.hypot(nx, ny, nz) || 1; nx /= nLen; ny /= nLen; nz /= nLen;
        var aeroDot = Math.abs(nx * windX + nz * windZ);
        var gust = 1 + 0.52 * Math.sin(sim.time * 4.2 + n.x * 0.85 + n.z * 0.65) + 0.24 * Math.cos(sim.time * 8.1 + n.y * 1.4);
        var flut = Math.sin(sim.time * 9.5 + col * 0.9 + r * 0.6) * 0.28;
        var mag = windStr * (0.42 + aeroDot * 0.85) * gust;
        axW = windX * mag + perpX * windStr * flut;
        ayW = Math.max(0, ny * windStr * 0.3) + 0.14 * mag;
        azW = windZ * mag + perpZ * windStr * flut;
      } else if (!isCloth && windStr > 0.01) {
        var rGust = 0.65 + 0.5 * Math.sin(sim.time * 3.1 + i * 0.65);
        var rSway = Math.cos(sim.time * 4.7 + i * 0.85) * 0.28;
        axW = (windX * rGust + perpX * rSway) * windStr * 0.45;
        azW = (windZ * rGust + perpZ * rSway) * windStr * 0.45;
      }
      n.x += vx + axW * dt2; n.y += vy + (sim.gravity + ayW) * dt2; n.z += vz + azW * dt2;
    }
    var iters = isCloth ? 6 : sim.kind === 'chain' ? 8 : 6;
    for (var it = 0; it < iters; it++) {
      for (var ci = 0; ci < sim.constraints.length; ci++) {
        var c = sim.constraints[ci], a = sim.nodes[c.a], b = sim.nodes[c.b];
        var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        var dist = Math.hypot(dx, dy, dz) || 0.0001;
        var diff = ((dist - c.restLen) / dist) * c.stiffness;
        if (!a.pinned && !b.pinned) { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; a.z += dz * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; b.z -= dz * diff * 0.5; }
        else if (!a.pinned) { a.x += dx * diff; a.y += dy * diff; a.z += dz * diff; }
        else if (!b.pinned) { b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff; }
      }
      for (var ni = 0; ni < sim.nodes.length; ni++) {
        var nd = sim.nodes[ni];
        if (nd.pinned) continue;
        var fy = sampleFloorY(nd.x, nd.z) + sim.radius * 0.5;
        if (nd.y < fy) { nd.y = fy; nd.oldX += (nd.x - nd.oldX) * 0.2; nd.oldZ += (nd.z - nd.oldZ) * 0.2; }
        if (actorPush) {
          var actR = Math.max(0.2, actorPush.radius || 0.55);
          var actSegHalf = Math.max(0, (actorPush.halfHeight || actR) - actR * 0.5);
          var actClampY = Math.max(actorPush.y - actSegHalf, Math.min(actorPush.y + actSegHalf, nd.y));
          var pdx = nd.x - actorPush.x, pdy = nd.y - actClampY, pdz = nd.z - actorPush.z;
          var minR = sim.radius + actR, pdist = Math.hypot(pdx, pdy, pdz) || 0.0001;
          if (pdist < minR) { var pp = minR - pdist; nd.x += (pdx / pdist) * pp; nd.y += (pdy / pdist) * pp; nd.z += (pdz / pdist) * pp; }
        }
        if (obstacles && obstacles.length > 0) {
          for (var oi = 0; oi < obstacles.length; oi++) {
            resolveSoftBodyNodeVsObstacle3D(nd, Math.max(0.06, sim.radius * 0.75), obstacles[oi]);
          }
        }
      }
    }
    if ((obstacles && obstacles.length > 0) || actorPush) {
      var finalR = Math.max(0.06, sim.radius * 0.75);
      for (var fni = 0; fni < sim.nodes.length; fni++) {
        var fnd = sim.nodes[fni];
        if (fnd.pinned) continue;
        if (obstacles) {
          for (var foi = 0; foi < obstacles.length; foi++) {
            resolveSoftBodyNodeVsObstacle3D(fnd, finalR, obstacles[foi]);
          }
        }
        if (actorPush) {
          var fActR = Math.max(0.2, actorPush.radius || 0.55);
          var fSegH = Math.max(0, (actorPush.halfHeight || fActR) - fActR * 0.5);
          var fClampY = Math.max(actorPush.y - fSegH, Math.min(actorPush.y + fSegH, fnd.y));
          var fdx = fnd.x - actorPush.x, fdy = fnd.y - fClampY, fdz = fnd.z - actorPush.z;
          var fMinR = sim.radius + fActR, fDist = Math.hypot(fdx, fdy, fdz) || 0.0001;
          if (fDist < fMinR) { var fPp = fMinR - fDist; fnd.x += (fdx / fDist) * fPp; fnd.y += (fdy / fDist) * fPp; fnd.z += (fdz / fDist) * fPp; }
        }
        var fFloorY = sampleFloorY(fnd.x, fnd.z) + sim.radius;
        if (fnd.y < fFloorY) fnd.y = fFloorY;
      }
    }
  }

  function sbAxisComp3D(v, ax) { return ax === 'x' ? v.px : ax === 'y' ? v.py : v.pz; }
  function sbLerpVert3D(a, b, t) {
    var nx = a.nx + (b.nx - a.nx) * t, ny = a.ny + (b.ny - a.ny) * t, nz = a.nz + (b.nz - a.nz) * t;
    var nl = Math.hypot(nx, ny, nz) || 1;
    return { px: a.px + (b.px - a.px) * t, py: a.py + (b.py - a.py) * t, pz: a.pz + (b.pz - a.pz) * t, nx: nx / nl, ny: ny / nl, nz: nz / nl, u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t };
  }
  function sliceTrisByPlane3D(tris, axis, val, maxTris) {
    if (tris.length / 3 >= (maxTris || 18000)) return tris;
    var out = [], eps = 1e-5;
    for (var i = 0; i + 2 < tris.length; i += 3) {
      var v0 = tris[i], v1 = tris[i + 1], v2 = tris[i + 2];
      var d0 = sbAxisComp3D(v0, axis) - val, d1 = sbAxisComp3D(v1, axis) - val, d2 = sbAxisComp3D(v2, axis) - val;
      var p0 = d0 > eps, p1 = d1 > eps, p2 = d2 > eps, n0 = d0 < -eps, n1 = d1 < -eps, n2 = d2 < -eps;
      if ((!p0 && !p1 && !p2) || (!n0 && !n1 && !n2)) { out.push(v0, v1, v2); continue; }
      var posC = (p0 ? 1 : 0) + (p1 ? 1 : 0) + (p2 ? 1 : 0);
      var solo, a, b, dSolo, dA, dB;
      if (posC === 1) {
        if (p0) { solo = v0; a = v1; b = v2; dSolo = d0; dA = d1; dB = d2; }
        else if (p1) { solo = v1; a = v2; b = v0; dSolo = d1; dA = d2; dB = d0; }
        else { solo = v2; a = v0; b = v1; dSolo = d2; dA = d0; dB = d1; }
      } else {
        if (n0 && !n1 && !n2) { solo = v0; a = v1; b = v2; dSolo = d0; dA = d1; dB = d2; }
        else if (n1 && !n0 && !n2) { solo = v1; a = v2; b = v0; dSolo = d1; dA = d2; dB = d0; }
        else { solo = v2; a = v0; b = v1; dSolo = d2; dA = d0; dB = d1; }
      }
      var iA = sbLerpVert3D(solo, a, Math.max(0, Math.min(1, dSolo / (dSolo - dA || 1e-8))));
      var iB = sbLerpVert3D(solo, b, Math.max(0, Math.min(1, dSolo / (dSolo - dB || 1e-8))));
      out.push(solo, iA, iB, iA, a, b, iA, b, iB);
    }
    return out;
  }
  function subdivideGeometryForSoftBody3D(srcGeo, subdivs, kind, pAx, cU, cV) {
    var posA = srcGeo.getAttribute('position');
    if (!posA || posA.count < 3) return srcGeo.clone();
    var normA = srcGeo.getAttribute('normal'), uvA = srcGeo.getAttribute('uv'), idx = srcGeo.getIndex();
    function rd(k) {
      return {
        px: posA.getX(k), py: posA.getY(k), pz: posA.getZ(k),
        nx: normA ? normA.getX(k) : 0, ny: normA ? normA.getY(k) : 1, nz: normA ? normA.getZ(k) : 0,
        u: uvA ? uvA.getX(k) : 0, v: uvA ? uvA.getY(k) : 0
      };
    }
    var tris = [];
    if (idx) {
      for (var ii = 0; ii + 2 < idx.array.length; ii += 3) tris.push(rd(idx.array[ii]), rd(idx.array[ii + 1]), rd(idx.array[ii + 2]));
    } else {
      for (var jj = 0; jj + 2 < posA.count; jj += 3) tris.push(rd(jj), rd(jj + 1), rd(jj + 2));
    }
    if (tris.length < 3) return srcGeo.clone();
    srcGeo.computeBoundingBox();
    var bb = srcGeo.boundingBox || new THREE.Box3();
    var divs = Math.max(2, Math.min(24, Math.round(subdivs || 8)));
    var axes = kind === 'cloth' ? (cU === cV ? [cU] : [cU, cV]) : [pAx];
    for (var ai = 0; ai < axes.length; ai++) {
      var ax = axes[ai];
      var mn = ax === 'x' ? bb.min.x : ax === 'y' ? bb.min.y : bb.min.z;
      var mx = ax === 'x' ? bb.max.x : ax === 'y' ? bb.max.y : bb.max.z;
      if (mx - mn < 0.005) continue;
      for (var s = 1; s < divs; s++) {
        tris = sliceTrisByPlane3D(tris, ax, mn + ((mx - mn) * s) / divs, 18000);
      }
    }
    var outGeo = new THREE.BufferGeometry();
    var vc = tris.length;
    var pArr = new Float32Array(vc * 3), nArr = new Float32Array(vc * 3), uArr = new Float32Array(vc * 2);
    for (var vi = 0; vi < vc; vi++) {
      var tv = tris[vi];
      pArr[vi * 3] = tv.px; pArr[vi * 3 + 1] = tv.py; pArr[vi * 3 + 2] = tv.pz;
      nArr[vi * 3] = tv.nx; nArr[vi * 3 + 1] = tv.ny; nArr[vi * 3 + 2] = tv.nz;
      uArr[vi * 2] = tv.u; uArr[vi * 2 + 1] = tv.v;
    }
    outGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    outGeo.setAttribute('normal', new THREE.BufferAttribute(nArr, 3));
    outGeo.setAttribute('uv', new THREE.BufferAttribute(uArr, 2));
    outGeo.computeBoundingSphere();
    return outGeo;
  }
  function measureRootSoftBodyBounds3D(ownerRoot) {
    var pp = ownerRoot.position.clone(), pq = ownerRoot.quaternion.clone();
    ownerRoot.position.set(0, 0, 0); ownerRoot.quaternion.identity(); ownerRoot.updateMatrixWorld(true);
    var tv = new THREE.Vector3(), b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity }, found = false;
    ownerRoot.traverse(function (ch) {
      if (!ch.isMesh || !ch.geometry || (ch.userData && ch.userData.isSoftBodyHelper)) return;
      var pa = ch.geometry.getAttribute('position');
      if (!pa) return;
      for (var i = 0; i < pa.count; i++) {
        tv.fromBufferAttribute(pa, i).applyMatrix4(ch.matrixWorld);
        if (tv.x < b.minX) b.minX = tv.x; if (tv.y < b.minY) b.minY = tv.y; if (tv.z < b.minZ) b.minZ = tv.z;
        if (tv.x > b.maxX) b.maxX = tv.x; if (tv.y > b.maxY) b.maxY = tv.y; if (tv.z > b.maxZ) b.maxZ = tv.z;
        found = true;
      }
    });
    ownerRoot.position.copy(pp); ownerRoot.quaternion.copy(pq); ownerRoot.updateMatrixWorld(true);
    return found && Number.isFinite(b.minX) ? b : { minX: -2, minY: -2, minZ: -0.05, maxX: 2, maxY: 0, maxZ: 0.05 };
  }
  var _sbInvMat3D = new THREE.Matrix4(), _sbQuat3D = new THREE.Quaternion(), _sbRefN3D = new THREE.Vector3(), _sbRefB3D = new THREE.Vector3();
  var _sbTan3D = new THREE.Vector3(), _sbNor3D = new THREE.Vector3(), _sbBin3D = new THREE.Vector3();
  function bindObjectToSoftBodyDeformer3D(ownerRoot, sim, cfg, bounds, opts) {
    var normKind = normalizeSoftBodyKind3D(cfg.kind);
    var pp = ownerRoot.position.clone(), pq = ownerRoot.quaternion.clone();
    ownerRoot.position.set(0, 0, 0); ownerRoot.quaternion.identity(); ownerRoot.updateMatrixWorld(true);
    function axV(vx, vy, vz, ax) { return ax === 'x' ? vx : ax === 'y' ? vy : vz; }
    var minU = sim.clothAxisU === 'x' ? bounds.minX : sim.clothAxisU === 'y' ? bounds.minY : bounds.minZ;
    var maxU = sim.clothAxisU === 'x' ? bounds.maxX : sim.clothAxisU === 'y' ? bounds.maxY : bounds.maxZ;
    var spanU = Math.max(0.05, maxU - minU);
    var minV = sim.clothAxisV === 'x' ? bounds.minX : sim.clothAxisV === 'y' ? bounds.minY : bounds.minZ;
    var maxV = sim.clothAxisV === 'x' ? bounds.maxX : sim.clothAxisV === 'y' ? bounds.maxY : bounds.maxZ;
    var spanV = Math.max(0.05, maxV - minV);
    var midN = 0.5 * (sim.clothAxisN === 'x' ? bounds.minX + bounds.maxX : sim.clothAxisN === 'y' ? bounds.minY + bounds.maxY : bounds.minZ + bounds.maxZ);
    var pAx = sim.deformAxis, cAxA = pAx === 'y' ? 'x' : pAx === 'x' ? 'y' : 'x', cAxB = pAx === 'y' ? 'z' : pAx === 'x' ? 'z' : 'y';
    var startP = pAx === 'y' ? bounds.maxY : pAx === 'x' ? bounds.minX : bounds.minZ;
    var endP = pAx === 'y' ? bounds.minY : pAx === 'x' ? bounds.maxX : bounds.maxZ;
    var spanP = endP - startP || 1;
    var midA = 0.5 * (cAxA === 'x' ? bounds.minX + bounds.maxX : cAxA === 'y' ? bounds.minY + bounds.maxY : bounds.minZ + bounds.maxZ);
    var midB = 0.5 * (cAxB === 'x' ? bounds.minX + bounds.maxX : cAxB === 'y' ? bounds.minY + bounds.maxY : bounds.minZ + bounds.maxZ);
    var targetMeshes = [], boundMeshes = [], dispGeos = [];
    ownerRoot.traverse(function (ch) { if (ch.isMesh && ch.geometry && !(ch.userData && ch.userData.isSoftBodyHelper)) targetMeshes.push(ch); });
    var tv = new THREE.Vector3();
    for (var mi = 0; mi < targetMeshes.length; mi++) {
      var m = targetMeshes[mi];
      var sg = subdivideGeometryForSoftBody3D(m.geometry, sim.subdivisions, normKind, sim.deformAxis, sim.clothAxisU, sim.clothAxisV);
      dispGeos.push(sg); m.geometry = sg; m.frustumCulled = false;
      var mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
      mats.forEach(function (mm) { if (normKind === 'cloth') mm.side = THREE.DoubleSide; mm.needsUpdate = true; });
      var pa = sg.getAttribute('position'), vc = pa.count;
      var wA = new Float32Array(vc), wB = new Float32Array(vc), wC = new Float32Array(vc);
      for (var vi = 0; vi < vc; vi++) {
        tv.fromBufferAttribute(pa, vi).applyMatrix4(m.matrixWorld);
        if (normKind === 'cloth') {
          wA[vi] = Math.max(0, Math.min(1, (axV(tv.x, tv.y, tv.z, sim.clothAxisU) - minU) / spanU));
          wB[vi] = Math.max(0, Math.min(1, (maxV - axV(tv.x, tv.y, tv.z, sim.clothAxisV)) / spanV));
          wC[vi] = axV(tv.x, tv.y, tv.z, sim.clothAxisN) - midN;
        } else {
          wA[vi] = Math.max(0, Math.min(1, (axV(tv.x, tv.y, tv.z, pAx) - startP) / spanP));
          wB[vi] = axV(tv.x, tv.y, tv.z, cAxA) - midA;
          wC[vi] = axV(tv.x, tv.y, tv.z, cAxB) - midB;
        }
      }
      boundMeshes.push({ mesh: m, geometry: sg, vertexCount: vc, weightsA: wA, weightsB: wB, weightsC: wC });
    }
    ownerRoot.position.copy(pp); ownerRoot.quaternion.copy(pq); ownerRoot.updateMatrixWorld(true);
    var bones = [], skelRoot = null, skelHelper = null;
    if (sim.useDynamicSkeleton || (opts && opts.showSkeletonHelper)) {
      skelRoot = new THREE.Bone(); skelRoot.userData.isSoftBodyHelper = true;
      var bCnt = normKind === 'cloth' ? sim.rows : sim.nodes.length, pBone = skelRoot, midC = Math.floor(sim.cols * 0.5);
      for (var bi = 0; bi < bCnt; bi++) {
        var b = new THREE.Bone();
        var nd = sim.nodes[Math.min(sim.nodes.length - 1, normKind === 'cloth' ? bi * sim.cols + midC : bi)];
        if (bi === 0) b.position.set(nd.x, nd.y, nd.z);
        else {
          var pnd = sim.nodes[Math.min(sim.nodes.length - 1, normKind === 'cloth' ? (bi - 1) * sim.cols + midC : bi - 1)];
          b.position.set(nd.x - pnd.x, nd.y - pnd.y, nd.z - pnd.z);
        }
        pBone.add(b); bones.push(b); pBone = b;
      }
      if (opts && opts.showSkeletonHelper) { skelHelper = new THREE.SkeletonHelper(skelRoot); skelHelper.userData.isSoftBodyHelper = true; }
    }
    var nLen = Math.max(2, sim.nodes.length);
    return {
      kind: normKind, ownerRoot: ownerRoot, boundMeshes: boundMeshes, disposableGeometries: dispGeos,
      skeletonRoot: skelRoot, bones: bones, skeletonHelper: skelHelper,
      frameTanX: new Float32Array(nLen), frameTanY: new Float32Array(nLen), frameTanZ: new Float32Array(nLen),
      frameNorX: new Float32Array(nLen), frameNorY: new Float32Array(nLen), frameNorZ: new Float32Array(nLen),
      frameBinX: new Float32Array(nLen), frameBinY: new Float32Array(nLen), frameBinZ: new Float32Array(nLen),
      refNormal: new THREE.Vector3(cAxA === 'x' ? 1 : 0, cAxA === 'y' ? 1 : 0, cAxA === 'z' ? 1 : 0),
      refBinormal: new THREE.Vector3(cAxB === 'x' ? 1 : 0, cAxB === 'y' ? 1 : 0, cAxB === 'z' ? 1 : 0)
    };
  }
  function syncObjectToSoftBodyDeformer3D(handle, sim) {
    handle.ownerRoot.updateMatrixWorld(true);
    handle.ownerRoot.getWorldQuaternion(_sbQuat3D);
    if (handle.kind === 'cloth') {
      var cols = Math.max(2, sim.cols), rows = Math.max(2, sim.rows);
      for (var mi = 0; mi < handle.boundMeshes.length; mi++) {
        var bm = handle.boundMeshes[mi];
        _sbInvMat3D.copy(bm.mesh.matrixWorld).invert();
        var e = _sbInvMat3D.elements, pa = bm.geometry.getAttribute('position'), arr = pa.array;
        var limit = Math.min(bm.vertexCount, Math.floor(arr.length / 3));
        for (var i = 0; i < limit; i++) {
          var uf = bm.weightsA[i] * (cols - 1), vf = bm.weightsB[i] * (rows - 1), nOff = bm.weightsC[i];
          var c0 = Math.min(cols - 1, Math.max(0, Math.floor(uf))), r0 = Math.min(rows - 1, Math.max(0, Math.floor(vf)));
          var c1 = Math.min(cols - 1, c0 + 1), r1 = Math.min(rows - 1, r0 + 1);
          var fu = uf - c0, fv = vf - r0;
          var n00 = sim.nodes[r0 * cols + c0], n10 = sim.nodes[r0 * cols + c1], n01 = sim.nodes[r1 * cols + c0], n11 = sim.nodes[r1 * cols + c1];
          var w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
          var wx = n00.x * w00 + n10.x * w10 + n01.x * w01 + n11.x * w11;
          var wy = n00.y * w00 + n10.y * w10 + n01.y * w01 + n11.y * w11;
          var wz = n00.z * w00 + n10.z * w10 + n01.z * w01 + n11.z * w11;
          if (Math.abs(nOff) > 1e-5) {
            var cL = sim.nodes[r0 * cols + Math.max(0, c0 - 1)], cR = sim.nodes[r0 * cols + c1];
            var rU = sim.nodes[Math.max(0, r0 - 1) * cols + c0], rD = sim.nodes[r1 * cols + c0];
            var tx = cR.x - cL.x, ty = cR.y - cL.y, tz = cR.z - cL.z, bx = rD.x - rU.x, by = rD.y - rU.y, bz = rD.z - rU.z;
            var nx = ty * bz - tz * by, ny = tz * bx - tx * bz, nz = tx * by - ty * bx, nl = Math.hypot(nx, ny, nz) || 1;
            wx += (nx / nl) * nOff; wy += (ny / nl) * nOff; wz += (nz / nl) * nOff;
          }
          var i3 = i * 3;
          arr[i3] = e[0] * wx + e[4] * wy + e[8] * wz + e[12];
          arr[i3 + 1] = e[1] * wx + e[5] * wy + e[9] * wz + e[13];
          arr[i3 + 2] = e[2] * wx + e[6] * wy + e[10] * wz + e[14];
        }
        pa.needsUpdate = true; bm.geometry.computeVertexNormals(); bm.geometry.computeBoundingSphere();
      }
    } else {
      var nCnt = sim.nodes.length;
      if (nCnt >= 2) {
        _sbRefN3D.copy(handle.refNormal).applyQuaternion(_sbQuat3D).normalize();
        _sbRefB3D.copy(handle.refBinormal).applyQuaternion(_sbQuat3D).normalize();
        for (var k = 0; k < nCnt; k++) {
          var prev = sim.nodes[Math.max(0, k - 1)], next = sim.nodes[Math.min(nCnt - 1, k + 1)];
          _sbTan3D.set(next.x - prev.x, next.y - prev.y, next.z - prev.z);
          if (_sbTan3D.lengthSq() < 1e-8) _sbTan3D.set(0, -1, 0); else _sbTan3D.normalize();
          if (k === 0) {
            _sbNor3D.copy(_sbRefN3D).addScaledVector(_sbTan3D, -_sbRefN3D.dot(_sbTan3D));
            if (_sbNor3D.lengthSq() < 1e-5) { _sbNor3D.copy(_sbRefB3D).addScaledVector(_sbTan3D, -_sbRefB3D.dot(_sbTan3D)); }
            if (_sbNor3D.lengthSq() < 1e-5) _sbNor3D.set(1, 0, 0).cross(_sbTan3D);
            _sbNor3D.normalize();
            _sbBin3D.crossVectors(_sbTan3D, _sbNor3D).normalize();
            if (_sbBin3D.dot(_sbRefB3D) < 0) { _sbBin3D.negate(); _sbNor3D.negate(); }
          } else {
            _sbNor3D.set(handle.frameNorX[k - 1], handle.frameNorY[k - 1], handle.frameNorZ[k - 1]);
            _sbNor3D.addScaledVector(_sbTan3D, -_sbNor3D.dot(_sbTan3D));
            if (_sbNor3D.lengthSq() < 1e-6) _sbNor3D.set(handle.frameBinX[k - 1], handle.frameBinY[k - 1], handle.frameBinZ[k - 1]).cross(_sbTan3D);
            _sbNor3D.normalize(); _sbBin3D.crossVectors(_sbTan3D, _sbNor3D).normalize();
          }
          handle.frameTanX[k] = _sbTan3D.x; handle.frameTanY[k] = _sbTan3D.y; handle.frameTanZ[k] = _sbTan3D.z;
          handle.frameNorX[k] = _sbNor3D.x; handle.frameNorY[k] = _sbNor3D.y; handle.frameNorZ[k] = _sbNor3D.z;
          handle.frameBinX[k] = _sbBin3D.x; handle.frameBinY[k] = _sbBin3D.y; handle.frameBinZ[k] = _sbBin3D.z;
        }
        for (var mj = 0; mj < handle.boundMeshes.length; mj++) {
          var bmR = handle.boundMeshes[mj];
          _sbInvMat3D.copy(bmR.mesh.matrixWorld).invert();
          var er = _sbInvMat3D.elements, par = bmR.geometry.getAttribute('position'), arrr = par.array;
          var lim = Math.min(bmR.vertexCount, Math.floor(arrr.length / 3)), maxS = nCnt - 1;
          for (var vi2 = 0; vi2 < lim; vi2++) {
            var sf = bmR.weightsA[vi2] * maxS, k0 = Math.min(maxS, Math.max(0, Math.floor(sf))), k1 = Math.min(maxS, k0 + 1), f = sf - k0;
            var na = sim.nodes[k0], nb = sim.nodes[k1];
            var nrx = handle.frameNorX[k0] + (handle.frameNorX[k1] - handle.frameNorX[k0]) * f;
            var nry = handle.frameNorY[k0] + (handle.frameNorY[k1] - handle.frameNorY[k0]) * f;
            var nrz = handle.frameNorZ[k0] + (handle.frameNorZ[k1] - handle.frameNorZ[k0]) * f;
            var nlR = Math.hypot(nrx, nry, nrz) || 1; nrx /= nlR; nry /= nlR; nrz /= nlR;
            var bnx = handle.frameBinX[k0] + (handle.frameBinX[k1] - handle.frameBinX[k0]) * f;
            var bny = handle.frameBinY[k0] + (handle.frameBinY[k1] - handle.frameBinY[k0]) * f;
            var bnz = handle.frameBinZ[k0] + (handle.frameBinZ[k1] - handle.frameBinZ[k0]) * f;
            var blR = Math.hypot(bnx, bny, bnz) || 1; bnx /= blR; bny /= blR; bnz /= blR;
            var cA = bmR.weightsB[vi2], cB = bmR.weightsC[vi2];
            var wxR = na.x + (nb.x - na.x) * f + nrx * cA + bnx * cB;
            var wyR = na.y + (nb.y - na.y) * f + nry * cA + bny * cB;
            var wzR = na.z + (nb.z - na.z) * f + nrz * cA + bnz * cB;
            var j3 = vi2 * 3;
            arrr[j3] = er[0] * wxR + er[4] * wyR + er[8] * wzR + er[12];
            arrr[j3 + 1] = er[1] * wxR + er[5] * wyR + er[9] * wzR + er[13];
            arrr[j3 + 2] = er[2] * wxR + er[6] * wyR + er[10] * wzR + er[14];
          }
          par.needsUpdate = true; bmR.geometry.computeVertexNormals(); bmR.geometry.computeBoundingSphere();
        }
      }
    }
    if (handle.bones && handle.bones.length > 0) {
      var mC = Math.floor(sim.cols * 0.5);
      for (var bi = 0; bi < handle.bones.length; bi++) {
        var b = handle.bones[bi];
        var ndB = sim.nodes[Math.min(sim.nodes.length - 1, handle.kind === 'cloth' ? bi * sim.cols + mC : bi)];
        if (bi === 0) b.position.set(ndB.x, ndB.y, ndB.z);
        else {
          var pNdB = sim.nodes[Math.min(sim.nodes.length - 1, handle.kind === 'cloth' ? (bi - 1) * sim.cols + mC : bi - 1)];
          b.position.set(ndB.x - pNdB.x, ndB.y - pNdB.y, ndB.z - pNdB.z);
        }
        b.updateMatrixWorld(true);
      }
    }
  }
  function disposeSoftBodyDeformer3D(handle) {
    if (!handle) return;
    if (handle.disposableGeometries) handle.disposableGeometries.forEach(function (g) { g.dispose(); });
    if (handle.skeletonHelper) handle.skeletonHelper.dispose();
  }

  function sampleSpline3D(points, closed, tRaw) {
    if (!points || points.length === 0) return { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1 };
    if (points.length === 1) return { x: points[0].x, y: points[0].y, z: points[0].z, tx: 0, ty: 0, tz: 1 };
    var t = closed ? ((tRaw % 1) + 1) % 1 : Math.max(0, Math.min(1, tRaw));
    var n = points.length, segCount = closed ? n : n - 1;
    var scaled = t * segCount;
    var idx = Math.min(segCount - 1, Math.floor(scaled));
    var u = scaled - idx;
    function ptAt(k) {
      if (closed) return points[((k % n) + n) % n];
      return points[Math.max(0, Math.min(n - 1, k))];
    }
    var p0 = ptAt(idx - 1), p1 = ptAt(idx), p2 = ptAt(idx + 1), p3 = ptAt(idx + 2);
    var u2 = u * u, u3 = u2 * u;
    function cm(a, b, c, d) {
      return 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
    }
    function cmTan(a, b, c, d) {
      return 0.5 * ((-a + c) + 2 * (2 * a - 5 * b + 4 * c - d) * u + 3 * (-a + 3 * b - 3 * c + d) * u2);
    }
    var tx = cmTan(p0.x, p1.x, p2.x, p3.x), ty = cmTan(p0.y, p1.y, p2.y, p3.y), tz = cmTan(p0.z, p1.z, p2.z, p3.z);
    var tl = Math.hypot(tx, ty, tz) || 1;
    return { x: cm(p0.x, p1.x, p2.x, p3.x), y: cm(p0.y, p1.y, p2.y, p3.y), z: cm(p0.z, p1.z, p2.z, p3.z), tx: tx / tl, ty: ty / tl, tz: tz / tl };
  }

  function sampleWaterWaveHeightAt(wx0, wy0, wz0, cfg, wx, wz, timeSec) {
    if (cfg && cfg.preset === 'waterfall') return null;
    var hw = Math.max(2, (cfg.width || 24) * 0.5), hd = Math.max(2, (cfg.depth || 24) * 0.5);
    if (Math.abs(wx - wx0) > hw || Math.abs(wz - wz0) > hd) return null;
    var spd = cfg.waveSpeed !== undefined ? cfg.waveSpeed : 1.8;
    var amp = cfg.waveAmplitude !== undefined ? cfg.waveAmplitude : 0.14;
    var fx = cfg.flowX !== undefined ? cfg.flowX : 0.6, fz = cfg.flowZ !== undefined ? cfg.flowZ : 0.2;
    var t = timeSec * spd;
    var w1 = Math.sin(wx * 0.72 + t + fx * t * 0.7) * Math.cos(wz * 0.62 + fz * t * 0.7);
    var w2 = Math.sin((wx + wz) * 1.35 - t * 1.25) * 0.42;
    return wy0 + (w1 + w2) * amp;
  }

  function getBoatPontoonLocalOffsets(cfg) {
    var preset = cfg.boatSize || 'speedboat';
    var hw = Math.max(0.7, (cfg.trackWidth || (preset === 'ship' ? 4.8 : preset === 'medium' ? 2.4 : 2.1)) * 0.45);
    var hl = Math.max(1.2, (cfg.wheelBase || (preset === 'ship' ? 12 : preset === 'medium' ? 5.2 : 4.4)) * 0.45);
    if (preset === 'ship') {
      return [[-hw,-hl],[0,-hl],[hw,-hl],[-hw,-hl*0.35],[0,-hl*0.35],[hw,-hl*0.35],[-hw,hl*0.35],[0,hl*0.35],[hw,hl*0.35],[-hw,hl],[0,hl],[hw,hl]];
    }
    if (preset === 'medium') {
      return [[-hw,hl],[hw,hl],[-hw,0],[hw,0],[-hw,-hl],[hw,-hl]];
    }
    return [[-hw,hl],[hw,hl],[-hw,-hl],[hw,-hl]];
  }

  function shouldStepVehiclePhysics(vx, vy, vz, camX, camY, camZ, cfg) {
    var lod = cfg && cfg.physicsLodDistance !== undefined ? cfg.physicsLodDistance : 120;
    if (!lod || lod <= 0) return true;
    return Math.hypot(vx - camX, vy - camY, vz - camZ) <= lod;
  }

  function createVehicle4WState(x, y, z, yawDeg, cfg) {
    var isMoto = cfg.vehicleKind === 'moto';
    var hw = isMoto ? 0 : (cfg.trackWidth || 1.7) * 0.5, hl = (cfg.wheelBase || 2.6) * 0.5;
    function mk(ox, oz) { return { offsetX: ox, offsetZ: oz, compression: 0, grounded: false, steerAngleRad: 0, spinRad: 0, worldX: x + ox, worldY: y, worldZ: z + oz }; }
    var pts = getBoatPontoonLocalOffsets(cfg).map(function (p) { return { offsetX: p[0], offsetZ: p[1], submerged: 0, waterY: y }; });
    return { x: x, y: y, z: z, prevX: x, prevY: y, prevZ: z, yawRad: (yawDeg || 0) * DEG2RAD, pitchRad: 0, rollRad: 0, vx: 0, vy: 0, vz: 0, speedForward: 0, steerAngleRad: 0, propellerSpinRad: 0, wheels: [mk(-hw, hl), mk(hw, hl), mk(-hw, -hl), mk(hw, -hl)], pontoons: pts };
  }

  function stepVehicle4W(st, cfg, thr, str, dt, sampleGroundY) {
    var sdt = Math.min(0.033, Math.max(0.001, dt));
    st.prevX = st.x; st.prevY = st.y; st.prevZ = st.z;
    var isMoto = cfg.vehicleKind === 'moto';
    var maxSpd = Math.max(4, cfg.maxSpeed || (isMoto ? 19 : 16));
    var speedAbs = Math.abs(st.speedForward), speedNorm = Math.min(1, speedAbs / maxSpd);
    var maxSteer = (cfg.maxSteerDeg || (isMoto ? 32 : 28)) * DEG2RAD;
    var speedSteerScale = 1 / (1 + speedAbs * 0.11);
    var targetSteer = Math.max(-1, Math.min(1, str)) * maxSteer * speedSteerScale;
    var steerSpeed = Math.abs(str) < 0.02 ? 8.8 : 5.4;
    st.steerAngleRad += (targetSteer - st.steerAngleRad) * Math.min(1, sdt * steerSpeed);
    var cosY = Math.cos(st.yawRad), sinY = Math.sin(st.yawRad);
    var cosP = Math.cos(st.pitchRad), sinP = Math.sin(st.pitchRad), sinR = Math.sin(st.rollRad);
    var wheelR = Math.max(0.18, cfg.wheelRadius || 0.42), restLen = Math.max(0.15, cfg.suspensionRestLen || 0.65);
    var groundedCount = 0, totalSpring = 0;
    for (var i = 0; i < 4; i++) {
      var w = st.wheels[i];
      var wx = st.x + w.offsetX * cosY + w.offsetZ * sinY;
      var wz = st.z - w.offsetX * sinY + w.offsetZ * cosY;
      var gY = sampleGroundY(wx, wz);
      var cornerAttachY = st.y + w.offsetX * sinR * cosP - w.offsetZ * sinP;
      var hubY = cornerAttachY - restLen * 0.35, gDist = hubY - (gY + wheelR);
      if (gDist <= restLen) {
        var comp = Math.max(0, Math.min(1, 1 - gDist / restLen));
        totalSpring += Math.max(0, comp * (cfg.suspensionStiffness || 36) - st.vy * (cfg.suspensionDamping || 4.8));
        w.compression = comp; w.grounded = true; w.worldY = gY + wheelR; groundedCount++;
      } else {
        w.compression = 0; w.grounded = false; w.worldY = Math.max(gY + wheelR, hubY - restLen * 0.5);
      }
      w.worldX = wx; w.worldZ = wz; w.steerAngleRad = i < 2 ? st.steerAngleRad : 0; w.spinRad += (st.speedForward / wheelR) * sdt;
    }
    var traction = groundedCount / 4;
    var clampedThr = Math.max(-1, Math.min(1, thr));
    var baseTorque = cfg.maxTorque || (isMoto ? 15 : 13);
    var isBraking = (st.speedForward > 0.6 && clampedThr < -0.05) || (st.speedForward < -0.6 && clampedThr > 0.05);
    if (isBraking && traction > 0) {
      var brakeDecel = Math.max(18, baseTorque * 1.75) * Math.abs(clampedThr) * traction;
      var nextSpd = st.speedForward + (clampedThr > 0 ? 1 : -1) * brakeDecel * sdt;
      st.speedForward = (nextSpd > 0) !== (st.speedForward > 0) ? 0 : nextSpd;
    } else if (clampedThr > 0.02) {
      var torqueCurve = 1.15 - 0.72 * Math.pow(speedNorm, 1.3);
      st.speedForward += baseTorque * clampedThr * torqueCurve * traction * sdt;
    } else if (clampedThr < -0.02) {
      st.speedForward += baseTorque * 0.65 * clampedThr * traction * sdt;
    } else if (traction > 0 && speedAbs > 0.01) {
      var aeroDrag = 0.035 * st.speedForward * speedAbs;
      var rollDrag = 1.65 * (st.speedForward > 0 ? 1 : -1);
      var coastSpd = st.speedForward - (rollDrag + aeroDrag) * sdt;
      st.speedForward = Math.abs(coastSpd) < 0.08 ? 0 : coastSpd;
    }
    st.speedForward = Math.max(-maxSpd * 0.42, Math.min(maxSpd, st.speedForward));
    if (traction > 0 && speedAbs > 0.12) {
      var lowSpdRamp = Math.min(1, speedAbs / 1.2);
      var rawTurnRate = (st.speedForward / Math.max(1.4, cfg.wheelBase || 2.5)) * Math.tan(st.steerAngleRad) * lowSpdRamp;
      var clampedTurnRate = Math.max(-1.05, Math.min(1.05, rawTurnRate));
      st.yawRad -= clampedTurnRate * sdt;
    }
    var fwdX = Math.sin(st.yawRad), fwdZ = Math.cos(st.yawRad), rightX = Math.cos(st.yawRad), rightZ = -Math.sin(st.yawRad);
    var grip = Math.max(0.08, Math.min(1, cfg.gripFactor !== undefined ? cfg.gripFactor : 0.85));
    var curLat = st.vx * rightX + st.vz * rightZ;
    var dampLat = curLat * Math.max(0, 1 - grip * 9.5 * sdt);
    st.vx = fwdX * st.speedForward + rightX * dampLat;
    st.vz = fwdZ * st.speedForward + rightZ * dampLat;
    st.x += st.vx * sdt; st.z += st.vz * sdt;
    st.vy += (totalSpring * 0.25 - 18) * sdt; st.y += st.vy * sdt;
    var avgG = (st.wheels[0].worldY + st.wheels[1].worldY + st.wheels[2].worldY + st.wheels[3].worldY) * 0.25;
    var centerGY = sampleGroundY(st.x, st.z);
    var minVehY = Math.max(avgG + restLen * 0.42, centerGY + wheelR * 0.65);
    if (st.y < minVehY) { st.y = minVehY; if (st.vy < 0) st.vy = 0; }
    var fAvg = (st.wheels[0].worldY + st.wheels[1].worldY) * 0.5, rAvg = (st.wheels[2].worldY + st.wheels[3].worldY) * 0.5;
    var lAvg = (st.wheels[0].worldY + st.wheels[2].worldY) * 0.5, riAvg = (st.wheels[1].worldY + st.wheels[3].worldY) * 0.5;
    var leanFactor = isMoto ? 0.42 : -0.075;
    var accelPitch = isBraking ? 0.055 : -clampedThr * 0.032;
    st.pitchRad += (Math.atan2(rAvg - fAvg, Math.max(1, cfg.wheelBase || 2.5)) + accelPitch - st.pitchRad) * Math.min(1, sdt * 12);
    st.rollRad += (Math.atan2(riAvg - lAvg, Math.max(0.6, cfg.trackWidth || 1.7)) + str * (st.speedForward / maxSpd) * leanFactor - st.rollRad) * Math.min(1, sdt * 12);
  }

  function stepBoatVehicle(st, cfg, thr, str, dt, sampleWaterY) {
    var sdt = Math.min(0.033, Math.max(0.001, dt));
    st.prevX = st.x; st.prevY = st.y; st.prevZ = st.z;
    var bSize = cfg.boatSize || 'speedboat';
    var inDamp = bSize === 'ship' ? 0.35 : bSize === 'medium' ? 0.65 : 1.0;
    var cosY = Math.cos(st.yawRad), sinY = Math.sin(st.yawRad);
    var totalBuoy = 0, subCount = 0, pitchSum = 0, rollSum = 0;
    var pts = st.pontoons || [];
    for (var i = 0; i < pts.length; i++) {
      var pt = pts[i];
      var wx = st.x + pt.offsetX * cosY + pt.offsetZ * sinY;
      var wz = st.z - pt.offsetX * sinY + pt.offsetZ * cosY;
      var wY = sampleWaterY(wx, wz);
      var sub = Math.max(0, Math.min(2.0, wY - (st.y - 0.35)));
      pt.submerged = sub; pt.waterY = wY;
      if (sub > 0) { subCount++; totalBuoy += sub * 24; }
      pitchSum += wY * (pt.offsetZ >= 0 ? 1 : -1);
      rollSum += wY * (pt.offsetX > 0 ? 1 : pt.offsetX < 0 ? -1 : 0);
    }
    var inWater = subCount > 0 ? subCount / Math.max(1, pts.length) : 0;
    var drag = Math.max(0.2, Math.min(6, cfg.buoyancyDrag !== undefined ? cfg.buoyancyDrag : 1.45));
    if (Math.abs(thr) > 0.02) st.speedForward += (cfg.maxTorque || 20) * inDamp * Math.max(-0.5, Math.min(1, thr)) * (0.35 + 0.65 * inWater) * sdt;
    else st.speedForward *= Math.max(0, 1 - drag * sdt);
    var maxSpd = Math.max(4, cfg.maxSpeed || (bSize === 'ship' ? 14 : 24));
    st.speedForward = Math.max(-maxSpd * 0.4, Math.min(maxSpd, st.speedForward));
    st.yawRad -= str * (bSize === 'ship' ? 0.55 : bSize === 'medium' ? 0.9 : 1.35) * (0.45 + 0.55 * (Math.abs(st.speedForward) / maxSpd)) * sdt;
    st.vx = Math.sin(st.yawRad) * st.speedForward; st.vz = Math.cos(st.yawRad) * st.speedForward;
    st.x += st.vx * sdt; st.z += st.vz * sdt;
    st.vy += (totalBuoy / Math.max(1, pts.length) - 12 - st.vy * (cfg.suspensionDamping || 4.2)) * sdt;
    st.y += st.vy * sdt;
    st.propellerSpinRad += (6 + Math.abs(st.speedForward) * 2.2) * sdt;
    st.pitchRad += (Math.max(-0.35, Math.min(0.35, -pitchSum * 0.06 * inDamp - thr * 0.06 * inDamp)) - st.pitchRad) * Math.min(1, sdt * (6 * inDamp + 1.5));
    st.rollRad += (Math.max(-0.4, Math.min(0.4, rollSum * 0.06 * inDamp + str * 0.14 * inDamp)) - st.rollRad) * Math.min(1, sdt * (6 * inDamp + 1.5));
  }

  function stepPlaneVehicle(st, cfg, thr, pitchIn, rollIn, yawIn, dt, sampleGroundY) {
    var sdt = Math.min(0.033, Math.max(0.001, dt));
    st.prevX = st.x; st.prevY = st.y; st.prevZ = st.z;
    var isFighter = (cfg.planeStyle || 'fighter') === 'fighter';
    var pitchRate = isFighter ? 1.85 : 0.72, rollRate = isFighter ? 2.8 : 0.95, yawRate = isFighter ? 1.25 : 0.55;
    st.pitchRad = Math.max(-1.2, Math.min(1.2, st.pitchRad + pitchIn * pitchRate * sdt));
    if (!isFighter && Math.abs(pitchIn) < 0.05) st.pitchRad *= Math.max(0, 1 - 1.6 * sdt);
    st.rollRad += rollIn * rollRate * sdt;
    if (!isFighter) {
      var maxAirR = (32 * Math.PI) / 180;
      st.rollRad = Math.max(-maxAirR, Math.min(maxAirR, st.rollRad));
      if (Math.abs(rollIn) < 0.05) st.rollRad *= Math.max(0, 1 - 2.4 * sdt);
    }
    st.yawRad -= (yawIn * yawRate + Math.sin(st.rollRad) * (isFighter ? 1.35 : 0.65)) * sdt;
    var maxSpd = Math.max(12, cfg.maxSpeed || (isFighter ? 56 : 38));
    var thrustAcc = (cfg.maxTorque || (isFighter ? 28 : 16)) * Math.max(-0.25, Math.min(1, thr));
    if (Math.abs(thr) > 0.02) st.speedForward += thrustAcc * sdt; else st.speedForward *= Math.max(0, 1 - 0.18 * sdt);
    st.speedForward = Math.max(0, Math.min(maxSpd, st.speedForward));
    st.propellerSpinRad += (10 + st.speedForward * 1.8) * sdt;
    var cosP = Math.cos(st.pitchRad), sinP = Math.sin(st.pitchRad);
    st.vx = Math.sin(st.yawRad) * cosP * st.speedForward;
    st.vz = Math.cos(st.yawRad) * cosP * st.speedForward;
    var liftRatio = Math.min(1.35, (st.speedForward / Math.max(8, maxSpd * 0.38)) * (cfg.liftFactor || 1.0));
    var verticalLift = (liftRatio - 1.0) * 9.5 + sinP * st.speedForward;
    st.vy += (verticalLift - st.vy * 1.4) * Math.min(1, sdt * 4);
    st.x += st.vx * sdt; st.y += st.vy * sdt; st.z += st.vz * sdt;
    var gearClr = cfg.hasLandingGear !== false ? 1.0 : 0.55;
    var gY = sampleGroundY(st.x, st.z) + gearClr;
    if (st.y < gY) { st.y = gY; if (st.vy < 0) st.vy = 0; if (st.pitchRad < 0) st.pitchRad *= 0.7; st.rollRad *= 0.8; st.speedForward *= Math.max(0, 1 - 0.35 * sdt); }
  }

  function stepSpaceshipVehicle(st, cfg, thr, strafeIn, ascendIn, yawIn, pitchIn, rollIn, dt) {
    var sdt = Math.min(0.033, Math.max(0.001, dt));
    st.prevX = st.x; st.prevY = st.y; st.prevZ = st.z;
    st.yawRad -= yawIn * 1.15 * sdt;
    st.pitchRad = Math.max(-1.45, Math.min(1.45, st.pitchRad + pitchIn * 1.0 * sdt));
    st.rollRad += rollIn * 1.4 * sdt;
    var acc = Math.max(8, cfg.maxTorque || 22);
    var fx = Math.sin(st.yawRad), fz = Math.cos(st.yawRad), rx = Math.cos(st.yawRad), rz = -Math.sin(st.yawRad);
    st.vx += (fx * thr + rx * strafeIn) * acc * sdt;
    st.vz += (fz * thr + rz * strafeIn) * acc * sdt;
    st.vy += ascendIn * acc * sdt;
    var damp = Math.max(0, 1 - 1.35 * sdt);
    if (Math.abs(thr) < 0.02 && Math.abs(strafeIn) < 0.02) { st.vx *= damp; st.vz *= damp; }
    if (Math.abs(ascendIn) < 0.02) st.vy *= damp;
    var maxSpd = Math.max(6, cfg.maxSpeed || 36);
    var spMag = Math.hypot(st.vx, st.vy, st.vz);
    if (spMag > maxSpd) { var s = maxSpd / spMag; st.vx *= s; st.vy *= s; st.vz *= s; }
    st.speedForward = st.vx * fx + st.vz * fz;
    st.x += st.vx * sdt; st.y += st.vy * sdt; st.z += st.vz * sdt;
    st.propellerSpinRad += (6 + spMag * 0.8) * sdt;
  }

  function applyLocalGravityZone(vState, box, actorT3, actorHalfY) {
    if (!box || !box.enabled) return { inside: false, nextX: actorT3.x, nextY: actorT3.y, nextZ: actorT3.z };
    var dxV = vState.x - vState.prevX, dyV = vState.y - vState.prevY, dzV = vState.z - vState.prevZ;
    var yaw = vState.yawRad, cosY = Math.cos(-yaw), sinY = Math.sin(-yaw);
    var rx = actorT3.x - vState.prevX, ry = actorT3.y - vState.prevY, rz = actorT3.z - vState.prevZ;
    var lx = rx * cosY + rz * sinY, lz = -rx * sinY + rz * cosY;
    var hx = Math.max(1, (box.sx || 12) * 0.5), hy = Math.max(1, (box.sy || 6) * 0.5), hz = Math.max(1, (box.sz || 18) * 0.5);
    if (Math.abs(lx) > hx || Math.abs(ry) > hy || Math.abs(lz) > hz) return { inside: false, nextX: actorT3.x, nextY: actorT3.y, nextZ: actorT3.z };
    var nextX = actorT3.x + dxV, nextZ = actorT3.z + dzV;
    var floorY = vState.y - hy + 0.15 + actorHalfY;
    var nextY = Math.max(floorY, actorT3.y + dyV);
    return { inside: true, nextX: nextX, nextY: nextY, nextZ: nextZ };
  }

  function normalizeModelRoot3D(loadedRoot, targetSize) {
    var wrapper = new THREE.Group();
    loadedRoot.updateMatrixWorld(true);
    loadedRoot.traverse(function (obj) {
      if (obj.isSkinnedMesh && obj.skeleton) {
        try { obj.skeleton.update(); } catch (_) {}
      }
    });
    var box = new THREE.Box3().setFromObject(loadedRoot);
    if (box.isEmpty()) {
      loadedRoot.traverse(function (obj) {
        if (obj.isBone) {
          var wp = new THREE.Vector3();
          obj.getWorldPosition(wp);
          box.expandByPoint(wp);
        }
      });
    }
    if (!box.isEmpty()) {
      var size = new THREE.Vector3(), center = new THREE.Vector3();
      box.getSize(size); box.getCenter(center);
      var maxDim = Math.max(0.001, size.x, size.y, size.z);
      var tSz = targetSize || 1.0;
      var scale = tSz / maxDim;
      loadedRoot.scale.multiplyScalar(scale);
      var bottomOffsetY = -tSz * 0.5 - box.min.y * scale;
      loadedRoot.position.set(
        loadedRoot.position.x - center.x * scale,
        loadedRoot.position.y + bottomOffsetY,
        loadedRoot.position.z - center.z * scale
      );
    }
    wrapper.add(loadedRoot);
    wrapper.updateMatrixWorld(true);
    wrapper.traverse(function (obj) {
      if (obj.isSkinnedMesh && obj.skeleton) {
        try { obj.skeleton.update(); } catch (_) {}
      }
    });
    return wrapper;
  }

  function normalizeBoneKey3D(name) {
    return String(name || '')
      .replace(/^mixamorig\\d*[:_]?/i, '')
      .replace(/^armature[|/:._-]?/i, '')
      .replace(/^character[\\d_:.-]*/i, '')
      .replace(/^bip\\d*[_\\s-]*/i, '')
      .replace(/^[^|/:]+[|/:]/, '')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase()
      .trim();
  }

  function isHipOrRootBoneKey3D(nk) {
    return (
      nk === 'hips' ||
      nk === 'pelvis' ||
      nk === 'root' ||
      nk === 'rootnode' ||
      nk === 'rootmotion' ||
      nk === 'armature' ||
      nk === 'bip01'
    );
  }

  function retargetClipForRoot3D(clip, targetRoot, isPrimaryClip) {
    if (!clip || !targetRoot) return clip;
    var exactNames = new Set();
    var normalizedMap = new Map();
    var nodeByName = new Map();
    targetRoot.traverse(function (node) {
      if (node.name) {
        exactNames.add(node.name);
        nodeByName.set(node.name, node);
        var nk = normalizeBoneKey3D(node.name);
        if (nk && !normalizedMap.has(nk)) normalizedMap.set(nk, node.name);
      }
    });
    if (exactNames.size === 0) return clip;
    var remappedAny = false;
    var nextTracks = [];
    var rawTracks = clip.tracks || [];
    for (var ti = 0; ti < rawTracks.length; ti++) {
      var track = rawTracks[ti];
      var propMatch = track.name.match(/(\.(?:position|quaternion|scale|rotation|morphTargetInfluences|visible|opacity|color)(?:\[[^\]]+\])?)$/);
      var dotIdx = propMatch ? (track.name.length - propMatch[1].length) : track.name.lastIndexOf('.');
      if (dotIdx <= 0) { nextTracks.push(track); continue; }
      var targetNode = track.name.slice(0, dotIdx);
      var propPath = track.name.slice(dotIdx);
      var nk = normalizeBoneKey3D(targetNode);
      if (propPath === '.scale') {
        var scaleDestName = exactNames.has(targetNode) ? targetNode : normalizedMap.get(nk);
        var scaleDestObj = scaleDestName ? nodeByName.get(scaleDestName) : null;
        if (!scaleDestObj || scaleDestObj.isBone || isHipOrRootBoneKey3D(nk)) {
          remappedAny = true;
          continue;
        }
      }
      var finalNodeName = exactNames.has(targetNode) ? targetNode : normalizedMap.get(nk);
      if (!finalNodeName) {
        nextTracks.push(track);
        continue;
      }
      var resolvedNk = normalizeBoneKey3D(finalNodeName);
      var isHipPos = !isPrimaryClip && propPath === '.position' && isHipOrRootBoneKey3D(resolvedNk);
      var needsRename = finalNodeName !== targetNode;
      if (!needsRename && !isHipPos) {
        nextTracks.push(track);
        continue;
      }
      var cloned = track.clone();
      cloned.name = finalNodeName + propPath;
      if (isHipPos && cloned.values && cloned.values.length >= 3) {
        var destObj = nodeByName.get(finalNodeName);
        var restX = destObj ? destObj.position.x : 0;
        var restY = destObj ? destObj.position.y : cloned.values[1];
        var restZ = destObj ? destObj.position.z : 0;
        var srcBaseY = Math.abs(cloned.values[1]) > 1e-4 ? cloned.values[1] : 1;
        var ratioY = Math.abs(restY) > 1e-4 ? restY / srcBaseY : 1;
        var nextVals = new Float32Array(cloned.values.length);
        for (var vi = 0; vi + 2 < cloned.values.length; vi += 3) {
          nextVals[vi] = restX;
          nextVals[vi + 1] = cloned.values[vi + 1] * ratioY;
          nextVals[vi + 2] = restZ;
        }
        cloned.values = nextVals;
      }
      remappedAny = true;
      nextTracks.push(cloned);
    }
    if (!remappedAny) return clip;
    return new THREE.AnimationClip(clip.name, clip.duration, nextTracks, clip.blendMode);
  }

  // ---- Animación FSM Unificada 3D (sin eval) ----
  function evalAnimAtomic(raw, ctx) {
    var cond = String(raw || '').trim();
    if (!cond || cond === 'manual') return false;
    var low = cond.toLowerCase();
    if (cond === 'inWater' || cond === 'isInWater' || cond === 'swimming' || cond === 'inWater == true' || cond === 'isInWater == true') return Boolean(ctx.isInWater);
    if (cond === '!inWater' || cond === '!isInWater' || cond === '!swimming' || cond === 'inWater == false' || cond === 'isInWater == false') return !ctx.isInWater;
    var mwd = cond.match(/^waterDepth\\s*(>=|<=|>|<|==|!=)\\s*(-?\\d+(?:\\.\\d+)?)$/);
    if (mwd) {
      var wd = Number(ctx.waterDepth || 0), wv = Number(mwd[2]);
      if (mwd[1] === '>=') return wd >= wv; if (mwd[1] === '<=') return wd <= wv;
      if (mwd[1] === '>') return wd > wv; if (mwd[1] === '<') return wd < wv;
      if (mwd[1] === '!=') return wd !== wv; return wd === wv;
    }
    var miw = cond.match(/^(?:isInWater|inWater)\\s*(==|!=)\\s*(true|false)$/);
    if (miw) return miw[1] === '!=' ? String(Boolean(ctx.isInWater)) !== miw[2] : String(Boolean(ctx.isInWater)) === miw[2];
    if (low === 'falling' || low === 'isfalling' || low === 'isfalling == true') return !ctx.isGrounded && !ctx.isInWater && Number(ctx.vy || 0) <= 0.05;
    if (low === '!falling' || low === '!isfalling' || low === 'isfalling == false') return ctx.isGrounded || Boolean(ctx.isInWater) || Number(ctx.vy || 0) > 0.05;
    if (cond === 'animFinished' || cond === 'animFinished == true') {
      return Boolean(ctx.animFinished || (ctx.animProgress !== undefined && ctx.animProgress >= 0.99));
    }
    if (cond === '!animFinished' || cond === 'animFinished == false') {
      return !(ctx.animFinished || (ctx.animProgress !== undefined && ctx.animProgress >= 0.99));
    }
    if (cond === '!isGrounded') return !ctx.isGrounded;
    if (cond === 'isGrounded') return Boolean(ctx.isGrounded);
    if (cond.indexOf('!keyPressed:') === 0) { var kp1 = cond.slice(12).trim(); return kp1 ? !(ctx.justPressedKeys && ctx.justPressedKeys.has(kp1)) : false; }
    if (cond.indexOf('keyPressed:') === 0) { var kp2 = cond.slice(11).trim(); return kp2 ? Boolean(ctx.justPressedKeys && ctx.justPressedKeys.has(kp2)) : false; }
    if (cond.indexOf('!keyHeld:') === 0) { var k1 = cond.slice(9).trim(); return k1 ? !ctx.heldKeys.has(k1) : false; }
    if (cond.indexOf('keyHeld:') === 0) { var k2 = cond.slice(8).trim(); return k2 ? ctx.heldKeys.has(k2) : false; }
    var ms = cond.match(/^speed\\s*(>=|<=|>|<|==|!=)\\s*(-?\\d+(?:\\.\\d+)?)$/);
    if (ms) {
      var v1 = Number(ms[2]);
      if (ms[1] === '>=') return ctx.speed >= v1; if (ms[1] === '<=') return ctx.speed <= v1;
      if (ms[1] === '>') return ctx.speed > v1; if (ms[1] === '<') return ctx.speed < v1;
      if (ms[1] === '!=') return ctx.speed !== v1; return ctx.speed === v1;
    }
    var mvy = cond.match(/^vy\\s*(>=|<=|>|<|==|!=)\\s*(-?\\d+(?:\\.\\d+)?)$/);
    if (mvy) {
      var v2 = Number(mvy[2]);
      if (mvy[1] === '>=') return ctx.vy >= v2; if (mvy[1] === '<=') return ctx.vy <= v2;
      if (mvy[1] === '>') return ctx.vy > v2; if (mvy[1] === '<') return ctx.vy < v2;
      if (mvy[1] === '!=') return ctx.vy !== v2; return ctx.vy === v2;
    }
    var mg = cond.match(/^isGrounded\\s*(==|!=)\\s*(true|false)$/);
    if (mg) return mg[1] === '!=' ? String(ctx.isGrounded) !== mg[2] : String(ctx.isGrounded) === mg[2];
    if (cond.indexOf('var:') === 0) {
      var mv = cond.slice(4).match(/^([a-zA-Z0-9_]+)\\s*(>=|<=|>|<|==|!=)\\s*(.+)$/);
      if (mv) {
        var lv = ctx.variables && ctx.variables.has(mv[1]) ? ctx.variables.get(mv[1]) : 0;
        var rv = mv[3].trim(), ln = Number(lv), rn = Number(rv);
        if (!isNaN(ln) && !isNaN(rn)) {
          if (mv[2] === '>=') return ln >= rn; if (mv[2] === '<=') return ln <= rn;
          if (mv[2] === '>') return ln > rn; if (mv[2] === '<') return ln < rn;
          if (mv[2] === '!=') return ln !== rn; return ln === rn;
        }
        return mv[2] === '!=' ? String(lv) !== rv : String(lv) === rv;
      }
    }
    return false;
  }

  function evalAnimExpr3d(expr, ctx) {
    var trimmed = String(expr || '').trim();
    if (!trimmed || trimmed === 'manual') return false;
    return trimmed.split('||').some(function (grp) {
      var parts = grp.split('&&');
      return parts.length > 0 && parts.every(function (p) { return evalAnimAtomic(p, ctx); });
    });
  }

  function isTerminalNode3d(node) {
    var lbl = ((node.name || '') + ' ' + (node.clipName || '')).toLowerCase();
    var c = String(node.conditionExpr || '').toLowerCase();
    return c.indexOf('var:') >= 0 || c.indexOf('death') >= 0 || lbl.indexOf('death') >= 0 || lbl.indexOf('morir') >= 0 || lbl.indexOf('dead') >= 0;
  }

  function isAnySwimNode3d(node) {
    var lbl = ((node.name || '') + ' ' + (node.clipName || '')).toLowerCase();
    var c = String(node.conditionExpr || '').toLowerCase();
    return /(swim|nadar|nado|flot|float|tread)/.test(lbl) || c.indexOf('inwater') >= 0 || c.indexOf('swimming') >= 0;
  }
  function isSwimIdleNode3d(node) {
    if (!isAnySwimNode3d(node)) return false;
    var lbl = ((node.name || '') + ' ' + (node.clipName || '')).toLowerCase();
    return /(swim_?idle|swimidle|idle|reposo|quiet|flot|float|tread)/.test(lbl);
  }
  function isSwimMoveNode3d(node) { return isAnySwimNode3d(node) && !isSwimIdleNode3d(node); }
  function isLandAirTransInWater3d(expr, tgtNode) {
    var low = String(expr || '').toLowerCase();
    var tLow = tgtNode ? ((tgtNode.name || '') + ' ' + (tgtNode.clipName || '')).toLowerCase() : '';
    if (low.indexOf('water') >= 0 || low.indexOf('swim') >= 0 || /(swim|nadar|flot)/.test(tLow)) return false;
    return low.indexOf('isgrounded == false') >= 0 || low.indexOf('falling') >= 0 || low.indexOf('isfalling') >= 0 || /jump|salt|fall|caer/.test(tLow);
  }

  function isLocomotionNode3d(node, initialId) {
    if (node.id === initialId || isAnySwimNode3d(node)) return true;
    var lbl = ((node.name || '') + ' ' + (node.clipName || '')).toLowerCase();
    return /(idle|reposo|quiet|stand|walk|camin|andar|run|corr|sprint|move|mover)/.test(lbl);
  }

  function nodeTriggerMatches3d(node, ctx) {
    var key = String(node.triggerKey || '').trim();
    var cond = String(node.conditionExpr || '').trim();
    var hasCond = cond.length > 0 && cond !== 'manual';
    if (!key && !hasCond) return false;
    if (key) {
      var mode = node.triggerKeyMode || 'pressed';
      var okKey = mode === 'held' ? Boolean(ctx.heldKeys && ctx.heldKeys.has(key)) : Boolean(ctx.justPressedKeys && ctx.justPressedKeys.has(key));
      if (!okKey) return false;
    }
    if (hasCond && !evalAnimExpr3d(cond, ctx)) return false;
    return true;
  }

  function resolveSmartLocomotion3d(fsm, curNode, ctx) {
    var others = (fsm.states || []).filter(function (s) { return s.id !== curNode.id && !isAnySwimNode3d(s); });
    if (others.length === 0) return null;
    function byPat(re) {
      return others.find(function (s) { return re.test(((s.name || '') + ' ' + (s.clipName || '')).toLowerCase()); });
    }
    var idleN = byPat(/\\b(idle|reposo|quieto|quieta|stand|espera)\\b/) || others.find(function (s) { return s.id === fsm.initialStateId; }) || others[0];
    var walkN = byPat(/\\b(walk|caminar|camina|andar|anda|trotar|move|mover)\\b/);
    var runN = byPat(/\\b(run|correr|corre|sprint|dash_move)\\b/);
    var runMatched = false;
    if (runN) {
      if (runN.triggerKey) {
        var rm = runN.triggerKeyMode || 'held';
        runMatched = rm === 'held' ? Boolean(ctx.heldKeys && ctx.heldKeys.has(runN.triggerKey)) : Boolean(ctx.justPressedKeys && ctx.justPressedKeys.has(runN.triggerKey));
      }
      if (!runMatched && runN.conditionExpr && runN.conditionExpr !== 'manual') runMatched = evalAnimExpr3d(runN.conditionExpr, ctx);
      if (!runMatched) {
        runMatched = (fsm.transitions || []).some(function (t) {
          return t.toStateId === runN.id && t.conditionExpr && t.conditionExpr !== 'manual' && evalAnimExpr3d(t.conditionExpr, ctx);
        });
      }
    }
    var sprintHeld = Boolean(ctx.heldKeys && (ctx.heldKeys.has('ShiftLeft') || ctx.heldKeys.has('ShiftRight')));
    if (!(ctx.speed > 0.1)) return idleN || null;
    if (runN && (runMatched || sprintHeld || ctx.speed > 5.5 || !walkN)) return runN;
    if (walkN) return walkN;
    return runN || idleN || null;
  }

  function shouldAutoReturn3d(node, ctx) {
    var mode = node.returnMode || 'none';
    if (mode === 'none') return false;
    var trigKey = String(node.triggerKey || '').trim();
    if (trigKey && (node.triggerKeyMode || 'pressed') !== 'held' && ctx.justPressedKeys && ctx.justPressedKeys.has(trigKey)) return false;
    var on = node.returnOn || 'auto';
    if (on === 'auto') {
      if (trigKey && node.triggerKeyMode === 'held') on = 'keyReleased';
      else if (/jump|salt|fall|caer|aire|air/.test(((node.name || '') + ' ' + (node.clipName || '')).toLowerCase())) on = 'grounded';
      else if (node.loopMode === 'LoopOnce' || trigKey) on = 'animFinished';
      else return false;
    }
    if (on === 'grounded') return Boolean((ctx.isGrounded || ctx.isInWater) && Number(ctx.vy || 0) <= 0.15);
    if (on === 'animFinished') return Boolean(ctx.animFinished || (ctx.animProgress !== undefined && ctx.animProgress >= 0.99));
    if (on === 'keyReleased') return trigKey ? !(ctx.heldKeys && ctx.heldKeys.has(trigKey)) : false;
    return false;
  }

  function safeClip3d(node) {
    return String((node && (node.clipName || node.name)) || 'idle').trim();
  }

  function stepAnimFsm3d(fsm, curState, ctx) {
    if (!fsm || !fsm.states || fsm.states.length === 0) return null;
    var cur = fsm.states.find(function (s) { return s.name === curState || s.id === curState; });
    if (!cur) {
      cur = fsm.states.find(function (s) { return s.id === fsm.initialStateId; }) || fsm.states[0];
      return { changed: true, stateName: cur.name, clipName: safeClip3d(cur), assetId: cur.assetId || null, timeScale: Math.max(0.1, cur.timeScale || 1), loopMode: cur.loopMode || 'LoopRepeat', blendDuration: 0.15, node: cur };
    }
    function mkRes(nxt, blend) {
      return { changed: true, stateName: nxt.name, clipName: safeClip3d(nxt), assetId: nxt.assetId || null, timeScale: Math.max(0.1, nxt.timeScale || 1), loopMode: nxt.loopMode || 'LoopRepeat', blendDuration: Math.max(0.05, blend || 0.18), node: nxt };
    }
    var trs = fsm.transitions || [];
    var curTerm = isTerminalNode3d(cur);
    function checkList(list, blockLandAir) {
      for (var i = 0; i < list.length; i++) {
        var tr = list[i];
        var nxt = fsm.states.find(function (s) { return s.id === tr.toStateId; });
        if (blockLandAir && isLandAirTransInWater3d(tr.conditionExpr, nxt)) continue;
        if (!evalAnimExpr3d(tr.conditionExpr, ctx)) continue;
        if (nxt && nxt.id !== cur.id) return mkRes(nxt, tr.blendDuration || 0.22);
      }
      return null;
    }
    var wTerm = trs.filter(function (t) {
      var ceLow = String(t.conditionExpr || '').toLowerCase();
      return t.fromStateId === '*' && t.toStateId !== cur.id && (ceLow.indexOf('var:') >= 0 || ceLow.indexOf('death') >= 0 || ceLow.indexOf('<= 0') >= 0);
    });
    var r1 = checkList(wTerm, false);
    if (r1) return r1;
    for (var ti = 0; ti < fsm.states.length; ti++) {
      var stT = fsm.states[ti];
      if (stT.id !== cur.id && stT.fromAnyState && isTerminalNode3d(stT) && nodeTriggerMatches3d(stT, ctx)) return mkRes(stT, 0.15);
    }
    if (!curTerm) {
      for (var ai = 0; ai < fsm.states.length; ai++) {
        var stA = fsm.states[ai];
        if (stA.id !== cur.id && stA.fromAnyState && !isTerminalNode3d(stA) && !(ctx.isInWater && isLandAirTransInWater3d(stA.conditionExpr, stA)) && nodeTriggerMatches3d(stA, ctx)) return mkRes(stA, 0.12);
      }
    }
    if (!curTerm && ctx.isInWater) {
      var swIdle = fsm.states.find(isSwimIdleNode3d), swMove = fsm.states.find(isSwimMoveNode3d);
      var desSw = ctx.speed > 0.15 ? (swMove || swIdle) : (swIdle || swMove);
      if (desSw && desSw.id !== cur.id) {
        if (isAnySwimNode3d(cur) || isLocomotionNode3d(cur, fsm.initialStateId) || /jump|salt|fall|caer/.test(((cur.name || '') + ' ' + (cur.clipName || '')).toLowerCase())) {
          return mkRes(desSw, 0.18);
        }
      } else if (!swIdle && !swMove && ctx.speed <= 0.18 && /(walk|camin|andar|run|corr|jump|salt|fall|caer)/i.test((cur.name || '') + ' ' + (cur.clipName || ''))) {
        var idleFb = fsm.states.find(function (s) { return /\\b(idle|reposo|quieto|quieta|stand)\\b/i.test((s.name || '') + ' ' + (s.clipName || '')); }) || fsm.states.find(function (s) { return s.id === fsm.initialStateId; });
        if (idleFb && idleFb.id !== cur.id) return mkRes(idleFb, 0.18);
      }
    } else if (!curTerm && !ctx.isInWater && isAnySwimNode3d(cur)) {
      var dOut = trs.filter(function (t) { return t.fromStateId === cur.id && t.toStateId !== cur.id; });
      var rOut = checkList(dOut, false);
      if (rOut) return rOut;
      var smartL = resolveSmartLocomotion3d(fsm, cur, ctx);
      if (smartL && smartL.id !== cur.id) return mkRes(smartL, 0.2);
    }
    var direct = trs.filter(function (t) { return t.fromStateId === cur.id && t.toStateId !== cur.id; });
    var r2 = checkList(direct, Boolean(ctx.isInWater));
    if (r2) return r2;
    if (!curTerm && isLocomotionNode3d(cur, fsm.initialStateId)) {
      for (var li = 0; li < fsm.states.length; li++) {
        var stL = fsm.states[li];
        if (stL.id !== cur.id && !stL.fromAnyState && !(ctx.isInWater && isLandAirTransInWater3d(stL.conditionExpr, stL)) && nodeTriggerMatches3d(stL, ctx)) return mkRes(stL, 0.12);
      }
    }
    var wGen = trs.filter(function (t) { return t.fromStateId === '*' && t.toStateId !== cur.id && wTerm.indexOf(t) < 0; });
    var r3 = checkList(wGen, Boolean(ctx.isInWater));
    if (r3) return r3;
    if (shouldAutoReturn3d(cur, ctx)) {
      var ret = null;
      if (cur.returnMode === 'state' && cur.returnStateId) ret = fsm.states.find(function (s) { return s.id === cur.returnStateId; }) || null;
      else if (cur.returnMode === 'idle') ret = fsm.states.find(function (s) { return /\\b(idle|reposo|quieto|quieta|stand)\\b/i.test((s.name || '') + ' ' + (s.clipName || '')); }) || fsm.states.find(function (s) { return s.id === fsm.initialStateId; }) || fsm.states[0];
      else if (cur.returnMode === 'smart_locomotion') ret = ctx.isInWater ? (fsm.states.find(ctx.speed > 0.15 ? isSwimMoveNode3d : isSwimIdleNode3d) || resolveSmartLocomotion3d(fsm, cur, ctx)) : resolveSmartLocomotion3d(fsm, cur, ctx);
      if (ret && ret.id !== cur.id) return mkRes(ret, 0.15);
    }
    return { changed: false, stateName: cur.name, clipName: safeClip3d(cur), assetId: cur.assetId || null, timeScale: Math.max(0.1, cur.timeScale || 1), loopMode: cur.loopMode || 'LoopRepeat', blendDuration: 0.25, node: cur };
  }

  // ---- NavMesh A* ----
  function findAStarPath(navMesh, startX, startZ, goalX, goalZ) {
    if (!navMesh || !navMesh.cols || !navMesh.rows) return [{ x: goalX, y: 0, z: goalZ }];
    var cs = navMesh.cellSize || 1.2, cols = navMesh.cols, rows = navMesh.rows;
    function toCell(wx, wz) {
      return { c: Math.max(0, Math.min(cols - 1, Math.floor((wx - navMesh.originX) / cs))), r: Math.max(0, Math.min(rows - 1, Math.floor((wz - navMesh.originZ) / cs))) };
    }
    var sc = toCell(startX, startZ), gc = toCell(goalX, goalZ);
    var startIdx = sc.r * cols + sc.c, goalIdx = gc.r * cols + gc.c;
    if (startIdx === goalIdx) return [{ x: goalX, y: navMesh.heights[goalIdx] || 0, z: goalZ }];
    var open = [startIdx], cameFrom = new Int32Array(cols * rows).fill(-1);
    var gScore = new Float32Array(cols * rows).fill(1e9), fScore = new Float32Array(cols * rows).fill(1e9), closed = new Uint8Array(cols * rows);
    gScore[startIdx] = 0; fScore[startIdx] = Math.hypot(gc.c - sc.c, gc.r - sc.r);
    var dirs = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.414],[-1,1,1.414],[1,-1,1.414],[-1,-1,1.414]], guard = 0;
    while (open.length > 0 && guard++ < 4000) {
      var bestPos = 0;
      for (var i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
      var curr = open.splice(bestPos, 1)[0];
      if (curr === goalIdx) {
        var pts = [], trace = curr;
        while (trace !== -1 && trace !== startIdx) {
          var tr = Math.floor(trace / cols), tc = trace % cols;
          pts.unshift({ x: navMesh.originX + (tc + 0.5) * cs, y: navMesh.heights[trace] || 0, z: navMesh.originZ + (tr + 0.5) * cs });
          trace = cameFrom[trace];
        }
        pts.push({ x: goalX, y: navMesh.heights[goalIdx] || 0, z: goalZ });
        return pts;
      }
      closed[curr] = 1;
      var cr = Math.floor(curr / cols), cc = curr % cols;
      for (var d = 0; d < dirs.length; d++) {
        var nc = cc + dirs[d][0], nr = cr + dirs[d][1];
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        var ni = nr * cols + nc;
        if (closed[ni] || (navMesh.walkable[ni] === 0 && ni !== goalIdx)) continue;
        var tg = gScore[curr] + dirs[d][2];
        if (tg < gScore[ni]) {
          cameFrom[ni] = curr; gScore[ni] = tg; fScore[ni] = tg + Math.hypot(gc.c - nc, gc.r - nr);
          if (open.indexOf(ni) < 0) open.push(ni);
        }
      }
    }
    return [{ x: goalX, y: 0, z: goalZ }];
  }

  function compileUserScript3D(scriptAsset) {
    if (!scriptAsset || scriptAsset.kind !== 'script') return null;
    var raw = String(scriptAsset.code || '');
    var commentParams = {};
    var pmRe = /\\/\\/\\s*@param\\s+([a-zA-Z0-9_]+)\\s*:\\s*(number|boolean|string)\\s*=\\s*([^\\r\\n]+)/g;
    var pm;
    while ((pm = pmRe.exec(raw)) !== null) {
      var pk = pm[1], pt = pm[2], pv = pm[3].trim();
      commentParams[pk] = pt === 'number' ? (Number(pv) || 0) : pt === 'boolean' ? pv === 'true' : pv.replace(/^['"]|['"]$/g, '');
    }
    var cleaned = raw
      .replace(/^\\s*import\\s+[\\s\\S]*?\\s+from\\s+['"][^'"]+['"];?\\s*$/gm, '')
      .replace(/^\\s*import\\s+['"][^'"]+['"];?\\s*$/gm, '')
      .replace(/^\\s*export\\s*\\{[^}]*\\};?\\s*$/gm, '')
      .replace(/^\\s*export\\s+default\\s+/gm, 'var __nexusDefaultExport = ')
      .replace(/^\\s*export\\s+(async\\s+)?function\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/gm, function (_m, ak, fnN) { return (ak ? 'async ' : '') + 'function ' + fnN; })
      .replace(/^\\s*export\\s+class\\s+/gm, 'class ')
      .replace(/^\\s*export\\s+(const|let|var)\\s+/gm, '$1 ');
    var fnNames = new Set(['onStart', 'onUpdate', 'onCollisionEnter', 'onClick', 'onDestroy']);
    var fnRe = /(?:export\\s+)?(?:async\\s+)?function\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\\s*\\(/g;
    var mFn;
    while ((mFn = fnRe.exec(raw)) !== null) fnNames.add(mFn[1]);
    var vrRe = /(?:^|\\n)\\s*(?:export\\s+)?(?:const|let|var)\\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\\s*=/g;
    while ((mFn = vrRe.exec(raw)) !== null) {
      if (mFn[1] !== 'params' && mFn[1] !== '__nexusDefaultExport') fnNames.add(mFn[1]);
    }
    var autoExpose = Array.from(fnNames).map(function (n) {
      return 'try { if (typeof ' + n + ' === "function" && typeof result[' + JSON.stringify(n) + '] !== "function") result[' + JSON.stringify(n) + '] = ' + n + '; } catch (_) {}';
    }).join('\\n');
    var wrapped = '"use strict";\\nvar exports = {};\\nvar module = { exports: exports };\\nvar __nexusDefaultExport = undefined;\\n' + cleaned +
      '\\nvar result = {};' +
      '\\nif (typeof __nexusDefaultExport === "object" && __nexusDefaultExport !== null) { Object.assign(result, __nexusDefaultExport); }' +
      '\\nelse if (typeof __nexusDefaultExport === "function") {' +
      '\\n  var _pr = __nexusDefaultExport.prototype;' +
      '\\n  if (_pr && (typeof _pr.onStart === "function" || typeof _pr.onUpdate === "function" || typeof _pr.onCollisionEnter === "function")) {' +
      '\\n    try { var _ins = new __nexusDefaultExport(); if (_ins && typeof _ins === "object") { Object.assign(result, _ins); Object.getOwnPropertyNames(_pr).forEach(function (_k) { if (_k !== "constructor" && typeof _pr[_k] === "function" && !result[_k]) result[_k] = _pr[_k].bind(_ins); }); } } catch (_) {}' +
      '\\n  } else { result.onUpdate = __nexusDefaultExport; }' +
      '\\n}' +
      '\\nif (module.exports && typeof module.exports === "object" && Object.keys(module.exports).length > 0) Object.assign(result, module.exports);' +
      '\\ntry { if (typeof params === "object" && params !== null && !result.params) result.params = params; } catch (_) {}' +
      '\\n' + autoExpose + '\\nreturn result;';
    try {
      var hooks = new Function(wrapped)() || {};
      if (Object.keys(commentParams).length > 0) {
        hooks.params = Object.assign({}, commentParams, hooks.params && typeof hooks.params === 'object' ? hooks.params : {});
      }
      return { id: scriptAsset.id, name: scriptAsset.name, hooks: hooks };
    } catch (err) {
      console.warn('[NEXUS Script Error]', scriptAsset.name, err);
      return { id: scriptAsset.id, name: scriptAsset.name, hooks: Object.keys(commentParams).length > 0 ? { params: commentParams } : {}, error: err instanceof Error ? err.message : String(err) };
    }
  }

  var OFFLINE_ASSETS = (typeof window !== 'undefined' && window.__NEXUS_OFFLINE_ASSETS__) ? window.__NEXUS_OFFLINE_ASSETS__ : {};
  var IS_FILE_PROTOCOL = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';

  function dataUrlToArrayBuffer3D(dataUrl) {
    var comma = String(dataUrl).indexOf(',');
    var meta = comma >= 0 ? dataUrl.slice(0, comma) : '';
    var payload = comma >= 0 ? dataUrl.slice(comma + 1) : String(dataUrl);
    if (meta.indexOf(';base64') >= 0) {
      var bin = atob(payload);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }
    var decoded = decodeURIComponent(payload);
    var out = new Uint8Array(decoded.length);
    for (var j = 0; j < decoded.length; j++) out[j] = decoded.charCodeAt(j) & 0xff;
    return out.buffer;
  }

  async function loadGameData3D() {
    if (!IS_FILE_PROTOCOL) {
      try {
        var r = await fetch('data/game.json');
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    if (typeof window !== 'undefined' && window.__NEXUS_GAME_DATA__) {
      return window.__NEXUS_GAME_DATA__;
    }
    throw new Error('No se pudo cargar data/game.json ni el respaldo local.');
  }

  async function boot() {
    if (window.NexusPortal) {
      await window.NexusPortal.init();
      if (window.NexusPortal.loadingProgress) window.NexusPortal.loadingProgress(5);
    }
    var gameData = await loadGameData3D();
    if (window.NexusPortal && window.NexusPortal.loadingProgress) window.NexusPortal.loadingProgress(25);
    var scenes = gameData.scenes || [];
    var stageWrap = document.getElementById('nx-stage-wrap');
    var hudScoreBox = document.getElementById('nx-score-box');
    var scoreSpan = document.getElementById('nx-score');
    var pauseBtn = document.getElementById('nx-pause-btn');
    var resumeBtn = document.getElementById('nx-resume-btn');
    var pauseOverlay = document.getElementById('nx-pause-overlay');
    var fsBtn = document.getElementById('nx-fs-btn');

    var audioBuses = Object.assign({ master: 1, music: 0.8, sfx: 1, ui: 1, muted: { master: false, music: false, sfx: false, ui: false } }, gameData.audioBuses || {});
    var portalPaused = false;
    var portalMuted = false;
    var audioCtx = null;
    var assetMap = new Map();
    (gameData.assets || []).forEach(function (a) { assetMap.set(a.id, a); });
    var audioBuffers = new Map();
    var currentMusic = null;

    function syncPortalMute3D() {
      if (typeof document !== 'undefined' && document.querySelectorAll) {
        document.querySelectorAll('audio, video').forEach(function (el) {
          if (portalMuted) {
            if (el.__nxUserMuted === undefined) el.__nxUserMuted = Boolean(el.muted);
            el.muted = true;
          } else if (el.__nxUserMuted !== undefined) {
            el.muted = el.__nxUserMuted;
            delete el.__nxUserMuted;
          }
        });
      }
      if (currentMusic && currentMusic.gain && currentMusic.gain.gain) {
        currentMusic.gain.gain.value = currentMusic.vol * channelGain('music');
      }
      if (audioCtx) {
        if (portalMuted && audioCtx.state === 'running') {
          try { audioCtx.suspend(); } catch (_) {}
        } else if (!portalMuted && audioCtx.state === 'suspended') {
          try { audioCtx.resume(); } catch (_) {}
        }
      }
    }

    window.addEventListener('nx-portal-pause', function () {
      if (!portalPaused) {
        portalPaused = true;
        if (typeof heldKeys !== 'undefined') heldKeys.clear();
        if (typeof justPressed !== 'undefined') justPressed.clear();
        if (typeof fsmJustPressed !== 'undefined') fsmJustPressed.clear();
        if (typeof touchAxis !== 'undefined') { touchAxis.x = 0; touchAxis.y = 0; }
        if (typeof touchBtns !== 'undefined') { touchBtns.jump = false; touchBtns.action = false; touchBtns.dash = false; }
        if (typeof orbitDrag !== 'undefined') orbitDrag.active = false;
        if (typeof rulesStore3D !== 'undefined' && rulesStore3D && rulesStore3D.eventQueue) {
          rulesStore3D.eventQueue.push({ event: 'portal.paused' });
        }
      }
      if (!portalMuted) {
        portalMuted = true;
        syncPortalMute3D();
      }
    });
    window.addEventListener('nx-portal-resume', function () {
      if (portalPaused) {
        portalPaused = false;
        if (typeof rulesStore3D !== 'undefined' && rulesStore3D && rulesStore3D.eventQueue) {
          rulesStore3D.eventQueue.push({ event: 'game.resumed' });
        }
      }
      if (portalMuted) {
        portalMuted = false;
        syncPortalMute3D();
      }
    });
    window.addEventListener('nx-portal-event', function (e) {
      var evType = e && e.detail && e.detail.type;
      if ((evType === 'adClosed' || evType === 'rewarded' || evType === 'adFailed') && typeof rulesStore3D !== 'undefined' && rulesStore3D && rulesStore3D.eventQueue) {
        rulesStore3D.eventQueue.push({ event: 'portal.' + evType });
      }
    });

    function getAudioCtx() {
      if (!audioCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === 'suspended' && !portalMuted) audioCtx.resume().catch(function () {});
      return audioCtx;
    }

    function channelGain(ch) {
      if (portalMuted || (audioBuses.muted && (audioBuses.muted.master || audioBuses.muted[ch]))) return 0;
      return Math.max(0, (audioBuses.master || 1) * (audioBuses[ch] !== undefined ? audioBuses[ch] : 1));
    }

    async function loadAudioBuffer(assetId) {
      if (audioBuffers.has(assetId)) return audioBuffers.get(assetId);
      var meta = assetMap.get(assetId);
      var ctx = getAudioCtx();
      if (!meta || !ctx) return null;
      var ab = null;
      if (!IS_FILE_PROTOCOL) {
        try {
          var r = await fetch(meta.path);
          if (r.ok) ab = await r.arrayBuffer();
        } catch (_) {}
      }
      if (!ab && OFFLINE_ASSETS[assetId]) {
        ab = dataUrlToArrayBuffer3D(OFFLINE_ASSETS[assetId]);
      }
      if (!ab) return null;
      var decoded = await ctx.decodeAudioData(ab);
      audioBuffers.set(assetId, decoded);
      return decoded;
    }

    function updateAudioListener3D(x, y, z) {
      var ctx = audioCtx;
      if (!ctx || !ctx.listener) return;
      try {
        if (ctx.listener.positionX) {
          ctx.listener.positionX.value = x;
          ctx.listener.positionY.value = y;
          ctx.listener.positionZ.value = z;
        } else if (ctx.listener.setPosition) {
          ctx.listener.setPosition(x, y, z);
        }
      } catch (_) {}
    }

    async function playSfx(assetIdOrPreset, vol, spatialOpts) {
      var ctx = getAudioCtx();
      if (!ctx) return;
      var gainVal = (vol !== undefined ? vol : 0.8) * channelGain('sfx');
      if (gainVal <= 0.001) return;
      var outNode = ctx.destination;
      if (spatialOpts && typeof spatialOpts.x === 'number' && typeof ctx.createPanner === 'function') {
        try {
          var pan = ctx.createPanner();
          pan.panningModel = 'HRTF';
          pan.distanceModel = 'inverse';
          pan.refDistance = 3;
          pan.maxDistance = 42;
          pan.rolloffFactor = 1.1;
          if (pan.positionX) {
            pan.positionX.value = spatialOpts.x;
            pan.positionY.value = spatialOpts.y || 0;
            pan.positionZ.value = spatialOpts.z || 0;
          } else if (pan.setPosition) {
            pan.setPosition(spatialOpts.x, spatialOpts.y || 0, spatialOpts.z || 0);
          }
          pan.connect(ctx.destination);
          outNode = pan;
        } catch (_) { outNode = ctx.destination; }
      }
      if (assetMap.has(assetIdOrPreset)) {
        var buf = await loadAudioBuffer(assetIdOrPreset);
        if (!buf) return;
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var g = ctx.createGain();
        g.gain.value = gainVal;
        src.connect(g); g.connect(outNode);
        src.start(0);
      } else {
        var osc = ctx.createOscillator(), g2 = ctx.createGain();
        osc.type = assetIdOrPreset === 'hit' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(assetIdOrPreset === 'jump' ? 320 : assetIdOrPreset === 'coin' ? 880 : 520, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(assetIdOrPreset === 'jump' ? 580 : 1240, ctx.currentTime + 0.12);
        g2.gain.setValueAtTime(Math.min(0.4, gainVal * 0.3), ctx.currentTime);
        g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
        osc.connect(g2); g2.connect(outNode);
        osc.start(); osc.stop(ctx.currentTime + 0.17);
      }
    }

    function stopMusic(fadeSec) {
      if (!currentMusic) return;
      var old = currentMusic;
      currentMusic = null;
      var dur = fadeSec !== undefined ? fadeSec : 0.4;
      if (dur > 0.05 && audioCtx && old.gain && old.gain.gain) {
        try {
          var t0 = audioCtx.currentTime;
          old.gain.gain.cancelScheduledValues(t0);
          old.gain.gain.setValueAtTime(Math.max(0.0001, old.gain.gain.value), t0);
          old.gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);
          setTimeout(function () { try { old.source.stop(); } catch (_) {} }, Math.round(dur * 1000) + 60);
          return;
        } catch (_) {}
      }
      if (old.source) { try { old.source.stop(); } catch (_) {} }
    }

    async function playMusic(assetId, vol, loop) {
      if (currentMusic && currentMusic.assetId === assetId) return;
      stopMusic(1.5);
      var ctx = getAudioCtx();
      var buf = await loadAudioBuffer(assetId);
      if (!ctx || !buf) return;
      var src = ctx.createBufferSource();
      src.buffer = buf; src.loop = loop !== false;
      var g = ctx.createGain();
      var targetVol = Math.max(0.0001, (vol !== undefined ? vol : 0.8) * channelGain('music'));
      var t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(targetVol, t0 + 1.5);
      src.connect(g); g.connect(ctx.destination);
      src.start(0);
      currentMusic = { assetId: assetId, source: src, gain: g, vol: vol !== undefined ? vol : 0.8 };
    }

    function getMaxDpr3D(sc) {
      var perf = (sc && (sc.performanceProfile || (sc.renderQuality && sc.renderQuality.performanceMode))) || 'balanced_60';
      if (perf === 'ultra_fast') return 1;
      if (perf === 'high_quality') return 2;
      return 1.5;
    }

    var software = detectSoftwareWebGL();
    var initMaxDpr3D = getMaxDpr3D(scenes[0]);
    var currentActiveDpr3D = software ? 1 : Math.min(window.devicePixelRatio || 1, initMaxDpr3D);
    var webgl = new THREE.WebGLRenderer({ antialias: !software && initMaxDpr3D > 1, powerPreference: 'high-performance' });
    webgl.setPixelRatio(currentActiveDpr3D);
    webgl.outputColorSpace = THREE.SRGBColorSpace;
    webgl.toneMapping = THREE.ACESFilmicToneMapping;
    webgl.toneMappingExposure = 1.05;
    webgl.shadowMap.enabled = !software;
    webgl.shadowMap.type = THREE.PCFSoftShadowMap;
    stageWrap.appendChild(webgl.domElement);

    var threeScene = new THREE.Scene();
    if (EXT.RoomEnvironment) {
      var pmrem = new THREE.PMREMGenerator(webgl);
      var re = new EXT.RoomEnvironment();
      threeScene.environment = pmrem.fromScene(re, 0.04).texture;
      re.dispose(); pmrem.dispose();
    }
    var camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 450);

    var lastBufW3D = 0, lastBufH3D = 0, lastBufDpr3D = currentActiveDpr3D;
    function resizeRenderer(forceRenderNow) {
      var w = Math.max(100, Math.round(stageWrap.clientWidth || window.innerWidth));
      var h = Math.max(100, Math.round(stageWrap.clientHeight || window.innerHeight));
      var dprChanged = Math.abs(currentActiveDpr3D - lastBufDpr3D) >= 0.05;
      if (w === lastBufW3D && h === lastBufH3D && !dprChanged) return;
      lastBufW3D = w;
      lastBufH3D = h;
      if (dprChanged) {
        lastBufDpr3D = currentActiveDpr3D;
        webgl.setPixelRatio(currentActiveDpr3D);
      }
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      webgl.setSize(w, h);
      if (forceRenderNow && activeSim) {
        webgl.render(threeScene, camera);
      }
    }
    resizeRenderer(false);
    window.addEventListener('resize', function () { resizeRenderer(true); });

    var compiledScripts = new Map();
    (gameData.scripts || []).forEach(function (sc) {
      var c = compileUserScript3D(sc);
      if (c) compiledScripts.set(sc.id, c);
    });
    var prefabMap3D = new Map();
    (gameData.prefabs || []).forEach(function (pf) { prefabMap3D.set(pf.id, pf); });

    var rulesStore3D = nxCreateRulesStore(scenes, gameData.variables || []);
    var variables = rulesStore3D.variables;
    if (!variables.has('puntos')) variables.set('puntos', 0);
    if (!variables.has('salud')) variables.set('salud', 100);
    rulesStore3D.prevVariables = new Map(variables);

    var paused = false;
    function isPaused3D() {
      return Boolean(paused || portalPaused);
    }
    function setPaused(p) {
      var prevP = paused;
      paused = Boolean(p);
      if (pauseOverlay) pauseOverlay.classList.toggle('hidden', !paused);
      if (window.NexusPortal) {
        if (paused) window.NexusPortal.gameplayStop();
        else window.NexusPortal.gameplayStart();
      }
      if (prevP !== paused) {
        rulesStore3D.eventQueue.push({ event: paused ? 'game.paused' : 'game.resumed' });
      }
    }
    if (pauseBtn) pauseBtn.addEventListener('click', function () { setPaused(!paused); });
    if (resumeBtn) resumeBtn.addEventListener('click', function () { setPaused(false); });
    if (fsBtn) fsBtn.addEventListener('click', function () {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {});
      else document.exitFullscreen().catch(function () {});
    });

    var uiOverlay = document.createElement('div');
    uiOverlay.id = 'nx-ui-widgets-layer';
    uiOverlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:15;overflow:hidden;';
    var hpBarsHost3D = document.createElement('div');
    hpBarsHost3D.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:18;';
    var widgetsHost = document.createElement('div');
    widgetsHost.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    var dynWidgetsHost = document.createElement('div');
    dynWidgetsHost.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:35;';
    dynWidgetsHost.addEventListener('click', function (ev) {
      var tgt = ev.target && ev.target.closest ? ev.target.closest('[data-nexus-action]') : null;
      if (!tgt) return;
      var act = tgt.getAttribute('data-nexus-action') || '';
      var prm = tgt.getAttribute('data-nexus-param') || '';
      var val = tgt.getAttribute('data-nexus-value') || '';
      if (act === 'pause.toggle') setPaused(!paused);
      else if (act === 'fullscreen.toggle') {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {});
        else document.exitFullscreen().catch(function () {});
      }
      else if (act === 'ui.closeSelf') {
        var box = tgt.closest('[data-nx-widget]');
        if (box) box.style.display = 'none';
      }
      else if (act === 'scene.restart' && currentScene) loadScene3D(currentScene.id);
      else if (act === 'scene.load') loadScene3D(prm);
      else if (act === 'audio.play') playSfx(prm || 'coin', Number(val || 0.8));
      else if (act === 'var.add' && activeSim) activeSim.variables.set(prm, Number(activeSim.variables.get(prm) || 0) + Number(val || 1));
      else if (act === 'var.set' && activeSim) activeSim.variables.set(prm, isNaN(Number(val)) ? val : Number(val));
      else if (act === 'event.emit' && activeSim) activeSim.queuedEvents.push(prm);
      else if (act === 'dialogue.start') startDialogue3D(prm);
      refreshWidgetsDom(true);
    });
    var toastHost = document.createElement('div');
    toastHost.style.cssText = 'position:absolute;top:16px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;z-index:45;';
    var dialogueHost3D = document.createElement('div');
    dialogueHost3D.style.cssText = 'position:absolute;left:50%;bottom:24px;transform:translateX(-50%);width:min(680px,92%);pointer-events:auto;z-index:55;display:none;';
    var rulesOverlayHost3D = document.createElement('div');
    rulesOverlayHost3D.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:60;overflow:hidden;';
    uiOverlay.appendChild(hpBarsHost3D);
    uiOverlay.appendChild(widgetsHost);
    uiOverlay.appendChild(dynWidgetsHost);
    uiOverlay.appendChild(toastHost);
    uiOverlay.appendChild(dialogueHost3D);
    uiOverlay.appendChild(rulesOverlayHost3D);
    document.getElementById('nx-root').appendChild(uiOverlay);

    var i18nCfg3D = gameData.i18n || { defaultLocale: 'es', autoDetectBrowser: true, entries: {} };
    var activeLocale3D = i18nCfg3D.defaultLocale || 'es';
    if (i18nCfg3D.autoDetectBrowser) {
      var portalLang3D = (window.NexusPortal && window.NexusPortal.getLang) ? String(window.NexusPortal.getLang() || '').toLowerCase().slice(0, 2) : '';
      var navLang3D = typeof navigator !== 'undefined' ? String(navigator.language || '').toLowerCase().slice(0, 2) : '';
      var pickedLang3D = (portalLang3D === 'es' || portalLang3D === 'en' || portalLang3D === 'pt') ? portalLang3D : navLang3D;
      if (pickedLang3D === 'es' || pickedLang3D === 'en' || pickedLang3D === 'pt') activeLocale3D = pickedLang3D;
    }
    var dataTables3D = gameData.dataTables || [];
    var dialogues3D = gameData.dialogues || [];
    var activeDialogue3D = null;

    function t3D(key) {
      var ent = i18nCfg3D && i18nCfg3D.entries ? i18nCfg3D.entries[key] : null;
      if (!ent) return key;
      return ent[activeLocale3D] || ent[i18nCfg3D.defaultLocale || 'es'] || ent.es || ent.en || ent.pt || key;
    }
    function queryDataTable3D(tableRef, rowKey) {
      var tbl = dataTables3D.find(function (tb) { return tb.id === tableRef || String(tb.name || '').toLowerCase() === String(tableRef || '').toLowerCase(); });
      if (!tbl) return null;
      if (rowKey === undefined || rowKey === null || rowKey === '') return tbl.rows || [];
      if (typeof rowKey === 'number') return (tbl.rows && tbl.rows[rowKey]) || null;
      var m = (tbl.rows || []).find(function (r) { return String(r.id || '') === String(rowKey) || String(r.name || '') === String(rowKey); });
      if (m) return m;
      var num = Number(rowKey);
      return !isNaN(num) && tbl.rows ? (tbl.rows[num] || null) : null;
    }
    function evalDialogueCond3D(expr) {
      var raw = String(expr || '').trim();
      if (!raw) return true;
      var m = raw.match(/^([a-zA-Z0-9_.-]+)\\s*(==|!=|>=|<=|>|<)\\s*(.+)$/);
      if (!m) return Boolean(variables.get(raw));
      var lhs = variables.get(m[1]);
      var rhs = m[3].trim();
      if ((rhs[0] === '"' && rhs[rhs.length - 1] === '"') || (rhs[0] === "'" && rhs[rhs.length - 1] === "'")) rhs = rhs.slice(1, -1);
      else if (rhs === 'true') rhs = true;
      else if (rhs === 'false') rhs = false;
      else if (!isNaN(Number(rhs))) rhs = Number(rhs);
      var ln = Number(lhs), rn = Number(rhs);
      var bothN = typeof lhs === 'number' || (typeof rhs === 'number' && !isNaN(ln) && String(lhs || '') !== '');
      if (m[2] === '==') return bothN ? ln === rn : String(lhs || '') === String(rhs || '');
      if (m[2] === '!=') return bothN ? ln !== rn : String(lhs || '') !== String(rhs || '');
      if (m[2] === '>') return ln > rn;
      if (m[2] === '>=') return ln >= rn;
      if (m[2] === '<') return ln < rn;
      if (m[2] === '<=') return ln <= rn;
      return true;
    }
    function interpDialogueStr3D(txt) {
      var out = String(txt || '').replace(/@t\\(([^)]+)\\)/g, function (_m, k) { return t3D(String(k).trim()); });
      return out.replace(/\\{\\{([a-zA-Z0-9_.-]+)\\}\\}/g, function (_m, k) {
        var v = variables.get(k);
        return v === undefined || v === null ? '' : String(v);
      });
    }
    function renderDialogueOverlay3D() {
      if (!activeDialogue3D || !activeSim) {
        dialogueHost3D.style.display = 'none';
        dialogueHost3D.innerHTML = '';
        return;
      }
      dialogueHost3D.style.display = 'block';
      var st = activeDialogue3D;
      var pMeta = st.portraitAssetId ? assetMap.get(st.portraitAssetId) : null;
      var portraitUrl = pMeta ? pMeta.path : null;
      var shown = st.fullText.slice(0, Math.floor(st.revealedChars));
      dialogueHost3D.innerHTML = '';
      var box = document.createElement('div');
      box.style.cssText = 'background:rgba(15,23,42,0.96);border:2px solid rgba(56,189,248,0.55);border-radius:14px;padding:14px 16px;box-shadow:0 12px 32px rgba(0,0,0,0.6);display:flex;gap:14px;align-items:flex-start;font-family:sans-serif;color:#f8fafc;';
      if (portraitUrl) {
        var img = document.createElement('img');
        img.src = portraitUrl;
        img.style.cssText = 'width:68px;height:68px;border-radius:10px;object-fit:cover;border:1px solid rgba(148,163,184,0.4);flex-shrink:0;';
        box.appendChild(img);
      }
      var col = document.createElement('div');
      col.style.cssText = 'flex:1;min-width:0;';
      var spk = document.createElement('div');
      spk.style.cssText = 'font-size:12px;font-weight:700;color:#38bdf8;margin-bottom:4px;text-transform:uppercase;letter-spacing:0.05em;';
      spk.textContent = st.speaker || 'NPC';
      var body = document.createElement('div');
      body.style.cssText = 'font-size:14px;line-height:1.45;min-height:40px;color:#e2e8f0;';
      body.textContent = shown;
      col.appendChild(spk);
      col.appendChild(body);
      var btns = document.createElement('div');
      btns.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;justify-content:flex-end;';
      if (!st.finishedTyping) {
        var skipB = document.createElement('button');
        skipB.textContent = 'Continuar';
        skipB.style.cssText = 'background:#334155;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:6px 12px;font-size:12px;cursor:pointer;';
        skipB.onclick = function () { advanceDialogue3D(null); };
        btns.appendChild(skipB);
      } else if (st.choices && st.choices.length > 0) {
        st.choices.forEach(function (ch, idx) {
          var cb = document.createElement('button');
          cb.textContent = ch.text;
          cb.style.cssText = 'background:#0284c7;color:#ffffff;border:none;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;';
          cb.onclick = function () { advanceDialogue3D(idx); };
          btns.appendChild(cb);
        });
      } else {
        var nextB = document.createElement('button');
        nextB.textContent = st.nextNodeId ? 'Siguiente' : 'Cerrar';
        nextB.style.cssText = 'background:#0284c7;color:#ffffff;border:none;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;';
        nextB.onclick = function () { advanceDialogue3D(null); };
        btns.appendChild(nextB);
      }
      col.appendChild(btns);
      box.appendChild(col);
      dialogueHost3D.appendChild(box);
    }
    function openDialogueNode3D(graph, nodeId) {
      if (!graph || !graph.nodes || graph.nodes.length === 0 || !activeSim) { activeDialogue3D = null; renderDialogueOverlay3D(); return; }
      var node = graph.nodes.find(function (n) { return n.id === nodeId; }) || graph.nodes.find(function (n) { return n.id === graph.startNodeId; }) || graph.nodes[0];
      if (!node) { activeDialogue3D = null; renderDialogueOverlay3D(); return; }
      var ft = interpDialogueStr3D(node.text);
      var visChoices = (node.choices || []).filter(function (c) { return evalDialogueCond3D(c.conditionExpr); }).map(function (c) {
        return Object.assign({}, c, { text: interpDialogueStr3D(c.text) });
      });
      activeDialogue3D = {
        graphId: graph.id, nodeId: node.id, speaker: interpDialogueStr3D(node.speaker),
        portraitAssetId: node.portraitAssetId || null, fullText: ft,
        revealedChars: ft.length <= 1 ? ft.length : 1, typewriterSpeed: Math.max(5, Math.min(200, node.typewriterSpeed || 45)),
        finishedTyping: ft.length <= 1, choices: visChoices, nextNodeId: node.nextNodeId || null
      };
      renderDialogueOverlay3D();
    }
    function startDialogue3D(idOrName) {
      var g = dialogues3D.find(function (d) { return d.id === idOrName || d.name === idOrName; });
      if (g) openDialogueNode3D(g, g.startNodeId);
    }
    function advanceDialogue3D(choiceIdx) {
      if (!activeDialogue3D || !activeSim) return;
      if (!activeDialogue3D.finishedTyping) {
        activeDialogue3D.revealedChars = activeDialogue3D.fullText.length;
        activeDialogue3D.finishedTyping = true;
        renderDialogueOverlay3D();
        return;
      }
      var g = dialogues3D.find(function (d) { return d.id === activeDialogue3D.graphId; });
      var nextId = activeDialogue3D.nextNodeId;
      if (choiceIdx !== null && choiceIdx >= 0 && activeDialogue3D.choices[choiceIdx]) {
        var ch = activeDialogue3D.choices[choiceIdx];
        if (ch.actionVar) {
          if (ch.actionOp === 'add') variables.set(ch.actionVar, Number(variables.get(ch.actionVar) || 0) + Number(ch.actionValue || 0));
          else variables.set(ch.actionVar, ch.actionValue !== undefined ? ch.actionValue : true);
        }
        if (ch.actionEvent) activeSim.queuedEvents.push(ch.actionEvent);
        rulesStore3D.eventQueue.push({ event: 'dialogue.choice', extra: { choice: ch.text || String(choiceIdx), value: choiceIdx } });
        nextId = ch.nextNodeId || null;
      } else if (activeDialogue3D.choices && activeDialogue3D.choices.length > 0) {
        return;
      }
      if (!g || !nextId) { activeDialogue3D = null; renderDialogueOverlay3D(); rulesStore3D.eventQueue.push({ event: 'dialogue.ended' }); return; }
      openDialogueNode3D(g, nextId);
    }

    var currentScene = scenes.find(function (s) { return s.id === (gameData.initialSceneId || gameData.activeSceneId); }) || scenes[0];
    var worldGroup = new THREE.Group();
    threeScene.add(worldGroup);

    var activeSim = null;
    var nodeMap3d = new Map();
    var meshBindings = new Map();
    var loadedRoots3D = new Map();
    var lodBindings3D = new Map();
    var pendingBoneSockets3D = [];
    var lastFadeOpacity3D = new Map();
    var lightBindings = new Map();
    var mixerMap = new Map();
    var waterBindings = new Map();
    var ripplePool3D = [];
    var wakeTrails3D = new Map();
    var footprintSystems3D = new Map();
    var footprintUnitGeo3D = new THREE.PlaneGeometry(1, 1);
    footprintUnitGeo3D.rotateX(-Math.PI / 2);
    footprintUnitGeo3D.rotateY(Math.PI);
    var fpUp3D = new THREE.Vector3(0, 1, 0), fpNorm3D = new THREE.Vector3(), fpSlopeQ3D = new THREE.Quaternion(), fpYawQ3D = new THREE.Quaternion();
    var foliageBindings = new Map();
    var _cullProjMat3D = new THREE.Matrix4();
    var _cullFrustum3D = new THREE.Frustum();
    var _cullSphere3D = new THREE.Sphere();
    var _cullLocalBox3D = new THREE.Box3();
    var _cullLocalChildBox3D = new THREE.Box3();
    var _cullLocalSphere3D = new THREE.Sphere();
    var _cullRelMat3D = new THREE.Matrix4();
    var _camFadeRay3D = new THREE.Raycaster();
    var _camFadeOrigin3D = new THREE.Vector3();
    var _camFadeSample3D = new THREE.Vector3();
    var _camFadeDir3D = new THREE.Vector3();
    var _camFadeRight3D = new THREE.Vector3();
    var _camFadeUp3D = new THREE.Vector3();
    var _camFadeFwd3D = new THREE.Vector3();
    var _camFadeSeg3D = new THREE.Vector3();
    var _camFadeToObj3D = new THREE.Vector3();
    var _camFadeWorldUp3D = new THREE.Vector3(0, 1, 0);
    var _camFadeOffsets3D = [[0, 0], [0.36, 0], [-0.36, 0], [0, 0.28], [0, -0.22]];
    var _rtEmptyKeySet = new Set();
    var _rtObjIdSet = new Set();
    var _rtObjMapById = new Map();
    var _rtDynBodies = [];
    var _rtDynIdSet = new Set();
    var _rtStaticSolids = [];
    var _rtDescSeenSet = new Set();
    var _rtTreeTrunks = [];
    var _rtAiObsBoxes = [];
    var _rtVegCands = [];
    var _rtWaterAllowSet = new Set();
    var _rtCamOccluders = [];
    var _rtCamOccSetE = new Set();
    var _rtCamCandRootsE = [];
    var _rtWheelQuatB = new THREE.Quaternion();
    var _rtWheelQuatR = new THREE.Quaternion();
    var _rtWheelQuatS = new THREE.Quaternion();
    var _rtWheelEuler = new THREE.Euler();
    var _rtWheelAxisX = new THREE.Vector3(1, 0, 0);
    var _rtWheelAxisY = new THREE.Vector3(0, 1, 0);
    var _rtProjVec3 = new THREE.Vector3();
    var interiorFadingMeshes3D = new Map();
    var _sbSyncPos3D = new THREE.Vector3(), _sbSyncQuat3D = new THREE.Quaternion(), _sbSyncRigid3D = new THREE.Matrix4(), _sbUnitOne3D = new THREE.Vector3(1, 1, 1);

    function planFixedStepPacing3D(accumulator, rawDt, fixedDt, maxSubsteps, maxFrameDt) {
      var clampedDt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, maxFrameDt) : 0;
      var nextAcc = (Number.isFinite(accumulator) && accumulator >= 0 ? accumulator : 0) + clampedDt;
      if (nextAcc >= fixedDt * 0.85 && nextAcc < fixedDt * 1.15) {
        return { steps: 1, nextAccumulator: 0 };
      }
      var steps = Math.min(maxSubsteps, Math.floor(nextAcc / fixedDt));
      nextAcc -= steps * fixedDt;
      if (steps >= maxSubsteps && nextAcc >= fixedDt) {
        nextAcc = fixedDt * 0.5;
      }
      return { steps: steps, nextAccumulator: nextAcc };
    }

    function getLocalCullBounds3D(rootNode) {
      var cached = rootNode.userData.__nxLocalCullCache;
      if (cached) return cached;
      _cullLocalBox3D.makeEmpty();
      var foundMesh = false;
      rootNode.traverse(function (ch) {
        if (!ch.isMesh || !ch.geometry) return;
        foundMesh = true;
        if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
        if (!ch.geometry.boundingBox) return;
        _cullLocalChildBox3D.copy(ch.geometry.boundingBox);
        if (ch !== rootNode) {
          _cullRelMat3D.identity();
          var cur = ch;
          var chain = [];
          while (cur && cur !== rootNode) { chain.push(cur); cur = cur.parent; }
          for (var ci = chain.length - 1; ci >= 0; ci--) {
            chain[ci].updateMatrix();
            _cullRelMat3D.multiply(chain[ci].matrix);
          }
          _cullLocalChildBox3D.applyMatrix4(_cullRelMat3D);
        }
        _cullLocalBox3D.union(_cullLocalChildBox3D);
      });
      if (!foundMesh || _cullLocalBox3D.isEmpty()) {
        return { cx: 0, cy: 0, cz: 0, r: 2.2 };
      }
      _cullLocalBox3D.getBoundingSphere(_cullLocalSphere3D);
      var resB = {
        cx: _cullLocalSphere3D.center.x,
        cy: _cullLocalSphere3D.center.y,
        cz: _cullLocalSphere3D.center.z,
        r: Math.max(1.5, _cullLocalSphere3D.radius)
      };
      rootNode.userData.__nxLocalCullCache = resB;
      return resB;
    }

    function applyInteriorFadeToMesh3D(meshNode, alpha, restoreOriginal) {
      if (!meshNode.material) return;
      if (!meshNode.userData.__nxFadeCloned) {
        meshNode.material = Array.isArray(meshNode.material)
          ? meshNode.material.map(function (m) { return m.clone(); })
          : meshNode.material.clone();
        meshNode.userData.__nxFadeCloned = true;
      }
      var mats = Array.isArray(meshNode.material) ? meshNode.material : [meshNode.material];
      for (var mi = 0; mi < mats.length; mi++) {
        var m = mats[mi];
        if (!m || typeof m.opacity !== 'number') continue;
        if (!m.userData.__nxOrigFadeSaved) {
          m.userData.__nxOrigOpacity = m.opacity;
          m.userData.__nxOrigTransparent = m.transparent;
          m.userData.__nxOrigDepthWrite = m.depthWrite;
          m.userData.__nxOrigFadeSaved = true;
        }
        var origOp = Number(m.userData.__nxOrigOpacity !== undefined ? m.userData.__nxOrigOpacity : 1);
        var origTr = Boolean(m.userData.__nxOrigTransparent);
        var origDw = m.userData.__nxOrigDepthWrite !== undefined ? Boolean(m.userData.__nxOrigDepthWrite) : true;
        if (restoreOriginal) {
          m.opacity = origOp; m.transparent = origTr; m.depthWrite = origDw;
        } else {
          var tgtOp = Math.min(origOp, Math.max(0, Math.min(1, alpha)));
          var needTr = origTr || tgtOp < 0.995;
          m.transparent = needTr; m.opacity = tgtOp; m.depthWrite = tgtOp > 0.92 ? origDw : false;
        }
      }
    }
    var softBodyMeshes = new Map();
    var vehicleWheelMeshes = new Map();
    var trimeshCache = new Map();
    var particles3D = [];
    var particleGroup = new THREE.Group();
    var particleSharedGeo = new THREE.SphereGeometry(0.18, 6, 5);
    var particleTexCache = new Map();
    var sim3dAccumulator = 0;
    var skyRef = null;
    var sunLightRef = null;
    var ambientLightRef = null;
    var hemiLightRef = null;
    var gltfLoader = EXT.GLTFLoader ? new EXT.GLTFLoader() : null;
    var fbxLoader = EXT.FBXLoader ? new EXT.FBXLoader() : null;
    var texLoader = new THREE.TextureLoader();

    function loadTexture3D(assetId, onLoad, onError) {
      var meta = assetMap.get(assetId);
      var offlineUrl = OFFLINE_ASSETS[assetId] || null;
      var tex = new THREE.Texture();
      function applyOfflineTex(dstTex) {
        var target = dstTex || tex;
        if (!offlineUrl) {
          if (onError) onError();
          return target;
        }
        var img = new Image();
        img.onload = function () {
          target.image = img;
          target.needsUpdate = true;
          if (onLoad) onLoad(target);
        };
        img.onerror = function () { if (onError) onError(); };
        img.src = offlineUrl;
        return target;
      }
      if (IS_FILE_PROTOCOL || !meta || !meta.path) {
        return applyOfflineTex(tex);
      }
      var httpTex = texLoader.load(
        meta.path,
        function (loaded) { if (onLoad) onLoad(loaded); },
        undefined,
        function () { applyOfflineTex(httpTex); }
      );
      return httpTex;
    }

    // ---- Real Chunk Asset Streaming + HLOD Combinado/Billboard ----
    var streamedTexTargets3D = new Map();
    var streamedGlbTargets3D = new Map();
    var hlodProxyVisuals3D = new Map();
    var activeStreamState3D = null;

    function disposeObject3DTree3D(root) {
      if (!root) return;
      root.traverse(function (node) {
        if (node.geometry && typeof node.geometry.dispose === 'function') node.geometry.dispose();
        if (node.material) {
          var mats = Array.isArray(node.material) ? node.material : [node.material];
          for (var i = 0; i < mats.length; i++) {
            var mat = mats[i];
            if (!mat) continue;
            var keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap'];
            for (var ki = 0; ki < keys.length; ki++) {
              var tx = mat[keys[ki]];
              if (tx && typeof tx.dispose === 'function') tx.dispose();
            }
            if (typeof mat.dispose === 'function') mat.dispose();
          }
        }
      });
    }

    function resolveStreamingCfg3D(ws) {
      var chunkSize = Math.max(16, Number((ws && ws.chunkSize) || 64));
      var loadRadius = Math.max(chunkSize, Number((ws && ws.loadRadius) || 140));
      var unloadRadius = Math.max(loadRadius + 24, Number((ws && ws.unloadRadius) || 210));
      var farProxyRadius = Math.max(unloadRadius + 40, Number((ws && ws.farProxyRadius) || 340));
      var maxLoadsPerFrame = Math.max(1, Math.min(8, Number((ws && ws.maxLoadsPerFrame) || 2)));
      var profile = (ws && ws.budgetProfile) || 'pc';
      var baseLimits = profile === 'mobile'
        ? { texturesMB: 128, modelsMB: 96 }
        : { texturesMB: 512, modelsMB: 384 };
      if (profile === 'custom' && ws && ws.customBudgets) {
        if (ws.customBudgets.texturesMB !== undefined) baseLimits.texturesMB = ws.customBudgets.texturesMB;
        if (ws.customBudgets.modelsMB !== undefined) baseLimits.modelsMB = ws.customBudgets.modelsMB;
      }
      return {
        enabled: Boolean(ws && ws.enabled),
        chunkSize: chunkSize,
        loadRadius: loadRadius,
        unloadRadius: unloadRadius,
        farProxyRadius: farProxyRadius,
        maxLoadsPerFrame: maxLoadsPerFrame,
        frustumPreloadWeight: Math.max(1, Number((ws && ws.frustumPreloadWeight) || 1.35)),
        velocityPreloadSec: Math.max(0, Number((ws && ws.velocityPreloadSec) || 1.6)),
        enableHlod: !ws || ws.enableHlod !== false,
        enableOcclusionCulling: !ws || ws.enableOcclusionCulling !== false,
        budgetLimits: baseLimits
      };
    }

    function collectObjectAssetIds3D(src) {
      var ids = [];
      if (!src || !src.mesh3d) return ids;
      var m = src.mesh3d;
      if (m.glbAssetId) ids.push(m.glbAssetId);
      if (m.textureAssetId) ids.push(m.textureAssetId);
      if (m.normalAssetId) ids.push(m.normalAssetId);
      if (m.roughnessAssetId) ids.push(m.roughnessAssetId);
      if (m.metalnessAssetId) ids.push(m.metalnessAssetId);
      if (m.emissiveAssetId) ids.push(m.emissiveAssetId);
      if (m.aoAssetId) ids.push(m.aoAssetId);
      if (src.optimization && src.optimization.lodAssetId) ids.push(src.optimization.lodAssetId);
      if (m.foliageConfig && m.foliageConfig.assetId) ids.push(m.foliageConfig.assetId);
      if (m.foliageConfig && m.foliageConfig.leaves && m.foliageConfig.leaves.assetId) ids.push(m.foliageConfig.leaves.assetId);
      if (m.foliageConfig && m.foliageConfig.trunk && m.foliageConfig.trunk.assetId) ids.push(m.foliageConfig.trunk.assetId);
      if (m.foliageConfig && m.foliageConfig.modelAssetId) ids.push(m.foliageConfig.modelAssetId);
      if (src.softBody && src.softBody.textureAssetId) ids.push(src.softBody.textureAssetId);
      if (src.softBody && src.softBody.modelAssetId) ids.push(src.softBody.modelAssetId);
      return Array.from(new Set(ids));
    }

    function buildStreamingContext3D(sceneObj) {
      var cfg = resolveStreamingCfg3D(sceneObj.worldStreaming);
      var chunks = new Map();
      var objToChunk = new Map();
      (sceneObj.objects || []).forEach(function (o) {
        if (!o.transform3d) return;
        var m3 = o.mesh3d;
        if (m3 && (m3.shape === 'plane' || m3.shape === 'terrain')) return;
        var cx = Math.floor((o.transform3d.x || 0) / cfg.chunkSize);
        var cz = Math.floor((o.transform3d.z || 0) / cfg.chunkSize);
        var key = cx + ',' + cz;
        var ch = chunks.get(key);
        if (!ch) {
          ch = {
            key: key,
            cx: cx,
            cz: cz,
            centerX: (cx + 0.5) * cfg.chunkSize,
            centerZ: (cz + 0.5) * cfg.chunkSize,
            objectIds: [],
            assetIds: []
          };
          chunks.set(key, ch);
        }
        ch.objectIds.push(o.id);
        objToChunk.set(o.id, key);
        collectObjectAssetIds3D(o).forEach(function (aid) {
          if (ch.assetIds.indexOf(aid) < 0) ch.assetIds.push(aid);
        });
      });

      var objById = new Map((sceneObj.objects || []).map(function (o) { return [o.id, o]; }));
      var hlodProxies = new Map();
      chunks.forEach(function (ch) {
        var members = ch.objectIds.map(function (id) { return objById.get(id); }).filter(function (o) {
          return Boolean(o && o.visible && o.type === 'mesh_3d' && o.mesh3d && o.mesh3d.shape !== 'plane' && o.mesh3d.shape !== 'terrain' && o.mesh3d.shape !== 'water');
        });
        if (members.length < 2) return;
        var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        var rawParts = [], foliageParts = 0, structureParts = 0;
        members.forEach(function (m) {
          var t = m.transform3d || { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 };
          var w = Math.max(0.8, Math.abs(t.sx)), h = Math.max(0.8, Math.abs(t.sy)), d = Math.max(0.8, Math.abs(t.sz));
          minX = Math.min(minX, t.x - w * 0.5); maxX = Math.max(maxX, t.x + w * 0.5);
          minY = Math.min(minY, t.y - h * 0.5); maxY = Math.max(maxY, t.y + h * 0.5);
          minZ = Math.min(minZ, t.z - d * 0.5); maxZ = Math.max(maxZ, t.z + d * 0.5);
          var isFol = Boolean((m.mesh3d && m.mesh3d.foliageConfig) || (m.mesh3d && m.mesh3d.shape === 'grass_field') || /arbol|árbol|tree|pino|bosque|bush|arbusto/i.test(m.name || ''));
          var pk = isFol ? 'foliage' : (h >= 2.6 || w >= 2.6 || d >= 2.6 ? 'building' : 'structure');
          if (pk === 'foliage') foliageParts++; else structureParts++;
          var pCol = (m.mesh3d && m.mesh3d.foliageConfig && (m.mesh3d.foliageConfig.colorTip || m.mesh3d.foliageConfig.colorBase)) || (m.mesh3d && m.mesh3d.color) || '#64748b';
          if (m.mesh3d && m.mesh3d.foliageConfig && m.mesh3d.foliageConfig.instances && m.mesh3d.foliageConfig.instances.length > 0) {
            var insts = m.mesh3d.foliageConfig.instances;
            var step = Math.max(1, Math.floor(insts.length / 6));
            for (var ii = 0; ii < insts.length && rawParts.length < 32; ii += step) {
              var it = insts[ii], sc = Math.max(0.6, it.scale || 1);
              rawParts.push({ cx: it.x, cy: it.y + sc * 0.8, cz: it.z, w: sc * 1.6, h: sc * 1.9, d: sc * 1.6, color: pCol, kind: 'foliage', vol: sc * sc * sc * 4.5 });
            }
          } else {
            rawParts.push({ cx: t.x, cy: t.y, cz: t.z, w: w, h: h, d: d, color: pCol, kind: pk, vol: w * h * d });
          }
        });
        var cX = (minX + maxX) * 0.5, cY = (minY + maxY) * 0.5, cZ = (minZ + maxZ) * 0.5;
        rawParts.sort(function (a, b) { return b.vol - a.vol; });
        var selParts = rawParts.slice(0, 20).map(function (p) {
          return { offsetX: p.cx - cX, offsetY: p.cy - cY, offsetZ: p.cz - cZ, width: p.w, height: p.h, depth: p.d, color: p.color, kind: p.kind };
        });
        var impKind = foliageParts > 0 && structureParts === 0 ? 'billboard' : (foliageParts > 0 ? 'hybrid' : 'merged_cluster');
        hlodProxies.set(ch.key, {
          chunkKey: ch.key, centerX: cX, centerY: cY, centerZ: cZ,
          width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), depth: Math.max(1, maxZ - minZ),
          color: (members[0].mesh3d && members[0].mesh3d.color) || '#64748b',
          impostorKind: impKind, parts: selParts
        });
      });

      return {
        cfg: cfg,
        chunks: chunks,
        objToChunk: objToChunk,
        loadedChunks: new Set(),
        chunkGen: 1,
        lastSyncChunkGen: -1,
        hasPendingAssetWork: false,
        occVols: (sc.occlusionVolumes || []).filter(function (v) { return v && v.enabled; }),
        lastPlayerX: NaN,
        lastPlayerZ: NaN,
        lastCamX: NaN,
        lastCamZ: NaN,
        evalCounter: 0,
        hlodProxies: hlodProxies,
        objectActivity: new Map(),
        culledObjectIds: new Set(),
        assetEntries: new Map(),
        frameIndex: 0
      };
    }

    function buildHlodProxyVisual3D(proxy) {
      var group = new THREE.Group();
      group.position.set(proxy.centerX, proxy.centerY, proxy.centerZ);
      var ownedGeos = [], ownedMats = [], ownedTexs = [];
      var solidParts = proxy.impostorKind === 'billboard'
        ? proxy.parts.filter(function (p) { return p.kind !== 'foliage'; })
        : proxy.parts;
      if (solidParts.length === 0 && proxy.impostorKind !== 'billboard') {
        solidParts = [{ offsetX: 0, offsetY: 0, offsetZ: 0, width: proxy.width, height: proxy.height, depth: proxy.depth, color: proxy.color, kind: 'building' }];
      }
      if (solidParts.length > 0) {
        var posArr = [], normArr = [], colArr = [];
        solidParts.forEach(function (part) {
          var b = new THREE.BoxGeometry(part.width, part.height, part.depth);
          var ni = b.toNonIndexed();
          b.dispose();
          var pa = ni.getAttribute('position'), na = ni.getAttribute('normal');
          var col = new THREE.Color(part.color || '#64748b');
          for (var vi = 0; vi < pa.count; vi++) {
            posArr.push(pa.getX(vi) + part.offsetX, pa.getY(vi) + part.offsetY, pa.getZ(vi) + part.offsetZ);
            normArr.push(na.getX(vi), na.getY(vi), na.getZ(vi));
            var sh = pa.getY(vi) > 0 ? 1.0 : 0.72;
            colArr.push(col.r * sh, col.g * sh, col.b * sh);
          }
          ni.dispose();
        });
        var mg = new THREE.BufferGeometry();
        mg.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
        mg.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
        mg.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
        mg.computeBoundingBox(); mg.computeBoundingSphere();
        var mm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.06 });
        var mMesh = new THREE.Mesh(mg, mm);
        mMesh.receiveShadow = true;
        group.add(mMesh);
        ownedGeos.push(mg); ownedMats.push(mm);
      }
      var billboardMesh = null;
      if ((proxy.impostorKind === 'billboard' || proxy.impostorKind === 'hybrid') && typeof document !== 'undefined') {
        var can = document.createElement('canvas'); can.width = 256; can.height = 128;
        var ctx = can.getContext('2d');
        if (ctx) {
          var halfSpan = Math.max(2, proxy.width * 0.5, proxy.depth * 0.5);
          var maxH = Math.max(2, proxy.height);
          proxy.parts.forEach(function (p) {
            var u = (p.offsetX / (halfSpan * 2) + 0.5) * can.width;
            var wPx = Math.max(8, (p.width / (halfSpan * 2)) * can.width);
            var hPx = Math.max(12, (p.height / maxH) * (can.height * 0.84));
            var baseY = can.height - 6 - ((p.offsetY - p.height * 0.5 + maxH * 0.5) / maxH) * (can.height * 0.25);
            var topY = Math.max(4, baseY - hPx);
            if (p.kind === 'foliage') {
              ctx.fillStyle = '#4b3621';
              var tw = Math.max(3, wPx * 0.18);
              ctx.fillRect(u - tw * 0.5, topY + hPx * 0.55, tw, Math.max(4, hPx * 0.45));
              ctx.fillStyle = p.color || '#22c55e';
              ctx.beginPath(); ctx.ellipse(u, topY + hPx * 0.36, wPx * 0.48, hPx * 0.38, 0, 0, Math.PI * 2); ctx.fill();
            } else {
              ctx.fillStyle = p.color || '#64748b';
              ctx.fillRect(u - wPx * 0.5, topY, wPx, Math.max(8, baseY - topY));
            }
          });
          var bTex = new THREE.CanvasTexture(can); bTex.colorSpace = THREE.SRGBColorSpace;
          var bGeo = new THREE.PlaneGeometry(Math.max(3, Math.max(proxy.width, proxy.depth) * 0.92), Math.max(2.5, proxy.height * 1.05));
          var bMat = new THREE.MeshBasicMaterial({ map: bTex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide });
          billboardMesh = new THREE.Mesh(bGeo, bMat);
          group.add(billboardMesh);
          ownedGeos.push(bGeo); ownedMats.push(bMat); ownedTexs.push(bTex);
        }
      }
      return {
        group: group,
        billboardMesh: billboardMesh,
        dispose: function () {
          ownedTexs.forEach(function (t) { t.dispose(); });
          ownedMats.forEach(function (m) { m.dispose(); });
          ownedGeos.forEach(function (g) { g.dispose(); });
        }
      };
    }

    function disposeStreamEntry3D(ent) {
      if (!ent) return;
      if (ent.cleanups && ent.cleanups.length > 0) {
        ent.cleanups.forEach(function (fn) { try { fn(); } catch (_) {} });
        ent.cleanups = [];
      }
      ent.state = 'unloaded';
    }

    function clearAllStreamingResources3D() {
      hlodProxyVisuals3D.forEach(function (vis) {
        worldGroup.remove(vis.group);
        vis.dispose();
      });
      hlodProxyVisuals3D.clear();
      if (activeStreamState3D && activeStreamState3D.assetEntries) {
        activeStreamState3D.assetEntries.forEach(function (ent) { disposeStreamEntry3D(ent); });
        activeStreamState3D.assetEntries.clear();
      }
      streamedTexTargets3D.clear();
      streamedGlbTargets3D.clear();
      activeStreamState3D = null;
    }

    function syncAssetStreaming3D(stCtx) {
      if (!stCtx) return;
      if (stCtx.lastSyncChunkGen === stCtx.chunkGen && !stCtx.hasPendingAssetWork) return;
      var neededCounts = new Map();
      stCtx.loadedChunks.forEach(function (cKey) {
        var ch = stCtx.chunks.get(cKey);
        if (!ch) return;
        ch.assetIds.forEach(function (aid) {
          neededCounts.set(aid, (neededCounts.get(aid) || 0) + 1);
        });
      });

      var loadsStarted = 0;
      var maxLoads = Math.max(2, stCtx.cfg.maxLoadsPerFrame * 2);
      neededCounts.forEach(function (cnt, aid) {
        var ent = stCtx.assetEntries.get(aid);
        if (!ent) {
          var meta = assetMap.get(aid);
          var isModel = streamedGlbTargets3D.has(aid) || (meta && (meta.kind === 'model3d' || meta.format === 'glb' || meta.format === 'gltf' || meta.format === 'fbx'));
          ent = {
            assetId: aid,
            kind: isModel ? 'model3d' : 'texture',
            bytes: (meta && meta.size) || (isModel ? 650000 : 262144),
            state: 'unloaded',
            refCount: cnt,
            lastUsedFrame: stCtx.frameIndex,
            zeroSinceFrame: 0,
            cleanups: []
          };
          stCtx.assetEntries.set(aid, ent);
        } else {
          ent.refCount = cnt;
          ent.lastUsedFrame = stCtx.frameIndex;
          ent.zeroSinceFrame = 0;
        }
        if (ent.state === 'unloaded' && loadsStarted < maxLoads) {
          loadsStarted++;
          ent.state = 'loading';
          (function (entry) {
            var metaA = assetMap.get(entry.assetId);
            if (!metaA) { entry.state = 'missing'; return; }
            var pendingTasks = [];
            var texTargets = streamedTexTargets3D.get(entry.assetId) || [];
            if (texTargets.length > 0) {
              pendingTasks.push(new Promise(function (resolve) {
                loadTexture3D(entry.assetId, function (t) {
                  if (entry.refCount <= 0 || !activeStreamState3D || activeStreamState3D !== stCtx) {
                    t.dispose();
                    resolve();
                    return;
                  }
                  if (texTargets.some(function (tg) { return tg.isColor; })) t.colorSpace = THREE.SRGBColorSpace;
                  var spawnedClones = [];
                  texTargets.forEach(function (tg) {
                    var ft = tg.uvCfg ? applyUvTransformToTexture3D(t, tg.uvCfg) : t;
                    if (ft !== t) spawnedClones.push(ft);
                    tg.mat[tg.slot] = ft;
                    if (tg.slot === 'aoMap') tg.mat.aoMapIntensity = tg.aoIntensity !== undefined ? tg.aoIntensity : 0.9;
                    tg.mat.needsUpdate = true;
                  });
                  entry.cleanups.push(function () {
                    texTargets.forEach(function (tg) {
                      if (tg.mat[tg.slot] === t || spawnedClones.indexOf(tg.mat[tg.slot]) >= 0) {
                        tg.mat[tg.slot] = null;
                        tg.mat.needsUpdate = true;
                      }
                    });
                    spawnedClones.forEach(function (sc) { try { sc.dispose(); } catch (_) {} });
                    t.dispose();
                  });
                  resolve();
                }, function () { resolve(); });
              }));
            }
            var glbTargets = streamedGlbTargets3D.get(entry.assetId) || [];
            if (glbTargets.length > 0) {
              glbTargets.forEach(function (gt) {
                pendingTasks.push(new Promise(function (resolve) {
                  gt.hydrate(function (cleanupFn) {
                    if (entry.refCount <= 0 || !activeStreamState3D || activeStreamState3D !== stCtx) {
                      if (typeof cleanupFn === 'function') cleanupFn();
                    } else if (typeof cleanupFn === 'function') {
                      entry.cleanups.push(cleanupFn);
                    }
                    resolve();
                  });
                }));
              });
            }
            Promise.all(pendingTasks).then(function () {
              if (entry.refCount <= 0 || !activeStreamState3D || activeStreamState3D !== stCtx) {
                disposeStreamEntry3D(entry);
              } else {
                entry.state = 'loaded';
              }
            }).catch(function () { disposeStreamEntry3D(entry); });
          })(ent);
        }
      });

      var texBytes = 0, modBytes = 0, hasZeroRefLoaded = false, pendingWork = false;
      stCtx.assetEntries.forEach(function (ent) {
        if (!neededCounts.has(ent.assetId)) {
          ent.refCount = 0;
          if (ent.zeroSinceFrame === 0) ent.zeroSinceFrame = stCtx.frameIndex;
          if (ent.state === 'loaded' && (stCtx.frameIndex - ent.zeroSinceFrame) >= 18) {
            disposeStreamEntry3D(ent);
          }
        }
        if (ent.state === 'loaded') {
          if (ent.kind === 'model3d') modBytes += ent.bytes;
          else texBytes += ent.bytes;
          if (ent.refCount === 0) hasZeroRefLoaded = true;
        }
        if (ent.state === 'loading' || (ent.state === 'loaded' && ent.refCount === 0) || (ent.state === 'unloaded' && ent.refCount > 0)) {
          pendingWork = true;
        }
      });

      var maxTexBytes = stCtx.cfg.budgetLimits.texturesMB * 1024 * 1024;
      var maxModBytes = stCtx.cfg.budgetLimits.modelsMB * 1024 * 1024;
      if (hasZeroRefLoaded && (texBytes > maxTexBytes || modBytes > maxModBytes)) {
        var candidates = [];
        stCtx.assetEntries.forEach(function (ent) {
          if (ent.state === 'loaded' && ent.refCount === 0) candidates.push(ent);
        });
        candidates.sort(function (a, b) { return a.lastUsedFrame - b.lastUsedFrame; });
        for (var ci = 0; ci < candidates.length && (texBytes > maxTexBytes || modBytes > maxModBytes); ci++) {
          var ev = candidates[ci];
          disposeStreamEntry3D(ev);
          if (ev.kind === 'model3d') modBytes = Math.max(0, modBytes - ev.bytes);
          else texBytes = Math.max(0, texBytes - ev.bytes);
        }
      }
      stCtx.lastSyncChunkGen = stCtx.chunkGen;
      stCtx.hasPendingAssetWork = pendingWork;
    }

    function stepStreamingContext3D(stCtx, objs, playerPos, camPos, fwdXZ) {
      if (!stCtx || !stCtx.cfg.enabled) return;
      stCtx.frameIndex++;
      stCtx.evalCounter++;
      var cfg = stCtx.cfg;
      var movedDist = Number.isFinite(stCtx.lastPlayerX) ? Math.hypot(playerPos.x - stCtx.lastPlayerX, playerPos.z - stCtx.lastPlayerZ) : Infinity;
      var camMovedDist = Number.isFinite(stCtx.lastCamX) ? Math.hypot(camPos.posX - stCtx.lastCamX, camPos.posZ - stCtx.lastCamZ) : Infinity;
      if (stCtx.frameIndex > 1 && movedDist < 0.75 && camMovedDist < 0.75 && (stCtx.evalCounter % 4 !== 0)) {
        if (stCtx.hasPendingAssetWork || stCtx.lastSyncChunkGen !== stCtx.chunkGen) syncAssetStreaming3D(stCtx);
        if (cfg.enableHlod && hlodProxyVisuals3D.size > 0) {
          hlodProxyVisuals3D.forEach(function (vis, cKey) {
            if (vis.group.visible && vis.billboardMesh) {
              var prx = stCtx.hlodProxies.get(cKey);
              if (prx) vis.billboardMesh.rotation.y = Math.atan2(camPos.posX - prx.centerX, camPos.posZ - prx.centerZ);
            }
          });
        }
        return;
      }
      stCtx.lastPlayerX = playerPos.x; stCtx.lastPlayerZ = playerPos.z;
      stCtx.lastCamX = camPos.posX; stCtx.lastCamZ = camPos.posZ;

      var fx = fwdXZ.x || 0, fz = fwdXZ.z || -1;
      var fl = Math.hypot(fx, fz) || 1;
      fx /= fl; fz /= fl;
      var queue = [];
      stCtx.chunks.forEach(function (ch) {
        var dx = ch.centerX - playerPos.x, dz = ch.centerZ - playerPos.z;
        var dist = Math.hypot(dx, dz);
        if (dist <= cfg.loadRadius && !stCtx.loadedChunks.has(ch.key)) {
          var inv = dist > 0.001 ? 1 / dist : 1;
          var dot = (dx * inv) * fx + (dz * inv) * fz;
          var score = dist / (dot > 0.35 ? cfg.frustumPreloadWeight : 1);
          queue.push({ key: ch.key, score: score });
        } else if (dist > cfg.unloadRadius && stCtx.loadedChunks.has(ch.key)) {
          stCtx.loadedChunks.delete(ch.key);
          stCtx.chunkGen++;
        }
      });
      if (queue.length > 1) queue.sort(function (a, b) { return a.score - b.score; });
      for (var qi = 0; qi < queue.length && qi < cfg.maxLoadsPerFrame; qi++) {
        stCtx.loadedChunks.add(queue[qi].key);
        stCtx.chunkGen++;
      }

      syncAssetStreaming3D(stCtx);

      stCtx.objectActivity.clear();
      objs.forEach(function (o) {
        var cKey = stCtx.objToChunk.get(o.id);
        var d = Math.hypot((o.t3.x || 0) - playerPos.x, (o.t3.z || 0) - playerPos.z);
        if (!cKey) {
          stCtx.objectActivity.set(o.id, 'near');
        } else if (stCtx.loadedChunks.has(cKey)) {
          stCtx.objectActivity.set(o.id, d <= cfg.loadRadius * 0.55 ? 'near' : 'medium');
        } else {
          stCtx.objectActivity.set(o.id, d <= cfg.farProxyRadius ? 'far' : 'unloaded');
        }
      });

      // Occlusion Culling por occlusionVolumes
      stCtx.culledObjectIds.clear();
      var occVols = stCtx.occVols || [];
      if (cfg.enableOcclusionCulling && occVols.length > 0) {
        objs.forEach(function (o) {
          if (!o.visible || o.type !== 'mesh_3d') return;
          var act = stCtx.objectActivity.get(o.id) || 'near';
          if (act === 'far' || act === 'unloaded') return;
          var m3o = o.source && o.source.mesh3d;
          if (m3o && (m3o.shape === 'terrain' || m3o.shape === 'plane' || m3o.shape === 'water')) return;
          var odx = o.t3.x - camPos.posX, ody = o.t3.y - camPos.posY, odz = o.t3.z - camPos.posZ;
          var oDist = Math.hypot(odx, ody, odz);
          if (oDist < 4) return;
          for (var vi = 0; vi < occVols.length; vi++) {
            var b = occVols[vi].bounds;
            if (!b || occVols[vi].kind !== 'occluder') continue;
            if (camPos.posX >= b.minX && camPos.posX <= b.maxX && camPos.posY >= b.minY && camPos.posY <= b.maxY && camPos.posZ >= b.minZ && camPos.posZ <= b.maxZ) continue;
            var hit = raycastSegmentAabb3DDetailed(camPos.posX, camPos.posY, camPos.posZ, odx, ody, odz, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ);
            if (hit && !hit.inside && hit.t > 0.02 && hit.t < 0.96) {
              stCtx.culledObjectIds.add(o.id);
              break;
            }
          }
        });
      }

      // Renderizar y orientar proxies HLOD reales (combinados + billboard)
      if (cfg.enableHlod) {
        stCtx.hlodProxies.forEach(function (proxy, cKey) {
          var isLoaded = stCtx.loadedChunks.has(cKey);
          var dCam = Math.hypot(proxy.centerX - camPos.posX, proxy.centerZ - camPos.posZ);
          var shouldShow = !isLoaded && dCam <= cfg.farProxyRadius;
          var vis = hlodProxyVisuals3D.get(cKey);
          if (!shouldShow && dCam > cfg.farProxyRadius * 1.15 && vis) {
            worldGroup.remove(vis.group);
            vis.dispose();
            hlodProxyVisuals3D.delete(cKey);
            return;
          }
          if (shouldShow && !vis) {
            vis = buildHlodProxyVisual3D(proxy);
            worldGroup.add(vis.group);
            hlodProxyVisuals3D.set(cKey, vis);
          }
          if (vis) {
            vis.group.visible = shouldShow;
            if (shouldShow && vis.billboardMesh) {
              vis.billboardMesh.rotation.y = Math.atan2(camPos.posX - proxy.centerX, camPos.posZ - proxy.centerZ);
            }
          }
        });
      }
    }

    function detectModelFormat3D(meta, buf) {
      var fmt = meta && meta.format ? String(meta.format).toLowerCase() : '';
      var pathStr = String((meta && (meta.path || meta.name)) || '').toLowerCase();
      if (fmt === 'fbx' || /\\.fbx$/.test(pathStr)) return 'fbx';
      if (fmt === 'gltf' || /\\.gltf$/.test(pathStr)) return 'gltf';
      if (fmt === 'glb' || /\\.glb$/.test(pathStr)) return 'glb';
      if (buf && buf.byteLength >= 4) {
        var bytes = new Uint8Array(buf, 0, Math.min(32, buf.byteLength));
        if (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) return 'glb';
        var headText = '';
        for (var bi = 0; bi < bytes.length; bi++) headText += String.fromCharCode(bytes[bi]);
        if (headText.indexOf('Kaydara FBX') >= 0 || headText.indexOf('; FBX') >= 0) return 'fbx';
        if (headText.trim().indexOf('{') === 0) return 'gltf';
      }
      return 'glb';
    }

    function sanitizeBrokenSkinnedMeshes3D(root) {
      if (!root) return;
      var orphans = [];
      root.traverse(function (node) {
        if (node.isSkinnedMesh && (!node.skeleton || !node.skeleton.bones || node.skeleton.bones.length === 0)) {
          orphans.push(node);
        }
      });
      for (var oi = 0; oi < orphans.length; oi++) {
        var orp = orphans[oi];
        if (!orp.parent) continue;
        var sm = new THREE.Mesh(orp.geometry, orp.material);
        sm.name = orp.name;
        sm.visible = orp.visible;
        sm.castShadow = orp.castShadow;
        sm.receiveShadow = orp.receiveShadow;
        sm.frustumCulled = orp.frustumCulled;
        sm.position.copy(orp.position);
        sm.quaternion.copy(orp.quaternion);
        sm.scale.copy(orp.scale);
        while (orp.children.length > 0) sm.add(orp.children[0]);
        orp.parent.add(sm);
        orp.parent.remove(orp);
      }
    }

    function loadModel3DAsset(assetId, normSize, onLoaded) {
      var meta = assetMap.get(assetId);
      var offlineUrl = OFFLINE_ASSETS[assetId] || null;
      if (!meta && !offlineUrl) return;
      function parseBuffer3D(buf) {
        var det = detectModelFormat3D(meta, buf);
        if (det === 'fbx' && fbxLoader) {
          var fbxRoot = fbxLoader.parse(buf, '');
          sanitizeBrokenSkinnedMeshes3D(fbxRoot);
          var rawFbxAnims = Array.isArray(fbxRoot.animations) ? fbxRoot.animations.slice() : [];
          var rootFbx = normSize !== false ? normalizeModelRoot3D(fbxRoot, normSize || 1.0) : fbxRoot;
          onLoaded({ root: rootFbx, animations: rawFbxAnims });
        } else if (gltfLoader) {
          gltfLoader.parse(buf, '', function (gltf) {
            var rawAnims = Array.isArray(gltf.animations) ? gltf.animations.slice() : [];
            var sceneObj = gltf.scene || new THREE.Group();
            sanitizeBrokenSkinnedMeshes3D(sceneObj);
            var root = normSize !== false ? normalizeModelRoot3D(sceneObj, normSize || 1.0) : sceneObj;
            onLoaded({ root: root, animations: rawAnims });
          }, function (err) { console.warn('[NEXUS 3D GLTF Parse]', assetId, err); });
        }
      }
      function parseOffline() {
        if (!offlineUrl) return;
        try {
          parseBuffer3D(dataUrlToArrayBuffer3D(offlineUrl));
        } catch (err) { console.warn('[NEXUS 3D Offline Model]', assetId, err); }
      }
      if (IS_FILE_PROTOCOL || !meta || !meta.path) {
        if (offlineUrl) parseOffline();
        return;
      }
      var detHint = detectModelFormat3D(meta, null);
      if (detHint === 'fbx' && fbxLoader) {
        fbxLoader.load(meta.path, function (fbxRoot) {
          sanitizeBrokenSkinnedMeshes3D(fbxRoot);
          var rawAnims = Array.isArray(fbxRoot.animations) ? fbxRoot.animations.slice() : [];
          var root = normSize !== false ? normalizeModelRoot3D(fbxRoot, normSize || 1.0) : fbxRoot;
          onLoaded({ root: root, animations: rawAnims });
        }, undefined, function (err) {
          if (offlineUrl) parseOffline();
          else console.warn('[NEXUS 3D FBX]', assetId, err);
        });
      } else if (gltfLoader && (meta.format === 'glb' || meta.format === 'gltf' || /\\.(glb|gltf)$/i.test(String(meta.path || '')))) {
        gltfLoader.load(meta.path, function (gltf) {
          var rawAnims = Array.isArray(gltf.animations) ? gltf.animations.slice() : [];
          var sceneObj = gltf.scene || new THREE.Group();
          sanitizeBrokenSkinnedMeshes3D(sceneObj);
          var root = normSize !== false ? normalizeModelRoot3D(sceneObj, normSize || 1.0) : sceneObj;
          onLoaded({ root: root, animations: rawAnims });
        }, undefined, function (err) {
          if (offlineUrl) parseOffline();
          else console.warn('[NEXUS 3D GLTF]', assetId, err);
        });
      } else {
        fetch(meta.path).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.arrayBuffer();
        }).then(function (buf) {
          parseBuffer3D(buf);
        }).catch(function (err) {
          if (offlineUrl) parseOffline();
          else console.warn('[NEXUS 3D Model Fetch]', assetId, err);
        });
      }
    }

    var rawGlbCache3D = new Map();
    function clearRawGlbCache3D() {
      rawGlbCache3D.forEach(function (ent) {
        if (ent && ent.data && ent.data.root) {
          disposeObject3DTree3D(ent.data.root);
        }
      });
      rawGlbCache3D.clear();
    }

    function loadRawModel3DAsset(assetId, onLoaded) {
      if (!assetId) return;
      var ent = rawGlbCache3D.get(assetId);
      if (ent && ent.data) {
        onLoaded(ent.data);
        return;
      }
      if (ent && ent.callbacks) {
        ent.callbacks.push(onLoaded);
        return;
      }
      var bucket = { callbacks: [onLoaded], data: null };
      rawGlbCache3D.set(assetId, bucket);
      loadModel3DAsset(assetId, false, function (loaded) {
        if (rawGlbCache3D.get(assetId) !== bucket) {
          if (loaded && loaded.root) disposeObject3DTree3D(loaded.root);
          return;
        }
        bucket.data = loaded;
        var cbs = bucket.callbacks.slice();
        bucket.callbacks = [];
        for (var i = 0; i < cbs.length; i++) cbs[i](loaded);
      });
    }

    function resolveGlbNodeByPath3D(root, nodePath, fallbackName) {
      if (!root) return null;
      if (!nodePath || nodePath === 'root') return root;
      var parts = String(nodePath).split('/').filter(function (p) { return p.length > 0; });
      var cursor = root;
      for (var i = 0; i < parts.length; i++) {
        var idx = Number(parts[i]);
        if (!cursor || !cursor.children || idx < 0 || idx >= cursor.children.length || Math.floor(idx) !== idx) {
          cursor = null;
          break;
        }
        cursor = cursor.children[idx];
      }
      if (cursor) return cursor;
      if (fallbackName) {
        var found = null;
        root.traverse(function (cand) {
          if (!found && cand.name === fallbackName) found = cand;
        });
        return found;
      }
      return null;
    }

    function safeCloneObject3D3D(source) {
      var sourceLookup = new Map();
      var cloneLookup = new Map();
      var clonedRoot = source.clone();
      function walkPair(src, cln) {
        sourceLookup.set(cln, src);
        cloneLookup.set(src, cln);
        var count = Math.min(src.children.length, cln.children.length);
        for (var i = 0; i < count; i++) {
          walkPair(src.children[i], cln.children[i]);
        }
      }
      walkPair(source, clonedRoot);
      var orphans = [];
      clonedRoot.traverse(function (node) {
        if (!node.isSkinnedMesh) return;
        var srcMesh = sourceLookup.get(node);
        if (!srcMesh || !srcMesh.skeleton || !srcMesh.skeleton.bones || srcMesh.skeleton.bones.length === 0) {
          orphans.push(node);
          return;
        }
        var clonedSkel = srcMesh.skeleton.clone();
        node.skeleton = clonedSkel;
        if (srcMesh.bindMatrix) node.bindMatrix.copy(srcMesh.bindMatrix);
        clonedSkel.bones = srcMesh.skeleton.bones.map(function (b) { return cloneLookup.get(b) || b; });
        node.bind(clonedSkel, node.bindMatrix);
      });
      for (var oi = 0; oi < orphans.length; oi++) {
        var orp = orphans[oi];
        if (!orp.parent) continue;
        var sm = new THREE.Mesh(orp.geometry, orp.material);
        sm.name = orp.name;
        sm.visible = orp.visible;
        sm.castShadow = orp.castShadow;
        sm.receiveShadow = orp.receiveShadow;
        sm.position.copy(orp.position);
        sm.quaternion.copy(orp.quaternion);
        sm.scale.copy(orp.scale);
        while (orp.children.length > 0) sm.add(orp.children[0]);
        orp.parent.add(sm);
        orp.parent.remove(orp);
      }
      return clonedRoot;
    }

    function cloneUnpackedMaterial3D(srcMat, m3, opacity, isSoftGl, hasMulti) {
      var cloned = srcMat.clone();
      var colorEd = Boolean(m3.glbBaselineColor) && String(m3.color || '').toLowerCase() !== String(m3.glbBaselineColor).toLowerCase();
      var metalEd = typeof m3.glbBaselineMetalness === 'number' && Math.abs((m3.metalness || 0) - m3.glbBaselineMetalness) > 0.005;
      var roughEd = typeof m3.glbBaselineRoughness === 'number' && Math.abs((m3.roughness || 0) - m3.glbBaselineRoughness) > 0.005;
      var emEd = Boolean(m3.glbBaselineEmissive) && String(m3.emissive || '#000000').toLowerCase() !== String(m3.glbBaselineEmissive).toLowerCase();
      var emIntEd = typeof m3.glbBaselineEmissiveIntensity === 'number' && Math.abs((m3.emissiveIntensity || 0) - m3.glbBaselineEmissiveIntensity) > 0.005;
      if (cloned.color && (colorEd || (!hasMulti && !srcMat.map && !m3.glbHasEmbeddedTexture))) {
        cloned.color.set(m3.color || '#ffffff');
      }
      if (typeof cloned.metalness === 'number' && (metalEd || !hasMulti)) {
        cloned.metalness = m3.metalness !== undefined ? m3.metalness : cloned.metalness;
      }
      if (typeof cloned.roughness === 'number' && (roughEd || !hasMulti)) {
        cloned.roughness = m3.roughness !== undefined ? m3.roughness : cloned.roughness;
      }
      if (cloned.emissive && (emEd || (!hasMulti && m3.emissive !== undefined))) {
        cloned.emissive.set(m3.emissive || '#000000');
      }
      if (typeof cloned.emissiveIntensity === 'number' && (emIntEd || (!hasMulti && m3.emissiveIntensity !== undefined))) {
        cloned.emissiveIntensity = m3.emissiveIntensity !== undefined ? m3.emissiveIntensity : 0;
      }
      if ('clearcoat' in cloned && typeof m3.clearcoat === 'number' && m3.clearcoat > 0) {
        cloned.clearcoat = m3.clearcoat;
        cloned.clearcoatRoughness = m3.clearcoatRoughness !== undefined ? m3.clearcoatRoughness : 0.12;
      }
      if (!isSoftGl && 'transmission' in cloned && typeof m3.transmission === 'number') {
        cloned.transmission = m3.transmission;
      }
      if (m3.normalMapEnabled === false && 'normalMap' in cloned) cloned.normalMap = null;
      if (cloned.normalScale && typeof m3.normalScale === 'number') cloned.normalScale.set(m3.normalScale, m3.normalScale);
      if (m3.roughnessMapEnabled === false && 'roughnessMap' in cloned) cloned.roughnessMap = null;
      if (m3.metalnessMapEnabled === false && 'metalnessMap' in cloned) cloned.metalnessMap = null;
      if ('aoMap' in cloned) {
        if (m3.aoMapEnabled === false) cloned.aoMap = null;
        else if (typeof m3.aoIntensity === 'number') cloned.aoMapIntensity = m3.aoIntensity;
      }
      if (m3.emissiveMapEnabled === false && 'emissiveMap' in cloned) cloned.emissiveMap = null;
      var baseOp = typeof srcMat.opacity === 'number' ? srcMat.opacity : 1;
      var effOp = opacity < 1 ? opacity : baseOp;
      cloned.transparent = Boolean(srcMat.transparent) || effOp < 0.999 || (!isSoftGl && (m3.transmission || 0) > 0);
      cloned.opacity = effOp;
      cloned.needsUpdate = true;
      return cloned;
    }

    function normalizeBoneKey3D(name) {
      return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    function findBoneObjectInRoot3D(root, boneName) {
      if (!root || !boneName) return null;
      var exact = root.getObjectByName(boneName);
      if (exact) return exact;
      var normTgt = normalizeBoneKey3D(boneName);
      var found = null;
      root.traverse(function (ch) {
        if (!found && ch.name && normalizeBoneKey3D(ch.name) === normTgt) found = ch;
      });
      return found;
    }

    function resolveBoneSocketScale3D(t3, bs) {
      var bx = bs && bs.scaleX !== undefined ? Number(bs.scaleX) : 1;
      var by = bs && bs.scaleY !== undefined ? Number(bs.scaleY) : 1;
      var bz = bs && bs.scaleZ !== undefined ? Number(bs.scaleZ) : 1;
      return {
        x: safeScale3D((isFinite(t3.sx) ? t3.sx : 1) * (isFinite(bx) ? bx : 1)),
        y: safeScale3D((isFinite(t3.sy) ? t3.sy : 1) * (isFinite(by) ? by : 1)),
        z: safeScale3D((isFinite(t3.sz) ? t3.sz : 1) * (isFinite(bz) ? bz : 1))
      };
    }

    function attachChildToBoneCompensated3D(parentOuterRoot, boneObj, childNode, t3, sock) {
      if (parentOuterRoot && typeof parentOuterRoot.updateMatrixWorld === 'function') {
        parentOuterRoot.updateMatrixWorld(true);
      }
      if (boneObj && typeof boneObj.updateMatrixWorld === 'function') {
        boneObj.updateMatrixWorld(true);
      }
      var wsP = new THREE.Vector3(1, 1, 1);
      var wsB = new THREE.Vector3(1, 1, 1);
      if (parentOuterRoot && typeof parentOuterRoot.getWorldScale === 'function') {
        parentOuterRoot.getWorldScale(wsP);
      }
      if (boneObj && typeof boneObj.getWorldScale === 'function') {
        boneObj.getWorldScale(wsB);
      }
      var px = isFinite(wsP.x) && Math.abs(wsP.x) > 1e-4 ? Math.abs(wsP.x) : 1;
      var py = isFinite(wsP.y) && Math.abs(wsP.y) > 1e-4 ? Math.abs(wsP.y) : 1;
      var pz = isFinite(wsP.z) && Math.abs(wsP.z) > 1e-4 ? Math.abs(wsP.z) : 1;
      var relX = isFinite(wsB.x) && Math.abs(wsB.x) > 1e-5 ? Math.abs(wsB.x) / px : 1;
      var relY = isFinite(wsB.y) && Math.abs(wsB.y) > 1e-5 ? Math.abs(wsB.y) / py : 1;
      var relZ = isFinite(wsB.z) && Math.abs(wsB.z) > 1e-5 ? Math.abs(wsB.z) / pz : 1;
      var compX = Math.max(0.001, Math.min(2000, 1 / Math.max(1e-4, relX)));
      var compY = Math.max(0.001, Math.min(2000, 1 / Math.max(1e-4, relY)));
      var compZ = Math.max(0.001, Math.min(2000, 1 / Math.max(1e-4, relZ)));
      var compGroup = null;
      for (var ci = 0; ci < boneObj.children.length; ci++) {
        if (boneObj.children[ci] && boneObj.children[ci].userData && (boneObj.children[ci].userData.__nexusBoneCompensator || boneObj.children[ci].userData.isBoneRigCompensator)) {
          compGroup = boneObj.children[ci];
          break;
        }
      }
      if (!compGroup) {
        compGroup = new THREE.Group();
        compGroup.name = '__nexusBoneCompensator__';
        compGroup.userData.__nexusBoneCompensator = true;
        compGroup.userData.isBoneRigCompensator = true;
        boneObj.add(compGroup);
      }
      compGroup.position.set(0, 0, 0);
      compGroup.rotation.set(0, 0, 0);
      compGroup.scale.set(compX, compY, compZ);
      if (childNode.parent !== compGroup) compGroup.add(childNode);
      var sk = sock || {};
      childNode.position.set(sk.offsetX || 0, sk.offsetY || 0, sk.offsetZ || 0);
      childNode.rotation.set((sk.rotX || 0) * DEG2RAD, (sk.rotY || 0) * DEG2RAD, (sk.rotZ || 0) * DEG2RAD);
      var bSc = resolveBoneSocketScale3D(t3 || { sx: 1, sy: 1, sz: 1 }, sk);
      childNode.scale.set(bSc.x, bSc.y, bSc.z);
      return compGroup;
    }

    function isWorldVisible3D(obj, objsOrMap) {
      var cur = obj;
      var seen = new Set();
      var guard = 0;
      while (cur && !seen.has(cur.id) && guard < 16) {
        if (!cur.visible) return false;
        seen.add(cur.id);
        var pid = cur.source ? cur.source.parentId : cur.parentId;
        if (!pid) break;
        if (objsOrMap && typeof objsOrMap.get === 'function') cur = objsOrMap.get(pid);
        else if (Array.isArray(objsOrMap)) cur = objsOrMap.find(function (x) { return x.id === pid; });
        else cur = null;
        guard++;
      }
      return true;
    }

    function setVis3D(obj, vis) {
      if (!obj) return;
      var nv = Boolean(vis);
      obj.visible = nv;
      if (!nv) {
        obj.vx = 0; obj.vy = 0; obj.vz = 0;
      }
    }

    function parseCmpVal3D(raw) {
      if (typeof raw === 'boolean' || typeof raw === 'number') return raw;
      var s = String(raw !== undefined && raw !== null ? raw : '').trim();
      if (s === 'true') return true;
      if (s === 'false') return false;
      if (s !== '' && !isNaN(Number(s))) return Number(s);
      return s;
    }

    function evaluateBoneSocketVisibility3D(rule, varsMap, defVis) {
      if (!rule || !rule.enabled || !rule.variableName || !String(rule.variableName).trim()) return defVis;
      var vName = String(rule.variableName).trim();
      var actual = parseCmpVal3D(varsMap && varsMap.has(vName) ? varsMap.get(vName) : false);
      var expected = parseCmpVal3D(rule.value);
      if (rule.operator === '==') return actual === expected || String(actual) === String(expected);
      if (rule.operator === '!=') return actual !== expected && String(actual) !== String(expected);
      if (rule.operator === '>') return Number(actual) > Number(expected);
      if (rule.operator === '>=') return Number(actual) >= Number(expected);
      if (rule.operator === '<') return Number(actual) < Number(expected);
      if (rule.operator === '<=') return Number(actual) <= Number(expected);
      return defVis;
    }

    function getWorldT3(o, objs) {
      var base = { x: o.t3.x, y: o.t3.y, z: o.t3.z, rx: o.t3.rx || 0, ry: o.t3.ry || 0, rz: o.t3.rz || 0, sx: o.t3.sx || 1, sy: o.t3.sy || 1, sz: o.t3.sz || 1 };
      var pid = o.source && o.source.parentId;
      var guard = 0;
      while (pid && guard < 8) {
        var par = objs.find(function (x) { return x.id === pid; });
        if (!par) break;
        var pRad = (par.t3.ry || 0) * DEG2RAD;
        var cos = Math.cos(pRad), sin = Math.sin(pRad);
        var lx = base.x * (par.t3.sx || 1), lz = base.z * (par.t3.sz || 1);
        base.x = (par.t3.x || 0) + lx * cos + lz * sin;
        base.y = (par.t3.y || 0) + base.y * (par.t3.sy || 1);
        base.z = (par.t3.z || 0) - lx * sin + lz * cos;
        base.ry += par.t3.ry || 0;
        base.sx *= par.t3.sx || 1;
        base.sy *= par.t3.sy || 1;
        base.sz *= par.t3.sz || 1;
        pid = par.source && par.source.parentId;
        guard++;
      }
      return base;
    }

    function resolvePlayer3d(objs) {
      return objs.find(function (o) {
        return o.visible && (o.source.components || []).some(function (c) {
          return c.enabled && (c.type === 'player_3d' || c.type === 'player_platformer' || c.type === 'player_topdown' || c.type === 'movement.platformer_pro' || c.type === 'movement.topdown_8dir');
        });
      }) || objs.find(function (o) {
        return o.visible && ((o.tags || []).some(function (t) { var l = String(t).toLowerCase(); return l === 'player' || l === 'jugador'; }) || String(o.name || '').toLowerCase() === 'player' || String(o.name || '').toLowerCase() === 'jugador');
      }) || null;
    }

    function applyRepeatsAndI18n3D(container) {
      if (!container) return;
      container.querySelectorAll('[data-nexus-i18n]').forEach(function (el) {
        if (el.__nxLastLocale === activeLocale3D) return;
        el.__nxLastLocale = activeLocale3D;
        var k = el.getAttribute('data-nexus-i18n');
        if (k) el.textContent = t3D(k);
      });
      container.querySelectorAll('[data-nexus-repeat]').forEach(function (el) {
        var tRef = el.getAttribute('data-nexus-repeat');
        var rows = queryDataTable3D(tRef);
        if (!Array.isArray(rows)) return;
        if (!el.__nxTplHtml) {
          var rowEl = el.querySelector('[data-nexus-row]') || el.firstElementChild;
          el.__nxTplHtml = rowEl ? rowEl.outerHTML : '<div>{{name}}</div>';
        }
        var sig = activeLocale3D + ':' + JSON.stringify(rows);
        if (el.__nxLastSig === sig) return;
        el.__nxLastSig = sig;
        el.innerHTML = rows.map(function (r) {
          return el.__nxTplHtml.replace(/@t\\(([^)]+)\\)/g, function (_m, k) { return t3D(String(k).trim()); })
            .replace(/\\{\\{([a-zA-Z0-9_.-]+)\\}\\}/g, function (_m, c) { return r[c] !== undefined && r[c] !== null ? String(r[c]) : ''; });
        }).join('');
      });
    }

    function syncVarsAndBars3D(container) {
      if (!container || !activeSim) return;
      container.querySelectorAll('[data-nexus-var], [data-nexus-progress]').forEach(function (el) {
        var vn = el.getAttribute('data-nexus-var');
        if (vn && activeSim.variables.has(vn)) el.textContent = String(activeSim.variables.get(vn));
        var prog = el.getAttribute('data-nexus-progress');
        if (prog) {
          var parts = prog.split('/');
          var val = Number(activeSim.variables.get(parts[0]) || 0);
          var max = Math.max(1, Number(parts[1] || el.getAttribute('data-nexus-max') || 100));
          el.style.width = Math.max(0, Math.min(100, (val / max) * 100)) + '%';
        }
      });
    }

    var lastWidgetRefreshAt = 0;
    var lastWidgetRefreshSig = '';
    function refreshWidgetsDom(force) {
      if (!activeSim) return;
      var nowW = typeof performance !== 'undefined' ? performance.now() : Date.now();
      var dynArr = activeSim.dynamicWidgets || [];
      var dynKey = dynArr.map(function (w) {
        return w.id + '|' + w.visible + '|' + w.x + '|' + w.y + '|' + (w.width || '') + '|' + (w.height || '') + '|' + (w.html || '') + '|' + (w.css || '') + '|' + JSON.stringify(w.style || {});
      }).join(';;');
      var varSig = activeLocale3D + '|' + dynKey + '|';
      activeSim.variables.forEach(function (vv, vk) { varSig += vk + '=' + vv + ';'; });
      if (!force && varSig === lastWidgetRefreshSig && (nowW - lastWidgetRefreshAt) < 250) return;
      lastWidgetRefreshSig = varSig;
      lastWidgetRefreshAt = nowW;
      if (hudScoreBox && scoreSpan) {
        var pts = Number(activeSim.variables.get('puntos') || 0);
        hudScoreBox.classList.toggle('hidden', pts === 0);
        scoreSpan.textContent = String(pts);
      }
      if (dynWidgetsHost.__lastKey !== dynKey) {
        dynWidgetsHost.__lastKey = dynKey;
        dynWidgetsHost.innerHTML = '';
        var dynCss = '';
        dynArr.forEach(function (dw) {
          if (!dw.visible) return;
          var parsedDyn = extractWidgetHtmlAndCss3D(dw.html || '', dw.css || '', dw.id);
          if (parsedDyn.css) dynCss += parsedDyn.css + '\\n';
          var dEl = document.createElement('div');
          dEl.setAttribute('data-nx-widget', dw.id);
          var cssPos = 'position:absolute;left:' + (dw.x || 24) + 'px;top:' + (dw.y || 24) + 'px;pointer-events:auto;z-index:35;';
          if (dw.width) cssPos += 'width:' + dw.width + 'px;';
          if (dw.height) cssPos += 'height:' + dw.height + 'px;';
          dEl.style.cssText = cssPos;
          if (dw.style && typeof dw.style === 'object') {
            Object.keys(dw.style).forEach(function (sk) { dEl.style[sk] = dw.style[sk]; });
          }
          dEl.innerHTML = parsedDyn.html.replace(/@t\\(([^)]+)\\)/g, function (_m, k) { return t3D(String(k).trim()); });
          dynWidgetsHost.appendChild(dEl);
        });
        var dynStyle = document.getElementById('nx-dyn-widgets-style');
        if (dynCss) {
          if (!dynStyle) {
            dynStyle = document.createElement('style');
            dynStyle.id = 'nx-dyn-widgets-style';
            document.head.appendChild(dynStyle);
          }
          dynStyle.textContent = dynCss;
        } else if (dynStyle) {
          dynStyle.textContent = '';
        }
      }
      applyRepeatsAndI18n3D(widgetsHost);
      applyRepeatsAndI18n3D(dynWidgetsHost);
      syncVarsAndBars3D(widgetsHost);
      syncVarsAndBars3D(dynWidgetsHost);
      var toasts = activeSim.activeToasts || [];
      var tKey = toasts.map(function (t) { return t.id + ':' + t.text; }).join('|');
      if (toastHost.__lastKey !== tKey) {
        toastHost.__lastKey = tKey;
        toastHost.innerHTML = '';
        toasts.forEach(function (t) {
          var badge = document.createElement('div');
          badge.style.cssText = 'background:rgba(15,23,42,0.92);color:#f8fafc;border:1px solid rgba(56,189,248,0.45);border-radius:10px;padding:7px 14px;font:600 13px/1.3 sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.45);';
          badge.textContent = t.text;
          toastHost.appendChild(badge);
        });
      }
    }

    function setWidgetDisplay3D(target, op) {
      var el = widgetsHost.querySelector('[data-nx-widget="' + target + '"]') || dynWidgetsHost.querySelector('[data-nx-widget="' + target + '"]');
      if (!el && currentScene) {
        var f = (currentScene.objects || []).find(function (o) { return o.type === 'ui_widget' && o.name === target; });
        if (f) el = widgetsHost.querySelector('[data-nx-widget="' + f.id + '"]');
      }
      if (!el) return;
      if (op === 'open') el.style.display = 'block';
      else if (op === 'close') el.style.display = 'none';
      else el.style.display = el.style.display === 'none' ? 'block' : 'none';
    }

    function mountSceneWidgets(sceneObj) {
      widgetsHost.innerHTML = '';
      var styleOld = document.getElementById('nx-widgets-style');
      if (styleOld) styleOld.remove();
      var styleEl = document.createElement('style');
      styleEl.id = 'nx-widgets-style';
      var cssAcc = '';

      (sceneObj.objects || []).forEach(function (o) {
        if (o.type !== 'ui_widget' || !o.uiWidget) return;
        var w = o.uiWidget;
        var parsedW = extractWidgetHtmlAndCss3D(w.html || '', w.css || '', o.id);
        if (parsedW.css) cssAcc += parsedW.css + '\\n';
        var wrap = document.createElement('div');
        wrap.setAttribute('data-nx-widget', o.id);
        wrap.style.cssText = 'position:absolute;left:' + o.transform.x + 'px;top:' + o.transform.y + 'px;width:' + o.transform.width + 'px;height:' + o.transform.height + 'px;pointer-events:' + (w.interactive !== false ? 'auto' : 'none') + ';z-index:' + (w.zIndex || 25) + ';display:' + (o.visible && w.visibleAtStart !== false ? 'block' : 'none') + ';';
        wrap.innerHTML = parsedW.html.replace(/@t\\(([^)]+)\\)/g, function (_m, k) { return t3D(String(k).trim()); });
        wrap.addEventListener('click', function (ev) {
          var tgt = ev.target && ev.target.closest ? ev.target.closest('[data-nexus-action]') : null;
          if (!tgt) return;
          var act = tgt.getAttribute('data-nexus-action') || '';
          var prm = tgt.getAttribute('data-nexus-param') || '';
          var val = tgt.getAttribute('data-nexus-value') || '';
          if (act === 'pause.toggle') setPaused(!paused);
          else if (act === 'fullscreen.toggle') {
            if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {});
            else document.exitFullscreen().catch(function () {});
          }
          else if (act === 'ui.closeSelf') wrap.style.display = 'none';
          else if (act === 'ui.open') setWidgetDisplay3D(prm, 'open');
          else if (act === 'ui.close') setWidgetDisplay3D(prm, 'close');
          else if (act === 'ui.toggle') setWidgetDisplay3D(prm, 'toggle');
          else if (act === 'scene.restart') loadScene3D(currentScene.id);
          else if (act === 'scene.next' || act === 'scene.nextLevel') {
            var nT3 = currentScene.nextSceneId;
            if (!nT3 && scenes && scenes.length > 0) {
              var idx3 = scenes.findIndex(function (s) { return s.id === currentScene.id; });
              if (idx3 >= 0 && scenes[idx3 + 1]) nT3 = scenes[idx3 + 1].id;
            }
            if (nT3) loadScene3D(nT3);
          }
          else if (act === 'scene.load') loadScene3D(prm);
          else if (act === 'audio.play') playSfx(prm || 'coin', Number(val || 0.8));
          else if (act === 'var.add' && activeSim) activeSim.variables.set(prm, Number(activeSim.variables.get(prm) || 0) + Number(val || 1));
          else if (act === 'var.set' && activeSim) activeSim.variables.set(prm, isNaN(Number(val)) ? val : Number(val));
          else if (act === 'event.emit' && activeSim) activeSim.queuedEvents.push(prm);
          else if (act === 'dialogue.start') startDialogue3D(prm);
          refreshWidgetsDom();
        });
        wrap.querySelectorAll('input[data-nexus-audio-bus]').forEach(function (inp) {
          var bus = inp.getAttribute('data-nexus-audio-bus');
          if (audioBuses[bus] !== undefined) inp.value = String(audioBuses[bus]);
          inp.addEventListener('input', function () {
            audioBuses[bus] = Number(inp.value);
            if (currentMusic && bus === 'music') currentMusic.gain.gain.value = currentMusic.vol * channelGain('music');
          });
        });
        widgetsHost.appendChild(wrap);
      });
      styleEl.textContent = cssAcc;
      document.head.appendChild(styleEl);
    }

    function evalEasing3D(easing, t) {
      var x = Math.max(0, Math.min(1, t));
      if (easing === 'easeIn') return x * x * x;
      if (easing === 'easeOut') return 1 - Math.pow(1 - x, 3);
      if (easing === 'easeInOut') return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      if (easing === 'bounce') {
        var n1 = 7.5625, d1 = 2.75;
        if (x < 1 / d1) return n1 * x * x;
        if (x < 2 / d1) { var y1 = x - 1.5 / d1; return n1 * y1 * y1 + 0.75; }
        if (x < 2.5 / d1) { var y2 = x - 2.25 / d1; return n1 * y2 * y2 + 0.9375; }
        var y3 = x - 2.625 / d1;
        return n1 * y3 * y3 + 0.984375;
      }
      return x;
    }

    function getParticleDefaults3D(preset) {
      var map = {
        fire: { rate: 30, maxParticles: 100, speedMin: 40, speedMax: 110, angleDeg: -90, spreadDeg: 36, gravity: -40, sizeStart: 0.38, sizeEnd: 0.08, lifetime: 0.65, colorStart: '#facc15', colorEnd: '#ef4444', alphaStart: 0.9, alphaEnd: 0 },
        smoke: { rate: 16, maxParticles: 80, speedMin: 20, speedMax: 55, angleDeg: -90, spreadDeg: 45, gravity: -20, sizeStart: 0.34, sizeEnd: 0.72, lifetime: 1.2, colorStart: '#94a3b8', colorEnd: '#334155', alphaStart: 0.55, alphaEnd: 0 },
        sparks: { rate: 36, maxParticles: 120, speedMin: 120, speedMax: 260, angleDeg: -90, spreadDeg: 140, gravity: 340, sizeStart: 0.24, sizeEnd: 0.04, lifetime: 0.5, colorStart: '#fef08a', colorEnd: '#f97316', alphaStart: 1, alphaEnd: 0 },
        magic: { rate: 24, maxParticles: 90, speedMin: 25, speedMax: 80, angleDeg: 0, spreadDeg: 360, gravity: -15, sizeStart: 0.3, sizeEnd: 0.05, lifetime: 0.9, colorStart: '#c084fc', colorEnd: '#38bdf8', alphaStart: 0.95, alphaEnd: 0 },
        explosion: { rate: 60, maxParticles: 140, speedMin: 90, speedMax: 280, angleDeg: 0, spreadDeg: 360, gravity: 120, sizeStart: 0.44, sizeEnd: 0.06, lifetime: 0.45, colorStart: '#fde047', colorEnd: '#dc2626', alphaStart: 1, alphaEnd: 0 },
        liquid: { rate: 38, maxParticles: 160, speedMin: 55, speedMax: 160, angleDeg: -90, spreadDeg: 140, gravity: 480, sizeStart: 0.32, sizeEnd: 0.08, lifetime: 0.72, colorStart: '#38bdf8', colorEnd: '#0284c7', alphaStart: 0.9, alphaEnd: 0.1, particleShape: 'liquid' },
        waterfall: { rate: 55, maxParticles: 200, speedMin: 70, speedMax: 150, angleDeg: 90, spreadDeg: 28, gravity: 520, sizeStart: 0.36, sizeEnd: 0.14, lifetime: 0.88, colorStart: '#bae6fd', colorEnd: '#0ea5e9', alphaStart: 0.85, alphaEnd: 0.05, emitterShape: 'box', particleShape: 'liquid' },
        ripple: { rate: 12, maxParticles: 48, speedMin: 4, speedMax: 14, angleDeg: 0, spreadDeg: 360, gravity: 0, sizeStart: 0.25, sizeEnd: 1.25, lifetime: 0.78, colorStart: '#e0f2fe', colorEnd: '#38bdf8', alphaStart: 0.75, alphaEnd: 0, particleShape: 'ring' }
      };
      return map[preset] || map.sparks;
    }

    function sampleVfxCurve3D(curve, t, fallbackStart, fallbackEnd) {
      var clamped = Math.max(0, Math.min(1, t));
      if (curve && curve.length >= 2) {
        var scaled = clamped * (curve.length - 1);
        var i0 = Math.min(curve.length - 2, Math.floor(scaled));
        var f = scaled - i0;
        var v0 = curve[i0] !== undefined ? curve[i0] : 1;
        var v1 = curve[i0 + 1] !== undefined ? curve[i0 + 1] : v0;
        return fallbackStart * (v0 + (v1 - v0) * f);
      }
      return fallbackStart + (fallbackEnd - fallbackStart) * clamped;
    }

    function evalKeyframeCurve3D(kfs, timeSec, fallbackVal) {
      if (!kfs || kfs.length === 0) return fallbackVal;
      var sorted = kfs.slice().sort(function (a, b) { return a.time - b.time; });
      if (sorted.length === 1) return sorted[0].value;
      if (timeSec <= sorted[0].time) return sorted[0].value;
      var last = sorted[sorted.length - 1];
      if (timeSec >= last.time) return last.value;
      for (var i = 0; i < sorted.length - 1; i++) {
        var k0 = sorted[i], k1 = sorted[i + 1];
        if (timeSec >= k0.time && timeSec <= k1.time) {
          var dt = Math.max(0.0001, k1.time - k0.time);
          var u = Math.max(0, Math.min(1, (timeSec - k0.time) / dt));
          var mode = k0.interpolation || 'smooth';
          if (mode === 'step') return k0.value;
          if (mode === 'linear') return k0.value + (k1.value - k0.value) * u;
          if (mode === 'bezier') {
            var prev = sorted[Math.max(0, i - 1)], next = sorted[Math.min(sorted.length - 1, i + 2)];
            var aM0 = i === 0 ? (k1.value - k0.value) / dt : (k1.value - prev.value) / Math.max(0.0001, k1.time - prev.time);
            var aM1 = i + 1 === sorted.length - 1 ? (k1.value - k0.value) / dt : (next.value - k0.value) / Math.max(0.0001, next.time - k0.time);
            var m0 = (k0.outTangent !== undefined ? k0.outTangent : aM0) * dt;
            var m1 = (k1.inTangent !== undefined ? k1.inTangent : aM1) * dt;
            var u2 = u * u, u3 = u2 * u;
            return (2 * u3 - 3 * u2 + 1) * k0.value + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * k1.value + (u3 - u2) * m1;
          }
          var s = u * u * (3 - 2 * u);
          return k0.value + (k1.value - k0.value) * s;
        }
      }
      return last.value;
    }

    function interpolateHexColor3D(cStart, cMid, cEnd, t) {
      function pRgb(hex) {
        var c = String(hex || '#ffffff').replace('#', '').trim();
        var full = c.length === 3 ? c[0] + c[0] + c[1] + c[1] + c[2] + c[2] : (c + 'ffffff').slice(0, 6);
        var n = parseInt(full, 16);
        if (!Number.isFinite(n)) return [255, 255, 255];
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      }
      var cl = Math.max(0, Math.min(1, t));
      var aS = cStart, bS = cEnd, u = cl;
      if (cMid) {
        if (cl < 0.5) { aS = cStart; bS = cMid; u = cl * 2; }
        else { aS = cMid; bS = cEnd; u = (cl - 0.5) * 2; }
      }
      var p1 = pRgb(aS), p2 = pRgb(bS);
      var r = Math.round(p1[0] + (p2[0] - p1[0]) * u);
      var g = Math.round(p1[1] + (p2[1] - p1[1]) * u);
      var b = Math.round(p1[2] + (p2[2] - p1[2]) * u);
      return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }

    function catmull1D3(p0, p1, p2, p3, t) {
      var t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }

    function burstParticles3D(x, y, z, count, cfg) {
      var col = (cfg && cfg.colorStart) || '#fbbf24';
      var colMid = (cfg && cfg.colorMid) || null;
      var colEnd = (cfg && cfg.colorEnd) || col;
      var sMin = (cfg && cfg.speedMin !== undefined ? cfg.speedMin : 30) * 0.04;
      var sMax = (cfg && cfg.speedMax !== undefined ? cfg.speedMax : 90) * 0.04;
      var sz = Math.max(0.08, (cfg && cfg.sizeStart) || 0.4);
      var szEnd = cfg && cfg.sizeEnd !== undefined ? Math.max(0.02, cfg.sizeEnd) : 0.06;
      var life = Math.max(0.05, (cfg && cfg.lifetime) || 0.65);
      var eShape = (cfg && cfg.emitterShape) || 'point';
      var eRad = Math.max(0, (cfg && cfg.emitterRadius) !== undefined ? cfg.emitterRadius : 0.45);
      var pShape = (cfg && cfg.particleShape) || (cfg && (cfg.preset === 'liquid' || cfg.preset === 'waterfall') ? 'liquid' : cfg && cfg.preset === 'ripple' ? 'ring' : 'circle');
      var aStart = cfg && cfg.alphaStart !== undefined ? cfg.alphaStart : (cfg && cfg.blendAlpha !== undefined ? cfg.blendAlpha : 0.9);
      var aEnd = cfg && cfg.alphaEnd !== undefined ? cfg.alphaEnd : 0;
      var pCols = Math.max(1, (cfg && cfg.cols) || 1);
      var pRows = Math.max(1, (cfg && cfg.rows) || 1);
      var pFps = Math.max(1, (cfg && cfg.spritesheetFps) || 12);
      var rMin = cfg && cfg.rotInitialMin !== undefined ? cfg.rotInitialMin : 0;
      var rMax = cfg && cfg.rotInitialMax !== undefined ? cfg.rotInitialMax : 360;
      var texAssetId = cfg && (cfg.assetId || cfg.textureAssetId);
      var customTex = null;
      if (texAssetId === '__proc_dust__') {
        customTex = getProcStepDustTex3D();
      } else if (texAssetId && (assetMap.has(texAssetId) || OFFLINE_ASSETS[texAssetId])) {
        customTex = particleTexCache.get(texAssetId) || null;
        if (!customTex) {
          customTex = loadTexture3D(texAssetId);
          customTex.colorSpace = THREE.SRGBColorSpace;
          particleTexCache.set(texAssetId, customTex);
        }
      }
      var spreadRad = (((cfg && cfg.spreadDeg !== undefined ? cfg.spreadDeg : 90) * Math.PI) / 180) * 0.5;
      var maxCap3 = 2400;
      for (var i = 0; i < count && particles3D.length < maxCap3; i++) {
        var phi = Math.random() * Math.PI * 2;
        var sp = sMin + Math.random() * Math.max(0.15, sMax - sMin);
        var elev = Math.PI * 0.5 - (Math.random() - 0.5) * Math.min(Math.PI, spreadRad);
        var horiz = Math.cos(elev) * sp;
        var ox = 0, oy = 0, oz = 0;
        if (eShape === 'ring') { var ra = Math.random() * Math.PI * 2; ox = Math.cos(ra) * eRad; oz = Math.sin(ra) * eRad; }
        else if (eShape === 'sphere') { var sa = Math.random() * Math.PI * 2, sr = Math.sqrt(Math.random()) * eRad; ox = Math.cos(sa) * sr; oy = (Math.random() - 0.5) * sr; oz = Math.sin(sa) * sr; }
        else if (eShape === 'box') { ox = (Math.random() - 0.5) * eRad * 2; oy = (Math.random() - 0.5) * eRad * 2; oz = (Math.random() - 0.5) * eRad * 2; }
        else if (eShape === 'line') { ox = (Math.random() - 0.5) * eRad * 2; }
        var pm;
        if (customTex) {
          var instTex = (pCols > 1 || pRows > 1) ? customTex.clone() : customTex;
          if (pCols > 1 || pRows > 1) {
            instTex.repeat.set(1 / pCols, 1 / pRows);
            instTex.offset.set(0, 1 - 1 / pRows);
            instTex.needsUpdate = true;
          }
          var spMat = new THREE.SpriteMaterial({
            map: instTex,
            color: col,
            transparent: true,
            opacity: aStart,
            depthWrite: false,
            rotation: (rMin + Math.random() * (rMax - rMin)) * DEG2RAD,
            blending: cfg && cfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending
          });
          pm = new THREE.Sprite(spMat);
        } else {
          var pMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: aStart });
          pm = new THREE.Mesh(particleSharedGeo, pMat);
        }
        pm.position.set(x + ox, y + oy, z + oz);
        var sScale = customTex ? Math.max(0.08, sz * 0.14) : sz;
        pm.scale.set(sScale, pShape === 'liquid' && !customTex ? sScale * 1.45 : pShape === 'ring' && !customTex ? sScale * 0.25 : sScale, sScale);
        particleGroup.add(pm);
        particles3D.push({
          mesh: pm, isSprite: Boolean(customTex),
          vx: Math.cos(phi) * horiz, vy: Math.sin(elev) * sp, vz: Math.sin(phi) * horiz,
          gravity: cfg && cfg.gravity !== undefined ? cfg.gravity * 0.025 : 9.8,
          gravityX: cfg && cfg.gravityX ? cfg.gravityX * 0.025 : 0,
          rotationSpeed: (cfg && cfg.rotationSpeed) || 0,
          cols: pCols, rows: pRows, spritesheetFps: pFps,
          age: 0, maxAge: life, sizeStart: customTex ? sz * 0.14 : sz, sizeEnd: customTex ? szEnd * 0.14 : szEnd,
          colorStart: col, colorMid: colMid, colorEnd: colEnd,
          alphaStart: aStart, alphaEnd: aEnd, drag: Math.max(0, (cfg && cfg.drag) || 0),
          turbulence: Math.max(0, (cfg && cfg.turbulence) || 0), particleShape: pShape,
          sizeCurve: cfg && cfg.sizeCurve, alphaCurve: cfg && cfg.alphaCurve, speedCurve: cfg && cfg.speedCurve
        });
      }
    }

    function loadScene3D(idOrName) {
      var target = scenes.find(function (s) { return s.id === idOrName || s.name === idOrName; }) || scenes[0];
      if (!target) return;
      currentScene = cloneData(target);
      clearRawGlbCache3D();
      clearAllStreamingResources3D();
      currentActiveDpr3D = software ? 1 : Math.min(window.devicePixelRatio || 1, getMaxDpr3D(currentScene));
      webgl.setPixelRatio(currentActiveDpr3D);
      resizeRenderer();
      while (worldGroup.children.length > 0) worldGroup.remove(worldGroup.children[0]);
      while (particleGroup.children.length > 0) particleGroup.remove(particleGroup.children[0]);
      if (currentScene.worldStreaming && currentScene.worldStreaming.enabled) {
        activeStreamState3D = buildStreamingContext3D(currentScene);
      }
      nodeMap3d.clear();
      meshBindings.clear();
      loadedRoots3D.clear();
      lodBindings3D.clear();
      pendingBoneSockets3D = [];
      lastFadeOpacity3D.clear();
      hpBarsHost3D.innerHTML = '';
      activeDialogue3D = null;
      renderDialogueOverlay3D();
      lightBindings.clear();
      mixerMap.clear();
      waterBindings.clear();
      wakeTrails3D.clear();
      footprintSystems3D.forEach(function (fpS) {
        fpS.meshes.forEach(function (m) { worldGroup.remove(m); });
      });
      footprintSystems3D.clear();
      ripplePool3D = [];
      var procRipT3D = getProcWaterRippleTex();
      for (var riP = 0; riP < 24; riP++) {
        var rGeo = new THREE.PlaneGeometry(1.5, 1.5);
        rGeo.rotateX(-Math.PI / 2);
        var rMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', map: procRipT3D, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
        var rMesh = new THREE.Mesh(rGeo, rMat);
        rMesh.visible = false;
        rMesh.frustumCulled = false;
        worldGroup.add(rMesh);
        ripplePool3D.push({ active: false, x: 0, y: 0, z: 0, age: 0, maxAge: 1.15, scale: 0.1, maxScale: 3.0, opacity: 0.85, mesh: rMesh });
      }
      foliageBindings.clear();
      softBodyMeshes.forEach(function (v) { if (v && v.deformer) disposeSoftBodyDeformer3D(v.deformer); });
      softBodyMeshes.clear();
      vehicleWheelMeshes.clear();
      trimeshCache.clear();
      particles3D = [];

      var lt = currentScene.lighting || { ambientColor: '#b7c7e8', ambientIntensity: 0.48, smartBounce: true, bounceIntensity: 0.65, skyColor: '#8cb8ff', groundColor: '#2d2722', sunColor: '#fff5dd', sunIntensity: 1.45, fogEnabled: true, fogColor: currentScene.backgroundColor || '#131622', fogNear: 20, fogFar: 90 };
      var dnInit = lt.dayNightEnabled ? computeDayNightLighting(lt, lt.timeOfDay) : null;
      var skyState = dnInit || { zenithColor: lt.skyColor || '#1d4ed8', horizonColor: currentScene.backgroundColor || '#131622', sunColor: lt.sunColor || '#fff5dd', sunIntensity: lt.sunIntensity !== undefined ? lt.sunIntensity : 1.45, ambientColor: lt.ambientColor || '#b7c7e8', ambientIntensity: lt.ambientIntensity !== undefined ? lt.ambientIntensity : 0.48, fogColor: lt.fogColor || currentScene.backgroundColor || '#131622', sunPosition: [16, 28, 14] };

      threeScene.background = new THREE.Color(currentScene.backgroundColor || '#131622');
      threeScene.fog = lt.fogEnabled ? new THREE.Fog(dnInit ? dnInit.fogColor : (lt.fogColor || currentScene.backgroundColor || '#131622'), lt.fogNear || 20, lt.fogFar || 90) : null;
      skyRef = createSkyDomeMesh(skyState.zenithColor, skyState.horizonColor, {
        cloudsEnabled: lt.cloudsEnabled !== false,
        cloudDensity: lt.cloudDensity !== undefined ? lt.cloudDensity : 0.55,
        cloudSpeed: lt.cloudSpeed !== undefined ? lt.cloudSpeed : 0.006,
        cloudScale: lt.cloudScale !== undefined ? lt.cloudScale : 1.0,
        cloudOpacity: lt.cloudOpacity !== undefined ? lt.cloudOpacity : 0.55,
        cloudTint: lt.cloudTint || '#f8fafc',
        sunPosition: skyState.sunPosition,
        duskWeight: dnInit ? dnInit.duskWeight : 0
      });
      skyRef.mesh.visible = Boolean(lt.dayNightEnabled && !lt.skyDomeAssetId);
      worldGroup.add(skyRef.mesh);
      if (lt.skyDomeAssetId && (assetMap.has(lt.skyDomeAssetId) || OFFLINE_ASSETS[lt.skyDomeAssetId])) {
        loadTexture3D(lt.skyDomeAssetId, function (skyTex) {
          skyTex.mapping = THREE.EquirectangularReflectionMapping;
          skyTex.colorSpace = THREE.SRGBColorSpace;
          threeScene.background = skyTex;
          threeScene.environment = skyTex;
          if (skyRef && skyRef.mesh) skyRef.mesh.visible = false;
        });
      }

      ambientLightRef = new THREE.AmbientLight(skyState.ambientColor, skyState.ambientIntensity);
      worldGroup.add(ambientLightRef);
      hemiLightRef = null;
      if (lt.smartBounce !== false || lt.dayNightEnabled) {
        hemiLightRef = new THREE.HemisphereLight(dnInit ? dnInit.zenithColor : (lt.skyColor || '#8cb8ff'), lt.groundColor || '#2d2722', lt.bounceIntensity !== undefined ? lt.bounceIntensity : 0.65);
        hemiLightRef.position.set(0, 30, 0);
        worldGroup.add(hemiLightRef);
      }
      sunLightRef = new THREE.DirectionalLight(skyState.sunColor, skyState.sunIntensity);
      sunLightRef.position.set(skyState.sunPosition[0], skyState.sunPosition[1], skyState.sunPosition[2]);
      if (!software) { sunLightRef.castShadow = true; sunLightRef.shadow.mapSize.set(1024, 1024); }
      worldGroup.add(sunLightRef);
      worldGroup.add(particleGroup);

      var hasInfHorizon = (currentScene.objects || []).some(function (o) {
        return o.visible && o.type === 'mesh_3d' && o.mesh3d && o.mesh3d.shape === 'terrain' && o.mesh3d.terrainData && o.mesh3d.terrainData.infiniteHorizon;
      });
      if (hasInfHorizon) {
        var infGeo = new THREE.PlaneGeometry(900, 900);
        infGeo.rotateX(-Math.PI / 2);
        var infMesh = new THREE.Mesh(infGeo, new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.94, metalness: 0.02 }));
        infMesh.position.y = -0.18;
        infMesh.receiveShadow = !software;
        worldGroup.add(infMesh);
      }

      if (currentScene.backgroundMusic && currentScene.backgroundMusic.assetId && currentScene.backgroundMusic.autoPlay !== false) {
        playMusic(currentScene.backgroundMusic.assetId, currentScene.backgroundMusic.volume, currentScene.backgroundMusic.loop);
      }

      var obstaclePts = [];
      (currentScene.objects || []).forEach(function (src) {
        if (src.visible && src.type === 'mesh_3d' && src.mesh3d && src.mesh3d.shape !== 'terrain' && src.mesh3d.shape !== 'water' && src.mesh3d.shape !== 'plane' && src.mesh3d.shape !== 'grass_field' && (!src.physics3d || src.physics3d.bodyType === 'static')) {
          var t = src.transform3d || { x: 0, y: 0, z: 0 };
          obstaclePts.push(new THREE.Vector3(t.x, t.y, t.z));
        }
      });

      var softBodySims = new Map();
      var vehicleSims = new Map();

      function attachNode3D(src, node) {
        var tInit = src.transform3d || { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
        node.position.set(tInit.x || 0, tInit.y || 0, tInit.z || 0);
        node.rotation.set((tInit.rx || 0) * DEG2RAD, (tInit.ry || 0) * DEG2RAD, (tInit.rz || 0) * DEG2RAD, src.vehicle && src.vehicle.enabled ? 'YXZ' : 'XYZ');
        node.scale.set(safeScale3D(tInit.sx !== undefined ? tInit.sx : 1), safeScale3D(tInit.sy !== undefined ? tInit.sy : 1), safeScale3D(tInit.sz !== undefined ? tInit.sz : 1));
        nodeMap3d.set(src.id, node);
        var pid = src.parentId;
        if (pid && pid !== src.id && nodeMap3d.has(pid)) nodeMap3d.get(pid).add(node);
        else worldGroup.add(node);
      }

      if (activeSim && activeSim.mpSocket) {
        try { activeSim.mpSocket.close(); } catch (_) {}
        activeSim.mpSocket = null;
      }

      function mountObject3DInstance(src, obsPts, sbSims, vehSims) {
        var t3 = src.transform3d ? cloneData(src.transform3d) : { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
        var hpComp = (src.components || []).find(function (c) { return c.enabled && (c.type === 'health' || c.type === 'combat.health_system'); });
        var initMaxHp = hpComp && hpComp.config && hpComp.config.maxHp !== undefined ? Math.max(1, Number(hpComp.config.maxHp)) : 100;
        var animInit = (src.animStateMachine && src.animStateMachine.states && src.animStateMachine.states.length > 0)
          ? (src.animStateMachine.states.find(function (s) { return s.id === src.animStateMachine.initialStateId; }) || src.animStateMachine.states[0])
          : null;
        var initClipDef = animInit ? safeClip3d(animInit) : ((src.mesh3d && src.mesh3d.clipNames && src.mesh3d.clipNames[0]) || '');
        var st = { id: src.id, name: src.name, type: src.type, visible: src.visible, layer: src.layer || 'Default', tags: Array.isArray(src.tags) ? src.tags.slice() : [], t3: t3, originT3: cloneData(t3), vx: 0, vy: 0, vz: 0, isGrounded: false, coyoteTimer: 0, jumpBufferTimer: 0, jumpsUsed: 0, dashTimer: 0, dashCooldownTimer: 0, patrolPhase: 0, waypointIndex: 0, waypointForward: true, invulnTimer: 0, hp: initMaxHp, maxHp: initMaxHp, _prevHp: undefined, alertTimer: 0, lastKnownTarget: null, currentAnimState: animInit ? animInit.name : '', activeClip: initClipDef, activeAnimAssetId: animInit ? (animInit.assetId || null) : null, animTimeScale: animInit ? Math.max(0.1, animInit.timeScale || 1) : 1, animLoopMode: animInit ? (animInit.loopMode || 'LoopRepeat') : 'LoopRepeat', animProgress: 0, _lastSeenAnimProgress: 0, animElapsed: 0, animFinished: false, blendDuration: 0.25, navPath: [], navTimer: 0, source: src };
        if (src.boneSocket && src.boneSocket.boneName && src.parentId) {
          pendingBoneSockets3D.push({ childId: src.id, parentId: src.parentId, obj: src });
        }

        if (src.type === 'container' || src.type === 'camera_3d') {
          var cGrp = new THREE.Group();
          attachNode3D(src, cGrp);
          meshBindings.set(src.id, cGrp);
        } else if (src.type === 'mesh_3d') {
          var m3 = src.mesh3d || { shape: 'box', color: '#3b82f6', metalness: 0.2, roughness: 0.65, castShadow: true, receiveShadow: true };
          if (m3.shape === 'water' && m3.waterConfig) {
            var wc3d = m3.waterConfig;
            var wFoamT = wc3d.foamTextureAssetId && (assetMap.has(wc3d.foamTextureAssetId) || OFFLINE_ASSETS[wc3d.foamTextureAssetId])
              ? loadTexture3D(wc3d.foamTextureAssetId, function (t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; })
              : null;
            var wNormT = wc3d.normalTextureAssetId && (assetMap.has(wc3d.normalTextureAssetId) || OFFLINE_ASSETS[wc3d.normalTextureAssetId])
              ? loadTexture3D(wc3d.normalTextureAssetId)
              : null;
            var wWfT = wc3d.waterfallTextureAssetId && (assetMap.has(wc3d.waterfallTextureAssetId) || OFFLINE_ASSETS[wc3d.waterfallTextureAssetId])
              ? loadTexture3D(wc3d.waterfallTextureAssetId, function (t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; })
              : null;
            var wDepthT = wc3d.preset === 'waterfall' ? null : buildSceneWaterDepthTexture3D(currentScene.objects || [], src, t3, 64);
            var wb = createWaterSurfaceMesh(wc3d, obsPts, { foamTexture: wFoamT, normalTexture: wNormT, waterfallTexture: wWfT, depthTexture: wDepthT, waterWorldPos: { x: t3.x, z: t3.z } });
            wb.mesh.position.set(t3.x, t3.y, t3.z);
            attachNode3D(src, wb.mesh);
            meshBindings.set(src.id, wb.mesh);
            waterBindings.set(src.id, wb);
          } else if (m3.shape === 'grass_field' && m3.foliageConfig) {
            var fCfg = m3.foliageConfig;
            var folHolder = new THREE.Group();
            var leafAid = (fCfg.leaves && fCfg.leaves.assetId) || fCfg.assetId;
            var barkAid = fCfg.trunk && fCfg.trunk.assetId;
            var leafTex3d = leafAid && (assetMap.has(leafAid) || OFFLINE_ASSETS[leafAid])
              ? loadTexture3D(leafAid, function (t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; })
              : null;
            var barkTex3d = barkAid && (assetMap.has(barkAid) || OFFLINE_ASSETS[barkAid])
              ? loadTexture3D(barkAid, function (t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; })
              : null;
            var refObjsInit = activeSim ? activeSim.objects : [];
            var fb = createWindFoliageInstancedMesh(fCfg, {
              leafTexture: leafTex3d,
              barkTexture: barkTex3d,
              castShadow: m3.castShadow !== false && !software,
              receiveShadow: m3.receiveShadow !== false && !software,
              groundHeightFn: function (wx, wz) { return groundHeightAt(refObjsInit, wx, wz); }
            });
            fb.update(0, 0, camera.position, null, camera);
            folHolder.add(fb.mesh);
            attachNode3D(src, folHolder);
            meshBindings.set(src.id, folHolder);
            foliageBindings.set(src.id, fb);
            if (fCfg.modelAssetId && assetMap.has(fCfg.modelAssetId) && fCfg.instances && fCfg.instances.length > 0) {
              loadModel3DAsset(fCfg.modelAssetId, 1.0, function (loadedF) {
                var protoMesh = null;
                loadedF.root.traverse(function (ch) { if (!protoMesh && ch.isMesh) protoMesh = ch; });
                if (!protoMesh) return;
                var srcGeoG = protoMesh.geometry;
                var rawMatG = Array.isArray(protoMesh.material) ? protoMesh.material[0] : protoMesh.material;
                var resGlbCfg = nxResolveVegConfig(fCfg);
                var isTreeGlb = resGlbCfg.kind === 'tree';
                if (!srcGeoG.boundingBox) srcGeoG.computeBoundingBox();
                var glbBb = srcGeoG.boundingBox;
                var glbBaseY = glbBb ? glbBb.min.y : 0;
                var glbRefH = glbBb ? Math.max(0.25, glbBb.max.y - glbBb.min.y) : 1.0;
                var glbPosAttr = srcGeoG.getAttribute('position');
                var glbLeafMask = srcGeoG.getAttribute('aLeafMask') ? null : new THREE.BufferAttribute(new Float32Array(glbPosAttr ? glbPosAttr.count : 0), 1);
                var glbU = !isTreeGlb ? nxCreateVegUniforms(resGlbCfg, { baseY: glbBaseY, refHeight: glbRefH, trunkAnchorFrac: 0.0 }) : null;
                var glbTrample = !isTreeGlb ? nxCreateTrampleTracker() : null;
                var vegMatG = (!isTreeGlb && glbU && rawMatG) ? (function () { var cm = rawMatG.clone(); nxApplyVegShader(cm, glbU, 'exp_glb_' + src.id); return cm; })() : rawMatG;
                var CHUNK_SZ = 18;
                var chunkMap = new Map();
                for (var fi = 0; fi < fCfg.instances.length; fi++) {
                  var fin = fCfg.instances[fi];
                  var fck = Math.floor(fin.x / CHUNK_SZ) + '_' + Math.floor(fin.z / CHUNK_SZ);
                  var carr = chunkMap.get(fck);
                  if (carr) carr.push(fin); else chunkMap.set(fck, [fin]);
                }
                var dummyMat = new THREE.Matrix4(), qTilt = new THREE.Quaternion(), qSpin = new THREE.Quaternion(), qTot = new THREE.Quaternion();
                var upV = new THREE.Vector3(0, 1, 0), normV = new THREE.Vector3(0, 1, 0), posV = new THREE.Vector3(), scV = new THREE.Vector3();
                var refObjs = activeSim ? activeSim.objects : [];
                var farD = Math.max(20, fCfg.lodFar || 95);
                var scChunks = [];
                chunkMap.forEach(function (cInsts) {
                  var cGeom = new THREE.BufferGeometry();
                  cGeom.index = srcGeoG.index;
                  cGeom.attributes = Object.assign({}, srcGeoG.attributes);
                  if (glbLeafMask) cGeom.setAttribute('aLeafMask', glbLeafMask);
                  var varArr = new Float32Array(cInsts.length);
                  for (var vi = 0; vi < cInsts.length; vi++) {
                    varArr[vi] = ((cInsts[vi].seed !== undefined ? cInsts[vi].seed : vi * 17) % 997) / 997;
                  }
                  cGeom.setAttribute('aVariant', new THREE.InstancedBufferAttribute(varArr, 1));
                  var instMesh = new THREE.InstancedMesh(cGeom, vegMatG, cInsts.length);
                  instMesh.castShadow = m3.castShadow !== false && !software;
                  instMesh.receiveShadow = m3.receiveShadow !== false && !software;
                  instMesh.frustumCulled = true;
                  var minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
                  cInsts.forEach(function (it, idx) {
                    posV.set(it.x, it.y, it.z);
                    qSpin.setFromAxisAngle(upV, it.rotY || 0);
                    if (fCfg.alignToNormal !== false && refObjs.length > 0) {
                      var hL = groundHeightAt(refObjs, it.x - 0.35, it.z), hR = groundHeightAt(refObjs, it.x + 0.35, it.z);
                      var hD = groundHeightAt(refObjs, it.x, it.z - 0.35), hU = groundHeightAt(refObjs, it.x, it.z + 0.35);
                      normV.set(hL - hR, 0.7, hD - hU).normalize();
                      qTilt.setFromUnitVectors(upV, normV);
                      qTot.multiplyQuaternions(qTilt, qSpin);
                    } else { qTot.copy(qSpin); }
                    var scVal = Math.max(0.2, it.scale || 1);
                    scV.set(scVal, scVal, scVal);
                    dummyMat.compose(posV, qTot, scV);
                    instMesh.setMatrixAt(idx, dummyMat);
                    var pad = scVal * 1.5;
                    if (it.x - pad < minX) minX = it.x - pad;
                    if (it.y - 0.5 < minY) minY = it.y - 0.5;
                    if (it.z - pad < minZ) minZ = it.z - pad;
                    if (it.x + pad > maxX) maxX = it.x + pad;
                    if (it.y + scVal * 3 > maxY) maxY = it.y + scVal * 3;
                    if (it.z + pad > maxZ) maxZ = it.z + pad;
                  });
                  instMesh.instanceMatrix.needsUpdate = true;
                  var cCnt = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
                  var cRad = Math.max(2, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
                  instMesh.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
                  instMesh.boundingSphere = new THREE.Sphere(cCnt.clone(), cRad);
                  folHolder.add(instMesh);
                  scChunks.push({ instMesh: instMesh, center: cCnt, radius: cRad });
                });
                folHolder.remove(fb.mesh);
                var cProjG = new THREE.Matrix4(), cFrustG = new THREE.Frustum(), cSphG = new THREE.Sphere();
                var glbFb = {
                  mesh: folHolder,
                  resolvedConfig: resGlbCfg,
                  update: function (t, dt, camPos, pPos, cam) {
                    if (glbU) {
                      glbU.uTime.value = t;
                      var actors = Array.isArray(pPos) ? pPos : (pPos ? [pPos] : []);
                      var primaryP = actors[0] || null;
                      if (primaryP) {
                        glbU.uPlayerPos.value.set(primaryP.x, primaryP.y, primaryP.z);
                      } else {
                        glbU.uPlayerPos.value.set(9999, -999, 9999);
                      }
                      if (glbTrample && resGlbCfg.trampleRecoverySec > 0) {
                        if (actors.length > 0) glbTrample.recordActorPositions(actors, resGlbCfg.interactionRadius * 0.72, 0.85);
                        glbTrample.step(dt, resGlbCfg.trampleRecoverySec);
                      }
                      if (glbTrample) glbTrample.writeUniforms(glbU.uTramplePoints.value);
                    }
                    if (cam) { cam.updateMatrixWorld(); cProjG.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); cFrustG.setFromProjectionMatrix(cProjG); }
                    folHolder.updateMatrixWorld(true);
                    for (var si = 0; si < scChunks.length; si++) {
                      var chG = scChunks[si];
                      cSphG.center.copy(chG.center).applyMatrix4(folHolder.matrixWorld);
                      cSphG.radius = chG.radius;
                      var vG = true;
                      if (camPos && Math.hypot(cSphG.center.x - camPos.x, cSphG.center.y - camPos.y, cSphG.center.z - camPos.z) > farD + cSphG.radius) vG = false;
                      if (vG && cam && !cFrustG.intersectsSphere(cSphG)) vG = false;
                      chG.instMesh.visible = vG;
                    }
                  }
                };
                glbFb.update(0, 0, camera.position, null, camera);
                foliageBindings.set(src.id, glbFb);
              });
            }
          } else if (m3.shape === 'glb' && m3.glbAssetId && (assetMap.has(m3.glbAssetId) || OFFLINE_ASSETS[m3.glbAssetId])) {
            var grp = new THREE.Group();
            function resolveActionForEntry3D(mm, reqAssetId, reqClip) {
              var amMap = mm.actions;
              if (reqAssetId) {
                var keyExact = reqAssetId + ':' + (reqClip || '');
                if (reqClip && amMap.has(keyExact)) return amMap.get(keyExact);
                if (reqClip) {
                  var prefix = reqAssetId + ':';
                  var lcReq = String(reqClip).toLowerCase();
                  var foundPrefix = null;
                  amMap.forEach(function (v, k) {
                    if (!foundPrefix && k.indexOf(prefix) === 0 && k.slice(prefix.length).toLowerCase() === lcReq) foundPrefix = v;
                  });
                  if (foundPrefix) return foundPrefix;
                }
                if (amMap.has('__asset_first__:' + reqAssetId)) return amMap.get('__asset_first__:' + reqAssetId);
                if (mm.loadedAssetIds && !mm.loadedAssetIds.has(reqAssetId) && (assetMap.has(reqAssetId) || OFFLINE_ASSETS[reqAssetId])) {
                  return null;
                }
              }
              if (reqClip && amMap.has(reqClip)) return amMap.get(reqClip);
              if (reqClip) {
                var lcAll = String(reqClip).toLowerCase();
                var foundAny = null;
                amMap.forEach(function (v, k) {
                  if (!foundAny && k.indexOf('__asset_first__:') !== 0 && k.toLowerCase() === lcAll) foundAny = v;
                });
                if (foundAny) return foundAny;
              }
              return null;
            }
            function hydrateGlbInstance3D(onDone) {
              var cancelledGlb = false;
              var mountedRootRef = null;
              var mountedLodRef = null;
              if (m3.glbNodePath) {
                loadRawModel3DAsset(m3.glbAssetId, function (loadedRaw) {
                  if (cancelledGlb) { if (onDone) onDone(function () {}); return; }
                  var targetRaw = resolveGlbNodeByPath3D(loadedRaw.root, m3.glbNodePath, m3.glbNodeName);
                  if (!targetRaw || !targetRaw.isMesh) {
                    if (onDone) onDone(function () {});
                    return;
                  }
                  var nodeWrapper = new THREE.Group();
                  var buildMats = function (origM) {
                    if (Array.isArray(origM)) {
                      return origM.map(function (mm) { return cloneUnpackedMaterial3D(mm, m3, src.opacity !== undefined ? src.opacity : 1, software, origM.length > 1); });
                    }
                    return cloneUnpackedMaterial3D(origM, m3, src.opacity !== undefined ? src.opacity : 1, software, false);
                  };
                  var bindUnpackedTex = function (aid, slot, isCol) {
                    if (!aid || !assetMap.has(aid)) return;
                    loadTexture3D(aid, function (t) {
                      if (cancelledGlb) return;
                      if (isCol) t.colorSpace = THREE.SRGBColorSpace;
                      var finalTex = m3.uvTransform ? applyUvTransformToTexture3D(t, m3.uvTransform) : t;
                      nodeWrapper.traverse(function (ch) {
                        if (!ch.isMesh || !ch.material) return;
                        var mArr = Array.isArray(ch.material) ? ch.material : [ch.material];
                        for (var mi = 0; mi < mArr.length; mi++) {
                          mArr[mi][slot] = finalTex;
                          if (slot === 'map' && mArr[mi].color) mArr[mi].color.set(m3.color && m3.glbBaselineColor && m3.color.toLowerCase() !== m3.glbBaselineColor.toLowerCase() ? m3.color : '#ffffff');
                          if (slot === 'normalMap' && mArr[mi].normalScale) {
                            var nsU = typeof m3.normalScale === 'number' ? m3.normalScale : 1;
                            mArr[mi].normalScale.set(nsU, nsU);
                          }
                          if (slot === 'aoMap') mArr[mi].aoMapIntensity = typeof m3.aoIntensity === 'number' ? m3.aoIntensity : 0.9;
                          mArr[mi].needsUpdate = true;
                        }
                      });
                    });
                  };
                  if (targetRaw.isSkinnedMesh && targetRaw.skeleton && targetRaw.skeleton.bones && targetRaw.skeleton.bones.length > 0) {
                    var clonedRig = safeCloneObject3D3D(loadedRaw.root);
                    var clonedTgt = resolveGlbNodeByPath3D(clonedRig, m3.glbNodePath, m3.glbNodeName);
                    clonedRig.traverse(function (ch) {
                      if (ch.isMesh) {
                        if (ch === clonedTgt) {
                          ch.visible = true;
                          ch.castShadow = m3.castShadow !== false && !software;
                          ch.receiveShadow = m3.receiveShadow !== false && !software;
                          ch.frustumCulled = false;
                          if (m3.uvTransform && m3.uvTransform.projection && m3.uvTransform.projection !== 'mesh_uv' && ch.geometry) {
                            var pgSk = ch.geometry.clone();
                            generateUvProjection3D(pgSk, m3.uvTransform.projection);
                            ch.geometry = pgSk;
                          }
                          if (ch.material) {
                            ch.material = buildMats(ch.material);
                            if (m3.uvTransform) applyUvTransformToMaterial3D(ch.material, m3.uvTransform);
                          }
                          if (ch.isSkinnedMesh && ch.skeleton) { try { ch.skeleton.update(); } catch (_) {} }
                        } else {
                          ch.visible = false;
                        }
                      }
                    });
                    nodeWrapper.add(clonedRig);
                  } else {
                    var nextMat = targetRaw.material ? buildMats(targetRaw.material) : new THREE.MeshStandardMaterial({ color: m3.color || '#cccccc', metalness: m3.metalness !== undefined ? m3.metalness : 0.15, roughness: m3.roughness !== undefined ? m3.roughness : 0.65 });
                    var rawGeom = targetRaw.geometry;
                    var projGeom = m3.uvTransform && m3.uvTransform.projection && m3.uvTransform.projection !== 'mesh_uv' ? rawGeom.clone() : rawGeom;
                    if (projGeom !== rawGeom) generateUvProjection3D(projGeom, m3.uvTransform.projection);
                    if (m3.uvTransform) applyUvTransformToMaterial3D(nextMat, m3.uvTransform);
                    var pieceMesh = new THREE.Mesh(projGeom, nextMat);
                    pieceMesh.castShadow = m3.castShadow !== false && !software;
                    pieceMesh.receiveShadow = m3.receiveShadow !== false && !software;
                    pieceMesh.frustumCulled = src.optimization && src.optimization.frustumCulling !== undefined ? src.optimization.frustumCulling : true;
                    nodeWrapper.add(pieceMesh);
                  }
                  if (m3.textureAssetId) bindUnpackedTex(m3.textureAssetId, 'map', true);
                  if (m3.normalAssetId && m3.normalMapEnabled !== false) bindUnpackedTex(m3.normalAssetId, 'normalMap', false);
                  if (m3.roughnessAssetId && m3.roughnessMapEnabled !== false) bindUnpackedTex(m3.roughnessAssetId, 'roughnessMap', false);
                  if (m3.metalnessAssetId && m3.metalnessMapEnabled !== false) bindUnpackedTex(m3.metalnessAssetId, 'metalnessMap', false);
                  if (m3.aoAssetId && m3.aoMapEnabled !== false) bindUnpackedTex(m3.aoAssetId, 'aoMap', false);
                  if (m3.emissiveAssetId && m3.emissiveMapEnabled !== false) bindUnpackedTex(m3.emissiveAssetId, 'emissiveMap', true);
                  mountedRootRef = nodeWrapper;
                  grp.add(nodeWrapper);
                  delete grp.userData.__nxLocalCullCache;
                  loadedRoots3D.set(src.id, nodeWrapper);
                  var p3SrcU = src.physics3d;
                  if ((p3SrcU && p3SrcU.shape === 'mesh_exact') || ((!p3SrcU || p3SrcU.bodyType !== 'dynamic') && (!p3SrcU || p3SrcU.cameraCollision !== 'never'))) {
                    grp.position.set(t3.x, t3.y, t3.z);
                    grp.rotation.set(t3.rx * DEG2RAD, t3.ry * DEG2RAD, t3.rz * DEG2RAD);
                    grp.scale.set(safeScale3D(t3.sx), safeScale3D(t3.sy), safeScale3D(t3.sz));
                    trimeshCache.set(src.id, extractTrimeshFromObject3D(grp));
                  }
                  if (onDone) {
                    onDone(function () {
                      cancelledGlb = true;
                      loadedRoots3D.delete(src.id);
                      if (mountedRootRef) { grp.remove(mountedRootRef); disposeObject3DTree3D(mountedRootRef); mountedRootRef = null; }
                    });
                  }
                });
                return;
              }
              loadModel3DAsset(m3.glbAssetId, 1.0, function (loaded) {
                if (cancelledGlb) { disposeObject3DTree3D(loaded.root); if (onDone) onDone(function () {}); return; }
                mountedRootRef = loaded.root;
                var meshCnt = 0, boneCnt = 0;
                loaded.root.traverse(function (ch) {
                  if (ch.isBone) boneCnt++;
                  if (ch.isMesh) {
                    meshCnt++;
                    ch.castShadow = m3.castShadow !== false && !software;
                    ch.receiveShadow = m3.receiveShadow !== false && !software;
                    ch.frustumCulled = ch.isSkinnedMesh ? false : (src.optimization && src.optimization.frustumCulling !== undefined ? src.optimization.frustumCulling : true);
                    if (m3.uvTransform) {
                      if (!ch.isSkinnedMesh && m3.uvTransform.projection && m3.uvTransform.projection !== 'mesh_uv' && ch.geometry) {
                        var clonedPg = ch.geometry.clone();
                        generateUvProjection3D(clonedPg, m3.uvTransform.projection);
                        ch.geometry = clonedPg;
                      }
                      if (ch.material) {
                        ch.material = Array.isArray(ch.material) ? ch.material.map(function (mm) { return mm.clone(); }) : ch.material.clone();
                        applyUvTransformToMaterial3D(ch.material, m3.uvTransform);
                      }
                    }
                    if (ch.isSkinnedMesh && ch.skeleton) {
                      try { ch.skeleton.update(); } catch (_) {}
                    }
                  }
                });
                grp.add(loaded.root);
                delete grp.userData.__nxLocalCullCache;
                loadedRoots3D.set(src.id, loaded.root);
                if (!cancelledGlb && src.softBody && src.softBody.enabled && typeof activeSim !== 'undefined' && activeSim && activeSim.bindSoftBodyVisual3D) {
                  activeSim.bindSoftBodyVisual3D(src.id);
                }
                if (meshCnt === 0 && boneCnt > 0) {
                  grp.position.set(t3.x, t3.y, t3.z);
                  grp.rotation.set(t3.rx * DEG2RAD, t3.ry * DEG2RAD, t3.rz * DEG2RAD);
                  grp.scale.set(safeScale3D(t3.sx), safeScale3D(t3.sy), safeScale3D(t3.sz));
                  worldGroup.updateMatrixWorld(true);
                  worldGroup.add(new THREE.SkeletonHelper(loaded.root));
                }
                if (src.optimization && src.optimization.lodEnabled && src.optimization.lodAssetId && (assetMap.has(src.optimization.lodAssetId) || OFFLINE_ASSETS[src.optimization.lodAssetId])) {
                  loadModel3DAsset(src.optimization.lodAssetId, 1.0, function (lodRes) {
                    if (cancelledGlb) { disposeObject3DTree3D(lodRes.root); return; }
                    mountedLodRef = lodRes.root;
                    lodRes.root.visible = false;
                    grp.add(lodRes.root);
                    lodBindings3D.set(src.id, { high: loaded.root, low: lodRes.root, dist: Math.max(5, src.optimization.lodDistance || 35), usingLow: false });
                  });
                }
                var p3Src = src.physics3d;
                var needsTriCam = (p3Src && p3Src.shape === 'mesh_exact') || m3.shape === 'arch' || ((!p3Src || p3Src.bodyType !== 'dynamic') && (!p3Src || p3Src.cameraCollision !== 'never'));
                if (needsTriCam) {
                  grp.position.set(t3.x, t3.y, t3.z);
                  grp.rotation.set(t3.rx * DEG2RAD, t3.ry * DEG2RAD, t3.rz * DEG2RAD);
                  grp.scale.set(safeScale3D(t3.sx), safeScale3D(t3.sy), safeScale3D(t3.sz));
                  trimeshCache.set(src.id, extractTrimeshFromObject3D(grp));
                }
                var extraIds = Array.from(new Set((src.animStateMachine && src.animStateMachine.states ? src.animStateMachine.states : []).map(function (s) { return s.assetId; }).filter(function (id) { return id && id !== m3.glbAssetId && (assetMap.has(id) || OFFLINE_ASSETS[id]); })));
                if ((loaded.animations && loaded.animations.length > 0) || extraIds.length > 0) {
                  var mixer = new THREE.AnimationMixer(loaded.root);
                  var am = new Map();
                  var loadedAssetIds = new Set([m3.glbAssetId]);
                  var primaryCleaned = [];
                  loaded.animations.forEach(function (rawCl) {
                    var cl = retargetClipForRoot3D(rawCl, loaded.root, true);
                    primaryCleaned.push(cl);
                    var act = mixer.clipAction(cl);
                    am.set(cl.name, act);
                    am.set(m3.glbAssetId + ':' + cl.name, act);
                    if (!am.has('__asset_first__:' + m3.glbAssetId)) am.set('__asset_first__:' + m3.glbAssetId, act);
                  });
                  var mixerEntry = { mixer: mixer, actions: am, loadedAssetIds: loadedAssetIds, activeKey: null, activeAction: null, resolveAction: resolveActionForEntry3D };
                  var initKey = (st.activeAnimAssetId || '') + ':' + (st.activeClip || (primaryCleaned[0] ? primaryCleaned[0].name : ''));
                  var initAct = resolveActionForEntry3D(mixerEntry, st.activeAnimAssetId, st.activeClip);
                  if (!initAct && (!st.activeAnimAssetId || st.activeAnimAssetId === m3.glbAssetId) && primaryCleaned[0]) {
                    initAct = am.get(primaryCleaned[0].name) || null;
                  }
                  if (initAct) {
                    var loopKind = st.animLoopMode === 'LoopOnce' ? THREE.LoopOnce : st.animLoopMode === 'LoopPingPong' ? THREE.LoopPingPong : THREE.LoopRepeat;
                    initAct.enabled = true;
                    initAct.paused = false;
                    initAct.setLoop(loopKind, st.animLoopMode === 'LoopOnce' ? 1 : Infinity);
                    initAct.clampWhenFinished = st.animLoopMode === 'LoopOnce';
                    initAct.reset();
                    initAct.setEffectiveTimeScale(Math.max(0.1, st.animTimeScale || 1));
                    initAct.setEffectiveWeight(1);
                    initAct.play();
                    mixerEntry.activeKey = initKey;
                    mixerEntry.activeAction = initAct;
                  }
                  mixerMap.set(src.id, mixerEntry);
                  extraIds.forEach(function (eid) {
                    loadModel3DAsset(eid, false, function (eg) {
                      if (cancelledGlb) return;
                      loadedAssetIds.add(eid);
                      (eg.animations || []).forEach(function (rawEcl) {
                        var ecl = retargetClipForRoot3D(rawEcl, loaded.root, false);
                        var eAct = mixer.clipAction(ecl);
                        if (!am.has(ecl.name)) am.set(ecl.name, eAct);
                        am.set(eid + ':' + ecl.name, eAct);
                        if (!am.has('__asset_first__:' + eid)) am.set('__asset_first__:' + eid, eAct);
                      });
                      if (st.activeAnimAssetId === eid) mixerEntry.activeKey = null;
                    });
                  });
                }
                if (onDone) {
                  onDone(function () {
                    cancelledGlb = true;
                    var mxOld = mixerMap.get(src.id);
                    if (mxOld) { mxOld.mixer.stopAllAction(); mixerMap.delete(src.id); }
                    lodBindings3D.delete(src.id);
                    loadedRoots3D.delete(src.id);
                    if (mountedRootRef) { grp.remove(mountedRootRef); disposeObject3DTree3D(mountedRootRef); mountedRootRef = null; }
                    if (mountedLodRef) { grp.remove(mountedLodRef); disposeObject3DTree3D(mountedLodRef); mountedLodRef = null; }
                    while (grp.children.length > 0) { var chG = grp.children[0]; grp.remove(chG); disposeObject3DTree3D(chG); }
                  });
                }
              });
            }
            if (currentScene.worldStreaming && currentScene.worldStreaming.enabled) {
              var gList = streamedGlbTargets3D.get(m3.glbAssetId) || [];
              gList.push({ hydrate: hydrateGlbInstance3D });
              streamedGlbTargets3D.set(m3.glbAssetId, gList);
            } else {
              hydrateGlbInstance3D(null);
            }
            attachNode3D(src, grp);
            meshBindings.set(src.id, grp);
          } else {
            var isTerrain = m3.shape === 'terrain';
            var pbrGeo = buildModularGeometry(m3);
            var ccVal = m3.clearcoat !== undefined ? m3.clearcoat : 0;
            var transVal = software ? 0 : (m3.transmission !== undefined ? m3.transmission : 0);
            var nsM = typeof m3.normalScale === 'number' ? m3.normalScale : 1;
            var aoIntM = typeof m3.aoIntensity === 'number' ? m3.aoIntensity : 0.9;
            var matOpts = {
              color: isTerrain || (m3.shape === 'plane' && !m3.textureAssetId) ? '#ffffff' : (m3.color || '#3b82f6'),
              vertexColors: isTerrain,
              metalness: isTerrain ? 0.04 : (m3.metalness !== undefined ? m3.metalness : 0.2),
              roughness: isTerrain ? 0.88 : (m3.roughness !== undefined ? m3.roughness : 0.65),
              emissive: m3.emissive ? new THREE.Color(m3.emissive) : new THREE.Color(0x000000),
              emissiveIntensity: m3.emissiveIntensity !== undefined ? m3.emissiveIntensity : 0,
              normalScale: new THREE.Vector2(nsM, nsM),
              envMapIntensity: 1.15,
              transparent: (src.opacity !== undefined && src.opacity < 1) || transVal > 0,
              opacity: src.opacity !== undefined ? src.opacity : 1
            };
            var mat = (ccVal > 0 || transVal > 0) && THREE.MeshPhysicalMaterial
              ? new THREE.MeshPhysicalMaterial(Object.assign({}, matOpts, { clearcoat: ccVal, clearcoatRoughness: m3.clearcoatRoughness !== undefined ? m3.clearcoatRoughness : 0.12, transmission: transVal, ior: 1.48 }))
              : new THREE.MeshStandardMaterial(matOpts);
            function bindOrStreamTex3D(assetId, slot, isColor) {
              if (!assetId || !assetMap.has(assetId)) return;
              if (currentScene.worldStreaming && currentScene.worldStreaming.enabled) {
                var tList = streamedTexTargets3D.get(assetId) || [];
                tList.push({ mat: mat, slot: slot, isColor: isColor, uvCfg: m3.uvTransform || null, aoIntensity: aoIntM });
                streamedTexTargets3D.set(assetId, tList);
                return;
              }
              loadTexture3D(assetId, function (t) {
                if (isColor) t.colorSpace = THREE.SRGBColorSpace;
                var finalT = m3.uvTransform ? applyUvTransformToTexture3D(t, m3.uvTransform) : t;
                mat[slot] = finalT;
                if (slot === 'aoMap') mat.aoMapIntensity = aoIntM;
                mat.needsUpdate = true;
              });
            }
            if (m3.textureAssetId && assetMap.has(m3.textureAssetId)) {
              bindOrStreamTex3D(m3.textureAssetId, 'map', true);
            } else if (m3.shape === 'plane') {
              var gCan = document.createElement('canvas'); gCan.width = 256; gCan.height = 256;
              var gCtx = gCan.getContext('2d');
              if (gCtx) {
                gCtx.fillStyle = m3.color || '#334155'; gCtx.fillRect(0, 0, 256, 256);
                gCtx.fillStyle = 'rgba(255,255,255,0.04)'; gCtx.fillRect(0, 0, 128, 128); gCtx.fillRect(128, 128, 128, 128);
                gCtx.strokeStyle = 'rgba(148,163,184,0.22)'; gCtx.lineWidth = 2; gCtx.strokeRect(1, 1, 254, 254);
                var gTex = new THREE.CanvasTexture(gCan); gTex.colorSpace = THREE.SRGBColorSpace;
                gTex.wrapS = THREE.RepeatWrapping; gTex.wrapT = THREE.RepeatWrapping; gTex.repeat.set(14, 14);
                if (m3.uvTransform) gTex = applyUvTransformToTexture3D(gTex, m3.uvTransform);
                mat.map = gTex; mat.needsUpdate = true;
              }
            }
            if (m3.normalMapEnabled !== false) bindOrStreamTex3D(m3.normalAssetId, 'normalMap', false);
            if (m3.roughnessMapEnabled !== false) bindOrStreamTex3D(m3.roughnessAssetId, 'roughnessMap', false);
            if (m3.metalnessMapEnabled !== false) bindOrStreamTex3D(m3.metalnessAssetId, 'metalnessMap', false);
            if (m3.emissiveMapEnabled !== false) bindOrStreamTex3D(m3.emissiveAssetId, 'emissiveMap', true);
            if (m3.aoAssetId && m3.aoMapEnabled !== false && assetMap.has(m3.aoAssetId)) {
              if (pbrGeo.attributes && pbrGeo.attributes.uv && !pbrGeo.attributes.uv2) pbrGeo.setAttribute('uv2', pbrGeo.attributes.uv);
              bindOrStreamTex3D(m3.aoAssetId, 'aoMap', false);
            }
            var mesh = new THREE.Mesh(pbrGeo, mat);
            mesh.castShadow = m3.castShadow !== false && !software;
            mesh.receiveShadow = m3.receiveShadow !== false && !software;
            mesh.frustumCulled = src.optimization && src.optimization.frustumCulling !== undefined ? src.optimization.frustumCulling : true;
            attachNode3D(src, mesh);
            meshBindings.set(src.id, mesh);
          }

          if (src.softBody && src.softBody.enabled) {
            sbSims.set(src.id, createSoftBodySimulation(src.softBody, t3.x, t3.y, t3.z));
          }
        } else if (src.type === 'light_3d' && src.light3d) {
          var l3 = src.light3d;
          var holder = new THREE.Group();
          holder.position.set(t3.x, t3.y, t3.z);
          holder.rotation.set(t3.rx * DEG2RAD, t3.ry * DEG2RAD, t3.rz * DEG2RAD);
          var lo;
          if (l3.lightType === 'spot') {
            lo = new THREE.SpotLight(l3.color, l3.intensity, l3.distance || 35, l3.angleDeg ? l3.angleDeg * DEG2RAD : Math.PI / 5, l3.penumbra || 0.35, l3.decay || 1.5);
            lo.target.position.set(0, -1, 0);
            holder.add(lo); holder.add(lo.target);
          } else if (l3.lightType === 'directional') {
            lo = new THREE.DirectionalLight(l3.color, l3.intensity);
            lo.target.position.set(0, -1, 0);
            holder.add(lo); holder.add(lo.target);
          } else {
            lo = new THREE.PointLight(l3.color, l3.intensity, l3.distance || 25, l3.decay || 1.5);
            holder.add(lo);
          }
          attachNode3D(src, holder);
          meshBindings.set(src.id, holder);
          lightBindings.set(src.id, lo);
        } else if (src.softBody && src.softBody.enabled) {
          sbSims.set(src.id, createSoftBodySimulation(src.softBody, t3.x, t3.y, t3.z));
        }
        if (src.vehicle && src.vehicle.enabled) {
          var vSim = createVehicle4WState(t3.x, t3.y, t3.z, t3.ry || 0, src.vehicle);
          vehSims.set(src.id, vSim);
          var vKindInit = src.vehicle.vehicleKind || 'car';
          var vPartsInit = src.vehicle.parts;
          if ((vKindInit === 'car' || vKindInit === 'moto') && (!vPartsInit || !vPartsInit.wheelFL)) {
            var wRad = Math.max(0.18, src.vehicle.wheelRadius || 0.42);
            var wWid = Math.max(0.12, src.vehicle.wheelWidth || (vKindInit === 'moto' ? 0.22 : 0.3));
            var wGeo = new THREE.CylinderGeometry(wRad, wRad, wWid, 12);
            wGeo.rotateZ(Math.PI / 2);
            var wMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.75 });
            var wSlice = vKindInit === 'moto' ? [vSim.wheels[0], vSim.wheels[2]] : vSim.wheels;
            var wMeshes = wSlice.map(function (wh) {
              var wm = new THREE.Mesh(wGeo, wMat);
              wm.position.set(wh.worldX, wh.worldY, wh.worldZ);
              worldGroup.add(wm);
              return wm;
            });
            vehicleWheelMeshes.set(src.id, wMeshes);
          }
        }
        if (src.footprintTrail && src.footprintTrail.enabled) {
          var fpCfg3 = src.footprintTrail;
          var fpMode3 = fpCfg3.mode || 'biped';
          var maxDec3 = Math.max(4, Math.min(200, Math.round(fpCfg3.maxDecals || 48)));
          var fpState3 = createFootprintTrailState3D(maxDec3);
          var sKeys3 = fpMode3 === 'biped' ? ['L', 'R'] : ['FL', 'FR', 'RL', 'RR'];
          var slotTexMap3 = new Map();
          sKeys3.forEach(function (sk3) {
            var aid3 = resolveFpAssetId3D(fpCfg3, sk3);
            var cust3 = (aid3 && (assetMap.has(aid3) || OFFLINE_ASSETS[aid3]))
              ? loadTexture3D(aid3, function (t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; })
              : null;
            var pTex3 = cust3;
            if (!pTex3) {
              if (fpMode3 === 'vehicle') pTex3 = getProcTireTex3D();
              else if (fpMode3 === 'quadruped') pTex3 = getProcPawTex3D();
              else pTex3 = getProcBootTex3D(sk3 === 'R' ? 'R' : 'L');
            }
            var flipX3 = fpMode3 === 'biped' && sk3 === 'R' && !fpCfg3.rightTextureAssetId && Boolean(fpCfg3.leftTextureAssetId || fpCfg3.textureAssetId);
            slotTexMap3.set(sk3, { tex: pTex3, flipX: flipX3 });
          });
          var fpDefTex3 = (slotTexMap3.get(sKeys3[0]) && slotTexMap3.get(sKeys3[0]).tex) || getProcBootTex3D('L');
          var fpMeshes3 = [];
          for (var fpi = 0; fpi < maxDec3; fpi++) {
            var fpMat3 = new THREE.MeshBasicMaterial({
              color: fpCfg3.color || '#334155',
              map: fpDefTex3,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
              side: THREE.DoubleSide
            });
            var fpM3 = new THREE.Mesh(footprintUnitGeo3D, fpMat3);
            fpM3.visible = false; fpM3.frustumCulled = false;
            worldGroup.add(fpM3);
            fpMeshes3.push(fpM3);
          }
          footprintSystems3D.set(src.id, { state: fpState3, meshes: fpMeshes3, slotTextures: slotTexMap3 });
        }

        return st;
      }

      var simObjs = (currentScene.objects || []).map(function (src) {
        return mountObject3DInstance(src, obstaclePts, softBodySims, vehicleSims);
      });
      // Asegurar jerarquía padre-hijo aunque el padre haya aparecido después del hijo en scene.objects
      simObjs.forEach(function (so) {
        var node = nodeMap3d.get(so.id);
        if (!node) return;
        var pid = so.source.parentId;
        if (pid && pid !== so.id && nodeMap3d.has(pid)) {
          nodeMap3d.get(pid).add(node);
        } else if (node.parent !== worldGroup) {
          worldGroup.add(node);
        }
      });
      worldGroup.updateMatrixWorld(true);

      function bindSoftBodyVisual3D(sbId) {
        var prevSb = softBodyMeshes.get(sbId);
        if (prevSb && prevSb.deformer) {
          if (prevSb.deformer.skeletonRoot) worldGroup.remove(prevSb.deformer.skeletonRoot);
          if (prevSb.deformer.skeletonHelper) worldGroup.remove(prevSb.deformer.skeletonHelper);
          disposeSoftBodyDeformer3D(prevSb.deformer);
          softBodyMeshes.delete(sbId);
        }
        var sbOwner = simObjs.find(function (o) { return o.id === sbId; }) || (activeSim && activeSim.objects.find(function (o) { return o.id === sbId; }));
        var ownerNode = nodeMap3d.get(sbId);
        var sbCfg = sbOwner && sbOwner.source && sbOwner.source.softBody;
        if (!sbOwner || !ownerNode || !sbCfg || !sbCfg.enabled) return;
        if (sbOwner.source.mesh3d && sbOwner.source.mesh3d.shape === 'glb' && !loadedRoots3D.has(sbId)) return;

        var hasMeshChild = false;
        ownerNode.traverse(function (ch) { if (ch.isMesh) hasMeshChild = true; });
        if (!hasMeshChild) {
          var isCl = normalizeSoftBodyKind3D(sbCfg.kind) === 'cloth';
          var fbGeo = isCl
            ? new THREE.PlaneGeometry(Math.max(1, sbCfg.length || 4), Math.max(1, (sbCfg.length || 4) * 0.75), 1, 1)
            : new THREE.CylinderGeometry(sbCfg.radius || 0.1, sbCfg.radius || 0.1, Math.max(1, sbCfg.length || 4), 10, 1);
          var fbMat = new THREE.MeshStandardMaterial({ color: sbCfg.color || '#d97706', roughness: 0.65, side: isCl ? THREE.DoubleSide : THREE.FrontSide });
          ownerNode.add(new THREE.Mesh(fbGeo, fbMat));
        }

        if (sbCfg.textureAssetId && (sbOwner.type === 'container' || !(sbOwner.source.mesh3d && sbOwner.source.mesh3d.textureAssetId))) {
          if (assetMap.has(sbCfg.textureAssetId) || OFFLINE_ASSETS[sbCfg.textureAssetId]) {
            var sbTex = loadTexture3D(sbCfg.textureAssetId, function (tx) { if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace; tx.needsUpdate = true; });
            ownerNode.traverse(function (ch) {
              if (!ch.isMesh || !ch.material) return;
              var ms = Array.isArray(ch.material) ? ch.material : [ch.material];
              ms.forEach(function (mm) { if ('map' in mm) { mm.map = sbTex; mm.color.set('#ffffff'); mm.needsUpdate = true; } });
            });
          }
        }

        ownerNode.position.set(sbOwner.t3.x, sbOwner.t3.y, sbOwner.t3.z);
        ownerNode.rotation.set(sbOwner.t3.rx * DEG2RAD, sbOwner.t3.ry * DEG2RAD, sbOwner.t3.rz * DEG2RAD, sbOwner.source.vehicle && sbOwner.source.vehicle.enabled ? 'YXZ' : 'XYZ');
        ownerNode.scale.set(safeScale3D(sbOwner.t3.sx), safeScale3D(sbOwner.t3.sy), safeScale3D(sbOwner.t3.sz));
        ownerNode.updateMatrixWorld(true);

        var bounds = measureRootSoftBodyBounds3D(ownerNode);
        ownerNode.getWorldPosition(_sbSyncPos3D);
        ownerNode.getWorldQuaternion(_sbSyncQuat3D);
        _sbSyncRigid3D.compose(_sbSyncPos3D, _sbSyncQuat3D, _sbUnitOne3D);

        var nextSim = createSoftBodySimulation(sbCfg, _sbSyncPos3D.x, _sbSyncPos3D.y, _sbSyncPos3D.z, bounds);
        syncSoftBodyPinnedOrigin(nextSim, _sbSyncPos3D.x, _sbSyncPos3D.y, _sbSyncPos3D.z, sbOwner.t3.ry || 0, _sbSyncRigid3D.elements);
        for (var wi = 0; wi < 12; wi++) {
          stepSoftBody(nextSim, 0.016, function (wx, wz) { return groundHeightAt(simObjs, wx, wz); });
        }
        softBodySims.set(sbId, nextSim);

        var deformer = bindObjectToSoftBodyDeformer3D(ownerNode, nextSim, sbCfg, bounds, { showSkeletonHelper: Boolean(sbCfg.useDynamicSkeleton) });
        syncObjectToSoftBodyDeformer3D(deformer, nextSim);
        if (deformer.skeletonRoot) worldGroup.add(deformer.skeletonRoot);
        if (deformer.skeletonHelper) worldGroup.add(deformer.skeletonHelper);
        softBodyMeshes.set(sbId, { deformer: deformer });
      }
      Array.from(softBodySims.keys()).forEach(function (sbId) { bindSoftBodyVisual3D(sbId); });

      // Marcar partes animadas de vehículos compuestos (ruedas/hélices hijas)
      simObjs.forEach(function (so) {
        var pts = so.source && so.source.vehicle && so.source.vehicle.parts;
        if (!pts) return;
        [pts.wheelFL, pts.wheelFR, pts.wheelRL, pts.wheelRR, pts.propellerId].forEach(function (pid) {
          if (!pid) return;
          var pn = nodeMap3d.get(pid);
          if (pn) pn.userData.vehicleAnimatedPart = true;
        });
      });

      activeSim = {
        scene: currentScene,
        objects: simObjs,
        mountObject: mountObject3DInstance,
        bindSoftBodyVisual3D: bindSoftBodyVisual3D,
        attachNode3D: attachNode3D,
        variables: variables,
        queuedEvents: [],
        softBodySims: softBodySims,
        vehicleSims: vehicleSims,
        inWaterObjects: new Set(),
        inWaterDepths: new Map(),
        waterTrackers: new Map(),
        splineProgress: new Map(),
        mountedActorId: null,
        mountedVehicleId: null,
        cameraFollowOverride3D: null,
        prevCollisions: new Set(),
        startedScriptBindings: new Set(),
        scriptObjectData: new Map(),
        scriptTweens: [],
        tweenStates3D: new Map(),
        dynamicWidgets: [],
        activeToasts: [],
        sunOverride: {},
        spawnCounter: 0,
        loggedScriptErrors: new Set(),
        mechanicTimers: new Map(),
        pendingWaits: [],
        elapsedTime: 0,
        started: false,
        dayClock: lt.timeOfDay !== undefined ? lt.timeOfDay : 12.5,
        shakeTimer: 0,
        shakeIntensity: 0,
        overrideCameraId: null,
        cameraManualLock: false,
        cameraBlend: null,
        cameraState: (function () {
          var objs3 = currentScene.objects || [];
          var actId = currentScene.activeCameraId || (currentScene.cameraConfig && currentScene.cameraConfig.smartCamera && currentScene.cameraConfig.smartCamera.activeCameraId) || null;
          var actCam = actId ? objs3.find(function (o) { return o.id === actId && o.type === 'camera_3d'; }) : null;
          if (!actCam || (actCam.camera3d && actCam.camera3d.isMainCamera === false)) {
            actCam = objs3.find(function (o) { return o.type === 'camera_3d' && o.camera3d && o.camera3d.isMainCamera; }) || actCam || objs3.find(function (o) { return o.type === 'camera_3d'; }) || null;
          }
          var camPos0 = actCam && actCam.transform3d ? actCam.transform3d : { x: 0, y: 7, z: 13 };
          var camFov0 = (actCam && actCam.camera3d && actCam.camera3d.fov) || (currentScene.cameraConfig && currentScene.cameraConfig.smartCamera && currentScene.cameraConfig.smartCamera.fov) || 55;
          var camSh0 = (actCam && actCam.camera3d && actCam.camera3d.shoulderSide) || (currentScene.cameraConfig && currentScene.cameraConfig.smartCamera && currentScene.cameraConfig.smartCamera.shoulderSide) || 1;
          return {
            activeCameraId: actCam ? actCam.id : actId,
            posX: camPos0.x || 0, posY: camPos0.y !== undefined ? camPos0.y : 7, posZ: camPos0.z !== undefined ? camPos0.z : 13,
            lookAtX: 0, lookAtY: 1, lookAtZ: 0,
            fov: camFov0,
            orbitYawDeg: 0, orbitPitchDeg: -18,
            shoulderSide: camSh0,
            smoothWallT: 1,
            transitionFrom: null, transitionElapsed: 0, transitionDuration: 0
          };
        })(),
        camPos: new THREE.Vector3(0, 7, 13),
        camLook: new THREE.Vector3(0, 1, 0),
        sequenceStates3D: new Map(),
        activeSeqCameraPose: null,
        activeSeqShake: { x: 0, y: 0, z: 0 },
        mpSocket: null,
        mpRemotes: new Map(),
        mpRoomId: (currentScene.multiplayer && currentScene.multiplayer.roomId) || 'sala_global',
        mpPlayerId: 'p3d_' + Math.random().toString(36).slice(2, 9),
        mpLastSend: 0
      };
      if (currentScene.multiplayer && currentScene.multiplayer.enabled && typeof WebSocket !== 'undefined' && typeof location !== 'undefined') {
        try {
          var mp3 = currentScene.multiplayer;
          var wsUrl3 = mp3.serverUrl || ((location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/ws/multiplayer');
          var ws3 = new WebSocket(wsUrl3);
          activeSim.mpSocket = ws3;
          ws3.addEventListener('open', function () {
            try {
              ws3.send(JSON.stringify({ type: 'join', roomId: activeSim.mpRoomId, playerId: activeSim.mpPlayerId, name: activeSim.mpPlayerId, mode: '3d', sceneId: currentScene.id, maxPlayers: mp3.maxPlayers || 16 }));
            } catch (_) {}
          });
          ws3.addEventListener('message', function (ev) {
            try {
              var msg = JSON.parse(String(ev.data));
              if (msg.type === 'room_snapshot' && msg.snapshot) {
                activeSim.mpRoomId = msg.snapshot.roomId || activeSim.mpRoomId;
                activeSim.mpRemotes.clear();
                (msg.snapshot.players || []).forEach(function (pl) { if (pl && pl.playerId !== activeSim.mpPlayerId) activeSim.mpRemotes.set(pl.playerId, pl); });
              } else if ((msg.type === 'player_joined' || msg.type === 'player_state') && msg.player) {
                if (msg.player.playerId !== activeSim.mpPlayerId) activeSim.mpRemotes.set(msg.player.playerId, msg.player);
              } else if (msg.type === 'player_left' && msg.playerId) {
                activeSim.mpRemotes.delete(String(msg.playerId));
              }
            } catch (_) {}
          });
        } catch (_) {}
      }
      sim3dAccumulator = 0;
      activeSim.hasAdaptiveQuality = (currentScene.objects || []).some(function (o) {
        return o.visible && (o.components || []).some(function (c) { return c.enabled && c.type === 'portal.adaptive_quality'; });
      });
      mountSceneWidgets(currentScene);
      refreshWidgetsDom(true);
    }

    function logScriptError3D(errKey, scriptName, err) {
      if (!activeSim || activeSim.loggedScriptErrors.has(errKey)) return;
      activeSim.loggedScriptErrors.add(errKey);
      console.warn('[NEXUS 3D Script]', scriptName, err);
    }

    function makeScriptHandle3D(so, params) {
      var data = activeSim && activeSim.scriptObjectData.get(so.id);
      if (!data && activeSim) { data = {}; activeSim.scriptObjectData.set(so.id, data); }
      return {
        get id() { return so.id; },
        get name() { return so.name; },
        get type() { return so.type; },
        get tags() { return so.tags || []; },
        get x() { return so.t3.x; },
        set x(v) { if (Number.isFinite(v)) so.t3.x = v; },
        get y() { return so.t3.y; },
        set y(v) { if (Number.isFinite(v)) so.t3.y = v; },
        get z() { return so.t3.z; },
        set z(v) { if (Number.isFinite(v)) so.t3.z = v; },
        get rx() { return so.t3.rx; },
        set rx(v) { if (Number.isFinite(v)) so.t3.rx = v; },
        get ry() { return so.t3.ry; },
        set ry(v) { if (Number.isFinite(v)) so.t3.ry = v; },
        get rz() { return so.t3.rz; },
        set rz(v) { if (Number.isFinite(v)) so.t3.rz = v; },
        get rotation() { return so.t3.ry; },
        set rotation(v) { if (Number.isFinite(v)) so.t3.ry = v; },
        get vx() { return so.vx; },
        set vx(v) { if (Number.isFinite(v)) so.vx = v; },
        get vy() { return so.vy; },
        set vy(v) { if (Number.isFinite(v)) so.vy = v; },
        get vz() { return so.vz; },
        set vz(v) { if (Number.isFinite(v)) so.vz = v; },
        get scaleX() { return so.t3.sx; },
        set scaleX(v) { if (Number.isFinite(v)) so.t3.sx = v; },
        get scaleY() { return so.t3.sy; },
        set scaleY(v) { if (Number.isFinite(v)) so.t3.sy = v; },
        get scaleZ() { return so.t3.sz; },
        set scaleZ(v) { if (Number.isFinite(v)) so.t3.sz = v; },
        get opacity() { return so.source.opacity !== undefined ? so.source.opacity : 1; },
        set opacity(v) { if (Number.isFinite(v)) so.source.opacity = v; },
        get visible() { return activeSim ? isWorldVisible3D(so, activeSim.objects) : so.visible; },
        set visible(v) { setVis3D(so, v); },
        get isGrounded() { return so.isGrounded; },
        get speed() { return Math.hypot(so.vx, so.vz); },
        data: data || {},
        params: params || {},
        hasTag: function (tag) { return Array.isArray(so.tags) && so.tags.indexOf(tag) >= 0; },
        addTag: function (tag) { if (!Array.isArray(so.tags)) so.tags = []; if (tag && so.tags.indexOf(tag) < 0) so.tags.push(tag); },
        removeTag: function (tag) { if (Array.isArray(so.tags)) so.tags = so.tags.filter(function (t) { return t !== tag; }); },
        moveTowards: function (targetOrX, speedOrY, dtOrZ, maxStepOrDt, maybeDt) {
          var tx = so.t3.x, ty = so.t3.y, tz = so.t3.z, maxStep = 0;
          if (typeof targetOrX === 'object' && targetOrX !== null) {
            tx = Number(targetOrX.x !== undefined ? targetOrX.x : so.t3.x);
            ty = Number(targetOrX.y !== undefined ? targetOrX.y : so.t3.y);
            tz = Number(targetOrX.z !== undefined ? targetOrX.z : so.t3.z);
            maxStep = Number(speedOrY || 0) * Number(dtOrZ || 0);
          } else if (maybeDt !== undefined) {
            tx = Number(targetOrX); ty = Number(speedOrY); tz = Number(dtOrZ);
            maxStep = Number(maxStepOrDt || 0) * Number(maybeDt || 0);
          } else {
            tx = Number(targetOrX); ty = Number(speedOrY);
            maxStep = maxStepOrDt !== undefined ? Number(dtOrZ || 0) * Number(maxStepOrDt || 0) : Number(dtOrZ || 0);
          }
          if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz) || maxStep <= 0) return;
          var dx = tx - so.t3.x, dy = ty - so.t3.y, dz = tz - so.t3.z, d = Math.hypot(dx, dy, dz);
          if (d > 0.001) { var s = Math.min(d, maxStep); so.t3.x += (dx / d) * s; so.t3.y += (dy / d) * s; so.t3.z += (dz / d) * s; }
        },
        applyImpulse: function (ix, iy, iz) { so.vx += Number(ix || 0); so.vy += Number(iy || 0); so.vz += Number(iz || 0); },
        setVelocity: function (vx, vy, vz) { so.vx = Number(vx || 0); so.vy = Number(vy || 0); if (vz !== undefined) so.vz = Number(vz || 0); },
        playAnim: function (clipName) { so.activeClip = clipName; so.animProgress = 0; so._lastSeenAnimProgress = 0; so.animElapsed = 0; so.animFinished = false; },
        setAnimState: function (stateName) {
          so.currentAnimState = stateName;
          so.animProgress = 0;
          so._lastSeenAnimProgress = 0;
          so.animElapsed = 0;
          so.animFinished = false;
          var stNode = so.source.animStateMachine && so.source.animStateMachine.states ? so.source.animStateMachine.states.find(function (s) { return s.name === stateName || s.id === stateName; }) : null;
          if (stNode) {
            so.activeClip = safeClip3d(stNode);
            so.activeAnimAssetId = stNode.assetId || null;
            so.animTimeScale = Math.max(0.1, stNode.timeScale || 1);
            so.animLoopMode = stNode.loopMode || 'LoopRepeat';
          }
        },
        playState: function (stateName) {
          this.setAnimState(stateName);
        },
        call: function (methodName) {
          var extraArgs = Array.prototype.slice.call(arguments, 1);
          var list = so.source.scriptBindings || [];
          for (var i = 0; i < list.length; i++) {
            var b = list[i]; if (!b.enabled) continue;
            var e = compiledScripts.get(b.scriptId);
            if (e && e.hooks && typeof e.hooks[methodName] === 'function') {
              var mPrm = Object.assign({}, e.hooks.params || {}, b.params || {});
              return e.hooks[methodName].apply(e.hooks, [makeScriptHandle3D(so, mPrm)].concat(extraArgs).concat([makeScriptApi3D(0)]));
            }
          }
          return undefined;
        },
        destroy: function () { setVis3D(so, false); }
      };
    }

    function makeSceneScriptHandle3D(sid, params) {
      var key = '__scene__:' + (currentScene ? currentScene.id : 'sc') + ':' + sid;
      var data = activeSim && activeSim.scriptObjectData.get(key);
      if (!data && activeSim) { data = {}; activeSim.scriptObjectData.set(key, data); }
      return {
        id: currentScene ? currentScene.id : '', name: currentScene ? currentScene.name : 'Escena',
        type: 'scene', tags: ['scene'],
        x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, rotation: 0, vx: 0, vy: 0, vz: 0,
        scaleX: 1, scaleY: 1, scaleZ: 1, opacity: 1, visible: true, isGrounded: false, speed: 0,
        data: data || {}, params: params || {},
        hasTag: function (t) { return t === 'scene'; }, addTag: function () {}, removeTag: function () {},
        moveTowards: function () {}, applyImpulse: function () {}, setVelocity: function () {},
        playAnim: function () {}, setAnimState: function () {}, playState: function () {},
        call: function (methodName) {
          var extraArgs = Array.prototype.slice.call(arguments, 1);
          var e = compiledScripts.get(sid);
          if (e && e.hooks && typeof e.hooks[methodName] === 'function') {
            return e.hooks[methodName].apply(e.hooks, [makeSceneScriptHandle3D(sid, Object.assign({}, e.hooks.params || {}))].concat(extraArgs).concat([makeScriptApi3D(0)]));
          }
          return undefined;
        },
        destroy: function () {}
      };
    }

    function getCameraForwardXZ3D(cs) {
      var dx = cs.lookAtX - cs.posX, dz = cs.lookAtZ - cs.posZ;
      var len = Math.hypot(dx, dz);
      if (len > 0.05) return { x: dx / len, z: dz / len };
      var yawRad = (cs.orbitYawDeg || 0) * DEG2RAD;
      return { x: -Math.sin(yawRad), z: -Math.cos(yawRad) };
    }

    function getCameraRightXZ3D(cs) {
      var fwd = getCameraForwardXZ3D(cs);
      return { x: -fwd.z, z: fwd.x };
    }

    function lerpAngleDeg3D(a, b, t) {
      var d = (((b - a) % 360) + 540) % 360 - 180;
      return a + d * t;
    }

    function raycastSegmentAabb3DDetailed(ox, oy, oz, dx, dy, dz, minX, maxX, minY, maxY, minZ, maxZ) {
      var rawTMin = -Infinity, rawTMax = Infinity;
      var axes = [[ox, dx, minX, maxX], [oy, dy, minY, maxY], [oz, dz, minZ, maxZ]];
      for (var i = 0; i < 3; i++) {
        var o = axes[i][0], d = axes[i][1], bmin = axes[i][2], bmax = axes[i][3];
        if (Math.abs(d) < 1e-7) {
          if (o < bmin || o > bmax) return null;
        } else {
          var t1 = (bmin - o) / d, t2 = (bmax - o) / d;
          if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > rawTMin) rawTMin = t1;
          if (t2 < rawTMax) rawTMax = t2;
          if (rawTMin > rawTMax) return null;
        }
      }
      if (rawTMax < 0 || rawTMin > 1) return null;
      return rawTMin < 0 ? { t: 0, inside: true } : { t: rawTMin, inside: false };
    }

    function raycastSegmentAabb3D(ox, oy, oz, dx, dy, dz, box) {
      var h = raycastSegmentAabb3DDetailed(ox, oy, oz, dx, dy, dz, box.minX, box.maxX, box.minY, box.maxY, box.minZ, box.maxZ);
      return h ? h.t : null;
    }

    function getWorldT3AndHe(o, objs) {
      var w = getWorldT3(o, objs);
      var p3 = o.source.physics3d;
      return {
        w: w,
        hx: (p3 && p3.halfExtents && p3.halfExtents.x) || Math.max(0.2, Math.abs(w.sx) * 0.5),
        hy: (p3 && p3.halfExtents && p3.halfExtents.y) || Math.max(0.15, Math.abs(w.sy) * 0.5),
        hz: (p3 && p3.halfExtents && p3.halfExtents.z) || Math.max(0.2, Math.abs(w.sz) * 0.5)
      };
    }

    function makeScriptApi3D(dt) {
      var resolveLinked3D = function (selfHandle, portId) {
        if (!activeSim || !selfHandle || !selfHandle.params) return [];
        var raw = String(selfHandle.params['__port_' + portId] || '').trim();
        if (!raw) return [];
        var seen = new Set();
        var out = [];
        raw.split(',').forEach(function (part) {
          var ref = part.trim();
          if (!ref || seen.has(ref)) return;
          var found = activeSim.objects.find(function (o) { return o.id === ref || o.name === ref; });
          if (found && !seen.has(found.id)) {
            seen.add(found.id);
            out.push(makeScriptHandle3D(found, {}));
          }
        });
        return out;
      };
      return {
        dt: dt !== undefined ? dt : FIXED_DT,
        time: activeSim ? activeSim.elapsedTime : 0,
        is3D: true,
        findByName: function (name, includeHidden) {
          var incH = includeHidden !== undefined ? Boolean(includeHidden) : true;
          var f = activeSim && activeSim.objects.find(function (o) { return (incH || isWorldVisible3D(o, activeSim.objects)) && o.name === name; });
          return f ? makeScriptHandle3D(f, {}) : null;
        },
        findById: function (id, includeHidden) {
          var incH = includeHidden !== undefined ? Boolean(includeHidden) : true;
          var f = activeSim && activeSim.objects.find(function (o) { return (incH || isWorldVisible3D(o, activeSim.objects)) && o.id === id; });
          return f ? makeScriptHandle3D(f, {}) : null;
        },
        findByTag: function (tag, includeHidden) {
          var incH = Boolean(includeHidden);
          return activeSim ? activeSim.objects.filter(function (o) { return (incH || isWorldVisible3D(o, activeSim.objects)) && o.tags.indexOf(tag) >= 0; }).map(function (o) { return makeScriptHandle3D(o, {}); }) : [];
        },
        getAll: function (includeHidden) {
          var incH = Boolean(includeHidden);
          return activeSim ? activeSim.objects.filter(function (o) { return incH || isWorldVisible3D(o, activeSim.objects); }).map(function (o) { return makeScriptHandle3D(o, {}); }) : [];
        },
        getLinkedObjects: function (selfHandle, portId) { return resolveLinked3D(selfHandle, portId); },
        getLinkedObject: function (selfHandle, portId) { var lst = resolveLinked3D(selfHandle, portId); return lst.length > 0 ? lst[0] : null; },
        show: function (nameOrId) {
          var f = activeSim && activeSim.objects.find(function (o) { return o.id === nameOrId || o.name === nameOrId; });
          if (!f) return null;
          setVis3D(f, true);
          return makeScriptHandle3D(f, {});
        },
        hide: function (nameOrId) {
          var f = activeSim && activeSim.objects.find(function (o) { return o.id === nameOrId || o.name === nameOrId; });
          if (!f) return false;
          setVis3D(f, false);
          return true;
        },
        setVisible: function (nameOrId, visible) {
          var f = activeSim && activeSim.objects.find(function (o) { return o.id === nameOrId || o.name === nameOrId; });
          if (!f) return false;
          setVis3D(f, visible);
          return true;
        },
        spawnPrefab: function (nameOrId, x, y, z) {
          if (!activeSim) return null;
          var sx = x !== undefined ? Number(x) : 0, sy = y !== undefined ? Number(y) : 1, sz = z !== undefined ? Number(z) : 0;
          var pfFound = null;
          prefabMap3D.forEach(function (pf) { if (!pfFound && (pf.id === nameOrId || pf.name === nameOrId)) pfFound = pf; });
          if (pfFound && pfFound.objects && pfFound.objects.length > 0) {
            var rootOrig = pfFound.objects.find(function (o) { return o.id === pfFound.rootObjectId; }) || pfFound.objects[0];
            var bt = (rootOrig && rootOrig.transform3d) || { x: 0, y: 0, z: 0 };
            var firstSt = null;
            pfFound.objects.forEach(function (orig, idx) {
              var copy = cloneData(orig);
              copy.id = 'inst3_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '_' + idx;
              copy.parentId = null; copy.visible = true;
              var ot = copy.transform3d || { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
              ot.x = sx + (ot.x - bt.x); ot.y = sy + (ot.y - bt.y); ot.z = sz + (ot.z - bt.z);
              copy.transform3d = ot;
              var st = activeSim.mountObject(copy, [], activeSim.softBodySims, activeSim.vehicleSims);
              activeSim.objects.push(st);
              if (!firstSt) firstSt = st;
            });
            return firstSt ? makeScriptHandle3D(firstSt, {}) : null;
          }
          var tplObj = activeSim.objects.find(function (o) { return o.id === nameOrId || o.name === nameOrId; });
          if (tplObj) {
            var copy2 = cloneData(tplObj.source);
            copy2.id = 'inst3_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
            copy2.visible = true;
            var ot2 = copy2.transform3d || { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
            ot2.x = sx; ot2.y = sy; ot2.z = sz; copy2.transform3d = ot2;
            var st2 = activeSim.mountObject(copy2, [], activeSim.softBodySims, activeSim.vehicleSims);
            activeSim.objects.push(st2);
            return makeScriptHandle3D(st2, {});
          }
          return null;
        },
        destroyById: function (id) {
          var f = activeSim && activeSim.objects.find(function (o) { return o.id === id; });
          if (f) setVis3D(f, false);
        },
        emitEvent: function (n) { if (activeSim && n) activeSim.queuedEvents.push(n); },
        events: { emit: function (n) { if (activeSim && n) activeSim.queuedEvents.push(n); } },
        log: function (m) { console.log('[NEXUS 3D Script]', m); },
        vars: {
          get: function (n) { return variables.get(n); },
          set: function (n, v) { variables.set(n, v); refreshWidgetsDom(); },
          add: function (n, d) {
            var nv = Number(variables.get(n) || 0) + Number(d || 0);
            variables.set(n, nv);
            refreshWidgetsDom();
            return nv;
          }
        },
        audio: {
          play: function (id, v, spatial) { playSfx(id, v, spatial); },
          playSfx: function (id, v, spatial) { playSfx(id, v, spatial); },
          playMusic: function (id, v) { playMusic(id, v !== undefined ? v : 0.8, true); },
          stopMusic: function () { stopMusic(); },
          setBusVolume: function (bus, v) {
            audioBuses[bus] = Math.max(0, Math.min(1, Number(v || 0.8)));
            if (currentMusic && bus === 'music') currentMusic.gain.gain.value = currentMusic.vol * channelGain('music');
          },
          setBusMuted: function (bus, muted) {
            audioBuses.muted = audioBuses.muted || {};
            audioBuses.muted[bus] = Boolean(muted);
            if (currentMusic) currentMusic.gain.gain.value = currentMusic.vol * channelGain('music');
          }
        },
        dialogue: {
          start: function (idOrName) { startDialogue3D(String(idOrName || '')); },
          isOpen: function () { return Boolean(activeDialogue3D); },
          close: function () { activeDialogue3D = null; renderDialogueOverlay3D(); }
        },
        data: {
          getTable: function (ref) { var r = queryDataTable3D(ref); return Array.isArray(r) ? r : []; },
          getRow: function (ref, rk) { return queryDataTable3D(ref, rk); }
        },
        i18n: {
          t: function (k) { return t3D(String(k || '')); },
          getLocale: function () { return activeLocale3D; },
          setLocale: function (l) { if (l === 'es' || l === 'en' || l === 'pt') { activeLocale3D = l; refreshWidgetsDom(); } }
        },
        particles: {
          burst: function (x, y, zOrPreset, countOrPreset, maybeCount) {
            var z = typeof zOrPreset === 'number' ? zOrPreset : 0;
            var rawSt = typeof zOrPreset === 'string' ? zOrPreset : (typeof countOrPreset === 'string' ? countOrPreset : 'sparks');
            var defs = getParticleDefaults3D(rawSt.indexOf('#') === 0 ? 'sparks' : rawSt);
            var cnt = typeof countOrPreset === 'number' ? countOrPreset : (typeof maybeCount === 'number' ? maybeCount : 16);
            burstParticles3D(Number(x || 0), Number(y || 0), Number(z || 0), Math.max(4, Math.min(40, Number(cnt) || 16)), Object.assign({}, defs, { colorStart: rawSt.indexOf('#') === 0 ? rawSt : defs.colorStart }));
          }
        },
        vfx: {
          emit: function (opts) {
            if (!opts) return;
            var tgt = null;
            if (typeof opts.target === 'string' && activeSim) tgt = activeSim.objects.find(function (o) { return o.id === opts.target || o.name === opts.target; });
            else if (opts.target && opts.target.id && activeSim) tgt = activeSim.objects.find(function (o) { return o.id === opts.target.id; });
            var x = opts.x !== undefined ? Number(opts.x) : (tgt ? tgt.t3.x : 0);
            var y = opts.y !== undefined ? Number(opts.y) : (tgt ? tgt.t3.y : 1);
            var z = opts.z !== undefined ? Number(opts.z) : (tgt ? tgt.t3.z : 0);
            var presetId = opts.preset || 'sparks';
            var defs = getParticleDefaults3D(presetId);
            burstParticles3D(x, y, z, Math.max(4, Math.min(60, Number(opts.count !== undefined ? opts.count : 20))), Object.assign({}, defs, { preset: presetId, colorStart: opts.color || defs.colorStart }));
          },
          spawnBurst: function (x, y, zOrPreset, presetOrColor, count) {
            var z = typeof zOrPreset === 'number' ? zOrPreset : 0;
            var rawSt = typeof zOrPreset === 'string' ? zOrPreset : (presetOrColor || 'sparks');
            var isHex = rawSt.indexOf('#') === 0;
            var presetId = !isHex ? rawSt : 'sparks';
            var defs = getParticleDefaults3D(presetId);
            burstParticles3D(Number(x || 0), Number(y || 0), Number(z || 0), Math.max(4, Math.min(60, Number(count !== undefined ? count : 20))), Object.assign({}, defs, { preset: presetId, colorStart: isHex ? rawSt : defs.colorStart }));
          }
        },
        tween: function (target, props, durationSec) {
          if (!activeSim || !props) return;
          var tid = typeof target === 'string' ? target : (target && target.id);
          var twO = activeSim.objects.find(function (o) { return o.id === tid || o.name === tid; });
          if (!twO) return;
          var from = {}, to = {};
          Object.keys(props).forEach(function (k) {
            var v = props[k];
            if (typeof v !== 'number' || !isFinite(v)) return;
            to[k] = v;
            if (k === 'x' || k === 'y' || k === 'z' || k === 'rx' || k === 'ry' || k === 'rz') from[k] = twO.t3[k];
            else if (k === 'rotation') from[k] = twO.t3.ry;
            else if (k === 'scaleX') from[k] = twO.t3.sx;
            else if (k === 'scaleY') from[k] = twO.t3.sy;
            else if (k === 'scaleZ') from[k] = twO.t3.sz;
            else if (k === 'opacity') from[k] = twO.source.opacity !== undefined ? twO.source.opacity : 1;
            else if (k === 'fov') from[k] = (twO.source.camera3d && twO.source.camera3d.fov) || (activeSim.cameraState && activeSim.cameraState.fov) || 55;
          });
          activeSim.scriptTweens.push({ targetId: twO.id, elapsed: 0, duration: Math.max(0.02, durationSec || 0.35), from: from, to: to });
        },
        camera: {
          shake: function (i, d) { if (activeSim) { activeSim.shakeIntensity = Math.max(activeSim.shakeIntensity, i || 0.35); activeSim.shakeTimer = Math.max(activeSim.shakeTimer, d || 0.25); } },
          switchCamera: function (ref, durationSec) {
            if (!activeSim) return;
            var f = activeSim.objects.find(function (o) { return o.id === ref || o.name === ref; });
            if (f && f.type === 'camera_3d') {
              activeSim.cameraManualLock = false;
              activeSim.cameraBlend = null;
              activeSim.overrideCameraId = f.id;
              var cs = activeSim.cameraState;
              if (cs.activeCameraId !== f.id) {
                var dur = Math.max(0, durationSec !== undefined ? Number(durationSec) : 0.65);
                if (dur > 0.01) {
                  cs.transitionFrom = { posX: cs.posX, posY: cs.posY, posZ: cs.posZ, lookAtX: cs.lookAtX, lookAtY: cs.lookAtY, lookAtZ: cs.lookAtZ, fov: cs.fov };
                  cs.transitionElapsed = 0; cs.transitionDuration = dur;
                } else { cs.transitionFrom = null; cs.transitionDuration = 0; }
                cs.activeCameraId = f.id;
              }
            }
          },
          getForward: function () {
            if (!activeSim) return { x: 0, y: 0, z: -1 };
            var cs = activeSim.cameraState;
            var dx = cs.lookAtX - cs.posX, dy = cs.lookAtY - cs.posY, dz = cs.lookAtZ - cs.posZ;
            var len = Math.hypot(dx, dy, dz) || 1;
            return { x: dx / len, y: dy / len, z: dz / len };
          },
          getRight: function () {
            if (!activeSim) return { x: 1, y: 0, z: 0 };
            var r = getCameraRightXZ3D(activeSim.cameraState);
            return { x: r.x, y: 0, z: r.z };
          },
          setPosition: function (x, y, z) {
            if (!activeSim) return;
            activeSim.cameraManualLock = true;
            activeSim.cameraBlend = null;
            if (Number.isFinite(x)) activeSim.cameraState.posX = x;
            if (Number.isFinite(y)) activeSim.cameraState.posY = y;
            if (Number.isFinite(z)) activeSim.cameraState.posZ = z;
          },
          lookAt: function (x, y, z) {
            if (!activeSim) return;
            activeSim.cameraManualLock = true;
            activeSim.cameraBlend = null;
            if (Number.isFinite(x)) activeSim.cameraState.lookAtX = x;
            if (Number.isFinite(y)) activeSim.cameraState.lookAtY = y;
            if (Number.isFinite(z)) activeSim.cameraState.lookAtZ = z;
          },
          blendTo: function (opts) {
            if (!activeSim || !opts) return;
            var cs = activeSim.cameraState;
            activeSim.cameraBlend = {
              active: true, elapsed: 0, duration: Math.max(0.05, Number(opts.duration !== undefined ? opts.duration : 0.65)),
              from: { px: cs.posX, py: cs.posY, pz: cs.posZ, lx: cs.lookAtX, ly: cs.lookAtY, lz: cs.lookAtZ, fov: cs.fov },
              to: {
                px: opts.x !== undefined ? opts.x : cs.posX,
                py: opts.y !== undefined ? opts.y : cs.posY,
                pz: opts.z !== undefined ? opts.z : cs.posZ,
                lx: opts.lookAtX !== undefined ? opts.lookAtX : cs.lookAtX,
                ly: opts.lookAtY !== undefined ? opts.lookAtY : cs.lookAtY,
                lz: opts.lookAtZ !== undefined ? opts.lookAtZ : cs.lookAtZ,
                fov: opts.fov !== undefined ? opts.fov : cs.fov
              }
            };
          }
        },
        scene: {
          load: function (ref) { loadScene3D(String(ref)); },
          restart: function () { if (currentScene) loadScene3D(currentScene.id); },
          nextLevel: function () { var idx = scenes.findIndex(function (s) { return currentScene && s.id === currentScene.id; }); if (scenes[idx + 1]) loadScene3D(scenes[idx + 1].id); }
        },
        ui: {
          open: function (t) { setWidgetDisplay3D(String(t), 'open'); },
          close: function (t) { setWidgetDisplay3D(String(t), 'close'); },
          toggle: function (t) { setWidgetDisplay3D(String(t), 'toggle'); },
          showToast: function (text, durationSec) {
            if (!activeSim) return;
            var clean = String(text || '').trim();
            if (!clean) return;
            activeSim.activeToasts.push({ id: 'toast_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), text: clean, remaining: Math.max(0.4, Number(durationSec !== undefined ? durationSec : 2.5)) });
            if (activeSim.activeToasts.length > 5) activeSim.activeToasts.shift();
            refreshWidgetsDom();
          },
          createWidget: function (id, html, opts) {
            if (!activeSim) return;
            var cid = String(id || '').trim();
            if (!cid) return;
            var idx = activeSim.dynamicWidgets.findIndex(function (w) { return w.id === cid; });
            var ent = {
              id: cid,
              html: String(html || ''),
              x: opts && opts.x !== undefined ? opts.x : 24,
              y: opts && opts.y !== undefined ? opts.y : 24,
              width: opts && opts.width !== undefined ? opts.width : undefined,
              height: opts && opts.height !== undefined ? opts.height : undefined,
              css: opts && opts.css,
              style: opts && opts.style,
              visible: !opts || opts.visible !== false
            };
            if (idx >= 0) activeSim.dynamicWidgets[idx] = ent;
            else activeSim.dynamicWidgets.push(ent);
            refreshWidgetsDom(true);
          },
          updateWidget: function (id, patch) {
            if (!activeSim || !patch) return;
            var w = activeSim.dynamicWidgets.find(function (item) { return item.id === id; });
            if (!w) return;
            if (patch.html !== undefined) w.html = patch.html;
            if (patch.text !== undefined) w.html = patch.text;
            if (patch.css !== undefined) w.css = patch.css;
            if (patch.x !== undefined) w.x = patch.x;
            if (patch.y !== undefined) w.y = patch.y;
            if (patch.width !== undefined) w.width = patch.width;
            if (patch.height !== undefined) w.height = patch.height;
            if (patch.style !== undefined) w.style = patch.style;
            if (patch.visible !== undefined) w.visible = Boolean(patch.visible);
            refreshWidgetsDom(true);
          },
          removeWidget: function (id) {
            if (!activeSim) return;
            var idx = activeSim.dynamicWidgets.findIndex(function (item) { return item.id === id; });
            if (idx >= 0) { activeSim.dynamicWidgets.splice(idx, 1); refreshWidgetsDom(true); }
          },
          clearWidgets: function () {
            if (!activeSim) return;
            activeSim.dynamicWidgets.length = 0;
            refreshWidgetsDom(true);
          }
        },
        spawn: {
          clone: function (nameOrId, x, y, z) { return makeScriptApi3D(dt).spawnPrefab(nameOrId, x, y, z); },
          primitive: function (shape, opts) {
            if (!activeSim) return null;
            var o = opts || {};
            activeSim.spawnCounter = (activeSim.spawnCounter || 0) + 1;
            var sid = 'spawn_prim_' + Date.now() + '_' + activeSim.spawnCounter;
            var t3 = { x: Number(o.x !== undefined ? o.x : 0), y: Number(o.y !== undefined ? o.y : 1), z: Number(o.z !== undefined ? o.z : 0), rx: 0, ry: 0, rz: 0, sx: Number(o.sx !== undefined ? o.sx : 1), sy: Number(o.sy !== undefined ? o.sy : 1), sz: Number(o.sz !== undefined ? o.sz : 1) };
            var src = {
              id: sid, name: o.name || ('Prim_' + activeSim.spawnCounter), type: 'mesh_3d', parentId: null, visible: true, locked: false, opacity: 1, layer: 'World', tags: ['spawned'],
              transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, width: 64, height: 64, anchorX: 0.5, anchorY: 0.5 },
              transform3d: t3,
              mesh3d: { shape: shape || 'box', color: o.color || '#38bdf8', roughness: 0.55, metalness: 0.15, castShadow: true, receiveShadow: true },
              physics3d: o.physics === false
                ? { enabled: false, bodyType: 'static', shape: 'box', mass: 1, restitution: 0.1, friction: 0.7, isTrigger: false, gravityScale: 1 }
                : { enabled: true, bodyType: o.dynamic ? 'dynamic' : 'static', shape: shape === 'stairs' ? 'mesh_exact' : shape === 'sphere' ? 'sphere' : 'box', mass: 1, restitution: 0.1, friction: 0.7, isTrigger: false, gravityScale: 1 },
              components: []
            };
            var simSt = activeSim.mountObject(src, [], activeSim.softBodySims, activeSim.vehicleSims);
            activeSim.objects.push(simSt);
            return makeScriptHandle3D(simSt, {});
          }
        },
        world: {
          raycast: function (ox, oy, oz, dx, dy, dz, maxDist) {
            if (!activeSim) return { hit: false, distance: maxDist || 100, x: ox, y: oy, z: oz };
            var md = maxDist !== undefined ? Number(maxDist) : 100;
            var dLen = Math.hypot(dx, dy, dz) || 1;
            var ndx = dx / dLen, ndy = dy / dLen, ndz = dz / dLen;
            var bestT = md, bestObj = null;
            for (var i = 0; i < activeSim.objects.length; i++) {
              var cand = activeSim.objects[i];
              if (!isWorldVisible3D(cand, activeSim.objects) || cand.type !== 'mesh_3d') continue;
              if (cand.source.mesh3d && (cand.source.mesh3d.shape === 'terrain' || cand.source.mesh3d.shape === 'grass_field')) continue;
              var wh = getWorldT3AndHe(cand, activeSim.objects);
              var hitT = raycastSegmentAabb3D(ox, oy, oz, ndx * md, ndy * md, ndz * md, {
                minX: wh.w.x - wh.hx, maxX: wh.w.x + wh.hx,
                minY: wh.w.y - wh.hy, maxY: wh.w.y + wh.hy,
                minZ: wh.w.z - wh.hz, maxZ: wh.w.z + wh.hz
              });
              if (hitT !== null) {
                var distHit = hitT * md;
                if (distHit >= 0 && distHit < bestT) { bestT = distHit; bestObj = cand; }
              }
            }
            var steps = 40, stepLen = Math.min(bestT, md) / steps;
            if (stepLen > 0.01) {
              for (var s = 1; s <= steps; s++) {
                var sd = s * stepLen, px = ox + ndx * sd, py = oy + ndy * sd, pz = oz + ndz * sd;
                var gy = groundHeightAt(activeSim.objects, px, pz);
                if (py <= gy) return { hit: true, objectId: 'terrain', objectName: 'Terreno', distance: sd, x: px, y: gy, z: pz };
              }
            }
            if (bestObj) return { hit: true, objectId: bestObj.id, objectName: bestObj.name, distance: bestT, x: ox + ndx * bestT, y: oy + ndy * bestT, z: oz + ndz * bestT };
            return { hit: false, distance: md, x: ox + ndx * md, y: oy + ndy * md, z: oz + ndz * md };
          },
          getTerrainHeight: function (x, z) {
            return activeSim ? groundHeightAt(activeSim.objects, Number(x || 0), Number(z || 0)) : 0;
          },
          getSurfaceHeight: function (x, z, surfaces) {
            if (!activeSim) return 0;
            var wx = Number(x || 0), wz = Number(z || 0);
            var surfaceIds = surfaces && surfaces.length > 0 ? new Set(surfaces.map(function (s) { return s.id; })) : null;
            var bestY = null;
            for (var si = 0; si < activeSim.objects.length; si++) {
              var cand = activeSim.objects[si];
              if (!isWorldVisible3D(cand, activeSim.objects) || cand.type !== 'mesh_3d') continue;
              if (surfaceIds && !surfaceIds.has(cand.id)) continue;
              var m3 = cand.source && cand.source.mesh3d;
              if (m3 && m3.shape === 'terrain') {
                var th = sampleTerrainHeightAt(cand, wx, wz);
                if (th !== null && (bestY === null || th > bestY)) bestY = th;
                continue;
              }
              if (m3 && (m3.shape === 'water' || m3.shape === 'grass_field')) continue;
              if (!surfaceIds && cand.source.physics3d && cand.source.physics3d.bodyType === 'dynamic') continue;
              var wh = getWorldT3AndHe(cand, activeSim.objects);
              if (Math.abs(wx - wh.w.x) <= wh.hx && Math.abs(wz - wh.w.z) <= wh.hz) {
                var topY = wh.w.y + wh.hy;
                if (bestY === null || topY > bestY) bestY = topY;
              }
            }
            return bestY !== null ? bestY : groundHeightAt(activeSim.objects, wx, wz);
          }
        },
        lights: {
          setSun: function (opts) {
            if (!activeSim || !opts) return;
            if (opts.intensity !== undefined) activeSim.sunOverride.intensity = Number(opts.intensity);
            if (opts.color !== undefined) activeSim.sunOverride.color = String(opts.color);
            if (opts.timeOfDay !== undefined) activeSim.sunOverride.timeOfDay = Number(opts.timeOfDay);
          },
          setLight: function (nameOrId, opts) {
            if (!activeSim || !opts) return;
            var lObj = activeSim.objects.find(function (o) { return o.id === nameOrId || o.name === nameOrId; });
            if (!lObj || !lObj.source.light3d) return;
            if (opts.intensity !== undefined) lObj.source.light3d.intensity = Number(opts.intensity);
            if (opts.color !== undefined) lObj.source.light3d.color = String(opts.color);
            if (opts.distance !== undefined) lObj.source.light3d.distance = Number(opts.distance);
            if (opts.visible !== undefined) lObj.visible = Boolean(opts.visible);
            var threeLight = lightBindings.get(lObj.id);
            if (threeLight) {
              if (opts.intensity !== undefined) threeLight.intensity = Number(opts.intensity);
              if (opts.color !== undefined) threeLight.color.set(String(opts.color));
              if (opts.distance !== undefined && threeLight.distance !== undefined) threeLight.distance = Number(opts.distance);
              if (opts.visible !== undefined) threeLight.visible = Boolean(opts.visible);
            }
          }
        },
        input: {
          isHeld: function (k) { return heldKeys.has(k); },
          justPressed: function (k) { return justPressed.has(k); },
          getAxis: function () {
            var kx = (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') ? 1 : 0) - (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') ? 1 : 0);
            var ky = (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') ? 1 : 0) - (heldKeys.has('KeyW') || heldKeys.has('ArrowUp') ? 1 : 0);
            return { x: Math.abs(touchAxis.x) > 0.05 ? touchAxis.x : kx, y: Math.abs(touchAxis.y) > 0.05 ? touchAxis.y : ky };
          }
        },
        multiplayer: {
          isConnected: function () { return Boolean(activeSim && activeSim.mpSocket && activeSim.mpSocket.readyState === 1); },
          getRemotePlayers: function () { return activeSim && activeSim.mpRemotes ? Array.from(activeSim.mpRemotes.values()) : []; },
          broadcast: function (evName, payload) {
            if (activeSim && activeSim.mpSocket && activeSim.mpSocket.readyState === 1) {
              try { activeSim.mpSocket.send(JSON.stringify({ type: 'custom_event', roomId: activeSim.mpRoomId || 'sala_global', playerId: activeSim.mpPlayerId, event: String(evName || ''), data: payload || {} })); } catch (_) {}
            }
          }
        },
        portal: {
          showAd: function () { return window.NexusPortal && window.NexusPortal.showAd ? window.NexusPortal.showAd() : Promise.resolve(false); },
          showRewarded: function () { return window.NexusPortal && window.NexusPortal.showRewarded ? window.NexusPortal.showRewarded() : Promise.resolve(false); },
          happyMoment: function (t) { if (window.NexusPortal && window.NexusPortal.happyMoment) window.NexusPortal.happyMoment(t); },
          sadMoment: function (t) { if (window.NexusPortal && window.NexusPortal.sadMoment) window.NexusPortal.sadMoment(t); },
          getLang: function () { return (window.NexusPortal && window.NexusPortal.getLang) ? window.NexusPortal.getLang() : activeLocale3D; },
          user: window.NexusPortal ? window.NexusPortal.user : null,
          multiplayer: window.NexusPortal ? window.NexusPortal.multiplayer : null
        }
      };
    }

    // ---- Entrada Universal: Teclado, Joystick Analógico 360° Táctil, Gamepad ----
    var heldKeys = new Set();
    var justPressed = new Set();
    var fsmJustPressed = new Set();
    var touchCfg = gameData.settings && gameData.settings.touchControls ? gameData.settings.touchControls : {};
    var touchOverlayEl = document.getElementById('nx-touch-controls');
    var hasSeenTouch3d = false;
    function shouldAutoShowTouch3D() {
      var enabledByCfg = Boolean(touchCfg.enabledByDefault || TOUCH_OPT);
      if (!enabledByCfg) return false;
      if (hasSeenTouch3d) return true;
      var ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
      var maxTp = typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0;
      if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Tablet|Mobile|Silk|Kindle/i.test(ua)) return true;
      if (/Macintosh/i.test(ua) && maxTp > 1) return true;
      var coarse = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
      var hoverNone = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(hover: none)').matches : false;
      var minDim = typeof window !== 'undefined' ? Math.min(window.innerWidth || 9999, window.innerHeight || 9999) : 9999;
      if (coarse && (maxTp > 0 || hoverNone || minDim <= 1366)) return true;
      if (maxTp > 0 && minDim <= 1366) return true;
      return false;
    }
    function syncTouchOverlayVisibility3D() {
      if (!touchOverlayEl) return;
      var showTouch = shouldAutoShowTouch3D();
      touchOverlayEl.classList.toggle('hidden', !showTouch);
      if (showTouch) {
        touchOverlayEl.style.opacity = String(Math.max(0.25, Math.min(1, touchCfg.opacity || 0.85)));
      }
    }
    syncTouchOverlayVisibility3D();
    window.addEventListener('pointerdown', function (ev) {
      if (ev && ev.pointerType === 'touch') {
        hasSeenTouch3d = true;
        syncTouchOverlayVisibility3D();
      }
    }, { passive: true });
    window.addEventListener('touchstart', function () {
      hasSeenTouch3d = true;
      syncTouchOverlayVisibility3D();
    }, { passive: true });
    window.addEventListener('resize', syncTouchOverlayVisibility3D);
    window.addEventListener('orientationchange', syncTouchOverlayVisibility3D);
    var touchAxis = { x: 0, y: 0 };
    var touchBtns = { jump: false, action: false, dash: false };
    var prevTouchJump = false;

    var joyZone = document.getElementById('nx-joystick-zone');
    var joyRing = document.getElementById('nx-joystick-ring');
    var joyKnob = document.getElementById('nx-joystick-knob');
    var joyPid = null, joyOrig = { x: 0, y: 0 };
    var joySize = Math.max(84, Math.min(180, touchCfg.joystickSize || 112));
    var joyMaxTravel = Math.round(joySize * 0.38);
    if (joyZone && joyRing && joyKnob) {
      joyRing.style.width = joySize + 'px'; joyRing.style.height = joySize + 'px';
      joyKnob.style.width = Math.round(joySize * 0.44) + 'px'; joyKnob.style.height = Math.round(joySize * 0.44) + 'px';
      joyZone.addEventListener('pointerdown', function (e) {
        if (joyPid !== null) return;
        e.stopPropagation();
        try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
        joyPid = e.pointerId;
        var rr = joyRing.getBoundingClientRect();
        joyOrig = { x: rr.left + rr.width * 0.5, y: rr.top + rr.height * 0.5 };
        var dx0 = e.clientX - joyOrig.x, dy0 = e.clientY - joyOrig.y, d0 = Math.hypot(dx0, dy0), c0 = Math.min(joyMaxTravel, d0);
        joyKnob.style.transform = 'translate3d(' + (d0 > 0.01 ? (dx0 / d0) * c0 : 0).toFixed(1) + 'px,' + (d0 > 0.01 ? (dy0 / d0) * c0 : 0).toFixed(1) + 'px,0)';
        var v0 = computeJoystickVector(dx0, dy0, joyMaxTravel, touchCfg.deadzone);
        touchAxis.x = v0.x; touchAxis.y = v0.y;
      });
      joyZone.addEventListener('pointermove', function (e) {
        if (joyPid !== e.pointerId) return;
        e.stopPropagation();
        var dx1 = e.clientX - joyOrig.x, dy1 = e.clientY - joyOrig.y, d1 = Math.hypot(dx1, dy1), c1 = Math.min(joyMaxTravel, d1);
        joyKnob.style.transform = 'translate3d(' + (d1 > 0.01 ? (dx1 / d1) * c1 : 0).toFixed(1) + 'px,' + (d1 > 0.01 ? (dy1 / d1) * c1 : 0).toFixed(1) + 'px,0)';
        var v1 = computeJoystickVector(dx1, dy1, joyMaxTravel, touchCfg.deadzone);
        touchAxis.x = v1.x; touchAxis.y = v1.y;
      });
      function resetJoy3d(e) {
        if (joyPid !== e.pointerId) return;
        joyPid = null;
        joyKnob.style.transform = 'translate3d(0px,0px,0)';
        touchAxis.x = 0; touchAxis.y = 0;
      }
      joyZone.addEventListener('pointerup', resetJoy3d);
      joyZone.addEventListener('pointercancel', resetJoy3d);
    }
    document.querySelectorAll('[data-btn]').forEach(function (btn) {
      var bn = btn.getAttribute('data-btn');
      btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); touchBtns[bn] = true; });
      function upB(e) { e.stopPropagation(); touchBtns[bn] = false; }
      btn.addEventListener('pointerup', upB);
      btn.addEventListener('pointercancel', upB);
      btn.addEventListener('pointerleave', upB);
    });

    var releasedKeys3D = new Set();
    var pointerPos3D = { x: 0, y: 0 };
    var lastTapTimes3D = new Map();
    var keyComboBuf3D = [];

    window.addEventListener('keydown', function (e) {
      if (!heldKeys.has(e.code)) {
        justPressed.add(e.code);
        fsmJustPressed.add(e.code);
        var nowTs = performance.now();
        var prevTap = lastTapTimes3D.get(e.code) || 0;
        lastTapTimes3D.set(e.code, nowTs);
        if (nowTs - prevTap < 280) {
          rulesStore3D.eventQueue.push({ event: 'input.doubleTap', extra: { key: e.code } });
        }
        keyComboBuf3D.push(e.code);
        if (keyComboBuf3D.length > 8) keyComboBuf3D.shift();
        rulesStore3D.eventQueue.push({ event: 'input.combo', extra: { key: keyComboBuf3D.join('+') } });
        if (e.key && e.key.length === 1) {
          rulesStore3D.eventQueue.push({ event: 'input.text', extra: { text: e.key, value: e.key } });
        }
      }
      heldKeys.add(e.code);
    });
    window.addEventListener('keyup', function (e) { heldKeys.delete(e.code); releasedKeys3D.add(e.code); });
    window.addEventListener('blur', function () {
      heldKeys.clear(); touchAxis.x = 0; touchAxis.y = 0; touchBtns.jump = false;
      rulesStore3D.eventQueue.push({ event: 'window.blur' });
    });
    window.addEventListener('focus', function () {
      rulesStore3D.eventQueue.push({ event: 'window.focus' });
    });
    window.addEventListener('resize', function () {
      rulesStore3D.eventQueue.push({ event: 'window.resize' });
    });
    window.addEventListener('orientationchange', function () {
      rulesStore3D.eventQueue.push({ event: 'window.orientation' });
    });
    window.addEventListener('gamepadconnected', function () {
      rulesStore3D.eventQueue.push({ event: 'gamepad.connected' });
    });
    window.addEventListener('gamepaddisconnected', function () {
      rulesStore3D.eventQueue.push({ event: 'gamepad.disconnected' });
    });

    var orbitDrag = { active: false, lastX: 0, lastY: 0 };
    webgl.domElement.addEventListener('pointerdown', function (e) {
      var rect = webgl.domElement.getBoundingClientRect();
      pointerPos3D.x = e.clientX - rect.left; pointerPos3D.y = e.clientY - rect.top;
      if (e.button === 0 || e.button === 2) { orbitDrag.active = true; orbitDrag.lastX = e.clientX; orbitDrag.lastY = e.clientY; }
      if (e.button === 2) rulesStore3D.eventQueue.push({ event: 'mouse.rightClick' });
      else if (e.button === 0) rulesStore3D.eventQueue.push({ event: 'mouse.clickGlobal' });
      rulesStore3D.eventQueue.push({ event: 'drag.start' });
      if (e.pointerType === 'touch') rulesStore3D.eventQueue.push({ event: 'touch.tap' });
    });
    webgl.domElement.addEventListener('dblclick', function () {
      rulesStore3D.eventQueue.push({ event: 'mouse.doubleClick' });
      rulesStore3D.eventQueue.push({ event: 'touch.doubleTap' });
    });
    window.addEventListener('pointermove', function (e) {
      var rect = webgl.domElement.getBoundingClientRect();
      pointerPos3D.x = e.clientX - rect.left; pointerPos3D.y = e.clientY - rect.top;
      if (orbitDrag.active) rulesStore3D.eventQueue.push({ event: 'drag.move' });
      if (!orbitDrag.active || !activeSim || !activeSim.cameraState) return;
      var dx = e.clientX - orbitDrag.lastX, dy = e.clientY - orbitDrag.lastY;
      orbitDrag.lastX = e.clientX; orbitDrag.lastY = e.clientY;
      var camO = activeSim.objects.find(function (o) { return o.id === activeSim.cameraState.activeCameraId; }) || activeSim.objects.find(function (o) { return o.type === 'camera_3d'; });
      var invY = Boolean((camO && camO.source.camera3d && camO.source.camera3d.invertY) || (currentScene && currentScene.cameraConfig && currentScene.cameraConfig.smartCamera && currentScene.cameraConfig.smartCamera.invertY));
      activeSim.cameraState.orbitYawDeg -= dx * 0.35;
      activeSim.cameraState.orbitPitchDeg = Math.max(-75, Math.min(75, activeSim.cameraState.orbitPitchDeg + (invY ? dy : -dy) * 0.28));
    });
    window.addEventListener('pointerup', function (e) {
      orbitDrag.active = false;
      rulesStore3D.eventQueue.push({ event: 'mouse.release' });
      rulesStore3D.eventQueue.push({ event: 'drag.end' });
      if (e.pointerType === 'touch') rulesStore3D.eventQueue.push({ event: 'touch.dragEnd' });
    });
    webgl.domElement.addEventListener('wheel', function (e) {
      rulesStore3D.eventQueue.push({ event: 'mouse.wheel', extra: { delta: e.deltaY } });
      if (!currentScene) return;
      var sc = currentScene.cameraConfig && currentScene.cameraConfig.smartCamera;
      if (sc && sc.mode === 'third_person_orbit') {
        sc.distance = Math.max(2.5, Math.min(35, (sc.distance || 10) + e.deltaY * 0.01));
      }
    }, { passive: true });

    function resolveTarget3D(ref, owner, other) {
      if (!ref) return owner;
      var s = String(ref).trim();
      if (s === '$other' || s === 'other') return other;
      if (s === '$self' || s === 'self') return owner;
      return (activeSim && activeSim.objects.find(function (o) { return o.id === s || o.name === s; })) || owner;
    }

    function unwrapRuleObj3D(o) {
      return o && o.__raw ? o.__raw : o;
    }

    function wrapRuleObj3D(o) {
      if (!o) return null;
      if (o.__isRuleWrap) return o;
      return {
        __isRuleWrap: true,
        __raw: o,
        get id() { return o.id; },
        get name() { return o.name; },
        get x() { return o.t3.x; },
        set x(v) { o.t3.x = Number(v || 0); trimeshCache.delete(o.id); },
        get y() { return o.t3.y; },
        set y(v) { o.t3.y = Number(v || 0); trimeshCache.delete(o.id); },
        get z() { return o.t3.z; },
        set z(v) { o.t3.z = Number(v || 0); trimeshCache.delete(o.id); },
        get vx() { return o.vx || 0; },
        set vx(v) { o.vx = Number(v || 0); },
        get vy() { return o.vy || 0; },
        set vy(v) { o.vy = Number(v || 0); },
        get vz() { return o.vz || 0; },
        set vz(v) { o.vz = Number(v || 0); },
        get rotation() { return o.t3.ry || 0; },
        set rotation(v) { o.t3.ry = Number(v || 0); },
        get scaleX() { return o.t3.sx !== undefined ? o.t3.sx : 1; },
        set scaleX(v) { o.t3.sx = Number(v || 1); },
        get scaleY() { return o.t3.sy !== undefined ? o.t3.sy : 1; },
        set scaleY(v) { o.t3.sy = Number(v || 1); },
        get scaleZ() { return o.t3.sz !== undefined ? o.t3.sz : 1; },
        set scaleZ(v) { o.t3.sz = Number(v || 1); },
        get width() { return Math.abs(o.t3.sx || 1); },
        get height() { return Math.abs(o.t3.sy || 1); },
        get opacity() { return o.source.opacity !== undefined ? o.source.opacity : 1; },
        set opacity(v) { o.source.opacity = Math.max(0, Math.min(1, Number(v))); },
        get color() { return (o.source.mesh3d && o.source.mesh3d.color) || '#ffffff'; },
        get layer() { return o.layer || 'Default'; },
        set layer(v) { o.layer = String(v || 'Default'); },
        get parentId() { return o.source.parentId || null; },
        get tags() { return o.tags || []; },
        set tags(v) { o.tags = Array.isArray(v) ? v : []; },
        get visible() { return o.visible; },
        set visible(v) { setVis3D(o, Boolean(v)); },
        get grounded() { return Boolean(o.isGrounded); },
        get hp() { return o.hp !== undefined ? o.hp : 100; },
        set hp(v) { o.hp = Math.max(0, Number(v || 0)); },
        get maxHp() { return o.maxHp || 100; },
        get state() { return o.currentAnimState || ''; },
        get flipped() { return Boolean(o.flipped); },
        get animating() { return Boolean(!o.animFinished && o.activeClip); },
        get onWall() { return Boolean(o.onWall); },
        get onCeiling() { return Boolean(o.onCeiling); },
        get inWater() { return Boolean(activeSim && activeSim.inWaterObjects.has(o.id)); },
        get invulnerableTimer() { return o.invulnTimer || 0; },
        get screenX() {
          var vP = new THREE.Vector3(o.t3.x, o.t3.y, o.t3.z).project(camera);
          return (vP.x * 0.5 + 0.5) * (stageWrap.clientWidth || 1280);
        },
        get screenY() {
          var vP2 = new THREE.Vector3(o.t3.x, o.t3.y, o.t3.z).project(camera);
          return (-vP2.y * 0.5 + 0.5) * (stageWrap.clientHeight || 720);
        }
      };
    }

    function executeAction3D(act, owner, other) {
      owner = unwrapRuleObj3D(owner);
      other = unwrapRuleObj3D(other);
      var p = act.parameters || {};
      var tgt = resolveTarget3D(p.target, owner, other);
      if (act.type === 'variable.set' && typeof p.variable === 'string') variables.set(p.variable, nxEvalExpr(p.value, variables, null, null, { owner: wrapRuleObj3D(owner), other: wrapRuleObj3D(other) }));
      else if (act.type === 'variable.add' && typeof p.variable === 'string') variables.set(p.variable, Number(variables.get(p.variable) || 0) + Number(p.amount || 1));
      else if (act.type === 'audio.play' || act.type === 'audio.beep' || act.type === 'audio.playSpatial' || act.type === 'audio.playRandom') playSfx(String(p.assetId || p.preset || 'coin'), Number(p.volume !== undefined ? p.volume : 1));
      else if (act.type === 'music.play' && p.assetId) playMusic(p.assetId, Number(p.volume !== undefined ? p.volume : 0.8), p.loop !== false);
      else if (act.type === 'music.stop' || act.type === 'audio.stopAll' || act.type === 'music.pause') stopMusic();
      else if (act.type === 'audio.setVolume' || act.type === 'audio.fadeVolume' || act.type === 'audio.muteChannel') {
        var ch3 = String(p.channel || 'master');
        audioBuses[ch3] = act.type === 'audio.muteChannel' ? (p.muted === false ? 1 : 0) : Math.max(0, Math.min(1, Number(p.volume !== undefined ? p.volume : 0.8)));
        if (currentMusic) currentMusic.gain.gain.value = currentMusic.vol * channelGain('music');
      }
      else if ((act.type === 'object.destroy' || act.type === 'object.hide') && tgt) {
        setVis3D(tgt, false);
        if (act.type === 'object.destroy') rulesStore3D.eventQueue.push({ event: 'object.destroyed', owner: wrapRuleObj3D(tgt) });
      }
      else if (act.type === 'object.show' && tgt) setVis3D(tgt, true);
      else if (act.type === 'object.move' && tgt) { tgt.t3.x += Number(p.dx || 0); tgt.t3.y += Number(p.dy || 0); tgt.t3.z += Number(p.dz || 0); trimeshCache.delete(tgt.id); }
      else if (act.type === 'object.teleport' && tgt) { tgt.t3.x = Number(p.x !== undefined ? p.x : tgt.t3.x); tgt.t3.y = Number(p.y !== undefined ? p.y : tgt.t3.y); tgt.t3.z = Number(p.z !== undefined ? p.z : tgt.t3.z); trimeshCache.delete(tgt.id); }
      else if (act.type === 'object.setProperty' && tgt) {
        var prp = String(p.property || 'opacity'), pv = p.value;
        if (prp === 'x') tgt.t3.x = Number(pv || 0);
        else if (prp === 'y') tgt.t3.y = Number(pv || 0);
        else if (prp === 'z') tgt.t3.z = Number(pv || 0);
        else if (prp === 'rotation' || prp === 'ry') tgt.t3.ry = Number(pv || 0);
        else if (prp === 'scaleX' || prp === 'sx') tgt.t3.sx = Number(pv || 1);
        else if (prp === 'scaleY' || prp === 'sy') tgt.t3.sy = Number(pv || 1);
        else if (prp === 'scaleZ' || prp === 'sz') tgt.t3.sz = Number(pv || 1);
        else if (prp === 'opacity') tgt.source.opacity = Math.max(0, Math.min(1, Number(pv)));
        else if (prp === 'layer') tgt.layer = String(pv || 'Default');
        trimeshCache.delete(tgt.id);
      }
      else if (act.type === 'object.setColor' && tgt) {
        if (tgt.source.mesh3d) tgt.source.mesh3d.color = String(p.color || '#ffffff');
        var mb = meshBindings.get(tgt.id);
        if (mb && mb.material && mb.material.color) mb.material.color.set(String(p.color || '#ffffff'));
      }
      else if (act.type === 'object.addTag' && tgt && p.tag) {
        if (!Array.isArray(tgt.tags)) tgt.tags = [];
        if (tgt.tags.indexOf(String(p.tag)) < 0) tgt.tags.push(String(p.tag));
      }
      else if (act.type === 'object.removeTag' && tgt && p.tag && Array.isArray(tgt.tags)) {
        tgt.tags = tgt.tags.filter(function (t) { return t !== String(p.tag); });
      }
      else if ((act.type === 'object.spawn' || act.type === 'prefab.spawn') && activeSim) {
        var pfKey = String(p.prefabId || p.templateId || p.objectId || p.name || '');
        var pf = prefabMap3D.get(pfKey) || Array.from(prefabMap3D.values()).find(function (pr) { return pr.name === pfKey; });
        var sx3 = Number(p.x !== undefined ? p.x : (tgt ? tgt.t3.x : 0));
        var sy3 = Number(p.y !== undefined ? p.y : (tgt ? tgt.t3.y + 0.5 : 1));
        var sz3 = Number(p.z !== undefined ? p.z : (tgt ? tgt.t3.z : 0));
        if (pf && pf.objects && pf.objects.length > 0) {
          var baseTpl = cloneData(pf.objects[0]);
          activeSim.spawnCounter = (activeSim.spawnCounter || 0) + 1;
          baseTpl.id = 'sp3d_' + Date.now() + '_' + activeSim.spawnCounter;
          baseTpl.visible = true;
          baseTpl.transform3d = Object.assign({ x: sx3, y: sy3, z: sz3, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }, baseTpl.transform3d || {}, { x: sx3, y: sy3, z: sz3 });
          var stPf = activeSim.mountObject(baseTpl, [], activeSim.softBodySims, activeSim.vehicleSims);
          activeSim.objects.push(stPf);
          rulesStore3D.eventQueue.push({ event: 'object.spawned', owner: wrapRuleObj3D(stPf) });
        } else {
          var hSp = makeScriptApi3D(FIXED_DT).spawn.primitive('box', { x: sx3, y: sy3, z: sz3, color: String(p.color || '#38bdf8'), dynamic: p.dynamic !== false });
          if (hSp) {
            var spRaw = activeSim.objects.find(function (x) { return x.id === hSp.id; });
            if (spRaw) {
              if (p.tag) spRaw.tags.push(String(p.tag));
              rulesStore3D.eventQueue.push({ event: 'object.spawned', owner: wrapRuleObj3D(spRaw) });
            }
          }
        }
      }
      else if (act.type === 'physics.impulse' && tgt) { tgt.vx += Number(p.ix || 0); tgt.vy += Number(p.iy !== undefined ? p.iy : 7); tgt.vz += Number(p.iz || 0); }
      else if (act.type === 'physics.setVelocity' && tgt) {
        if (p.vx !== undefined) tgt.vx = Number(p.vx);
        if (p.vy !== undefined) tgt.vy = Number(p.vy);
        if (p.vz !== undefined) tgt.vz = Number(p.vz);
      }
      else if (act.type === 'physics.explosion' && activeSim) {
        var ex = Number(p.x !== undefined ? p.x : (tgt ? tgt.t3.x : 0));
        var ey = Number(p.y !== undefined ? p.y : (tgt ? tgt.t3.y : 0));
        var ez = Number(p.z !== undefined ? p.z : (tgt ? tgt.t3.z : 0));
        var radE = Math.max(1, Number(p.radius || 8));
        var frcE = Number(p.force || 14);
        activeSim.objects.forEach(function (eo) {
          if (!eo.visible) return;
          var dxE = eo.t3.x - ex, dyE = eo.t3.y - ey, dzE = eo.t3.z - ez;
          var dE = Math.hypot(dxE, dyE, dzE) || 0.1;
          if (dE <= radE && eo.source.physics3d && eo.source.physics3d.bodyType === 'dynamic') {
            var fall = 1 - dE / radE;
            eo.vx += (dxE / dE) * frcE * fall;
            eo.vy += Math.max(0.4, dyE / dE + 0.5) * frcE * fall;
            eo.vz += (dzE / dE) * frcE * fall;
          }
        });
        burstParticles3D(ex, ey, ez, 24, { colorStart: '#f97316', speedMin: 50, speedMax: 140, sizeStart: 0.45, lifetime: 0.55 });
      }
      else if (act.type === 'combat.shoot' && tgt && activeSim) {
        var yawS = (tgt.t3.ry || 0) * DEG2RAD;
        var dxS = Number(p.dirX !== undefined ? p.dirX : Math.sin(yawS));
        var dzS = Number(p.dirZ !== undefined ? p.dirZ : Math.cos(yawS));
        var lenS = Math.hypot(dxS, dzS) || 1;
        var spdS = Number(p.speed || 18);
        var prH = makeScriptApi3D(FIXED_DT).spawn.primitive('sphere', {
          x: tgt.t3.x + (dxS / lenS) * 1.1, y: tgt.t3.y + 0.8, z: tgt.t3.z + (dzS / lenS) * 1.1,
          sx: 0.3, sy: 0.3, sz: 0.3, color: String(p.color || '#facc15'), dynamic: true, name: 'Proyectil'
        });
        if (prH) {
          var prRaw = activeSim.objects.find(function (x) { return x.id === prH.id; });
          if (prRaw) {
            prRaw.tags.push(String(p.tag || 'projectile'));
            prRaw.vx = (dxS / lenS) * spdS; prRaw.vy = Number(p.dirY || 0) * spdS; prRaw.vz = (dzS / lenS) * spdS;
            if (prRaw.source.physics3d) prRaw.source.physics3d.gravityScale = 0;
          }
        }
      }
      else if (act.type === 'combat.damageArea' && activeSim) {
        var dax = Number(p.x !== undefined ? p.x : (tgt ? tgt.t3.x : 0));
        var day = Number(p.y !== undefined ? p.y : (tgt ? tgt.t3.y : 0));
        var daz = Number(p.z !== undefined ? p.z : (tgt ? tgt.t3.z : 0));
        var dar = Number(p.radius || 5), dad = Number(p.amount || 20);
        activeSim.objects.forEach(function (ao) {
          if (!ao.visible || (tgt && ao.id === tgt.id)) return;
          if (p.tag && (!ao.tags || ao.tags.indexOf(String(p.tag)) < 0)) return;
          if (Math.hypot(ao.t3.x - dax, ao.t3.y - day, ao.t3.z - daz) <= dar && ao.invulnTimer <= 0) {
            ao.hp = Math.max(0, (ao.hp !== undefined ? ao.hp : 100) - dad);
            ao.invulnTimer = 0.25;
            if (ao.hp <= 0) rulesStore3D.eventQueue.push({ event: 'health.zero', owner: wrapRuleObj3D(ao) });
          }
        });
      }
      else if (act.type === 'combat.knockback' && tgt) {
        var kbSrc = resolveTarget3D(p.from, owner, other) || owner;
        var kdx = kbSrc ? tgt.t3.x - kbSrc.t3.x : 0, kdz = kbSrc ? tgt.t3.z - kbSrc.t3.z : 1;
        var kd = Math.hypot(kdx, kdz) || 1, kF = Number(p.force || 10);
        tgt.vx += (kdx / kd) * kF; tgt.vy += Number(p.upForce !== undefined ? p.upForce : 4); tgt.vz += (kdz / kd) * kF;
      }
      else if (act.type === 'health.damage' && tgt) {
        var dmg3 = Math.max(0, Number(p.amount || 10));
        if (tgt.invulnTimer <= 0) {
          tgt.hp = Math.max(0, (tgt.hp !== undefined ? tgt.hp : 100) - dmg3);
          tgt.invulnTimer = Number(p.invulnerability !== undefined ? p.invulnerability : 0.35);
          var priP = resolvePlayer3d(activeSim ? activeSim.objects : []);
          if (priP && priP.id === tgt.id) { variables.set('salud', Math.round(tgt.hp)); activeSim.queuedEvents.push('player_hit'); }
          if (tgt.hp <= 0) rulesStore3D.eventQueue.push({ event: 'health.zero', owner: wrapRuleObj3D(tgt) });
        }
      }
      else if (act.type === 'health.heal' && tgt) {
        var heal3 = Math.max(0, Number(p.amount || 20));
        tgt.hp = Math.min(tgt.maxHp || 100, (tgt.hp !== undefined ? tgt.hp : 100) + heal3);
        var priH = resolvePlayer3d(activeSim ? activeSim.objects : []);
        if (priH && priH.id === tgt.id) variables.set('salud', Math.round(tgt.hp));
      }
      else if ((act.type === 'anim3d.setState' || act.type === 'state.set') && tgt) {
        var stName = String(p.state || p.stateName || 'idle');
        var prevS = tgt.currentAnimState;
        tgt.currentAnimState = stName;
        tgt.animProgress = 0;
        tgt._lastSeenAnimProgress = 0;
        tgt.animElapsed = 0;
        tgt.animFinished = false;
        var fsmNode = tgt.source.animStateMachine && tgt.source.animStateMachine.states ? tgt.source.animStateMachine.states.find(function (s) { return s.name === stName || s.id === stName; }) : null;
        if (fsmNode) {
          tgt.activeClip = safeClip3d(fsmNode);
          tgt.activeAnimAssetId = fsmNode.assetId || null;
          tgt.animTimeScale = Math.max(0.1, fsmNode.timeScale || 1);
          tgt.animLoopMode = fsmNode.loopMode || 'LoopRepeat';
        }
        if (prevS !== stName) rulesStore3D.eventQueue.push({ event: 'object.stateChanged', owner: wrapRuleObj3D(tgt), extra: { state: stName } });
      }
      else if ((act.type === 'ai.chase' || act.type === 'ai.flee' || act.type === 'ai.patrol') && tgt) {
        var aiMode = act.type === 'ai.flee' ? 'flee' : act.type === 'ai.patrol' ? 'patrol' : 'chase';
        tgt.source.aiAgent = Object.assign({ enabled: true, mode: aiMode, speed: 3.8, stoppingDistance: 1.2 }, tgt.source.aiAgent || {}, { enabled: true, mode: aiMode, targetObjectId: p.targetObjectId ? String(p.targetObjectId) : (tgt.source.aiAgent && tgt.source.aiAgent.targetObjectId) });
      }
      else if (act.type === 'ai.moveTo' && tgt) {
        tgt.source.aiAgent = Object.assign({ enabled: true, mode: 'moveTo', speed: 3.8, stoppingDistance: 1.0 }, tgt.source.aiAgent || {}, { enabled: true, mode: 'moveTo', targetX: Number(p.x !== undefined ? p.x : tgt.t3.x), targetZ: Number(p.z !== undefined ? p.z : tgt.t3.z) });
        tgt.navPath = [];
      }
      else if (act.type === 'ai.stop' && tgt) {
        if (tgt.source.aiAgent) tgt.source.aiAgent.mode = 'idle';
        tgt.vx = 0; tgt.vz = 0;
      }
      else if (act.type === 'camera.fov' && activeSim) {
        activeSim.cameraState.fov = Math.max(20, Math.min(120, Number(p.fov || 60)));
      }
      else if (act.type === 'world.ambientLight') {
        if (ambientLightRef) {
          if (p.color) ambientLightRef.color.set(String(p.color));
          if (p.intensity !== undefined) ambientLightRef.intensity = Number(p.intensity);
        }
      }
      else if (act.type === 'camera.switch' && activeSim) {
        var cRef = String(p.target || p.cameraId || '');
        var camTarget = activeSim.objects.find(function (o) { return (o.id === cRef || o.name === cRef) && o.type === 'camera_3d'; });
        if (camTarget) {
          activeSim.cameraManualLock = false;
          activeSim.cameraBlend = null;
          activeSim.overrideCameraId = camTarget.id;
          var cs3 = activeSim.cameraState;
          var cDur = Math.max(0, Number(p.duration !== undefined ? p.duration : 0.65));
          if (cDur > 0.01) {
            cs3.transitionFrom = { posX: cs3.posX, posY: cs3.posY, posZ: cs3.posZ, lookAtX: cs3.lookAtX, lookAtY: cs3.lookAtY, lookAtZ: cs3.lookAtZ, fov: cs3.fov };
            cs3.transitionElapsed = 0; cs3.transitionDuration = cDur;
          } else { cs3.transitionFrom = null; cs3.transitionDuration = 0; }
          cs3.activeCameraId = camTarget.id;
        }
      }
      else if (act.type === 'vehicle.enterExit' && activeSim) {
        var objsV = activeSim.objects || [];
        var actorV = (p.actorId ? objsV.find(function (o) { return o.id === p.actorId || o.name === p.actorId; }) : null) || resolvePlayer3d(objsV);
        var vehV = (p.vehicleId ? objsV.find(function (o) { return o.id === p.vehicleId || o.name === p.vehicleId; }) : null) || objsV.find(function (o) { return o.source.vehicle && o.source.vehicle.enabled; });
        if (actorV && vehV && actorV.id !== vehV.id) {
          if (activeSim.mountedVehicleId === vehV.id) {
            var vYaw = (vehV.t3.ry || 0) * DEG2RAD;
            var sideOff = Number(p.exitOffsetX !== undefined ? p.exitOffsetX : 2.6);
            actorV.t3.x = vehV.t3.x + Math.cos(vYaw) * sideOff;
            actorV.t3.y = vehV.t3.y + 0.9;
            actorV.t3.z = vehV.t3.z - Math.sin(vYaw) * sideOff;
            actorV.vx = 0; actorV.vy = 0; actorV.vz = 0;
            actorV.visible = true;
            activeSim.mountedVehicleId = null;
            activeSim.mountedActorId = null;
            activeSim.cameraFollowOverride3D = null;
            activeSim.cameraManualLock = false;
            rulesStore3D.eventQueue.push({ event: 'vehicle.exited', owner: wrapRuleObj3D(actorV), other: wrapRuleObj3D(vehV) });
          } else if (!activeSim.mountedVehicleId) {
            var vDist = Math.hypot(actorV.t3.x - vehV.t3.x, actorV.t3.z - vehV.t3.z);
            var maxD = Number(p.maxDistance !== undefined ? p.maxDistance : 12);
            if (vDist <= maxD) {
              activeSim.mountedVehicleId = vehV.id;
              activeSim.mountedActorId = actorV.id;
              actorV.visible = false;
              actorV.vx = 0; actorV.vy = 0; actorV.vz = 0;
              actorV.t3.x = vehV.t3.x; actorV.t3.y = vehV.t3.y; actorV.t3.z = vehV.t3.z;
              activeSim.cameraFollowOverride3D = (vehV.source.vehicle && vehV.source.vehicle.parts && vehV.source.vehicle.parts.cameraId) || vehV.id;
              activeSim.cameraManualLock = false;
              rulesStore3D.eventQueue.push({ event: 'vehicle.entered', owner: wrapRuleObj3D(actorV), other: wrapRuleObj3D(vehV) });
            }
          }
        }
      }
      else if (act.type === 'camera.shake') { activeSim.shakeIntensity = Math.max(activeSim.shakeIntensity, Number(p.intensity || 0.35)); activeSim.shakeTimer = Math.max(activeSim.shakeTimer, Number(p.duration || 0.25)); }
      else if (act.type === 'vfx.emit' || act.type === 'particles.burst' || act.type === 'particles.emit') {
        var vDefs = getParticleDefaults3D(String(p.preset || 'sparks'));
        burstParticles3D(Number(p.x !== undefined ? p.x : (tgt ? tgt.t3.x : 0)), Number(p.y !== undefined ? p.y : (tgt ? tgt.t3.y : 1)), Number(p.z !== undefined ? p.z : (tgt ? tgt.t3.z : 0)), Number(p.count || 18), Object.assign({}, vDefs, { colorStart: String(p.color || vDefs.colorStart) }));
      }
      else if (act.type === 'leaderboard.submit' && window.NexusPortal && window.NexusPortal.submitScore) {
        var lbVar = String(p.variable || 'puntos');
        window.NexusPortal.submitScore('default', Number(variables.get(lbVar) || 0), String(p.playerName || 'Jugador'));
      }
      else if (act.type === 'ui.openInterface') setWidgetDisplay3D(String(p.target || ''), 'open');
      else if (act.type === 'ui.closeInterface') setWidgetDisplay3D(String(p.target || ''), 'close');
      else if (act.type === 'ui.toggleInterface') setWidgetDisplay3D(String(p.target || ''), 'toggle');
      else if (act.type === 'animation.play' && tgt) {
        var clipReq = String(p.clipName || p.state || p.stateName || '');
        if (clipReq) {
          tgt.currentAnimState = clipReq;
          tgt.activeClip = clipReq;
          tgt.animProgress = 0;
          tgt.animElapsed = 0;
          tgt.animFinished = false;
        }
        if (tgt.source.sprite && tgt.source.sprite.animation) {
          tgt.source.sprite.animation.enabled = true;
          tgt.source.sprite.animation.playing = true;
          if (clipReq) tgt.source.sprite.animation.activeClip = clipReq;
        }
      }
      else if (act.type === 'component.toggle' && tgt && p.componentType) {
        var ctName = String(p.componentType);
        (tgt.source.components || []).forEach(function (compItem) {
          if (compItem.type === ctName) {
            compItem.enabled = p.enabled === undefined ? !compItem.enabled : (p.enabled === true || p.enabled === 'true');
          }
        });
      }
      else if (act.type === 'dialogue.start' && p.dialogueId) startDialogue3D(String(p.dialogueId));
      else if (act.type === 'scene.pause') setPaused(p.paused !== undefined ? Boolean(p.paused) : !paused);
      else if (act.type === 'scene.load' && p.sceneId) loadScene3D(String(p.sceneId));
      else if (act.type === 'scene.overlay' && p.sceneId) {
        if (currentScene && currentScene.id) {
          if (!activeSim._prevSceneIds) activeSim._prevSceneIds = [];
          activeSim._prevSceneIds.push(currentScene.id);
        }
        loadScene3D(String(p.sceneId));
      }
      else if (act.type === 'scene.pop') {
        var prevId = activeSim && activeSim._prevSceneIds && activeSim._prevSceneIds.length > 0 ? activeSim._prevSceneIds.pop() : null;
        if (prevId) loadScene3D(prevId);
      }
      else if (act.type === 'scene.nextLevel') { var idx = scenes.findIndex(function (s) { return s.id === currentScene.id; }); if (scenes[idx + 1]) loadScene3D(scenes[idx + 1].id); }
      else if (act.type === 'scene.restart') loadScene3D(currentScene.id);
      else if (act.type === 'event.emit' && typeof p.eventName === 'string') activeSim.queuedEvents.push(p.eventName);
      else if (act.type === 'object.spawnInArea' && activeSim) {
        var mnX3 = Number(p.minX !== undefined ? p.minX : -12), mxX3 = Number(p.maxX !== undefined ? p.maxX : 12);
        var mnZ3 = Number(p.minY !== undefined ? p.minY : -12), mxZ3 = Number(p.maxY !== undefined ? p.maxY : 12);
        var sxA = mnX3 + Math.random() * (mxX3 - mnX3), szA = mnZ3 + Math.random() * (mxZ3 - mnZ3);
        var hSpA = makeScriptApi3D(FIXED_DT).spawn.primitive('box', { x: sxA, y: Number(p.y || 1), z: szA, color: String(p.color || '#38bdf8'), dynamic: p.dynamic !== false });
        if (hSpA) {
          var spRawA = activeSim.objects.find(function (x) { return x.id === hSpA.id; });
          if (spRawA) rulesStore3D.eventQueue.push({ event: 'object.created', owner: wrapRuleObj3D(spRawA) });
        }
      }
      else if ((act.type === 'object.rotateToward' || act.type === 'ai.lookAt') && tgt) {
        var lkO3 = resolveTarget3D(p.lookAtTarget || p.lookTarget, owner, other);
        if (lkO3) tgt.t3.ry = Math.atan2(lkO3.t3.x - tgt.t3.x, lkO3.t3.z - tgt.t3.z) * (180 / Math.PI);
      }
      else if (act.type === 'object.flip' && tgt) {
        tgt.flipped = !tgt.flipped;
        tgt.t3.ry = (tgt.t3.ry + 180) % 360;
      }
      else if ((act.type === 'object.flash' || act.type === 'object.shake') && tgt) {
        if (tgt.id) activeSim.hitFlashTimers && activeSim.hitFlashTimers.set(tgt.id, Number(p.duration || 0.2));
      }
      else if ((act.type === 'object.setSprite' || act.type === 'ui.setColor') && tgt && p.color) {
        if (tgt.source.mesh3d) tgt.source.mesh3d.color = String(p.color);
        var mbC = meshBindings.get(tgt.id);
        if (mbC && mbC.material && mbC.material.color) mbC.material.color.set(String(p.color));
      }
      else if (act.type === 'object.setParent' && tgt) {
        var pObj3 = p.parentTarget ? resolveTarget3D(p.parentTarget, owner, other) : null;
        tgt.source.parentId = pObj3 ? pObj3.id : null;
      }
      else if (act.type === 'object.setSolid' && tgt && tgt.source.physics3d) {
        tgt.source.physics3d.isTrigger = p.solid === false || p.solid === 'false';
      }
      else if (act.type === 'physics.force' && tgt) {
        tgt.vx += Number(p.fx || 0) * FIXED_DT; tgt.vy += Number(p.fy || 0) * FIXED_DT; tgt.vz += Number(p.fz || 0) * FIXED_DT;
      }
      else if ((act.type === 'physics.setGravity' || act.type === 'physics.setMass' || act.type === 'physics.setFriction' || act.type === 'physics.setRestitution') && tgt) {
        if (!tgt.source.physics3d) tgt.source.physics3d = { enabled: true, bodyType: 'dynamic', shape: 'box', mass: 1, restitution: 0.1, friction: 0.7, isTrigger: false, gravityScale: 1 };
        if (act.type === 'physics.setGravity') tgt.source.physics3d.gravityScale = Number(p.gravityScale !== undefined ? p.gravityScale : 1);
        if (act.type === 'physics.setMass') tgt.source.physics3d.mass = Math.max(0.05, Number(p.mass || 1));
        if (act.type === 'physics.setFriction') tgt.source.physics3d.friction = Math.max(0, Number(p.friction !== undefined ? p.friction : 0.7));
        if (act.type === 'physics.setRestitution') tgt.source.physics3d.restitution = Math.max(0, Number(p.restitution !== undefined ? p.restitution : 0.1));
      }
      else if (act.type === 'physics.raycast' && tgt && activeSim) {
        var rYaw = ((Number(p.angleDeg !== undefined ? p.angleDeg : tgt.t3.ry || 0)) * Math.PI) / 180;
        var rHit = makeScriptApi3D(FIXED_DT).world.raycast(tgt.t3.x, tgt.t3.y + 0.5, tgt.t3.z, Math.sin(rYaw), 0, Math.cos(rYaw), Number(p.maxDist || 40));
        variables.set(String(p.hitVar || 'rayHit'), Boolean(rHit && rHit.hit));
      }
      else if (act.type === 'health.setMax' && tgt) {
        tgt.maxHp = Math.max(1, Number(p.maxHealth || 100));
        if (p.healToFull !== false) tgt.hp = tgt.maxHp;
      }
      else if (act.type === 'ai.wander' && tgt) {
        tgt.source.aiAgent = Object.assign({ enabled: true, mode: 'patrol', speed: 2.8, stoppingDistance: 1.0 }, tgt.source.aiAgent || {}, { enabled: true, mode: 'patrol' });
      }
      else if (act.type === 'camera.follow' && tgt && activeSim) {
        activeSim.cameraFollowOverride3D = tgt.id;
      }
      else if (act.type === 'camera.moveTo' && activeSim && activeSim.cameraState) {
        if (p.x !== undefined) activeSim.cameraState.posX = Number(p.x);
        if (p.y !== undefined) activeSim.cameraState.posY = Number(p.y);
        if (p.z !== undefined) activeSim.cameraState.posZ = Number(p.z);
      }
      else if (act.type === 'tween.play' && tgt && tgt.source.tweens && activeSim) {
        tgt.source.tweens.forEach(function (tr) {
          if (!p.trackName || tr.name === p.trackName || tr.id === p.trackName) activeSim.tweenStates3D.set(tgt.id + ':' + tr.id, { elapsed: 0, playing: true });
        });
      }
      else if (act.type === 'checkpoint.save' && tgt && activeSim) {
        activeSim.checkpoint3D = { x: tgt.t3.x, y: tgt.t3.y, z: tgt.t3.z };
      }
      else if (act.type === 'storage.save' && typeof p.variable === 'string') {
        try { if (typeof localStorage !== 'undefined') localStorage.setItem('nx_var_' + p.variable, JSON.stringify(variables.get(p.variable))); } catch (_) {}
      }
      else if (act.type === 'storage.load' && typeof p.variable === 'string') {
        try { if (typeof localStorage !== 'undefined') { var sv3 = localStorage.getItem('nx_var_' + p.variable); if (sv3 !== null) variables.set(p.variable, JSON.parse(sv3)); } } catch (_) {}
      }
      else if (act.type === 'script.call' && typeof p.methodName === 'string') {
        var mName = String(p.methodName).trim();
        var hasArg = p.arg !== undefined && p.arg !== '';
        var cTgt = activeSim.objects.find(function (o) { return o.id === p.target || o.name === p.target; }) || tgt;
        if (p.target && cTgt) {
          (cTgt.source.scriptBindings || []).forEach(function (b) {
            if (!b.enabled) return;
            if (p.scriptId && b.scriptId !== p.scriptId) return;
            var e = compiledScripts.get(b.scriptId);
            if (e && e.hooks && typeof e.hooks[mName] === 'function') {
              var mFn3 = e.hooks[mName];
              var mPrm = Object.assign({}, e.hooks.params || {}, b.params || {});
              var h3 = makeScriptHandle3D(cTgt, mPrm);
              var api3 = makeScriptApi3D(FIXED_DT);
              var cArgs = hasArg ? [h3, p.arg, api3] : (mFn3.length >= 3 ? [h3, undefined, api3] : [h3, api3]);
              try { mFn3.apply(e.hooks, cArgs); } catch (err) { logScriptError3D('call:' + b.id + ':' + mName, e.name, err); }
            }
          });
        } else if (p.scriptId) {
          var sid = String(p.scriptId), calledAny = false;
          activeSim.objects.forEach(function (so) {
            if (!so.visible) return;
            (so.source.scriptBindings || []).forEach(function (b) {
              if (!b.enabled || b.scriptId !== sid) return;
              var e = compiledScripts.get(sid);
              if (e && e.hooks && typeof e.hooks[mName] === 'function') {
                calledAny = true;
                var mFnO = e.hooks[mName];
                var mPrm = Object.assign({}, e.hooks.params || {}, b.params || {});
                var ho = makeScriptHandle3D(so, mPrm);
                var apiO = makeScriptApi3D(FIXED_DT);
                var oArgs = hasArg ? [ho, p.arg, apiO] : (mFnO.length >= 3 ? [ho, undefined, apiO] : [ho, apiO]);
                try { mFnO.apply(e.hooks, oArgs); } catch (err) { logScriptError3D('call:' + b.id + ':' + mName, e.name, err); }
              }
            });
          });
          if (!calledAny && (currentScene.scriptIds || []).indexOf(sid) >= 0) {
            var se = compiledScripts.get(sid);
            if (se && se.hooks && typeof se.hooks[mName] === 'function') {
              var sFn = se.hooks[mName];
              var sh3 = makeSceneScriptHandle3D(sid, Object.assign({}, se.hooks.params || {}));
              var apiS = makeScriptApi3D(FIXED_DT);
              var sArgs = hasArg ? [sh3, p.arg, apiS] : (sFn.length >= 3 ? [sh3, undefined, apiS] : [sh3, apiS]);
              try { sFn.apply(se.hooks, sArgs); } catch (err) { logScriptError3D('callSc:' + sid + ':' + mName, se.name, err); }
            }
          }
        }
      }
    }

    function make3DRulesAdapter() {
      var objs = activeSim ? activeSim.objects : [];
      return {
        store: rulesStore3D,
        setVar: function (k, v) { variables.set(k, v); },
        resolveObject: function (ref, ctx) {
          var ownRaw = ctx && ctx.owner ? unwrapRuleObj3D(ctx.owner) : null;
          var othRaw = ctx && ctx.other ? unwrapRuleObj3D(ctx.other) : null;
          return wrapRuleObj3D(resolveTarget3D(ref, ownRaw, othRaw));
        },
        getAllObjects: function () { return objs.map(wrapRuleObj3D); },
        findByTag: function (tag) {
          return objs.filter(function (o) { return o.visible && o.tags && o.tags.indexOf(tag) >= 0; }).map(wrapRuleObj3D);
        },
        findInArea: function (areaRef) {
          var area = resolveTarget3D(areaRef, null, null);
          if (!area) return [];
          return objs.filter(function (o) {
            return o.visible && o.id !== area.id && Math.hypot(o.t3.x - area.t3.x, o.t3.y - area.t3.y, o.t3.z - area.t3.z) <= Math.max(1.5, Math.abs(area.t3.sx || 2));
          }).map(wrapRuleObj3D);
        },
        readObjectProp: function (wObj, prop) {
          var r = unwrapRuleObj3D(wObj);
          if (!r) return 0;
          if (prop === 'x') return r.t3.x;
          if (prop === 'y') return r.t3.y;
          if (prop === 'z') return r.t3.z;
          if (prop === 'vx') return r.vx;
          if (prop === 'vy') return r.vy;
          if (prop === 'vz') return r.vz;
          if (prop === 'speed') return Math.hypot(r.vx, r.vy, r.vz);
          if (prop === 'rotation' || prop === 'ry') return r.t3.ry;
          if (prop === 'scaleX') return r.t3.sx;
          if (prop === 'scaleY') return r.t3.sy;
          if (prop === 'scaleZ') return r.t3.sz;
          if (prop === 'opacity') return r.source.opacity !== undefined ? r.source.opacity : 1;
          if (prop === 'hp') return r.hp;
          if (prop === 'layer') return r.layer;
          return wObj[prop] !== undefined ? wObj[prop] : 0;
        },
        isInArea: function (wObj, areaRef) {
          var a = unwrapRuleObj3D(wObj);
          var area = resolveTarget3D(areaRef, null, null);
          if (!a || !area || !a.visible) return false;
          var hx = Math.max(1, Math.abs(area.t3.sx || 2) * 0.6), hy = Math.max(1, Math.abs(area.t3.sy || 2) * 0.6), hz = Math.max(1, Math.abs(area.t3.sz || 2) * 0.6);
          return Math.abs(a.t3.x - area.t3.x) <= hx && Math.abs(a.t3.y - area.t3.y) <= hy && Math.abs(a.t3.z - area.t3.z) <= hz;
        },
        areTouching: function (wA, wB) {
          var a = unwrapRuleObj3D(wA), b = unwrapRuleObj3D(wB);
          if (!a || !b || !activeSim) return false;
          var key = [a.id, b.id].sort().join('|');
          return activeSim.prevCollisions.has(key);
        },
        isOnScreen: function (wObj) {
          var o = unwrapRuleObj3D(wObj);
          if (!o || !o.visible) return false;
          var v = new THREE.Vector3(o.t3.x, o.t3.y, o.t3.z).project(camera);
          return v.z >= -1 && v.z <= 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
        },
        hasLineOfSight: function (wA, wB) {
          var a = unwrapRuleObj3D(wA), b = unwrapRuleObj3D(wB);
          if (!a || !b) return false;
          var dx = b.t3.x - a.t3.x, dy = b.t3.y - a.t3.y, dz = b.t3.z - a.t3.z;
          var dist = Math.hypot(dx, dy, dz);
          if (dist < 0.05) return true;
          var hit = makeScriptApi3D(FIXED_DT).world.raycast(a.t3.x, a.t3.y + 0.6, a.t3.z, dx, dy, dz, dist);
          return !hit.hit || hit.objectId === b.id || hit.distance >= dist - 0.5;
        },
        distanceBetween: function (wA, wB) {
          var a = unwrapRuleObj3D(wA), b = unwrapRuleObj3D(wB);
          if (!a || !b) return Infinity;
          return Math.hypot(a.t3.x - b.t3.x, a.t3.y - b.t3.y, a.t3.z - b.t3.z);
        },
        isKeyHeld: function (k) { return heldKeys.has(k); },
        getPointer: function () { return pointerPos3D; },
        isPaused: function () { return isPaused3D(); },
        getSceneName: function () { return currentScene ? currentScene.name : ''; },
        getSceneId: function () { return currentScene ? currentScene.id : ''; },
        damageObject: function (objId, dmg) {
          var ob = objs.find(function (x) { return x.id === objId; });
          if (ob && ob.invulnTimer <= 0) {
            ob.hp = Math.max(0, (ob.hp !== undefined ? ob.hp : 100) - Number(dmg || 0));
            if (ob.hp <= 0) rulesStore3D.eventQueue.push({ event: 'health.zero', owner: wrapRuleObj3D(ob) });
          }
        },
        callSubroutine: function (subRef, ctx, callParams) {
          var targetMech = (currentScene.mechanics || []).find(function (m) {
            return m.trigger && m.trigger.event === 'rule.subroutine' && (m.id === subRef || m.name === subRef || m.trigger.eventName === subRef);
          });
          if (targetMech) nxExecuteMechanicWithBranches(targetMech, make3DRulesAdapter(), ctx, callParams);
        },
        executeAction: function (act, ctx) {
          executeAction3D(act, ctx ? ctx.owner : null, ctx ? ctx.other : null);
        }
      };
    }

    function executeActionList3D(actions, mechId, owner, other) {
      nxExecuteActionList(actions || [], mechId || 'm', make3DRulesAdapter(), {
        owner: wrapRuleObj3D(unwrapRuleObj3D(owner)),
        other: wrapRuleObj3D(unwrapRuleObj3D(other))
      });
    }

    function runMechanics3D(event, owner, other, extra) {
      var mechs = (currentScene.mechanics || []).slice().sort(function (a, b) { return (b.priority || 0) - (a.priority || 0); });
      var ownRaw = unwrapRuleObj3D(owner), othRaw = unwrapRuleObj3D(other);
      var ctx = { owner: wrapRuleObj3D(ownRaw), other: wrapRuleObj3D(othRaw), extra: extra };
      var adapter = make3DRulesAdapter();
      for (var i = 0; i < mechs.length; i++) {
        var m = mechs[i];
        if (!m.trigger || !nxEventMatches(m.trigger.event, event)) continue;
        if (m.trigger.sourceObjectId && ownRaw && m.trigger.sourceObjectId !== ownRaw.id) continue;
        if (m.trigger.target && othRaw) {
          var tgt = m.trigger.target;
          if (!(othRaw.id === tgt || othRaw.name === tgt || (othRaw.tags && othRaw.tags.indexOf(tgt) >= 0) || othRaw.layer === tgt)) continue;
        } else if (m.trigger.target && event.indexOf('collision.') === 0) continue;
        if (m.trigger.key && extra && extra.key && m.trigger.key !== extra.key) continue;
        if (m.trigger.eventName && extra && extra.eventName && m.trigger.eventName !== extra.eventName) continue;
        if (m.trigger.variable && extra && extra.variable && m.trigger.variable !== extra.variable) continue;
        if (m.trigger.intervalSec && m.trigger.event === 'timer.elapsed') {
          var accKey = m.id + ':t';
          var acc = (rulesStore3D.ruleIntervalAccumulators.get(accKey) || 0) + (extra && extra.dt ? extra.dt : FIXED_DT);
          var lim = Math.max(0.05, Number(m.trigger.intervalSec || 1));
          if (acc < lim) { rulesStore3D.ruleIntervalAccumulators.set(accKey, acc); continue; }
          rulesStore3D.ruleIntervalAccumulators.set(accKey, acc - lim);
        }
        nxExecuteMechanicWithBranches(m, adapter, ctx);
      }
    }

    if (window.NexusPortal && window.NexusPortal.loadingProgress) window.NexusPortal.loadingProgress(65);
    loadScene3D(currentScene.id);
    if (window.NexusPortal) {
      if (window.NexusPortal.loadingProgress) window.NexusPortal.loadingProgress(95);
      await window.NexusPortal.loadingFinished();
      window.NexusPortal.gameplayStart();
    }

    var lastT = performance.now();
    var adaptiveFrames3D = 0, adaptiveElapsed3D = 0, lowFpsStreak3D = 0, highFpsStreak3D = 0;
    function frame(now) {
      if (software) {
        setTimeout(function () { requestAnimationFrame(frame); }, 42);
      } else {
        requestAnimationFrame(frame);
      }
      var dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      if (!software && activeSim && !isPaused3D()) {
        adaptiveFrames3D++;
        adaptiveElapsed3D += dt;
        if (adaptiveElapsed3D >= 0.5) {
          var curFps3D = adaptiveFrames3D / adaptiveElapsed3D;
          adaptiveFrames3D = 0;
          adaptiveElapsed3D = 0;
          var perfMode3D = (currentScene && (currentScene.performanceProfile || (currentScene.renderQuality && currentScene.renderQuality.performanceMode))) || 'balanced_60';
          if (perfMode3D === 'balanced_60' || perfMode3D === 'balanced_60fps' || activeSim.hasAdaptiveQuality) {
            var maxSceneDpr = Math.min(window.devicePixelRatio || 1, getMaxDpr3D(currentScene));
            if (curFps3D < 48) {
              highFpsStreak3D = 0;
              lowFpsStreak3D++;
              if (lowFpsStreak3D >= 4 && currentActiveDpr3D > 1.0) {
                currentActiveDpr3D = Math.max(1.0, Number((currentActiveDpr3D - 0.25).toFixed(2)));
                lowFpsStreak3D = 0;
              }
            } else if (curFps3D >= 58) {
              lowFpsStreak3D = 0;
              highFpsStreak3D++;
              if (highFpsStreak3D >= 12 && currentActiveDpr3D < maxSceneDpr) {
                currentActiveDpr3D = Math.min(maxSceneDpr, Number((currentActiveDpr3D + 0.25).toFixed(2)));
                highFpsStreak3D = 0;
              }
            } else {
              lowFpsStreak3D = Math.max(0, lowFpsStreak3D - 1);
              highFpsStreak3D = Math.max(0, highFpsStreak3D - 1);
            }
          }
        }
      }
      if (Math.abs(currentActiveDpr3D - lastBufDpr3D) >= 0.05) {
        lastBufDpr3D = currentActiveDpr3D;
        webgl.setPixelRatio(currentActiveDpr3D);
      }
      if (!isPaused3D() && activeSim) {
        var scaledFrameDt = dt * Math.max(0.05, rulesStore3D.timeScale || 1);
        activeSim.elapsedTime += scaledFrameDt;
        nxStepRulesMaintenance(rulesStore3D, make3DRulesAdapter(), scaledFrameDt);
        if (activeDialogue3D && !activeDialogue3D.finishedTyping) {
          activeDialogue3D.revealedChars = Math.min(activeDialogue3D.fullText.length, activeDialogue3D.revealedChars + activeDialogue3D.typewriterSpeed * dt);
          if (activeDialogue3D.revealedChars >= activeDialogue3D.fullText.length) activeDialogue3D.finishedTyping = true;
          renderDialogueOverlay3D();
        }
        for (var tiT = (activeSim.activeToasts || []).length - 1; tiT >= 0; tiT--) {
          activeSim.activeToasts[tiT].remaining -= dt;
          if (activeSim.activeToasts[tiT].remaining <= 0) activeSim.activeToasts.splice(tiT, 1);
        }
        var objs = activeSim.objects;
        var apiInit = makeScriptApi3D(dt);
        (currentScene.scriptIds || []).forEach(function (sid) {
          var sKey = 'scene:' + currentScene.id + ':' + sid;
          if (!activeSim.startedScriptBindings.has(sKey)) {
            activeSim.startedScriptBindings.add(sKey);
            var se = compiledScripts.get(sid);
            if (se && se.hooks && typeof se.hooks.onStart === 'function') {
              try { se.hooks.onStart(makeSceneScriptHandle3D(sid, Object.assign({}, se.hooks.params || {})), apiInit); } catch (err) { logScriptError3D('onStart:' + sKey, se.name, err); }
            }
          }
        });
        objs.forEach(function (so) {
          if (!isWorldVisible3D(so, objs)) return;
          (so.source.scriptBindings || []).forEach(function (b) {
            if (!b.enabled) return;
            var bKey = 'obj:' + so.id + ':' + b.id;
            if (!activeSim.startedScriptBindings.has(bKey)) {
              activeSim.startedScriptBindings.add(bKey);
              var sc = compiledScripts.get(b.scriptId);
              if (sc && sc.hooks && typeof sc.hooks.onStart === 'function') {
                var mPrm = Object.assign({}, sc.hooks.params || {}, b.params || {});
                try { sc.hooks.onStart(makeScriptHandle3D(so, mPrm), apiInit); } catch (err) { logScriptError3D('onStart:' + bKey, sc.name, err); }
              }
            }
          });
        });
        if (!activeSim.started) {
          activeSim.started = true;
          runMechanics3D('scene.start');
          runMechanics3D('scene.loaded');
        }
        objs.forEach(function (kfO) {
          if (!isWorldVisible3D(kfO, objs) || !kfO.source.tweens || kfO.source.tweens.length === 0) return;
          kfO.source.tweens.forEach(function (tr) {
            var sk = kfO.id + ':' + tr.id;
            var ts = activeSim.tweenStates3D.get(sk);
            if (!ts) { ts = { elapsed: 0, playing: Boolean(tr.autoPlay) }; activeSim.tweenStates3D.set(sk, ts); }
            if (!ts.playing) return;
            ts.elapsed += dt;
            var delay = Math.max(0, tr.delay || 0);
            if (ts.elapsed < delay) return;
            var kfs = tr.keyframes;
            var dur = Math.max(0.05, tr.duration || (kfs && kfs.length > 0 ? kfs[kfs.length - 1].time : 0.5));
            var prog = (ts.elapsed - delay) / dur;
            if (tr.pingPong) {
              var cyc = Math.floor(prog), frac = prog - cyc;
              if (!tr.loop && cyc >= 2) { prog = 0; ts.playing = false; }
              else prog = cyc % 2 === 1 ? 1 - frac : frac;
            } else if (tr.loop) {
              prog = prog % 1;
            } else if (prog >= 1) {
              prog = 1; ts.playing = false;
            }
            var val = (kfs && kfs.length >= 2)
              ? evalKeyframeCurve3D(kfs, prog * dur, tr.from)
              : (tr.from + (tr.to - tr.from) * evalEasing3D(tr.easing, prog));
            if (tr.property === 'x' || tr.property === 'y' || tr.property === 'z' || tr.property === 'rx' || tr.property === 'ry' || tr.property === 'rz') kfO.t3[tr.property] = val;
            else if (tr.property === 'rotation') kfO.t3.ry = val;
            else if (tr.property === 'scaleX') kfO.t3.sx = val;
            else if (tr.property === 'scaleY') kfO.t3.sy = val;
            else if (tr.property === 'scaleZ') kfO.t3.sz = val;
            else if (tr.property === 'opacity') kfO.source.opacity = Math.max(0, Math.min(1, val));
            else if (tr.property === 'fov' && kfO.source.camera3d) kfO.source.camera3d.fov = Math.max(20, Math.min(120, val));
            trimeshCache.delete(kfO.id);
          });
        });

        activeSim.activeSeqCameraPose = null;
        activeSim.activeSeqShake = { x: 0, y: 0, z: 0 };
        if (currentScene.sequences && currentScene.sequences.length > 0) {
          currentScene.sequences.forEach(function (seq) {
            var ps = activeSim.sequenceStates3D.get(seq.id);
            if (!ps) { ps = { elapsed: 0, playing: Boolean(seq.autoPlay), lastEvalTime: 0 }; activeSim.sequenceStates3D.set(seq.id, ps); }
            if (!ps.playing) return;
            ps.elapsed += dt;
            var durS = Math.max(0.1, seq.duration || 4);
            var tSec = ps.elapsed;
            if (seq.pingPong) {
              var cycS = Math.floor(ps.elapsed / durS), frS = ps.elapsed - cycS * durS;
              if (!seq.loop && cycS >= 2) { tSec = 0; ps.playing = false; }
              else tSec = cycS % 2 === 1 ? durS - frS : frS;
            } else if (seq.loop) { tSec = ps.elapsed % durS; }
            else if (ps.elapsed >= durS) { tSec = durS; ps.playing = false; }
            (seq.tracks || []).forEach(function (tr) {
              if (!tr.enabled || tr.muted) return;
              if (tr.kind === 'transform' && tr.targetObjectId && tr.property && tr.keyframes && tr.keyframes.length > 0) {
                var tgtO = objs.find(function (x) { return x.id === tr.targetObjectId; });
                if (!tgtO) return;
                var valS = evalKeyframeCurve3D(tr.keyframes, tSec, 0);
                if (tr.property === 'x' || tr.property === 'y' || tr.property === 'z' || tr.property === 'rx' || tr.property === 'ry' || tr.property === 'rz') tgtO.t3[tr.property] = valS;
                else if (tr.property === 'rotation') tgtO.t3.ry = valS;
                else if (tr.property === 'scaleX') tgtO.t3.sx = valS;
                else if (tr.property === 'scaleY') tgtO.t3.sy = valS;
                else if (tr.property === 'scaleZ') tgtO.t3.sz = valS;
                else if (tr.property === 'opacity') tgtO.source.opacity = Math.max(0, Math.min(1, valS));
                else if (tr.property === 'fov' && tgtO.source.camera3d) tgtO.source.camera3d.fov = Math.max(20, Math.min(120, valS));
                trimeshCache.delete(tgtO.id);
              } else if (tr.kind === 'camera_carousel' && tr.carousel) {
                var progC = (tr.keyframes && tr.keyframes.length >= 2) ? Math.max(0, Math.min(1, evalKeyframeCurve3D(tr.keyframes, tSec, tSec / durS))) : Math.max(0, Math.min(1, tSec / durS));
                var pvO = tr.carousel.pivotObjectId ? objs.find(function (x) { return x.id === tr.carousel.pivotObjectId; }) : null;
                var pvW = pvO ? getWorldT3(pvO, objs) : { x: tr.carousel.pivotX, y: tr.carousel.pivotY, z: tr.carousel.pivotZ };
                var angC = (tr.carousel.startAngleDeg + tr.carousel.sweepDeg * progC) * DEG2RAD;
                var tiltC = (tr.carousel.tiltDeg || 0) * DEG2RAD;
                var rC = Math.max(0.5, tr.carousel.radius);
                activeSim.activeSeqCameraPose = {
                  posX: pvW.x + Math.sin(angC) * rC,
                  posY: pvW.y + tr.carousel.height + Math.sin(angC) * Math.sin(tiltC) * rC * 0.35,
                  posZ: pvW.z + Math.cos(angC) * rC,
                  lookAtX: pvW.x, lookAtY: pvW.y + 0.6, lookAtZ: pvW.z,
                  fov: tr.carousel.fov
                };
              } else if (tr.kind === 'camera_rail' && tr.rail) {
                var progR = (tr.keyframes && tr.keyframes.length >= 2) ? Math.max(0, Math.min(1, evalKeyframeCurve3D(tr.keyframes, tSec, tSec / durS))) : Math.max(0, Math.min(1, tSec / durS));
                var rxP = 0, ryP = 4, rzP = 10, txR = 0, tyR = 0, tzR = -1, ptLook = null, ptFov = tr.rail.fov;
                var spL = tr.rail.splineId && currentScene.splines3d ? currentScene.splines3d.find(function (s) { return s.id === tr.rail.splineId; }) : null;
                var srcPts = spL && spL.points.length >= 2 ? spL.points.map(function (p) { return { x: p.x, y: p.y + 1.8, z: p.z }; }) : (tr.rail.points || []);
                if (srcPts.length >= 1) {
                  var segC = tr.rail.closed ? srcPts.length : Math.max(1, srcPts.length - 1);
                  var scR = progR * segC;
                  var segI = Math.min(segC - 1, Math.floor(scR));
                  var locT = scR - segI;
                  var gpR = function (idx) { return tr.rail.closed ? srcPts[((idx % srcPts.length) + srcPts.length) % srcPts.length] : srcPts[Math.max(0, Math.min(srcPts.length - 1, idx))]; };
                  var p0 = gpR(segI - 1), p1 = gpR(segI), p2 = gpR(segI + 1), p3 = gpR(segI + 2);
                  rxP = catmull1D3(p0.x, p1.x, p2.x, p3.x, locT);
                  ryP = catmull1D3(p0.y, p1.y, p2.y, p3.y, locT);
                  rzP = catmull1D3(p0.z, p1.z, p2.z, p3.z, locT);
                  var nt = Math.min(1, locT + 0.02);
                  var nx = catmull1D3(p0.x, p1.x, p2.x, p3.x, nt) - rxP, ny = catmull1D3(p0.y, p1.y, p2.y, p3.y, nt) - ryP, nz = catmull1D3(p0.z, p1.z, p2.z, p3.z, nt) - rzP;
                  var ln = Math.max(0.0001, Math.hypot(nx, ny, nz));
                  txR = nx / ln; tyR = ny / ln; tzR = nz / ln;
                  if (p1.fov !== undefined) ptFov = p1.fov;
                  if (p1.lookAtX !== undefined && p2.lookAtX !== undefined) {
                    ptLook = { x: p1.lookAtX + (p2.lookAtX - p1.lookAtX) * locT, y: p1.lookAtY + (p2.lookAtY - p1.lookAtY) * locT, z: p1.lookAtZ + (p2.lookAtZ - p1.lookAtZ) * locT };
                  }
                }
                var laObj = tr.rail.lookAtObjectId ? objs.find(function (x) { return x.id === tr.rail.lookAtObjectId; }) : null;
                var laW = laObj ? getWorldT3(laObj, objs) : null;
                var lx = laW ? laW.x : (ptLook && !tr.rail.followTangent ? ptLook.x : rxP + txR * 8);
                var ly = laW ? laW.y + (tr.rail.lookAtOffsetY !== undefined ? tr.rail.lookAtOffsetY : 0.6) : (ptLook && !tr.rail.followTangent ? ptLook.y : ryP + tyR * 8);
                var lz = laW ? laW.z : (ptLook && !tr.rail.followTangent ? ptLook.z : rzP + tzR * 8);
                if (tr.rail.driveTargetObjectId) {
                  var dObj = objs.find(function (x) { return x.id === tr.rail.driveTargetObjectId; });
                  if (dObj) { dObj.t3.x = rxP; dObj.t3.y = ryP; dObj.t3.z = rzP; dObj.t3.ry = (Math.atan2(lx - rxP, lz - rzP) * 180) / Math.PI; }
                } else {
                  activeSim.activeSeqCameraPose = { posX: rxP, posY: ryP, posZ: rzP, lookAtX: lx, lookAtY: ly, lookAtZ: lz, fov: ptFov };
                }
              } else if (tr.kind === 'camera_cut' && tr.cuts) {
                var clipC = tr.cuts.find(function (c) { return tSec >= c.startTime && tSec <= c.endTime; });
                if (clipC && clipC.cameraObjectId) {
                  activeSim.cameraState.activeCameraId = clipC.cameraObjectId;
                  if (clipC.fovOverride !== undefined) activeSim.cameraState.fov = Math.max(20, Math.min(120, clipC.fovOverride));
                }
              } else if (tr.kind === 'camera_shake') {
                var ampS = (tr.keyframes && tr.keyframes.length > 0) ? evalKeyframeCurve3D(tr.keyframes, tSec, 0) : 0.25;
                var frqS = Math.max(1, tr.shakeFrequency || 14);
                activeSim.activeSeqShake.x += Math.sin(tSec * frqS * 1.73) * ampS;
                activeSim.activeSeqShake.y += Math.cos(tSec * frqS * 2.11) * ampS * 0.75;
                activeSim.activeSeqShake.z += Math.sin(tSec * frqS * 1.37 + 1.2) * ampS * 0.5;
              } else if (tr.kind === 'vfx_burst' && tr.targetObjectId && tr.keyframes) {
                var vTgt = objs.find(function (x) { return x.id === tr.targetObjectId; });
                if (vTgt && vTgt.source.particleEmitter) {
                  var vw = getWorldT3(vTgt, objs);
                  tr.keyframes.forEach(function (kf) {
                    var crossed = ps.lastEvalTime <= tSec ? (kf.time > ps.lastEvalTime && kf.time <= tSec) : (kf.time <= tSec);
                    if (crossed) burstParticles3D(vw.x, vw.y, vw.z, Math.max(1, Math.round(kf.value || tr.burstCount || 24)), vTgt.source.particleEmitter);
                  });
                }
              }
            });
            ps.lastEvalTime = tSec;
          });
        }
        for (var ti = activeSim.scriptTweens.length - 1; ti >= 0; ti--) {
          var tw = activeSim.scriptTweens[ti];
          var twObj = objs.find(function (x) { return x.id === tw.targetId; });
          if (!twObj) { activeSim.scriptTweens.splice(ti, 1); continue; }
          if (!isWorldVisible3D(twObj, objs)) continue;
          tw.elapsed += dt;
          var tp = Math.min(1, tw.elapsed / Math.max(0.01, tw.duration));
          var te = 1 - Math.pow(1 - tp, 2);
          Object.keys(tw.to).forEach(function (k) {
            var fv = tw.from[k] !== undefined ? tw.from[k] : 0;
            var val = fv + (tw.to[k] - fv) * te;
            if (k === 'x' || k === 'y' || k === 'z' || k === 'rx' || k === 'ry' || k === 'rz') twObj.t3[k] = val;
            else if (k === 'rotation') twObj.t3.ry = val;
            else if (k === 'scaleX') twObj.t3.sx = val;
            else if (k === 'scaleY') twObj.t3.sy = val;
            else if (k === 'scaleZ') twObj.t3.sz = val;
            else if (k === 'opacity') twObj.source.opacity = val;
            else if (k === 'fov') {
              if (twObj.source.camera3d) twObj.source.camera3d.fov = Math.max(20, Math.min(120, val));
              else activeSim.cameraState.fov = Math.max(20, Math.min(120, val));
            }
          });
          trimeshCache.delete(twObj.id);
          if (tp >= 1) activeSim.scriptTweens.splice(ti, 1);
        }

        var gp = null;
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
          var pads = navigator.getGamepads();
          for (var gi = 0; pads && gi < pads.length; gi++) { if (pads[gi] && pads[gi].connected) { gp = pads[gi]; break; } }
        }
        var gpX = gp ? (Math.abs(gp.axes[0] || 0) > 0.18 ? gp.axes[0] : 0) : 0;
        var gpY = gp ? (Math.abs(gp.axes[1] || 0) > 0.18 ? gp.axes[1] : 0) : 0;
        var moveAxisX = Math.abs(touchAxis.x) > 0.05 ? touchAxis.x : gpX;
        var moveAxisY = Math.abs(touchAxis.y) > 0.05 ? touchAxis.y : gpY;
        var jumpPressed = justPressed.has('Space') || (touchBtns.jump && !prevTouchJump) || Boolean(gp && gp.buttons[0] && gp.buttons[0].pressed && !prevTouchJump);
        prevTouchJump = touchBtns.jump || Boolean(gp && gp.buttons[0] && gp.buttons[0].pressed);

        var ltCur = currentScene.lighting || {};
        var sunOv = activeSim.sunOverride || {};
        if (ltCur.dayNightEnabled || sunOv.timeOfDay !== undefined) {
          if (sunOv.timeOfDay !== undefined) activeSim.dayClock = sunOv.timeOfDay;
          else activeSim.dayClock = (activeSim.dayClock + dt * (ltCur.dayCycleSpeed !== undefined ? ltCur.dayCycleSpeed : 0.04)) % 24;
          var dn = computeDayNightLighting(ltCur, activeSim.dayClock);
          if (skyRef) {
            skyRef.mesh.visible = !ltCur.skyDomeAssetId;
            skyRef.uniforms.uZenith.value.set(dn.zenithColor);
            skyRef.uniforms.uHorizon.value.set(dn.horizonColor);
            skyRef.uniforms.uSunDir.value.set(dn.sunDirection[0], dn.sunDirection[1], dn.sunDirection[2]);
            skyRef.uniforms.uDusk.value = dn.duskWeight;
          }
          if (sunLightRef) { sunLightRef.position.set(dn.sunPosition[0], dn.sunPosition[1], dn.sunPosition[2]); sunLightRef.color.set(sunOv.color || dn.sunColor); sunLightRef.intensity = sunOv.intensity !== undefined ? sunOv.intensity : dn.sunIntensity; }
          if (ambientLightRef) { ambientLightRef.color.set(dn.ambientColor); ambientLightRef.intensity = dn.ambientIntensity; }
          if (hemiLightRef) hemiLightRef.color.set(dn.zenithColor);
          if (threeScene.fog) threeScene.fog.color.set(dn.fogColor);
          if (!ltCur.skyDomeAssetId) {
            if (threeScene.background && threeScene.background.isColor) threeScene.background.set(dn.horizonColor);
            else threeScene.background = new THREE.Color(dn.horizonColor);
          }
        } else {
          if (skyRef && skyRef.mesh) skyRef.mesh.visible = false;
          if (sunLightRef && (sunOv.intensity !== undefined || sunOv.color !== undefined)) {
            if (sunOv.intensity !== undefined) sunLightRef.intensity = sunOv.intensity;
            if (sunOv.color !== undefined) sunLightRef.color.set(sunOv.color);
          }
        }
        if (skyRef) skyRef.uniforms.uTime.value = activeSim.elapsedTime;

        _rtObjIdSet.clear();
        _rtObjMapById.clear();
        for (var oi0 = 0; oi0 < objs.length; oi0++) {
          var o0 = objs[oi0];
          _rtObjIdSet.add(o0.id);
          _rtObjMapById.set(o0.id, o0);
        }
        var objIdSet = _rtObjIdSet;
        var objMapById3d = _rtObjMapById;
        function hasParentInScene3d(x) { return Boolean(x.source.parentId && x.source.parentId !== x.id && objIdSet.has(x.source.parentId)); }
        function hasDynamicBehavior3d(x) {
          var comps = x.source.components;
          if (comps) {
            for (var ci0 = 0; ci0 < comps.length; ci0++) {
              var c0 = comps[ci0];
              if (c0.enabled && (c0.type === 'player_3d' || c0.type === 'player_platformer' || c0.type === 'player_topdown' || c0.type === 'movement.platformer_pro' || c0.type === 'movement.topdown_8dir' || c0.type === 'chase_player' || c0.type === 'ai.enemy_chaser')) return true;
            }
          }
          return Boolean(x.source.aiAgent && x.source.aiAgent.enabled && x.source.aiAgent.mode !== 'idle');
        }
        var primaryPlayer3d = resolvePlayer3d(objs);
        if (activeStreamState3D) {
          var sAnchor = primaryPlayer3d ? primaryPlayer3d.t3 : { x: activeSim.cameraState.lookAtX, y: activeSim.cameraState.lookAtY, z: activeSim.cameraState.lookAtZ };
          stepStreamingContext3D(activeStreamState3D, objs, sAnchor, activeSim.cameraState, getCameraForwardXZ3D(activeSim.cameraState));
        }

        _rtDynBodies.length = 0;
        _rtDynIdSet.clear();
        var anyAiActor3d = false;
        for (var dbi = 0; dbi < objs.length; dbi++) {
          var oDb = objs[dbi];
          if (!isWorldVisible3D(oDb, objMapById3d)) continue;
          if (oDb.source.aiAgent && oDb.source.aiAgent.enabled && oDb.source.aiAgent.mode !== 'idle') anyAiActor3d = true;
          else if (oDb.source.components) {
            for (var aci = 0; aci < oDb.source.components.length; aci++) {
              var acc = oDb.source.components[aci];
              if (acc.enabled && (acc.type === 'chase_player' || acc.type === 'ai.enemy_chaser')) { anyAiActor3d = true; break; }
            }
          }
          if (hasParentInScene3d(oDb)) continue;
          if (activeStreamState3D) {
            var actB = activeStreamState3D.objectActivity.get(oDb.id) || 'near';
            if (actB === 'far' || actB === 'unloaded') continue;
          }
          if (activeSim.mountedActorId === oDb.id && activeSim.mountedVehicleId) continue;
          if (oDb.type !== 'mesh_3d' && oDb.type !== 'container') continue;
          if (oDb.type === 'mesh_3d' && oDb.source.mesh3d && (oDb.source.mesh3d.shape === 'terrain' || oDb.source.mesh3d.shape === 'water' || oDb.source.mesh3d.shape === 'grass_field')) continue;
          var isDynB = Boolean((oDb.source.vehicle && oDb.source.vehicle.enabled) || (oDb.source.physics3d && oDb.source.physics3d.enabled && oDb.source.physics3d.bodyType === 'dynamic'));
          if (!isDynB && (!oDb.source.physics3d || oDb.source.physics3d.bodyType !== 'kinematic')) isDynB = hasDynamicBehavior3d(oDb);
          if (isDynB) {
            _rtDynBodies.push(oDb);
            _rtDynIdSet.add(oDb.id);
          }
        }
        var dynamicBodies = _rtDynBodies;
        var dynamicIdSet = _rtDynIdSet;
        function isDescendantOfDynamic3d(x) {
          var pid = x.source && x.source.parentId;
          if (!pid) return false;
          var guard = 0;
          _rtDescSeenSet.clear();
          _rtDescSeenSet.add(x.id);
          while (pid && !_rtDescSeenSet.has(pid) && guard < 12) {
            if (dynamicIdSet.has(pid)) return true;
            _rtDescSeenSet.add(pid);
            var pObj = objMapById3d.get(pid);
            pid = pObj && pObj.source ? pObj.source.parentId : null;
            guard++;
          }
          return false;
        }
        _rtStaticSolids.length = 0;
        _rtTreeTrunks.length = 0;
        for (var ssi = 0; ssi < objs.length; ssi++) {
          var oSs = objs[ssi];
          if (!isWorldVisible3D(oSs, objMapById3d)) continue;
          if (oSs.type === 'mesh_3d' && oSs.source.mesh3d && oSs.source.mesh3d.shape === 'grass_field') {
            if (oSs.source.mesh3d.foliageConfig) {
              var tfTrunks = extractTreeTrunkColliders(oSs.source.mesh3d.foliageConfig, getWorldT3(oSs, objs));
              for (var ttk = 0; ttk < tfTrunks.length; ttk++) _rtTreeTrunks.push(tfTrunks[ttk]);
            }
            continue;
          }
          if (activeStreamState3D && activeStreamState3D.objectActivity.get(oSs.id) === 'unloaded') continue;
          if (dynamicIdSet.has(oSs.id) || isDescendantOfDynamic3d(oSs)) continue;
          if (activeSim.mountedActorId === oSs.id && activeSim.mountedVehicleId) continue;
          if (oSs.type !== 'mesh_3d') continue;
          if (oSs.source.physics3d && (oSs.source.physics3d.enabled === false || oSs.source.physics3d.bodyType === 'dynamic')) continue;
          _rtStaticSolids.push(oSs);
        }
        var staticSolids = _rtStaticSolids;
        var treeTrunkColliders3D = _rtTreeTrunks;

        _rtAiObsBoxes.length = 0;
        var aiObsBoxes3D = _rtAiObsBoxes;
        if (anyAiActor3d) {
          for (var aoi = 0; aoi < staticSolids.length; aoi++) {
            var sAo = staticSolids[aoi];
            var shpAo = sAo.source.mesh3d && sAo.source.mesh3d.shape;
            if (shpAo === 'plane' || shpAo === 'terrain' || shpAo === 'water' || (sAo.source.physics3d && sAo.source.physics3d.isTrigger)) continue;
            var whAo = getWorldT3AndHe(sAo, objs);
            aiObsBoxes3D.push({ id: sAo.id, minX: whAo.w.x - whAo.hx, maxX: whAo.w.x + whAo.hx, minY: whAo.w.y - whAo.hy, maxY: whAo.w.y + whAo.hy, minZ: whAo.w.z - whAo.hz, maxZ: whAo.w.z + whAo.hz });
          }
        }

        function hasAiLos3D(ax, ay, az, bx, by, bz, igSet) {
          var dxL = bx - ax, dyL = by - ay, dzL = bz - az;
          var distL = Math.hypot(dxL, dyL, dzL);
          var stepsL = Math.max(2, Math.ceil(distL / 0.6));
          for (var si = 1; si < stepsL; si++) {
            var tL = si / stepsL;
            var pxL = ax + dxL * tL, pyL = ay + dyL * tL, pzL = az + dzL * tL;
            for (var bi = 0; bi < aiObsBoxes3D.length; bi++) {
              var boxL = aiObsBoxes3D[bi];
              if (igSet.has(boxL.id)) continue;
              if (pxL >= boxL.minX && pxL <= boxL.maxX && pyL >= boxL.minY && pyL <= boxL.maxY && pzL >= boxL.minZ && pzL <= boxL.maxZ) return false;
            }
          }
          return true;
        }

        function probeAiCol3D(px, pz, footY, bodyH, radius, igId) {
          var highestMaxY = -Infinity, tallBlock = false, sillMaxY = -Infinity;
          for (var i = 0; i < aiObsBoxes3D.length; i++) {
            var bx = aiObsBoxes3D[i];
            if (bx.id === igId) continue;
            if (px + radius < bx.minX || px - radius > bx.maxX) continue;
            if (pz + radius < bx.minZ || pz - radius > bx.maxZ) continue;
            if (bx.maxY <= footY + 0.18 || bx.minY >= footY + bodyH) continue;
            highestMaxY = Math.max(highestMaxY, bx.maxY);
            if (bx.minY <= footY + 0.9 && bx.maxY - footY > 0.25) sillMaxY = Math.max(sillMaxY, bx.maxY);
          }
          if (highestMaxY <= footY + 0.22) return { blocked: false, canVault: false, tallWallBlocking: false };
          var clrNeed = Math.max(0.95, bodyH * 0.72);
          var sTop = sillMaxY > -Infinity ? sillMaxY : highestMaxY;
          var ceilOk = true;
          for (var j = 0; j < aiObsBoxes3D.length; j++) {
            var bx2 = aiObsBoxes3D[j];
            if (bx2.id === igId) continue;
            if (px + radius < bx2.minX || px - radius > bx2.maxX) continue;
            if (pz + radius < bx2.minZ || pz - radius > bx2.maxZ) continue;
            if (bx2.maxY > sTop + 0.05 && bx2.minY < sTop + clrNeed) { ceilOk = false; tallBlock = true; break; }
          }
          var canV = sillMaxY > -Infinity && ceilOk;
          return { blocked: true, canVault: canV, vaultHeight: canV ? sTop - footY : Infinity, tallWallBlocking: tallBlock || !canV };
        }

        function steerSmartEnemyRt3D(o, tgtO, opts, stepDt) {
          var myW = getWorldT3(o, objs), tgW = getWorldT3(tgtO, objs);
          var myH = getWorldT3AndHe(o, objs);
          var footY = myW.y - myH.hy;
          var bodyH = Math.max(1.2, myH.hy * 2);
          var bodyRad = Math.max(0.32, Math.min(0.8, Math.max(myH.hx, myH.hz) * 0.85));
          var dxE = tgW.x - myW.x, dzE = tgW.z - myW.z, distE = Math.hypot(dxE, dzE);
          var hpR = (o.maxHp || 100) > 0 ? o.hp / (o.maxHp || 100) : 1;
          var tHpR = (tgtO.maxHp || 100) > 0 ? tgtO.hp / (tgtO.maxHp || 100) : 1;
          var isFlee = hpR <= opts.fleeHealthRatio;
          var isIns = !isFlee && tHpR <= opts.insistDamageRatio;
          var range = Math.max(opts.detectRadius, opts.visionRange);
          var fwdR = (o.t3.ry || 0) * DEG2RAD;
          var fwdX = Math.sin(fwdR), fwdZ = Math.cos(fwdR);
          var invD = distE > 0.001 ? 1 / distE : 1;
          var dot = (dxE * invD) * fwdX + (dzE * invD) * fwdZ;
          var cosHalf = Math.cos(((Math.min(360, opts.visionFovDeg) * 0.5) * DEG2RAD));
          var inCone = opts.visionFovDeg >= 359 || dot >= cosHalf || distE <= 3.2;
          var ig = new Set([o.id, tgtO.id]);
          var clrLos = !opts.requireLineOfSight || hasAiLos3D(myW.x, myW.y + 0.5, myW.z, tgW.x, tgW.y + 0.5, tgW.z, ig);
          var sees = distE <= range && inCone && clrLos;
          if (sees) { o.alertTimer = 4.5; o.lastKnownTarget = { x: tgW.x, y: tgW.y, z: tgW.z }; }
          var alerted = sees || (o.alertTimer || 0) > 0 || isFlee;
          if (!alerted || distE > range * 1.35) {
            o.vx *= Math.max(0, 1 - 10 * stepDt); o.vz *= Math.max(0, 1 - 10 * stepDt);
            return { active: false, fleeing: false, distToTarget: distE };
          }
          var effStop = isIns ? Math.max(0.45, opts.stopDist * 0.7) : opts.stopDist;
          var effSpd = isFlee ? opts.baseSpeed * 1.14 : isIns ? opts.baseSpeed * 1.28 : opts.baseSpeed;
          if (!isFlee && sees && distE <= effStop) {
            o.vx *= Math.max(0, 1 - 12 * stepDt); o.vz *= Math.max(0, 1 - 12 * stepDt);
            return { active: true, fleeing: false, distToTarget: distE };
          }
          var gx = isFlee ? myW.x - dxE : (sees || !o.lastKnownTarget ? tgW.x : o.lastKnownTarget.x);
          var gz = isFlee ? myW.z - dzE : (sees || !o.lastKnownTarget ? tgW.z : o.lastKnownTarget.z);
          if (!isFlee && currentScene.navMesh && !clrLos) {
            o.navTimer -= stepDt;
            if (o.navTimer <= 0 || !o.navPath.length) {
              o.navTimer = 0.3;
              o.navPath = findAStarPath(currentScene.navMesh, myW.x, myW.z, gx, gz);
            }
            while (o.navPath.length > 1 && Math.hypot(o.navPath[0].x - myW.x, o.navPath[0].z - myW.z) < 0.85) o.navPath.shift();
            if (o.navPath.length > 0) { gx = o.navPath[0].x; gz = o.navPath[0].z; }
          }
          var gdx = gx - myW.x, gdz = gz - myW.z, gd = Math.hypot(gdx, gdz) || 1;
          var mdx = gdx / gd, mdz = gdz / gd;
          var pN = probeAiCol3D(myW.x + mdx * 1.25, myW.z + mdz * 1.25, footY, bodyH, bodyRad, o.id);
          var pM = probeAiCol3D(myW.x + mdx * 2.25, myW.z + mdz * 2.25, footY, bodyH, bodyRad, o.id);
          var cVN = pN.canVault && pN.vaultHeight <= opts.maxJumpHeight;
          var cVM = pM.canVault && pM.vaultHeight <= opts.maxJumpHeight;
          if ((cVN || cVM) && !pN.tallWallBlocking && !pM.tallWallBlocking) {
            if (opts.canJumpObstacles && o.isGrounded) { o.vy = Math.max(o.vy, Math.min(11.5, 6.2 + opts.maxJumpHeight * 1.9)); o.isGrounded = false; }
          } else if (pN.blocked || pM.blocked) {
            var baseAng = Math.atan2(mdx, mdz);
            var offs = [-32, 32, -62, 62, -90, 90, -120, 120, -150, 150];
            var bScr = -Infinity, bxD = mdx, bzD = mdz;
            for (var oi = 0; oi < offs.length; oi++) {
              var ang = baseAng + offs[oi] * DEG2RAD, cxA = Math.sin(ang), czA = Math.cos(ang);
              var pr1 = probeAiCol3D(myW.x + cxA * 1.35, myW.z + czA * 1.35, footY, bodyH, bodyRad, o.id);
              var pr2 = probeAiCol3D(myW.x + cxA * 2.7, myW.z + czA * 2.7, footY, bodyH, bodyRad, o.id);
              var pr3 = probeAiCol3D(myW.x + cxA * 4.2, myW.z + czA * 4.2, footY, bodyH, bodyRad, o.id);
              if (!pr1.tallWallBlocking && !pr2.tallWallBlocking) {
                var vOk = opts.canJumpObstacles && ((pr1.canVault && pr1.vaultHeight <= opts.maxJumpHeight) || (pr2.canVault && pr2.vaultHeight <= opts.maxJumpHeight));
                var scr = Math.cos(offs[oi] * DEG2RAD) * 2.2 + (!pr3.tallWallBlocking ? 1.5 : 0.4) + (vOk && !pr1.blocked ? 0.8 : 0);
                if (scr > bScr) { bScr = scr; bxD = cxA; bzD = czA; }
              }
            }
            if (bScr > -Infinity) {
              mdx = bxD; mdz = bzD;
              var cPr = probeAiCol3D(myW.x + mdx * 1.35, myW.z + mdz * 1.35, footY, bodyH, bodyRad, o.id);
              if (opts.canJumpObstacles && o.isGrounded && cPr.canVault && cPr.vaultHeight <= opts.maxJumpHeight) {
                o.vy = Math.max(o.vy, Math.min(11.5, 6.2 + opts.maxJumpHeight * 1.9)); o.isGrounded = false;
              }
            }
          }
          o.vx = mdx * effSpd; o.vz = mdz * effSpd;
          o.t3.ry = lerpAngleDeg3D(o.t3.ry, Math.atan2(o.vx, o.vz) / DEG2RAD, Math.min(1, 10 * stepDt));
          return { active: true, fleeing: isFlee, distToTarget: distE };
        }

        var sim3dPacing = planFixedStepPacing3D(sim3dAccumulator, dt, FIXED_DT, 3, 0.055);
        sim3dAccumulator = sim3dPacing.nextAccumulator;
        var fixedStepCount = 0;
        for (var fixedIdx = 0; fixedIdx < sim3dPacing.steps; fixedIdx++) {
          fixedStepCount++;
          var stepDt = FIXED_DT;
          var jpStep = fixedStepCount === 1 ? justPressed : _rtEmptyKeySet;
          var jumpPressedStep = jpStep.has('Space') || (touchBtns.jump && !prevTouchJump) || Boolean(gp && gp.buttons[0] && gp.buttons[0].pressed && !prevTouchJump);
          if (fixedStepCount === 1) prevTouchJump = touchBtns.jump || Boolean(gp && gp.buttons[0] && gp.buttons[0].pressed);

          if (activeSim.pendingWaits && activeSim.pendingWaits.length > 0) {
            var nextWaits = [];
            for (var wi = 0; wi < activeSim.pendingWaits.length; wi++) {
              var pw = activeSim.pendingWaits[wi];
              pw.remainingSec -= stepDt;
              if (pw.remainingSec <= 0) {
                var wOwn = pw.ownerId ? objs.find(function (x) { return x.id === pw.ownerId; }) : undefined;
                var wOth = pw.otherId ? objs.find(function (x) { return x.id === pw.otherId; }) : undefined;
                executeActionList3D(pw.actions || [], pw.mechId, wOwn, wOth);
              } else { nextWaits.push(pw); }
            }
            activeSim.pendingWaits = nextWaits;
          }

          objs.forEach(function (o) {
            if (!isWorldVisible3D(o, objMapById3d)) return;
            if (o._prevHp !== undefined && o.hp < o._prevHp) o.alertTimer = Math.max(o.alertTimer || 0, 5.0);
            o._prevHp = o.hp;
            if (o.alertTimer > 0) o.alertTimer = Math.max(0, o.alertTimer - stepDt);
            if (o.invulnTimer > 0) o.invulnTimer = Math.max(0, o.invulnTimer - stepDt);
            if (o.dashTimer > 0) o.dashTimer = Math.max(0, o.dashTimer - stepDt);
            if (o.dashCooldownTimer > 0) o.dashCooldownTimer = Math.max(0, o.dashCooldownTimer - stepDt);
            if (o.type === 'light_3d' && o.source.light3d) {
              var flick = (o.source.components || []).find(function (c) { return c.enabled && c.type === 'lighting.flicker'; });
              if (flick) {
                var fSpd = Number(flick.config.speed !== undefined ? flick.config.speed : 8);
                var fAmt = Number(flick.config.amount !== undefined ? flick.config.amount : 0.25);
                if (o.source.light3d.__baseIntensity === undefined) o.source.light3d.__baseIntensity = o.source.light3d.intensity;
                var nextInt = Math.max(0.05, o.source.light3d.__baseIntensity * (1 + Math.sin(activeSim.elapsedTime * fSpd) * fAmt));
                o.source.light3d.intensity = nextInt;
                var lBind = lightBindings.get(o.id);
                if (lBind) lBind.intensity = nextInt;
              }
            }
            (o.source.components || []).forEach(function (c) {
              if (!c.enabled) return;
              if (c.type === 'player_3d' || c.type === 'player_platformer' || c.type === 'player_topdown' || c.type === 'movement.platformer_pro' || c.type === 'movement.topdown_8dir') {
                if (activeSim.mountedActorId === o.id && activeSim.mountedVehicleId) return;
                var rSpd = Number(c.config.speed !== undefined ? c.config.speed : (c.config.maxSpeed !== undefined ? c.config.maxSpeed : 7));
                var baseSpd = rSpd > 35 ? rSpd / 35 : rSpd;
                var spKey = String(c.config.sprintKey || 'ShiftLeft');
                var spMult = c.type === 'movement.topdown_8dir' && heldKeys.has(spKey) ? Number(c.config.sprintMultiplier || 1.6) : 1;
                var spd = baseSpd * spMult;
                var rJmp = Number(c.config.jumpForce !== undefined ? c.config.jumpForce : 10.5);
                var jmp = rJmp > 40 ? rJmp / 55 : rJmp;
                var maxJmps = Math.max(1, Math.round(Number(c.config.maxJumps || 1)));
                var mx = (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') ? 1 : 0) - (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') ? 1 : 0);
                var mz = (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') ? 1 : 0) - (heldKeys.has('KeyW') || heldKeys.has('ArrowUp') ? 1 : 0);
                if (mx === 0 && mz === 0 && (Math.abs(moveAxisX) > 0.05 || Math.abs(moveAxisY) > 0.05)) { mx = moveAxisX; mz = moveAxisY; }
                if (c.type === 'movement.platformer_pro' && c.config.dashEnabled && jpStep.has(String(c.config.dashKey || 'ShiftLeft')) && o.dashCooldownTimer <= 0) {
                  o.dashTimer = Number(c.config.dashDuration || 0.16);
                  o.dashCooldownTimer = Number(c.config.dashCooldown || 0.5);
                }
                var l = Math.hypot(mx, mz);
                if (o.dashTimer > 0) {
                  var rDash = Number(c.config.dashSpeed || 640);
                  var dSpd = rDash > 35 ? rDash / 35 : rDash;
                  var yRad = (o.t3.ry || 0) * DEG2RAD;
                  o.vx = Math.sin(yRad) * dSpd; o.vz = Math.cos(yRad) * dSpd;
                } else if (l > 0.02) {
                  var fwd = getCameraForwardXZ3D(activeSim.cameraState);
                  var right = getCameraRightXZ3D(activeSim.cameraState);
                  var mag = Math.min(1, l);
                  var nmx = mx / l, nmz = mz / l;
                  var wx = nmx * right.x - nmz * fwd.x;
                  var wz = nmx * right.z - nmz * fwd.z;
                  o.vx = wx * spd * mag; o.vz = wz * spd * mag;
                  if (c.config.rotateToMovement !== false) o.t3.ry = lerpAngleDeg3D(o.t3.ry, Math.atan2(wx, wz) / DEG2RAD, Math.min(1, 14 * stepDt));
                } else { o.vx *= Math.max(0, 1 - 12 * stepDt); o.vz *= Math.max(0, 1 - 12 * stepDt); }
                var inWaterNow = activeSim.inWaterObjects.has(o.id);
                if (o.isGrounded) { o.coyoteTimer = 0.12; o.jumpsUsed = 0; } else o.coyoteTimer = Math.max(0, o.coyoteTimer - stepDt);
                if (jumpPressedStep) o.jumpBufferTimer = 0.14; else o.jumpBufferTimer = Math.max(0, o.jumpBufferTimer - stepDt);
                if (inWaterNow && heldKeys.has('Space')) {
                  o.vy = Math.max(o.vy, Math.min(4.8, jmp * 0.42));
                }
                if (o.jumpBufferTimer > 0 && (o.coyoteTimer > 0 || inWaterNow || (maxJmps > 1 && o.jumpsUsed < maxJmps))) {
                  o.vy = inWaterNow ? Math.max(jmp * 0.85, 7.5) : jmp; o.isGrounded = false; o.coyoteTimer = 0; o.jumpBufferTimer = 0; o.jumpsUsed++; playSfx(String(c.config.jumpSoundAssetId || '') || 'jump', 0.8);
                }
              } else if (c.type === 'chase_player' || c.type === 'ai.enemy_chaser') {
                var chTgt = (c.config.targetObjectId ? objs.find(function (x) { return x.id === c.config.targetObjectId || x.name === c.config.targetObjectId; }) : null) || (primaryPlayer3d && primaryPlayer3d.id !== o.id ? primaryPlayer3d : null);
                if (chTgt && chTgt.visible) {
                  var rawCS = Number(c.config.speed !== undefined ? c.config.speed : 3.8);
                  var chSpd = rawCS > 25 ? rawCS / 35 : rawCS;
                  var rawCR = Number(c.config.detectRadius !== undefined ? c.config.detectRadius : 28);
                  var chRad = rawCR > 60 ? rawCR / 16 : rawCR;
                  var rawSt = Number(c.config.stopDistance !== undefined ? c.config.stopDistance : 1.1);
                  var chStop = rawSt > 10 ? rawSt / 25 : rawSt;
                  var aiC = o.source.aiAgent || {};
                  var rawConeRt = Number(c.config.visionFovDeg !== undefined ? c.config.visionFovDeg : (aiC.visionFovDeg !== undefined ? aiC.visionFovDeg : 360));
                  var useConeRt = c.config.requireVisionCone === true || (Boolean(aiC.enabled) && rawConeRt < 359);
                  var aiRes = steerSmartEnemyRt3D(o, chTgt, {
                    baseSpeed: chSpd,
                    detectRadius: chRad,
                    stopDist: chStop,
                    visionFovDeg: useConeRt ? Math.min(359, Math.max(10, Number(c.config.visionFovDeg !== undefined ? c.config.visionFovDeg : (aiC.visionFovDeg !== undefined ? aiC.visionFovDeg : 130)))) : 360,
                    visionRange: Number(c.config.visionRange !== undefined ? c.config.visionRange : (aiC.visionRange !== undefined ? aiC.visionRange : chRad)),
                    requireLineOfSight: c.config.requireLineOfSight === true || (Boolean(aiC.enabled) && aiC.requireLineOfSight !== false),
                    canJumpObstacles: c.config.canJumpObstacles !== false && aiC.canJumpObstacles !== false,
                    maxJumpHeight: Number(c.config.maxJumpHeight !== undefined ? c.config.maxJumpHeight : (aiC.maxJumpHeight !== undefined ? aiC.maxJumpHeight : 2.1)),
                    fleeHealthRatio: Number(c.config.fleeHealthRatio !== undefined ? c.config.fleeHealthRatio : (aiC.fleeHealthRatio !== undefined ? aiC.fleeHealthRatio : 0.28)),
                    insistDamageRatio: Number(c.config.insistDamageRatio !== undefined ? c.config.insistDamageRatio : (aiC.insistDamageRatio !== undefined ? aiC.insistDamageRatio : 0.45))
                  }, stepDt);
                  if (c.type === 'ai.enemy_chaser' && !aiRes.fleeing && aiRes.distToTarget <= chStop + 0.65) {
                    var cDmg = Number(c.config.contactDamage !== undefined ? c.config.contactDamage : 15);
                    if (cDmg > 0 && chTgt.invulnTimer <= 0) {
                      chTgt.invulnTimer = 0.85; chTgt.hp = Math.max(0, chTgt.hp - cDmg);
                      variables.set('salud', Math.max(0, Number(variables.get('salud') !== undefined ? variables.get('salud') : 100) - cDmg));
                      playSfx('hit', 0.75);
                      activeSim.queuedEvents.push('player_hit');
                    }
                  }
                }
              } else if (c.type === 'patrol') {
                var rPD = Number(c.config.distance !== undefined ? c.config.distance : 4);
                var patD = rPD > 25 ? rPD / 25 : rPD;
                var rPS = Number(c.config.speed !== undefined ? c.config.speed : 2.8);
                var patS = rPS > 25 ? rPS / 35 : rPS;
                var pAxis = String(c.config.axis || 'x').toLowerCase();
                o.patrolPhase += (patD > 0.05 ? patS / patD : 1) * stepDt;
                var pSign = Math.cos(o.patrolPhase), pOff = Math.sin(o.patrolPhase) * patD;
                if (pAxis === 'y' || pAxis === 'z') {
                  var dZ = o.originT3.z + pOff; o.vz = (dZ - o.t3.z) / Math.max(0.001, stepDt); o.t3.z = dZ; o.vx = 0; o.t3.ry = pSign >= 0 ? 0 : 180;
                } else {
                  var dX = o.originT3.x + pOff; o.vx = (dX - o.t3.x) / Math.max(0.001, stepDt); o.t3.x = dX; o.vz = 0; o.t3.ry = pSign >= 0 ? 90 : -90;
                }
              } else if (c.type === 'movement.path_waypoints') {
                var rawWps = String(c.config.waypoints || '0,0; 6,0; 6,6; 0,6').split(';').map(function (pt) {
                  var sp = pt.trim().split(',').map(Number);
                  if (!Number.isFinite(sp[0]) || !Number.isFinite(sp[1])) return null;
                  return { x: Math.abs(sp[0]) > 40 ? sp[0] / 25 : sp[0], z: Math.abs(sp[1]) > 40 ? sp[1] / 25 : sp[1] };
                }).filter(Boolean);
                if (rawWps.length > 0) {
                  var wIdx = Math.max(0, Math.min(rawWps.length - 1, o.waypointIndex));
                  var wpT = rawWps[wIdx];
                  var rWS = Number(c.config.speed !== undefined ? c.config.speed : 3.5);
                  var wpSpd = rWS > 25 ? rWS / 35 : rWS;
                  var wdx = wpT.x - o.t3.x, wdz = wpT.z - o.t3.z, wdist = Math.hypot(wdx, wdz);
                  if (wdist <= Math.max(0.15, wpSpd * stepDt * 1.5)) {
                    if (c.config.pingPong) {
                      if (o.waypointForward) { if (wIdx + 1 >= rawWps.length) { o.waypointForward = false; o.waypointIndex = Math.max(0, wIdx - 1); } else o.waypointIndex = wIdx + 1; }
                      else { if (wIdx - 1 < 0) { o.waypointForward = true; o.waypointIndex = Math.min(rawWps.length - 1, wIdx + 1); } else o.waypointIndex = wIdx - 1; }
                    } else o.waypointIndex = (wIdx + 1) % rawWps.length;
                  } else {
                    o.vx = (wdx / wdist) * wpSpd; o.vz = (wdz / wdist) * wpSpd;
                    o.t3.x += o.vx * stepDt; o.t3.z += o.vz * stepDt;
                    if (c.config.rotateToPath !== false) o.t3.ry = Math.atan2(o.vx, o.vz) / DEG2RAD;
                  }
                }
              } else if (c.type === 'spin') {
                o.t3.ry += Number(c.config.degPerSec || 90) * stepDt;
              } else if (c.type === 'movement.sine_float') {
                var rAmp = Number(c.config.amplitude !== undefined ? c.config.amplitude : 0.35);
                var sAmp = rAmp > 5 ? rAmp / 40 : rAmp;
                var sFreq = Number(c.config.frequency !== undefined ? c.config.frequency : 1.2);
                var sOff = Math.sin(activeSim.elapsedTime * sFreq * Math.PI * 2) * sAmp;
                if (String(c.config.axis || 'y') === 'x') o.t3.x = o.originT3.x + sOff;
                else o.t3.y = o.originT3.y + sOff;
              } else if (c.type === 'movement.constant_velocity') {
                var rvx = Number(c.config.vx || 0), rvy = Number(c.config.vy || 0);
                o.vx = Math.abs(rvx) > 30 ? rvx / 35 : rvx; o.vz = Math.abs(rvy) > 30 ? rvy / 35 : rvy;
                if (!(o.source.physics3d && o.source.physics3d.enabled && o.source.physics3d.bodyType === 'dynamic')) {
                  o.t3.x += o.vx * stepDt; o.t3.z += o.vz * stepDt;
                }
              } else if (c.type === 'world.resource_node' && o.visible && primaryPlayer3d && primaryPlayer3d.id !== o.id) {
                var rR = Number(c.config.interactRadius || 2.2) > 12 ? Number(c.config.interactRadius) / 25 : Number(c.config.interactRadius || 2.2);
                if (Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= rR) {
                  var iId = String(c.config.itemId || 'crystal');
                  variables.set('inv_' + iId, (Number(variables.get('inv_' + iId) || 0) || 0) + Math.max(1, Number(c.config.amount || 1)));
                  variables.set('puntos', (Number(variables.get('puntos') || 0) || 0) + 10);
                  o.visible = false;
                  playSfx('coin', 0.85, o.t3);
                }
              } else if (c.type === 'tool.fishing_rod') {
                var castK = String(c.config.castKey || 'KeyF');
                var rodK = 'rod3d:' + c.id;
                var rRem = activeSim.mechanicTimers.get(rodK) || 0;
                if (rRem > 0) {
                  var nRem = Math.max(0, rRem - stepDt);
                  activeSim.mechanicTimers.set(rodK, nRem);
                  if (nRem <= 0) {
                    var pool = String(c.config.fishPool || 'trucha,salmon,pez_dorado').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
                    var fish = pool[Math.floor(Math.random() * Math.max(1, pool.length))] || 'trucha';
                    variables.set('inv_' + fish, Number(variables.get('inv_' + fish) || 0) + 1);
                    activeSim.activeToasts.push({ id: 'fish_' + Date.now(), text: '¡Pescaste: ' + fish + '!', remaining: 2.2 });
                    playSfx('coin', 0.85, o.t3);
                  }
                } else if (jpStep.has(castK)) {
                  activeSim.mechanicTimers.set(rodK, Math.max(0.4, Number(c.config.biteTimeSec !== undefined ? c.config.biteTimeSec : 1.8)));
                  activeSim.activeToasts.push({ id: 'cast_' + Date.now(), text: 'Lanzando caña...', remaining: 1.5 });
                }
              } else if (c.type === 'tool.capture_net') {
                var swK = String(c.config.swingKey || 'KeyG');
                var netK = 'net3d:' + c.id;
                var nCd = Math.max(0, (activeSim.mechanicTimers.get(netK) || 0) - stepDt);
                activeSim.mechanicTimers.set(netK, nCd);
                if (nCd <= 0 && jpStep.has(swK)) {
                  activeSim.mechanicTimers.set(netK, Math.max(0.25, Number(c.config.cooldownSec !== undefined ? c.config.cooldownSec : 1.0)));
                  var rNet = Number(c.config.radius || 4.5);
                  var radNet = rNet > 15 ? rNet / 25 : rNet;
                  var maxT = Math.max(1, Math.round(Number(c.config.maxTargets || 5)));
                  var capCnt = 0;
                  for (var ni = 0; ni < objs.length && capCnt < maxT; ni++) {
                    var candN = objs[ni];
                    if (!candN.visible || candN.id === o.id) continue;
                    var nodeC = (candN.source.components || []).find(function (cc) { return cc.enabled && cc.type === 'world.resource_node'; });
                    if (nodeC && Math.hypot(candN.t3.x - o.t3.x, candN.t3.z - o.t3.z) <= radNet) {
                      var nItem = String(nodeC.config.itemId || 'crystal');
                      variables.set('inv_' + nItem, Number(variables.get('inv_' + nItem) || 0) + Math.max(1, Number(nodeC.config.amount || 1)));
                      candN.visible = false;
                      capCnt++;
                    }
                  }
                  if (capCnt > 0) activeSim.activeToasts.push({ id: 'net_' + Date.now(), text: 'Red capturó ' + capCnt + ' objetos', remaining: 2 });
                }
              } else if (c.type === 'tool.harvest') {
                var hK = String(c.config.swingKey || 'KeyE');
                var harvK = 'harv3d:' + c.id;
                var hCd = Math.max(0, (activeSim.mechanicTimers.get(harvK) || 0) - stepDt);
                activeSim.mechanicTimers.set(harvK, hCd);
                if (hCd <= 0 && jpStep.has(hK)) {
                  activeSim.mechanicTimers.set(harvK, Math.max(0.2, Number(c.config.cooldownSec !== undefined ? c.config.cooldownSec : 0.45)));
                  var rH = Number(c.config.range || 3.5);
                  var radH = rH > 12 ? rH / 25 : rH;
                  for (var hi = 0; hi < objs.length; hi++) {
                    var candH = objs[hi];
                    if (!candH.visible || candH.id === o.id) continue;
                    var isHarv = (candH.source.components || []).some(function (cc) { return cc.enabled && (cc.type === 'world.resource_node' || cc.type === 'world.crop_farm'); });
                    if (isHarv && Math.hypot(candH.t3.x - o.t3.x, candH.t3.z - o.t3.z) <= radH) {
                      var hComp = (candH.source.components || []).find(function (cc) { return cc.config && cc.config.itemId; });
                      var hItem = String((hComp && hComp.config.itemId) || 'recurso');
                      variables.set('inv_' + hItem, Number(variables.get('inv_' + hItem) || 0) + 1);
                      candH.visible = false;
                      playSfx('hit', 0.65, o.t3);
                      break;
                    }
                  }
                }
              } else if (c.type === 'physics.water_buoyancy') {
                var wL = Number(c.config.waterLevel || 0);
                if (o.t3.y <= wL) { o.vy += (wL - o.t3.y) * Number(c.config.buoyancy || 14) * stepDt; o.vy *= Math.max(0, 1 - 4 * stepDt); o.t3.y += o.vy * stepDt; }
              } else if (c.type === 'vehicle.watercraft' || c.type === 'vehicle.mount') {
                var brdK = String(c.config.boardKey || 'KeyE');
                var brdStK = 'boarded3d:' + o.id;
                var isBrd = (activeSim.mechanicTimers.get(brdStK) || 0) === 1;
                if (primaryPlayer3d && primaryPlayer3d.id !== o.id) {
                  var dB = Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z);
                  if (jpStep.has(brdK) && (isBrd || dB <= 3.5)) {
                    isBrd = !isBrd;
                    activeSim.mechanicTimers.set(brdStK, isBrd ? 1 : 0);
                  }
                  if (isBrd) {
                    var vSpd = Math.min(18, Math.max(3, Number(c.config.maxSpeed || 9)));
                    var vmx = (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') ? 1 : 0) - (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') ? 1 : 0);
                    var vmz = (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') ? 1 : 0) - (heldKeys.has('KeyW') || heldKeys.has('ArrowUp') ? 1 : 0);
                    var vLen = Math.hypot(vmx, vmz);
                    if (vLen > 0) {
                      o.vx = (vmx / vLen) * vSpd; o.vz = (vmz / vLen) * vSpd;
                      o.t3.x += o.vx * stepDt; o.t3.z += o.vz * stepDt;
                      o.t3.ry = Math.atan2(o.vx, o.vz) / DEG2RAD;
                    }
                    primaryPlayer3d.t3.x = o.t3.x; primaryPlayer3d.t3.y = o.t3.y + 0.6; primaryPlayer3d.t3.z = o.t3.z;
                  }
                }
              } else if (c.type === 'survival.vitals') {
                var hgn = Math.max(0, Number(variables.get('hambre') !== undefined ? variables.get('hambre') : 100) - (Number(c.config.hungerDrainPerMin || 3) / 60) * stepDt);
                var ths = Math.max(0, Number(variables.get('sed') !== undefined ? variables.get('sed') : 100) - (Number(c.config.thirstDrainPerMin || 4) / 60) * stepDt);
                variables.set('hambre', hgn); variables.set('sed', ths);
                if (hgn <= 0 || ths <= 0) { o.hp = Math.max(0, o.hp - 2 * stepDt); variables.set('salud', Math.round(o.hp)); }
              } else if (c.type === 'world.day_night_weather') {
                var cycS = Math.max(10, Number(c.config.cycleSeconds || 120));
                var todW = Number((((activeSim.elapsedTime % cycS) / cycS) * 24).toFixed(2));
                activeSim.sunOverride.timeOfDay = todW;
                variables.set('hora_dia', todW);
              } else if (c.type === 'world.crop_farm') {
                var crpK = 'crop3d:' + o.id;
                var crpSec = Math.max(1, Number(c.config.growthTimeSec || 12));
                var crpCur = Math.min(crpSec, (activeSim.mechanicTimers.get(crpK) || 0) + stepDt);
                activeSim.mechanicTimers.set(crpK, crpCur);
                var cFrac = crpCur / crpSec;
                o.t3.sy = Math.max(0.25, 0.4 + 0.6 * cFrac);
                if (cFrac >= 1 && primaryPlayer3d && jpStep.has('KeyE') && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= 3.2) {
                  var crpItem = String(c.config.harvestItem || 'trigo');
                  variables.set('inv_' + crpItem, Number(variables.get('inv_' + crpItem) || 0) + 1);
                  activeSim.mechanicTimers.set(crpK, 0);
                  playSfx('coin', 0.75, o.t3);
                }
              } else if (c.type === 'world.fire_status') {
                var rFr = Number(c.config.radius || 2.2);
                var radFr = rFr > 12 ? rFr / 25 : rFr;
                var dpsF = Math.max(0, Number(c.config.damagePerSec || 8));
                for (var fi = 0; fi < objs.length; fi++) {
                  var candF = objs[fi];
                  if (!candF.visible || candF.id === o.id) continue;
                  if (Math.hypot(candF.t3.x - o.t3.x, candF.t3.z - o.t3.z) <= radFr) {
                    candF.hp = Math.max(0, candF.hp - dpsF * stepDt);
                    if (primaryPlayer3d && candF.id === primaryPlayer3d.id) variables.set('salud', Math.round(candF.hp));
                  }
                }
              } else if (c.type === 'rpg.loot_drop' && o.hp <= 0 && !c._dropped) {
                c._dropped = true;
                var li = String(c.config.itemId || 'gold_coin');
                variables.set('inv_' + li, (Number(variables.get('inv_' + li) || 0) || 0) + Math.max(1, Math.round(Number(c.config.minAmount || 1))));
              } else if (c.type === 'rpg.quest_giver') {
                var qK = 'quest3d:' + c.id;
                if (!activeSim.mechanicTimers.has(qK) && primaryPlayer3d && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= 3.5) {
                  var tIt = String(c.config.targetItem || 'crystal');
                  var reqA = Math.max(1, Math.round(Number(c.config.requiredAmount || 3)));
                  if (Number(variables.get('inv_' + tIt) || 0) >= reqA) {
                    activeSim.mechanicTimers.set(qK, 1);
                    var rwd = Number(c.config.rewardPoints || 100);
                    variables.set('puntos', Number(variables.get('puntos') || 0) + rwd);
                    activeSim.activeToasts.push({ id: qK, text: 'Misión completada (+' + rwd + ' pts)', remaining: 3 });
                    playSfx('win', 0.9, o.t3);
                  }
                }
              } else if (c.type === 'rpg.shop_vendor') {
                var bKey = String(c.config.buyKey || 'KeyE');
                if (jpStep.has(bKey) && primaryPlayer3d && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= 3.5) {
                  var price = Math.max(1, Number(c.config.price || 25));
                  var sItem = String(c.config.itemId || 'potion');
                  var curP = Number(variables.get('puntos') || 0);
                  if (curP >= price) {
                    variables.set('puntos', curP - price);
                    variables.set('inv_' + sItem, Number(variables.get('inv_' + sItem) || 0) + 1);
                    playSfx('coin', 0.85, o.t3);
                  }
                }
              } else if (c.type === 'ai.stealth_sensor') {
                var rStl = Number(c.config.visionRange || 9);
                var radStl = rStl > 30 ? rStl / 25 : rStl;
                var stlK = 'stealth3d:' + c.id;
                var remStl = Math.max(0, (activeSim.mechanicTimers.get(stlK) || 0) - stepDt);
                if (primaryPlayer3d && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= radStl && remStl <= 0) {
                  activeSim.mechanicTimers.set(stlK, 1.5);
                  activeSim.queuedEvents.push('player_spotted');
                } else {
                  activeSim.mechanicTimers.set(stlK, remStl);
                }
              } else if (c.type === 'ui.menu_nav') {
                var tScId = String(c.config.targetSceneId || '');
                if (jpStep.has('Enter') && tScId) loadScene3D(tScId);
              } else if (c.type === 'persistence.player_save') {
                var psK = 'psave3d:' + c.id;
                var iv = Math.max(3, Number(c.config.autoSaveSec || 15));
                var ac = (activeSim.mechanicTimers.get(psK) || 0) + stepDt;
                if (ac >= iv) {
                  activeSim.mechanicTimers.set(psK, 0);
                  try {
                    var saveObj = {};
                    variables.forEach(function (v, k) { saveObj[k] = v; });
                    localStorage.setItem('nexus_save_' + (gameData.name || 'game'), JSON.stringify(saveObj));
                  } catch (_) {}
                } else { activeSim.mechanicTimers.set(psK, ac); }
              } else if (c.type === 'tool.equippable') {
                var eqK = String(c.config.useKey || 'KeyF');
                if (jpStep.has(eqK)) variables.set('equipped_tool', String(c.config.toolType || 'tool'));
              } else if (c.type === 'world.interactive_surface') {
                var sm3 = Math.max(0.2, Number(c.config.speedMultiplier || 1));
                var sdps3 = Math.max(0, Number(c.config.damagePerSec || 0));
                if (primaryPlayer3d) {
                  var dxS = Math.abs(primaryPlayer3d.t3.x - o.t3.x), dzS = Math.abs(primaryPlayer3d.t3.z - o.t3.z);
                  var hxS = Math.max(1.2, Math.abs(o.t3.sx) * 0.6), hzS = Math.max(1.2, Math.abs(o.t3.sz) * 0.6);
                  if (dxS <= hxS && dzS <= hzS && Math.abs(primaryPlayer3d.t3.y - o.t3.y) <= 2.4) {
                    if (sm3 !== 1) { primaryPlayer3d.vx *= Math.min(1.15, sm3); primaryPlayer3d.vz *= Math.min(1.15, sm3); }
                    if (String(c.config.surfaceKind || '') === 'lava' && sdps3 > 0) {
                      primaryPlayer3d.hp = Math.max(0, primaryPlayer3d.hp - sdps3 * stepDt);
                      variables.set('salud', Math.round(primaryPlayer3d.hp));
                    }
                  }
                }
              } else if (c.type === 'world.zone_portal') {
                var zpT = String(c.config.targetSceneId || '');
                if (zpT && primaryPlayer3d && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= 2.8) loadScene3D(zpT);
              } else if (c.type === 'world.chest_storage') {
                var chK3 = 'chest3d:' + String(c.config.chestId || o.id);
                var chOp = Boolean(activeSim.mechanicTimers.get(chK3)) || Boolean(variables.get(chK3));
                if (!chOp && primaryPlayer3d && jpStep.has('KeyE') && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= 3.5) {
                  if (c.config.oneTimeOnly !== false) { activeSim.mechanicTimers.set(chK3, 1); variables.set(chK3, 1); }
                  var ci3 = String(c.config.rewardItem || 'gold_coin');
                  var ca3 = Math.max(1, Math.round(Number(c.config.rewardAmount || 10)));
                  variables.set('inv_' + ci3, Number(variables.get('inv_' + ci3) || 0) + ca3);
                  activeSim.activeToasts.push({ id: chK3, text: 'Cofre: +' + ca3 + ' ' + ci3, remaining: 2.2 });
                  playSfx('win', 0.85, o.t3);
                }
              } else if (c.type === 'rpg.equipment_stats') {
                variables.set('stat_ataque', Number(c.config.baseAttack || 10) + Number(variables.get('equipped_atk_bonus') || 0));
                variables.set('stat_defensa', Number(c.config.baseDefense || 5) + Number(variables.get('equipped_def_bonus') || 0));
              } else if (c.type === 'rpg.crafting_station') {
                var crK3 = String(c.config.craftKey || 'KeyC');
                if (jpStep.has(crK3) && primaryPlayer3d && Math.hypot(primaryPlayer3d.t3.x - o.t3.x, primaryPlayer3d.t3.z - o.t3.z) <= 3.6) {
                  var inI3 = String(c.config.inputItem || 'crystal'), rq3 = Math.max(1, Math.round(Number(c.config.inputCount || 2))), outI3 = String(c.config.outputItem || 'gem_amulet');
                  var curI3 = Number(variables.get('inv_' + inI3) || 0);
                  if (curI3 >= rq3) {
                    variables.set('inv_' + inI3, curI3 - rq3);
                    variables.set('inv_' + outI3, Number(variables.get('inv_' + outI3) || 0) + 1);
                    playSfx('powerup', 0.85, o.t3);
                    activeSim.activeToasts.push({ id: 'craft_' + Date.now(), text: 'Fabricado: ' + outI3, remaining: 2.2 });
                  }
                }
              } else if (c.type === 'combat.projectile_spawner') {
                var fKey = String(c.config.fireKey || 'KeyF');
                var pCdK = 'proj3d_cd:' + c.id;
                var pCd = Math.max(0, (activeSim.mechanicTimers.get(pCdK) || 0) - stepDt);
                activeSim.mechanicTimers.set(pCdK, pCd);
                var wantsF = c.config.autoFire ? true : (heldKeys.has(fKey) || jpStep.has(fKey));
                if (wantsF && pCd <= 0) {
                  activeSim.mechanicTimers.set(pCdK, Math.max(0.1, Number(c.config.cooldownSec !== undefined ? c.config.cooldownSec : 0.35)));
                  var yRad = (o.t3.ry || 0) * DEG2RAD;
                  var dX = Math.sin(yRad), dZ = Math.cos(yRad);
                  var rSp = Number(c.config.speed || 18);
                  var sp3 = rSp > 40 ? rSp / 25 : rSp;
                  var pHnd = makeScriptApi3D(stepDt).spawn.primitive('sphere', {
                    name: 'Proj_' + o.name, x: o.t3.x + dX * 1.1, y: o.t3.y + 0.7, z: o.t3.z + dZ * 1.1,
                    sx: 0.35, sy: 0.35, sz: 0.35, color: String(c.config.color || '#facc15'), physics: false
                  });
                  var rawPrj = pHnd && objs.find(function (x) { return x.id === pHnd.id; });
                  if (rawPrj) {
                    rawPrj.vx = dX * sp3; rawPrj.vz = dZ * sp3; rawPrj.layer = 'Projectile';
                    rawPrj.source.components.push({
                      id: 'prj3_' + Date.now() + '_' + activeSim.spawnCounter,
                      type: 'projectile_3d', enabled: true,
                      config: { ownerId: o.id, damage: Math.max(1, Number(c.config.damage || 25)), lifetimeSec: Number(c.config.lifetimeSec || 2.2), isEnemy: o.layer === 'Enemy' }
                    });
                  }
                  playSfx(String(c.config.soundAssetId || 'powerup'), 0.7, o.t3);
                }
              } else if (c.type === 'combat.melee_attack') {
                var mKey = String(c.config.attackKey || 'KeyJ');
                var mCdK = 'melee3d_cd:' + c.id;
                var mCd = Math.max(0, (activeSim.mechanicTimers.get(mCdK) || 0) - stepDt);
                activeSim.mechanicTimers.set(mCdK, mCd);
                if ((jpStep.has(mKey) || jpStep.has('KeyE')) && mCd <= 0) {
                  activeSim.mechanicTimers.set(mCdK, Math.max(0.15, Number(c.config.cooldownSec !== undefined ? c.config.cooldownSec : 0.45)));
                  var rReach = Number(c.config.range || 3.0);
                  var reach = rReach > 15 ? rReach / 25 : rReach;
                  var mDmg = Math.max(1, Number(c.config.damage || 30));
                  var knk = Number(c.config.knockback || 6);
                  var yM = (o.t3.ry || 0) * DEG2RAD;
                  var hxM = o.t3.x + Math.sin(yM) * (reach * 0.5), hzM = o.t3.z + Math.cos(yM) * (reach * 0.5);
                  for (var mi = 0; mi < objs.length; mi++) {
                    var cM = objs[mi];
                    if (!cM.visible || cM.id === o.id) continue;
                    var isEn = cM.layer === 'Enemy' || (cM.tags || []).some(function (t) { var lw = String(t).toLowerCase(); return lw === 'enemy' || lw === 'enemigo'; }) || (cM.source.components || []).some(function (cc) { return cc.enabled && (cc.type === 'health' || cc.type === 'combat.health_system'); });
                    if (isEn && Math.hypot(cM.t3.x - hxM, cM.t3.z - hzM) <= reach) {
                      cM.hp = Math.max(0, cM.hp - mDmg);
                      var kdx = cM.t3.x - o.t3.x, kdz = cM.t3.z - o.t3.z, kl = Math.hypot(kdx, kdz) || 1;
                      cM.vx += (kdx / kl) * knk; cM.vz += (kdz / kl) * knk; cM.vy = Math.max(cM.vy, 3.2);
                      burstParticles3D(cM.t3.x, cM.t3.y + 0.6, cM.t3.z, 10, getParticleDefaults3D('sparks'));
                      if (cM.hp <= 0) cM.visible = false;
                    }
                  }
                  playSfx('hit', 0.85, o.t3);
                }
              } else if (c.type === 'combat.homing_missile') {
                var tTag = String(c.config.targetTag || 'Enemy');
                var hSpd = Number(c.config.speed || 12), tRt = Number(c.config.turnSpeed || 5.5);
                var nearH = objs.filter(function (x) { return x.visible && x.id !== o.id && (x.layer === tTag || (x.tags || []).indexOf(tTag) >= 0); })
                  .sort(function (a, b) { return Math.hypot(a.t3.x - o.t3.x, a.t3.z - o.t3.z) - Math.hypot(b.t3.x - o.t3.x, b.t3.z - o.t3.z); })[0];
                if (nearH) {
                  var hdx = nearH.t3.x - o.t3.x, hdy = nearH.t3.y + 0.5 - o.t3.y, hdz = nearH.t3.z - o.t3.z, hdl = Math.hypot(hdx, hdy, hdz) || 1;
                  o.vx += ((hdx / hdl) * hSpd - o.vx) * Math.min(1, tRt * stepDt);
                  o.vy += ((hdy / hdl) * hSpd - o.vy) * Math.min(1, tRt * stepDt);
                  o.vz += ((hdz / hdl) * hSpd - o.vz) * Math.min(1, tRt * stepDt);
                  o.t3.x += o.vx * stepDt; o.t3.y += o.vy * stepDt; o.t3.z += o.vz * stepDt;
                  o.t3.ry = Math.atan2(o.vx, o.vz) / DEG2RAD;
                  if (hdl <= 0.9) {
                    nearH.hp = Math.max(0, nearH.hp - Number(c.config.damage || 35));
                    if (nearH.hp <= 0) nearH.visible = false;
                    o.visible = false;
                  }
                }
              } else if (c.type === 'ai.turret_shooter') {
                var rTr = Number(c.config.range || 18);
                var rngT = rTr > 40 ? rTr / 20 : rTr;
                if (primaryPlayer3d && primaryPlayer3d.visible && primaryPlayer3d.id !== o.id) {
                  var tdx = primaryPlayer3d.t3.x - o.t3.x, tdz = primaryPlayer3d.t3.z - o.t3.z, tdL = Math.hypot(tdx, tdz);
                  if (tdL <= rngT) {
                    o.t3.ry = lerpAngleDeg3D(o.t3.ry, Math.atan2(tdx, tdz) / DEG2RAD, Math.min(1, 8 * stepDt));
                    var tCdK = 'turret3d_cd:' + c.id;
                    var tCd = Math.max(0, (activeSim.mechanicTimers.get(tCdK) || 0) - stepDt);
                    if (tCd <= 0) {
                      activeSim.mechanicTimers.set(tCdK, Math.max(0.3, Number(c.config.fireIntervalSec || 1.4)));
                      var dlT = tdL || 1, spT = Number(c.config.projectileSpeed || 14);
                      var tHnd = makeScriptApi3D(stepDt).spawn.primitive('sphere', {
                        name: 'TurretShot_' + o.name, x: o.t3.x + (tdx / dlT) * 1.1, y: o.t3.y + 0.8, z: o.t3.z + (tdz / dlT) * 1.1,
                        sx: 0.35, sy: 0.35, sz: 0.35, color: '#f87171', physics: false
                      });
                      var rTP = tHnd && objs.find(function (x) { return x.id === tHnd.id; });
                      if (rTP) {
                        rTP.vx = (tdx / dlT) * spT; rTP.vz = (tdz / dlT) * spT; rTP.layer = 'Projectile';
                        rTP.source.components.push({
                          id: 'tprj3_' + Date.now() + '_' + activeSim.spawnCounter,
                          type: 'projectile_3d', enabled: true,
                          config: { ownerId: o.id, damage: Number(c.config.damage || 15), lifetimeSec: 2.5, isEnemy: true }
                        });
                      }
                    } else { activeSim.mechanicTimers.set(tCdK, tCd); }
                  }
                }
              } else if (c.type === 'projectile_3d') {
                var lf = Number(c.config.lifetimeSec !== undefined ? c.config.lifetimeSec : 2.0) - stepDt;
                c.config.lifetimeSec = lf;
                o.t3.x += o.vx * stepDt; o.t3.y += o.vy * stepDt; o.t3.z += o.vz * stepDt;
                if (lf <= 0) { o.visible = false; }
                else {
                  var ownId = String(c.config.ownerId || ''), isEnP = Boolean(c.config.isEnemy), pDmg = Number(c.config.damage || 20);
                  for (var pi3 = 0; pi3 < objs.length; pi3++) {
                    var cP = objs[pi3];
                    if (!cP.visible || cP.id === o.id || cP.id === ownId || cP.type !== 'mesh_3d') continue;
                    var isPlC = Boolean(primaryPlayer3d && cP.id === primaryPlayer3d.id);
                    if (isEnP && !isPlC) continue;
                    if (!isEnP && isPlC) continue;
                    var hitOk = isPlC || cP.layer === 'Enemy' || (cP.tags || []).some(function (t) { var lw = String(t).toLowerCase(); return lw === 'enemy' || lw === 'enemigo'; }) || (cP.source.components || []).some(function (cc) { return cc.enabled && (cc.type === 'health' || cc.type === 'combat.health_system'); });
                    if (!hitOk) continue;
                    if (Math.hypot(cP.t3.x - o.t3.x, cP.t3.y - o.t3.y, cP.t3.z - o.t3.z) <= 1.05) {
                      cP.hp = Math.max(0, cP.hp - pDmg);
                      if (isPlC) variables.set('salud', Math.round(cP.hp));
                      else if (cP.hp <= 0) cP.visible = false;
                      o.visible = false;
                      playSfx('hit', 0.75, o.t3);
                      break;
                    }
                  }
                }
              }
            });
            if (o.source.aiAgent && o.source.aiAgent.enabled && o.source.aiAgent.mode !== 'idle') {
              var ai = o.source.aiAgent;
              var tgt = (ai.targetObjectId ? objs.find(function (x) { return x.id === ai.targetObjectId; }) : null) || primaryPlayer3d;
              if (ai.mode === 'chase' && tgt && tgt.visible) {
                steerSmartEnemyRt3D(o, tgt, {
                  baseSpeed: ai.speed || 3.8,
                  detectRadius: ai.maxChaseDistance || ai.visionRange || 32,
                  stopDist: ai.stoppingDistance || 1.2,
                  visionFovDeg: ai.visionFovDeg !== undefined ? ai.visionFovDeg : 130,
                  visionRange: ai.visionRange !== undefined ? ai.visionRange : (ai.maxChaseDistance || 28),
                  requireLineOfSight: ai.requireLineOfSight !== false,
                  canJumpObstacles: ai.canJumpObstacles !== false,
                  maxJumpHeight: ai.maxJumpHeight !== undefined ? ai.maxJumpHeight : 2.1,
                  fleeHealthRatio: ai.fleeHealthRatio !== undefined ? ai.fleeHealthRatio : 0.28,
                  insistDamageRatio: ai.insistDamageRatio !== undefined ? ai.insistDamageRatio : 0.45
                }, stepDt);
              } else {
                var gx = ai.targetX || o.t3.x;
                var gz = ai.targetZ || o.t3.z;
                if (Math.hypot(gx - o.t3.x, gz - o.t3.z) > (ai.stoppingDistance || 1.2)) {
                  o.navTimer -= stepDt;
                  if (o.navTimer <= 0 || !o.navPath.length) {
                    o.navTimer = 0.35;
                    o.navPath = findAStarPath(currentScene.navMesh, o.t3.x, o.t3.z, gx, gz);
                  }
                  var wp = o.navPath[0] || { x: gx, z: gz };
                  var dx = wp.x - o.t3.x, dz = wp.z - o.t3.z, dl = Math.hypot(dx, dz) || 1;
                  o.vx = (dx / dl) * (ai.speed || 3.8); o.vz = (dz / dl) * (ai.speed || 3.8);
                  o.t3.ry = Math.atan2(o.vx, o.vz) / DEG2RAD;
                  if (dl < 0.7 && o.navPath.length > 1) o.navPath.shift();
                } else { o.vx *= 0.8; o.vz *= 0.8; }
              }
            }
          });

          var curCollisions = new Set();
          dynamicBodies.forEach(function (b) {
            var vCfg = b.source.vehicle, vState = activeSim.vehicleSims.get(b.id);
            if (vCfg && vCfg.enabled && vState) {
              if (!shouldStepVehiclePhysics(vState.x, vState.y, vState.z, camera.position.x, camera.position.y, camera.position.z, vCfg)) return;
              var pControls = !primaryPlayer3d || activeSim.mountedVehicleId === b.id || b.id === primaryPlayer3d.id;
              var thr = 0, str = 0, pitchIn = 0, ascendIn = 0, yawIn = 0;
              if (pControls) {
                thr = (heldKeys.has('KeyW') || heldKeys.has('ArrowUp') ? 1 : 0) - (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') ? 1 : 0);
                str = (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') ? 1 : 0) - (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') ? 1 : 0);
                if (heldKeys.has('Space')) ascendIn += 1;
                if (heldKeys.has('ShiftLeft') || heldKeys.has('ControlLeft')) ascendIn -= 1;
                if (heldKeys.has('KeyQ')) yawIn -= 1;
                if (heldKeys.has('KeyE') && !activeSim.mountedVehicleId) yawIn += 1;
                if (heldKeys.has('ArrowUp')) pitchIn -= 1;
                if (heldKeys.has('ArrowDown')) pitchIn += 1;
                if (thr === 0 && Math.abs(moveAxisY) > 0.05) thr = -moveAxisY;
                if (str === 0 && Math.abs(moveAxisX) > 0.05) str = moveAxisX;
              }
              var vKind = vCfg.vehicleKind || 'car';
              var pSplineId = vCfg.patrolSplineId || b.source.followSplineId;
              var pSpline = pSplineId && currentScene.splines3d ? currentScene.splines3d.find(function (sp) { return sp.id === pSplineId; }) : null;
              if (pSpline && pSpline.points && pSpline.points.length >= 2 && !activeSim.mountedVehicleId) {
                var cT = activeSim.splineProgress.get(b.id) || 0;
                var nT = pSpline.closed ? (cT + Math.max(0.02, (vCfg.maxSpeed || 14) * 0.008) * stepDt) % 1 : Math.min(1, cT + Math.max(0.02, (vCfg.maxSpeed || 14) * 0.008) * stepDt);
                activeSim.splineProgress.set(b.id, nT);
                var spPt = sampleSpline3D(pSpline.points, pSpline.closed, nT);
                vState.prevX = vState.x; vState.prevY = vState.y; vState.prevZ = vState.z;
                vState.vx = (spPt.x - vState.x) / Math.max(0.001, stepDt);
                vState.vy = (spPt.y - vState.y) / Math.max(0.001, stepDt);
                vState.vz = (spPt.z - vState.z) / Math.max(0.001, stepDt);
                vState.x = spPt.x; vState.y = spPt.y; vState.z = spPt.z;
                vState.yawRad = Math.atan2(spPt.tx, spPt.tz);
                vState.speedForward = Math.hypot(vState.vx, vState.vz);
                vState.propellerSpinRad += 14 * stepDt;
              } else if (vKind === 'boat') {
                var lnkW = vCfg.waterObjectId ? objs.find(function (w) { return w.id === vCfg.waterObjectId && w.source.mesh3d && w.source.mesh3d.waterConfig; }) : objs.find(function (w) { return w.source.mesh3d && w.source.mesh3d.shape === 'water' && w.source.mesh3d.waterConfig; });
                stepBoatVehicle(vState, vCfg, thr, str, stepDt, function (wx, wz) {
                  if (!lnkW || !lnkW.source.mesh3d || !lnkW.source.mesh3d.waterConfig) return groundHeightAt(objs, wx, wz);
                  var wh = sampleWaterWaveHeightAt(lnkW.t3.x, lnkW.t3.y, lnkW.t3.z, lnkW.source.mesh3d.waterConfig, wx, wz, activeSim.elapsedTime);
                  return wh !== null ? wh : groundHeightAt(objs, wx, wz);
                });
              } else if (vKind === 'plane') {
                var pPitch = pitchIn !== 0 ? pitchIn : (heldKeys.has('Space') ? 0.85 : (heldKeys.has('ShiftLeft') ? -0.85 : 0));
                stepPlaneVehicle(vState, vCfg, thr, pPitch, -str, yawIn, stepDt, function (wx, wz) { return groundHeightAt(objs, wx, wz); });
              } else if (vKind === 'spaceship') {
                stepSpaceshipVehicle(vState, vCfg, thr, str, ascendIn, yawIn, pitchIn, 0, stepDt);
              } else {
                var sampleDriveGroundY = function (wx, wz) {
                  var bestY = null;
                  for (var si = 0; si < staticSolids.length; si++) {
                    var sol = staticSolids[si];
                    var sm3 = sol.source.mesh3d;
                    if (sm3 && (sm3.shape === 'water' || sm3.shape === 'grass_field')) continue;
                    if (sol.source.physics3d && sol.source.physics3d.isTrigger) continue;
                    if (sm3 && sm3.shape === 'terrain' && sm3.terrainData) {
                      var th = sampleTerrainHeightAt(sol, wx, wz);
                      if (th !== null && (bestY === null || th > bestY)) bestY = th;
                      continue;
                    }
                    if (sol.source.navRole === 'ignore') continue;
                    var solWH = getWorldT3AndHe(sol, objs);
                    var solW = solWH.w;
                    var ryRad = (solW.ry || 0) * DEG2RAD;
                    var cosR = Math.cos(ryRad), sinR = Math.sin(ryRad);
                    var dxW = wx - solW.x, dzW = wz - solW.z;
                    var lx = dxW * cosR - dzW * sinR;
                    var lz = dxW * sinR + dzW * cosR;
                    if (Math.abs(lx) > solWH.hx || Math.abs(lz) > solWH.hz) continue;
                    if (sm3 && sm3.shape === 'ramp') {
                      var frac = Math.max(0, Math.min(1, (lx + solWH.hx) / Math.max(0.01, solWH.hx * 2)));
                      var rampY = solW.y + solWH.hy - frac * (solWH.hy * 2);
                      if (rampY <= vState.y + 1.15 && (bestY === null || rampY > bestY)) bestY = rampY;
                      continue;
                    }
                    var topY = solW.y + solWH.hy;
                    if (topY <= vState.y + 0.72 && (bestY === null || topY > bestY)) bestY = topY;
                  }
                  return bestY !== null ? bestY : 0;
                };
                stepVehicle4W(vState, vCfg, thr, str, stepDt, sampleDriveGroundY);
                var vehWH = getWorldT3AndHe(b, objs);
                var colRx = Math.min(vehWH.hx, vehWH.hz) * 0.85;
                var colHy = Math.max(0.35, vehWH.hy * 0.75);
                for (var svi = 0; svi < staticSolids.length; svi++) {
                  var sSol = staticSolids[svi];
                  var sM3 = sSol.source.mesh3d;
                  if (!sM3 || sM3.shape === 'terrain' || sM3.shape === 'water' || sM3.shape === 'ramp' || sM3.shape === 'plane' || (sSol.source.physics3d && sSol.source.physics3d.isTrigger)) continue;
                  var sWH = getWorldT3AndHe(sSol, objs);
                  if (sWH.w.y + sWH.hy <= vState.y - vehWH.hy + 0.35) continue;
                  var oResV = resolveBodyVsOBB3D(vState.x, vState.y, vState.z, colRx, colHy, colRx, sWH.w.x, sWH.w.y, sWH.w.z, sWH.hx, sWH.hy, sWH.hz, sWH.w.rx || 0, sWH.w.ry || 0, sWH.w.rz || 0);
                  if (oResV && oResV.collided && oResV.hitWall) {
                    vState.x += oResV.dx; vState.z += oResV.dz;
                    var vnV = vState.vx * oResV.wallNx + vState.vz * oResV.wallNz;
                    if (vnV < 0) {
                      vState.vx -= vnV * oResV.wallNx * 1.15;
                      vState.vz -= vnV * oResV.wallNz * 1.15;
                      vState.speedForward = vState.vx * Math.sin(vState.yawRad) + vState.vz * Math.cos(vState.yawRad);
                    }
                  }
                }
                for (var tvi = 0; tvi < treeTrunkColliders3D.length; tvi++) {
                  var tcV = treeTrunkColliders3D[tvi];
                  if (vState.y + colHy <= tcV.cy - tcV.halfHeight || vState.y - colHy >= tcV.cy + tcV.halfHeight) continue;
                  var dxTV = vState.x - tcV.cx, dzTV = vState.z - tcV.cz, dXZV = Math.hypot(dxTV, dzTV);
                  var minRV = tcV.radius + colRx;
                  if (dXZV < minRV) {
                    var nxTV = dXZV > 1e-4 ? dxTV / dXZV : 1, nzTV = dXZV > 1e-4 ? dzTV / dXZV : 0;
                    var pushTV = minRV - dXZV;
                    vState.x += nxTV * pushTV; vState.z += nzTV * pushTV;
                    var vnTV = vState.vx * nxTV + vState.vz * nzTV;
                    if (vnTV < 0) {
                      vState.vx -= vnTV * nxTV * 1.15; vState.vz -= vnTV * nzTV * 1.15;
                      vState.speedForward = vState.vx * Math.sin(vState.yawRad) + vState.vz * Math.cos(vState.yawRad);
                    }
                  }
                }
              }
              b.t3.x = vState.x; b.t3.y = vState.y; b.t3.z = vState.z;
              b.t3.ry = vState.yawRad / DEG2RAD; b.t3.rx = vState.pitchRad / DEG2RAD; b.t3.rz = vState.rollRad / DEG2RAD;
              b.vx = vState.vx; b.vy = vState.vy; b.vz = vState.vz;
              b.isGrounded = vKind === 'boat' ? vState.pontoons.some(function (pt) { return pt.submerged > 0; }) : vState.wheels.some(function (w) { return w.grounded; });
              if (vKind === 'spaceship' && vCfg.localGravityBox && vCfg.localGravityBox.enabled && primaryPlayer3d && activeSim.mountedActorId !== primaryPlayer3d.id) {
                var lg = applyLocalGravityZone(vState, vCfg.localGravityBox, primaryPlayer3d.t3, Math.max(0.4, Math.abs(primaryPlayer3d.t3.sy) * 0.5));
                if (lg.inside) { primaryPlayer3d.t3.x = lg.nextX; primaryPlayer3d.t3.y = lg.nextY; primaryPlayer3d.t3.z = lg.nextZ; if (primaryPlayer3d.vy < 0) primaryPlayer3d.vy = 0; primaryPlayer3d.isGrounded = true; }
              }
              var wMs = vehicleWheelMeshes.get(b.id);
              if (wMs) {
                var wSliceStep = vKind === 'moto' ? [0, 2] : [0, 1, 2, 3];
                wMs.forEach(function (wm, wi) {
                  var wh = vState.wheels[wSliceStep[wi] !== undefined ? wSliceStep[wi] : wi];
                  wm.position.set(wh.worldX, wh.worldY, wh.worldZ);
                  wm.rotation.set(wh.spinRad, vState.yawRad - wh.steerAngleRad, vState.rollRad, 'YZX');
                });
              }
              if (vCfg.parts) {
                var restL = Math.max(0.2, vCfg.suspensionRestLen || 0.65);
                var cosP = Math.cos(vState.pitchRad), sinP = Math.sin(vState.pitchRad);
                var cosR = Math.cos(vState.rollRad), sinR = Math.sin(vState.rollRad);
                var cosTilt = Math.max(0.35, cosR * cosP);
                var minLY = -(restL * 1.45 + 0.35), maxLY = restL * 0.45 + 0.35;
                [vCfg.parts.wheelFL, vCfg.parts.wheelFR, vCfg.parts.wheelRL, vCfg.parts.wheelRR].forEach(function (pid, wIdx) {
                  if (!pid) return;
                  var pn = meshBindings.get(pid), ps = objMapById3d.get(pid), wh = vState.wheels[wIdx];
                  if (pn && ps && wh) {
                    var targetLY = (wh.worldY - vState.y - ps.t3.x * sinR * cosP + ps.t3.z * sinP) / cosTilt;
                    var clampedLY = Math.max(minLY, Math.min(maxLY, targetLY));
                    pn.position.set(ps.t3.x, clampedLY, ps.t3.z);
                    _rtWheelEuler.set((ps.t3.rx || 0) * DEG2RAD, (ps.t3.ry || 0) * DEG2RAD, (ps.t3.rz || 0) * DEG2RAD, 'XYZ');
                    _rtWheelQuatB.setFromEuler(_rtWheelEuler);
                    _rtWheelQuatR.setFromAxisAngle(_rtWheelAxisX, wh.spinRad);
                    _rtWheelQuatS.setFromAxisAngle(_rtWheelAxisY, -wh.steerAngleRad);
                    pn.quaternion.copy(_rtWheelQuatS).multiply(_rtWheelQuatR).multiply(_rtWheelQuatB);
                  }
                });
                if (vCfg.parts.propellerId) {
                  var prN = meshBindings.get(vCfg.parts.propellerId), prS = objMapById3d.get(vCfg.parts.propellerId);
                  if (prN && prS) prN.rotation.set((prS.t3.rx || 0) * DEG2RAD, (prS.t3.ry || 0) * DEG2RAD, vState.propellerSpinRad, 'XYZ');
                }
              }
              return;
            }

            var bP3d = b.source.physics3d || {};
            b.vy += -20 * (bP3d.gravityScale !== undefined ? bP3d.gravityScale : 1) * stepDt;
            b.isGrounded = false;
            var ax = (bP3d.shape === 'sphere' && bP3d.radius) ? bP3d.radius : (bP3d.halfExtents && bP3d.halfExtents.x) || Math.max(0.2, Math.abs(b.t3.sx) * 0.5);
            var ay = (bP3d.shape === 'sphere' && bP3d.radius) ? bP3d.radius : (bP3d.halfExtents && bP3d.halfExtents.y) || Math.max(0.2, Math.abs(b.t3.sy) * 0.5);
            var az = (bP3d.shape === 'sphere' && bP3d.radius) ? bP3d.radius : (bP3d.halfExtents && bP3d.halfExtents.z) || Math.max(0.2, Math.abs(b.t3.sz) * 0.5);
            var bodyOff = getColliderOffset3D(b.t3, bP3d.offset);
            var subSteps = Math.min(4, Math.max(1, Math.ceil(Math.hypot(b.vx * stepDt, b.vz * stepDt) / Math.max(0.15, Math.min(ax, az) * 0.55))));
            var subDt = stepDt / subSteps;

            var bInWater = false, bMaxWDepth = 0;
            for (var sub = 0; sub < subSteps; sub++) {
              b.t3.x += b.vx * subDt; b.t3.y += b.vy * subDt; b.t3.z += b.vz * subDt;
              staticSolids.forEach(function (s) {
                var sm3 = s.source.mesh3d;
                var sw = getWorldT3(s, objs);
                var bCx = b.t3.x + bodyOff.x, bCy = b.t3.y + bodyOff.y, bCz = b.t3.z + bodyOff.z;
                if (sm3 && sm3.shape === 'terrain' && sm3.terrainData) {
                  var surfY = sampleTerrainHeightAt(s, bCx, bCz);
                  if (surfY !== null && bCy - ay <= surfY) {
                    b.t3.y = surfY + ay - bodyOff.y; if (b.vy < 0) b.vy = 0; b.isGrounded = true;
                    curCollisions.add([b.id, s.id].sort().join('|'));
                  }
                  return;
                }
                if (sm3 && sm3.shape === 'water' && sm3.waterConfig) {
                  if (sub > 0) return;
                  var wc = sm3.waterConfig;
                  if (wc.preset === 'waterfall') {
                    var hwWf = Math.max(1.5, (wc.width || 8) * 0.5 * Math.abs(sw.sx || 1));
                    var hhWf = Math.max(2, (wc.depth || 12) * 0.5 * Math.abs(sw.sy || 1));
                    if (Math.abs(bCx - sw.x) <= hwWf && Math.abs(bCy - sw.y) <= hhWf && Math.abs(bCz - sw.z) <= 2.2) {
                      bInWater = true; bMaxWDepth = Math.max(bMaxWDepth, 0.8);
                      b.vy -= 4.5 * stepDt; b.vz += 1.4 * stepDt;
                    }
                    return;
                  }
                  var scW = Math.max(2, (wc.width || 24) * Math.max(0.2, Math.abs(sw.sx || 1)));
                  var scD = Math.max(2, (wc.depth || 24) * Math.max(0.2, Math.abs(sw.sz || 1)));
                  var wCfgSc = Object.assign({}, wc, { width: scW, depth: scD });
                  var wSurfY = sampleWaterWaveHeightAt(sw.x, sw.y, sw.z, wCfgSc, bCx, bCz, activeSim.elapsedTime);
                  if (wSurfY !== null) {
                    var depthSub = wSurfY - (bCy - ay);
                    if (depthSub >= -0.18) {
                      bInWater = true;
                      bMaxWDepth = Math.max(bMaxWDepth, Math.max(0, depthSub));
                      var dragW = Math.max(0.5, wc.buoyancyDrag !== undefined ? wc.buoyancyDrag : 1.25);
                      var subRat = Math.max(0, Math.min(1.5, depthSub / Math.max(0.4, ay * 2)));
                      var tFloat = wc.preset === 'swamp' ? 0.45 : 0.62;
                      var gSc = bP3d.gravityScale !== undefined ? bP3d.gravityScale : 1;
                      var springB = (subRat - tFloat) * 28.0 + 9.81 * gSc * 1.05;
                      b.vx += (wc.flowX || 0) * 1.65 * stepDt; b.vz += (wc.flowZ || 0) * 1.65 * stepDt;
                      b.vx *= Math.max(0, 1 - dragW * 0.85 * stepDt); b.vz *= Math.max(0, 1 - dragW * 0.85 * stepDt);
                      b.vy += springB * stepDt; b.vy *= Math.max(0, 1 - dragW * 2.1 * stepDt);
                      var wb = waterBindings.get(s.id);
                      if (wb) { wb.uniforms.uPlayerPos.value.set(bCx, wSurfY, bCz); }
                      if (!activeSim.inWaterObjects.has(b.id)) {
                        activeSim.inWaterObjects.add(b.id);
                        if (wb) wb.uniforms.uSplashTime.value = activeSim.elapsedTime;
                        burstParticles3D(bCx, wSurfY + 0.25, bCz, 14, { colorStart: '#e0f2fe', colorEnd: wc.shallowColor || '#38bdf8', speedMin: 30, speedMax: 85, sizeStart: 0.3, lifetime: 0.52, textureAssetId: wc.splashTextureAssetId || undefined });
                      }
                    }
                  }
                  return;
                }
                var sP3d = s.source.physics3d || {};
                var isTri = sP3d.shape === 'mesh_exact' || (sm3 && (sm3.shape === 'arch' || sm3.shape === 'stairs' || (sm3.shape === 'ramp' && Math.abs((sw.ry || 0) % 360) > 1)));
                if (isTri) {
                  var tri = trimeshCache.get(s.id);
                  if (tri === undefined) { tri = buildWorldTrimeshForObject({ source: s.source, t3: sw }); trimeshCache.set(s.id, tri); }
                  if (tri) {
                    var tres = resolveBodyVsTrimesh(bCx, bCy, bCz, ax, ay, az, tri);
                    if (tres.collided) {
                      b.t3.x += tres.dx; b.t3.y += tres.dy; b.t3.z += tres.dz;
                      var isPasTri = !isControlledActorBody3D(b, primaryPlayer3d ? primaryPlayer3d.id : null, activeSim.mountedVehicleId);
                      var restTri = Math.max(0, Math.min(0.92, Number(bP3d.restitution !== undefined ? bP3d.restitution : 0)));
                      if (tres.hitFloor) {
                        if (b.vy < 0) b.vy = isPasTri && Math.abs(b.vy) > 0.9 && restTri > 0.05 ? -b.vy * restTri : 0;
                        b.isGrounded = true;
                      }
                      if (tres.hitCeiling && b.vy > 0) b.vy = 0;
                      if (tres.hitWall && (tres.wallNx || tres.wallNz)) {
                        var vnT = b.vx * tres.wallNx + b.vz * tres.wallNz;
                        if (vnT < 0) {
                          var bncT = isPasTri && Math.abs(vnT) > 0.6 ? restTri : 0;
                          b.vx -= (1 + bncT) * vnT * tres.wallNx; b.vz -= (1 + bncT) * vnT * tres.wallNz;
                        }
                      }
                      curCollisions.add([b.id, s.id].sort().join('|'));
                    }
                    return;
                  }
                }
                var bx = (sP3d.shape === 'sphere' && sP3d.radius) ? sP3d.radius : (sP3d.halfExtents && sP3d.halfExtents.x) || Math.max(0.2, Math.abs(sw.sx) * 0.5);
                var by = (sP3d.shape === 'sphere' && sP3d.radius) ? sP3d.radius : (sP3d.halfExtents && sP3d.halfExtents.y) || Math.max(0.1, Math.abs(sw.sy) * 0.5);
                var bz = (sP3d.shape === 'sphere' && sP3d.radius) ? sP3d.radius : (sP3d.halfExtents && sP3d.halfExtents.z) || Math.max(0.2, Math.abs(sw.sz) * 0.5);
                var solOff = getColliderOffset3D(sw, sP3d.offset);
                var sCx = sw.x + solOff.x, sCy = sw.y + solOff.y, sCz = sw.z + solOff.z;
                if (sm3 && sm3.shape === 'ramp') {
                  if (bCx + ax > sCx - bx && bCx - ax < sCx + bx && bCz + az > sCz - bz && bCz - az < sCz + bz) {
                    var frac = Math.max(0, Math.min(1, (bCx - (sCx - bx)) / Math.max(0.01, bx * 2)));
                    var rTop = sCy + by - frac * (by * 2);
                    if (bCy - ay <= rTop + 0.15 && bCy >= sCy - by) { b.t3.y = rTop + ay - bodyOff.y; if (b.vy < 0) b.vy = 0; b.isGrounded = true; curCollisions.add([b.id, s.id].sort().join('|')); }
                  }
                  return;
                }
                var ores = resolveBodyVsOBB3D(bCx, bCy, bCz, ax, ay, az, sCx, sCy, sCz, bx, by, bz, sw.rx || 0, sw.ry || 0, sw.rz || 0, (b.source.physics3d && b.source.physics3d.shape) || 'capsule');
                if (ores.collided) {
                  b.t3.x += ores.dx; b.t3.y += ores.dy; b.t3.z += ores.dz;
                  var isPasObb = !isControlledActorBody3D(b, primaryPlayer3d ? primaryPlayer3d.id : null, activeSim.mountedVehicleId);
                  var restObb = Math.max(0, Math.min(0.92, Number(bP3d.restitution !== undefined ? bP3d.restitution : 0)));
                  if (ores.hitFloor) {
                    if (b.vy < 0) b.vy = isPasObb && Math.abs(b.vy) > 0.9 && restObb > 0.05 ? -b.vy * restObb : 0;
                    b.isGrounded = true;
                  }
                  if (ores.hitCeiling && b.vy > 0) b.vy = 0;
                  if (ores.hitWall && (ores.wallNx || ores.wallNz)) {
                    var vnO = b.vx * ores.wallNx + b.vz * ores.wallNz;
                    if (vnO < 0) {
                      var bncO = isPasObb && Math.abs(vnO) > 0.6 ? restObb : 0;
                      b.vx -= (1 + bncO) * vnO * ores.wallNx; b.vz -= (1 + bncO) * vnO * ores.wallNz;
                    }
                  }
                  curCollisions.add([b.id, s.id].sort().join('|'));
                }
              });
              for (var tbi = 0; tbi < treeTrunkColliders3D.length; tbi++) {
                var tcB = treeTrunkColliders3D[tbi];
                var bCxT = b.t3.x + bodyOff.x, bCyT = b.t3.y + bodyOff.y, bCzT = b.t3.z + bodyOff.z;
                if (bCyT + ay <= tcB.cy - tcB.halfHeight || bCyT - ay >= tcB.cy + tcB.halfHeight) continue;
                var dxTB = bCxT - tcB.cx, dzTB = bCzT - tcB.cz, dXZB = Math.hypot(dxTB, dzTB);
                var minRB = tcB.radius + Math.max(ax, az) * 0.78;
                if (dXZB < minRB) {
                  var topYT = tcB.cy + tcB.halfHeight;
                  if (bCyT - ay >= topYT - 0.28 && b.vy <= 0) {
                    b.t3.y = topYT + ay - bodyOff.y; b.vy = 0; b.isGrounded = true;
                  } else {
                    var nxTB = dXZB > 1e-4 ? dxTB / dXZB : 1, nzTB = dXZB > 1e-4 ? dzTB / dXZB : 0;
                    var pushTB = minRB - dXZB;
                    b.t3.x += nxTB * pushTB; b.t3.z += nzTB * pushTB;
                    var vnTB = b.vx * nxTB + b.vz * nzTB;
                    if (vnTB < 0) { b.vx -= vnTB * nxTB; b.vz -= vnTB * nzTB; }
                  }
                }
              }
            }
            if (bInWater) {
              activeSim.inWaterObjects.add(b.id);
              activeSim.inWaterDepths.set(b.id, bMaxWDepth);
            } else {
              activeSim.inWaterObjects.delete(b.id);
              activeSim.inWaterDepths.delete(b.id);
            }
            applyDynamicRollingAndDamping3D(b, stepDt, primaryPlayer3d ? primaryPlayer3d.id : null, activeSim.mountedVehicleId);
            if (b.t3.y < -35) { b.t3.y = 4; b.vy = 0; }
          });

          var pIdDyn = primaryPlayer3d ? primaryPlayer3d.id : null;
          sortDynamicBodiesBottomUp3D(dynamicBodies);
          for (var dynIter = 0; dynIter < 5; dynIter++) {
            for (var diA = 0; diA < dynamicBodies.length; diA++) {
              var bodyA3 = dynamicBodies[diA];
              for (var diB = diA + 1; diB < dynamicBodies.length; diB++) {
                var bodyB3 = dynamicBodies[diB];
                if (resolveDynamicPair3D(bodyA3, bodyB3, pIdDyn, activeSim.mountedVehicleId, dynIter === 0)) {
                  curCollisions.add([bodyA3.id, bodyB3.id].sort().join('|'));
                }
              }
            }
          }
          for (var dcI = 0; dcI < dynamicBodies.length; dcI++) {
            var dBodyC = dynamicBodies[dcI];
            if (isControlledActorBody3D(dBodyC, pIdDyn, activeSim.mountedVehicleId)) continue;
            var heC = getDynamicHalfExtents3D(dBodyC);
            var offC = getColliderOffset3D(dBodyC.t3, dBodyC.source.physics3d && dBodyC.source.physics3d.offset);
            var gHC = groundHeightAt(objs, dBodyC.t3.x + offC.x, dBodyC.t3.z + offC.z);
            if (gHC !== null && Number.isFinite(gHC) && dBodyC.t3.y + offC.y - heC.y < gHC) {
              dBodyC.t3.y = gHC + heC.y - offC.y;
              if (dBodyC.vy < 0) dBodyC.vy = 0;
              dBodyC.isGrounded = true;
            }
          }

          for (var oi = 0; oi < objs.length; oi++) {
            var oa = objs[oi];
            if (!isWorldVisible3D(oa, objMapById3d) || (oa.type !== 'mesh_3d' && oa.type !== 'container')) continue;
            var oaScriptCollision = (oa.source.scriptBindings || []).some(function (b) {
              if (!b.enabled) return false;
              var sc = compiledScripts.get(b.scriptId);
              return Boolean(sc && sc.hooks && typeof sc.hooks.onCollisionEnter === 'function');
            });
            if (!oaScriptCollision && (!oa.source.physics3d || !oa.source.physics3d.isTrigger)) continue;
            var wA = getWorldT3(oa, objs);
            var hax = (oa.source.physics3d && oa.source.physics3d.halfExtents && oa.source.physics3d.halfExtents.x) || Math.max(0.2, Math.abs(wA.sx) * 0.5);
            var hay = (oa.source.physics3d && oa.source.physics3d.halfExtents && oa.source.physics3d.halfExtents.y) || Math.max(0.2, Math.abs(wA.sy) * 0.5);
            var haz = (oa.source.physics3d && oa.source.physics3d.halfExtents && oa.source.physics3d.halfExtents.z) || Math.max(0.2, Math.abs(wA.sz) * 0.5);
            for (var oj = 0; oj < objs.length; oj++) {
              if (oi === oj) continue;
              var ob = objs[oj];
              if (!isWorldVisible3D(ob, objMapById3d) || (ob.type !== 'mesh_3d' && ob.type !== 'container') || (ob.source.mesh3d && ob.source.mesh3d.shape === 'plane')) continue;
              var wB = getWorldT3(ob, objs);
              var hbx = (ob.source.physics3d && ob.source.physics3d.halfExtents && ob.source.physics3d.halfExtents.x) || Math.max(0.2, Math.abs(wB.sx) * 0.5);
              var hby = (ob.source.physics3d && ob.source.physics3d.halfExtents && ob.source.physics3d.halfExtents.y) || Math.max(0.2, Math.abs(wB.sy) * 0.5);
              var hbz = (ob.source.physics3d && ob.source.physics3d.halfExtents && ob.source.physics3d.halfExtents.z) || Math.max(0.2, Math.abs(wB.sz) * 0.5);
              if (Math.abs(wA.x - wB.x) < hax + hbx && Math.abs(wA.y - wB.y) < hay + hby && Math.abs(wA.z - wB.z) < haz + hbz) {
                curCollisions.add([oa.id, ob.id].sort().join('|'));
              }
            }
          }

          curCollisions.forEach(function (pair) {
            var ps = pair.split('|'), oA = objs.find(function (o) { return o.id === ps[0]; }), oB = objs.find(function (o) { return o.id === ps[1]; });
            if (!oA || !oB) return;
            runMechanics3D('collision.stay', oA, oB);
            runMechanics3D('collision.stay', oB, oA);
            if (!activeSim.prevCollisions.has(pair)) {
              runMechanics3D('collision.enter', oA, oB);
              runMechanics3D('collision.enter', oB, oA);
              var colApi = makeScriptApi3D(stepDt);
              (oA.source.scriptBindings || []).forEach(function (b) {
                if (!b.enabled) return;
                var sc = compiledScripts.get(b.scriptId);
                if (sc && sc.hooks && typeof sc.hooks.onCollisionEnter === 'function') {
                  var mPrm = Object.assign({}, sc.hooks.params || {}, b.params || {});
                  try { sc.hooks.onCollisionEnter(makeScriptHandle3D(oA, mPrm), makeScriptHandle3D(oB, {}), colApi); } catch (err) { logScriptError3D('onCol:' + b.id, sc.name, err); }
                }
              });
              (oB.source.scriptBindings || []).forEach(function (b) {
                if (!b.enabled) return;
                var sc = compiledScripts.get(b.scriptId);
                if (sc && sc.hooks && typeof sc.hooks.onCollisionEnter === 'function') {
                  var mPrm = Object.assign({}, sc.hooks.params || {}, b.params || {});
                  try { sc.hooks.onCollisionEnter(makeScriptHandle3D(oB, mPrm), makeScriptHandle3D(oA, {}), colApi); } catch (err) { logScriptError3D('onCol:' + b.id, sc.name, err); }
                }
              });
            }
          });
          activeSim.prevCollisions.forEach(function (prevPair) {
            if (!curCollisions.has(prevPair)) {
              var eps = prevPair.split('|'), eA = objs.find(function (o) { return o.id === eps[0]; }), eB = objs.find(function (o) { return o.id === eps[1]; });
              if (eA && eB) {
                runMechanics3D('collision.exit', eA, eB);
                runMechanics3D('collision.exit', eB, eA);
              }
            }
          });
          activeSim.prevCollisions = curCollisions;

          runMechanics3D('tick');
          runMechanics3D('timer.elapsed', undefined, undefined, { dt: stepDt });
          var specialAdapter3d = make3DRulesAdapter();
          (currentScene.mechanics || []).forEach(function (ms3) {
            if (!ms3.trigger || ms3.trigger.event === 'rule.subroutine' || ms3.trigger.event === 'timer.elapsed') return;
            var sp3 = nxCheckSpecialTrigger(ms3, rulesStore3D, specialAdapter3d, stepDt, {
              isKeyDown: function (k) { return heldKeys.has(k); },
              wasKeyDown: function (k) { return heldKeys.has(k) && !jpStep.has(k); },
              player: primaryPlayer3d ? wrapRuleObj3D(primaryPlayer3d) : null
            });
            if (sp3 && sp3.matched) {
              if (sp3.pairs && sp3.pairs.length > 0) {
                sp3.pairs.forEach(function (pr) { nxExecuteMechanicWithBranches(ms3, specialAdapter3d, { owner: pr.owner, other: pr.other }); });
              } else {
                nxExecuteMechanicWithBranches(ms3, specialAdapter3d, { owner: primaryPlayer3d ? wrapRuleObj3D(primaryPlayer3d) : undefined });
              }
            } else if (ms3.trigger.event === 'area.enter' || ms3.trigger.event === 'area.exit') {
              var aSrc3 = ms3.trigger.sourceObjectId ? wrapRuleObj3D(objs.find(function (x) { return x.id === ms3.trigger.sourceObjectId; })) : (primaryPlayer3d ? wrapRuleObj3D(primaryPlayer3d) : null);
              var aTgt3 = ms3.trigger.target ? specialAdapter3d.resolveObject(ms3.trigger.target) : null;
              if (aSrc3 && aTgt3 && aSrc3.id !== aTgt3.id) {
                var ak3 = ms3.id + ':' + aSrc3.id + ':' + aTgt3.id;
                var in3 = specialAdapter3d.isInArea(aSrc3, ms3.trigger.target);
                var had3 = rulesStore3D.activeAreas.has(ak3);
                if (in3) rulesStore3D.activeAreas.set(ak3, true); else rulesStore3D.activeAreas.delete(ak3);
                if ((ms3.trigger.event === 'area.enter' && in3 && !had3) || (ms3.trigger.event === 'area.exit' && !in3 && had3)) {
                  nxExecuteMechanicWithBranches(ms3, specialAdapter3d, { owner: aSrc3, other: aTgt3 });
                }
              }
            }
          });
          jpStep.forEach(function (k) {
            runMechanics3D('input.pressed', undefined, undefined, { key: k });
            runMechanics3D('input.anyKey', undefined, undefined, { key: k });
          });
          heldKeys.forEach(function (hk) {
            runMechanics3D('input.held', undefined, undefined, { key: hk });
          });
          if (fixedStepCount === 1 && releasedKeys3D.size > 0) {
            releasedKeys3D.forEach(function (rk) { runMechanics3D('input.released', undefined, undefined, { key: rk }); });
            releasedKeys3D.clear();
          }
          objs.forEach(function (mo) {
            if (!mo.visible) return;
            var wasG = Boolean(mo._prevGrounded3d), curG = Boolean(mo.isGrounded);
            if (!wasG && curG) runMechanics3D('movement.landed', mo);
            if (wasG && !curG && mo.vy > 0.5) runMechanics3D('movement.jumped', mo);
            if (!curG && mo.vy < -0.5) runMechanics3D('movement.falling', mo);
            if (mo.onWall) runMechanics3D('movement.wallTouch', mo);
            if (mo.onCeiling) runMechanics3D('movement.ceilingTouch', mo);
            mo._prevGrounded3d = curG;
            if (mo._prevHpMech !== undefined && mo._prevHpMech !== mo.hp) {
              runMechanics3D('health.changed', mo);
              var hPct = (mo.hp / Math.max(1, mo.maxHp || 100)) * 100;
              if (hPct <= 25 && mo.hp > 0) { runMechanics3D('health.lowPct', mo); runMechanics3D('health.below', mo); }
              if (mo.hp >= (mo.maxHp || 100)) runMechanics3D('health.full', mo);
              if (mo.hp <= 0) runMechanics3D('health.zero', mo);
            }
            mo._prevHpMech = mo.hp;
          });
          variables.forEach(function (valNow, vName) {
            var valPrev = rulesStore3D.prevVariables.get(vName);
            if (valNow !== valPrev) {
              runMechanics3D('variable.changed', undefined, undefined, { variable: vName });
              rulesStore3D.prevVariables.set(vName, valNow);
            }
          });
          while (rulesStore3D.eventQueue.length > 0) {
            var evQ = rulesStore3D.eventQueue.shift();
            if (evQ && evQ.event) runMechanics3D(evQ.event, evQ.owner, evQ.other, evQ.extra);
          }
          while (activeSim.queuedEvents.length > 0) { runMechanics3D('custom.event', undefined, undefined, { eventName: activeSim.queuedEvents.shift() }); }

          var stepScriptApi = makeScriptApi3D(stepDt);
          (currentScene.scriptIds || []).forEach(function (sid) {
            var se = compiledScripts.get(sid);
            if (se && se.hooks && typeof se.hooks.onUpdate === 'function') {
              try { se.hooks.onUpdate(makeSceneScriptHandle3D(sid, Object.assign({}, se.hooks.params || {})), stepDt, stepScriptApi); } catch (err) { logScriptError3D('onUpdSc:' + sid, se.name, err); }
            }
          });
          objs.forEach(function (o) {
            if (!isWorldVisible3D(o, objMapById3d)) return;
            if (activeStreamState3D) {
              var actSc = activeStreamState3D.objectActivity.get(o.id) || 'near';
              if (actSc === 'far' || actSc === 'unloaded') return;
              if (actSc === 'medium' && (activeStreamState3D.frameIndex % 3) !== 0) return;
            }
            (o.source.scriptBindings || []).forEach(function (b) {
              if (!b.enabled) return;
              var sc = compiledScripts.get(b.scriptId);
              if (sc && sc.hooks && typeof sc.hooks.onUpdate === 'function') {
                var mPrm = Object.assign({}, sc.hooks.params || {}, b.params || {});
                try { sc.hooks.onUpdate(makeScriptHandle3D(o, mPrm), stepDt, stepScriptApi); } catch (err) { logScriptError3D('onUpd:' + b.id, sc.name, err); }
              }
            });
          });
        }
        if (fixedStepCount > 0) justPressed.clear();

        var player = primaryPlayer3d || objs[0];
        var playerWorld = player ? getWorldT3(player, objs) : null;
        if (foliageBindings.size > 0) {
          _rtVegCands.length = 0;
          for (var vci = 0; vci < objs.length; vci++) {
            var vo = objs[vci];
            if (!isWorldVisible3D(vo, objMapById3d)) continue;
            var vw = getWorldT3(vo, objs);
            var vSrc = vo.source || {};
            var isVPlr = Boolean(player && vo.id === player.id);
            var isVDyn = Boolean(isVPlr || (vSrc.vehicle && vSrc.vehicle.enabled) || (vSrc.aiAgent && vSrc.aiAgent.enabled) || (vSrc.physics3d && vSrc.physics3d.bodyType === 'dynamic') || (vSrc.components && vSrc.components.some(function (c) { return c.enabled && (c.type === 'chase_player' || c.type === 'patrol' || c.type === 'wander' || c.type === 'ai.enemy_chaser'); })));
            var vsx = Math.abs(vw.sx || 1), vsz = Math.abs(vw.sz || 1);
            _rtVegCands.push({ id: vo.id, x: vw.x, y: vw.y, z: vw.z, radius: Math.max(0.55, Math.min(3.5, Math.max(vsx, vsz) * 0.75)), isPlayer: isVPlr, isDynamic: isVDyn });
          }
          foliageBindings.forEach(function (fb) {
            var fResCfg = fb.resolvedConfig || { interactionMode: 'player_auto', interactionTargetIds: [] };
            var fActors = nxResolveVegInteractingActors(fResCfg, _rtVegCands);
            fb.update(activeSim.elapsedTime, dt, camera.position, fActors, camera);
          });
        }
        if (playerWorld) {
          waterBindings.forEach(function (wb) { wb.uniforms.uTime.value = activeSim.elapsedTime; wb.uniforms.uPlayerPos.value.set(playerWorld.x, playerWorld.y, playerWorld.z); });
          if (activeSim.mpSocket && activeSim.mpSocket.readyState === 1 && now - (activeSim.mpLastSend || 0) >= 80) {
            activeSim.mpLastSend = now;
            try {
              activeSim.mpSocket.send(JSON.stringify({
                type: 'state_update',
                roomId: activeSim.mpRoomId || 'sala_global',
                playerId: activeSim.mpPlayerId,
                x: playerWorld.x, y: playerWorld.y, z: playerWorld.z,
                rotY: player.t3.ry || 0, vx: player.vx || 0, vy: player.vy || 0, vz: player.vz || 0,
                animState: player.currentAnimState || 'Idle',
                sceneId: currentScene.id
              }));
            } catch (_) {}
          }
        }

        var actorRad = player ? Math.max(0.45, Math.max(Math.abs(playerWorld.sx || 1), Math.abs(playerWorld.sz || 1)) * 0.5) : 0.75;
        var actorHH = player ? Math.max(0.75, Math.abs(playerWorld.sy || 1.6) * 0.5) : 0.95;
        var baseActorPush = playerWorld ? { x: playerWorld.x, y: playerWorld.y, z: playerWorld.z, radius: actorRad, halfHeight: actorHH } : null;
        activeSim.softBodySims.forEach(function (sbSim, id) {
          var sbOwner = objMapById3d.get(id);
          var sbVis = sbOwner ? isWorldVisible3D(sbOwner, objMapById3d) : true;
          var sbEntry = softBodyMeshes.get(id);
          if (!sbEntry || !sbEntry.deformer) return;
          if (sbEntry.deformer.skeletonHelper) sbEntry.deformer.skeletonHelper.visible = sbVis;
          if (!sbVis) return;
          var ownerNode = sbEntry.deformer.ownerRoot;
          if (sbOwner && ownerNode && !(ownerNode.userData && ownerNode.userData.boneAttached)) {
            ownerNode.position.set(sbOwner.t3.x, sbOwner.t3.y, sbOwner.t3.z);
            ownerNode.rotation.set(sbOwner.t3.rx * DEG2RAD, sbOwner.t3.ry * DEG2RAD, sbOwner.t3.rz * DEG2RAD, (sbOwner.source.vehicle && sbOwner.source.vehicle.enabled) ? 'YXZ' : 'XYZ');
            ownerNode.scale.set(safeScale3D(sbOwner.t3.sx), safeScale3D(sbOwner.t3.sy), safeScale3D(sbOwner.t3.sz));
            ownerNode.updateMatrixWorld(true);
            ownerNode.getWorldPosition(_sbSyncPos3D);
            ownerNode.getWorldQuaternion(_sbSyncQuat3D);
            _sbSyncRigid3D.compose(_sbSyncPos3D, _sbSyncQuat3D, _sbUnitOne3D);
            syncSoftBodyPinnedOrigin(sbSim, _sbSyncPos3D.x, _sbSyncPos3D.y, _sbSyncPos3D.z, sbOwner.t3.ry || 0, _sbSyncRigid3D.elements);
          } else if (sbOwner) {
            syncSoftBodyPinnedOrigin(sbSim, sbOwner.t3.x, sbOwner.t3.y, sbOwner.t3.z, sbOwner.t3.ry || 0);
          }
          var sbCfgEx = sbOwner && sbOwner.source && sbOwner.source.softBody;
          var sbTIds = (sbCfgEx && sbCfgEx.collisionTargetIds) || [];
          var sbCMode = (sbCfgEx && sbCfgEx.collisionMode) || (sbTIds.length > 0 ? 'selected' : 'all_solids');
          var sbActPush = sbCMode === 'floor_only' ? null : baseActorPush;
          if (sbCMode === 'selected' && sbTIds.length > 0 && player) {
            sbActPush = sbTIds.indexOf(player.id) >= 0 ? baseActorPush : null;
          }
          var sbObstacles = sbOwner ? buildSoftBodyObstacles3D(sbOwner, sbCfgEx, objs, player ? player.id : null) : [];
          stepSoftBody(sbSim, dt, function (wx, wz) { return groundHeightAt(objs, wx, wz); }, sbActPush, sbObstacles);
          syncObjectToSoftBodyDeformer3D(sbEntry.deformer, sbSim);
        });

        // Seguir Spline 3D en objetos no-vehículo + Ondas Pooled + Estelas Ribbon detrás de botes y entidades
        objs.forEach(function (so) {
          var soVis = isWorldVisible3D(so, objMapById3d);
          if (soVis && so.source.followSplineId && !(so.source.vehicle && so.source.vehicle.enabled) && currentScene.splines3d) {
            var sp3 = currentScene.splines3d.find(function (sp) { return sp.id === so.source.followSplineId; });
            if (sp3 && sp3.points && sp3.points.length >= 2) {
              var ct = activeSim.splineProgress.get(so.id) || 0;
              var nt = sp3.closed ? (ct + Math.max(0.02, (so.source.followSplineSpeed || 6) * 0.015) * dt) % 1 : Math.min(1, ct + Math.max(0.02, (so.source.followSplineSpeed || 6) * 0.015) * dt);
              activeSim.splineProgress.set(so.id, nt);
              var spt = sampleSpline3D(sp3.points, sp3.closed, nt);
              so.t3.x = spt.x; so.t3.y = spt.y; so.t3.z = spt.z;
              so.t3.ry = Math.atan2(spt.tx, spt.tz) / DEG2RAD;
            }
          }
          if (soVis && so.source.mesh3d && so.source.mesh3d.shape === 'water' && so.source.mesh3d.waterConfig) {
            var wc3 = so.source.mesh3d.waterConfig;
            if (wc3.preset === 'waterfall') {
              var mistAmt = wc3.waterfallMistIntensity !== undefined ? wc3.waterfallMistIntensity : 1.25;
              if (mistAmt > 0.05 && Math.random() < Math.min(0.65, dt * 16 * mistAmt)) {
                var hwM = Math.max(1, (wc3.width || 8) * 0.5 * Math.abs(so.t3.sx || 1));
                var hhM = Math.max(1, (wc3.depth || 12) * 0.5 * Math.abs(so.t3.sy || 1));
                var spXM = (Math.random() - 0.5) * hwM * 1.6;
                var cOffM = (wc3.waterfallCurve !== undefined ? wc3.waterfallCurve : 0.45) * 1.2;
                burstParticles3D(so.t3.x + spXM, so.t3.y - hhM + 0.3, so.t3.z + cOffM, 2, {
                  colorStart: '#f0f9ff', colorEnd: '#bae6fd', speedMin: 12, speedMax: 36, spreadDeg: 140,
                  gravity: -25, sizeStart: 0.45, sizeEnd: 1.1, lifetime: 0.85, blendAlpha: 0.42,
                  textureAssetId: wc3.splashTextureAssetId || undefined
                });
              }
              return;
            }
            var hasAllowW = Boolean(wc3.interactingEntities && wc3.interactingEntities.length > 0);
            if (hasAllowW) {
              _rtWaterAllowSet.clear();
              for (var wai = 0; wai < wc3.interactingEntities.length; wai++) _rtWaterAllowSet.add(wc3.interactingEntities[wai]);
            }
            objs.forEach(function (ent) {
              if (!isWorldVisible3D(ent, objMapById3d) || ent.id === so.id || (ent.type !== 'mesh_3d' && !(ent.source.vehicle && ent.source.vehicle.enabled))) return;
              if (hasAllowW && !_rtWaterAllowSet.has(ent.id)) return;
              var spdE = Math.hypot(ent.vx || 0, ent.vz || 0);
              if (!hasAllowW && spdE < 0.05 && !(ent.source.vehicle && ent.source.vehicle.vehicleKind === 'boat')) return;
              var wyE = sampleWaterWaveHeightAt(so.t3.x, so.t3.y, so.t3.z, wc3, ent.t3.x, ent.t3.z, activeSim.elapsedTime);
              var trkKey = so.id + ':' + ent.id;
              var prevTrk = activeSim.waterTrackers.get(trkKey) || { inside: false, rippleCooldown: 0 };
              var hyE = (ent.source.physics3d && ent.source.physics3d.halfExtents && ent.source.physics3d.halfExtents.y) || Math.max(0.2, Math.abs(ent.t3.sy || 1) * 0.5);
              var isInW = wyE !== null && ent.t3.y - hyE <= wyE + 0.35;
              prevTrk.rippleCooldown = Math.max(0, prevTrk.rippleCooldown - dt);
              function triggerRipple3D(rx, ry, rz, maxSc, isSplash) {
                var sl = ripplePool3D.find(function (r) { return !r.active; }) || ripplePool3D[0];
                if (sl) {
                  sl.active = true; sl.x = rx; sl.y = ry + 0.04; sl.z = rz; sl.age = 0; sl.maxAge = isSplash ? 1.4 : 1.15; sl.scale = 0.1; sl.maxScale = maxSc; sl.opacity = 0.85;
                  var rAid = isSplash ? wc3.splashTextureAssetId : wc3.rippleTextureAssetId;
                  var desiredT = (rAid && (assetMap.has(rAid) || OFFLINE_ASSETS[rAid]))
                    ? loadTexture3D(rAid, function (t) { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; })
                    : (isSplash ? getProcWaterSplashTex() : getProcWaterRippleTex());
                  if (sl.mesh.material.map !== desiredT) {
                    var hadRMap = Boolean(sl.mesh.material.map);
                    sl.mesh.material.map = desiredT;
                    if (hadRMap !== Boolean(desiredT)) sl.mesh.material.needsUpdate = true;
                  }
                }
              }
              if (isInW && !prevTrk.inside && wyE !== null) {
                triggerRipple3D(ent.t3.x, wyE, ent.t3.z, 3.2, true);
                burstParticles3D(ent.t3.x, wyE + 0.25, ent.t3.z, 12, { colorStart: '#e0f2fe', speedMin: 28, speedMax: 78, sizeStart: 0.3, lifetime: 0.55, textureAssetId: wc3.splashTextureAssetId || undefined });
                prevTrk.rippleCooldown = 0.25;
              } else if (isInW && spdE > 0.1 && prevTrk.rippleCooldown <= 0 && wyE !== null) {
                triggerRipple3D(ent.t3.x, wyE, ent.t3.z, 2.7, false);
                prevTrk.rippleCooldown = 0.25;
              }
              prevTrk.inside = isInW;
              activeSim.waterTrackers.set(trkKey, prevTrk);
              if (wc3.enableWakeTrail !== false && wyE !== null) {
                var wYaw = (ent.t3.ry || 0) * DEG2RAD;
                var trailObj = wakeTrails3D.get(trkKey);
                if (!trailObj) {
                  var MAX_TP = 32;
                  var tPos = new Float32Array(MAX_TP * 2 * 3);
                  var tGeo = new THREE.BufferGeometry();
                  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
                  var tIndices = new Uint16Array((MAX_TP - 1) * 6);
                  for (var qInit = 0; qInit < MAX_TP - 1; qInit++) {
                    var ia0 = qInit * 2, ib0 = ia0 + 1, ic0 = ia0 + 2, id0 = ia0 + 3, iBase = qInit * 6;
                    tIndices[iBase] = ia0; tIndices[iBase + 1] = ic0; tIndices[iBase + 2] = ib0;
                    tIndices[iBase + 3] = ib0; tIndices[iBase + 4] = ic0; tIndices[iBase + 5] = id0;
                  }
                  tGeo.setIndex(new THREE.BufferAttribute(tIndices, 1));
                  tGeo.setDrawRange(0, 0);
                  var tMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide });
                  var tMesh = new THREE.Mesh(tGeo, tMat);
                  tMesh.frustumCulled = false;
                  tMesh.visible = false;
                  worldGroup.add(tMesh);
                  trailObj = { points: [], timer: 0, mesh: tMesh, posArr: tPos, maxPts: MAX_TP };
                  wakeTrails3D.set(trkKey, trailObj);
                }
                trailObj.timer += dt;
                if (spdE > 0.15 && (trailObj.points.length === 0 || trailObj.timer >= 0.06)) {
                  trailObj.timer = 0;
                  var hwTr = Math.max(0.45, ((ent.source.physics3d && ent.source.physics3d.halfExtents && ent.source.physics3d.halfExtents.x) || Math.abs(ent.t3.sx || 1) * 0.5) * 0.85);
                  trailObj.points.unshift({ x: ent.t3.x, y: wyE + 0.05, z: ent.t3.z, nx: Math.cos(wYaw) * hwTr, nz: -Math.sin(wYaw) * hwTr, age: 0 });
                  if (trailObj.points.length > trailObj.maxPts) trailObj.points.pop();
                }
                for (var piT = trailObj.points.length - 1; piT >= 0; piT--) {
                  trailObj.points[piT].age += dt;
                  if (trailObj.points[piT].age > 1.8) trailObj.points.splice(piT, 1);
                }
                if (trailObj.points.length >= 2) {
                  var arrT = trailObj.posArr, cntT = trailObj.points.length;
                  for (var kT = 0; kT < cntT; kT++) {
                    var tp = trailObj.points[kT], wMul = 1 + (tp.age / 1.8) * 1.4;
                    var i6 = kT * 6;
                    arrT[i6] = tp.x - tp.nx * wMul; arrT[i6 + 1] = tp.y; arrT[i6 + 2] = tp.z - tp.nz * wMul;
                    arrT[i6 + 3] = tp.x + tp.nx * wMul; arrT[i6 + 4] = tp.y; arrT[i6 + 5] = tp.z + tp.nz * wMul;
                  }
                  trailObj.mesh.geometry.attributes.position.needsUpdate = true;
                  trailObj.mesh.geometry.setDrawRange(0, (cntT - 1) * 6);
                  trailObj.mesh.visible = true;
                } else {
                  trailObj.mesh.visible = false;
                }
              }
            });
          }
        });
        for (var rStep = 0; rStep < ripplePool3D.length; rStep++) {
          var rpS = ripplePool3D[rStep];
          if (!rpS.active) { rpS.mesh.visible = false; continue; }
          rpS.age += dt;
          if (rpS.age >= rpS.maxAge) { rpS.active = false; rpS.mesh.visible = false; continue; }
          var rf = rpS.age / rpS.maxAge;
          rpS.scale = 0.1 + (rpS.maxScale - 0.1) * rf;
          rpS.opacity = 0.85 * (1 - rf);
          rpS.mesh.visible = true;
          rpS.mesh.position.set(rpS.x, rpS.y, rpS.z);
          rpS.mesh.scale.set(rpS.scale, 1, rpS.scale);
          rpS.mesh.material.opacity = rpS.opacity;
        }

        footprintSystems3D.forEach(function (fpSys, fpId) {
          var fpOwner = objMapById3d.get(fpId);
          var fpCfg = fpOwner && fpOwner.source && fpOwner.source.footprintTrail;
          if (!fpOwner || !fpCfg || !fpCfg.enabled || !isWorldVisible3D(fpOwner, objMapById3d)) {
            fpSys.meshes.forEach(function (m) { m.visible = false; });
            return;
          }
          var sampledG3 = sampleFootprintGround3D(objs, fpOwner.t3.x, fpOwner.t3.z, fpOwner.t3.y, fpId);
          var gY = sampledG3.groundY;
          var gNorm = sampledG3.normal;
          var surfKind = sampledG3.surfaceKind;
          var fpRes = stepFootprintTrail3D(fpSys.state, {
            x: fpOwner.t3.x, y: fpOwner.t3.y, z: fpOwner.t3.z,
            vx: fpOwner.vx || 0, vz: fpOwner.vz || 0, yawDeg: fpOwner.t3.ry || 0,
            isGrounded: Boolean(fpOwner.isGrounded) || (sampledG3.surfaceObjectId !== null && Math.abs(fpOwner.t3.y - gY) <= Math.max(0.65, Math.abs(fpOwner.t3.sy || 1) * 0.65)),
            surfaceKind: surfKind, surfaceObjectId: sampledG3.surfaceObjectId, onSoftBody: false, groundY: gY, normal: gNorm
          }, fpCfg, dt);
          if (fpRes.spawned && fpCfg.emitStepParticles !== false) {
            var pColF = fpCfg.particleColor || (surfKind === 'snow' ? '#f8fafc' : '#cbd5e1');
            var dustOrigs = (fpRes.spawnedDecals && fpRes.spawnedDecals.length > 0) ? fpRes.spawnedDecals : [{ x: fpRes.spawnX, y: fpRes.spawnY, z: fpRes.spawnZ }];
            dustOrigs.forEach(function (dor) {
              burstParticles3D(dor.x, dor.y + 0.1, dor.z, 5, {
                colorStart: pColF, colorEnd: pColF,
                speedMin: 20, speedMax: 44, spreadDeg: 135, gravity: 14,
                sizeStart: 3.6, sizeEnd: 0.9, lifetime: 0.55,
                blendAlpha: 0.72, additive: false, textureAssetId: '__proc_dust__'
              });
            });
          }
          for (var di = 0; di < fpSys.state.decals.length && di < fpSys.meshes.length; di++) {
            var dec = fpSys.state.decals[di], dm = fpSys.meshes[di];
            dm.visible = dec.active;
            if (!dec.active) continue;
            var sInfo3 = fpSys.slotTextures && fpSys.slotTextures.get(dec.slotKey);
            if (sInfo3 && dm.material.map !== sInfo3.tex) {
              var hadFMap = Boolean(dm.material.map);
              dm.material.map = sInfo3.tex;
              if (hadFMap !== Boolean(sInfo3.tex)) dm.material.needsUpdate = true;
            }
            dm.position.set(dec.x, dec.y, dec.z);
            fpNorm3D.set(dec.normalX, dec.normalY, dec.normalZ).normalize();
            fpSlopeQ3D.setFromUnitVectors(fpUp3D, fpNorm3D);
            fpYawQ3D.setFromAxisAngle(fpUp3D, dec.yawRad);
            dm.quaternion.copy(fpSlopeQ3D).multiply(fpYawQ3D);
            var xf3 = (sInfo3 && sInfo3.flipX) ? -1 : 1;
            dm.scale.set(dec.size * xf3, 1, dec.size * (dec.lengthScale || 1.35));
            dm.material.opacity = dec.opacity;
          }
        });

        objs.forEach(function (o) {
          if (!isWorldVisible3D(o, objMapById3d)) return;
          if (o.source.animStateMachine && o.source.animStateMachine.states && o.source.animStateMachine.states.length > 0) {
            var motionRef = o;
            if (Math.hypot(o.vx, o.vz) < 0.01 && o.source.parentId) {
              var pCurId = o.source.parentId, hop = 0;
              while (pCurId && hop < 8) {
                var pObj = objs.find(function (x) { return x.id === pCurId; });
                if (!pObj) break;
                if (Math.hypot(pObj.vx, pObj.vz) > 0.01 || Math.abs(pObj.vy) > 0.01 || pObj.isGrounded) { motionRef = pObj; break; }
                pCurId = pObj.source.parentId; hop++;
              }
            }
            o.animElapsed = (o.animElapsed || 0) + dt;
            var mmTrack = mixerMap.get(o.id);
            if (mmTrack && mmTrack.activeAction) {
              var clipObj = mmTrack.activeAction.getClip ? mmTrack.activeAction.getClip() : null;
              var clipDur = clipObj && clipObj.duration ? clipObj.duration : 0;
              if (clipDur > 0.01) {
                o.animProgress = Math.max(0, Math.min(1, mmTrack.activeAction.time / clipDur));
                if (o.animLoopMode === 'LoopOnce' && mmTrack.activeAction.time >= clipDur * 0.98) o.animFinished = true;
              }
            }
            var extProg3 = o.animProgress || 0;
            var prevSeen3 = o._lastSeenAnimProgress || 0;
            if (extProg3 === prevSeen3 && o.animElapsed > 0) {
              var estDur3 = 0.65 / Math.max(0.2, o.animTimeScale || 1);
              var fallbackProg3 = Math.min(1, o.animElapsed / estDur3);
              o.animProgress = fallbackProg3;
              if (o.animLoopMode === 'LoopOnce' && fallbackProg3 >= 0.99) o.animFinished = true;
            }
            o._lastSeenAnimProgress = o.animProgress || 0;
            var fsmWater = Boolean(activeSim.inWaterObjects.has(motionRef.id) || activeSim.inWaterObjects.has(o.id));
            var fsmWDepth = activeSim.inWaterDepths.has(motionRef.id) ? activeSim.inWaterDepths.get(motionRef.id) : (activeSim.inWaterDepths.get(o.id) || 0);
            var fsmRes = stepAnimFsm3d(o.source.animStateMachine, o.currentAnimState, { speed: Math.hypot(motionRef.vx, motionRef.vz), vy: motionRef.vy, isGrounded: motionRef.isGrounded, isInWater: fsmWater, waterDepth: fsmWDepth, animFinished: Boolean(o.animFinished), animProgress: o.animProgress || 0, heldKeys: heldKeys, justPressedKeys: fsmJustPressed, variables: variables });
            if (fsmRes && fsmRes.changed) {
              o.currentAnimState = fsmRes.stateName;
              o.activeClip = fsmRes.clipName;
              o.activeAnimAssetId = fsmRes.assetId || null;
              o.animTimeScale = fsmRes.timeScale || 1;
              o.animLoopMode = fsmRes.loopMode || 'LoopRepeat';
              o.blendDuration = fsmRes.blendDuration;
              o.animProgress = 0;
              o._lastSeenAnimProgress = 0;
              o.animElapsed = 0;
              o.animFinished = false;
            } else if (fsmRes && fsmRes.node && fsmRes.node.frameEvents && fsmRes.node.frameEvents.length > 0) {
              var totalF3 = Math.max(1, fsmRes.node.frameCount || 12);
              var curF3 = Math.floor((o.animProgress || 0) * totalF3) % totalF3;
              var feK3 = 'fe3d:' + o.id + ':' + fsmRes.node.id;
              var prevF3 = Math.floor(activeSim.mechanicTimers.has(feK3) ? activeSim.mechanicTimers.get(feK3) : -1);
              if (curF3 !== prevF3) {
                activeSim.mechanicTimers.set(feK3, curF3);
                var owFe = getWorldT3(o, objs);
                fsmRes.node.frameEvents.forEach(function (fe) {
                  if (fe.frameIndex === curF3) {
                    if (fe.eventName) activeSim.queuedEvents.push(fe.eventName);
                    if (fe.soundAssetId) playSfx(fe.soundAssetId, 0.9, owFe);
                  }
                });
              }
            }
          }
          var em = o.source.particleEmitter;
          if (em && em.enabled) {
            var layers = [em].concat((em.layers || []).filter(function (l) { return l && l.enabled !== false; }));
            layers.forEach(function (ly, lIdx) {
              var ageK = 'em3_age:' + o.id + ':' + lIdx;
              var emAge = (activeSim.mechanicTimers.get(ageK) || 0) + dt;
              activeSim.mechanicTimers.set(ageK, emAge);
              if ((ly.emitDelay || 0) > 0 && emAge < ly.emitDelay) return;
              var mergedLy = Object.assign({}, em, ly, { enabled: true });
              var ow = getWorldT3(o, objs);
              var pxE = ow.x + (ly.offsetX || 0) * 0.02, pyE = ow.y + (ly.offsetY || 0) * -0.02;
              var bK3 = 'em3_burst:' + o.id + ':' + lIdx;
              if ((ly.burstCount || 0) > 0 && !activeSim.mechanicTimers.has(bK3)) {
                activeSim.mechanicTimers.set(bK3, 1);
                burstParticles3D(pxE, pyE, ow.z, Math.min(300, Math.round(ly.burstCount)), mergedLy);
              }
              var tk = 'em3:' + o.id + ':' + lIdx;
              var acc = (activeSim.mechanicTimers.get(tk) || 0) + dt * Math.max(0.5, ly.rate || 15);
              var cnt = Math.floor(acc); activeSim.mechanicTimers.set(tk, acc - cnt);
              if (cnt > 0) burstParticles3D(pxE, pyE, ow.z, Math.min(64, cnt), mergedLy);
            });
          }
        });

        for (var pi = particles3D.length - 1; pi >= 0; pi--) {
          var pt = particles3D[pi];
          pt.age += dt;
          if (pt.age >= pt.maxAge) { particleGroup.remove(pt.mesh); particles3D.splice(pi, 1); continue; }
          var pRatio = Math.min(1, pt.age / Math.max(0.05, pt.maxAge));
          pt.vy -= (pt.gravity !== undefined ? pt.gravity : 9.8) * dt;
          if (pt.gravityX) pt.vx += pt.gravityX * dt;
          if (pt.drag > 0) {
            var dmp = Math.max(0, 1 - pt.drag * dt);
            pt.vx *= dmp; pt.vy *= dmp; pt.vz *= dmp;
          }
          if (pt.turbulence > 0) {
            var trb = pt.turbulence * 0.05;
            pt.vx += Math.sin(pt.age * 7.3 + pi) * trb * dt;
            pt.vz += Math.cos(pt.age * 6.1 + pi * 2) * trb * dt;
          }
          var spdMul = pt.speedCurve && pt.speedCurve.length >= 2 ? sampleVfxCurve3D(pt.speedCurve, pRatio, 1, 1) : 1;
          pt.mesh.position.x += pt.vx * spdMul * dt;
          pt.mesh.position.y += pt.vy * spdMul * dt;
          pt.mesh.position.z += pt.vz * spdMul * dt;
          var curSz = Math.max(0.02, sampleVfxCurve3D(pt.sizeCurve, pRatio, pt.sizeStart || 0.3, pt.sizeEnd || 0.06));
          pt.mesh.scale.set(curSz, pt.particleShape === 'liquid' && !pt.isSprite ? curSz * 1.45 : pt.particleShape === 'ring' && !pt.isSprite ? curSz * 0.25 : curSz, curSz);
          if (pt.mesh.material) {
            pt.mesh.material.opacity = Math.max(0, Math.min(1, sampleVfxCurve3D(pt.alphaCurve, pRatio, pt.alphaStart !== undefined ? pt.alphaStart : 0.9, pt.alphaEnd !== undefined ? pt.alphaEnd : 0)));
            pt.mesh.material.color.set(interpolateHexColor3D(pt.colorStart, pt.colorMid, pt.colorEnd, pRatio));
            if (pt.isSprite && pt.rotationSpeed) pt.mesh.material.rotation += pt.rotationSpeed * DEG2RAD * dt;
            if (pt.isSprite && pt.mesh.material.map && (pt.cols > 1 || pt.rows > 1)) {
              var totF = pt.cols * pt.rows;
              var fIdx = Math.floor(pt.age * pt.spritesheetFps) % totF;
              pt.mesh.material.map.offset.set((fIdx % pt.cols) / pt.cols, 1 - (Math.floor(fIdx / pt.cols) + 1) / pt.rows);
            }
          }
        }

        if (pendingBoneSockets3D.length > 0) {
          for (var bsi = pendingBoneSockets3D.length - 1; bsi >= 0; bsi--) {
            var bs = pendingBoneSockets3D[bsi];
            var pObjState = objs.find(function (o) { return o.id === bs.parentId; });
            if (!pObjState) {
              pendingBoneSockets3D.splice(bsi, 1);
              continue;
            }
            var pOuter = nodeMap3d.get(bs.parentId) || meshBindings.get(bs.parentId) || loadedRoots3D.get(bs.parentId);
            var pSearch = loadedRoots3D.get(bs.parentId) || pOuter;
            var cNode = nodeMap3d.get(bs.childId) || meshBindings.get(bs.childId);
            var bName = bs.obj.boneSocket && bs.obj.boneSocket.boneName;
            if (!bName) {
              pendingBoneSockets3D.splice(bsi, 1);
              continue;
            }
            if (pOuter && pSearch && cNode) {
              var foundBone = findBoneObjectInRoot3D(pSearch, bName);
              if (foundBone) {
                attachChildToBoneCompensated3D(pOuter, foundBone, cNode, bs.obj.transform3d || { sx: 1, sy: 1, sz: 1 }, bs.obj.boneSocket);
                cNode.userData.boneAttached = true;
                pendingBoneSockets3D.splice(bsi, 1);
              }
            }
          }
        }

        camera.updateMatrixWorld();
        _cullProjMat3D.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        _cullFrustum3D.setFromProjectionMatrix(_cullProjMat3D);

        objs.forEach(function (o) {
          var mesh = meshBindings.get(o.id);
          var vis = isWorldVisible3D(o, objMapById3d);
          if (vis && o.source && o.source.boneSocket && o.source.boneSocket.visibilityCondition) {
            vis = evaluateBoneSocketVisibility3D(o.source.boneSocket.visibilityCondition, variables, vis);
          }
          var lgtObj = lightBindings.get(o.id);
          if (lgtObj) {
            lgtObj.visible = vis;
            if (vis && o.source.light3d) {
              var lInt = Number(o.source.light3d.intensity);
              if (Number.isFinite(lInt)) lgtObj.intensity = Math.max(0, lInt);
              if (o.source.light3d.color) lgtObj.color.set(o.source.light3d.color);
            }
          }
          if (mesh) {
            if (vis && activeStreamState3D) {
              var actV = activeStreamState3D.objectActivity.get(o.id) || 'near';
              if (actV === 'unloaded' || (actV === 'far' && activeStreamState3D.cfg.enableHlod)) vis = false;
              else if (activeStreamState3D.culledObjectIds.has(o.id)) vis = false;
            }
            var opt = o.source.optimization;
            var lodEnt = lodBindings3D.get(o.id);
            var mShapeE = o.source && o.source.mesh3d && o.source.mesh3d.shape;
            var skipFrustE = mShapeE === 'terrain' || mShapeE === 'water' || mShapeE === 'grass_field' || Boolean(mesh.userData.boneAttached) || Boolean(o.source && o.source.softBody && o.source.softBody.enabled) || (opt && opt.frustumCulling === false);
            if (vis && !skipFrustE) {
              var cBoundsE = getLocalCullBounds3D(mesh);
              var wPoseE = hasParentInScene3d(o) ? getWorldT3(o, objs) : o.t3;
              var maxScE = Math.max(1.0, Math.abs(wPoseE.sx || 1), Math.abs(wPoseE.sy || 1), Math.abs(wPoseE.sz || 1));
              var worldRadiusE = Math.max(2.5, cBoundsE.r * maxScE * 1.35 + 1.5);
              _cullSphere3D.center.set(
                wPoseE.x + cBoundsE.cx * (wPoseE.sx || 1),
                wPoseE.y + cBoundsE.cy * (wPoseE.sy || 1),
                wPoseE.z + cBoundsE.cz * (wPoseE.sz || 1)
              );
              _cullSphere3D.radius = worldRadiusE;
              var distCamCullE = Math.hypot(_cullSphere3D.center.x - camera.position.x, _cullSphere3D.center.y - camera.position.y, _cullSphere3D.center.z - camera.position.z);
              if (distCamCullE > worldRadiusE + 8.0 && !_cullFrustum3D.intersectsSphere(_cullSphere3D)) vis = false;
            }
            if (vis && opt) {
              var cDist = Math.hypot(o.t3.x - camera.position.x, o.t3.y - camera.position.y, o.t3.z - camera.position.z);
              var cullD = opt.cullDistance || (opt.lodEnabled && opt.lodDistance ? opt.lodDistance * 2.2 : 0);
              if (cullD && cDist > cullD) vis = false;
              else {
                if (lodEnt) {
                  var wantLow = cDist >= lodEnt.dist;
                  if (wantLow !== lodEnt.usingLow) {
                    lodEnt.usingLow = wantLow;
                    lodEnt.high.visible = !wantLow;
                    lodEnt.low.visible = wantLow;
                  }
                }
                if (vis && opt.fadeEnabled && !waterBindings.has(o.id)) {
                  var fs = Math.max(4, opt.fadeStart || 42), fe = Math.max(fs + 4, opt.fadeEnd || 68);
                  if (cDist >= fe) vis = false;
                  else {
                    var alphaF = cDist <= fs ? 1 : Math.max(0.05, 1 - (cDist - fs) / (fe - fs));
                    var prevA = lastFadeOpacity3D.has(o.id) ? lastFadeOpacity3D.get(o.id) : -1;
                    if (Math.abs(alphaF - prevA) > 0.02) {
                      lastFadeOpacity3D.set(o.id, alphaF);
                      mesh.traverse(function (ch) {
                        if (ch.material && !Array.isArray(ch.material) && typeof ch.material.opacity === 'number') {
                          ch.material.transparent = alphaF < 0.99;
                          ch.material.opacity = alphaF;
                        }
                      });
                    }
                  }
                }
              }
            }
            mesh.visible = vis;
            if (vis && !foliageBindings.has(o.id)) {
              if (mesh.userData.vehicleAnimatedPart) {
                mesh.scale.set(safeScale3D(o.t3.sx), safeScale3D(o.t3.sy), safeScale3D(o.t3.sz));
              } else if (!mesh.userData.boneAttached) {
                mesh.position.set(o.t3.x, o.t3.y, o.t3.z);
                mesh.rotation.set(o.t3.rx * DEG2RAD, o.t3.ry * DEG2RAD, o.t3.rz * DEG2RAD, ((o.source.vehicle && o.source.vehicle.enabled) || (o.tags && o.tags.indexOf('hover_vehicle') >= 0)) ? 'YXZ' : 'XYZ');
                if (!waterBindings.has(o.id)) mesh.scale.set(safeScale3D(o.t3.sx), safeScale3D(o.t3.sy), safeScale3D(o.t3.sz));
              } else if (o.source.boneSocket) {
                var sk = o.source.boneSocket;
                mesh.position.set(sk.offsetX || 0, sk.offsetY || 0, sk.offsetZ || 0);
                mesh.rotation.set((sk.rotX || 0) * DEG2RAD, (sk.rotY || 0) * DEG2RAD, (sk.rotZ || 0) * DEG2RAD);
                var skSc = resolveBoneSocketScale3D(o.t3, sk);
                mesh.scale.set(skSc.x, skSc.y, skSc.z);
              }
            }
          }
          var mm = mixerMap.get(o.id);
          if (mm && vis) {
            var desiredKey = (o.activeAnimAssetId || '') + ':' + (o.activeClip || '');
            if ((o.activeClip || o.activeAnimAssetId) && desiredKey !== mm.activeKey) {
              var nxtAct = mm.resolveAction ? mm.resolveAction(mm, o.activeAnimAssetId, o.activeClip) : null;
              if (nxtAct) {
                var oldAct = mm.activeAction || null;
                var seenStop = new Set();
                mm.actions.forEach(function (actItem) {
                  if (!actItem || seenStop.has(actItem)) return;
                  seenStop.add(actItem);
                  if (actItem !== nxtAct && actItem !== oldAct && (actItem.isRunning() || actItem.getEffectiveWeight() > 0.001)) {
                    actItem.stop();
                  }
                });
                var lk = o.animLoopMode === 'LoopOnce' ? THREE.LoopOnce : o.animLoopMode === 'LoopPingPong' ? THREE.LoopPingPong : THREE.LoopRepeat;
                nxtAct.enabled = true;
                nxtAct.paused = false;
                if (typeof nxtAct.stopFading === 'function') nxtAct.stopFading();
                if (typeof nxtAct.stopWarping === 'function') nxtAct.stopWarping();
                nxtAct.setLoop(lk, o.animLoopMode === 'LoopOnce' ? 1 : Infinity);
                nxtAct.clampWhenFinished = o.animLoopMode === 'LoopOnce';
                nxtAct.reset();
                nxtAct.setEffectiveTimeScale(Math.max(0.1, o.animTimeScale || 1));
                nxtAct.setEffectiveWeight(1);
                nxtAct.play();
                if (oldAct && oldAct !== nxtAct) {
                  if (typeof oldAct.stopFading === 'function') oldAct.stopFading();
                  if (typeof oldAct.stopWarping === 'function') oldAct.stopWarping();
                  oldAct.enabled = true;
                  oldAct.crossFadeTo(nxtAct, Math.max(0.05, o.blendDuration || 0.25), false);
                }
                mm.activeKey = desiredKey;
                mm.activeAction = nxtAct;
              }
            }
            mm.mixer.update(dt);
            if (mm.activeAction) {
              var clipObj = mm.activeAction.getClip ? mm.activeAction.getClip() : null;
              var clipDur = clipObj && clipObj.duration ? clipObj.duration : 0;
              if (clipDur > 0) {
                o.animProgress = Math.min(1, mm.activeAction.time / clipDur);
                o.animFinished = o.animLoopMode === 'LoopOnce' ? mm.activeAction.time >= clipDur - 0.02 : false;
              }
            }
          }
        });

        var cs = activeSim.cameraState;
        var activeCamObj = (cs.activeCameraId ? objs.find(function (x) { return x.id === cs.activeCameraId; }) : null) || (activeSim.overrideCameraId ? objs.find(function (x) { return x.id === activeSim.overrideCameraId; }) : null) || objs.find(function (x) { return x.type === 'camera_3d'; }) || null;
        var cCfg = (activeCamObj && activeCamObj.source.camera3d) || (currentScene.cameraConfig && currentScene.cameraConfig.smartCamera) || {
          mode: 'smooth_follow', targetObjectId: primaryPlayer3d ? primaryPlayer3d.id : null,
          dampingFactor: 0.14, lookAhead: 1.4, offsetX: 0, offsetY: 6.5, offsetZ: 11, distance: 11,
          pitchMinDeg: -50, pitchMaxDeg: 25, fov: 55, deadzoneW: 2, deadzoneH: 2, collideWithWalls: true, useBounds: false
        };
        var camTgtObj = (activeSim.cameraFollowOverride3D ? objs.find(function (x) { return x.id === activeSim.cameraFollowOverride3D || x.name === activeSim.cameraFollowOverride3D; }) : null) || (cCfg.targetObjectId ? objs.find(function (x) { return x.id === cCfg.targetObjectId || x.name === cCfg.targetObjectId; }) : null) || primaryPlayer3d;
        var camTgtW = camTgtObj ? getWorldT3(camTgtObj, objs) : null;
        var activeCamVol = null;
        if (currentScene.cameraVolumes && currentScene.cameraVolumes.length > 0 && camTgtW) {
          for (var cvi = 0; cvi < currentScene.cameraVolumes.length; cvi++) {
            var cv = currentScene.cameraVolumes[cvi];
            if (!cv.enabled) continue;
            if (cv.zoneType === 'vehicle' && !activeSim.activeMountedVehicleId) continue;
            var cvb = cv.bounds;
            if (camTgtW.x >= cvb.minX && camTgtW.x <= cvb.maxX && camTgtW.y >= cvb.minY && camTgtW.y <= cvb.maxY && camTgtW.z >= cvb.minZ && camTgtW.z <= cvb.maxZ) {
              if (!activeCamVol || cv.priority > activeCamVol.priority) activeCamVol = cv;
            }
          }
        }
        var nextVolId = activeCamVol ? activeCamVol.id : null;
        if (nextVolId !== (cs.activeVolumeId || null)) {
          cs.transitionFrom = { posX: cs.posX, posY: cs.posY, posZ: cs.posZ, lookAtX: cs.lookAtX, lookAtY: cs.lookAtY, lookAtZ: cs.lookAtZ, fov: cs.fov };
          cs.transitionElapsed = 0;
          cs.transitionDuration = Math.max(0.15, (activeCamVol && activeCamVol.blendDurationSec) || 0.55);
          cs.activeVolumeId = nextVolId;
        }
        if (activeCamVol) {
          cCfg = Object.assign({}, cCfg, {
            mode: activeCamVol.mode || cCfg.mode,
            fov: activeCamVol.fov !== undefined ? activeCamVol.fov : cCfg.fov,
            distance: activeCamVol.distance !== undefined ? activeCamVol.distance : cCfg.distance,
            shoulderOffsetX: activeCamVol.shoulderOffsetX !== undefined ? activeCamVol.shoulderOffsetX : cCfg.shoulderOffsetX,
            shoulderOffsetY: activeCamVol.shoulderOffsetY !== undefined ? activeCamVol.shoulderOffsetY : cCfg.shoulderOffsetY,
            terrainMinClearance: activeCamVol.terrainMinClearance !== undefined ? activeCamVol.terrainMinClearance : cCfg.terrainMinClearance
          });
        }
        if (cs.shoulderSide === undefined) cs.shoulderSide = cCfg.shoulderSide || 1;
        if (fsmJustPressed.has('KeyV') && cCfg.allowShoulderSwap !== false) {
          cs.shoulderSide = cs.shoulderSide === 1 ? -1 : 1;
        }
        fsmJustPressed.clear();
        var camOwnPos = activeCamObj ? getWorldT3(activeCamObj, objs) : { x: 0, y: 7, z: 13 };

        if (activeSim.activeSeqCameraPose) {
          var scp = activeSim.activeSeqCameraPose;
          cs.posX = scp.posX + (activeSim.activeSeqShake ? activeSim.activeSeqShake.x : 0);
          cs.posY = scp.posY + (activeSim.activeSeqShake ? activeSim.activeSeqShake.y : 0);
          cs.posZ = scp.posZ + (activeSim.activeSeqShake ? activeSim.activeSeqShake.z : 0);
          cs.lookAtX = scp.lookAtX;
          cs.lookAtY = scp.lookAtY;
          cs.lookAtZ = scp.lookAtZ;
          if (scp.fov !== undefined) cs.fov = Math.max(20, Math.min(120, scp.fov));
        } else if (activeSim.cameraBlend && activeSim.cameraBlend.active) {
          var cb = activeSim.cameraBlend;
          cb.elapsed += dt;
          var br = Math.min(1, cb.elapsed / cb.duration);
          var bsm = br * br * (3 - 2 * br);
          cs.posX = cb.from.px + (cb.to.px - cb.from.px) * bsm;
          cs.posY = cb.from.py + (cb.to.py - cb.from.py) * bsm;
          cs.posZ = cb.from.pz + (cb.to.pz - cb.from.pz) * bsm;
          cs.lookAtX = cb.from.lx + (cb.to.lx - cb.from.lx) * bsm;
          cs.lookAtY = cb.from.ly + (cb.to.ly - cb.from.ly) * bsm;
          cs.lookAtZ = cb.from.lz + (cb.to.lz - cb.from.lz) * bsm;
          cs.fov = cb.from.fov + (cb.to.fov - cb.from.fov) * bsm;
          if (br >= 1) { cb.active = false; activeSim.cameraManualLock = true; }
        } else if (!activeSim.cameraManualLock) {
          var lAlpha = 1 - Math.pow(1 - Math.max(0.02, Math.min(0.99, cCfg.dampingFactor || 0.12)), dt * 60);
          var dPosX = camOwnPos.x, dPosY = camOwnPos.y, dPosZ = camOwnPos.z;
          var dLookX = camTgtW ? camTgtW.x : 0, dLookY = camTgtW ? camTgtW.y + 0.8 : 1, dLookZ = camTgtW ? camTgtW.z : 0;
          var shX = (cCfg.shoulderOffsetX || 0) * (cs.shoulderSide || 1), shY = cCfg.shoulderOffsetY || 0;
          var hSpd = camTgtObj ? Math.hypot(camTgtObj.vx || 0, camTgtObj.vz || 0) : 0;

          if (cCfg.mode === 'fixed' || !camTgtW) {
            if (!camTgtW) { dLookX = camOwnPos.x; dLookY = Math.max(0, camOwnPos.y - 2); dLookZ = camOwnPos.z - 8; }
          } else if (cCfg.mode === 'first_person') {
            var yR1 = (cs.orbitYawDeg || 0) * DEG2RAD;
            cs.orbitPitchDeg = Math.max(-75, Math.min(75, cs.orbitPitchDeg || 0));
            var pR1 = cs.orbitPitchDeg * DEG2RAD, cosP1 = Math.cos(pR1);
            dPosX = camTgtW.x; dPosY = camTgtW.y + (shY !== 0 ? shY : 0.65); dPosZ = camTgtW.z;
            dLookX = dPosX - Math.sin(yR1) * cosP1 * 8;
            dLookY = dPosY + Math.sin(pR1) * 8;
            dLookZ = dPosZ - Math.cos(yR1) * cosP1 * 8;
          } else if (cCfg.mode === 'top_down') {
            var tdH = Math.max(2, isFinite(cCfg.distance) && cCfg.distance > 0 ? cCfg.distance : 16);
            dLookX = camTgtW.x + (camTgtObj.vx || 0) * (cCfg.lookAhead || 0) * 0.2;
            dLookY = camTgtW.y + 0.4;
            dLookZ = camTgtW.z + (camTgtObj.vz || 0) * (cCfg.lookAhead || 0) * 0.2;
            dPosX = dLookX + (cCfg.offsetX || 0);
            dPosY = camTgtW.y + tdH;
            dPosZ = dLookZ + (Math.abs(cCfg.offsetZ || 0) > 0.5 ? cCfg.offsetZ : 5.5);
          } else if (cCfg.mode === 'third_person_orbit') {
            var yR3 = (cs.orbitYawDeg || 0) * DEG2RAD;
            cs.orbitPitchDeg = Math.max(cCfg.pitchMinDeg !== undefined ? cCfg.pitchMinDeg : -50, Math.min(cCfg.pitchMaxDeg !== undefined ? cCfg.pitchMaxDeg : 25, cs.orbitPitchDeg || -18));
            var pR3 = cs.orbitPitchDeg * DEG2RAD, dist3 = Math.max(0.8, isFinite(cCfg.distance) && cCfg.distance > 0 ? cCfg.distance : 10), horiz3 = Math.cos(pR3) * dist3;
            var rX3 = Math.cos(yR3), rZ3 = -Math.sin(yR3);
            dLookX = camTgtW.x + (camTgtObj.vx || 0) * (cCfg.lookAhead || 0) * 0.15 + rX3 * shX;
            dLookY = camTgtW.y + 1.1 + shY;
            dLookZ = camTgtW.z + (camTgtObj.vz || 0) * (cCfg.lookAhead || 0) * 0.15 + rZ3 * shX;
            dPosX = dLookX + Math.sin(yR3) * horiz3;
            dPosY = dLookY - Math.sin(pR3) * dist3;
            dPosZ = dLookZ + Math.cos(yR3) * horiz3;
          } else {
            var rawOx = cCfg.offsetX || 0;
            var rawOy = cCfg.offsetY !== undefined ? cCfg.offsetY : 6.5;
            var rawOz = cCfg.offsetZ !== undefined ? cCfg.offsetZ : 11;
            var rawLen = Math.hypot(rawOx, rawOy, rawOz);
            var effOx = rawOx, effOy = rawOy, effOz = rawOz;
            if (isFinite(cCfg.distance) && cCfg.distance > 0) {
              if (rawLen > 0.001) {
                var dScale = cCfg.distance / rawLen;
                effOx = rawOx * dScale;
                effOy = rawOy * dScale;
                effOz = rawOz * dScale;
              } else {
                effOx = 0;
                effOy = cCfg.distance * 0.45;
                effOz = cCfg.distance * 0.89;
              }
            }
            if (cCfg.mode === 'deadzone') {
              var dzX = camTgtW.x - cs.lookAtX, dzZ = camTgtW.z - cs.lookAtZ;
              var hwD = Math.max(0.2, (cCfg.deadzoneW || 2) * 0.5), hhD = Math.max(0.2, (cCfg.deadzoneH || 2) * 0.5);
              dLookX = cs.lookAtX + (Math.abs(dzX) > hwD ? dzX - Math.sign(dzX) * hwD : 0) + shX;
              dLookY = camTgtW.y + 0.8 + shY;
              dLookZ = cs.lookAtZ + (Math.abs(dzZ) > hhD ? dzZ - Math.sign(dzZ) * hhD : 0);
              dPosX = dLookX + effOx; dPosY = dLookY + effOy; dPosZ = dLookZ + effOz;
            } else {
              dLookX = camTgtW.x + (camTgtObj.vx || 0) * (cCfg.lookAhead || 0) * 0.25 + shX;
              dLookY = camTgtW.y + 0.8 + shY;
              dLookZ = camTgtW.z + (camTgtObj.vz || 0) * (cCfg.lookAhead || 0) * 0.25;
              dPosX = dLookX + effOx;
              dPosY = dLookY + effOy;
              dPosZ = dLookZ + effOz;
            }
          }

          var safeAnchorX = camTgtW ? camTgtW.x : dLookX;
          var safeAnchorY = camTgtW ? camTgtW.y + 0.95 : dLookY;
          var safeAnchorZ = camTgtW ? camTgtW.z : dLookZ;

          function raycastSegmentObb3DDetailed(ox, oy, oz, dx, dy, dz, bx, inflate) {
            var yaw = bx.yawDeg || 0;
            var inf = inflate || 0;
            if (Math.abs(yaw % 360) < 0.05) {
              return raycastSegmentAabb3DDetailed(ox, oy, oz, dx, dy, dz, bx.minX - inf, bx.maxX + inf, bx.minY - inf, bx.maxY + inf, bx.minZ - inf, bx.maxZ + inf);
            }
            var cx = (bx.minX + bx.maxX) * 0.5, cz = (bx.minZ + bx.maxZ) * 0.5;
            var hx = (bx.maxX - bx.minX) * 0.5 + inf, hz = (bx.maxZ - bx.minZ) * 0.5 + inf;
            var rad = (-yaw) * DEG2RAD, csY = Math.cos(rad), snY = Math.sin(rad);
            var rx0 = ox - cx, rz0 = oz - cz;
            return raycastSegmentAabb3DDetailed(rx0 * csY - rz0 * snY, oy, rx0 * snY + rz0 * csY, dx * csY - dz * snY, dy, dx * snY + dz * csY, -hx, hx, bx.minY - inf, bx.maxY + inf, -hz, hz);
          }

          function raycastSegmentTrimesh3D(ox, oy, oz, dx, dy, dz, bx, tris, ignoreOverhead) {
            var seg = raycastSegmentAabb3DDetailed(ox, oy, oz, dx, dy, dz, bx.minX - 0.1, bx.maxX + 0.1, bx.minY - 0.1, bx.maxY + 0.1, bx.minZ - 0.1, bx.maxZ + 0.1);
            if (!seg) return null;
            var best = null;
            for (var ti = 0; ti + 8 < tris.length; ti += 9) {
              var ax = tris[ti], ay = tris[ti + 1], az = tris[ti + 2];
              var bxv = tris[ti + 3], byv = tris[ti + 4], bzv = tris[ti + 5];
              var cxv = tris[ti + 6], cyv = tris[ti + 7], czv = tris[ti + 8];
              var e1x = bxv - ax, e1y = byv - ay, e1z = bzv - az;
              var e2x = cxv - ax, e2y = cyv - ay, e2z = czv - az;
              var px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
              var det = e1x * px + e1y * py + e1z * pz;
              if (det > -1e-7 && det < 1e-7) continue;
              var inv = 1 / det;
              var tx = ox - ax, ty = oy - ay, tz = oz - az;
              var u = (tx * px + ty * py + tz * pz) * inv;
              if (u < -0.001 || u > 1.001) continue;
              var qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
              var v = (dx * qx + dy * qy + dz * qz) * inv;
              if (v < -0.001 || u + v > 1.001) continue;
              var t = (e2x * qx + e2y * qy + e2z * qz) * inv;
              if (t >= 0.002 && t <= 1) {
                if (ignoreOverhead && bx.cameraCollision !== 'always') {
                  var ntx = e1y * e2z - e1z * e2y, nty = e1z * e2x - e1x * e2z, ntz = e1x * e2y - e1y * e2x;
                  var nL = Math.hypot(ntx, nty, ntz);
                  if (nL > 1e-6 && Math.abs(nty) / nL > 0.62 && oy + dy * t > oy + 0.85) continue;
                }
                if (best === null || t < best) best = t;
              }
            }
            return best;
          }

          function findSafeCamFraction3D(ox, oy, oz, dx, dy, dz, occs, useW, ignoreOverhead) {
            var rLen = Math.hypot(dx, dy, dz);
            if (rLen < 0.02) return 1;
            var safeT = 1;
            var hL = Math.hypot(dx, dz) || 1, pX = -dz / hL, pZ = dx / hL;
            var offs = useW ? [[0, 0, 0], [pX * 0.28, 0, pZ * 0.28], [-pX * 0.28, 0, -pZ * 0.28], [0, 0.22, 0], [0, -0.16, 0]] : [[0, 0, 0]];
            for (var i = 0; i < occs.length; i++) {
              var b = occs[i];
              if (b.cameraCollision === 'never') continue;
              if (b.cameraCollision !== 'always' && b.isSmallProp) continue;
              if (b.triangles && b.triangles.length >= 9) {
                var bestTriT = 1;
                for (var wi = 0; wi < offs.length; wi++) {
                  var wf = offs[wi];
                  var ht = raycastSegmentTrimesh3D(ox + wf[0], oy + wf[1], oz + wf[2], dx, dy, dz, b, b.triangles, ignoreOverhead);
                  if (ht !== null && ht < bestTriT) bestTriT = ht;
                }
                if (bestTriT < 1) {
                  var clTri = Math.max(0, Math.min(bestTriT * 0.85, bestTriT - Math.min(0.32, 0.42 / rLen)));
                  if (clTri < safeT) safeT = clTri;
                }
                continue;
              }
              if (ignoreOverhead && b.cameraCollision !== 'always' && b.minY > oy + 0.85) continue;
              var exH = raycastSegmentObb3DDetailed(ox, oy, oz, dx, dy, dz, b, 0);
              var bw = b.maxX - b.minX, bh = b.maxY - b.minY, bd = b.maxZ - b.minZ;
              if (exH && exH.inside && b.cameraCollision !== 'always' && Math.min(bw, bd) >= 8 && bh >= 5) continue;
              var infH = raycastSegmentObb3DDetailed(ox, oy, oz, dx, dy, dz, b, 0.34);
              if (infH && !infH.inside) {
                var infCl = exH && !exH.inside ? Math.min(exH.t * 0.85, Math.max(0.02, infH.t)) : Math.max(0.04, infH.t);
                if (infCl < safeT) safeT = infCl;
              } else if (exH) {
                if (!exH.inside) {
                  var clEx = Math.max(0, Math.min(exH.t * 0.85, exH.t - Math.min(0.35, 0.24 / rLen)));
                  if (clEx < safeT) safeT = clEx;
                } else if (b.cameraCollision === 'always') {
                  var endIn = raycastSegmentObb3DDetailed(ox + dx, oy + dy, oz + dz, -dx, -dy, -dz, b, 0);
                  if (endIn) safeT = Math.min(safeT, 0.08);
                }
              }
              if (useW) {
                for (var wi2 = 1; wi2 < offs.length; wi2++) {
                  var wf2 = offs[wi2];
                  var wh = raycastSegmentObb3DDetailed(ox + wf2[0], oy + wf2[1], oz + wf2[2], dx, dy, dz, b, 0.14);
                  if (wh && !wh.inside) {
                    var whCl = exH && !exH.inside ? Math.min(exH.t * 0.85, Math.max(0.02, wh.t)) : Math.max(0.04, wh.t);
                    if (whCl < safeT) safeT = whCl;
                  }
                }
              }
            }
            return safeT;
          }

          _rtCamOccluders.length = 0;
          var camOccluders3D = _rtCamOccluders;
          if (cCfg.collideWithWalls && camTgtW && cCfg.mode !== 'fixed' && cCfg.mode !== 'first_person') {
            for (var siW = 0; siW < objs.length; siW++) {
              var sW = objs[siW];
              if (!sW.visible || sW.type !== 'mesh_3d' || dynamicIdSet.has(sW.id) || isDescendantOfDynamic3d(sW)) continue;
              var p3W = sW.source.physics3d;
              if (p3W && p3W.isTrigger) continue;
              var camColW = (p3W && p3W.cameraCollision) || 'auto';
              if (camColW === 'never') continue;
              var whS = getWorldT3AndHe(sW, objs);
              var isTiltedW = Math.abs(whS.w.rx || 0) > 2 || Math.abs(whS.w.rz || 0) > 2;
              var sShp = sW.source.mesh3d && sW.source.mesh3d.shape;
              if (camColW === 'auto') {
                if (p3W && p3W.enabled === false) continue;
                if (p3W && p3W.bodyType === 'dynamic') continue;
                if (sShp === 'terrain' || sShp === 'grass_field' || sShp === 'water' || (sShp === 'plane' && !isTiltedW && whS.w.y <= 0.65)) continue;
              } else {
                if (sShp === 'grass_field') continue;
              }
              var triW = trimeshCache.get(sW.id);
              if (triW === undefined && ((p3W && p3W.shape === 'mesh_exact') || sShp === 'arch' || sShp === 'stairs' || sShp === 'csg' || isTiltedW)) {
                triW = buildWorldTrimeshForObject(sW);
                trimeshCache.set(sW.id, triW);
              }
              var useTriW = Boolean(triW && triW.triangles && triW.triangles.length >= 9 && triW.triangles.length <= 216000 && ((p3W && p3W.shape === 'mesh_exact') || sShp === 'arch' || sShp === 'stairs' || sShp === 'csg' || sShp === 'glb' || isTiltedW));
              if (triW && triW.triangles && triW.triangles.length >= 9 && (useTriW || sShp === 'glb')) {
                var bwT = triW.maxX - triW.minX, bhT = triW.maxY - triW.minY, bdT = triW.maxZ - triW.minZ;
                var wideTri = Math.max(bwT, bdT) >= 2.0 && Math.min(bwT, bdT) >= 1.5;
                var elevTri = triW.minY >= 1.35 && Math.max(bwT, bdT) >= 1.5;
                var smTri = camColW !== 'always' && !wideTri && !elevTri && (bhT < 1.25 || (bwT < 0.7 && bdT < 0.7 && bhT < 2.0) || Math.max(bwT, bdT) < 0.85);
                camOccluders3D.push({ minX: triW.minX, maxX: triW.maxX, minY: triW.minY, maxY: triW.maxY, minZ: triW.minZ, maxZ: triW.maxZ, yawDeg: 0, isSmallProp: smTri, cameraCollision: camColW, triangles: useTriW ? triW.triangles : null });
                continue;
              }
              var bwS = whS.hx * 2, bhS = whS.hy * 2, bdS = whS.hz * 2;
              var minYS = whS.w.y - whS.hy;
              var wideBox = Math.max(bwS, bdS) >= 2.0 && Math.min(bwS, bdS) >= 1.5;
              var elevBox = minYS >= 1.35 && Math.max(bwS, bdS) >= 1.5;
              var smBox = camColW !== 'always' && !wideBox && !elevBox && (bhS < 1.25 || (bwS < 0.7 && bdS < 0.7 && bhS < 2.0) || Math.max(bwS, bdS) < 0.85);
              camOccluders3D.push({ minX: whS.w.x - whS.hx, maxX: whS.w.x + whS.hx, minY: minYS, maxY: whS.w.y + whS.hy, minZ: whS.w.z - whS.hz, maxZ: whS.w.z + whS.hz, yawDeg: whS.w.ry || 0, isSmallProp: smBox, cameraCollision: camColW });
            }
            var ldxC = dLookX - safeAnchorX, ldyC = dLookY - safeAnchorY, ldzC = dLookZ - safeAnchorZ;
            if (Math.hypot(ldxC, ldyC, ldzC) > 0.15) {
              var lookSafeT = findSafeCamFraction3D(safeAnchorX, safeAnchorY, safeAnchorZ, ldxC, ldyC, ldzC, camOccluders3D, false, false);
              if (lookSafeT < 1) {
                dLookX = safeAnchorX + ldxC * lookSafeT;
                dLookY = safeAnchorY + ldyC * lookSafeT;
                dLookZ = safeAnchorZ + ldzC * lookSafeT;
              }
            }
            var rdx = dPosX - safeAnchorX, rdy = dPosY - safeAnchorY, rdz = dPosZ - safeAnchorZ;
            var targetWallT = findSafeCamFraction3D(safeAnchorX, safeAnchorY, safeAnchorZ, rdx, rdy, rdz, camOccluders3D, true, false);
            var curWT = cs.smoothWallT !== undefined ? cs.smoothWallT : 1;
            cs.smoothWallT = targetWallT <= curWT ? targetWallT : curWT + (targetWallT - curWT) * Math.min(1, dt * 7.5);
            if (cs.smoothWallT < 0.999) {
              dPosX = safeAnchorX + rdx * cs.smoothWallT; dPosY = safeAnchorY + rdy * cs.smoothWallT; dPosZ = safeAnchorZ + rdz * cs.smoothWallT;
            }
          }

          if (cCfg.useBounds) {
            dPosX = Math.max(cCfg.boundsMinX || -60, Math.min(cCfg.boundsMaxX || 60, dPosX));
            dPosY = Math.max(cCfg.boundsMinY || 1, Math.min(cCfg.boundsMaxY || 40, dPosY));
            dPosZ = Math.max(cCfg.boundsMinZ || -60, Math.min(cCfg.boundsMaxZ || 60, dPosZ));
          }

          var tFov = (cCfg.fov || 55) + Math.max(0, Math.min(22, hSpd * (cCfg.fovKick || 0)));
          var npX = cs.posX + (dPosX - cs.posX) * lAlpha, npY = cs.posY + (dPosY - cs.posY) * lAlpha, npZ = cs.posZ + (dPosZ - cs.posZ) * lAlpha;
          var nlX = cs.lookAtX + (dLookX - cs.lookAtX) * lAlpha, nlY = cs.lookAtY + (dLookY - cs.lookAtY) * lAlpha, nlZ = cs.lookAtZ + (dLookZ - cs.lookAtZ) * lAlpha;
          var nFov = cs.fov + (tFov - cs.fov) * lAlpha;

          if (cs.transitionFrom && cs.transitionDuration > 0) {
            cs.transitionElapsed += dt;
            var tc = Math.max(0, Math.min(1, cs.transitionElapsed / cs.transitionDuration));
            var tsSm = tc * tc * (3 - 2 * tc), tf = cs.transitionFrom;
            cs.posX = tf.posX + (npX - tf.posX) * tsSm; cs.posY = tf.posY + (npY - tf.posY) * tsSm; cs.posZ = tf.posZ + (npZ - tf.posZ) * tsSm;
            cs.lookAtX = tf.lookAtX + (nlX - tf.lookAtX) * tsSm; cs.lookAtY = tf.lookAtY + (nlY - tf.lookAtY) * tsSm; cs.lookAtZ = tf.lookAtZ + (nlZ - tf.lookAtZ) * tsSm;
            cs.fov = tf.fov + (nFov - tf.fov) * tsSm;
            if (tc >= 1) { cs.transitionFrom = null; cs.transitionDuration = 0; }
          } else {
            cs.posX = npX; cs.posY = npY; cs.posZ = npZ; cs.lookAtX = nlX; cs.lookAtY = nlY; cs.lookAtZ = nlZ; cs.fov = nFov;
          }

          if ((cCfg.terrainMinClearance || 0) > 0 && cCfg.mode !== 'fixed' && cCfg.mode !== 'first_person') {
            var gHCam = groundHeightAt(objs, cs.posX, cs.posZ);
            if (gHCam !== null && Number.isFinite(gHCam)) {
              cs.posY = Math.max(cs.posY, gHCam + cCfg.terrainMinClearance);
            }
          }
          // Post-lerp clamp (tras ajuste de suelo) para que jamás atraviese muros ni techos interiores
          if (cCfg.collideWithWalls && camOccluders3D.length > 0) {
            var pdx = cs.posX - safeAnchorX, pdy = cs.posY - safeAnchorY, pdz = cs.posZ - safeAnchorZ;
            var pSafeT = findSafeCamFraction3D(safeAnchorX, safeAnchorY, safeAnchorZ, pdx, pdy, pdz, camOccluders3D, true, false);
            if (pSafeT < 1) {
              cs.posX = safeAnchorX + pdx * pSafeT;
              cs.posY = safeAnchorY + pdy * pSafeT;
              cs.posZ = safeAnchorZ + pdz * pSafeT;
            }
            var headSafeE = findSafeCamFraction3D(cs.posX, cs.posY, cs.posZ, 0, 0.26, 0, camOccluders3D, false, false);
            if (headSafeE < 0.999) {
              cs.posY -= (1 - headSafeE) * 0.26;
            }
          }
        }

        var cPosX = Number.isFinite(cs.posX) ? cs.posX : 0;
        var cPosY = Number.isFinite(cs.posY) ? cs.posY : 6;
        var cPosZ = Number.isFinite(cs.posZ) ? cs.posZ : 12;
        var cLookX = Number.isFinite(cs.lookAtX) ? cs.lookAtX : 0;
        var cLookY = Number.isFinite(cs.lookAtY) ? cs.lookAtY : 1;
        var cLookZ = Number.isFinite(cs.lookAtZ) ? cs.lookAtZ : 0;
        var cFov = Number.isFinite(cs.fov) ? Math.max(15, Math.min(120, cs.fov)) : 55;
        if (Math.hypot(cPosX - cLookX, cPosY - cLookY, cPosZ - cLookZ) < 1e-4) {
          cPosZ += 0.25;
          cPosY += 0.1;
        }
        cs.posX = cPosX; cs.posY = cPosY; cs.posZ = cPosZ;
        cs.lookAtX = cLookX; cs.lookAtY = cLookY; cs.lookAtZ = cLookZ;
        cs.fov = cFov;

        if (Math.abs(camera.fov - cFov) > 0.05) { camera.fov = cFov; camera.updateProjectionMatrix(); }
        camera.position.set(cPosX, cPosY, cPosZ);
        if (skyRef && skyRef.mesh && skyRef.mesh.visible) {
          skyRef.mesh.position.copy(camera.position);
        }
        if (activeSim.shakeTimer > 0) {
          activeSim.shakeTimer = Math.max(0, activeSim.shakeTimer - dt);
          camera.position.x += (Math.random() - 0.5) * activeSim.shakeIntensity;
          camera.position.y += (Math.random() - 0.5) * activeSim.shakeIntensity;
          if (skyRef && skyRef.mesh && skyRef.mesh.visible) skyRef.mesh.position.copy(camera.position);
        }
        camera.lookAt(cLookX, cLookY, cLookZ);
        updateAudioListener3D(camera.position.x, camera.position.y, camera.position.z);

        // Raycasting de oclusión en interiores: desvanece gradualmente techos y paredes entre cámara y jugador
        (function () {
          var fadeOnE = cCfg.interiorFadeEnabled !== false;
          var fadeModeE = cCfg.mode || 'smooth_follow';
          var fadeTgtAlphaE = Math.max(0, Math.min(1, Number(cCfg.interiorFadeOpacity !== undefined ? cCfg.interiorFadeOpacity : 0.25)));
          _rtCamOccSetE.clear();
          var occSetE = _rtCamOccSetE;
          if (fadeOnE && fadeModeE !== 'first_person' && fadeTgtAlphaE < 0.99) {
            var tgtMinYE = camTgtW ? camTgtW.y + 0.25 : cLookY - 0.55;
            if (camTgtW) _camFadeOrigin3D.set(camTgtW.x, camTgtW.y + 0.95, camTgtW.z);
            else _camFadeOrigin3D.set(cLookX, cLookY, cLookZ);

            camera.updateMatrixWorld();
            _camFadeFwd3D.subVectors(camera.position, _camFadeOrigin3D);
            var baseDistE = _camFadeFwd3D.length();
            if (baseDistE > 0.25) {
              _camFadeSeg3D.copy(_camFadeFwd3D);
              var segLenSqE = _camFadeSeg3D.lengthSq();
              var checkOverHeadE = camera.position.y > _camFadeOrigin3D.y + 0.35;
              _rtCamCandRootsE.length = 0;
              var candRootsE = _rtCamCandRootsE;
              for (var cfi = 0; cfi < objs.length; cfi++) {
                var co = objs[cfi];
                if (!co.visible || co.type !== 'mesh_3d') continue;
                if (camTgtObj && co.id === camTgtObj.id) continue;
                if (activeSim.mountedVehicleId && co.id === activeSim.mountedVehicleId) continue;
                var cm3f = co.source.mesh3d;
                if (cm3f && (cm3f.shape === 'terrain' || cm3f.shape === 'water' || cm3f.shape === 'grass_field')) continue;
                if (co.source.softBody && co.source.softBody.enabled) continue;
                var cp3f = co.source.physics3d;
                if (cp3f && (cp3f.isTrigger || cp3f.bodyType === 'dynamic' || cp3f.cameraCollision === 'never')) continue;
                if (co.source.optimization && co.source.optimization.fadeEnabled) continue;
                var cMeshE = meshBindings.get(co.id);
                if (!cMeshE || !cMeshE.visible) continue;
                var cBoundsF = getLocalCullBounds3D(cMeshE);
                var wPoseF = hasParentInScene3d(co) ? getWorldT3(co, objs) : co.t3;
                var maxScF = Math.max(1.0, Math.abs(wPoseF.sx || 1), Math.abs(wPoseF.sy || 1), Math.abs(wPoseF.sz || 1));
                var rBoundF = cBoundsF.r * maxScF + 1.25;
                var cxF = wPoseF.x + cBoundsF.cx * (wPoseF.sx || 1);
                var cyF = wPoseF.y + cBoundsF.cy * (wPoseF.sy || 1);
                var czF = wPoseF.z + cBoundsF.cz * (wPoseF.sz || 1);
                _camFadeToObj3D.set(cxF - _camFadeOrigin3D.x, cyF - _camFadeOrigin3D.y, czF - _camFadeOrigin3D.z);
                var projTE = Math.max(0, Math.min(1, _camFadeToObj3D.dot(_camFadeSeg3D) / Math.max(1e-5, segLenSqE)));
                var clsX = _camFadeToObj3D.x - _camFadeSeg3D.x * projTE;
                var clsY = _camFadeToObj3D.y - _camFadeSeg3D.y * projTE;
                var clsZ = _camFadeToObj3D.z - _camFadeSeg3D.z * projTE;
                var nearSeg = (clsX * clsX + clsY * clsY + clsZ * clsZ) <= rBoundF * rBoundF;
                var nearOver = checkOverHeadE && (Math.hypot(cxF - _camFadeOrigin3D.x, czF - _camFadeOrigin3D.z) <= rBoundF) && (cyF + rBoundF >= _camFadeOrigin3D.y) && (cyF - rBoundF <= _camFadeOrigin3D.y + 5.6);
                if (nearSeg || nearOver) candRootsE.push(cMeshE);
              }

              if (candRootsE.length > 0) {
                _camFadeFwd3D.multiplyScalar(1 / baseDistE);
                _camFadeRight3D.crossVectors(_camFadeFwd3D, _camFadeWorldUp3D);
                if (_camFadeRight3D.lengthSq() < 1e-4) _camFadeRight3D.set(1, 0, 0);
                else _camFadeRight3D.normalize();
                _camFadeUp3D.crossVectors(_camFadeRight3D, _camFadeFwd3D).normalize();

                for (var roi = 0; roi < _camFadeOffsets3D.length; roi++) {
                  _camFadeSample3D.copy(camera.position).addScaledVector(_camFadeRight3D, _camFadeOffsets3D[roi][0]).addScaledVector(_camFadeUp3D, _camFadeOffsets3D[roi][1]);
                  _camFadeDir3D.subVectors(_camFadeSample3D, _camFadeOrigin3D);
                  var segLenE = _camFadeDir3D.length();
                  if (segLenE < 0.2) continue;
                  _camFadeDir3D.multiplyScalar(1 / segLenE);
                  _camFadeRay3D.set(_camFadeOrigin3D, _camFadeDir3D);
                  _camFadeRay3D.near = 0.08;
                  _camFadeRay3D.far = Math.max(0.15, segLenE - 0.12);
                  var hitsE = _camFadeRay3D.intersectObjects(candRootsE, true);
                  for (var hiE = 0; hiE < hitsE.length; hiE++) {
                    var hoE = hitsE[hiE].object;
                    if (!hoE || !hoE.isMesh) continue;
                    if (hitsE[hiE].point.y < tgtMinYE) continue;
                    occSetE.add(hoE);
                  }
                }

                if (checkOverHeadE) {
                  _camFadeRay3D.set(_camFadeOrigin3D, _camFadeWorldUp3D);
                  _camFadeRay3D.near = 0.15;
                  _camFadeRay3D.far = 5.5;
                  var rHitsE = _camFadeRay3D.intersectObjects(candRootsE, true);
                  for (var rhiE = 0; rhiE < rHitsE.length; rhiE++) {
                    var rME = rHitsE[rhiE].object;
                    if (rME && rME.isMesh && rHitsE[rhiE].point.y < camera.position.y - 0.12) occSetE.add(rME);
                  }
                }
              }
            }
          }

          occSetE.forEach(function (m) {
            if (!interiorFadingMeshes3D.has(m)) interiorFadingMeshes3D.set(m, 1);
          });
          interiorFadingMeshes3D.forEach(function (curA, fMesh) {
            var isOcc = occSetE.has(fMesh);
            var tgtA = isOcc ? fadeTgtAlphaE : 1;
            var spd = isOcc ? 12 : 9;
            var nxtA = curA + (tgtA - curA) * Math.min(1, dt * spd);
            if (!isOcc && nxtA >= 0.995) {
              applyInteriorFadeToMesh3D(fMesh, 1, true);
              interiorFadingMeshes3D.delete(fMesh);
            } else {
              var clA = Math.max(0, Math.min(1, nxtA));
              interiorFadingMeshes3D.set(fMesh, clA);
              applyInteriorFadeToMesh3D(fMesh, clA, false);
            }
          });
        })();

        // Barras de vida flotantes proyectadas en DOM
        if (hpBarsHost3D) {
          var hpHtml = '';
          var cW = stageWrap.clientWidth || window.innerWidth, cH = stageWrap.clientHeight || window.innerHeight;
          var projV = _rtProjVec3;
          for (var hiB = 0; hiB < objs.length; hiB++) {
            var ho = objs[hiB];
            if (!ho.visible) continue;
            var hasHpBar = (ho.source.components || []).some(function (cc) {
              return cc.enabled && (cc.type === 'juice.floating_hp_bar' || ((cc.type === 'combat.health_system' || cc.type === 'health') && cc.config && cc.config.showFloatingBar !== false));
            });
            if (!hasHpBar || ho.maxHp <= 0) continue;
            var wH = getWorldT3(ho, objs);
            projV.set(wH.x, wH.y + Math.max(0.9, Math.abs(wH.sy) * 0.75), wH.z).project(camera);
            if (projV.z < -1 || projV.z > 1) continue;
            var sxH = (projV.x * 0.5 + 0.5) * cW, syH = (-projV.y * 0.5 + 0.5) * cH;
            var pct = Math.max(0, Math.min(100, (ho.hp / ho.maxHp) * 100));
            hpHtml += '<div style="position:absolute;left:' + Math.round(sxH - 28) + 'px;top:' + Math.round(syH) + 'px;width:56px;height:6px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.45);border-radius:3px;overflow:hidden;"><div style="width:' + pct.toFixed(1) + '%;height:100%;background:' + (pct > 50 ? '#22c55e' : pct > 25 ? '#eab308' : '#ef4444') + ';"></div></div>';
          }
          if (hpBarsHost3D.__lastHtml !== hpHtml) {
            hpBarsHost3D.__lastHtml = hpHtml;
            hpBarsHost3D.innerHTML = hpHtml;
          }
        }

        refreshWidgetsDom(false);
        nxSyncOverlayDom(rulesOverlayHost3D, rulesStore3D, function (choiceText, choiceIdx) {
          rulesStore3D.dialogueState = null;
          rulesStore3D.eventQueue.push({ event: 'dialogue.choice', extra: { choice: choiceText, value: choiceIdx } });
          rulesStore3D.eventQueue.push({ event: 'dialogue.ended' });
        });
      }
      webgl.render(threeScene, camera);
    }
    requestAnimationFrame(frame);
  }

  boot().catch(function (err) {
    console.error('[NEXUS 3D Runtime Error]', err);
  });
})();
`;
}
