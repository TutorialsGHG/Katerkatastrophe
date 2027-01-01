import type {
  BacPoint,
  BacRange,
  BacSummary,
  DrinkEntry,
  GlassTemplate,
  HangoverForecast,
  HangoverRisk,
  HangoverSymptom,
  Profile,
  Session,
  TomorrowPlan,
  WaterAdvice,
  WaterEntry,
} from './types';

export const ETHANOL_DENSITY = 0.8; // g/ml (requested formula)
export const ELIM_LOW = 0.1; // ‰/h -> upper BAC bound
export const ELIM_MID = 0.15; // ‰/h -> central estimate
export const ELIM_HIGH = 0.2; // ‰/h -> lower BAC bound

/** Minutes until alcohol is fully absorbed (smooth raised-cosine window). */
export const ABSORPTION_MIN_EMPTY = 35;
export const ABSORPTION_MIN_FOOD = 80;

const STEP_MIN = 2;
const STEP_MS = STEP_MIN * 60_000;
const HOUR_MS = 3_600_000;

/**
 * Pure alcohol in grams: ml × (Vol.-% / 100) × 0.8
 */
export function alcoholGrams(volumeMl: number, abvPercent: number): number {
  if (volumeMl <= 0 || abvPercent <= 0) return 0;
  return (volumeMl * (abvPercent / 100)) * ETHANOL_DENSITY;
}

/**
 * Total body water (TBW) in liters via Watson (1980) formula.
 */
export function watsonTotalBodyWaterL(profile: Profile): number {
  const { weightKg, heightCm, age, sex } = profile;
  if (sex === 'm') {
    return Math.max(10, 2.447 - 0.09516 * age + 0.1074 * heightCm + 0.3362 * weightKg);
  }
  return Math.max(10, -2.097 + 0.1069 * heightCm + 0.2466 * weightKg);
}

/**
 * Widmark distribution factor r derived from Watson TBW (water content of blood ≈ 0.80).
 */
export function widmarkR(profile: Profile): number {
  const tbw = watsonTotalBodyWaterL(profile);
  return tbw / (0.8 * Math.max(20, profile.weightKg));
}

/**
 * Instantaneous theoretical BAC increase (‰) for `grams` of alcohol in `profile`,
 * accounting for a modest resorption deficit factor (0.90 empty, 0.85 with food).
 */
export function bacDeltaForGrams(grams: number, profile: Profile, withFood: boolean): number {
  const r = widmarkR(profile);
  const resorption = withFood ? 0.85 : 0.9;
  return (grams * resorption) / (Math.max(20, profile.weightKg) * r);
}

/**
 * Raised-cosine cumulative fraction absorbed in [0, 1] for elapsed minutes.
 */
function absorbedFraction(elapsedMin: number, durationMin: number): number {
  if (elapsedMin <= 0) return 0;
  if (elapsedMin >= durationMin) return 1;
  return 0.5 * (1 - Math.cos((Math.PI * elapsedMin) / durationMin));
}

interface SimDrink {
  startMs: number;
  durationMin: number;
  deltaPermille: number;
}

function simulateCurve(
  simDrinks: SimDrink[],
  startMs: number,
  endMs: number,
  elimPerHour: number,
): number[] {
  const n = Math.floor((endMs - startMs) / STEP_MS) + 1;
  const values = new Array<number>(n).fill(0);
  const elimPerStep = (elimPerHour * STEP_MIN) / 60;

  let c = 0;
  for (let i = 0; i < n; i++) {
    const t = startMs + i * STEP_MS;
    if (i > 0) {
      let absorbed = 0;
      const tPrev = t - STEP_MS;
      for (let d = 0; d < simDrinks.length; d++) {
        const dr = simDrinks[d];
        const eNow = (t - dr.startMs) / 60_000;
        if (eNow <= 0) continue;
        const ePrev = (tPrev - dr.startMs) / 60_000;
        if (ePrev >= dr.durationMin) continue;
        const fNow = absorbedFraction(eNow, dr.durationMin);
        const fPrev = absorbedFraction(ePrev, dr.durationMin);
        absorbed += dr.deltaPermille * (fNow - fPrev);
      }
      c = Math.max(0, c + absorbed - elimPerStep);
    }
    values[i] = c;
  }
  return values;
}

