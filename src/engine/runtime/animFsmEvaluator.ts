import type {
  AnimationStateMachineConfig,
  AnimDirection8,
  AnimDirectionalVariant,
  AnimStateNode,
  ProjectVariableValue,
} from '../core/types';
import { compareValues } from './expressionEvaluator';

export interface AnimFsmRuntimeContext {
  speed: number;
  vy: number;
  isGrounded: boolean;
  isInWater?: boolean;
  waterDepth?: number;
  animFinished?: boolean;
  animProgress?: number;
  moveX?: number;
  moveY?: number;
  lastDir8?: AnimDirection8;
  activeVariantId?: string;
  spriteFlipX?: boolean;
  heldKeys?: Set<string> | string[];
  justPressedKeys?: Set<string> | string[];
  variables?: Map<string, ProjectVariableValue>;
}

export interface AnimFsmEvalResult {
  changed: boolean;
  variantChanged?: boolean;
  stateName: string;
  clipName: string;
  assetId?: string | null;
  cols?: number;
  rows?: number;
  startFrame?: number;
  frameCount?: number;
  flipX?: boolean;
  resolvedDir?: AnimDirection8;
  activeVariantId?: string;
  timeScale: number;
  loopMode: 'LoopRepeat' | 'LoopOnce' | 'LoopPingPong';
  blendDuration: number;
  node: AnimStateNode;
}

export const DIR8_VECTORS: Record<AnimDirection8, { x: number; y: number; label: string; arrow: string }> = {
  s: { x: 0, y: 1, label: 'Abajo', arrow: '↓' },
  se: { x: 1, y: 1, label: 'Abajo-Der', arrow: '↘' },
  e: { x: 1, y: 0, label: 'Derecha', arrow: '→' },
  ne: { x: 1, y: -1, label: 'Arriba-Der', arrow: '↗' },
  n: { x: 0, y: -1, label: 'Arriba', arrow: '↑' },
  nw: { x: -1, y: -1, label: 'Arriba-Izq', arrow: '↖' },
  w: { x: -1, y: 0, label: 'Izquierda', arrow: '←' },
  sw: { x: -1, y: 1, label: 'Abajo-Izq', arrow: '↙' },
};

function hasKey(keys: Set<string> | string[] | undefined, code: string): boolean {
  if (!keys || !code) return false;
  if (keys instanceof Set) return keys.has(code);
  return keys.includes(code);
}

export function inferDirection8FromContext(ctx: AnimFsmRuntimeContext): AnimDirection8 | null {
  let dx = ctx.moveX ?? 0;
  let dy = ctx.moveY ?? 0;

  if (Math.hypot(dx, dy) < 0.05) {
    const left = hasKey(ctx.heldKeys, 'ArrowLeft') || hasKey(ctx.heldKeys, 'KeyA');
    const right = hasKey(ctx.heldKeys, 'ArrowRight') || hasKey(ctx.heldKeys, 'KeyD');
    const up = hasKey(ctx.heldKeys, 'ArrowUp') || hasKey(ctx.heldKeys, 'KeyW');
    const down = hasKey(ctx.heldKeys, 'ArrowDown') || hasKey(ctx.heldKeys, 'KeyS');
    dx = (right ? 1 : 0) - (left ? 1 : 0);
    dy = (down ? 1 : 0) - (up ? 1 : 0);
  }

  if (Math.hypot(dx, dy) < 0.05) {
    return ctx.lastDir8 ?? (ctx.spriteFlipX ? 'w' : null);
  }

  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg >= -22.5 && deg < 22.5) return 'e';
  if (deg >= 22.5 && deg < 67.5) return 'se';
  if (deg >= 67.5 && deg < 112.5) return 's';
  if (deg >= 112.5 && deg < 157.5) return 'sw';
  if (deg >= 157.5 || deg < -157.5) return 'w';
  if (deg >= -157.5 && deg < -112.5) return 'nw';
  if (deg >= -112.5 && deg < -67.5) return 'n';
  return 'ne';
}

