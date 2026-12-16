import type { ForgePortDef } from '../../forge/model/forgeTypes';
import {
  extractScriptParamsSchema,
  sanitizeWidgetHtml,
  scanScriptSecurity,
  validateScriptSyntax,
} from './scriptRuntime';

export type OfflineCodeLanguage = 'js' | 'html' | 'css';
export type OfflineCodeScope = 'script' | 'custom_card' | 'interface';
export type OfflineCodeIssueSeverity = 'error' | 'warning' | 'tip';

export interface OfflineSuggestedParam {
  key: string;
  label: string;
  type: 'number' | 'boolean' | 'string';
  defaultValue: string | number | boolean;
}

export interface OfflineCodeDiagnostic {
  id: string;
  severity: OfflineCodeIssueSeverity;
  line: number;
  title: string;
  explanation: string;
  fixLabel?: string;
  patchCode?: (source: string) => string;
  suggestedParam?: OfflineSuggestedParam;
}

export interface OfflineCodeAnalysisContext {
  language: OfflineCodeLanguage;
  scope?: OfflineCodeScope;
  securityMode?: 'safe_sandbox' | 'trusted_js';
  declaredPorts?: ForgePortDef[];
  declaredParams?: Array<{ key: string }>;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function findLineNumberAtIndex(source: string, index: number): number {
  let line = 1;
  const limit = Math.max(0, Math.min(source.length, index));
  for (let i = 0; i < limit; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

interface BraceBalanceResult {
  unclosed: Array<{ ch: '{' | '(' | '['; line: number }>;
  unexpected: Array<{ ch: '}' | ')' | ']'; line: number }>;
}

function scanDelimiterBalance(source: string): BraceBalanceResult {
  const stack: Array<{ ch: '{' | '(' | '['; line: number }> = [];
  const unexpected: Array<{ ch: '}' | ')' | ']'; line: number }> = [];
  const matchMap: Record<'{' | '(' | '[', '}' | ')' | ']'> = {
    '{': '}',
    '(': ')',
    '[': ']',
  };
  const openForClose: Record<'}' | ')' | ']', '{' | '(' | '['> = {
    '}': '{',
    ')': '(',
    ']': '[',
  };

  let line = 1;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] ?? '';

    if (ch === '\n') {
      line++;
      inLineComment = false;
      continue;
    }

    if (inLineComment) continue;
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (inSingle) {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') {
        i++;
      } else if (ch === '`') {
        inTemplate = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === '{' || ch === '(' || ch === '[') {
      stack.push({ ch, line });
    } else if (ch === '}' || ch === ')' || ch === ']') {
      const top = stack[stack.length - 1];
      if (top && matchMap[top.ch] === ch) {
        stack.pop();
      } else if (stack.some((item) => item.ch === openForClose[ch])) {
        while (stack.length > 0 && stack[stack.length - 1].ch !== openForClose[ch]) {
          stack.pop();
        }
        stack.pop();
      } else {
        unexpected.push({ ch, line });
      }
    }
  }

  return { unclosed: stack, unexpected };
}

function analyzeJsOffline(
  code: string,
  context: OfflineCodeAnalysisContext
): OfflineCodeDiagnostic[] {
  const diags: OfflineCodeDiagnostic[] = [];
  const scope = context.scope ?? 'script';
  const securityMode = context.securityMode ?? 'safe_sandbox';

  // 1. Typo de palabra clave: functoin / funtion / funciton -> function
  const fnTypoMatch = code.match(/\b(functoin|funtion|funciton)\b/);
  if (fnTypoMatch && fnTypoMatch.index !== undefined) {
    diags.push({
      id: 'js-typo-function',
      severity: 'error',
      line: findLineNumberAtIndex(code, fnTypoMatch.index),
      title: `Error tipográfico "${fnTypoMatch[1]}"`,
      explanation: `Se escribió "${fnTypoMatch[1]}" en lugar de "function".`,
      fixLabel: 'Corregir a "function"',
      patchCode: (src) => src.replace(/\b(functoin|funtion|funciton)\b/g, 'function'),
    });
  }

  // 2. Balance de llaves / paréntesis / corchetes
  const balance = scanDelimiterBalance(code);
  if (balance.unclosed.length > 0) {
    const first = balance.unclosed[balance.unclosed.length - 1];
    const closers = [...balance.unclosed]
      .reverse()
      .map((u) => (u.ch === '{' ? '}' : u.ch === '(' ? ')' : ']'))
      .join('');
    diags.push({
      id: 'js-unclosed-delimiters',
      severity: 'error',
      line: first.line,
      title: `Falta cerrar "${first.ch}" (abierto en línea ${first.line})`,
      explanation: `Hay ${balance.unclosed.length} símbolo(s) de apertura sin cerrar.`,
      fixLabel: `Cerrar con "${closers}" al final`,
      patchCode: (src) => {
        const closingSeq = [...scanDelimiterBalance(src).unclosed]
          .reverse()
          .map((u) => (u.ch === '{' ? '\n}' : u.ch === '(' ? ')' : ']'))
          .join('');
        return src.trimEnd() + closingSeq + '\n';
      },
    });
  } else if (balance.unexpected.length > 0) {
    const first = balance.unexpected[0];
    diags.push({
      id: 'js-extra-closing',
      severity: 'error',
      line: first.line,
      title: `Sobra un cierre "${first.ch}" en línea ${first.line}`,
      explanation: `Hay un carácter de cierre "${first.ch}" sin su apertura correspondiente.`,
    });
  }

  // 3. Asignación accidental dentro de if (...)
  const ifAssignRe = /\bif\s*\(\s*([a-zA-Z_$][a-zA-Z0-9_$.]*)\s*=\s*([^=][^)]*)\)/g;
  const ifAssignMatch = ifAssignRe.exec(code);
  if (ifAssignMatch && ifAssignMatch.index !== undefined) {
    diags.push({
      id: 'js-if-single-equals',
      severity: 'warning',
      line: findLineNumberAtIndex(code, ifAssignMatch.index),
      title: 'Asignación "=" dentro de un if (...)',
      explanation: `Dentro de "if (${ifAssignMatch[1]} = ...)" estás asignando en vez de comparar con "===".`,
      fixLabel: 'Cambiar "=" por "==="',
      patchCode: (src) =>
        src.replace(/\bif\s*\(\s*([a-zA-Z_$][a-zA-Z0-9_$.]*)\s*=\s*([^=][^)]*)\)/g, 'if ($1 === $2)'),
    });
  }

  // 4. Sintaxis general de JS (si persiste algún error tras los chequeos anteriores)
  const syntax = validateScriptSyntax(code);
  if (!syntax.valid && balance.unclosed.length === 0 && !fnTypoMatch) {
    diags.push({
      id: 'js-syntax-error',
      severity: 'error',
      line: 1,
      title: 'Error de sintaxis JavaScript',
      explanation: syntax.error ?? 'Revisa paréntesis, comillas o comas en el código.',
    });
  }

  // 5. Firmas incompletas de hooks de ciclo de vida NEXUS
  if (scope !== 'interface') {
    const onUpdateRe = /(?:function\s+)?onUpdate\s*\(([^)]*)\)/;
    const mUpdate = onUpdateRe.exec(code);
    if (mUpdate && mUpdate.index !== undefined) {
      const args = mUpdate[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (args.length < 3 || args[0] === 'dt') {
        diags.push({
          id: 'js-hook-onupdate-sig',
          severity: 'warning',
          line: findLineNumberAtIndex(code, mUpdate.index),
          title: 'Firma incompleta en onUpdate(...)',
          explanation:
            args[0] === 'dt'
              ? 'El primer parámetro de onUpdate es "self", el segundo "dt" y el tercero "nexus". Si pones onUpdate(dt), dt recibirá al objeto.'
              : 'La firma estándar es onUpdate(self, dt, nexus) para acceder al objeto, delta-time y API de NEXUS.',
          fixLabel: 'Completar a onUpdate(self, dt, nexus)',
          patchCode: (src) =>
            src.replace(/(\bfunction\s+)?onUpdate\s*\([^)]*\)/, (_all, fnKw) =>
              `${fnKw ?? ''}onUpdate(self, dt, nexus)`
            ),
        });
      }
    }

    const onStartRe = /(?:function\s+)?onStart\s*\(([^)]*)\)/;
    const mStart = onStartRe.exec(code);
    if (mStart && mStart.index !== undefined) {
      const args = mStart[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (args.length < 2) {
        diags.push({
          id: 'js-hook-onstart-sig',
          severity: 'tip',
          line: findLineNumberAtIndex(code, mStart.index),
          title: 'Firma recomendada en onStart(...)',
          explanation: 'Usa onStart(self, nexus) para disponer tanto de "self" como de "nexus".',
          fixLabel: 'Completar a onStart(self, nexus)',
          patchCode: (src) =>
            src.replace(/(\bfunction\s+)?onStart\s*\([^)]*\)/, (_all, fnKw) =>
              `${fnKw ?? ''}onStart(self, nexus)`
            ),
        });
      }
    }

    const wrongCollisionRe = /(\bfunction\s+)?onCollision\s*\(([^)]*)\)/;
    const mWrongCol = wrongCollisionRe.exec(code);
    if (mWrongCol && mWrongCol.index !== undefined) {
      diags.push({
        id: 'js-hook-collision-name',
        severity: 'error',
        line: findLineNumberAtIndex(code, mWrongCol.index),
        title: 'El hook de colisión en NEXUS es onCollisionEnter',
        explanation: 'El motor invoca "onCollisionEnter(self, other, nexus)", no "onCollision".',
        fixLabel: 'Renombrar a onCollisionEnter(self, other, nexus)',
        patchCode: (src) =>
          src.replace(/(\bfunction\s+)?onCollision\s*\([^)]*\)/, (_all, fnKw) =>
            `${fnKw ?? ''}onCollisionEnter(self, other, nexus)`
          ),
      });
    } else {
      const onColRe = /(\bfunction\s+)?onCollisionEnter\s*\(([^)]*)\)/;
      const mCol = onColRe.exec(code);
      if (mCol && mCol.index !== undefined) {
        const args = mCol[2]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (args.length < 3) {
          diags.push({
            id: 'js-hook-oncollision-sig',
            severity: 'warning',
            line: findLineNumberAtIndex(code, mCol.index),
            title: 'Firma incompleta en onCollisionEnter(...)',
            explanation: 'El orden de argumentos en NEXUS es onCollisionEnter(self, other, nexus).',
            fixLabel: 'Completar a onCollisionEnter(self, other, nexus)',
            patchCode: (src) =>
              src.replace(/(\bfunction\s+)?onCollisionEnter\s*\([^)]*\)/, (_all, fnKw) =>
                `${fnKw ?? ''}onCollisionEnter(self, other, nexus)`
              ),
          });
        }
      }
    }
  }

  // 6. Alias o métodos incorrectos de la API NEXUS
  const apiCorrections: Array<{
    id: string;
    pattern: RegExp;
    wrong: string;
    right: string;
    label: string;
  }> = [
    {
      id: 'api-getVar',
      pattern: /\bnexus\.getVar\s*\(/,
      wrong: 'nexus.getVar(',
      right: 'nexus.vars.get(',
      label: 'nexus.vars.get(',
    },
    {
      id: 'api-setVar',
      pattern: /\bnexus\.setVar\s*\(/,
      wrong: 'nexus.setVar(',
      right: 'nexus.vars.set(',
      label: 'nexus.vars.set(',
    },
    {
      id: 'api-addVar',
      pattern: /\bnexus\.addVar\s*\(/,
      wrong: 'nexus.addVar(',
      right: 'nexus.vars.add(',
      label: 'nexus.vars.add(',
    },
    {
      id: 'api-getKey',
      pattern: /\bnexus\.input\.getKey\s*\(/,
      wrong: 'nexus.input.getKey(',
      right: 'nexus.input.isHeld(',
      label: 'nexus.input.isHeld(',
    },
    {
      id: 'api-anim-setState',
      pattern: /\bself\.anim\.setState\s*\(/,
      wrong: 'self.anim.setState(',
      right: 'self.setAnimState(',
      label: 'self.setAnimState(',
    },
    {
      id: 'api-anim-play',
      pattern: /\bself\.anim\.play\s*\(/,
      wrong: 'self.anim.play(',
      right: 'self.playAnim(',
      label: 'self.playAnim(',
    },
    {
      id: 'api-playAudio',
      pattern: /\bnexus\.playAudio\s*\(/,
      wrong: 'nexus.playAudio(',
      right: 'nexus.audio.playSfx(',
      label: 'nexus.audio.playSfx(',
    },
  ];

  for (const corr of apiCorrections) {
    const match = corr.pattern.exec(code);
    if (match && match.index !== undefined) {
      diags.push({
        id: corr.id,
        severity: 'error',
        line: findLineNumberAtIndex(code, match.index),
        title: `Método NEXUS incorrecto "${corr.wrong}"`,
        explanation: `En el runtime de NEXUS se debe usar "${corr.label}".`,
        fixLabel: `Cambiar a ${corr.label}`,
        patchCode: (src) => src.replace(new RegExp(corr.pattern.source, 'g'), corr.right),
      });
    }
  }

  // 7. Modo Sandbox Seguro: globales prohibidos + reparaciones concretas
  if (securityMode === 'safe_sandbox' && scope !== 'interface') {
    const localGetMatch = /\blocalStorage\.getItem\s*\(/.exec(code);
    if (localGetMatch && localGetMatch.index !== undefined) {
      diags.push({
        id: 'sec-localstorage-get',
        severity: 'error',
        line: findLineNumberAtIndex(code, localGetMatch.index),
        title: 'localStorage está bloqueado en Sandbox Seguro',
        explanation: 'Usa nexus.vars.get(...) para leer estado persistente dentro del sandbox.',
        fixLabel: 'Reemplazar con nexus.vars.get(',
        patchCode: (src) => src.replace(/\blocalStorage\.getItem\s*\(/g, 'nexus.vars.get('),
      });
    }

    const localSetMatch = /\blocalStorage\.setItem\s*\(/.exec(code);
    if (localSetMatch && localSetMatch.index !== undefined) {
      diags.push({
        id: 'sec-localstorage-set',
        severity: 'error',
        line: findLineNumberAtIndex(code, localSetMatch.index),
        title: 'localStorage.setItem está bloqueado en Sandbox Seguro',
        explanation: 'Usa nexus.vars.set(...) para guardar valores dentro del juego.',
        fixLabel: 'Reemplazar con nexus.vars.set(',
        patchCode: (src) => src.replace(/\blocalStorage\.setItem\s*\(/g, 'nexus.vars.set('),
      });
    }

    const alertMatch = /\b(?:window\.)?alert\s*\(/.exec(code);
    if (alertMatch && alertMatch.index !== undefined) {
      diags.push({
        id: 'sec-alert',
        severity: 'warning',
        line: findLineNumberAtIndex(code, alertMatch.index),
        title: 'alert() bloqueado / interrumpe el juego',
        explanation: 'En NEXUS y HTML5 exportado se deben mostrar avisos con nexus.ui.showToast(...).',
        fixLabel: 'Reemplazar por nexus.ui.showToast(',
        patchCode: (src) => src.replace(/\b(?:window\.)?alert\s*\(/g, 'nexus.ui.showToast('),
      });
    }

    const sec = scanScriptSecurity(code);
    const remainingBlocked = sec.blockedIdentifiers.filter(
      (id) =>
        !(id === 'localStorage' && (localGetMatch || localSetMatch)) &&
        !(id === 'window' && /\bwindow\.alert\s*\(/.test(code) && !/\bwindow\.(?!alert)/.test(code))
    );
    if (remainingBlocked.length > 0) {
      diags.push({
        id: 'sec-sandbox-blocked',
        severity: 'error',
        line: 1,
        title: `Bloqueado en Sandbox Seguro: ${remainingBlocked.join(', ')}`,
        explanation:
          'Usa nexus.vars, nexus.ui.updateWidget / showToast o cambia el selector de seguridad a "JS Confiable" si realmente necesitas DOM externo.',
      });
    }
  }

  // 8. Guardas de nulidad en búsquedas de escena y puertos conectados
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i];
    const lookupMatch = lineText.match(
      /^\s*(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*nexus\.(?:findByName|findById|getLinkedObject)\s*\(/
    );
    const tagFirstMatch = lineText.match(
      /^\s*(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*nexus\.findByTag\s*\([^)]*\)\s*\[\s*0\s*\]/
    );
    const ident = lookupMatch?.[1] ?? tagFirstMatch?.[1];
    if (!ident) continue;

    const nextLines = lines.slice(i + 1, i + 4).join('\n');
    const hasGuard =
      new RegExp(`if\\s*\\(\\s*!\\s*${ident}\\b`).test(nextLines) ||
      new RegExp(`if\\s*\\(\\s*${ident}\\b`).test(nextLines) ||
      new RegExp(`${ident}\\?\\.`).test(nextLines);
    if (!hasGuard) {
      const targetLineIdx = i;
      const targetIdent = ident;
      const indent = (lineText.match(/^(\s*)/)?.[1] ?? '');
      diags.push({
        id: `js-null-guard-${targetIdent}-${i + 1}`,
        severity: 'warning',
        line: i + 1,
        title: `"${targetIdent}" podría ser null en tiempo de ejecución`,
        explanation: `Si el objeto no existe o el puerto aún no está conectado, acceder a "${targetIdent}.x" lanzará TypeError.`,
        fixLabel: `Añadir guarda "if (!${targetIdent}) return;"`,
        patchCode: (src) => {
          const splitLines = src.split('\n');
          if (!splitLines[targetLineIdx]) return src;
          splitLines.splice(targetLineIdx + 1, 0, `${indent}if (!${targetIdent}) return;`);
          return splitLines.join('\n');
        },
      });
    }
  }

  // 9. Protección de división por cero en distancias (dx / dist)
  const divDistMatch = code.match(/\/\s*(dist|distance|len|length|mag)\b/);
  if (
    divDistMatch &&
    divDistMatch.index !== undefined &&
    !/Math\.max\s*\([^)]*,\s*(dist|distance|len|length|mag)\b/.test(code) &&
    !/if\s*\(\s*(dist|distance|len|length|mag)\s*[><]=?/.test(code)
  ) {
    const varName = divDistMatch[1];
    diags.push({
      id: 'js-div-zero-guard',
      severity: 'tip',
      line: findLineNumberAtIndex(code, divDistMatch.index),
      title: `Posible división por cero con "${varName}"`,
      explanation: `Si ${varName} vale 0 al coincidir posiciones, dividir entre ${varName} produce NaN.`,
      fixLabel: `Proteger con Math.max(0.0001, ${varName})`,
      patchCode: (src) =>
        src.replace(
          new RegExp(`/\\s*${varName}\\b`, 'g'),
          `/ Math.max(0.0001, ${varName})`
        ),
    });
  }

  // 10. Validación de puertos declarados en nexus.getLinkedObject(self, 'puerto')
  if (context.declaredPorts && context.declaredPorts.length > 0) {
    const portIds = new Set(context.declaredPorts.map((p) => p.id));
    const linkCallRe = /nexus\.getLinkedObjects?\(\s*self\s*,\s*['"]([a-zA-Z0-9_-]+)['"]\s*\)/g;
    let lm: RegExpExecArray | null;
    while ((lm = linkCallRe.exec(code)) !== null) {
      const usedPort = lm[1];
      if (!portIds.has(usedPort)) {
        let bestPort = context.declaredPorts[0].id;
        let bestDist = Infinity;
        for (const candidate of context.declaredPorts) {
          const d = levenshtein(usedPort.toLowerCase(), candidate.id.toLowerCase());
          if (d < bestDist) {
            bestDist = d;
            bestPort = candidate.id;
          }
        }
        diags.push({
          id: `js-unknown-port-${usedPort}`,
          severity: 'error',
          line: findLineNumberAtIndex(code, lm.index),
          title: `Puerto desconocido "${usedPort}"`,
          explanation: `Esta tarjeta solo declara los puertos: ${Array.from(portIds).join(', ')}.`,
          fixLabel: `Cambiar a "${bestPort}"`,
          patchCode: (src) =>
            src.replace(
              new RegExp(`(nexus\\.getLinkedObjects?\\(\\s*self\\s*,\\s*['"])${usedPort}(['"]\\s*\\))`, 'g'),
              `$1${bestPort}$2`
            ),
        });
      }
    }
  }

  // 11. Parámetros self.params.<clave> no declarados
  if (scope === 'custom_card' || scope === 'script') {
    const declaredKeys = new Set<string>(
      (context.declaredParams ?? []).map((p) => p.key)
    );
    if (scope === 'script') {
      for (const p of extractScriptParamsSchema(code)) {
        declaredKeys.add(p.key);
      }
    }
    const paramUseRe = /\bself\.params\.([a-zA-Z_$][a-zA-Z0-9_$]*)\b/g;
    const seenMissing = new Set<string>();
    let pm: RegExpExecArray | null;
    while ((pm = paramUseRe.exec(code)) !== null) {
      const key = pm[1];
      if (declaredKeys.has(key) || seenMissing.has(key)) continue;
      seenMissing.add(key);

      if (scope === 'custom_card') {
        diags.push({
          id: `cc-missing-param-${key}`,
          severity: 'warning',
          line: findLineNumberAtIndex(code, pm.index),
          title: `Parámetro "self.params.${key}" sin declarar en la tarjeta`,
          explanation: `Declara "${key}" en la lista de parámetros tipados para poder ajustarlo desde el Inspector de Forge.`,
          suggestedParam: {
            key,
            label: key,
            type: 'number',
            defaultValue: 10,
          },
        });
      } else {
        diags.push({
          id: `script-missing-param-${key}`,
          severity: 'tip',
          line: findLineNumberAtIndex(code, pm.index),
          title: `Parámetro "self.params.${key}" sin // @param`,
          explanation: `Si declaras // @param ${key}:number=10 arriba del script, podrás ajustarlo visualmente en el Inspector.`,
          fixLabel: `Declarar // @param ${key}:number=10`,
          patchCode: (src) => `// @param ${key}:number=10\n${src}`,
        });
      }
    }
  }

  // 12. Consejo de clamp dt en onUpdate si se integra velocidad sin cota
  if (
    /onUpdate\s*\([^)]*\bdt\b/.test(code) &&
    /\*\s*dt\b/.test(code) &&
    !/Math\.min\s*\(/.test(code)
  ) {
    diags.push({
      id: 'js-dt-clamp-tip',
      severity: 'tip',
      line: 1,
      title: 'Sugerencia física: limitar picos de dt',
      explanation: 'Usar Math.min(0.05, dt || 0.016) evita saltos bruscos si la pestaña pierde foco.',
    });
  }

  return diags;
}

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function analyzeHtmlOffline(code: string): OfflineCodeDiagnostic[] {
  const diags: OfflineCodeDiagnostic[] = [];

  // 1. Etiquetas o atributos inseguros que sanitizeWidgetHtml limpia
  if (/<script\b|<iframe\b|\son[a-z]+\s*=|javascript:/i.test(code)) {
    diags.push({
      id: 'html-unsafe-tags',
      severity: 'warning',
      line: 1,
      title: 'Código inline inseguro en widget HTML',
      explanation:
        'Las interfaces de NEXUS bloquean <script>, <iframe> y manejadores on*=; usa la pestaña "JS Eventos" o atributos data-nexus-action.',
      fixLabel: 'Limpiar etiquetas/atributos inseguros',
      patchCode: (src) => sanitizeWidgetHtml(src),
    });
  }

  // 2. Balance simple de etiquetas abiertas/cerradas
  const tagStack: Array<{ tag: string; line: number }> = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*\/?>/g;
  let tm: RegExpExecArray | null;
  while ((tm = tagRe.exec(code)) !== null) {
    const full = tm[0];
    const tagName = tm[1].toLowerCase();
    if (VOID_HTML_TAGS.has(tagName) || full.endsWith('/>')) continue;
    const isClosing = full.startsWith('</');
    const line = findLineNumberAtIndex(code, tm.index);
    if (!isClosing) {
      tagStack.push({ tag: tagName, line });
    } else {
      const idx = [...tagStack].reverse().findIndex((t) => t.tag === tagName);
      if (idx === -1) {
        diags.push({
          id: `html-unexpected-close-${tagName}-${line}`,
          severity: 'error',
          line,
          title: `Cierre </${tagName}> inesperado`,
          explanation: `No hay etiqueta <${tagName}> abierta antes de la línea ${line}.`,
        });
      } else {
        const removeFrom = tagStack.length - 1 - idx;
        tagStack.splice(removeFrom, 1);
      }
    }
  }

  if (tagStack.length > 0) {
    const last = tagStack[tagStack.length - 1];
    diags.push({
      id: 'html-unclosed-tags',
      severity: 'error',
      line: last.line,
      title: `Etiqueta <${last.tag}> sin cerrar`,
      explanation: `Falta cerrar ${tagStack.map((t) => `</${t.tag}>`).reverse().join(' ')}.`,
      fixLabel: 'Cerrar etiquetas pendientes al final',
      patchCode: (src) =>
        `${src.trimEnd()}\n${tagStack
          .slice()
          .reverse()
          .map((t) => `</${t.tag}>`)
          .join('\n')}\n`,
    });
  }

  // 3. Botón sin data-nexus-action
  const btnMatch = /<button(?![^>]*data-nexus-action)(?![^>]*\bid=)[^>]*>/i.exec(code);
  if (btnMatch && btnMatch.index !== undefined) {
    diags.push({
      id: 'html-button-action-tip',
      severity: 'tip',
      line: findLineNumberAtIndex(code, btnMatch.index),
      title: '<button> sin acción declarativa data-nexus-action',
      explanation: 'Añade data-nexus-action="event.emit" o "pause.toggle" para que el botón ejecute una acción en el juego sin código extra.',
      fixLabel: 'Añadir data-nexus-action="event.emit"',
      patchCode: (src) =>
        src.replace(
          /<button(?![^>]*data-nexus-action)([^>]*)>/i,
          '<button$1 data-nexus-action="event.emit" data-nexus-param="ui_click">'
        ),
    });
  }

  return diags;
}

function analyzeCssOffline(code: string): OfflineCodeDiagnostic[] {
  const diags: OfflineCodeDiagnostic[] = [];

  const balance = scanDelimiterBalance(code);
  if (balance.unclosed.length > 0) {
    const last = balance.unclosed[balance.unclosed.length - 1];
    diags.push({
      id: 'css-unclosed-brace',
      severity: 'error',
      line: last.line,
      title: `Llave "{" sin cerrar en CSS (línea ${last.line})`,
      explanation: 'Falta cerrar un bloque de regla CSS con "}".',
      fixLabel: 'Añadir "}" de cierre',
      patchCode: (src) =>
        `${src.trimEnd()}\n${balance.unclosed
          .slice()
          .reverse()
          .map(() => '}')
          .join('\n')}\n`,
    });
  } else if (balance.unexpected.length > 0) {
    const first = balance.unexpected[0];
    diags.push({
      id: 'css-extra-brace',
      severity: 'error',
      line: first.line,
      title: `Llave "}" extra en línea ${first.line}`,
      explanation: 'Hay una llave de cierre sin selector CSS abierto.',
    });
  }

  // Detectar propiedad CSS sin punto y coma antes de otra propiedad
  const missingSemiRe = /^(\s*[a-zA-Z-]+\s*:\s*[^;{}\n]+)\n(\s*[a-zA-Z-]+\s*:)/m;
  const msMatch = missingSemiRe.exec(code);
  if (msMatch && msMatch.index !== undefined) {
    diags.push({
      id: 'css-missing-semicolon',
      severity: 'warning',
      line: findLineNumberAtIndex(code, msMatch.index),
      title: 'Falta ";" al final de una propiedad CSS',
      explanation: 'Añadir ";" evita que las propiedades siguientes sean ignoradas por el navegador.',
      fixLabel: 'Insertar ";" faltantes',
      patchCode: (src) =>
        src.replace(/^(\s*[a-zA-Z-]+\s*:\s*[^;{}\n]+)\n(?=\s*[a-zA-Z-]+\s*:)/gm, '$1;\n'),
    });
  }

  return diags;
}

/**
 * Ejecuta el análisis determinista offline completo sobre JS, HTML o CSS
 * para el Bot Corrector Offline de NEXUS.
 */
export function analyzeCodeOffline(
  code: string,
  context: OfflineCodeAnalysisContext
): OfflineCodeDiagnostic[] {
  if (context.language === 'html') return analyzeHtmlOffline(code);
  if (context.language === 'css') return analyzeCssOffline(code);
  return analyzeJsOffline(code, context);
}

/**
 * Aplica de forma iterativa todas las correcciones seguras sugeridas por el Bot Offline.
 */
export function applyAllOfflineCodeFixes(
  code: string,
  context: OfflineCodeAnalysisContext
): { code: string; appliedCount: number; appliedLabels: string[] } {
  let current = code;
  const appliedLabels: string[] = [];
  const appliedIds = new Set<string>();

  for (let pass = 0; pass < 16; pass++) {
    const diags = analyzeCodeOffline(current, context);
    const nextFix = diags.find(
      (d) =>
        Boolean(d.patchCode) &&
        !appliedIds.has(d.id) &&
        d.patchCode!(current) !== current
    );
    if (!nextFix || !nextFix.patchCode) break;

    const patched = nextFix.patchCode(current);
    appliedIds.add(nextFix.id);
    if (patched !== current) {
      current = patched;
      appliedLabels.push(nextFix.fixLabel ?? nextFix.title);
    }
  }

  return {
    code: current,
    appliedCount: appliedLabels.length,
    appliedLabels,
  };
}

function countBraceDeltaOutsideStrings(line: string): { leadingClosers: number; netDelta: number } {
  const trimmed = line.trim();
  let leadingClosers = 0;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '}' || trimmed[i] === ']') leadingClosers++;
    else break;
  }

  let delta = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    const next = trimmed[i + 1] ?? '';
    if (!inSingle && !inDouble && !inTemplate && ch === '/' && next === '/') break;
    if (inSingle) {
      if (ch === '\\') i++;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') i++;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') i++;
      else if (ch === '`') inTemplate = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }
    if (ch === '{') delta++;
    else if (ch === '}') delta--;
  }

  return { leadingClosers, netDelta: delta };
}

/**
 * Formateador offline determinista de 2 espacios para JS, HTML y CSS.
 */
export function formatCodeOffline(code: string, language: OfflineCodeLanguage): string {
  const rawLines = code.replace(/\r\n/g, '\n').split('\n');
  let indent = 0;
  const out: string[] = [];

  if (language === 'html') {
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        out.push('');
        continue;
      }
      const startsClosing = /^<\//.test(trimmed);
      if (startsClosing) indent = Math.max(0, indent - 1);
      out.push(`${'  '.repeat(indent)}${trimmed}`);

      const opensTag = /^<([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>$/.exec(trimmed);
      const closesOnSameLine = /<\/[a-zA-Z][a-zA-Z0-9-]*>\s*$/.test(trimmed);
      const isSelfClosing =
        trimmed.endsWith('/>') ||
        (opensTag !== null && VOID_HTML_TAGS.has(opensTag[1].toLowerCase()));
      if (opensTag && !closesOnSameLine && !isSelfClosing) {
        indent++;
      }
    }
    return out.join('\n').trimEnd() + '\n';
  }

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const { leadingClosers, netDelta } = countBraceDeltaOutsideStrings(trimmed);
    const lineIndent = Math.max(0, indent - leadingClosers);
    out.push(`${'  '.repeat(lineIndent)}${trimmed}`);
    indent = Math.max(0, indent + netDelta);
  }
  return out.join('\n').trimEnd() + '\n';
}
