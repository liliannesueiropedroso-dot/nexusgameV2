/**
 * Motor compartido de Reglas Sin Techo (A-E) para paquetes HTML5 exportados (2D PixiJS y 3D Three.js).
 * Cero eval() / cero new Function(): evaluador de expresiones seguro en JS puro.
 */

export function buildHtml5RulesRuntimeScript(): string {
  return `
  // ============================================================================
  // NEXUS RULES ENGINE RUNTIME (HTML5 EXPORT PARITY - NO EVAL)
  // ============================================================================
  function nxParseLiteral(val) {
    if (typeof val === 'number' || typeof val === 'boolean') return val;
    if (Array.isArray(val)) return val.slice();
    if (val && typeof val === 'object') return Object.assign({}, val);
    if (val === undefined || val === null) return '';
    var s = String(val).trim();
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (s !== '' && !isNaN(Number(s))) return Number(s);
    if ((s[0] === '[' && s[s.length - 1] === ']') || (s[0] === '{' && s[s.length - 1] === '}')) {
      try { return JSON.parse(s); } catch (_) {}
    }
    return String(val);
  }

  function nxReadVar(name, vars, localVars, paramVars, ctx) {
    if (!name) return undefined;
    var k = String(name).trim();
    if (k.indexOf('$local.') === 0 && localVars) return localVars.get(k.slice(7));
    if (k.indexOf('$param.') === 0 && paramVars) return paramVars.get(k.slice(7));
    if (k === '$self.x' && ctx && ctx.owner) return ctx.owner.x || 0;
    if (k === '$self.y' && ctx && ctx.owner) return ctx.owner.y || 0;
    if (k === '$self.z' && ctx && ctx.owner) return ctx.owner.z || 0;
    if (k === '$self.hp' && ctx && ctx.owner) return ctx.owner.hp || 0;
    if (vars && vars.has(k)) return vars.get(k);
    if (localVars && localVars.has(k)) return localVars.get(k);
    if (paramVars && paramVars.has(k)) return paramVars.get(k);
    return undefined;
  }

  function nxEvalExpr(expr, vars, localVars, paramVars, ctx, extra) {
    if (typeof expr === 'number' || typeof expr === 'boolean') return expr;
    if (Array.isArray(expr)) return expr;
    var raw = String(expr === undefined || expr === null ? '' : expr).trim();
    if (!raw) return 0;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (!isNaN(Number(raw)) && raw !== '') return Number(raw);
    if ((raw[0] === '"' && raw[raw.length - 1] === '"') || (raw[0] === "'" && raw[raw.length - 1] === "'")) {
      return raw.slice(1, -1);
    }

    // Tokenizador seguro (sin eval / new Function)
    var tokens = [];
    var i = 0;
    while (i < raw.length) {
      var ch = raw[i];
      if (ch === ' ' || ch === '\\t' || ch === '\\n' || ch === '\\r') { i++; continue; }
      if (ch === '"' || ch === "'") {
        var q = ch; i++; var str = '';
        while (i < raw.length && raw[i] !== q) {
          if (raw[i] === '\\\\' && i + 1 < raw.length) { i++; }
          str += raw[i++];
        }
        i++;
        tokens.push({ t: 'str', v: str });
        continue;
      }
      if ((ch >= '0' && ch <= '9') || (ch === '.' && raw[i + 1] >= '0' && raw[i + 1] <= '9')) {
        var ns = '';
        while (i < raw.length && ((raw[i] >= '0' && raw[i] <= '9') || raw[i] === '.')) ns += raw[i++];
        tokens.push({ t: 'num', v: Number(ns) });
        continue;
      }
      var two = raw.slice(i, i + 2);
      if (two === '==' || two === '!=' || two === '>=' || two === '<=' || two === '&&' || two === '||') {
        tokens.push({ t: 'op', v: two });
        i += 2;
        continue;
      }
      if (ch === '[' || ch === ']') {
        tokens.push({ t: 'punc', v: ch });
        i++;
        continue;
      }
      if ('+-*/%().,<>!?'.indexOf(ch) >= 0) {
        tokens.push({ t: ch === '(' || ch === ')' || ch === ',' || ch === '.' || ch === '?' ? 'punc' : 'op', v: ch });
        i++;
        continue;
      }
      if (ch === '$' || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
        var id = '';
        while (i < raw.length && /[a-zA-Z0-9_.$]/.test(raw[i])) id += raw[i++];
        if (id === 'true') tokens.push({ t: 'bool', v: true });
        else if (id === 'false') tokens.push({ t: 'bool', v: false });
        else tokens.push({ t: 'id', v: id });
        continue;
      }
      i++;
    }

    var pos = 0;
    function peek() { return tokens[pos]; }
    function next() { return tokens[pos++]; }
    function callMath(fnName, args) {
      var a = Number(args[0] || 0), b = Number(args[1] || 0), c = Number(args[2] || 0);
      if (fnName === 'abs') return Math.abs(a);
      if (fnName === 'round') return Math.round(a);
      if (fnName === 'floor') return Math.floor(a);
      if (fnName === 'ceil') return Math.ceil(a);
      if (fnName === 'sqrt') return Math.sqrt(Math.max(0, a));
      if (fnName === 'sin') return Math.sin(a);
      if (fnName === 'cos') return Math.cos(a);
      if (fnName === 'tan') return Math.tan(a);
      if (fnName === 'atan2') return Math.atan2(a, b);
      if (fnName === 'pow') return Math.pow(a, b);
      if (fnName === 'min') return args.length ? Math.min.apply(null, args.map(Number)) : 0;
      if (fnName === 'max') return args.length ? Math.max.apply(null, args.map(Number)) : 0;
      if (fnName === 'clamp') return Math.max(b, Math.min(c, a));
      if (fnName === 'lerp') return a + (b - a) * c;
      if (fnName === 'sign') return Math.sign(a);
      if (fnName === 'random') return args.length >= 2 ? (a + Math.random() * (b - a)) : Math.random();
      if (fnName === 'randInt') return Math.floor(a + Math.random() * (Math.floor(b) - Math.ceil(a) + 1));
      if (fnName === 'dist') return Math.hypot(c - a, Number(args[3] || 0) - b);
      if (fnName === 'length' || fnName === 'len') return Array.isArray(args[0]) ? args[0].length : String(args[0] || '').length;
      return 0;
    }
    function resolveId(name) {
      var dot = name.lastIndexOf('.');
      if (dot > 0 && name.indexOf('$local.') !== 0 && name.indexOf('$param.') !== 0 && name.indexOf('$self.') !== 0) {
        var baseName = name.slice(0, dot), prop = name.slice(dot + 1);
        var baseVal = nxReadVar(baseName, vars, localVars, paramVars, ctx);
        if (baseVal && typeof baseVal === 'object') {
          if (prop === 'length' && Array.isArray(baseVal)) return baseVal.length;
          if (baseVal[prop] !== undefined) return baseVal[prop];
        }
        if (typeof baseVal === 'string' && prop === 'length') return baseVal.length;
      }
      if (extra && extra[name] !== undefined) return extra[name];
      var v = nxReadVar(name, vars, localVars, paramVars, ctx);
      return v !== undefined ? v : 0;
    }
    function parsePrimary() {
      var tk = peek();
      if (!tk) return 0;
      var val = 0;
      if (tk.t === 'num' || tk.t === 'str' || tk.t === 'bool') { next(); val = tk.v; }
      else if (tk.t === 'punc' && tk.v === '(') {
        next();
        val = parseOr();
        if (peek() && peek().v === ')') next();
      } else if (tk.t === 'id') {
        next();
        if (peek() && peek().t === 'punc' && peek().v === '(') {
          next();
          var args = [];
          while (peek() && peek().v !== ')') {
            args.push(parseOr());
            if (peek() && peek().v === ',') next();
            else break;
          }
          if (peek() && peek().v === ')') next();
          val = callMath(tk.v, args);
        } else {
          val = resolveId(tk.v);
        }
      }
      while (peek() && peek().t === 'punc' && peek().v === '[') {
        next();
        var idxKey = parseOr();
        if (peek() && peek().v === ']') next();
        if (Array.isArray(val)) val = val[Math.floor(Number(idxKey || 0))];
        else if (val && typeof val === 'object') val = val[String(idxKey)];
        else val = 0;
      }
      return val !== undefined ? val : 0;
    }
    function parseUnary() {
      var tk = peek();
      if (tk && tk.t === 'op' && tk.v === '-') { next(); return -Number(parseUnary() || 0); }
      if (tk && tk.t === 'op' && tk.v === '!') { next(); return !Boolean(parseUnary()); }
      return parsePrimary();
    }
    function parseMul() {
      var left = parseUnary();
      while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '%')) {
        var op = next().v;
        var right = parseUnary();
        if (op === '*') left = Number(left || 0) * Number(right || 0);
        else if (op === '/') left = Number(right) === 0 ? 0 : Number(left || 0) / Number(right);
        else left = Number(right) === 0 ? 0 : Number(left || 0) % Number(right);
      }
      return left;
    }
    function parseAdd() {
      var left = parseMul();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        var op = next().v;
        var right = parseMul();
        if (op === '+') {
          if (typeof left === 'string' || typeof right === 'string') left = String(left !== undefined ? left : '') + String(right !== undefined ? right : '');
          else left = Number(left || 0) + Number(right || 0);
        } else {
          left = Number(left || 0) - Number(right || 0);
        }
      }
      return left;
    }
    function parseCmp() {
      var left = parseAdd();
      while (peek() && peek().t === 'op' && (peek().v === '==' || peek().v === '!=' || peek().v === '<' || peek().v === '<=' || peek().v === '>' || peek().v === '>=')) {
        var op = next().v;
        var right = parseAdd();
        left = nxCompareValues(left, op, right);
      }
      return left;
    }
    function parseAnd() {
      var left = parseCmp();
      while (peek() && peek().t === 'op' && peek().v === '&&') {
        next();
        var right = parseCmp();
        left = Boolean(left) && Boolean(right);
      }
      return left;
    }
    function parseOr() {
      var left = parseAnd();
      while (peek() && peek().t === 'op' && peek().v === '||') {
        next();
        var right = parseAnd();
        left = Boolean(left) || Boolean(right);
      }
      return left;
    }
    try {
      return parseOr();
    } catch (_) {
      return 0;
    }
  }

  function nxEvalValue(expr, vars, localVars, paramVars, ctx, extra) {
    if (expr === null || expr === undefined) return '';
    if (typeof expr === 'number' || typeof expr === 'boolean') return expr;
    if (Array.isArray(expr) || typeof expr === 'object') return expr;
    var raw = String(expr).trim();
    if (!raw) return '';
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if ((raw[0] === '"' && raw[raw.length - 1] === '"') || (raw[0] === "'" && raw[raw.length - 1] === "'")) {
      return raw.slice(1, -1);
    }
    if (/^[a-zA-Z_$][a-zA-Z0-9_.$[\]]*$/.test(raw)) {
      if (extra && extra[raw] !== undefined) return extra[raw];
      var direct = nxReadVar(raw, vars, localVars, paramVars, ctx);
      if (direct !== undefined) return direct;
      if (raw.indexOf('.') > 0 || raw.indexOf('[') >= 0) {
        var baseEnd = raw.search(/[.[]/);
        var baseName = baseEnd > 0 ? raw.slice(0, baseEnd) : raw;
        if (nxReadVar(baseName, vars, localVars, paramVars, ctx) !== undefined || baseName === '$self') {
          return nxEvalExpr(raw, vars, localVars, paramVars, ctx, extra);
        }
      }
      if (raw.indexOf('$local.') !== 0 && raw.indexOf('$param.') !== 0 && raw.indexOf('$self.') !== 0) {
        return raw;
      }
    }
    if (!isNaN(Number(raw)) && raw !== '') return Number(raw);
    if (/[+*/%()<>!=&|-]/.test(raw) || raw.indexOf('$local.') >= 0 || raw.indexOf('$param.') >= 0 || raw.indexOf('$self.') >= 0) {
      return nxEvalExpr(raw, vars, localVars, paramVars, ctx, extra);
    }
    return raw;
  }

  function nxCompareValues(a, op, b) {
    if (op === 'contains') return String(a || '').indexOf(String(b || '')) >= 0;
    if (op === 'startsWith') return String(a || '').indexOf(String(b || '')) === 0;
    if (op === 'endsWith') {
      var sa = String(a || ''), sb = String(b || '');
      return sb.length === 0 ? true : sa.slice(-sb.length) === sb;
    }
    var an = Number(a), bn = Number(b);
    var bothNum = typeof a === 'number' || typeof b === 'number' || (!isNaN(an) && !isNaN(bn) && String(a).trim() !== '' && String(b).trim() !== '');
    if (op === '>') return Number(a) > Number(b);
    if (op === '>=') return Number(a) >= Number(b);
    if (op === '<') return Number(a) < Number(b);
    if (op === '<=') return Number(a) <= Number(b);
    if (op === '!=') return bothNum ? an !== bn : String(a) !== String(b);
    return bothNum ? an === bn : String(a) === String(b);
  }

  function nxInterpolateText(text, vars, localVars, paramVars, ctx) {
    return String(text === undefined || text === null ? '' : text).replace(/\\{\\{\\s*([^}]+)\\s*\\}\\}/g, function (_m, key) {
      var v = nxReadVar(key, vars, localVars, paramVars, ctx);
      if (v === undefined || v === null) return '';
      if (typeof v === 'object') return JSON.stringify(v);
      return String(v);
    });
  }

  function nxCreateRulesStore(sceneList, projectVars) {
    var vars = new Map();
    var initialDefaults = new Map();
    (projectVars || []).forEach(function (v) {
      var pVal = nxParseLiteral(v.initialValue);
      vars.set(v.name, pVal);
      initialDefaults.set(v.name, nxParseLiteral(v.initialValue));
    });
    if (!vars.has('puntos')) vars.set('puntos', 0);
    return {
      elapsed: 0,
      variables: vars,
      initialDefaults: initialDefaults,
      prevVariables: new Map(vars),
      locale: 'es',
      portal: 'standalone',
      watchedVars: [],
      touchVisible: true,
      achievements: [],
      executionCounts: new Map(),
      cooldownTimers: new Map(),
      ruleEnabledOverrides: new Map(),
      ruleLocalVars: new Map(),
      ruleIntervalAccumulators: new Map(),
      pendingSequences: [],
      activeAreas: new Map(),
      activeStatuses: new Map(),
      invulnTimers: new Map(),
      eventQueue: [],
      floatingNumbers: [],
      notifications: [],
      subtitles: null,
      popup: null,
      dialogueState: null,
      gameOutcome: null,
      inventory: new Map(),
      economy: { currencyVar: 'puntos', equippedSlot: null },
      quests: new Map(),
      storyFlags: new Set(),
      waves: { currentWave: 0, active: false, enemiesRemaining: 0 },
      weather: { kind: 'clear', intensity: 0 },
      dayNight: { hour: 12, speed: 0.25 },
      cameraBounds: null,
      cameraZoom: null,
      cameraFade: { alpha: 0, targetAlpha: 0, color: '#000000', speed: 2 },
      cameraLetterbox: false,
      timeScale: 1,
      frozenObjects: new Set(),
      saveSlots: new Map(),
      uiDynamicProps: new Map(),
      beatBpm: 120,
      beatAccumulator: 0,
      beatCount: 0,
      lastTapKeys: new Map(),
      keyComboBuffer: [],
      difficulty: 'normal',
      portalPaused: false,
      networkPeers: ['local'],
      isHost: true,
      seededCounter: 1337,
      followPaths: new Map(),
      smoothFollows: new Map(),
      orbits: new Map(),
      trails: new Map(),
      beatLastCount: new Map(),
      thresholdCrossed: new Map(),
      randomTimerTargets: new Map(),
      sequenceProgress: new Map(),
      prevOnScreen: new Set(),
      prevStates: new Map(),
      prevLayers: new Map(),
      prevInWater: new Map()
    };
  }

  function nxEventMatches(mechEv, dispatchedEv) {
    if (mechEv === dispatchedEv) return true;
    if ((mechEv === 'state.changed' && dispatchedEv === 'object.stateChanged') || (mechEv === 'object.stateChanged' && dispatchedEv === 'state.changed')) return true;
    if ((mechEv === 'music.beat' && (dispatchedEv === 'beat.tick' || dispatchedEv === 'audio.beat')) || ((dispatchedEv === 'music.beat' || mechEv === 'audio.beat') && (mechEv === 'beat.tick' || dispatchedEv === 'music.beat'))) return true;
    if ((mechEv === 'world.timeReached' && dispatchedEv === 'timeOfDay.reached') || (mechEv === 'timeOfDay.reached' && dispatchedEv === 'world.timeReached')) return true;
    if ((mechEv === 'dialogue.finished' && dispatchedEv === 'dialogue.ended') || (mechEv === 'dialogue.ended' && dispatchedEv === 'dialogue.finished')) return true;
    if ((mechEv === 'storage.saved' && dispatchedEv === 'save.completed') || (mechEv === 'save.completed' && dispatchedEv === 'storage.saved')) return true;
    if ((mechEv === 'storage.loaded' && dispatchedEv === 'save.loaded') || (mechEv === 'save.loaded' && dispatchedEv === 'storage.loaded')) return true;
    if ((mechEv === 'input.text' && dispatchedEv === 'input.textTyped') || (mechEv === 'input.textTyped' && dispatchedEv === 'input.text')) return true;
    if ((mechEv === 'health.lowPct' && dispatchedEv === 'health.low') || (mechEv === 'health.low' && dispatchedEv === 'health.lowPct')) return true;
    return false;
  }

  function nxStepRulesMaintenance(store, adapter, dt) {
    if (!store) return;
    var scaledDt = dt * Math.max(0.05, store.timeScale || 1);
    store.elapsed += scaledDt;
    store.cooldownTimers.forEach(function (rem, id) {
      if (rem > 0) store.cooldownTimers.set(id, Math.max(0, rem - dt));
    });
    store.invulnTimers.forEach(function (rem, id) {
      if (rem > 0) store.invulnTimers.set(id, Math.max(0, rem - dt));
    });
    // Estados de combate (veneno/fuego/lento...)
    store.activeStatuses.forEach(function (list, objId) {
      if (!Array.isArray(list) || list.length === 0) return;
      var keep = [];
      for (var i = 0; i < list.length; i++) {
        var st = list[i];
        st.remaining -= scaledDt;
        if (st.dps > 0 && adapter && adapter.damageObject) {
          st._tick = (st._tick || 0) + scaledDt;
          if (st._tick >= 0.5) {
            st._tick -= 0.5;
            adapter.damageObject(objId, st.dps * 0.5, 0);
          }
        }
        if (st.remaining > 0) keep.push(st);
      }
      store.activeStatuses.set(objId, keep);
    });
    // Secuencias en cola
    if (store.pendingSequences.length > 0) {
      var keepSeq = [];
      for (var si = 0; si < store.pendingSequences.length; si++) {
        var sq = store.pendingSequences[si];
        sq.remaining -= dt;
        if (sq.remaining <= 0) {
          nxExecuteActionList(sq.actions, sq.mechId, adapter, sq.ctx, sq.localVars, sq.paramVars);
        } else {
          keepSeq.push(sq);
        }
      }
      store.pendingSequences = keepSeq;
    }
    // Overlays TTL
    for (var fi = store.floatingNumbers.length - 1; fi >= 0; fi--) {
      store.floatingNumbers[fi].remaining -= dt;
      store.floatingNumbers[fi].y -= 28 * dt;
      if (store.floatingNumbers[fi].remaining <= 0) store.floatingNumbers.splice(fi, 1);
    }
    for (var ni = store.notifications.length - 1; ni >= 0; ni--) {
      store.notifications[ni].remaining -= dt;
      if (store.notifications[ni].remaining <= 0) store.notifications.splice(ni, 1);
    }
    if (store.subtitles && store.subtitles.remaining > 0) {
      store.subtitles.remaining -= dt;
      if (store.subtitles.remaining <= 0) store.subtitles = null;
    }
    if (store.dialogueState && !store.dialogueState.finished) {
      store.dialogueState.shownChars = Math.min(
        store.dialogueState.fullText.length,
        store.dialogueState.shownChars + 42 * dt
      );
      if (store.dialogueState.shownChars >= store.dialogueState.fullText.length) {
        store.dialogueState.finished = true;
      }
    }
    if (store.cameraFade && Math.abs(store.cameraFade.alpha - store.cameraFade.targetAlpha) > 0.01) {
      var diff = store.cameraFade.targetAlpha - store.cameraFade.alpha;
      var step = Math.sign(diff) * Math.min(Math.abs(diff), (store.cameraFade.speed || 2) * dt);
      store.cameraFade.alpha = Math.max(0, Math.min(1, store.cameraFade.alpha + step));
    }
    // Trayectorias continuas, seguimiento suave, órbitas y congelados
    if (adapter && adapter.resolveObject) {
      store.frozenObjects.forEach(function (fid) {
        var fo = adapter.resolveObject(fid);
        if (fo) { fo.vx = 0; fo.vy = 0; fo.vz = 0; }
      });
      store.followPaths.forEach(function (fp, objId) {
        var o = adapter.resolveObject(objId);
        if (!o || !o.visible || !fp.points || fp.points.length === 0) return;
        var pt = fp.points[fp.idx % fp.points.length];
        var dx = pt.x - (o.x || 0), dy = pt.y - (o.y || 0), dz = (pt.z !== undefined ? pt.z : (o.z || 0)) - (o.z || 0);
        var dist = Math.hypot(dx, dy, dz);
        var stepMove = Math.max(0.1, fp.speed || 100) * scaledDt;
        if (dist <= Math.max(4, stepMove)) {
          o.x = pt.x; o.y = pt.y;
          if (pt.z !== undefined) o.z = pt.z;
          fp.idx = (fp.idx + 1) % fp.points.length;
        } else if (dist > 0.001) {
          o.x = (o.x || 0) + (dx / dist) * stepMove;
          o.y = (o.y || 0) + (dy / dist) * stepMove;
          if (pt.z !== undefined) o.z = (o.z || 0) + (dz / dist) * stepMove;
        }
      });
      store.smoothFollows.forEach(function (sf, objId) {
        var o = adapter.resolveObject(objId);
        var t = adapter.resolveObject(sf.targetId);
        if (!o || !t) return;
        var k = Math.min(1, (sf.smoothing || 0.12) * Math.max(0.1, scaledDt * 60));
        o.x = (o.x || 0) + (((t.x || 0) + (sf.offsetX || 0)) - (o.x || 0)) * k;
        o.y = (o.y || 0) + (((t.y || 0) + (sf.offsetY || 0)) - (o.y || 0)) * k;
      });
      store.orbits.forEach(function (ob, objId) {
        var o = adapter.resolveObject(objId);
        var c = adapter.resolveObject(ob.centerId);
        if (!o || !c) return;
        ob.angleDeg = (ob.angleDeg + (ob.speedDeg || 140) * scaledDt) % 360;
        var rad = (ob.angleDeg * Math.PI) / 180;
        o.x = (c.x || 0) + Math.cos(rad) * (ob.radius || 90);
        o.y = (c.y || 0) + Math.sin(rad) * (ob.radius || 90);
      });
    }
    // Detección automática de pantalla / estado / capa / agua
    if (adapter && adapter.getAllObjects) {
      var allObjsM = adapter.getAllObjects();
      for (var oiM = 0; oiM < allObjsM.length; oiM++) {
        var obM = allObjsM[oiM];
        if (!obM) continue;
        if (adapter.isOnScreen) {
          var onS = adapter.isOnScreen(obM);
          var hadS = store.prevOnScreen.has(obM.id);
          if (onS && !hadS) { store.prevOnScreen.add(obM.id); store.eventQueue.push({ event: 'object.enterScreen', owner: obM }); }
          else if (!onS && hadS) { store.prevOnScreen.delete(obM.id); store.eventQueue.push({ event: 'object.exitScreen', owner: obM }); }
        }
        var curSt = obM.state || '';
        if (store.prevStates.has(obM.id) && store.prevStates.get(obM.id) !== curSt && curSt) {
          store.eventQueue.push({ event: 'state.changed', owner: obM, extra: { state: curSt } });
        }
        store.prevStates.set(obM.id, curSt);
        var curLy = obM.layer || 'Default';
        if (store.prevLayers.has(obM.id) && store.prevLayers.get(obM.id) !== curLy) {
          store.eventQueue.push({ event: 'object.layerChanged', owner: obM });
        }
        store.prevLayers.set(obM.id, curLy);
        var curWat = Boolean(obM.inWater);
        if (store.prevInWater.has(obM.id) && store.prevInWater.get(obM.id) !== curWat) {
          store.eventQueue.push({ event: curWat ? 'water.enter' : 'water.exit', owner: obM });
        }
        store.prevInWater.set(obM.id, curWat);
      }
    }
    // Compás / ritmo BPM
    var beatDur = 60 / Math.max(30, store.beatBpm || 120);
    store.beatAccumulator += scaledDt;
    if (store.beatAccumulator >= beatDur) {
      store.beatAccumulator -= beatDur;
      store.beatCount += 1;
      store.eventQueue.push({ event: 'music.beat', extra: { beat: store.beatCount } });
    }
    // Reloj día/noche
    var prevHour = Math.floor(store.dayNight.hour);
    store.dayNight.hour = (store.dayNight.hour + scaledDt * (store.dayNight.speed || 0.25)) % 24;
    if (Math.floor(store.dayNight.hour) !== prevHour) {
      store.eventQueue.push({ event: 'world.timeReached', extra: { hour: Math.floor(store.dayNight.hour) } });
    }
  }

  function nxEvaluateSingleCondition(cond, adapter, ctx, localVars, paramVars) {
    var store = adapter.store;
    var vars = store.variables;
    var t = cond.type;
    var res = true;
    var target = cond.target ? adapter.resolveObject(cond.target, ctx) : (ctx && ctx.owner ? ctx.owner : null);
    var other = cond.secondaryTarget ? adapter.resolveObject(cond.secondaryTarget, ctx) : (ctx && ctx.other ? ctx.other : null);

    if (t === 'boolean') {
      res = Boolean(nxReadVar(cond.variable, vars, localVars, paramVars, ctx)) === (cond.value === undefined ? true : Boolean(cond.value));
    } else if (t === 'variable.compare' || t === 'variable.localCompare') {
      var lv = nxReadVar(cond.variable, vars, localVars, paramVars, ctx);
      if (lv === undefined) lv = 0;
      var rv = cond.secondaryVariable ? nxReadVar(cond.secondaryVariable, vars, localVars, paramVars, ctx) : nxEvalExpr(cond.value !== undefined ? cond.value : 0, vars, localVars, paramVars, ctx);
      res = nxCompareValues(lv, cond.operator || '==', rv);
    } else if (t === 'variable.objectCompare') {
      var lvo = nxReadVar(cond.variable, vars, localVars, paramVars, ctx) || 0;
      var rvo = nxReadVar(cond.secondaryVariable, vars, localVars, paramVars, ctx) || 0;
      res = nxCompareValues(lvo, cond.operator || '==', rvo);
    } else if (t === 'variable.inRange' || t === 'number.inRange') {
      var nv = Number(nxReadVar(cond.variable, vars, localVars, paramVars, ctx) || 0);
      var mn = Number(cond.min !== undefined ? cond.min : 0);
      var mx = Number(cond.max !== undefined ? cond.max : 100);
      res = nv >= mn && nv <= mx;
    } else if (t === 'text.contains' || t === 'text.startsWith' || t === 'text.endsWith' || t === 'text.equalsIgnoreCase') {
      var sv = String(nxReadVar(cond.variable, vars, localVars, paramVars, ctx) || '');
      var tv = String(cond.value || '');
      if (t === 'text.contains') res = sv.toLowerCase().indexOf(tv.toLowerCase()) >= 0;
      else if (t === 'text.startsWith') res = sv.toLowerCase().indexOf(tv.toLowerCase()) === 0;
      else if (t === 'text.endsWith') res = tv.length === 0 ? true : sv.toLowerCase().slice(-tv.length) === tv.toLowerCase();
      else res = sv.toLowerCase() === tv.toLowerCase();
    } else if (t === 'list.contains' || t === 'list.empty' || t === 'list.count' || t === 'list.length' || t === 'list.at' || t === 'list.atEquals') {
      var arr = nxReadVar(cond.variable, vars, localVars, paramVars, ctx);
      var list = Array.isArray(arr) ? arr : [];
      if (t === 'list.contains') res = list.indexOf(nxParseLiteral(cond.value)) >= 0 || list.map(String).indexOf(String(cond.value)) >= 0;
      else if (t === 'list.empty') res = list.length === 0;
      else if (t === 'list.count' || t === 'list.length') res = nxCompareValues(list.length, cond.operator || '>=', Number(cond.value || 1));
      else res = nxCompareValues(list[Math.max(0, Math.floor(Number(cond.index || 0)))], cond.operator || '==', nxParseLiteral(cond.value));
    } else if (t === 'table.hasKey' || t === 'table.hasRow') {
      var tbl = nxReadVar(cond.variable || cond.tableName, vars, localVars, paramVars, ctx);
      if (Array.isArray(tbl)) {
        var colH = String(cond.column || cond.key || 'id');
        var valH = String(cond.value !== undefined ? cond.value : '');
        res = tbl.some(function (r) { return r && typeof r === 'object' && String(r[colH] !== undefined ? r[colH] : '') === valH; });
      } else {
        res = Boolean(tbl && typeof tbl === 'object' && Object.prototype.hasOwnProperty.call(tbl, String(cond.key || cond.value || '')));
      }
    } else if (t === 'object.visible') {
      res = Boolean(target && target.visible === (cond.value === undefined ? true : Boolean(cond.value)));
    } else if (t === 'object.exists') {
      res = Boolean(target);
    } else if (t === 'object.grounded' || t === 'object.onFloor') {
      res = Boolean(target && target.grounded === (cond.value === undefined ? true : Boolean(cond.value)));
    } else if (t === 'object.falling') {
      res = Boolean(target && (target.vy || 0) > 1);
    } else if (t === 'object.rising') {
      res = Boolean(target && (target.vy || 0) < -1);
    } else if (t === 'object.property') {
      res = target ? nxCompareValues(adapter.readObjectProp(target, cond.property || 'x'), cond.operator || '==', nxEvalExpr(cond.value || 0, vars, localVars, paramVars, ctx)) : false;
    } else if (t === 'object.hasTag') {
      var tg = String(cond.tag || cond.value || '').trim();
      res = Boolean(target && tg && target.tags && target.tags.indexOf(tg) >= 0);
    } else if (t === 'object.layerIs') {
      res = Boolean(target && String(target.layer || '') === String(cond.layer || cond.value || ''));
    } else if (t === 'object.isChildOf') {
      res = Boolean(target && other && target.parentId === other.id);
    } else if (t === 'object.animating') {
      res = Boolean(target && target.animating);
    } else if (t === 'object.flipped') {
      res = Boolean(target && target.flipped === (cond.value === undefined ? true : Boolean(cond.value)));
    } else if (t === 'object.countByTag' || t === 'object.countWithTag') {
      var tagC = String(cond.tag || cond.value || '');
      var cnt = adapter.findByTag(tagC).length;
      res = nxCompareValues(cnt, cond.operator || '==', Number(cond.value !== undefined && !isNaN(Number(cond.value)) ? cond.value : (cond.count || 0)));
    } else if (t === 'object.inArea') {
      res = target ? adapter.isInArea(target, String(cond.area || cond.value || '')) : false;
    } else if (t === 'object.touching') {
      res = target && other ? adapter.areTouching(target, other) : false;
    } else if (t === 'object.onScreen') {
      res = target ? adapter.isOnScreen(target) : false;
    } else if (t === 'object.lineOfSight' || t === 'object.canReach' || t === 'ai.hasLOS' || t === 'ai.canReach') {
      res = target && other ? adapter.hasLineOfSight(target, other) : false;
    } else if (t === 'object.pathBlocked' || t === 'ai.pathBlocked') {
      res = target && other ? !adapter.hasLineOfSight(target, other) : false;
    } else if (t === 'object.facing') {
      if (!target || !other) res = false;
      else {
        var dxF = (other.x || 0) - (target.x || 0);
        res = target.flipped ? dxF <= 0 : dxF >= 0;
      }
    } else if (t === 'object.onWall' || t === 'object.onCeiling' || t === 'object.inWater') {
      res = Boolean(target && ((t === 'object.inWater' && target.inWater) || (t === 'object.onWall' && target.onWall) || (t === 'object.onCeiling' && target.onCeiling)));
    } else if (t === 'object.hasStatus') {
      var sList = target ? (store.activeStatuses.get(target.id) || []) : [];
      res = sList.some(function (s) { return s.kind === String(cond.status || cond.value || ''); });
    } else if (t === 'object.invulnerable') {
      res = Boolean(target && ((store.invulnTimers.get(target.id) || 0) > 0 || (target.invulnerableTimer || 0) > 0));
    } else if (t === 'health.compare') {
      res = target ? nxCompareValues(target.hp !== undefined ? target.hp : 100, cond.operator || '<=', Number(cond.value || 0)) : false;
    } else if (t === 'state.is') {
      res = Boolean(target && String(target.state || '') === String(cond.value || ''));
    } else if (t === 'distance.less') {
      res = target && other ? adapter.distanceBetween(target, other) <= Number(cond.value || 120) : false;
    } else if (t === 'distance.greater') {
      res = target && other ? adapter.distanceBetween(target, other) > Number(cond.value || 200) : false;
    } else if (t === 'random.chance') {
      res = Math.random() * 100 < Math.max(0, Math.min(100, Number(cond.value !== undefined ? cond.value : 50)));
    } else if (t === 'random.seededChance') {
      store.seededCounter = (store.seededCounter * 1664525 + 1013904223) >>> 0;
      res = ((store.seededCounter % 10000) / 100) < Math.max(0, Math.min(100, Number(cond.value !== undefined ? cond.value : 50)));
    } else if (t === 'rule.everyN') {
      var rN = Math.max(1, Number(cond.everyN || cond.value || 2));
      var rCnt = (store.executionCounts.get(ctx && ctx.mechId ? ctx.mechId : '__r') || 0) + 1;
      res = rCnt % rN === 0;
    } else if (t === 'rule.cooldownReady') {
      res = (store.cooldownTimers.get(ctx && ctx.mechId ? ctx.mechId : '__r') || 0) <= 0;
    } else if (t === 'rule.execCount') {
      var eCnt = store.executionCounts.get(ctx && ctx.mechId ? ctx.mechId : '__r') || 0;
      res = nxCompareValues(eCnt, cond.operator || '<', Number(cond.value || 1));
    } else if (t === 'input.held') {
      res = adapter.isKeyHeld(cond.key || 'Space');
    } else if (t === 'input.notHeld') {
      res = !adapter.isKeyHeld(cond.key || 'Space');
    } else if (t === 'input.gamepadButton' || t === 'input.gamepadAxis' || t === 'gamepad.buttonHeld' || t === 'gamepad.axisCompare') {
      res = adapter.checkGamepad ? adapter.checkGamepad(cond) : false;
    } else if (t === 'input.cursorOver' || t === 'mouse.over') {
      res = target ? Boolean(adapter.isCursorOver && adapter.isCursorOver(target)) : false;
    } else if (t === 'input.cursorX' || t === 'input.cursorY' || t === 'mouse.positionCompare') {
      var mp = adapter.getPointer ? adapter.getPointer() : { x: 0, y: 0 };
      var coordM = (t === 'input.cursorY' || cond.property === 'y') ? mp.y : mp.x;
      res = nxCompareValues(coordM, cond.operator || '>=', Number(cond.value || 0));
    } else if (t === 'device.isMobile' || t === 'device.hasTouch' || t === 'device.is') {
      var hasT = typeof navigator !== 'undefined' && (Number(navigator.maxTouchPoints || 0) > 0 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || ''));
      if (t === 'device.is') {
        var devWanted = String(cond.value || 'pc');
        res = devWanted === 'pc' ? !hasT : hasT;
      } else {
        res = hasT === (cond.value === undefined ? true : Boolean(cond.value));
      }
    } else if (t === 'device.orientation') {
      var isLand = typeof window !== 'undefined' ? window.innerWidth >= window.innerHeight : true;
      res = (cond.value === 'portrait') ? !isLand : isLand;
    } else if (t === 'device.locale' || t === 'i18n.localeIs') {
      var loc = store.locale || (typeof navigator !== 'undefined' ? String(navigator.language || 'es').slice(0, 2).toLowerCase() : 'es');
      res = loc === String(cond.value || 'es').toLowerCase();
    } else if (t === 'portal.is') {
      var pName = (typeof window !== 'undefined' && window.NexusPortal && window.NexusPortal.name) ? String(window.NexusPortal.name) : (store.portal || 'standalone');
      res = pName.toLowerCase() === String(cond.value || 'standalone').toLowerCase();
    } else if (t === 'scene.is') {
      res = String(adapter.getSceneName ? adapter.getSceneName() : '') === String(cond.sceneId || cond.value || '') || String(adapter.getSceneId ? adapter.getSceneId() : '') === String(cond.sceneId || cond.value || '');
    } else if (t === 'game.levelIs' || t === 'scene.levelNumber') {
      res = nxCompareValues(Number(vars.get('nivel') || 1), cond.operator || '==', Number(cond.value || 1));
    } else if (t === 'game.paused') {
      res = Boolean(adapter.isPaused && adapter.isPaused()) === (cond.value === undefined ? true : Boolean(cond.value));
    } else if (t === 'game.timeElapsed' || t === 'time.elapsed') {
      res = nxCompareValues(store.elapsed, cond.operator || '>=', Number(cond.value || 10));
    } else if (t === 'game.timeOfDay' || t === 'world.timeOfDay') {
      res = nxCompareValues(store.dayNight.hour, cond.operator || '>=', Number(cond.value || 18));
    } else if (t === 'game.dayOfWeek' || t === 'time.dayOfWeek') {
      res = new Date().getDay() === Number(cond.value || 0);
    } else if (t === 'game.difficulty') {
      res = store.difficulty === String(cond.value || 'normal');
    } else if (t === 'inventory.hasItem') {
      var q = store.inventory.get(String(cond.itemId || cond.value || '')) || 0;
      res = q >= Number(cond.amount || cond.count || cond.value || 1);
    } else if (t === 'inventory.itemCount') {
      var q2 = store.inventory.get(String(cond.itemId || cond.value || '')) || 0;
      res = nxCompareValues(q2, cond.operator || '>=', Number(cond.value || 1));
    } else if (t === 'inventory.isEquipped') {
      res = store.economy.equippedSlot === String(cond.itemId || cond.value || '');
    } else if (t === 'quest.status' || t === 'quest.stateIs') {
      var qst = store.quests.get(String(cond.questId || cond.value || ''));
      res = (qst ? qst.status : 'not_started') === String(cond.status || cond.value || 'active');
    } else if (t === 'story.hasFlag' || t === 'story.flagActive') {
      res = store.storyFlags.has(String(cond.flag || cond.value || ''));
    } else if (t === 'audio.isPlaying') {
      res = adapter.isAudioPlaying ? adapter.isAudioPlaying(String(cond.assetId || cond.channel || cond.value || '')) : false;
    } else if (t === 'network.isHost' || t === 'net.isHost') {
      res = Boolean(store.isHost);
    } else if (t === 'network.playerCount' || t === 'net.playerCount') {
      res = nxCompareValues(store.networkPeers.length, cond.operator || '>=', Number(cond.value || 1));
    } else if (t === 'net.playerConnected') {
      res = store.networkPeers.length > 0;
    }

    return cond.negated ? !res : res;
  }

  function nxEvaluateConditionGroup(group, adapter, ctx, localVars, paramVars) {
    if (!group) return true;
    var comb = group.combinator || 'all';
    var items = group.conditions || [];
    var subs = group.groups || [];
    var results = [];
    for (var i = 0; i < items.length; i++) {
      results.push(nxEvaluateSingleCondition(items[i], adapter, ctx, localVars, paramVars));
    }
    for (var j = 0; j < subs.length; j++) {
      results.push(nxEvaluateConditionGroup(subs[j], adapter, ctx, localVars, paramVars));
    }
    if (results.length === 0) return true;
    var out = true;
    if (comb === 'any') out = results.some(Boolean);
    else if (comb === 'none') out = results.every(function (r) { return !r; });
    else out = results.every(Boolean);
    return group.negated ? !out : out;
  }

  function nxExecuteActionList(actions, mechId, adapter, ctx, localVars, paramVars) {
    if (!actions || !actions.length) return;
    var store = adapter.store;
    var vars = store.variables;
    for (var i = 0; i < actions.length; i++) {
      var act = actions[i];
      var p = act.parameters || {};
      var at = act.type;

      if (at === 'wait') {
        var rem = actions.slice(i + 1);
        if (rem.length > 0) {
          store.pendingSequences.push({
            remaining: Math.max(0.01, Number(nxEvalExpr(p.seconds !== undefined ? p.seconds : (p.duration || 0.5), vars, localVars, paramVars, ctx))),
            actions: rem,
            mechId: mechId,
            ctx: ctx,
            localVars: localVars,
            paramVars: paramVars
          });
        }
        break;
      }

      if (at === 'flow.ifElse') {
        var okIf = act.conditionGroup
          ? nxEvaluateConditionGroup(act.conditionGroup, adapter, ctx, localVars, paramVars)
          : (p.expression ? Boolean(nxEvalExpr(p.expression, vars, localVars, paramVars, ctx)) : true);
        if (okIf && act.children) nxExecuteActionList(act.children, mechId, adapter, ctx, localVars, paramVars);
        else if (!okIf && act.elseChildren) nxExecuteActionList(act.elseChildren, mechId, adapter, ctx, localVars, paramVars);
        continue;
      }
      if (at === 'flow.loopCount') {
        var cntL = Math.max(0, Math.min(200, Math.floor(Number(nxEvalExpr(p.count !== undefined ? p.count : 3, vars, localVars, paramVars, ctx)))));
        var idxVar = String(p.indexVar || 'i');
        for (var li = 0; li < cntL; li++) {
          if (localVars) localVars.set(idxVar, li);
          nxExecuteActionList(act.children || [], mechId, adapter, ctx, localVars, paramVars);
        }
        continue;
      }
      if (at === 'flow.loopWhile') {
        var guard = 0;
        while (guard < 200 && nxEvalExpr(p.condition || p.expression || 'false', vars, localVars, paramVars, ctx)) {
          nxExecuteActionList(act.children || [], mechId, adapter, ctx, localVars, paramVars);
          guard++;
        }
        continue;
      }
      if (at === 'flow.forEach') {
        var fObjs = p.tag ? adapter.findByTag(String(p.tag)) : (p.area ? adapter.findInArea(String(p.area)) : adapter.getAllObjects());
        for (var fi = 0; fi < fObjs.length; fi++) {
          var subCtx = Object.assign({}, ctx || {}, { owner: fObjs[fi] });
          nxExecuteActionList(act.children || [], mechId, adapter, subCtx, localVars, paramVars);
        }
        continue;
      }
      if (at === 'flow.parallel') {
        nxExecuteActionList(act.children || [], mechId, adapter, ctx, localVars, paramVars);
        continue;
      }
      if (at === 'flow.sequence') {
        var chS = act.children || [];
        var waitStep = Math.max(0, Number(p.delayBetweenSec || p.interval || 0));
        if (waitStep > 0 && chS.length > 1) {
          for (var si = 0; si < chS.length; si++) {
            if (si === 0) nxExecuteActionList([chS[0]], mechId, adapter, ctx, localVars, paramVars);
            else store.pendingSequences.push({ remaining: waitStep * si, actions: [chS[si]], mechId: mechId, ctx: ctx, localVars: localVars, paramVars: paramVars });
          }
        } else {
          nxExecuteActionList(chS, mechId, adapter, ctx, localVars, paramVars);
        }
        continue;
      }
      if (at === 'rule.setEnabled') {
        var tidR = String(p.ruleId || p.target || '').trim();
        if (tidR) {
          var curEn = store.ruleEnabledOverrides.has(tidR) ? store.ruleEnabledOverrides.get(tidR) : true;
          store.ruleEnabledOverrides.set(tidR, p.enabled === 'toggle' ? !curEn : p.enabled !== false && p.enabled !== 'false');
        }
        continue;
      }
      if (at === 'rule.call') {
        var subName = String(p.ruleName || p.ruleId || p.subroutine || p.name || '').trim();
        var callParams = new Map();
        if (typeof p.params === 'string' && p.params.trim()) {
          p.params.split(/[,;]+/).forEach(function (part) {
            var eqIdx = part.indexOf('=');
            if (eqIdx > 0) {
              var pkS = part.slice(0, eqIdx).trim();
              var pvS = part.slice(eqIdx + 1).trim();
              if (pkS) callParams.set(pkS, nxEvalValue(pvS, vars, localVars, paramVars, ctx));
            }
          });
        }
        Object.keys(p).forEach(function (pk) {
          if (pk !== 'ruleName' && pk !== 'ruleId' && pk !== 'subroutine' && pk !== 'name' && pk !== 'params') {
            callParams.set(pk, nxEvalValue(p[pk], vars, localVars, paramVars, ctx));
          }
        });
        adapter.callSubroutine(subName, ctx, callParams);
        continue;
      }

      // Variables, Listas, Tablas, Vectores
      if (at === 'variable.set') {
        var vnS = String(p.variable || 'puntos');
        var vParsed = typeof p.value === 'string' && p.value.indexOf('{{') >= 0
          ? nxInterpolateText(p.value, vars, localVars, paramVars, ctx)
          : nxEvalValue(p.value, vars, localVars, paramVars, ctx);
        adapter.setVar(vnS, vParsed);
      } else if (at === 'variable.localSet' || at === 'localVar.set') {
        if (localVars) localVars.set(String(p.variable || 'temp').replace(/^\$local\./, ''), nxEvalValue(p.value, vars, localVars, paramVars, ctx));
      } else if (at === 'variable.add') {
        var vnA = String(p.variable || 'puntos');
        adapter.setVar(vnA, Number(vars.get(vnA) || 0) + Number(nxEvalExpr(p.amount !== undefined ? p.amount : 1, vars, localVars, paramVars, ctx) || 0));
      } else if (at === 'variable.subtract') {
        var vnSub = String(p.variable || 'puntos');
        adapter.setVar(vnSub, Number(vars.get(vnSub) || 0) - Number(nxEvalExpr(p.amount !== undefined ? p.amount : 1, vars, localVars, paramVars, ctx) || 0));
      } else if (at === 'variable.multiply') {
        var vnM = String(p.variable || 'puntos');
        adapter.setVar(vnM, Number(vars.get(vnM) || 0) * Number(nxEvalExpr(p.amount !== undefined ? p.amount : (p.factor !== undefined ? p.factor : 2), vars, localVars, paramVars, ctx) || 1));
      } else if (at === 'variable.divide') {
        var vnDiv = String(p.variable || 'puntos');
        var divBy = Number(nxEvalExpr(p.amount !== undefined ? p.amount : 1, vars, localVars, paramVars, ctx) || 1);
        if (Math.abs(divBy) > 1e-9) adapter.setVar(vnDiv, Number(vars.get(vnDiv) || 0) / divBy);
      } else if (at === 'variable.modulo') {
        var vnMod = String(p.variable || 'puntos');
        var modBy = Number(nxEvalExpr(p.amount !== undefined ? p.amount : 2, vars, localVars, paramVars, ctx) || 1);
        if (Math.abs(modBy) > 1e-9) adapter.setVar(vnMod, Number(vars.get(vnMod) || 0) % modBy);
      } else if (at === 'variable.clamp') {
        var vnC = String(p.variable || 'salud');
        adapter.setVar(vnC, Math.max(Number(p.min || 0), Math.min(Number(p.max || 100), Number(vars.get(vnC) || 0))));
      } else if (at === 'variable.round') {
        var vnRd = String(p.variable || 'puntos');
        var curRd = Number(vars.get(vnRd) || 0);
        adapter.setVar(vnRd, p.mode === 'floor' ? Math.floor(curRd) : p.mode === 'ceil' ? Math.ceil(curRd) : Math.round(curRd));
      } else if (at === 'variable.joinText') {
        var vnJt = String(p.variable || 'texto');
        var jtA = nxInterpolateText(p.left !== undefined ? p.left : (vars.get(vnJt) || ''), vars, localVars, paramVars, ctx);
        var jtB = nxInterpolateText(p.right !== undefined ? p.right : (p.value || ''), vars, localVars, paramVars, ctx);
        adapter.setVar(vnJt, String(jtA) + String(jtB));
      } else if (at === 'variable.reset') {
        var vnRs = String(p.variable || 'puntos');
        adapter.setVar(vnRs, store.initialDefaults && store.initialDefaults.has(vnRs) ? nxParseLiteral(store.initialDefaults.get(vnRs)) : 0);
      } else if (at === 'variable.convert') {
        var vnCv = String(p.variable || 'puntos');
        var curCv = vars.get(vnCv);
        if (p.toType === 'string') adapter.setVar(vnCv, String(curCv !== undefined ? curCv : ''));
        else if (p.toType === 'boolean') adapter.setVar(vnCv, Boolean(curCv));
        else adapter.setVar(vnCv, Number(curCv || 0) || 0);
      } else if (at === 'variable.random') {
        var vnR = String(p.variable || 'azar');
        var mnR = Number(p.min || 0), mxR = Number(p.max || 100);
        var valR = mnR + Math.random() * (mxR - mnR);
        adapter.setVar(vnR, p.integer !== false ? Math.round(valR) : Number(valR.toFixed(2)));
      } else if (at === 'variable.formula') {
        var vnF = String(p.variable || 'resultado');
        adapter.setVar(vnF, nxEvalExpr(p.formula || p.expression || '0', vars, localVars, paramVars, ctx));
      } else if (at === 'variable.toggle') {
        var vnT = String(p.variable || 'activo');
        adapter.setVar(vnT, !Boolean(vars.get(vnT)));
      } else if (at === 'list.push' || at === 'list.add') {
        var lKeyP = String(p.variable || 'lista');
        var curL = Array.isArray(vars.get(lKeyP)) ? vars.get(lKeyP).slice() : [];
        curL.push(nxEvalValue(p.value, vars, localVars, paramVars, ctx));
        adapter.setVar(lKeyP, curL);
        store.eventQueue.push({ event: 'list.changed', variable: lKeyP });
      } else if (at === 'list.pop') {
        var lKeyPop = String(p.variable || 'lista');
        var curPop = Array.isArray(vars.get(lKeyPop)) ? vars.get(lKeyPop).slice() : [];
        var popped = curPop.pop();
        adapter.setVar(lKeyPop, curPop);
        if (p.outVariable) adapter.setVar(String(p.outVariable), popped);
        store.eventQueue.push({ event: 'list.changed', variable: lKeyPop });
      } else if (at === 'list.removeAt' || at === 'list.remove') {
        var lKeyRm = String(p.variable || 'lista');
        var curRm = Array.isArray(vars.get(lKeyRm)) ? vars.get(lKeyRm).slice() : [];
        if (at === 'list.remove' && p.value !== undefined && String(p.value) !== '') {
          var rmIdx = curRm.findIndex(function (it) { return String(it) === String(p.value); });
          if (rmIdx >= 0) curRm.splice(rmIdx, 1);
        } else {
          curRm.splice(Math.max(0, Math.floor(Number(p.index || 0))), 1);
        }
        adapter.setVar(lKeyRm, curRm);
        store.eventQueue.push({ event: 'list.changed', variable: lKeyRm });
      } else if (at === 'list.set') {
        var lKeySet = String(p.variable || 'lista');
        var curSet = Array.isArray(vars.get(lKeySet)) ? vars.get(lKeySet).slice() : [];
        curSet[Math.max(0, Math.floor(Number(p.index || 0)))] = nxEvalValue(p.value, vars, localVars, paramVars, ctx);
        adapter.setVar(lKeySet, curSet);
        store.eventQueue.push({ event: 'list.changed', variable: lKeySet });
      } else if (at === 'list.get') {
        var lKeyGet = String(p.variable || 'lista');
        var curGet = Array.isArray(vars.get(lKeyGet)) ? vars.get(lKeyGet) : [];
        var gIdx = Math.floor(Number(p.index || 0));
        if (gIdx >= 0 && gIdx < curGet.length) adapter.setVar(String(p.outputVar || 'temp'), curGet[gIdx]);
      } else if (at === 'list.find') {
        var lKeyFnd = String(p.variable || 'lista');
        var curFnd = Array.isArray(vars.get(lKeyFnd)) ? vars.get(lKeyFnd) : [];
        adapter.setVar(String(p.outputVar || 'indiceEncontrado'), curFnd.findIndex(function (it) { return String(it) === String(p.value || ''); }));
      } else if (at === 'list.clear') {
        var lKeyClr = String(p.variable || 'lista');
        adapter.setVar(lKeyClr, []);
        store.eventQueue.push({ event: 'list.changed', variable: lKeyClr });
      } else if (at === 'list.shuffle') {
        var lKeySh = String(p.variable || 'lista');
        var curSh = Array.isArray(vars.get(lKeySh)) ? vars.get(lKeySh).slice() : [];
        for (var si2 = curSh.length - 1; si2 > 0; si2--) {
          var ri2 = Math.floor(Math.random() * (si2 + 1));
          var tmp = curSh[si2]; curSh[si2] = curSh[ri2]; curSh[ri2] = tmp;
        }
        adapter.setVar(lKeySh, curSh);
      } else if (at === 'list.sort') {
        var lKeySo = String(p.variable || 'lista');
        var curSo = Array.isArray(vars.get(lKeySo)) ? vars.get(lKeySo).slice() : [];
        curSo.sort(function (a, b) {
          return (!isNaN(Number(a)) && !isNaN(Number(b)))
            ? (p.desc ? Number(b) - Number(a) : Number(a) - Number(b))
            : (p.desc ? String(b).localeCompare(String(a)) : String(a).localeCompare(String(b)));
        });
        adapter.setVar(lKeySo, curSo);
      } else if (at === 'table.setCell') {
        var tKey = String(p.variable || 'tabla');
        var curTb = (vars.get(tKey) && typeof vars.get(tKey) === 'object' && !Array.isArray(vars.get(tKey))) ? Object.assign({}, vars.get(tKey)) : {};
        curTb[String(p.key || 'clave')] = nxEvalValue(p.value, vars, localVars, paramVars, ctx);
        adapter.setVar(tKey, curTb);
      } else if (at === 'table.writeRow') {
        var tnW = String(p.tableName || p.variable || 'tabla');
        var tblW = Array.isArray(vars.get(tnW)) ? vars.get(tnW).map(function (r) { return Object.assign({}, r || {}); }) : [];
        var rIdxW = Math.max(0, Math.floor(Number(nxEvalExpr(p.rowIndex !== undefined ? p.rowIndex : 0, vars, localVars, paramVars, ctx)) || 0));
        while (tblW.length <= rIdxW) tblW.push({});
        tblW[rIdxW][String(p.column || 'nombre')] = nxEvalValue(p.value, vars, localVars, paramVars, ctx);
        adapter.setVar(tnW, tblW);
      } else if (at === 'table.readRow') {
        var tnR = String(p.tableName || p.variable || 'tabla');
        var tblR = vars.get(tnR);
        var rIdxR = Math.floor(Number(nxEvalExpr(p.rowIndex !== undefined ? p.rowIndex : 0, vars, localVars, paramVars, ctx)) || 0);
        var colR = String(p.column || 'nombre');
        if (Array.isArray(tblR) && tblR[rIdxR] && tblR[rIdxR][colR] !== undefined) {
          adapter.setVar(String(p.outputVar || 'valorCelda'), tblR[rIdxR][colR]);
        }
      } else if (at === 'table.findRow') {
        var tnF = String(p.tableName || p.variable || 'tabla');
        var tblF = vars.get(tnF);
        var colF = String(p.column || 'id');
        var tgtF = String(p.value !== undefined ? p.value : '');
        var foundIdx = Array.isArray(tblF) ? tblF.findIndex(function (r) { return r && String(r[colF] !== undefined ? r[colF] : '') === tgtF; }) : -1;
        adapter.setVar(String(p.outputVar || 'filaEncontrada'), foundIdx);
      } else if (at === 'table.addRow') {
        var tnA = String(p.tableName || p.variable || 'tabla');
        var tblA = Array.isArray(vars.get(tnA)) ? vars.get(tnA).slice() : [];
        var rowA = {};
        if (typeof p.rowJson === 'string' && p.rowJson.trim().indexOf('{') === 0) {
          try { rowA = JSON.parse(p.rowJson); } catch (e) { rowA = { value: p.rowJson }; }
        } else if (p.row && typeof p.row === 'object') {
          rowA = Object.assign({}, p.row);
        }
        tblA.push(rowA);
        adapter.setVar(tnA, tblA);
      } else if (at === 'vector.set' || at === 'vector.add' || at === 'vector.normalize') {
        var vKey = String(p.variable || 'vec');
        var curV = (vars.get(vKey) && typeof vars.get(vKey) === 'object') ? Object.assign({ x: 0, y: 0 }, vars.get(vKey)) : { x: 0, y: 0 };
        if (at === 'vector.set') {
          curV = { x: Number(nxEvalExpr(p.x || 0, vars, localVars, paramVars, ctx)), y: Number(nxEvalExpr(p.y || 0, vars, localVars, paramVars, ctx)) };
        } else if (at === 'vector.add') {
          curV = { x: (curV.x || 0) + Number(nxEvalExpr(p.x !== undefined ? p.x : (p.dx || 0), vars, localVars, paramVars, ctx)), y: (curV.y || 0) + Number(nxEvalExpr(p.y !== undefined ? p.y : (p.dy || 0), vars, localVars, paramVars, ctx)) };
        } else {
          var vl = Math.hypot(curV.x || 0, curV.y || 0) || 1;
          curV = { x: (curV.x || 0) / vl, y: (curV.y || 0) / vl };
        }
        adapter.setVar(vKey, curV);
      } else if (at === 'ui.notify' || at === 'ui.floatingText' || at === 'ui.damageNumber') {
        var txtU = nxInterpolateText(p.text || p.message || p.amount || '!', vars, localVars, paramVars, ctx);
        if (at === 'ui.notify') {
          store.notifications.push({ id: 'n_' + Date.now() + '_' + Math.random(), text: txtU, color: p.color || '#38bdf8', remaining: Number(p.duration || 2.5) });
        } else {
          var fTgt = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
          store.floatingNumbers.push({
            id: 'fn_' + Date.now() + '_' + Math.random(),
            text: txtU,
            color: p.color || (at === 'ui.damageNumber' ? '#f87171' : '#fde047'),
            x: fTgt ? (fTgt.screenX !== undefined ? fTgt.screenX : 640) : Number(p.x || 640),
            y: fTgt ? (fTgt.screenY !== undefined ? fTgt.screenY : 320) : Number(p.y || 320),
            remaining: Number(p.duration || 1.1)
          });
        }
      } else if (at === 'ui.popup') {
        store.popup = {
          title: nxInterpolateText(p.title || 'Aviso', vars, localVars, paramVars, ctx),
          text: nxInterpolateText(p.text || p.message || '', vars, localVars, paramVars, ctx)
        };
      } else if (at === 'dialogue.show' || at === 'dialogue.showChoices' || at === 'dialogue.typewriter' || at === 'ui.typewriter') {
        var dTxt = nxInterpolateText(p.text || '', vars, localVars, paramVars, ctx);
        var dChoices = p.choices ? String(p.choices).split(/[;|,]+/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
        store.dialogueState = {
          speaker: nxInterpolateText(p.speaker || 'Personaje', vars, localVars, paramVars, ctx),
          fullText: dTxt,
          shownChars: (at === 'dialogue.show' || at === 'dialogue.showChoices') ? dTxt.length : 1,
          finished: (at === 'dialogue.show' || at === 'dialogue.showChoices'),
          choices: dChoices
        };
      } else if (at === 'dialogue.hide') {
        store.dialogueState = null;
      } else if (at === 'dialogue.subtitle' || at === 'ui.subtitle') {
        store.subtitles = { text: nxInterpolateText(p.text || '', vars, localVars, paramVars, ctx), remaining: Number(p.duration || 3) };
      } else if (at === 'quest.start' || at === 'quest.advance' || at === 'quest.update' || at === 'quest.complete' || at === 'quest.fail') {
        var qid = String(p.questId || p.id || 'mision_1');
        var curQ = store.quests.get(qid) || { id: qid, title: String(p.title || qid), step: 0, maxSteps: Number(p.goal || p.maxSteps || 1), status: 'active' };
        if (at === 'quest.start') {
          curQ.status = 'active';
          store.eventQueue.push({ event: 'quest.started', questId: qid, extra: { questId: qid } });
        } else if (at === 'quest.advance' || at === 'quest.update') {
          curQ.step += Number(p.delta !== undefined ? p.delta : (p.progress !== undefined ? p.progress : (p.amount !== undefined ? p.amount : 1)));
          if (curQ.step >= curQ.maxSteps) {
            curQ.status = 'completed';
            store.eventQueue.push({ event: 'quest.completed', questId: qid, extra: { questId: qid } });
          }
        } else if (at === 'quest.complete') {
          curQ.status = 'completed';
          store.eventQueue.push({ event: 'quest.completed', questId: qid, extra: { questId: qid } });
        } else if (at === 'quest.fail') {
          curQ.status = 'failed';
          store.eventQueue.push({ event: 'quest.failed', questId: qid, extra: { questId: qid } });
        }
        store.quests.set(qid, curQ);
      } else if (at === 'story.setFlag') {
        var flg = String(p.flag || p.name || '');
        if (p.value === false || p.value === 'false') store.storyFlags.delete(flg);
        else store.storyFlags.add(flg);
      } else if (at === 'inventory.addItem' || at === 'inventory.removeItem' || at === 'inventory.useItem' || at === 'inventory.equipItem' || at === 'inventory.clear') {
        var itId = String(p.itemId || 'item');
        var qty = Math.max(1, Number(p.amount || 1));
        var curI = store.inventory.get(itId) || 0;
        if (at === 'inventory.clear') store.inventory.clear();
        else if (at === 'inventory.addItem') {
          store.inventory.set(itId, curI + qty);
          store.eventQueue.push({ event: 'inventory.gained', itemId: itId, extra: { itemId: itId } });
        } else if (at === 'inventory.removeItem') {
          store.inventory.set(itId, Math.max(0, curI - qty));
        } else if (at === 'inventory.useItem' && curI > 0) {
          store.inventory.set(itId, curI - 1);
          store.eventQueue.push({ event: 'inventory.used', itemId: itId, extra: { itemId: itId } });
        } else if (at === 'inventory.equipItem') {
          store.economy.equippedSlot = itId;
          store.eventQueue.push({ event: 'inventory.equipped', itemId: itId, extra: { itemId: itId } });
        }
      } else if (at === 'economy.addCurrency' || at === 'economy.spendCurrency' || at === 'economy.shopBuy' || at === 'economy.buy' || at === 'economy.sell' || at === 'economy.craft') {
        var cVar = String(p.currencyVar || store.economy.currencyVar || 'puntos');
        var curMoney = Number(vars.get(cVar) || 0);
        if (at === 'economy.addCurrency') {
          adapter.setVar(cVar, curMoney + Number(p.amount !== undefined ? p.amount : 10));
        } else if (at === 'economy.spendCurrency') {
          var spAmt = Number(p.amount !== undefined ? p.amount : (p.price !== undefined ? p.price : 10));
          if (curMoney >= spAmt) adapter.setVar(cVar, curMoney - spAmt);
        } else if (at === 'economy.sell') {
          var sId = String(p.itemId || '');
          var sQty = sId ? (store.inventory.get(sId) || 0) : 0;
          var sPrice = Math.max(0, Number(p.price !== undefined ? p.price : (p.amount !== undefined ? p.amount : 25)));
          if (!sId || sQty > 0) {
            if (sId) store.inventory.set(sId, Math.max(0, sQty - 1));
            adapter.setVar(cVar, curMoney + sPrice);
          }
        } else if (at === 'economy.craft') {
          var reqIngs = p.ingredients ? String(p.ingredients).split(',').map(function (s) {
            var ps = s.trim().split(':');
            return { id: (ps[0] || '').trim(), qty: Math.max(1, Number(ps[1] || 1)) };
          }).filter(function (r) { return r.id.length > 0; }) : [];
          var canC = reqIngs.every(function (r) { return (store.inventory.get(r.id) || 0) >= r.qty; });
          if (canC) {
            reqIngs.forEach(function (r) {
              store.inventory.set(r.id, Math.max(0, (store.inventory.get(r.id) || 0) - r.qty));
            });
            var outCraft = String(p.resultItemId || p.itemId || 'crafted');
            store.inventory.set(outCraft, (store.inventory.get(outCraft) || 0) + Math.max(1, Number(p.resultAmount || 1)));
            store.eventQueue.push({ event: 'inventory.gained', itemId: outCraft, extra: { itemId: outCraft } });
          }
        } else {
          var bPrice = Math.max(0, Number(p.price !== undefined ? p.price : (p.amount !== undefined ? p.amount : 50)));
          if (curMoney >= bPrice) {
            adapter.setVar(cVar, curMoney - bPrice);
            if (p.itemId) {
              store.inventory.set(String(p.itemId), (store.inventory.get(String(p.itemId)) || 0) + Math.max(1, Number(p.amount || 1)));
              store.eventQueue.push({ event: 'inventory.gained', itemId: String(p.itemId), extra: { itemId: String(p.itemId) } });
            }
          }
        }
      } else if (at === 'combat.applyStatus' || at === 'combat.clearStatus' || at === 'combat.setInvulnerable') {
        var stTgt = adapter.resolveObject(p.target, ctx);
        if (stTgt) {
          if (at === 'combat.setInvulnerable') {
            store.invulnTimers.set(stTgt.id, Number(p.duration || 1.5));
          } else if (at === 'combat.clearStatus') {
            store.activeStatuses.delete(stTgt.id);
          } else {
            var arrS = store.activeStatuses.get(stTgt.id) || [];
            arrS.push({ kind: String(p.status || 'poison'), remaining: Number(p.duration || 4), dps: Number(p.dps || (p.status === 'poison' || p.status === 'burn' ? 8 : 0)) });
            store.activeStatuses.set(stTgt.id, arrS);
          }
        }
      } else if (at === 'camera.fade' || at === 'camera.flash') {
        if (at === 'camera.flash') {
          store.cameraFade = { alpha: 0.8, targetAlpha: 0, color: String(p.color || '#ffffff'), speed: 1 / Math.max(0.05, Number(p.duration || 0.25)) };
        } else {
          store.cameraFade = { alpha: store.cameraFade ? store.cameraFade.alpha : 0, targetAlpha: p.direction === 'in' ? 0 : 1, color: String(p.color || '#000000'), speed: 1 / Math.max(0.05, Number(p.duration || 0.5)) };
        }
      } else if (at === 'camera.letterbox') {
        store.cameraLetterbox = p.enabled !== false && p.enabled !== 'false';
      } else if (at === 'camera.zoom') {
        store.cameraZoom = Math.max(0.25, Math.min(4, Number(p.zoom || 1)));
      } else if (at === 'world.setWeather') {
        store.weather = { kind: String(p.weather || 'rain'), intensity: Number(p.intensity || 0.7) };
      } else if (at === 'world.setDayNight') {
        var tod = p.timeOfDay !== undefined ? p.timeOfDay : p.hour;
        if (tod !== undefined) store.dayNight.hour = Number(tod) % 24;
        if (p.speed !== undefined) store.dayNight.speed = Number(p.speed);
      } else if (at === 'world.generateProcedural') {
        var colsP = Math.max(4, Math.min(64, Math.floor(Number(p.cols || 16))));
        var rowsP = Math.max(4, Math.min(64, Math.floor(Number(p.rows || 10))));
        var seedStr = String(p.seed || '1234');
        var gridOut = [];
        for (var rg = 0; rg < rowsP; rg++) {
          var rowStr = '';
          for (var cg = 0; cg < colsP; cg++) {
            var h = 2166136261 ^ (rg * colsP + cg);
            for (var siG = 0; siG < seedStr.length; siG++) h = Math.imul(h ^ seedStr.charCodeAt(siG), 16777619);
            var rndG = ((h >>> 0) % 1000) / 1000;
            rowStr += (rg === 0 || cg === 0 || rg === rowsP - 1 || cg === colsP - 1 || rndG < 0.22) ? '#' : '.';
          }
          gridOut.push(rowStr);
        }
        adapter.setVar(String(p.outputVar || 'mapaProcedural'), gridOut);
      } else if (at === 'world.setAmbientLight' || at === 'world.setSky' || at === 'world.setZoneLoaded') {
        if (at === 'world.setZoneLoaded' && adapter.findByTag) {
          var zTgt = adapter.findByTag(String(p.tag || 'Zone'));
          zTgt.forEach(function (zo) { if (zo.__raw) zo.__raw.visible = p.loaded !== false; });
        }
        if (adapter.executeAction) adapter.executeAction(act, ctx, localVars, paramVars);
      } else if (at === 'world.spawnWave' || at === 'world.completeWave') {
        if (at === 'world.spawnWave') {
          store.waves.currentWave += 1;
          store.waves.active = true;
          store.waves.enemiesRemaining = Number(p.count || 5);
        } else {
          store.waves.active = false;
          store.waves.enemiesRemaining = 0;
          store.eventQueue.push({ event: 'wave.ended', extra: { wave: store.waves.currentWave } });
        }
      } else if (at === 'game.win' || at === 'game.lose' || at === 'game.victory' || at === 'game.defeat') {
        var isWin = (at === 'game.win' || at === 'game.victory');
        store.gameOutcome = { result: isWin ? 'win' : 'lose', message: nxInterpolateText(p.message || (isWin ? '¡VICTORIA!' : 'DERROTA'), vars, localVars, paramVars, ctx) };
        store.eventQueue.push({ event: isWin ? 'game.victory' : 'game.defeat' });
        if (typeof window !== 'undefined' && window.NexusPortal) {
          if (isWin && window.NexusPortal.happyMoment) window.NexusPortal.happyMoment('victory');
          else if (!isWin && window.NexusPortal.sadMoment) window.NexusPortal.sadMoment('game_over');
        }
      } else if (at === 'physics.timeScale' || at === 'time.setScale') {
        store.timeScale = Math.max(0.05, Math.min(4, Number(p.scale || p.timeScale || 1)));
      } else if (at === 'save.saveSlot' || at === 'save.loadSlot' || at === 'save.deleteSlot' || at === 'storage.saveSlot' || at === 'storage.loadSlot' || at === 'storage.deleteSlot' || at === 'storage.autoSave') {
        var sName = String(p.slotId || p.slot || (at === 'storage.autoSave' ? 'autosave' : 'slot1'));
        var lsKey = 'nx_slot_' + sName;
        if (at === 'save.saveSlot' || at === 'storage.saveSlot' || at === 'storage.autoSave') {
          var dump = {};
          vars.forEach(function (v, k) { dump[k] = v; });
          store.saveSlots.set(sName, dump);
          try { if (typeof localStorage !== 'undefined') localStorage.setItem(lsKey, JSON.stringify(dump)); } catch (_) {}
          store.eventQueue.push({ event: 'storage.saved', extra: { slot: sName } });
          store.eventQueue.push({ event: 'save.completed', extra: { slot: sName } });
        } else if (at === 'save.loadSlot' || at === 'storage.loadSlot') {
          var loaded = store.saveSlots.get(sName);
          if (!loaded && typeof localStorage !== 'undefined') {
            try { var r = localStorage.getItem(lsKey); if (r) loaded = JSON.parse(r); } catch (_) {}
          }
          if (loaded) {
            Object.keys(loaded).forEach(function (k) { adapter.setVar(k, loaded[k]); });
            store.eventQueue.push({ event: 'storage.loaded', extra: { slot: sName } });
            store.eventQueue.push({ event: 'save.loaded', extra: { slot: sName } });
          }
        } else {
          store.saveSlots.delete(sName);
          try { if (typeof localStorage !== 'undefined') localStorage.removeItem(lsKey); } catch (_) {}
        }
      } else if (at === 'i18n.setLocale') {
        store.locale = String(p.locale || 'es');
      } else if (at === 'mobile.vibrate' || at === 'device.vibrate') {
        try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(Number(p.durationMs || p.ms || 80)); } catch (_) {}
      } else if (at === 'input.setTouchVisible') {
        store.touchVisible = p.visible !== false && p.visible !== 'false';
      } else if (at === 'window.fullscreen') {
        try {
          if (typeof document !== 'undefined' && document.documentElement && document.documentElement.requestFullscreen) {
            if (!document.fullscreenElement) document.documentElement.requestFullscreen();
            else if (document.exitFullscreen) document.exitFullscreen();
          }
        } catch (_) {}
      } else if (at === 'platform.openUrl' || at === 'platform.share' || at === 'platform.capture' || at === 'game.quit') {
        if (at === 'game.quit') {
          store.gameOutcome = { result: 'lose', message: 'Saliendo del juego...' };
        }
        if (adapter.executeAction) adapter.executeAction(act, ctx, localVars, paramVars);
      } else if (at === 'portal.showAd' || at === 'portal.rewardedAd' || at === 'portal.happyMoment' || at === 'portal.sadMoment' || at === 'portal.unlockAchievement' || at === 'portal.purchase') {
        if (at === 'portal.unlockAchievement') {
          var achId = String(p.achievementId || p.title || 'logro');
          if (store.achievements.indexOf(achId) < 0) store.achievements.push(achId);
          store.notifications.push({ id: 'ach_' + Date.now(), text: 'Logro: ' + achId, color: '#fbbf24', remaining: 3 });
          store.eventQueue.push({ event: 'portal.achievement', extra: { achievementId: achId } });
        } else if (at === 'portal.purchase') {
          store.eventQueue.push({ event: 'portal.purchase', extra: { productId: String(p.productId || '') } });
        } else if (at === 'portal.happyMoment') {
          if (typeof window !== 'undefined' && window.NexusPortal && window.NexusPortal.happyMoment) {
            window.NexusPortal.happyMoment(p.momentType || p.type);
          }
        } else if (at === 'portal.sadMoment') {
          if (typeof window !== 'undefined' && window.NexusPortal && window.NexusPortal.sadMoment) {
            window.NexusPortal.sadMoment(p.momentType || p.type);
          }
        } else if (typeof window !== 'undefined' && window.NexusPortal) {
          var wantsReward = at === 'portal.rewardedAd' || p.adType === 'rewarded';
          var adFn = wantsReward
            ? (window.NexusPortal.showRewarded || window.NexusPortal.rewardedBreak)
            : (window.NexusPortal.showAd || window.NexusPortal.commercialBreak);
          if (typeof adFn === 'function') adFn();
        }
      } else if (at === 'net.joinRoom' || at === 'net.sendMessage' || at === 'net.syncVar' || at === 'net.kick' || at === 'net.chat') {
        if (at === 'net.sendMessage' || at === 'net.chat') {
          store.eventQueue.push({ event: 'net.message', extra: { message: p.message || p.text || '' } });
        }
      } else if (at === 'object.findNearest') {
        var fnFrom = p.fromTarget ? adapter.resolveObject(p.fromTarget, ctx) : (ctx && ctx.owner ? ctx.owner : null);
        var fnList = p.tag ? adapter.findByTag(String(p.tag)) : adapter.getAllObjects();
        var bestId = '';
        var bestD = Infinity;
        fnList.forEach(function (fo) {
          if (fnFrom && fo.id === fnFrom.id) return;
          var d = fnFrom ? adapter.distanceBetween(fnFrom, fo) : 0;
          if (d < bestD) { bestD = d; bestId = fo.id; }
        });
        if (bestId) adapter.setVar(String(p.outputVar || 'objetivoMasCercano'), bestId);
      } else if (at === 'debug.watchVar') {
        var wv = String(p.variable || 'puntos');
        if (store.watchedVars.indexOf(wv) < 0) store.watchedVars.push(wv);
      } else if (at === 'debug.log') {
        console.log('[NEXUS Rule Log]', nxInterpolateText(p.message || p.text || '', vars, localVars, paramVars, ctx));
      } else if (at === 'object.followPath') {
        var fpObj = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        if (fpObj) {
          var ptsFp = String(p.points || '').split(';').map(function (pr) { return pr.split(',').map(Number); }).filter(function (ns) { return ns.length >= 2 && !isNaN(ns[0]) && !isNaN(ns[1]); }).map(function (ns) { return { x: ns[0], y: ns[1], z: !isNaN(ns[2]) ? ns[2] : undefined }; });
          if (ptsFp.length > 0) store.followPaths.set(fpObj.id, { points: ptsFp, idx: 0, speed: Math.max(1, Number(p.speed || 120)) });
        }
      } else if (at === 'object.smoothFollow') {
        var sfObj = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        var sfTgt = adapter.resolveObject(p.followTarget, ctx);
        if (sfObj && sfTgt) {
          store.smoothFollows.set(sfObj.id, { targetId: sfTgt.id, smoothing: Math.max(0.01, Math.min(1, Number(p.smoothing || 0.12))), offsetX: Number(p.offsetX || 0), offsetY: Number(p.offsetY || 0) });
        }
      } else if (at === 'object.orbit') {
        var obObj = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        var obCtr = adapter.resolveObject(p.centerTarget, ctx);
        if (obObj && obCtr) {
          store.orbits.set(obObj.id, { centerId: obCtr.id, radius: Number(p.radius || 90), speedDeg: Number(p.speedDeg || 140), angleDeg: 0 });
        }
      } else if (at === 'object.bounce') {
        var bnObj = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        if (bnObj) {
          var restB = Number(p.restitution !== undefined ? p.restitution : 1);
          if (p.invertX !== false) bnObj.vx = -(bnObj.vx || 0) * restB;
          if (p.invertY) bnObj.vy = -(bnObj.vy || 0) * restB;
        }
      } else if (at === 'object.leaveTrail') {
        var trObj = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        if (trObj) store.trails.set(trObj.id, { color: String(p.color || '#38bdf8'), enabled: p.enabled !== false, points: [] });
      } else if (at === 'physics.freeze') {
        var fzObj = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        if (fzObj) {
          if (p.frozen === false || p.frozen === 'false') store.frozenObjects.delete(fzObj.id);
          else { store.frozenObjects.add(fzObj.id); fzObj.vx = 0; fzObj.vy = 0; fzObj.vz = 0; }
        }
      } else if (at === 'combat.melee') {
        var atkM = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        if (atkM && adapter.getAllObjects && adapter.damageObject) {
          var mReach = Number(p.reach || 70), mDmg = Number(p.damage || 25);
          adapter.getAllObjects().forEach(function (cand) {
            if (!cand || !cand.visible || cand.id === atkM.id) return;
            if (adapter.distanceBetween(atkM, cand) <= mReach) adapter.damageObject(cand.id, mDmg, 0.2);
          });
        }
      } else if (at === 'combat.dropLoot') {
        var dlId = String(p.itemId || 'moneda');
        var dlAmt = Math.max(1, Math.floor(Number(p.amount || 1)));
        store.inventory.set(dlId, (store.inventory.get(dlId) || 0) + dlAmt);
        store.eventQueue.push({ event: 'inventory.gained', itemId: dlId, extra: { itemId: dlId } });
      } else if (at === 'ai.attackInRange') {
        var aAtt = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        var aVic = adapter.resolveObject(p.victimTarget, ctx);
        if (aAtt && aVic && adapter.damageObject && adapter.distanceBetween(aAtt, aVic) <= Number(p.range || 120)) {
          adapter.damageObject(aVic.id, Number(p.damage || 12), 0.4);
        }
      } else if (at === 'ai.flock') {
        var flGoal = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        var flTag = String(p.tag || 'Enemy');
        var flSpd = Number(p.speed || 105);
        if (flGoal && adapter.findByTag) {
          adapter.findByTag(flTag).forEach(function (cFl) {
            if (cFl.id === flGoal.id) return;
            var dx = (flGoal.x || 0) - (cFl.x || 0), dy = (flGoal.y || 0) - (cFl.y || 0), d = Math.hypot(dx, dy) || 1;
            cFl.vx = (dx / d) * flSpd; cFl.vy = (dy / d) * flSpd;
          });
        }
      } else if (at === 'ai.alertAllies') {
        var alSrc = p.target ? adapter.resolveObject(p.target, ctx) : (ctx && ctx.owner);
        var alRad = Number(p.radius || 260), alTag = String(p.tag || 'Enemy');
        if (alSrc && adapter.findByTag) {
          adapter.findByTag(alTag).forEach(function (cAl) {
            if (cAl.id !== alSrc.id && adapter.distanceBetween(alSrc, cAl) <= alRad) {
              var curTags = Array.isArray(cAl.tags) ? cAl.tags.slice() : [];
              if (curTags.indexOf('Alertado') < 0) curTags.push('Alertado');
              cAl.tags = curTags;
            }
          });
        }
      } else if (at === 'camera.setBounds') {
        store.cameraBounds = { minX: Number(p.minX || 0), maxX: Number(p.maxX || 2560), minY: Number(p.minY || 0), maxY: Number(p.maxY || 1440) };
      } else if (at === 'object.spawnInArea' || at === 'object.destroyByTag' || at === 'object.setSprite' || at === 'object.fade' || at === 'object.setParent' || at === 'object.setSolid' || at === 'object.setLayer' || at === 'object.shake' || at === 'physics.setGravity' || at === 'physics.setMass' || at === 'physics.setFriction' || at === 'physics.setRestitution' || at === 'physics.raycast' || at === 'physics.joint' || at === 'health.setMax' || at === 'health.revive' || at === 'ai.wander' || at === 'ai.lookAt' || at === 'ai.setVision' || at === 'camera.moveTo' || at === 'camera.rotate' || at === 'camera.splitScreen' || at === 'music.pause' || at === 'music.resume' || at === 'music.crossfade' || at === 'audio.fadeVolume' || at === 'audio.playSpatial' || at === 'audio.setPitch' || at === 'audio.playRandom' || at === 'audio.muteChannel' || at === 'ui.setText' || at === 'ui.setImage' || at === 'ui.setColor' || at === 'ui.setProgress' || at === 'ui.setVisible' || at === 'ui.textInput' || at === 'ui.inventoryGrid' || at === 'ui.slider' || at === 'ui.dragDrop' || at === 'sequence.play' || at === 'tile.set' || at === 'tile.destroy') {
        if (at === 'object.destroyByTag' && adapter.findByTag) {
          adapter.findByTag(String(p.tag || '')).forEach(function (doObj) { doObj.visible = false; });
        } else if (at === 'object.setLayer') {
          var lTgt = adapter.resolveObject(p.target, ctx);
          if (lTgt) { lTgt.layer = String(p.layer || 'Default'); store.eventQueue.push({ event: 'object.layerChanged', owner: lTgt }); }
        } else if (at === 'object.fade') {
          var fObj = adapter.resolveObject(p.target, ctx);
          if (fObj) fObj.opacity = Math.max(0, Math.min(1, Number(p.targetOpacity !== undefined ? p.targetOpacity : (p.toOpacity !== undefined ? p.toOpacity : 0))));
        } else if (at === 'health.revive') {
          var rvObj = adapter.resolveObject(p.target, ctx);
          if (rvObj) { rvObj.visible = true; rvObj.hp = Math.round((rvObj.maxHp || 100) * (Number(p.healthPct || 100) / 100)); }
        } else if (at === 'ui.setVisible') {
          var uvObj = adapter.resolveObject(p.target, ctx);
          if (uvObj) uvObj.visible = p.visible !== false && p.visible !== 'false';
        } else if (at === 'ui.setText') {
          var utObj = adapter.resolveObject(p.target, ctx);
          if (utObj && utObj.__raw && utObj.__raw.text) utObj.__raw.text.text = nxInterpolateText(p.text || '', vars, localVars, paramVars, ctx);
        }
        if (adapter.executeAction) adapter.executeAction(act, ctx, localVars, paramVars);
      } else if (adapter.executeAction) {
        adapter.executeAction(act, ctx, localVars, paramVars);
      }
    }
  }

  function nxCheckSpecialTrigger(mech, store, adapter, dt, env) {
    var ev = mech.trigger ? mech.trigger.event : '';
    if (!ev) return null;
    if (ev === 'music.beat') {
      var bpm = Math.max(20, Number(mech.trigger.bpm || store.beatBpm || 120));
      var curBeat = Math.floor(store.elapsed / (60 / bpm));
      var prevBeat = store.beatLastCount.has(mech.id) ? store.beatLastCount.get(mech.id) : 0;
      if (curBeat > prevBeat && store.elapsed > 0) {
        store.beatLastCount.set(mech.id, curBeat);
        return { matched: true };
      }
      return { matched: false };
    }
    if (ev === 'world.timeReached') {
      var tgtH = Number(mech.trigger.targetHour !== undefined ? mech.trigger.targetHour : 18);
      return { matched: Math.abs((store.dayNight ? store.dayNight.hour : 12) - tgtH) < 0.15 };
    }
    if (ev === 'time.elapsedReached') {
      var tSec = Number(mech.trigger.intervalSec !== undefined ? mech.trigger.intervalSec : (mech.trigger.threshold || 10));
      var kEl = 'elapsed:' + mech.id;
      if (store.elapsed >= tSec && !store.thresholdCrossed.get(kEl)) {
        store.thresholdCrossed.set(kEl, true);
        return { matched: true };
      }
      return { matched: false };
    }
    if (ev === 'timer.random') {
      var minS = Math.max(0.05, Number(mech.trigger.minIntervalSec !== undefined ? mech.trigger.minIntervalSec : (mech.trigger.minSec || 1)));
      var maxS = Math.max(minS, Number(mech.trigger.maxIntervalSec !== undefined ? mech.trigger.maxIntervalSec : (mech.trigger.maxSec || 3)));
      if (!store.randomTimerTargets.has(mech.id)) {
        store.randomTimerTargets.set(mech.id, minS + Math.random() * (maxS - minS));
      }
      var accR = (store.ruleIntervalAccumulators.get(mech.id + ':rndAcc') || 0) + dt;
      if (accR >= store.randomTimerTargets.get(mech.id)) {
        store.ruleIntervalAccumulators.set(mech.id + ':rndAcc', 0);
        store.randomTimerTargets.set(mech.id, minS + Math.random() * (maxS - minS));
        return { matched: true };
      }
      store.ruleIntervalAccumulators.set(mech.id + ':rndAcc', accR);
      return { matched: false };
    }
    if (ev === 'variable.threshold' && mech.trigger.variable) {
      var vnT = String(mech.trigger.variable);
      var thT = Number(mech.trigger.threshold !== undefined ? mech.trigger.threshold : 10);
      var crossed = Number(store.variables.get(vnT) || 0) >= thT;
      var wasC = store.thresholdCrossed.get(mech.id + ':' + vnT) || false;
      store.thresholdCrossed.set(mech.id + ':' + vnT, crossed);
      return { matched: crossed && !wasC };
    }
    if (ev === 'input.combo' && env && env.isKeyDown) {
      var partsC = String(mech.trigger.keyCombo || mech.trigger.comboKeys || mech.trigger.key || '').split('+').map(function (s) { return s.trim(); }).filter(Boolean);
      var okC = partsC.length > 0 && partsC.every(function (k) { return env.isKeyDown(k); }) && (!env.wasKeyDown || partsC.some(function (k) { return !env.wasKeyDown(k); }));
      return { matched: okC };
    }
    if (ev === 'input.sequence' && env && env.isKeyDown && env.wasKeyDown) {
      var seqS = String(mech.trigger.keyCombo || mech.trigger.key || '').split('>').map(function (s) { return s.trim(); }).filter(Boolean);
      if (seqS.length === 0) return { matched: false };
      var progS = store.sequenceProgress.get(mech.id) || { idx: 0, lastTime: -10 };
      if (store.elapsed - progS.lastTime > 1.2) progS.idx = 0;
      var expS = seqS[progS.idx];
      if (expS && env.isKeyDown(expS) && !env.wasKeyDown(expS)) {
        progS.idx += 1;
        progS.lastTime = store.elapsed;
        if (progS.idx >= seqS.length) {
          progS.idx = 0;
          store.sequenceProgress.set(mech.id, progS);
          return { matched: true };
        }
        store.sequenceProgress.set(mech.id, progS);
      }
      return { matched: false };
    }
    if (ev === 'object.near' || ev === 'object.far' || ev === 'ai.seesObject') {
      var srcO = mech.trigger.sourceObjectId ? adapter.resolveObject(mech.trigger.sourceObjectId) : (env && env.player ? env.player : null);
      var tgtO = mech.trigger.target ? adapter.resolveObject(mech.trigger.target) : null;
      if (!srcO || !tgtO || !srcO.visible || !tgtO.visible) return { matched: false };
      var dO = adapter.distanceBetween(srcO, tgtO);
      var radO = Number(mech.trigger.radius !== undefined ? mech.trigger.radius : (mech.trigger.distance || 140));
      var okO = ev === 'object.near' ? dO <= radO : ev === 'object.far' ? dO > radO : (dO <= radO && adapter.hasLineOfSight(srcO, tgtO));
      return { matched: okO, pairs: okO ? [{ owner: srcO, other: tgtO }] : [] };
    }
    return null;
  }

  function nxExecuteMechanicWithBranches(mech, adapter, ctx, paramVars) {
    if (!mech) return false;
    var store = adapter.store;
    var isEn = store.ruleEnabledOverrides.has(mech.id) ? store.ruleEnabledOverrides.get(mech.id) : mech.enabled;
    if (!isEn) return false;
    var exCnt = store.executionCounts.get(mech.id) || 0;
    var mode = mech.executionMode || 'always';
    if (mode === 'once' && exCnt >= 1) return false;
    if (mech.maxExecutions && exCnt >= mech.maxExecutions) return false;
    if (mode === 'every_n') {
      var n = Math.max(1, mech.everyN || 2);
      var hitN = (store.ruleIntervalAccumulators.get(mech.id) || 0) + 1;
      store.ruleIntervalAccumulators.set(mech.id, hitN);
      if (hitN % n !== 0) return false;
    }
    if (mode === 'cooldown') {
      if ((store.cooldownTimers.get(mech.id) || 0) > 0) return false;
    }

    var localVars = store.ruleLocalVars.get(mech.id);
    if (!localVars) {
      localVars = new Map();
      (mech.localVariables || []).forEach(function (lv) { localVars.set(lv.name, nxParseLiteral(lv.initialValue)); });
      store.ruleLocalVars.set(mech.id, localVars);
    }
    var runCtx = Object.assign({}, ctx || {}, { mechId: mech.id });
    var condOk = mech.conditionGroup
      ? nxEvaluateConditionGroup(mech.conditionGroup, adapter, runCtx, localVars, paramVars)
      : (function () {
          var cs = mech.conditions || [];
          if (cs.length === 0) return true;
          var comb = mech.conditionCombinator || 'all';
          if (comb === 'any') return cs.some(function (c) { return nxEvaluateSingleCondition(c, adapter, runCtx, localVars, paramVars); });
          if (comb === 'none') return cs.every(function (c) { return !nxEvaluateSingleCondition(c, adapter, runCtx, localVars, paramVars); });
          return cs.every(function (c) { return nxEvaluateSingleCondition(c, adapter, runCtx, localVars, paramVars); });
        })();

    var ran = false;
    if (condOk) {
      nxExecuteActionList(mech.actions || [], mech.id, adapter, runCtx, localVars, paramVars);
      ran = true;
    } else if (mech.elseIfBranches && mech.elseIfBranches.length > 0) {
      for (var bi = 0; bi < mech.elseIfBranches.length; bi++) {
        var br = mech.elseIfBranches[bi];
        var brOk = br.conditionGroup
          ? nxEvaluateConditionGroup(br.conditionGroup, adapter, runCtx, localVars, paramVars)
          : (function () {
              var bcs = br.conditions || [];
              if (bcs.length === 0) return true;
              var bcb = br.conditionCombinator || 'all';
              if (bcb === 'any') return bcs.some(function (c) { return nxEvaluateSingleCondition(c, adapter, runCtx, localVars, paramVars); });
              if (bcb === 'none') return bcs.every(function (c) { return !nxEvaluateSingleCondition(c, adapter, runCtx, localVars, paramVars); });
              return bcs.every(function (c) { return nxEvaluateSingleCondition(c, adapter, runCtx, localVars, paramVars); });
            })();
        if (brOk) {
          nxExecuteActionList(br.actions || [], mech.id, adapter, runCtx, localVars, paramVars);
          ran = true;
          break;
        }
      }
      if (!ran && mech.elseActions && mech.elseActions.length > 0) {
        nxExecuteActionList(mech.elseActions, mech.id, adapter, runCtx, localVars, paramVars);
        ran = true;
      }
    } else if (mech.elseActions && mech.elseActions.length > 0) {
      nxExecuteActionList(mech.elseActions, mech.id, adapter, runCtx, localVars, paramVars);
      ran = true;
    }

    if (ran) {
      store.executionCounts.set(mech.id, exCnt + 1);
      if (mode === 'cooldown') store.cooldownTimers.set(mech.id, Math.max(0.05, mech.cooldownSec || 1));
    }
    return ran;
  }

  function nxSyncOverlayDom(host, store, onDialogueChoice) {
    if (!host || !store) return;
    var isIdleOverlay = (!store.weather || store.weather.kind === 'clear') &&
      !store.cameraLetterbox &&
      (!store.cameraFade || store.cameraFade.alpha <= 0.01) &&
      (!store.subtitles || !store.subtitles.text) &&
      !store.popup &&
      !store.gameOutcome &&
      (!store.notifications || store.notifications.length === 0) &&
      (!store.floatingNumbers || store.floatingNumbers.length === 0) &&
      !store.dialogueState;
    if (isIdleOverlay) {
      if (host.__lastNxSig === '__idle__') return;
      host.__lastNxSig = '__idle__';
      host.innerHTML = '';
      return;
    }
    var sig = JSON.stringify({
      w: store.weather,
      lb: store.cameraLetterbox,
      fa: store.cameraFade ? Math.round(store.cameraFade.alpha * 100) : 0,
      sub: store.subtitles ? store.subtitles.text : '',
      pop: store.popup,
      out: store.gameOutcome,
      noti: store.notifications.map(function (n) { return n.id; }),
      fn: store.floatingNumbers.map(function (f) { return f.id + ':' + Math.round(f.y); }),
      dlg: store.dialogueState ? (store.dialogueState.fullText + ':' + Math.floor(store.dialogueState.shownChars) + ':' + store.dialogueState.finished) : ''
    });
    if (host.__lastNxSig === sig) return;
    host.__lastNxSig = sig;
    host.innerHTML = '';

    if (store.weather && store.weather.kind !== 'clear') {
      var wEl = document.createElement('div');
      var wCol = store.weather.kind === 'storm' ? 'rgba(15,23,42,0.36)' : store.weather.kind === 'fog' ? 'rgba(203,213,225,0.28)' : store.weather.kind === 'sandstorm' ? 'rgba(217,119,6,0.25)' : 'rgba(56,189,248,0.12)';
      wEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:' + wCol + ';';
      host.appendChild(wEl);
    }
    if (store.cameraLetterbox) {
      var tB = document.createElement('div');
      tB.style.cssText = 'position:absolute;top:0;left:0;right:0;height:44px;background:#000;pointer-events:none;';
      var bB = document.createElement('div');
      bB.style.cssText = 'position:absolute;bottom:0;left:0;right:0;height:44px;background:#000;pointer-events:none;';
      host.appendChild(tB); host.appendChild(bB);
    }
    if (store.cameraFade && store.cameraFade.alpha > 0.01) {
      var fEl = document.createElement('div');
      fEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:' + (store.cameraFade.color || '#000') + ';opacity:' + store.cameraFade.alpha.toFixed(3) + ';';
      host.appendChild(fEl);
    }
    if (store.notifications.length > 0) {
      var nBox = document.createElement('div');
      nBox.style.cssText = 'position:absolute;top:52px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none;';
      store.notifications.forEach(function (n) {
        var b = document.createElement('div');
        b.style.cssText = 'background:rgba(15,23,42,0.92);color:#f8fafc;border:1px solid ' + (n.color || '#38bdf8') + ';border-radius:8px;padding:6px 14px;font:600 13px/1.3 sans-serif;';
        b.textContent = n.text;
        nBox.appendChild(b);
      });
      host.appendChild(nBox);
    }
    store.floatingNumbers.forEach(function (fn) {
      var el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:' + fn.x + 'px;top:' + fn.y + 'px;transform:translate(-50%,-50%);font:800 16px sans-serif;color:' + (fn.color || '#fde047') + ';text-shadow:0 2px 6px rgba(0,0,0,0.85);pointer-events:none;';
      el.textContent = fn.text;
      host.appendChild(el);
    });
    if (store.subtitles && store.subtitles.text) {
      var sEl = document.createElement('div');
      sEl.style.cssText = 'position:absolute;bottom:20px;left:50%;transform:translateX(-50%);background:rgba(9,9,11,0.86);color:#f8fafc;padding:8px 16px;border-radius:8px;font:600 14px sans-serif;pointer-events:none;';
      sEl.textContent = store.subtitles.text;
      host.appendChild(sEl);
    }
    if (store.dialogueState) {
      var d = store.dialogueState;
      var dBox = document.createElement('div');
      dBox.style.cssText = 'position:absolute;left:50%;bottom:24px;transform:translateX(-50%);width:min(640px,92%);background:rgba(15,23,42,0.96);border:2px solid #38bdf8;border-radius:12px;padding:14px 16px;color:#f8fafc;font-family:sans-serif;pointer-events:auto;';
      var dSpk = document.createElement('div');
      dSpk.style.cssText = 'font-size:12px;font-weight:700;color:#38bdf8;margin-bottom:4px;';
      dSpk.textContent = d.speaker;
      var dBody = document.createElement('div');
      dBody.style.cssText = 'font-size:14px;line-height:1.4;margin-bottom:10px;';
      dBody.textContent = d.fullText.slice(0, Math.floor(d.shownChars));
      dBox.appendChild(dSpk); dBox.appendChild(dBody);
      var dBtns = document.createElement('div');
      dBtns.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;';
      if (d.choices && d.choices.length > 0 && d.finished) {
        d.choices.forEach(function (ch, idx) {
          var btn = document.createElement('button');
          btn.textContent = ch;
          btn.style.cssText = 'background:#0284c7;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;';
          btn.onclick = function () { if (onDialogueChoice) onDialogueChoice(ch, idx); };
          dBtns.appendChild(btn);
        });
      } else {
        var cBtn = document.createElement('button');
        cBtn.textContent = d.finished ? 'Cerrar' : 'Saltar';
        cBtn.style.cssText = 'background:#334155;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-size:12px;cursor:pointer;';
        cBtn.onclick = function () {
          if (!d.finished) { d.shownChars = d.fullText.length; d.finished = true; }
          else { store.dialogueState = null; store.eventQueue.push({ event: 'dialogue.ended' }); }
        };
        dBtns.appendChild(cBtn);
      }
      dBox.appendChild(dBtns);
      host.appendChild(dBox);
    }
    if (store.popup) {
      var pBox = document.createElement('div');
      pBox.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);min-width:280px;max-width:460px;background:rgba(15,23,42,0.97);border:2px solid #6366f1;border-radius:14px;padding:18px;color:#f8fafc;font-family:sans-serif;pointer-events:auto;box-shadow:0 16px 40px rgba(0,0,0,0.65);';
      var pT = document.createElement('div');
      pT.style.cssText = 'font-size:16px;font-weight:700;margin-bottom:8px;color:#a5b4fc;';
      pT.textContent = store.popup.title;
      var pB = document.createElement('div');
      pB.style.cssText = 'font-size:13px;line-height:1.4;margin-bottom:14px;';
      pB.textContent = store.popup.text;
      var pOk = document.createElement('button');
      pOk.textContent = 'Aceptar';
      pOk.style.cssText = 'background:#4f46e5;color:#fff;border:none;border-radius:8px;padding:6px 16px;font-weight:600;cursor:pointer;';
      pOk.onclick = function () { store.popup = null; };
      pBox.appendChild(pT); pBox.appendChild(pB); pBox.appendChild(pOk);
      host.appendChild(pBox);
    }
    if (store.gameOutcome) {
      var oBox = document.createElement('div');
      oBox.style.cssText = 'position:absolute;top:24%;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.95);border:2px solid ' + (store.gameOutcome.result === 'win' ? '#10b981' : '#ef4444') + ';border-radius:14px;padding:20px 32px;text-align:center;color:#f8fafc;font-family:sans-serif;pointer-events:auto;';
      var oTitle = document.createElement('div');
      oTitle.style.cssText = 'font-size:24px;font-weight:800;color:' + (store.gameOutcome.result === 'win' ? '#34d399' : '#f87171') + ';';
      oTitle.textContent = store.gameOutcome.message;
      oBox.appendChild(oTitle);
      host.appendChild(oBox);
    }
  }
`;
}