export function resolveDirectionalVariantForNode(
  node: AnimStateNode,
  ctx: AnimFsmRuntimeContext
): {
  variant: AnimDirectionalVariant | null;
  dir8: AnimDirection8 | null;
  cols?: number;
  rows?: number;
  startFrame?: number;
  frameCount?: number;
  assetId?: string | null;
  flipX?: boolean;
  variantId?: string;
} {
  const dir8 = inferDirection8FromContext(ctx);
  const variants = node.directionalVariants ?? [];
  if (variants.length === 0) {
    return {
      variant: null,
      dir8,
      cols: node.cols,
      rows: node.rows,
      startFrame: node.startFrame,
      frameCount: node.frameCount,
      assetId: node.assetId ?? null,
    };
  }

  // 1) Coincidencia directa por tecla asignada (held o justPressed)
  for (const v of variants) {
    if (v.key && (hasKey(ctx.heldKeys, v.key) || hasKey(ctx.justPressedKeys, v.key))) {
      return {
        variant: v,
        dir8: v.direction,
        cols: v.cols ?? node.cols,
        rows: v.rows ?? node.rows,
        startFrame: v.startFrame,
        frameCount: v.frameCount,
        assetId: v.assetId ?? node.assetId ?? null,
        flipX: Boolean(v.flipX),
        variantId: v.id,
      };
    }
  }

  // 2) Coincidencia por vector de dirección
  if (dir8) {
    const mode = node.directionalMode ?? 'single';
    let targetDir: AnimDirection8 = dir8;
    if (mode === 'side_2') {
      targetDir = dir8 === 'w' || dir8 === 'nw' || dir8 === 'sw' ? 'w' : 'e';
    } else if (mode === 'topdown_4') {
      if (dir8 === 'ne' || dir8 === 'se') targetDir = 'e';
      else if (dir8 === 'nw' || dir8 === 'sw') targetDir = 'w';
    }

    const exact = variants.find((v) => v.direction === targetDir);
    if (exact) {
      return {
        variant: exact,
        dir8: targetDir,
        cols: exact.cols ?? node.cols,
        rows: exact.rows ?? node.rows,
        startFrame: exact.startFrame,
        frameCount: exact.frameCount,
        assetId: exact.assetId ?? node.assetId ?? null,
        flipX: Boolean(exact.flipX),
        variantId: exact.id,
      };
    }

    // Fallback en modo lateral 2D: si sólo está configurada la dirección opuesta, espejear con flipX
    if (mode === 'side_2' && targetDir === 'w') {
      const rightVar = variants.find((v) => v.direction === 'e');
      if (rightVar) {
        return {
          variant: rightVar,
          dir8: 'w',
          cols: rightVar.cols ?? node.cols,
          rows: rightVar.rows ?? node.rows,
          startFrame: rightVar.startFrame,
          frameCount: rightVar.frameCount,
          assetId: rightVar.assetId ?? node.assetId ?? null,
          flipX: true,
          variantId: `${rightVar.id}:flipW`,
        };
      }
    }

    // Fallback por menor distancia angular entre direcciones configuradas
    const tVec = DIR8_VECTORS[targetDir];
    let bestVar: AnimDirectionalVariant | null = null;
    let bestDot = -Infinity;
    for (const v of variants) {
      const vec = DIR8_VECTORS[v.direction];
      const dot = (vec.x * tVec.x + vec.y * tVec.y) / (Math.hypot(vec.x, vec.y) * Math.hypot(tVec.x, tVec.y));
      if (dot > bestDot) {
        bestDot = dot;
        bestVar = v;
      }
    }
    if (bestVar) {
      return {
        variant: bestVar,
        dir8: targetDir,
        cols: bestVar.cols ?? node.cols,
        rows: bestVar.rows ?? node.rows,
        startFrame: bestVar.startFrame,
        frameCount: bestVar.frameCount,
        assetId: bestVar.assetId ?? node.assetId ?? null,
        flipX: Boolean(bestVar.flipX),
        variantId: bestVar.id,
      };
    }
  }

  return {
    variant: null,
    dir8,
    cols: node.cols,
    rows: node.rows,
    startFrame: node.startFrame,
    frameCount: node.frameCount,
    assetId: node.assetId ?? null,
  };
}