function findZeroTime(
  values: number[],
  times: number[],
  lastDrinkEndMs: number,
): number | null {
  for (let i = 0; i < values.length; i++) {
    if (times[i] >= lastDrinkEndMs && values[i] <= 0.001) {
      return times[i];
    }
  }
  return null;
}

function sampleAt(points: BacPoint[], targetMs: number): BacRange {
  if (points.length === 0) return { low: 0, mid: 0, high: 0 };
  if (targetMs <= points[0].t) return { low: 0, mid: 0, high: 0 };
  const last = points[points.length - 1];
  if (targetMs >= last.t) return { low: last.low, mid: last.mid, high: last.high };

  // Linear interpolation
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= targetMs) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const frac = (targetMs - a.t) / (b.t - a.t || 1);
  return {
    low: a.low + (b.low - a.low) * frac,
    mid: a.mid + (b.mid - a.mid) * frac,
    high: a.high + (b.high - a.high) * frac,
  };
}

/**
 * Full BAC timeline & summary for a session.
 */
export function calculateBac(
  drinks: DrinkEntry[],
  profile: Profile,
  nowMs: number,
): BacSummary {
  if (drinks.length === 0) {
    return {
      now: { low: 0, mid: 0, high: 0 },
      peak: { low: 0, mid: 0, high: 0, timeMs: nowMs },
      zero: { earliestMs: null, expectedMs: null, latestMs: null },
      totalGrams: 0,
      points: [{ t: nowMs, low: 0, mid: 0, high: 0 }],
    };
  }

  const sorted = [...drinks].sort((a, b) => a.timestamp - b.timestamp);
  const simDrinks: SimDrink[] = sorted.map((d) => ({
    startMs: d.timestamp,
    durationMin: d.withFood ? ABSORPTION_MIN_FOOD : ABSORPTION_MIN_EMPTY,
    deltaPermille: bacDeltaForGrams(d.alcoholGrams, profile, d.withFood),
  }));

  const totalGrams = sorted.reduce((s, d) => s + d.alcoholGrams, 0);
  const startMs = Math.floor(sorted[0].timestamp / STEP_MS) * STEP_MS - 15 * 60_000;
  const lastDrinkEndMs = Math.max(
    ...simDrinks.map((d) => d.startMs + d.durationMin * 60_000),
  );
  // Estimate upper bound on horizon (at least 4h, max 48h)
  const roughTotalPermille = simDrinks.reduce((s, d) => s + d.deltaPermille, 0);
  const estHours = Math.min(48, Math.max(4, roughTotalPermille / ELIM_LOW + 3));
  const endMs = Math.max(nowMs + 2 * HOUR_MS, lastDrinkEndMs + estHours * HOUR_MS);

  const lowVals = simulateCurve(simDrinks, startMs, endMs, ELIM_HIGH);
  const midVals = simulateCurve(simDrinks, startMs, endMs, ELIM_MID);
  const highVals = simulateCurve(simDrinks, startMs, endMs, ELIM_LOW);

  const times = new Array<number>(midVals.length);
  for (let i = 0; i < midVals.length; i++) {
    times[i] = startMs + i * STEP_MS;
  }

  const fullPoints: BacPoint[] = times.map((t, i) => ({
    t,
    low: lowVals[i],
    mid: midVals[i],
    high: highVals[i],
  }));

  let peakIdx = 0;
  let peakLow = 0;
  let peakHigh = 0;
  for (let i = 0; i < midVals.length; i++) {
    if (midVals[i] > midVals[peakIdx]) peakIdx = i;
    if (lowVals[i] > peakLow) peakLow = lowVals[i];
    if (highVals[i] > peakHigh) peakHigh = highVals[i];
  }

  const earliestMs = findZeroTime(lowVals, times, lastDrinkEndMs);
  const expectedMs = findZeroTime(midVals, times, lastDrinkEndMs);
  const latestMs = findZeroTime(highVals, times, lastDrinkEndMs);

  // Downsample for SVG rendering: keep ~10-minute spacing up to zero+30m (plus nowMs)
  const chartEnd = Math.min(
    endMs,
    Math.max(nowMs + 2 * HOUR_MS, (latestMs ?? endMs) + 30 * 60_000),
  );
  const stride = Math.max(1, Math.floor((chartEnd - startMs) / STEP_MS / 140));
  const points: BacPoint[] = [];
  for (let i = 0; i < fullPoints.length; i += stride) {
    if (fullPoints[i].t > chartEnd) break;
    points.push(fullPoints[i]);
  }
  const lastKept = points[points.length - 1];
  if (!lastKept || lastKept.t < chartEnd) {
    points.push({ t: chartEnd, ...sampleAt(fullPoints, chartEnd) });
  }

  return {
    now: sampleAt(fullPoints, nowMs),
    peak: {
      low: peakLow,
      mid: midVals[peakIdx],
      high: peakHigh,
      timeMs: times[peakIdx],
    },
    zero: { earliestMs, expectedMs, latestMs },
    totalGrams,
    points,
  };
}

