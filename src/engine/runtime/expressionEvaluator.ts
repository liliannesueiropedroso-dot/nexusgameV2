import type { ProjectVariableValue, VectorVariableValue } from '../core/types';

/**
 * Evaluador determinista y seguro de expresiones numéricas, valores y comparaciones.
 * Nunca utiliza `eval()` ni `new Function()`.
 */

export type VariableMap = Map<string, ProjectVariableValue>;

export interface ExpressionScopeOptions {
  localVars?: VariableMap;
  params?: VariableMap;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'comma' }
  | { type: 'paren'; value: '(' | ')' };

function mergeScopes(variables: VariableMap, extra?: ExpressionScopeOptions): VariableMap {
  if (!extra?.localVars && !extra?.params) return variables;
  const merged: VariableMap = new Map(variables);
  if (extra.localVars) {
    for (const [k, v] of extra.localVars.entries()) {
      merged.set(k.startsWith('$local.') ? k : `$local.${k}`, v);
    }
  }
  if (extra.params) {
    for (const [k, v] of extra.params.entries()) {
      merged.set(k.startsWith('$param.') ? k : `$param.${k}`, v);
    }
  }
  return merged;
}

function readRawIdent(ident: string, variables: VariableMap): ProjectVariableValue | undefined {
  const direct = variables.get(ident);
  if (direct !== undefined) return direct;

  // Bracket access e.g. inventario[1]
  const bracketMatch = /^([a-zA-Z0-9_.$]+)\[([^\]]+)\]$/.exec(ident);
  if (bracketMatch) {
    const base = readRawIdent(bracketMatch[1], variables);
    const keyOrIdx = bracketMatch[2].trim().replace(/^['"]|['"]$/g, '');
    if (Array.isArray(base)) {
      const idx = Number(keyOrIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < base.length) {
        return base[idx] as ProjectVariableValue;
      }
    } else if (base && typeof base === 'object') {
      const rec = base as unknown as Record<string, ProjectVariableValue>;
      if (keyOrIdx in rec) return rec[keyOrIdx];
    }
  }

  const dotIdx = ident.lastIndexOf('.');
  if (dotIdx > 0) {
    const baseKey = ident.slice(0, dotIdx);
    const prop = ident.slice(dotIdx + 1);
    const baseVal = readRawIdent(baseKey, variables);
    if (Array.isArray(baseVal) && prop === 'length') {
      return baseVal.length;
    }
    if (typeof baseVal === 'string' && prop === 'length') {
      return baseVal.length;
    }
    if (baseVal && typeof baseVal === 'object' && !Array.isArray(baseVal)) {
      const obj = baseVal as unknown as Record<string, ProjectVariableValue>;
      if (prop in obj) return obj[prop];
    }
  }
  return undefined;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i += 1;
      }
      const parsed = Number(numStr);
      if (Number.isFinite(parsed)) {
        tokens.push({ type: 'num', value: parsed });
      }
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_.$[\]]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if ('+-*/%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Carácter no permitido en expresión: "${ch}"`);
  }
  return tokens;
}

function readIdentValue(ident: string, variables: VariableMap): number {
  const raw = readRawIdent(ident, variables);
  if (raw === undefined) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (Array.isArray(raw)) return raw.length;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function evaluateNumericExpression(
  expr: string | number,
  variables: VariableMap,
  extra?: ExpressionScopeOptions
): number {
  if (typeof expr === 'number') {
    return Number.isFinite(expr) ? expr : 0;
  }
  const merged = mergeScopes(variables, extra);
  const trimmed = String(expr ?? '').trim();
  if (!trimmed) return 0;
  const directNum = Number(trimmed);
  if (Number.isFinite(directNum)) return directNum;

  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const applyMathFn = (name: string, args: number[]): number => {
    const a = args[0] ?? 0;
    const b = args[1] ?? 0;
    const c = args[2] ?? 0;
    switch (name) {
      case 'min': return Math.min(...(args.length ? args : [0]));
      case 'max': return Math.max(...(args.length ? args : [0]));
      case 'clamp': return Math.max(b, Math.min(c, a));
      case 'abs': return Math.abs(a);
      case 'round': return Math.round(a);
      case 'floor': return Math.floor(a);
      case 'ceil': return Math.ceil(a);
      case 'sqrt': return Math.sqrt(Math.max(0, a));
      case 'pow': return Math.pow(a, b);
      case 'sin': return Math.sin(a);
      case 'cos': return Math.cos(a);
      case 'tan': return Math.tan(a);
      case 'atan2': return Math.atan2(a, b);
      case 'random': return args.length >= 2 ? a + Math.random() * (b - a) : Math.random();
      case 'lerp': return a + (b - a) * c;
      case 'dist': return Math.hypot((args[2] ?? 0) - a, (args[3] ?? 0) - b);
      case 'sign': return Math.sign(a);
      case 'randInt': {
        const lo = Math.ceil(Math.min(a, b));
        const hi = Math.floor(Math.max(a, b));
        return lo + Math.floor(Math.random() * (hi - lo + 1));
      }
      case 'len':
      case 'length': return a;
      default:
        throw new Error(`Función matemática no permitida o desconocida: "${name}"`);
    }
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) return 0;
    if (tok.type === 'op' && (tok.value === '-' || tok.value === '+')) {
      consume();
      const val = parsePrimary();
      return tok.value === '-' ? -val : val;
    }
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'ident') {
      consume();
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
        consume();
        const args: number[] = [];
        while (peek() && !(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          args.push(parseAddSub());
          if (peek()?.type === 'comma') consume();
          else break;
        }
        if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') consume();
        return applyMathFn(tok.value, args);
      }
      return readIdentValue(tok.value, merged);
    }
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const inner = parseAddSub();
      const closeTok = peek();
      if (closeTok?.type === 'paren' && closeTok.value === ')') {
        consume();
      }
      return inner;
    }
    return 0;
  };

  const parseMulDiv = (): number => {
    let left = parsePrimary();
    while (true) {
      const t = peek();
      if (t?.type !== 'op' || (t.value !== '*' && t.value !== '/' && t.value !== '%')) break;
      consume();
      const op = t.value;
      const right = parsePrimary();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? 0 : left / right;
      else left = right === 0 ? 0 : left % right;
    }
    return left;
  };

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (true) {
      const t = peek();
      if (t?.type !== 'op' || (t.value !== '+' && t.value !== '-')) break;
      consume();
      const op = t.value;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const result = parseAddSub();
  return Number.isFinite(result) ? result : 0;
}