function evalAtomicCondition(raw: string, ctx: AnimFsmRuntimeContext): boolean {
  const cond = raw.trim();
  if (!cond || cond === 'manual') return false;

  if (cond === 'animFinished' || cond === 'animFinished == true') {
    return Boolean(ctx.animFinished || (ctx.animProgress !== undefined && ctx.animProgress >= 0.99));
  }
  if (cond === '!animFinished' || cond === 'animFinished == false') {
    return !(ctx.animFinished || (ctx.animProgress !== undefined && ctx.animProgress >= 0.99));
  }
  if (
    cond === 'inWater' ||
    cond === 'isInWater' ||
    cond === 'swimming' ||
    cond === 'inWater == true' ||
    cond === 'isInWater == true'
  ) {
    return Boolean(ctx.isInWater);
  }
  if (
    cond === '!inWater' ||
    cond === '!isInWater' ||
    cond === '!swimming' ||
    cond === 'inWater == false' ||
    cond === 'isInWater == false'
  ) {
    return !ctx.isInWater;
  }
  if (cond.startsWith('waterDepth')) {
    const m = cond.match(/^waterDepth\s*(>=|<=|>|<|==|!=)\s*(-?\d+(?:\.\d+)?)$/);
    if (m) return compareValues(ctx.waterDepth ?? 0, m[1] as '>', Number(m[2]));
  }
  if (cond === 'falling' || cond === 'isFalling' || cond === 'isFalling == true') {
    return !ctx.isGrounded && !ctx.isInWater && ctx.vy <= 0.05;
  }
  if (cond === '!falling' || cond === 'isFalling == false') {
    return ctx.isGrounded || Boolean(ctx.isInWater) || ctx.vy > 0.05;
  }
  if (cond === '!isGrounded') {
    return !ctx.isGrounded;
  }
  if (cond === 'isGrounded') {
    return Boolean(ctx.isGrounded);
  }
  if (cond.startsWith('!keyPressed:')) {
    const code = cond.slice('!keyPressed:'.length).trim();
    return code ? !hasKey(ctx.justPressedKeys, code) : false;
  }
  if (cond.startsWith('keyPressed:')) {
    const code = cond.slice('keyPressed:'.length).trim();
    return code ? hasKey(ctx.justPressedKeys, code) : false;
  }
  if (cond.startsWith('!keyHeld:')) {
    const code = cond.slice('!keyHeld:'.length).trim();
    return code ? !hasKey(ctx.heldKeys, code) : false;
  }
  if (cond.startsWith('keyHeld:')) {
    const code = cond.slice('keyHeld:'.length).trim();
    return code ? hasKey(ctx.heldKeys, code) : false;
  }
  if (cond.startsWith('speed')) {
    const m = cond.match(/^speed\s*(>=|<=|>|<|==|!=)\s*(-?\d+(?:\.\d+)?)$/);
    if (m) return compareValues(ctx.speed, m[1] as '>', Number(m[2]));
  }
  if (cond.startsWith('vy')) {
    const m = cond.match(/^vy\s*(>=|<=|>|<|==|!=)\s*(-?\d+(?:\.\d+)?)$/);
    if (m) return compareValues(ctx.vy, m[1] as '>', Number(m[2]));
  }
  if (cond.startsWith('isGrounded')) {
    const m = cond.match(/^isGrounded\s*(==|!=)\s*(true|false)$/);
    if (m) return compareValues(String(ctx.isGrounded), m[1] as '==', m[2]);
  }
  if (cond.startsWith('inWater') || cond.startsWith('isInWater')) {
    const m = cond.match(/^(?:isInWater|inWater)\s*(==|!=)\s*(true|false)$/);
    if (m) return compareValues(String(Boolean(ctx.isInWater)), m[1] as '==', m[2]);
  }
  if (cond.startsWith('var:')) {
    const m = cond.slice(4).match(/^([a-zA-Z0-9_]+)\s*(>=|<=|>|<|==|!=)\s*(.+)$/);
    if (m) {
      return compareValues(ctx.variables?.get(m[1]) ?? 0, m[2] as '==', m[3].trim());
    }
  }
  return false;
}

export function evaluateAnimConditionExpr(
  expr: string,
  ctx: AnimFsmRuntimeContext
): boolean {
  const trimmed = expr.trim();
  if (!trimmed || trimmed === 'manual') return false;

  // Soporta OR (||) de nivel superior y AND (&&) interno
  const orGroups = trimmed.split('||');
  return orGroups.some((group) => {
    const andParts = group.split('&&');
    return andParts.length > 0 && andParts.every((part) => evalAtomicCondition(part, ctx));
  });
}