/**
 * Evaluate the effect of adding one hypothetical drink right now ("Noch einer?").
 */
export function previewExtraDrink(
  currentDrinks: DrinkEntry[],
  extra: Pick<DrinkEntry, 'volumeMl' | 'abvPercent' | 'withFood'>,
  profile: Profile,
  nowMs: number,
): { current: BacSummary; after: BacSummary; addedGrams: number } {
  const addedGrams = alcoholGrams(extra.volumeMl, extra.abvPercent);
  const ghost: DrinkEntry = {
    id: '__preview__',
    sessionId: '__preview__',
    name: 'Vorschau',
    category: 'eigene',
    volumeMl: extra.volumeMl,
    abvPercent: extra.abvPercent,
    alcoholGrams: addedGrams,
    withFood: extra.withFood,
    timestamp: nowMs,
  };
  return {
    current: calculateBac(currentDrinks, profile, nowMs),
    after: calculateBac([...currentDrinks, ghost], profile, nowMs),
    addedGrams,
  };
}

/**
 * Conical glass (frustum) volume fraction below relative fill height u ∈ [0, 1].
 * u = 0 is the bottom interior, u = 1 is the rim.
 */
export function frustumVolumeFraction(
  heightFraction: number,
  bottomDiameterMm: number,
  topDiameterMm: number,
): number {
  const u = Math.min(1, Math.max(0, heightFraction));
  const r0 = Math.max(0.1, bottomDiameterMm / 2);
  const r1 = Math.max(0.1, topDiameterMm / 2);
  const ru = r0 + (r1 - r0) * u;
  const num = u * (r0 * r0 + r0 * ru + ru * ru);
  const den = r0 * r0 + r0 * r1 + r1 * r1;
  return num / den;
}

/**
 * Volume in ml for a given relative fill height in a glass template.
 */
export function glassVolumeAtHeight(glass: GlassTemplate, heightFraction: number): number {
  return glass.volumeMl * frustumVolumeFraction(heightFraction, glass.bottomDiameterMm, glass.topDiameterMm);
}

/**
 * Honest advice on whether drinking water right now is worthwhile.
 */
export function evaluateWaterAdvice(
  summary: BacSummary,
  waters: WaterEntry[],
  nowMs: number,
): WaterAdvice {
  const recentWater = waters
    .filter((w) => nowMs - w.timestamp <= 90 * 60_000)
    .reduce((sum, w) => sum + w.volumeMl, 0);
  const totalWater = waters.reduce((sum, w) => sum + w.volumeMl, 0);

  if (summary.now.mid < 0.05 && summary.totalGrams < 10) {
    return {
      worthIt: false,
      headline: 'Kein besonderer Bedarf',
      detail: 'Wenig Alkohol bisher. Wasser schadet nicht, hat aber keinen Einfluss auf den Pegel.',
    };
  }

  if (recentWater >= 400) {
    return {
      worthIt: false,
      headline: 'Gerade schon genug Wasser',
      detail: `In den letzten 90 Min. ${recentWater} ml erfasst. Wasser senkt den Pegel nicht direkt; der Effekt gegen Kater ist wissenschaftlich schwach belegt.`,
    };
  }

  const ratio = summary.totalGrams > 0 ? totalWater / (summary.totalGrams * 10) : 1;
  if (ratio < 0.5 || recentWater < 200) {
    return {
      worthIt: true,
      headline: 'Ein Glas Wasser lohnt sich',
      detail: 'Gleicht Flüssigkeitsverlust aus und bremst das Trinktempo. Ehrlich gesagt: Es senkt den Pegel nicht direkt, und der Schutz vor Kater ist nur schwach belegt.',
    };
  }

  return {
    worthIt: false,
    headline: 'Zwischenwasser optional',
    detail: 'Du liegst solide bei der Flüssigkeitszufuhr. Weiteres Wasser senkt den Alkoholpegel nicht.',
  };
}

