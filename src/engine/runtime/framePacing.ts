export const DEFAULT_FIXED_DT = 1 / 60;

export interface FixedStepPlan {
  steps: number;
  stepDt: number;
  nextAccumulator: number;
}

/**
 * Planifica cuantos sub-pasos fijos ejecutar en un frame reduciendo el aliasing
 * (alternancia 0 / 2 pasos) tipico de rAF a 60 Hz y evitando espirales de tirones tras lag.
 */
export function planFixedStepPacing(
  accumulator: number,
  rawDt: number,
  fixedDt = DEFAULT_FIXED_DT,
  maxSubsteps = 3,
  maxFrameDt = 0.055
): FixedStepPlan {
  if (!Number.isFinite(rawDt) || rawDt <= 0) {
    return {
      steps: 0,
      stepDt: fixedDt,
      nextAccumulator: Number.isFinite(accumulator) ? Math.max(-fixedDt * 0.25, accumulator) : 0,
    };
  }

  const safeFixed = fixedDt > 0 ? fixedDt : DEFAULT_FIXED_DT;
  const maxSteps = Math.max(1, Math.floor(maxSubsteps));
  const clampedDt = Math.min(rawDt, Math.max(safeFixed, maxFrameDt));
  const prevAcc = Number.isFinite(accumulator) ? accumulator : 0;
  let acc = prevAcc + clampedDt;

  // En monitores cercanos a 60 Hz (jitter ~13.7ms - 22ms), ejecutar exactamente 1 paso
  // estable evita frames congelados (0 pasos) seguidos de picos dobles (2 pasos).
  if (clampedDt >= safeFixed * 0.82 && clampedDt <= safeFixed * 1.38) {
    if (acc >= safeFixed * 0.84) {
      let rem = acc - safeFixed;
      rem = Math.max(-safeFixed * 0.2, Math.min(safeFixed * 0.35, rem));
      return {
        steps: 1,
        stepDt: safeFixed,
        nextAccumulator: rem,
      };
    }
    return {
      steps: 0,
      stepDt: safeFixed,
      nextAccumulator: acc,
    };
  }

  let steps = 0;
  while (acc >= safeFixed && steps < maxSteps) {
    acc -= safeFixed;
    steps += 1;
  }

  // Si excedimos el presupuesto maximo por un micro-cuelgue, descartar deuda obsoleta
  // para recuperar fluidez inmediata sin arrastrar tirones a frames siguientes.
  if (steps >= maxSteps && acc > safeFixed * 0.5) {
    acc = safeFixed * 0.25;
  }

  return {
    steps,
    stepDt: safeFixed,
    nextAccumulator: acc,
  };
}

export interface RulesOverlaySnapshotInput {
  weather: unknown;
  letterboxEnabled: boolean;
  cameraFadeAlpha: number;
  cameraFadeColor: string;
  activePopup: unknown;
  activeDialogueChoice: unknown;
  activeSubtitle: string | null;
  typewriterText: string | null;
  floatingNumbers: ReadonlyArray<{ id: string; x: number; y: number; value: string | number; color?: string }>;
  gameOutcome: string | null;
  gameOutcomeMessage: string | null;
}

/**
 * Firma determinista barata para evitar setState de React cada 160 ms cuando el overlay no cambio.
 */
export function computeRulesOverlaySignature(input: RulesOverlaySnapshotInput): string {
  const weatherSig = input.weather
    ? typeof input.weather === 'object'
      ? JSON.stringify(input.weather)
      : String(input.weather)
    : '';
  const popupSig = input.activePopup ? JSON.stringify(input.activePopup) : '';
  const dlgSig = input.activeDialogueChoice ? JSON.stringify(input.activeDialogueChoice) : '';
  let floatSig = '';
  for (let i = 0; i < input.floatingNumbers.length; i++) {
    const f = input.floatingNumbers[i];
    floatSig += `${f.id}:${Math.round(f.x)},${Math.round(f.y)},${f.value};`;
  }
  const fadeInt = Math.round((input.cameraFadeAlpha || 0) * 100);
  return `${weatherSig}|${input.letterboxEnabled ? 1 : 0}|${fadeInt}|${fadeInt > 0 ? input.cameraFadeColor : ''}|${popupSig}|${dlgSig}|${input.activeSubtitle ?? ''}|${input.typewriterText ?? ''}|${floatSig}|${input.gameOutcome ?? ''}|${input.gameOutcomeMessage ?? ''}`;
}