export function suggestInverseCondition(expr: string): string {
  const c = expr.trim();
  if (c === 'speed > 0.1') return 'speed <= 0.1';
  if (c === 'speed <= 0.1') return 'speed > 0.1';
  if (c === 'inWater == true' || c === 'inWater' || c === 'isInWater') return '!inWater';
  if (c === '!inWater' || c === 'inWater == false') return 'inWater == true';
  if (c === 'inWater == true && speed <= 0.15') return 'inWater == true && speed > 0.15';
  if (c === 'inWater == true && speed > 0.15') return 'inWater == true && speed <= 0.15';
  if (c === 'isGrounded == false') return 'isGrounded == true';
  if (c === 'isGrounded == true') return 'isGrounded == false';
  if (c === 'isGrounded == false && vy > 0') return 'isGrounded == false && vy <= 0';
  if (c === 'isGrounded == false && vy <= 0') return 'isGrounded == true';
  if (c === 'falling' || c === 'isFalling') return 'isGrounded == true';
  if (c === 'animFinished') return 'manual';
  if (c.startsWith('keyHeld:')) return `!${c}`;
  if (c.startsWith('!keyHeld:')) return c.slice(1);
  if (c.startsWith('keyPressed:')) return 'isGrounded == true';
  if (c === 'var:salud <= 0') return 'var:salud > 0';
  return 'manual';
}

export function isAnySwimStateNode(node: AnimStateNode): boolean {
  const label = `${node.name} ${node.clipName}`.toLowerCase();
  const cond = (node.conditionExpr ?? '').toLowerCase();
  return (
    /(swim|nadar|nado|flot|float|tread)/.test(label) ||
    cond.includes('inwater') ||
    cond.includes('swimming')
  );
}

export function isSwimIdleStateNode(node: AnimStateNode): boolean {
  if (!isAnySwimStateNode(node)) return false;
  const label = `${node.name} ${node.clipName}`.toLowerCase();
  return /(swim_?idle|swimidle|idle|reposo|quiet|flot|float|tread)/.test(label);
}

export function isSwimMoveStateNode(node: AnimStateNode): boolean {
  return isAnySwimStateNode(node) && !isSwimIdleStateNode(node);
}

export function hasWaterSwimFsmStates(fsm: AnimationStateMachineConfig | undefined | null): boolean {
  if (!fsm || !Array.isArray(fsm.states)) return false;
  return fsm.states.some((s) => isAnySwimStateNode(s));
}