export function evaluateExpressionValue(
  raw: unknown,
  variables: VariableMap,
  extra?: ExpressionScopeOptions
): ProjectVariableValue {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
  if (Array.isArray(raw) || typeof raw === 'object') return raw as ProjectVariableValue;

  const s = String(raw).trim();
  if (!s) return '';
  if (s === 'true') return true;
  if (s === 'false') return false;

  const merged = mergeScopes(variables, extra);

  // Direct variable / property / bracket lookup
  if (/^[a-zA-Z_$][a-zA-Z0-9_.$[\]]*$/.test(s)) {
    const looked = readRawIdent(s, merged);
    if (looked !== undefined) return looked;
  }

  // len(var) helper returning string/array/table length
  const lenMatch = /^len\(([^)]+)\)$/.exec(s);
  if (lenMatch) {
    const arg = lenMatch[1].trim();
    const targetVal = readRawIdent(arg, merged);
    if (Array.isArray(targetVal) || typeof targetVal === 'string') return targetVal.length;
    if (targetVal && typeof targetVal === 'object') return Object.keys(targetVal).length;
    return 0;
  }

  // Literal quoted string
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }

  // Interpolated template `{var}` or math expression
  const n = Number(s);
  if (Number.isFinite(n)) return n;

  if (/[+\-*/%()]/.test(s) || s.includes('$local.') || s.includes('$param.')) {
    try {
      return evaluateNumericExpression(s, merged);
    } catch {
      return s;
    }
  }

  return s;
}

export function normalizeVectorValue(raw: unknown): VectorVariableValue {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    return {
      x: Number(o.x ?? 0) || 0,
      y: Number(o.y ?? 0) || 0,
      ...(o.z !== undefined ? { z: Number(o.z) || 0 } : {}),
    };
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s.startsWith('{')) {
      try {
        return normalizeVectorValue(JSON.parse(s));
      } catch {
        // fallback below
      }
    }
    const parts = s.split(',').map((p) => Number(p.trim()));
    return {
      x: Number.isFinite(parts[0]) ? parts[0] : 0,
      y: Number.isFinite(parts[1]) ? parts[1] : 0,
      ...(Number.isFinite(parts[2]) ? { z: parts[2] } : {}),
    };
  }
  return { x: 0, y: 0 };
}

export function compareValues(
  left: unknown,
  operator: '==' | '!=' | '>' | '>=' | '<' | '<=',
  right: unknown
): boolean {
  const numL = Number(left);
  const numR = Number(right);
  const bothNumeric =
    left !== '' &&
    right !== '' &&
    typeof left !== 'boolean' &&
    typeof right !== 'boolean' &&
    !Array.isArray(left) &&
    !Array.isArray(right) &&
    typeof left !== 'object' &&
    typeof right !== 'object' &&
    Number.isFinite(numL) &&
    Number.isFinite(numR);

  switch (operator) {
    case '==':
      return bothNumeric ? numL === numR : String(left) === String(right);
    case '!=':
      return bothNumeric ? numL !== numR : String(left) !== String(right);
    case '>':
      return bothNumeric ? numL > numR : String(left) > String(right);
    case '>=':
      return bothNumeric ? numL >= numR : String(left) >= String(right);
    case '<':
      return bothNumeric ? numL < numR : String(left) < String(right);
    case '<=':
      return bothNumeric ? numL <= numR : String(left) <= String(right);
  }
}