export const HANGOVER_SYMPTOM_LABELS: Record<HangoverSymptom, string> = {
  kopfschmerzen: 'Kopfschmerzen',
  uebelkeit: 'Übelkeit',
  muedigkeit: 'Müdigkeit',
  schwindel: 'Schwindel',
  durst: 'Starker Durst',
  lichtempfindlich: 'Lichtempfindlich',
  konzentration: 'Konzentration',
};

export interface PersonalHangoverStats {
  ratedCount: number;
  scoreOffset: number; // -2..+2 adjustment based on personal history
  topSymptoms: Array<{ symptom: HangoverSymptom; count: number }>;
  avgGramsPerKgWithHangover: number | null;
}

/**
 * Derive a simple, transparent personal hangover adjustment from past rated sessions.
 */
export function summarizePersonalHangoverHistory(
  pastSessions: Session[],
  allDrinks: DrinkEntry[],
  profile: Profile,
): PersonalHangoverStats {
  const rated = pastSessions.filter(
    (s) => s.hadHangover !== undefined || s.hangoverRating !== undefined,
  );
  if (rated.length === 0) {
    return {
      ratedCount: 0,
      scoreOffset: 0,
      topSymptoms: [],
      avgGramsPerKgWithHangover: null,
    };
  }

  let residualSum = 0;
  const symptomCounts = new Map<HangoverSymptom, number>();
  const hangoverLoads: number[] = [];
  const weight = Math.max(30, profile.weightKg);

  for (const s of rated) {
    const grams = allDrinks
      .filter((d) => d.sessionId === s.id)
      .reduce((acc, d) => acc + d.alcoholGrams, 0);
    const gPerKg = grams / weight;
    const had = s.hadHangover ?? (s.hangoverRating !== undefined && s.hangoverRating >= 2);
    const rating = s.hangoverRating ?? (had ? 5 : 0);

    // Simple baseline expected rating from alcohol load alone (0..10)
    const expectedRating = Math.min(10, Math.max(0, (gPerKg - 0.3) * 5));
    residualSum += rating - expectedRating;

    if (had) hangoverLoads.push(gPerKg);
    for (const sym of s.hangoverSymptoms ?? []) {
      symptomCounts.set(sym, (symptomCounts.get(sym) ?? 0) + 1);
    }
  }

  const avgResidual = residualSum / rated.length;
  // Conservative step offset only when we have at least 2 rated evenings
  let scoreOffset = 0;
  if (rated.length >= 2) {
    if (avgResidual >= 2.0) scoreOffset = 2;
    else if (avgResidual >= 1.0) scoreOffset = 1;
    else if (avgResidual <= -2.0) scoreOffset = -2;
    else if (avgResidual <= -1.0) scoreOffset = -1;
  }

  const topSymptoms = Array.from(symptomCounts.entries())
    .map(([symptom, count]) => ({ symptom, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const avgGramsPerKgWithHangover =
    hangoverLoads.length > 0
      ? hangoverLoads.reduce((a, b) => a + b, 0) / hangoverLoads.length
      : null;

  return {
    ratedCount: rated.length,
    scoreOffset,
    topSymptoms,
    avgGramsPerKgWithHangover,
  };
}

/**
 * Hangover forecast based on wake-up time, tomorrow's plan, residual BAC, session total,
 * and optional personal history calibration from past rated evenings.
 */
export function forecastHangover(
  drinks: DrinkEntry[],
  waters: WaterEntry[],
  profile: Profile,
  wakeUpAt: number,
  plan: TomorrowPlan,
  nowMs: number,
  personalStats?: PersonalHangoverStats,
): HangoverForecast {
  const summary = calculateBac(drinks, profile, wakeUpAt);
  const residual = sampleAt(summary.points, wakeUpAt);
  const sleepHours = Math.max(0, (wakeUpAt - nowMs) / HOUR_MS);
  const totalWaterMl = waters.reduce((s, w) => s + w.volumeMl, 0);

  let score = 0;
  const reasons: string[] = [];

  // Residual alcohol at wake-up
  if (residual.mid >= 0.5) {
    score += 4;
    reasons.push(`Deutlicher Restalkohol beim Aufstehen (ca. ${residual.mid.toFixed(2).replace('.', ',')} ‰).`);
  } else if (residual.mid >= 0.1) {
    score += 2;
    reasons.push(`Möglicher Restalkohol beim Aufstehen (Spanne ${residual.low.toFixed(2).replace('.', ',')}–${residual.high.toFixed(2).replace('.', ',')} ‰).`);
  } else if (residual.high >= 0.1) {
    score += 1;
    reasons.push(`Bei langsamem Abbau noch leichter Restalkohol möglich (bis ${residual.high.toFixed(2).replace('.', ',')} ‰).`);
  }

  // Total alcohol load relative to body weight
  const gPerKg = summary.totalGrams / Math.max(30, profile.weightKg);
  if (gPerKg >= 1.5) {
    score += 3;
    reasons.push('Sehr hohe Gesamtmenge im Verhältnis zum Körpergewicht.');
  } else if (gPerKg >= 1.0) {
    score += 2;
    reasons.push('Hohe Alkoholmenge über den Abend.');
  } else if (gPerKg >= 0.5) {
    score += 1;
    reasons.push('Mittlere Alkoholmenge.');
  }

  // Sleep duration
  if (sleepHours < 5) {
    score += 2;
    reasons.push(`Nur ca. ${sleepHours.toFixed(1).replace('.', ',')} h bis zum Wecker.`);
  } else if (sleepHours < 7) {
    score += 1;
    reasons.push(`Knapp ${sleepHours.toFixed(1).replace('.', ',')} h bis zum Wecker.`);
  }

  // Tomorrow's plan sensitivity
  if (plan === 'wichtig' && score >= 2) {
    score += 1;
    reasons.push('Wichtiger Termin morgen – wenig Spielraum zum Auskurieren.');
  }

  // Personal calibration from past evenings
  if (personalStats && personalStats.ratedCount >= 2 && personalStats.scoreOffset !== 0) {
    score += personalStats.scoreOffset;
    if (personalStats.scoreOffset > 0) {
      reasons.push(
        `Aus deinen ${personalStats.ratedCount} bisherigen Bewertungen: Du bekommst eher stärkeren Kater als der Durchschnitt.`,
      );
    } else {
      reasons.push(
        `Aus deinen ${personalStats.ratedCount} bisherigen Bewertungen: Du steckst ähnliche Mengen bisher milder weg.`,
      );
    }
  }
  if (personalStats && personalStats.topSymptoms.length > 0 && score >= 3) {
    const names = personalStats.topSymptoms
      .map((s) => HANGOVER_SYMPTOM_LABELS[s.symptom])
      .join(', ');
    reasons.push(`Deine häufigsten Symptome bisher: ${names}.`);
  }

  // Water note (honest)
  if (summary.totalGrams >= 30 && totalWaterMl < 300) {
    reasons.push('Wenig Wasser erfasst (Effekt gegen Kater schwach belegt, kann aber Durst/Trockenheit mindern).');
  }

  let risk: HangoverRisk = 'niedrig';
  if (score >= 7) risk = 'sehr hoch';
  else if (score >= 5) risk = 'hoch';
  else if (score >= 3) risk = 'mittel';

  if (reasons.length === 0) {
    reasons.push('Geringe Menge und ausreichend Zeit bis zum Aufstehen.');
  }

  return {
    risk,
    residualAtWake: residual,
    sleepHours,
    reasons,
  };
}