function defaultGenId(prefix: string, salt: number): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 7)}_${salt}`;
}

/**
 * Asegura que una FSM tenga los estados SwimIdle (flotando en agua) y Swim (nadando),
 * conectando transiciones automáticas con Idle/Walk/Any sin duplicar nodos existentes.
 */
export function ensureWaterSwimFsmStates(
  fsm: AnimationStateMachineConfig,
  clipNames: string[] = [],
  makeId: (prefix: string) => string = (p) => defaultGenId(p, Math.floor(Math.random() * 9999))
): { config: AnimationStateMachineConfig; changed: boolean } {
  const states = [...(fsm.states ?? [])];
  const transitions = [...(fsm.transitions ?? [])];
  let changed = false;

  const findClip = (patterns: RegExp[], fallback: string): string => {
    for (const re of patterns) {
      const m = clipNames.find((c) => re.test(c.toLowerCase()));
      if (m) return m;
    }
    return fallback;
  };

  let swimIdle = states.find((s) => isSwimIdleStateNode(s));
  let swimMove = states.find((s) => isSwimMoveStateNode(s));

  if (!swimIdle) {
    const idleClip = findClip([/tread|float|swim.*idle|flot/, /idle|reposo/], clipNames[0] ?? 'swim_idle');
    swimIdle = {
      id: makeId('st'),
      name: 'SwimIdle',
      clipName: idleClip,
      timeScale: 0.85,
      loopMode: 'LoopRepeat',
      conditionExpr: 'inWater == true && speed <= 0.15',
      x: 560,
      y: 95,
    };
    states.push(swimIdle);
    changed = true;
  }

  if (!swimMove) {
    const swimClip = findClip([/swim(?!.*idle)|nadar|nado|crawl/, /walk|run/], clipNames[0] ?? 'swim');
    swimMove = {
      id: makeId('st'),
      name: 'Swim',
      clipName: swimClip,
      timeScale: 1.05,
      loopMode: 'LoopRepeat',
      conditionExpr: 'inWater == true && speed > 0.15',
      x: 560,
      y: 255,
    };
    states.push(swimMove);
    changed = true;
  }

  const pushLink = (fromStateId: string, toStateId: string, conditionExpr: string, blend = 0.2) => {
    if (!fromStateId || !toStateId || fromStateId === toStateId) return;
    const exists = transitions.some(
      (tr) => tr.fromStateId === fromStateId && tr.toStateId === toStateId && tr.conditionExpr === conditionExpr
    );
    if (!exists) {
      transitions.push({
        id: makeId('tr'),
        fromStateId,
        toStateId,
        conditionExpr,
        blendDuration: blend,
      });
      changed = true;
    }
  };

  const idleNode =
    states.find((s) => s.id === fsm.initialStateId && !isAnySwimStateNode(s)) ??
    states.find((s) => !isAnySwimStateNode(s) && /\b(idle|reposo|quieto|stand)\b/i.test(`${s.name} ${s.clipName}`)) ??
    states.find((s) => !isAnySwimStateNode(s));
  const walkNode = states.find(
    (s) => !isAnySwimStateNode(s) && /\b(walk|caminar|camina|andar|move)\b/i.test(`${s.name} ${s.clipName}`)
  );

  pushLink('*', swimIdle.id, 'inWater == true && speed <= 0.15', 0.22);
  pushLink('*', swimMove.id, 'inWater == true && speed > 0.15', 0.2);
  pushLink(swimIdle.id, swimMove.id, 'inWater == true && speed > 0.15', 0.18);
  pushLink(swimMove.id, swimIdle.id, 'inWater == true && speed <= 0.15', 0.18);

  if (idleNode) {
    pushLink(swimIdle.id, idleNode.id, '!inWater', 0.2);
    if (!walkNode) {
      pushLink(swimMove.id, idleNode.id, '!inWater', 0.2);
    }
  }
  if (walkNode) {
    pushLink(swimMove.id, walkNode.id, '!inWater && speed > 0.15', 0.2);
    if (idleNode) {
      pushLink(swimMove.id, idleNode.id, '!inWater && speed <= 0.15', 0.2);
    }
  }

  return {
    config: {
      ...fsm,
      initialStateId: fsm.initialStateId || states[0]?.id || '',
      states,
      transitions,
    },
    changed,
  };
}

function isTerminalStateNode(node: AnimStateNode): boolean {
  const label = `${node.name} ${node.clipName}`.toLowerCase();
  const cond = (node.conditionExpr ?? '').toLowerCase();
  return (
    cond.includes('var:') ||
    cond.includes('death') ||
    label.includes('death') ||
    label.includes('morir') ||
    label.includes('dead')
  );
}

function isLocomotionBaseNode(node: AnimStateNode, initialStateId: string): boolean {
  if (node.id === initialStateId) return true;
  if (isAnySwimStateNode(node)) return true;
  const label = `${node.name} ${node.clipName}`.toLowerCase();
  return /(idle|reposo|quiet|stand|walk|camin|andar|run|corr|sprint|move|mover)/.test(label);
}

function nodeTriggerMatches(node: AnimStateNode, ctx: AnimFsmRuntimeContext): boolean {
  const key = (node.triggerKey ?? '').trim();
  const cond = (node.conditionExpr ?? '').trim();
  const hasCond = cond.length > 0 && cond !== 'manual';
  if (!key && !hasCond) return false;

  if (key) {
    const mode = node.triggerKeyMode ?? 'pressed';
    const keyMatched =
      mode === 'held'
        ? hasKey(ctx.heldKeys, key)
        : hasKey(ctx.justPressedKeys, key);
    if (!keyMatched) return false;
  }

  if (hasCond && !evaluateAnimConditionExpr(cond, ctx)) {
    return false;
  }

  return true;
}

function resolveSmartLocomotionTarget(
  fsm: AnimationStateMachineConfig,
  curNode: AnimStateNode,
  ctx: AnimFsmRuntimeContext
): AnimStateNode | null {
  const states = fsm.states.filter((s) => s.id !== curNode.id && !isAnySwimStateNode(s));
  if (states.length === 0) return null;

  const findByPattern = (re: RegExp) =>
    states.find((s) => re.test(`${s.name} ${s.clipName}`.toLowerCase()));

  const idleNode =
    findByPattern(/\b(idle|reposo|quieto|quieta|stand|espera)\b/) ??
    states.find((s) => s.id === fsm.initialStateId) ??
    states[0];
  const walkNode = findByPattern(/\b(walk|caminar|camina|andar|anda|trotar|move|mover)\b/);
  const runNode = findByPattern(/\b(run|correr|corre|sprint|dash_move)\b/);

  // Comprobar si hay condición explícita de Run en sus transiciones o en la tarjeta
  let runRuleMatched = false;
  if (runNode) {
    if (runNode.triggerKey) {
      const mode = runNode.triggerKeyMode ?? 'held';
      runRuleMatched = mode === 'held' ? hasKey(ctx.heldKeys, runNode.triggerKey) : hasKey(ctx.justPressedKeys, runNode.triggerKey);
    }
    if (!runRuleMatched && runNode.conditionExpr && runNode.conditionExpr !== 'manual') {
      runRuleMatched = evaluateAnimConditionExpr(runNode.conditionExpr, ctx);
    }
    if (!runRuleMatched) {
      const runTrs = (fsm.transitions ?? []).filter(
        (tr) => tr.toStateId === runNode.id && tr.conditionExpr && tr.conditionExpr !== 'manual'
      );
      runRuleMatched = runTrs.some((tr) => evaluateAnimConditionExpr(tr.conditionExpr, ctx));
    }
  }

  const sprintKeyHeld = hasKey(ctx.heldKeys, 'ShiftLeft') || hasKey(ctx.heldKeys, 'ShiftRight');
  const isMoving = ctx.speed > 0.1;

  if (!isMoving) {
    return idleNode ?? null;
  }

  if (runNode && (runRuleMatched || sprintKeyHeld || ctx.speed > 5.5 || !walkNode)) {
    return runNode;
  }

  if (walkNode) {
    return walkNode;
  }

  return runNode ?? idleNode ?? null;
}

function shouldNodeAutoReturn(node: AnimStateNode, ctx: AnimFsmRuntimeContext): boolean {
  const mode = node.returnMode ?? 'none';
  if (mode === 'none') return false;

  // Evitar auto-retorno en el mismo frame exacto en que la tecla activadora acaba de presionarse
  const trigKey = (node.triggerKey ?? '').trim();
  if (trigKey && (node.triggerKeyMode ?? 'pressed') !== 'held' && hasKey(ctx.justPressedKeys, trigKey)) {
    return false;
  }

  let on = node.returnOn ?? 'auto';
  if (on === 'auto') {
    if (trigKey && node.triggerKeyMode === 'held') {
      on = 'keyReleased';
    } else if (/jump|salt|fall|caer|aire|air/.test(`${node.name} ${node.clipName}`.toLowerCase())) {
      on = 'grounded';
    } else if (node.loopMode === 'LoopOnce') {
      on = 'animFinished';
    } else if (trigKey) {
      on = 'animFinished';
    } else {
      return false;
    }
  }

  if (on === 'grounded') {
    return Boolean((ctx.isGrounded || ctx.isInWater) && ctx.vy <= 0.15);
  }
  if (on === 'animFinished') {
    return Boolean(ctx.animFinished || (ctx.animProgress !== undefined && ctx.animProgress >= 0.99));
  }
  if (on === 'keyReleased') {
    return trigKey ? !hasKey(ctx.heldKeys, trigKey) : false;
  }
  return false;
}

function isLandAirTransitionWhileSwimming(expr: string, targetNode?: AnimStateNode): boolean {
  const low = expr.toLowerCase();
  const targetLow = targetNode ? `${targetNode.name} ${targetNode.clipName}`.toLowerCase() : '';
  if (low.includes('water') || low.includes('swim') || /(swim|nadar|flot)/.test(targetLow)) {
    return false;
  }
  return (
    low.includes('isgrounded == false') ||
    low.includes('falling') ||
    low.includes('isfalling') ||
    /jump|salt|fall|caer/.test(targetLow)
  );
}

export function stepAnimationFSM(
  fsm: AnimationStateMachineConfig,
  currentAnimState: string,
  ctx: AnimFsmRuntimeContext
): AnimFsmEvalResult | null {
  if (!fsm || !Array.isArray(fsm.states) || fsm.states.length === 0) return null;

  const findTarget = (id: string) => fsm.states.find((s) => s.id === id);
  const safeClip = (node: AnimStateNode) => (node.clipName || node.name || 'idle').trim();

  const buildResult = (
    node: AnimStateNode,
    changed: boolean,
    blendDuration: number
  ): AnimFsmEvalResult => {
    const dir = resolveDirectionalVariantForNode(node, ctx);
    const variantChanged = Boolean(dir.variantId && dir.variantId !== ctx.activeVariantId);
    return {
      changed,
      variantChanged,
      stateName: node.name,
      clipName: safeClip(node),
      assetId: dir.assetId ?? node.assetId ?? null,
      cols: dir.cols,
      rows: dir.rows,
      startFrame: dir.startFrame,
      frameCount: dir.frameCount,
      flipX: dir.flipX,
      resolvedDir: dir.dir8 ?? undefined,
      activeVariantId: dir.variantId,
      timeScale: Math.max(0.1, node.timeScale || 1),
      loopMode: node.loopMode ?? 'LoopRepeat',
      blendDuration: Math.max(0.05, blendDuration),
      node,
    };
  };

  let curNode = fsm.states.find(
    (s) => s.name === currentAnimState || s.id === currentAnimState
  );
  if (!curNode) {
    curNode = fsm.states.find((s) => s.id === fsm.initialStateId) ?? fsm.states[0];
    return buildResult(curNode, true, 0.15);
  }

  const makeTransitionResult = (nextNode: AnimStateNode, blendDuration = 0.18): AnimFsmEvalResult =>
    buildResult(nextNode, true, blendDuration);

  const transitions = Array.isArray(fsm.transitions) ? fsm.transitions : [];
  const currentlyTerminal = isTerminalStateNode(curNode);

  // 1) Prioridad máxima: reglas terminales Any State (*) con variable/salud (ej. Morir) o tarjetas terminales fromAnyState
  const wildcardTerminal = transitions.filter(
    (tr) =>
      tr.fromStateId === '*' &&
      tr.toStateId !== curNode!.id &&
      (tr.conditionExpr.includes('var:') || tr.conditionExpr.toLowerCase().includes('death'))
  );
  for (const tr of wildcardTerminal) {
    if (!evaluateAnimConditionExpr(tr.conditionExpr, ctx)) continue;
    const nextNode = findTarget(tr.toStateId);
    if (nextNode && nextNode.id !== curNode.id) {
      return makeTransitionResult(nextNode, tr.blendDuration ?? 0.2);
    }
  }
  for (const node of fsm.states) {
    if (node.id === curNode.id || !node.fromAnyState || !isTerminalStateNode(node)) continue;
    if (nodeTriggerMatches(node, ctx)) {
      return makeTransitionResult(node, 0.15);
    }
  }

  // 2) Tarjetas con activación directa "Desde cualquier estado (Any State)" (salvo si el personaje ya está muerto)
  if (!currentlyTerminal) {
    for (const node of fsm.states) {
      if (node.id === curNode.id || !node.fromAnyState || isTerminalStateNode(node)) continue;
      if (ctx.isInWater && isLandAirTransitionWhileSwimming(node.conditionExpr ?? '', node)) continue;
      if (nodeTriggerMatches(node, ctx)) {
        return makeTransitionResult(node, 0.12);
      }
    }
  }

  // 2.5) Integración inteligente Agua <-> FSM:
  // Si el personaje está dentro del agua, transiciona a SwimIdle (flotando) / Swim (nadando),
  // o evita quedarse atascado reproduciendo Walk cuando se detiene en el agua.
  if (!currentlyTerminal && ctx.isInWater) {
    const swimIdleNode = fsm.states.find((s) => isSwimIdleStateNode(s));
    const swimMoveNode = fsm.states.find((s) => isSwimMoveStateNode(s));
    const desiredSwim =
      ctx.speed > 0.15 ? swimMoveNode ?? swimIdleNode : swimIdleNode ?? swimMoveNode;

    if (desiredSwim && desiredSwim.id !== curNode.id) {
      const curIsWaterOrLocomotion =
        isAnySwimStateNode(curNode) ||
        isLocomotionBaseNode(curNode, fsm.initialStateId) ||
        /jump|salt|fall|caer/.test(`${curNode.name} ${curNode.clipName}`.toLowerCase());
      if (curIsWaterOrLocomotion) {
        return makeTransitionResult(desiredSwim, 0.18);
      }
    } else if (!swimIdleNode && !swimMoveNode) {
      // Sin estados de natación configurados: evitar que quede atascado en "Walk" al flotar quieto
      const isCurrentlyWalkOrAir = /(walk|camin|andar|run|corr|jump|salt|fall|caer)/i.test(
        `${curNode.name} ${curNode.clipName}`
      );
      if (isCurrentlyWalkOrAir && ctx.speed <= 0.18) {
        const idleFallback =
          fsm.states.find((s) => /\b(idle|reposo|quieto|quieta|stand)\b/i.test(`${s.name} ${s.clipName}`)) ??
          findTarget(fsm.initialStateId);
        if (idleFallback && idleFallback.id !== curNode.id) {
          return makeTransitionResult(idleFallback, 0.18);
        }
      }
    }
  } else if (!currentlyTerminal && !ctx.isInWater && isAnySwimStateNode(curNode)) {
    // Salió del agua desde un estado de natación -> regresar limpiamente a Idle / Walk / Run
    const directOut = transitions.filter(
      (tr) => tr.fromStateId === curNode!.id && tr.toStateId !== curNode!.id
    );
    for (const tr of directOut) {
      if (!evaluateAnimConditionExpr(tr.conditionExpr, ctx)) continue;
      const nextNode = findTarget(tr.toStateId);
      if (nextNode && nextNode.id !== curNode.id) {
        return makeTransitionResult(nextNode, tr.blendDuration ?? 0.2);
      }
    }
    const smartLand = resolveSmartLocomotionTarget(fsm, curNode, ctx);
    if (smartLand && smartLand.id !== curNode.id) {
      return makeTransitionResult(smartLand, 0.2);
    }
  }

  // 3) Transiciones específicas que salen del estado actual (flechas conectadas)
  const directOutgoing = transitions.filter(
    (tr) => tr.fromStateId === curNode!.id && tr.toStateId !== curNode!.id
  );
  for (const tr of directOutgoing) {
    const nextNode = findTarget(tr.toStateId);
    if (ctx.isInWater && isLandAirTransitionWhileSwimming(tr.conditionExpr, nextNode)) continue;
    if (!evaluateAnimConditionExpr(tr.conditionExpr, ctx)) continue;
    if (nextNode && nextNode.id !== curNode.id) {
      return makeTransitionResult(nextNode, tr.blendDuration ?? 0.22);
    }
  }

  // 4) Tarjetas con tecla/condición propia sin flechas conectadas desde estados base (Idle / Walk / Run / Swim)
  if (!currentlyTerminal && isLocomotionBaseNode(curNode, fsm.initialStateId)) {
    for (const node of fsm.states) {
      if (node.id === curNode.id || node.fromAnyState) continue;
      if (ctx.isInWater && isLandAirTransitionWhileSwimming(node.conditionExpr ?? '', node)) continue;
      if (nodeTriggerMatches(node, ctx)) {
        return makeTransitionResult(node, 0.12);
      }
    }
  }

  // 5) Resto de transiciones Any State (*) generales por flecha
  const wildcardGeneral = transitions.filter(
    (tr) =>
      tr.fromStateId === '*' &&
      tr.toStateId !== curNode!.id &&
      !wildcardTerminal.includes(tr)
  );
  for (const tr of wildcardGeneral) {
    const nextNode = findTarget(tr.toStateId);
    if (ctx.isInWater && isLandAirTransitionWhileSwimming(tr.conditionExpr, nextNode)) continue;
    if (!evaluateAnimConditionExpr(tr.conditionExpr, ctx)) continue;
    if (nextNode && nextNode.id !== curNode.id) {
      return makeTransitionResult(nextNode, tr.blendDuration ?? 0.2);
    }
  }

  // 6) Retorno inteligente configurado directamente en la tarjeta (ej. Saltar -> aterrizando en Run / Walk / Idle)
  if (shouldNodeAutoReturn(curNode, ctx)) {
    let returnTarget: AnimStateNode | null = null;
    if (curNode.returnMode === 'state' && curNode.returnStateId) {
      returnTarget = findTarget(curNode.returnStateId) ?? null;
    } else if (curNode.returnMode === 'idle') {
      returnTarget =
        fsm.states.find((s) => /\b(idle|reposo|quieto|quieta|stand)\b/i.test(`${s.name} ${s.clipName}`)) ??
        findTarget(fsm.initialStateId) ??
        fsm.states[0] ??
        null;
    } else if (curNode.returnMode === 'smart_locomotion') {
      returnTarget = resolveSmartLocomotionTarget(fsm, curNode, ctx);
    }
    if (returnTarget && returnTarget.id !== curNode.id) {
      return makeTransitionResult(returnTarget, 0.15);
    }
  }

  return buildResult(curNode, false, 0.25);
}
