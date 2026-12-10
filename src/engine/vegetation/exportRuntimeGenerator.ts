import { VEGETATION_SPECIES_PRESETS } from './species';
import {
  TRAMPLE_SLOT_COUNT,
  VEGETATION_WIND_UNIFORMS_GLSL,
  VEGETATION_WIND_VERTEX_GLSL,
} from './vegetationShader';

/**
 * Fuente única de verdad para el Runtime HTML5 3D exportado:
 * serializa exactamente los mismos presets, shader GLSL (viento direccional, ráfagas, pisoteo),
 * generador procedural de árboles 3-LOD y extractores de colisionadores de troncos.
 */
export function buildHtml5VegetationRuntimeScript(): string {
  const presetsJson = JSON.stringify(VEGETATION_SPECIES_PRESETS);
  const windUniformsJson = JSON.stringify(VEGETATION_WIND_UNIFORMS_GLSL);
  const windVertexJson = JSON.stringify(VEGETATION_WIND_VERTEX_GLSL);

  return `
  // ---- Nexus Vegetation Runtime (Single Source of Truth) ----
  var NX_VEG_PRESETS = ${presetsJson};
  var NX_VEG_UNIFORMS_GLSL = ${windUniformsJson};
  var NX_VEG_VERTEX_GLSL = ${windVertexJson};
  var NX_VEG_TRAMPLE_SLOTS = ${TRAMPLE_SLOT_COUNT};
  var _nxBotanicalTexCache = new Map();

  function nxMulberry32(seed) {
    var a = (Math.floor(seed || 0) | 0) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function nxNormalizeVegKind(kind) {
    if (kind === 'short_lawn' || kind === 'tall_grass' || kind === 'reed' || kind === 'flower' || kind === 'bush' || kind === 'tree') return kind;
    return 'tall_grass';
  }

  function nxResolveFoliageConfig(cfg) {
    cfg = cfg || {};
    var normKind = cfg.kind ? nxNormalizeVegKind(cfg.kind) : undefined;
    var preset = (cfg.speciesId && NX_VEG_PRESETS[cfg.speciesId]) || NX_VEG_PRESETS[normKind === 'tree' ? 'oak' : (normKind || 'tall_grass')] || NX_VEG_PRESETS.tall_grass;
    var kind = normKind || preset.kind;
    var defTrunk = preset.trunk || { height: 3.3, baseRadius: 0.34, topRadius: 0.12, curve: 0.3, flare: 1.4, color: '#5c4033' };
    var defBranches = preset.branches || { levels: 2, count: 4, angleDeg: 45, lengthRatio: 0.55, spreadDeg: 28, hangingFoliage: 0.15 };
    var defLeaves = preset.leaves || { pattern: kind === 'tree' ? 'oak' : (kind === 'short_lawn' || kind === 'tall_grass' ? 'grass' : kind), cardSize: 1.6, cardCount: 14, alphaCutoff: 0.4 };
    var w = preset.wind || {};
    return {
      kind: kind,
      speciesId: cfg.speciesId || preset.id,
      seed: Math.floor(cfg.seed !== undefined ? cfg.seed : 4219),
      colorBase: cfg.colorBase || preset.colorBase,
      colorTip: cfg.colorTip || preset.colorTip,
      assetId: cfg.assetId || null,
      modelAssetId: cfg.modelAssetId || null,
      alignToNormal: cfg.alignToNormal !== undefined ? cfg.alignToNormal : preset.alignToNormal,
      windStrength: cfg.windStrength !== undefined ? cfg.windStrength : w.strength,
      windSpeed: cfg.windSpeed !== undefined ? cfg.windSpeed : w.speed,
      windDirDeg: cfg.windDirDeg !== undefined ? cfg.windDirDeg : w.dirDeg,
      gustStrength: cfg.gustStrength !== undefined ? cfg.gustStrength : w.gustStrength,
      gustFreq: cfg.gustFreq !== undefined ? cfg.gustFreq : w.gustFreq,
      stiffness: Math.max(0.25, cfg.stiffness !== undefined ? cfg.stiffness : w.stiffness),
      gustResponse: cfg.gustResponse !== undefined ? cfg.gustResponse : w.gustResponse,
      shakeVsBend: Math.max(0, Math.min(1, cfg.shakeVsBend !== undefined ? cfg.shakeVsBend : w.shakeVsBend)),
      interactionRadius: cfg.interactionRadius !== undefined ? cfg.interactionRadius : preset.interactionRadius,
      trampleRecoverySec: Math.max(0, cfg.trampleRecoverySec !== undefined ? cfg.trampleRecoverySec : w.trampleRecoverySec),
      interactionMode: (cfg.interactionMode === 'selected' || cfg.interactionMode === 'all_actors') ? cfg.interactionMode : 'player_auto',
      interactionTargetIds: Array.isArray(cfg.interactionTargetIds) ? cfg.interactionTargetIds : [],
      lodNear: Math.max(6, cfg.lodNear !== undefined ? cfg.lodNear : preset.lodNear),
      lodMid: Math.max(12, cfg.lodMid !== undefined ? cfg.lodMid : preset.lodMid),
      lodFar: Math.max(24, cfg.lodFar !== undefined ? cfg.lodFar : preset.lodFar),
      trunkCollider: cfg.trunkCollider !== undefined ? cfg.trunkCollider : (kind === 'tree' ? preset.trunkCollider : false),
      trunkColliderRadius: Math.max(0.08, cfg.trunkColliderRadius !== undefined ? cfg.trunkColliderRadius : (preset.trunkColliderRadius || 0.34)),
      trunk: Object.assign({}, defTrunk, cfg.trunk || {}),
      branches: Object.assign({}, defBranches, cfg.branches || {}),
      leaves: Object.assign({}, defLeaves, cfg.leaves || {}),
      instances: Array.isArray(cfg.instances) ? cfg.instances : []
    };
  }

  function nxResolveVegInteractingActors(cfg, candidates) {
    var mode = (cfg && cfg.interactionMode) || 'player_auto';
    var ids = (cfg && cfg.interactionTargetIds) || [];
    var sel = new Set(ids);
    if (mode === 'selected') {
      if (sel.size === 0) return [];
      return candidates.filter(function (c) { return sel.has(c.id); });
    }
    if (mode === 'all_actors') {
      return candidates.filter(function (c) { return Boolean(c.isPlayer || c.isDynamic || sel.has(c.id)); });
    }
    return candidates.filter(function (c) { return Boolean(c.isPlayer || sel.has(c.id)); });
  }

  function extractTreeTrunkColliders(cfgInput, parentT3) {
    var cfg = nxResolveFoliageConfig(cfgInput);
    if (cfg.kind !== 'tree' || !cfg.trunkCollider) return [];
    var ox = (parentT3 && parentT3.x) || 0, oy = (parentT3 && parentT3.y) || 0, oz = (parentT3 && parentT3.z) || 0;
    var psx = Math.max(0.1, Math.abs((parentT3 && parentT3.sx) || 1));
    var psy = Math.max(0.1, Math.abs((parentT3 && parentT3.sy) || 1));
    var psz = Math.max(0.1, Math.abs((parentT3 && parentT3.sz) || 1));
    var pRadScale = (psx + psz) * 0.5;
    var out = [];
    for (var i = 0; i < cfg.instances.length; i++) {
      var inst = cfg.instances[i];
      var sc = Math.max(0.25, inst.scale || 1);
      var rad = Math.max(0.1, cfg.trunkColliderRadius * sc * pRadScale);
      var totalH = Math.max(0.9, cfg.trunk.height * sc * psy);
      var halfH = totalH * 0.5;
      out.push({ cx: ox + inst.x * psx, cy: oy + inst.y * psy + halfH, cz: oz + inst.z * psz, radius: rad, halfHeight: halfH, totalHeight: totalH });
    }
    return out;
  }

  function nxCreateTrampleTracker() {
    var pts = [];
    function recordActorPosition(x, z, radius, squash) {
      if (!isFinite(x) || !isFinite(z)) return;
      radius = Math.max(0.35, radius || 1.15);
      squash = Math.max(0, Math.min(1, squash !== undefined ? squash : 1));
      var closestIdx = -1, closestDist = 0.42;
      for (var i = pts.length - 1; i >= 0; i--) {
        var d = Math.hypot(x - pts[i].x, z - pts[i].z);
        if (d < closestDist) { closestDist = d; closestIdx = i; }
      }
      if (closestIdx >= 0) {
        var cur = pts[closestIdx];
        cur.x = x; cur.z = z; cur.squash = Math.max(cur.squash, squash); cur.radius = Math.max(cur.radius, radius);
        return;
      }
      pts.push({ x: x, z: z, squash: squash, radius: radius });
      if (pts.length > NX_VEG_TRAMPLE_SLOTS) pts.shift();
    }
    return {
      recordActorPosition: recordActorPosition,
      recordActorPositions: function (actors, defRad, squash) {
        for (var i = 0; i < actors.length; i++) {
          var a = actors[i];
          recordActorPosition(a.x, a.z, a.radius !== undefined ? a.radius : defRad, squash);
        }
      },
      step: function (dt, recoverySec) {
        if (dt <= 0 || pts.length === 0) return;
        var decay = Math.exp(-dt / Math.max(0.25, recoverySec || 2.4));
        for (var i = pts.length - 1; i >= 0; i--) {
          pts[i].squash *= decay;
          if (pts[i].squash < 0.02) pts.splice(i, 1);
        }
      },
      writeUniforms: function (vec4Arr) {
        for (var i = 0; i < NX_VEG_TRAMPLE_SLOTS; i++) {
          var p = pts[i];
          if (!vec4Arr[i]) vec4Arr[i] = new THREE.Vector4();
          if (p) vec4Arr[i].set(p.x, p.z, p.squash, p.radius);
          else vec4Arr[i].set(9999, 9999, 0, 0.1);
        }
      }
    };
  }

  function nxGetBotanicalTexture(pattern) {
    if (typeof document === 'undefined') return null;
    if (_nxBotanicalTexCache.has(pattern)) return _nxBotanicalTexCache.get(pattern);
    var s = 128, c = document.createElement('canvas'); c.width = s; c.height = s;
    var ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, s, s);
    if (pattern === 'oak') {
      var oC = [[0.5,0.52,0.24,'#2e7d32'],[0.34,0.44,0.19,'#388e3c'],[0.66,0.45,0.19,'#388e3c'],[0.42,0.28,0.18,'#4caf50'],[0.6,0.28,0.17,'#66bb6a'],[0.5,0.2,0.16,'#81c784']];
      oC.forEach(function (d) { ctx.fillStyle = d[3]; ctx.beginPath(); ctx.arc(d[0]*s, d[1]*s, d[2]*s, 0, Math.PI*2); ctx.fill(); });
    } else if (pattern === 'pine') {
      ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0.5*s, 0.92*s); ctx.lineTo(0.5*s, 0.12*s); ctx.stroke();
      for (var pr = 0; pr < 12; pr++) {
        var pt = pr / 11, py = (0.86 - pt*0.72)*s, psp = (0.42 - pt*0.28)*s;
        ctx.strokeStyle = pr > 7 ? '#4caf50' : (pr > 3 ? '#2e7d32' : '#1b5e20'); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0.5*s, py); ctx.lineTo(0.5*s - psp, py - psp*0.42); ctx.moveTo(0.5*s, py); ctx.lineTo(0.5*s + psp, py - psp*0.42); ctx.stroke();
      }
    } else if (pattern === 'palm') {
      ctx.strokeStyle = '#65a30d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0.5*s, 0.95*s); ctx.quadraticCurveTo(0.52*s, 0.5*s, 0.5*s, 0.08*s); ctx.stroke();
      for (var pi = 0; pi < 14; pi++) {
        var ft = pi / 13, fy = (0.86 - ft*0.74)*s, flen = (0.18 + Math.sin(ft*Math.PI)*0.28)*s;
        ctx.fillStyle = ft > 0.6 ? '#a3e635' : '#4d7c0f';
        [-1, 1].forEach(function (dr) {
          ctx.beginPath(); ctx.moveTo(0.5*s, fy); ctx.quadraticCurveTo(0.5*s + dr*flen*0.65, fy - flen*0.12, 0.5*s + dr*flen, fy + flen*0.22); ctx.lineTo(0.5*s, fy + 3); ctx.fill();
        });
      }
    } else if (pattern === 'reed') {
      [0.28, 0.5, 0.72].forEach(function (sx, idx) {
        ctx.strokeStyle = '#65a30d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx*s, 0.98*s); ctx.quadraticCurveTo((sx + (idx-1)*0.04)*s, 0.55*s, sx*s, 0.12*s); ctx.stroke();
        ctx.fillStyle = '#78350f'; ctx.fillRect((sx-0.045)*s, 0.14*s, 0.09*s, 0.22*s);
      });
    } else if (pattern === 'flower') {
      ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(0.5*s, 0.96*s); ctx.lineTo(0.5*s, 0.34*s); ctx.stroke();
      for (var fi = 0; fi < 6; fi++) {
        var fa = (fi / 6) * Math.PI * 2; ctx.fillStyle = '#ffffff'; ctx.beginPath();
        ctx.ellipse(0.5*s + Math.cos(fa)*0.13*s, 0.28*s + Math.sin(fa)*0.13*s, 0.09*s, 0.065*s, fa, 0, Math.PI*2); ctx.fill();
      }
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0.5*s, 0.28*s, 0.075*s, 0, Math.PI*2); ctx.fill();
    } else if (pattern === 'fern') {
      for (var fk = -2; fk <= 2; fk++) {
        var fang = -Math.PI/2 + fk*0.34, tx = 0.5*s + Math.cos(fang)*0.42*s, ty = 0.92*s + Math.sin(fang)*0.72*s;
        ctx.strokeStyle = '#4d7c0f'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0.5*s, 0.94*s); ctx.lineTo(tx, ty); ctx.stroke();
        for (var fj = 1; fj <= 7; fj++) {
          var ff = fj/8, bx = 0.5*s + (tx - 0.5*s)*ff, by = 0.94*s + (ty - 0.94*s)*ff, bw = (1 - ff*0.6)*0.1*s;
          ctx.fillStyle = fj > 4 ? '#a3e635' : '#2e7d32'; ctx.beginPath(); ctx.arc(bx, by, bw*0.45, 0, Math.PI*2); ctx.fill();
        }
      }
    } else {
      var bC = [[0.5,0.64,0.23,'#1b5e20'],[0.32,0.58,0.19,'#2e7d32'],[0.68,0.58,0.19,'#2e7d32'],[0.4,0.39,0.2,'#388e3c'],[0.6,0.39,0.2,'#43a047'],[0.5,0.25,0.18,'#66bb6a']];
      bC.forEach(function (d) { ctx.fillStyle = d[3]; ctx.beginPath(); ctx.arc(d[0]*s, d[1]*s, d[2]*s, 0, Math.PI*2); ctx.fill(); });
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _nxBotanicalTexCache.set(pattern, tex);
    return tex;
  }

  function nxCreateVegUniforms(cfg, ov) {
    var rad = ((cfg.windDirDeg || 35) * Math.PI) / 180;
    var tArr = [];
    for (var i = 0; i < NX_VEG_TRAMPLE_SLOTS; i++) tArr.push(new THREE.Vector4(9999, 9999, 0, 0.1));
    var defRefH = cfg.kind === 'tree' ? Math.max(1, (cfg.trunk && cfg.trunk.height) || 3.3) : 1.0;
    var defAnchor = cfg.kind === 'tree' ? 0.45 : 0.0;
    return {
      uTime: { value: 0 },
      uWindStrength: { value: cfg.windStrength },
      uWindSpeed: { value: cfg.windSpeed },
      uWindDir: { value: new THREE.Vector2(Math.cos(rad), Math.sin(rad)).normalize() },
      uGustStrength: { value: cfg.gustStrength },
      uGustFreq: { value: cfg.gustFreq },
      uStiffness: { value: Math.max(0.25, (ov && ov.stiffness !== undefined) ? ov.stiffness : cfg.stiffness) },
      uGustResponse: { value: cfg.gustResponse },
      uShakeVsBend: { value: (ov && ov.shakeVsBend !== undefined) ? ov.shakeVsBend : cfg.shakeVsBend },
      uRefHeight: { value: (ov && ov.refHeight !== undefined) ? ov.refHeight : defRefH },
      uBaseY: { value: (ov && ov.baseY !== undefined) ? ov.baseY : 0.0 },
      uTrunkAnchorFrac: { value: (ov && ov.trunkAnchorFrac !== undefined) ? ov.trunkAnchorFrac : defAnchor },
      uPlayerPos: { value: new THREE.Vector3(9999, -999, 9999) },
      uInteractionRadius: { value: cfg.interactionRadius },
      uTramplePoints: { value: tArr }
    };
  }

  function nxApplyVegShader(mat, u, cacheKey) {
    mat.customProgramCacheKey = function () { return 'nx_veg_v4_' + (cacheKey || 'v4'); };
    mat.onBeforeCompile = function (shader) {
      Object.keys(u).forEach(function (k) { shader.uniforms[k] = u[k]; });
      shader.vertexShader = NX_VEG_UNIFORMS_GLSL + shader.vertexShader.replace('#include <begin_vertex>', NX_VEG_VERTEX_GLSL);
    };
  }

  function nxAppendTube(pos, norm, uv, idx, pts, r0, r1, radSegs, flare) {
    var segC = pts.length - 1; if (segC < 1) return;
    var baseV = pos.length / 3;
    var up = new THREE.Vector3(0, 1, 0), tang = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), refV = new THREE.Vector3(1, 0, 0);
    for (var i = 0; i <= segC; i++) {
      var t = i / segC, p = pts[i], pP = pts[Math.max(0, i - 1)], pN = pts[Math.min(segC, i + 1)];
      tang.set(pN.x - pP.x, pN.y - pP.y, pN.z - pP.z);
      if (tang.lengthSq() < 1e-6) tang.copy(up); else tang.normalize();
      refV.set(Math.abs(tang.x) > 0.85 ? 0 : 1, Math.abs(tang.x) > 0.85 ? 1 : 0, 0);
      bin.crossVectors(tang, refV).normalize(); nrm.crossVectors(bin, tang).normalize();
      var r = (r0 + (r1 - r0) * t) * (i === 0 ? flare : 1);
      for (var s = 0; s <= radSegs; s++) {
        var ang = (s / radSegs) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
        var nx = nrm.x * ca + bin.x * sa, ny = nrm.y * ca + bin.y * sa, nz = nrm.z * ca + bin.z * sa;
        pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); norm.push(nx, ny, nz); uv.push(s / radSegs, t * 2);
      }
    }
    var stride = radSegs + 1;
    for (var ii = 0; ii < segC; ii++) {
      for (var ss = 0; ss < radSegs; ss++) {
        var a = baseV + ii * stride + ss, b = baseV + (ii + 1) * stride + ss, c = baseV + (ii + 1) * stride + ss + 1, d = baseV + ii * stride + ss + 1;
        idx.push(a, b, d, b, c, d);
      }
    }
  }

  function nxAppendLeafCard(pos, norm, uv, mask, idx, cx, cy, cz, size, yaw, pitch, planes) {
    var half = size * 0.5, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    var v = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (var p = 0; p < planes; p++) {
      var fullQ = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, (p / planes) * Math.PI));
      var corners = [[-half, -half * 0.55, 0, 0, 0], [half, -half * 0.55, 0, 1, 0], [half, half * 0.85, 0, 1, 1], [-half, half * 0.85, 0, 0, 1]];
      n.set(0, 0.35, 1).normalize().applyQuaternion(fullQ);
      var bv = pos.length / 3;
      for (var k = 0; k < 4; k++) {
        v.set(corners[k][0], corners[k][1], corners[k][2]).applyQuaternion(fullQ);
        pos.push(cx + v.x, cy + v.y, cz + v.z); norm.push(n.x, n.y, n.z); uv.push(corners[k][3], corners[k][4]); mask.push(1.0);
      }
      idx.push(bv, bv + 1, bv + 2, bv, bv + 2, bv + 3);
    }
  }

  function nxMakeGeom(pos, norm, uv, idx, maskValOrArr) {
    var g = new THREE.BufferGeometry();
    var sp = pos.length >= 9 ? new Float32Array(pos) : new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]);
    var vc = sp.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    if (norm.length === vc * 3) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norm), 3)); else g.computeVertexNormals();
    if (uv.length === vc * 2) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    if (Array.isArray(maskValOrArr) && maskValOrArr.length === vc) g.setAttribute('aLeafMask', new THREE.BufferAttribute(new Float32Array(maskValOrArr), 1));
    else { var ma = new Float32Array(vc); ma.fill(typeof maskValOrArr === 'number' ? maskValOrArr : 0); g.setAttribute('aLeafMask', new THREE.BufferAttribute(ma, 1)); }
    if (idx.length >= 3 && pos.length >= 9) g.setIndex(idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  function nxBuildTreeLod(cfg, seed, lod) {
    var rand = nxMulberry32(seed);
    var bp = [], bn = [], bu = [], bi = [], lp = [], ln = [], lu = [], lm = [], li = [];
    var H = cfg.trunk.height, r0 = cfg.trunk.baseRadius, r1 = cfg.trunk.topRadius, curve = cfg.trunk.curve, flare = cfg.trunk.flare;
    if (lod === 'far') {
      nxAppendTube(bp, bn, bu, bi, [{ x: 0, y: 0, z: 0 }, { x: curve * 0.25, y: H * 0.5, z: 0 }, { x: curve * 0.45, y: H * 0.9, z: 0 }], Math.max(0.2, r0 * 1.35), r1 * 1.1, 4, 1.2);
      nxAppendLeafCard(lp, ln, lu, lm, li, curve * 0.4, H * 0.92, 0, cfg.leaves.cardSize * 1.85, rand() * Math.PI, 0, 2);
      return { bark: nxMakeGeom(bp, bn, bu, bi, 0), leaves: nxMakeGeom(lp, ln, lu, li, lm) };
    }
    var steps = lod === 'near' ? 6 : 3, radSegs = lod === 'near' ? 7 : 4, bendDir = rand() * Math.PI * 2;
    var bx = Math.cos(bendDir) * curve, bz = Math.sin(bendDir) * curve, tPts = [];
    for (var i = 0; i <= steps; i++) {
      var t = i / steps, arch = Math.sin(t * Math.PI * 0.5) * t;
      tPts.push({ x: bx * arch + (rand() - 0.5) * 0.05 * t, y: H * t, z: bz * arch + (rand() - 0.5) * 0.05 * t });
    }
    nxAppendTube(bp, bn, bu, bi, tPts, r0, r1, radSegs, flare);
    var bCnt = lod === 'near' ? Math.max(2, cfg.branches.count) : Math.max(2, Math.ceil(cfg.branches.count * 0.6));
    var levels = lod === 'near' ? Math.max(1, Math.min(2, cfg.branches.levels)) : 1;
    var angR = (cfg.branches.angleDeg * Math.PI) / 180, sprR = (cfg.branches.spreadDeg * Math.PI) / 180;
    var isPalm = cfg.leaves.pattern === 'palm' || cfg.speciesId === 'palm';
    var hang = Math.max(0, Math.min(1, cfg.branches.hangingFoliage || 0));
    for (var bii = 0; bii < bCnt; bii++) {
      var tt = isPalm ? 0.94 + (bii / bCnt) * 0.05 : 0.45 + (bii / Math.max(1, bCnt)) * 0.5;
      var tIdx = Math.min(steps - 1, Math.floor(tt * steps)), lF = tt * steps - tIdx;
      var pA = tPts[tIdx], pB = tPts[tIdx + 1];
      var ox = pA.x + (pB.x - pA.x) * lF, oy = pA.y + (pB.y - pA.y) * lF, oz = pA.z + (pB.z - pA.z) * lF;
      var yaw = bii * 2.3999632 + (rand() - 0.5) * sprR, pitch = angR + (rand() - 0.5) * sprR * 0.45;
      var bLen = H * cfg.branches.lengthRatio * (0.82 + rand() * 0.34) * (isPalm ? 1 : 1 - tt * 0.25);
      var dx = Math.cos(yaw) * Math.sin(pitch), dy = Math.cos(pitch), dz = Math.sin(yaw) * Math.sin(pitch);
      var mx = ox + dx * bLen * 0.55, my = oy + dy * bLen * 0.58, mz = oz + dz * bLen * 0.55;
      var tx = ox + dx * bLen, ty = oy + dy * bLen - (isPalm ? bLen * 0.28 : 0), tz = oz + dz * bLen;
      var brR = Math.max(0.035, r1 * 0.85);
      nxAppendTube(bp, bn, bu, bi, [{ x: ox, y: oy, z: oz }, { x: mx, y: my, z: mz }, { x: tx, y: ty, z: tz }], brR, brR * 0.42, lod === 'near' ? 5 : 3, 1);
      var cSz = cfg.leaves.cardSize * (lod === 'near' ? 0.92 + rand() * 0.28 : 1.25);
      nxAppendLeafCard(lp, ln, lu, lm, li, tx, ty + (isPalm ? -0.1 : 0.08), tz, cSz, yaw, isPalm ? 0.42 : (rand() - 0.5) * 0.45, lod === 'near' ? 2 : 1);
      if (levels >= 2) {
        for (var sb = 0; sb < 2; sb++) {
          var sYaw = yaw + (sb === 0 ? 0.65 : -0.65) + (rand() - 0.5) * 0.3, sLen = bLen * 0.54;
          var sx = mx + Math.cos(sYaw) * sLen * 0.78, sy = my + sLen * 0.42, sz = mz + Math.sin(sYaw) * sLen * 0.78;
          nxAppendTube(bp, bn, bu, bi, [{ x: mx, y: my, z: mz }, { x: sx, y: sy, z: sz }], brR * 0.62, brR * 0.25, 4, 1);
          nxAppendLeafCard(lp, ln, lu, lm, li, sx, sy, sz, cSz * 0.88, sYaw, (rand() - 0.5) * 0.5, 2);
        }
      }
      if (lod === 'near' && hang > 0.05 && rand() < hang + 0.15) {
        nxAppendLeafCard(lp, ln, lu, lm, li, tx * 0.85, ty - cSz * 0.45, tz * 0.85, cSz * 0.58, yaw + 0.5, 0.15, 1);
      }
    }
    var topP = tPts[tPts.length - 1];
    for (var cc = 0; cc < (lod === 'near' ? 3 : 2); cc++) {
      nxAppendLeafCard(lp, ln, lu, lm, li, topP.x + (rand() - 0.5) * 0.35, topP.y + 0.2 + cc * 0.18, topP.z + (rand() - 0.5) * 0.35, cfg.leaves.cardSize * (lod === 'near' ? 1.05 : 1.35), rand() * Math.PI, (rand() - 0.5) * 0.35, 2);
    }
    return { bark: nxMakeGeom(bp, bn, bu, bi, 0), leaves: nxMakeGeom(lp, ln, lu, li, lm) };
  }

  function nxBuildGrassTuftGeom(h, w, blades) {
    var pos = [], nrm = [], uv = [], msk = [], idx = [];
    for (var b = 0; b < blades; b++) {
      var yaw = (b / blades) * Math.PI * 2 + (b % 2) * 0.25, ox = Math.cos(yaw) * w * 0.22, oz = Math.sin(yaw) * w * 0.22;
      var ca = Math.cos(yaw + Math.PI * 0.5), sa = Math.sin(yaw + Math.PI * 0.5), lx = Math.cos(yaw) * w * 0.28, lz = Math.sin(yaw) * w * 0.28;
      var bw = w * 0.13, bh = h * (0.82 + (b % 3) * 0.14), base = pos.length / 3;
      var pts = [[ox - ca*bw, 0, oz - sa*bw, 0, 0, 0], [ox + ca*bw, 0, oz + sa*bw, 1, 0, 0], [ox + lx*0.35 - ca*bw*0.55, bh*0.52, oz + lz*0.35 - sa*bw*0.55, 0.15, 0.5, 0.55], [ox + lx*0.35 + ca*bw*0.55, bh*0.52, oz + lz*0.35 + sa*bw*0.55, 0.85, 0.5, 0.55], [ox + lx, bh, oz + lz, 0.5, 1, 1]];
      for (var k = 0; k < 5; k++) { pos.push(pts[k][0], pts[k][1], pts[k][2]); nrm.push(Math.cos(yaw)*0.25, 0.9, Math.sin(yaw)*0.25); uv.push(pts[k][3], pts[k][4]); msk.push(pts[k][5]); }
      idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
    }
    return nxMakeGeom(pos, nrm, uv, idx, msk);
  }

  function nxBuildCrossCardGeom(w, h, planes, tilt) {
    var pos = [], nrm = [], uv = [], msk = [], idx = [], hw = w * 0.5;
    var up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(1, 0, 0), v = new THREE.Vector3(), n = new THREE.Vector3();
    for (var p = 0; p < planes; p++) {
      var qR = new THREE.Quaternion().setFromAxisAngle(up, (p / planes) * Math.PI);
      qR.multiply(new THREE.Quaternion().setFromAxisAngle(right, p % 2 === 0 ? tilt : -tilt));
      var base = pos.length / 3, cs = [[-hw,0,0,0,0],[hw,0,0,1,0],[hw,h,0,1,1],[-hw,h,0,0,1]];
      n.set(0, 0.3, 1).normalize().applyQuaternion(qR);
      for (var k = 0; k < 4; k++) {
        v.set(cs[k][0], cs[k][1], cs[k][2]).applyQuaternion(qR);
        pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z); uv.push(cs[k][3], cs[k][4]); msk.push(cs[k][1] / Math.max(0.1, h));
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return nxMakeGeom(pos, nrm, uv, idx, msk);
  }

  var _nxVegProj = null, _nxVegFrustum = null, _nxVegSphere = null, _nxVegVec = null, _nxVegFwd = null, _nxVegScale = null, _nxVegQuat = null;
  function nxEnsureFrustumScratch() {
    if (!_nxVegProj) {
      _nxVegProj = new THREE.Matrix4();
      _nxVegFrustum = new THREE.Frustum();
      _nxVegSphere = new THREE.Sphere();
      _nxVegVec = new THREE.Vector3();
      _nxVegFwd = new THREE.Vector3();
      _nxVegScale = new THREE.Vector3();
      _nxVegQuat = new THREE.Quaternion();
    }
  }

  function createWindFoliageInstancedMesh(cfgInput, extraOpts) {
    var cfg = nxResolveFoliageConfig(cfgInput);
    var opts = extraOpts || {};
    var instances = cfg.instances;
    var count = instances.length;
    var group = new THREE.Group();
    var primaryUniforms = nxCreateVegUniforms(cfg);
    var uniformsList = [primaryUniforms];
    var trampleTracker = nxCreateTrampleTracker();

    var matrices = new Float32Array(Math.max(1, count) * 16);
    var variants = new Float32Array(Math.max(1, count));
    var colors = new Float32Array(Math.max(1, count) * 3);
    var posXZ = new Float32Array(Math.max(1, count) * 3);
    var scalesArr = new Float32Array(Math.max(1, count));
    var baseCol = new THREE.Color(cfg.colorBase), tipCol = new THREE.Color(cfg.colorTip), tmpCol = new THREE.Color();
    var dummy = new THREE.Object3D();

    var upVec = new THREE.Vector3(0, 1, 0), normVec = new THREE.Vector3(0, 1, 0);
    var qTilt = new THREE.Quaternion(), qSpin = new THREE.Quaternion();
    for (var i = 0; i < count; i++) {
      var it = instances[i];
      var sc = Math.max(0.2, it.scale || 1);
      dummy.position.set(it.x, it.y, it.z);
      qSpin.setFromAxisAngle(upVec, it.rotY || 0);
      if (cfg.alignToNormal && typeof opts.groundHeightFn === 'function') {
        var hL = opts.groundHeightFn(it.x - 0.35, it.z), hR = opts.groundHeightFn(it.x + 0.35, it.z);
        var hD = opts.groundHeightFn(it.x, it.z - 0.35), hU = opts.groundHeightFn(it.x, it.z + 0.35);
        normVec.set(hL - hR, 0.7, hD - hU).normalize();
        qTilt.setFromUnitVectors(upVec, normVec);
        dummy.quaternion.multiplyQuaternions(qTilt, qSpin);
      } else {
        dummy.quaternion.copy(qSpin);
      }
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      matrices.set(dummy.matrix.elements, i * 16);
      scalesArr[i] = sc;
      var rawV = it.variant !== undefined ? Number(it.variant) : ((i * 0.6180339) % 1);
      var normV = rawV > 1 ? (rawV % 5) / 4 : Math.max(0, Math.min(1, rawV));
      variants[i] = normV;
      posXZ[i * 3] = it.x; posXZ[i * 3 + 1] = it.y; posXZ[i * 3 + 2] = it.z;
      tmpCol.copy(baseCol).lerp(tipCol, 0.28 + normV * 0.72);
      colors[i * 3] = tmpCol.r; colors[i * 3 + 1] = tmpCol.g; colors[i * 3 + 2] = tmpCol.b;
    }

    var updateCullFn = null;
    if (cfg.kind === 'tree') {
      var leafTex = opts.leafTexture || nxGetBotanicalTexture(cfg.leaves.pattern);
      var barkTex = opts.barkTexture || null;
      var treeRefH = Math.max(1, (cfg.trunk && cfg.trunk.height) || 3.3);
      var leafU = nxCreateVegUniforms(cfg, { stiffness: Math.max(1.05, cfg.stiffness * 1.55), shakeVsBend: cfg.shakeVsBend, refHeight: treeRefH, trunkAnchorFrac: 0.42 });
      var barkU = nxCreateVegUniforms(cfg, { stiffness: Math.max(1.35, cfg.stiffness * 2.1), shakeVsBend: 0.0, refHeight: treeRefH, trunkAnchorFrac: 0.45 });
      uniformsList = [leafU, barkU];
      primaryUniforms = leafU;
      var barkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(barkTex ? '#ffffff' : cfg.trunk.color), map: barkTex || null, roughness: 0.9, metalness: 0.04 });
      nxApplyVegShader(barkMat, barkU, 'tree_bark');
      var leafMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffffff'), map: leafTex || null, alphaTest: leafTex ? (cfg.leaves.alphaCutoff || 0.38) : 0, side: THREE.DoubleSide, roughness: 0.78, metalness: 0.02 });
      nxApplyVegShader(leafMat, leafU, 'tree_leaf');
      var maxAlloc = Math.max(1, count);
      function mkLodBatch(lodPair) {
        var bvAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxAlloc), 1);
        var lvAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxAlloc), 1);
        lodPair.bark.setAttribute('aVariant', bvAttr);
        lodPair.leaves.setAttribute('aVariant', lvAttr);
        var bInst = new THREE.InstancedMesh(lodPair.bark, barkMat, maxAlloc);
        var lInst = new THREE.InstancedMesh(lodPair.leaves, leafMat, maxAlloc);
        bInst.frustumCulled = false; lInst.frustumCulled = false;
        bInst.castShadow = Boolean(opts.castShadow); bInst.receiveShadow = opts.receiveShadow !== false;
        lInst.castShadow = Boolean(opts.castShadow); lInst.receiveShadow = opts.receiveShadow !== false;
        bInst.count = 0; lInst.count = 0;
        var wC = new THREE.Color('#ffffff');
        for (var k = 0; k < maxAlloc; k++) { bInst.setColorAt(k, wC); lInst.setColorAt(k, wC); }
        group.add(bInst, lInst);
        return { bInst: bInst, lInst: lInst, bvAttr: bvAttr, lvAttr: lvAttr };
      }
      var nearB = mkLodBatch(nxBuildTreeLod(cfg, cfg.seed, 'near'));
      var midB = mkLodBatch(nxBuildTreeLod(cfg, cfg.seed, 'mid'));
      var farB = mkLodBatch(nxBuildTreeLod(cfg, cfg.seed, 'far'));
      var lastCx = NaN, lastCz = NaN, lastFx = NaN, lastFy = NaN, lastFz = NaN;
      var treeHalfH = Math.max(1.2, cfg.trunk.height * 0.55);
      var baseTreeRad = Math.max(2.6, cfg.trunk.height * 0.95);
      updateCullFn = function (camPos, camera) {
        nxEnsureFrustumScratch();
        var cx = camPos ? camPos.x : 0, cz = camPos ? camPos.z : 0;
        var moved = !isFinite(lastCx) || Math.hypot(cx - lastCx, cz - lastCz) >= 1.5;
        var hasFr = false;
        if (camera) {
          camera.updateMatrixWorld();
          _nxVegProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
          _nxVegFrustum.setFromProjectionMatrix(_nxVegProj);
          hasFr = true;
          camera.getWorldDirection(_nxVegFwd);
          if (!isFinite(lastFx) || (lastFx * _nxVegFwd.x + lastFy * _nxVegFwd.y + lastFz * _nxVegFwd.z) < 0.996) moved = true;
          lastFx = _nxVegFwd.x; lastFy = _nxVegFwd.y; lastFz = _nxVegFwd.z;
        }
        if (!moved) return;
        lastCx = cx; lastCz = cz;
        group.updateMatrixWorld(true);
        group.matrixWorld.decompose(_nxVegVec, _nxVegQuat, _nxVegScale);
        var gScaleMax = Math.max(0.2, Math.abs(_nxVegScale.x), Math.abs(_nxVegScale.y), Math.abs(_nxVegScale.z));
        var nN = 0, nM = 0, nF = 0, nearSq = cfg.lodNear * cfg.lodNear, midSq = cfg.lodMid * cfg.lodMid, farSq = cfg.lodFar * cfg.lodFar;
        function putBatch(bt, slot, si) {
          bt.bInst.instanceMatrix.array.set(matrices.subarray(si * 16, si * 16 + 16), slot * 16);
          bt.lInst.instanceMatrix.array.set(matrices.subarray(si * 16, si * 16 + 16), slot * 16);
          bt.bvAttr.array[slot] = variants[si]; bt.lvAttr.array[slot] = variants[si];
          if (bt.lInst.instanceColor) {
            bt.lInst.instanceColor.array[slot * 3] = Math.min(1.15, 0.72 + colors[si * 3] * 0.42);
            bt.lInst.instanceColor.array[slot * 3 + 1] = Math.min(1.15, 0.72 + colors[si * 3 + 1] * 0.42);
            bt.lInst.instanceColor.array[slot * 3 + 2] = Math.min(1.15, 0.72 + colors[si * 3 + 2] * 0.42);
          }
        }
        for (var idx = 0; idx < count; idx++) {
          var tsc = scalesArr[idx];
          _nxVegVec.set(posXZ[idx * 3], posXZ[idx * 3 + 1] + treeHalfH * tsc, posXZ[idx * 3 + 2]).applyMatrix4(group.matrixWorld);
          var dx = _nxVegVec.x - cx, dz = _nxVegVec.z - cz, dSq = dx * dx + dz * dz;
          if (dSq > farSq) continue;
          if (hasFr) {
            _nxVegSphere.center.copy(_nxVegVec);
            _nxVegSphere.radius = baseTreeRad * tsc * gScaleMax;
            if (!_nxVegFrustum.intersectsSphere(_nxVegSphere)) continue;
          }
          if (dSq <= nearSq) putBatch(nearB, nN++, idx);
          else if (dSq <= midSq) putBatch(midB, nM++, idx);
          else putBatch(farB, nF++, idx);
        }
        [[nearB, nN], [midB, nM], [farB, nF]].forEach(function (pair) {
          var bt = pair[0], cnt = pair[1];
          bt.bInst.count = cnt; bt.lInst.count = cnt;
          bt.bInst.visible = cnt > 0; bt.lInst.visible = cnt > 0;
          bt.bInst.instanceMatrix.needsUpdate = true; bt.lInst.instanceMatrix.needsUpdate = true;
          bt.bvAttr.needsUpdate = true; bt.lvAttr.needsUpdate = true;
          if (bt.lInst.instanceColor) bt.lInst.instanceColor.needsUpdate = true;
        });
      };
      updateCullFn(null, null);
    } else {
      var geom, useAlpha = false, clumpH = 1.1;
      if (cfg.kind === 'short_lawn') { geom = nxBuildGrassTuftGeom(0.46, 0.56, 4); clumpH = 0.6; }
      else if (cfg.kind === 'tall_grass') { geom = nxBuildGrassTuftGeom(0.98, 0.65, 3); clumpH = 1.15; }
      else if (cfg.kind === 'reed') { geom = nxBuildCrossCardGeom(0.95, 1.55, 2, 0.05); useAlpha = true; clumpH = 1.65; }
      else if (cfg.kind === 'flower') { geom = nxBuildCrossCardGeom(0.68, 0.78, 2, 0.08); useAlpha = true; clumpH = 0.88; }
      else { geom = nxBuildCrossCardGeom(1.15, 1.05, 3, 0.14); useAlpha = true; clumpH = 1.35; }
      var aTex = (useAlpha || opts.leafTexture) ? (opts.leafTexture || nxGetBotanicalTexture(cfg.leaves.pattern)) : null;
      var mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(aTex ? '#ffffff' : cfg.colorTip), map: aTex || null, alphaTest: aTex ? (cfg.leaves.alphaCutoff || 0.38) : 0, side: THREE.DoubleSide, roughness: 0.8, metalness: 0.03 });
      nxApplyVegShader(mat, primaryUniforms, 'fol_' + cfg.kind);

      var CHUNK_SZ = 18;
      var buckets = new Map();
      for (var bi = 0; bi < count; bi++) {
        var bKey = Math.floor(posXZ[bi * 3] / CHUNK_SZ) + '_' + Math.floor(posXZ[bi * 3 + 2] / CHUNK_SZ);
        var bList = buckets.get(bKey);
        if (bList) bList.push(bi); else buckets.set(bKey, [bi]);
      }
      var chunkBatches = [];
      buckets.forEach(function (indices) {
        var cc = indices.length;
        var cVar = new Float32Array(cc);
        var minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (var k = 0; k < cc; k++) {
          var si = indices[k], scK = scalesArr[si];
          cVar[k] = variants[si];
          var px = posXZ[si * 3], py = posXZ[si * 3 + 1], pz = posXZ[si * 3 + 2];
          var hP = clumpH * scK, wP = 0.8 * scK;
          if (px - wP < minX) minX = px - wP; if (py < minY) minY = py; if (pz - wP < minZ) minZ = pz - wP;
          if (px + wP > maxX) maxX = px + wP; if (py + hP > maxY) maxY = py + hP; if (pz + wP > maxZ) maxZ = pz + hP;
        }
        var cGeom = new THREE.BufferGeometry();
        cGeom.index = geom.index;
        cGeom.attributes = Object.assign({}, geom.attributes);
        cGeom.setAttribute('aVariant', new THREE.InstancedBufferAttribute(cVar, 1));
        var lCtr = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
        var lRad = Math.max(1.2, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5 + 0.5);
        cGeom.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
        cGeom.boundingSphere = new THREE.Sphere(lCtr.clone(), lRad);
        var instMesh = new THREE.InstancedMesh(cGeom, mat, cc);
        instMesh.frustumCulled = true;
        instMesh.castShadow = Boolean(opts.castShadow) && cfg.kind === 'bush';
        instMesh.receiveShadow = opts.receiveShadow !== false;
        instMesh.count = cc;
        instMesh.boundingBox = cGeom.boundingBox.clone();
        instMesh.boundingSphere = cGeom.boundingSphere.clone();
        for (var k2 = 0; k2 < cc; k2++) {
          var si2 = indices[k2];
          instMesh.instanceMatrix.array.set(matrices.subarray(si2 * 16, si2 * 16 + 16), k2 * 16);
          if (aTex) tmpCol.setRGB(0.75 + colors[si2 * 3] * 0.4, 0.75 + colors[si2 * 3 + 1] * 0.4, 0.75 + colors[si2 * 3 + 2] * 0.4);
          else tmpCol.setRGB(colors[si2 * 3], colors[si2 * 3 + 1], colors[si2 * 3 + 2]);
          instMesh.setColorAt(k2, tmpCol);
        }
        instMesh.instanceMatrix.needsUpdate = true;
        if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
        group.add(instMesh);
        chunkBatches.push({ inst: instMesh, center: lCtr, radius: lRad });
      });
      var farDist = Math.max(14, cfg.lodFar);
      updateCullFn = function (camPos, camera) {
        if (chunkBatches.length === 0) return;
        nxEnsureFrustumScratch();
        group.updateMatrixWorld(true);
        group.matrixWorld.decompose(_nxVegVec, _nxVegQuat, _nxVegScale);
        var gScaleMax = Math.max(0.2, Math.abs(_nxVegScale.x), Math.abs(_nxVegScale.y), Math.abs(_nxVegScale.z));
        var hasFr = false;
        if (camera) {
          camera.updateMatrixWorld();
          _nxVegProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
          _nxVegFrustum.setFromProjectionMatrix(_nxVegProj);
          hasFr = true;
        }
        var hasCp = Boolean(camPos && isFinite(camPos.x) && isFinite(camPos.z));
        var cx = camPos ? camPos.x : 0, cy = camPos ? camPos.y : 0, cz = camPos ? camPos.z : 0;
        for (var chi = 0; chi < chunkBatches.length; chi++) {
          var ch = chunkBatches[chi];
          _nxVegVec.copy(ch.center).applyMatrix4(group.matrixWorld);
          var wR = ch.radius * gScaleMax, show = true;
          if (hasCp && Math.hypot(_nxVegVec.x - cx, _nxVegVec.y - cy, _nxVegVec.z - cz) > farDist + wR) show = false;
          if (show && hasFr) {
            _nxVegSphere.center.copy(_nxVegVec);
            _nxVegSphere.radius = wR;
            if (!_nxVegFrustum.intersectsSphere(_nxVegSphere)) show = false;
          }
          ch.inst.visible = show;
        }
      };
    }

    return {
      mesh: group,
      uniforms: primaryUniforms,
      uniformsList: uniformsList,
      resolvedConfig: cfg,
      update: function (elapsedTime, dt, camPos, playerPos, camera) {
        var actors = Array.isArray(playerPos) ? playerPos : (playerPos ? [playerPos] : []);
        if (cfg.trampleRecoverySec > 0) {
          if (actors.length > 0) trampleTracker.recordActorPositions(actors, cfg.interactionRadius * 0.72, 0.85);
          trampleTracker.step(dt, cfg.trampleRecoverySec);
        }
        var primaryA = actors[0] || null;
        if (actors.length > 1) {
          var rx = camPos ? camPos.x : group.position.x, rz = camPos ? camPos.z : group.position.z, bestD = Infinity;
          for (var ai = 0; ai < actors.length; ai++) {
            var ad2 = (actors[ai].x - rx) * (actors[ai].x - rx) + (actors[ai].z - rz) * (actors[ai].z - rz);
            if (ad2 < bestD) { bestD = ad2; primaryA = actors[ai]; }
          }
        }
        for (var ui = 0; ui < uniformsList.length; ui++) {
          uniformsList[ui].uTime.value = elapsedTime;
          if (primaryA) uniformsList[ui].uPlayerPos.value.set(primaryA.x, primaryA.y, primaryA.z);
          else uniformsList[ui].uPlayerPos.value.set(9999, -999, 9999);
          trampleTracker.writeUniforms(uniformsList[ui].uTramplePoints.value);
        }
        if (updateCullFn) updateCullFn(camPos, camera);
      }
    };
  }
`;
}
