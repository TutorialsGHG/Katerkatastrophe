import { describe, expect, it } from 'vitest';
import {
  alcoholGrams,
  calculateBac,
  evaluateWaterAdvice,
  forecastHangover,
  frustumVolumeFraction,
  glassVolumeAtHeight,
  previewExtraDrink,
  summarizePersonalHangoverHistory,
  watsonTotalBodyWaterL,
  widmarkR,
} from './calc';
import type { DrinkEntry, GlassTemplate, Profile, WaterEntry } from './types';

const maleProfile: Profile = {
  id: 1,
  weightKg: 80,
  heightCm: 180,
  age: 26,
  sex: 'm',
  updatedAt: 0,
};

const femaleProfile: Profile = {
  id: 1,
  weightKg: 62,
  heightCm: 168,
  age: 25,
  sex: 'w',
  updatedAt: 0,
};

const makeDrink = (overrides: Partial<DrinkEntry> = {}): DrinkEntry => {
  const volumeMl = overrides.volumeMl ?? 500;
  const abvPercent = overrides.abvPercent ?? 5.0;
  return {
    id: overrides.id ?? 'd1',
    sessionId: 's1',
    name: overrides.name ?? 'Pils 0,5 l',
    category: overrides.category ?? 'bier',
    volumeMl,
    abvPercent,
    alcoholGrams: overrides.alcoholGrams ?? alcoholGrams(volumeMl, abvPercent),
    withFood: overrides.withFood ?? false,
    timestamp: overrides.timestamp ?? 1_700_000_000_000,
  };
};

describe('alcoholGrams', () => {
  it('calculates ml * Vol.-%/100 * 0.8', () => {
    expect(alcoholGrams(500, 5)).toBeCloseTo(20, 5);
    expect(alcoholGrams(20, 30)).toBeCloseTo(4.8, 5);
    expect(alcoholGrams(0, 40)).toBe(0);
    expect(alcoholGrams(330, 0)).toBe(0);
  });
});

describe('Watson TBW & Widmark r', () => {
  it('computes expected TBW for reference male profile', () => {
    const tbw = watsonTotalBodyWaterL(maleProfile);
    // 2.447 - 0.09516*26 + 0.1074*180 + 0.3362*80 ≈ 46.20 L
    expect(tbw).toBeCloseTo(46.2, 1);
    expect(widmarkR(maleProfile)).toBeCloseTo(46.2 / (0.8 * 80), 2);
  });

  it('computes lower TBW and Widmark r for reference female profile', () => {
    const tbw = watsonTotalBodyWaterL(femaleProfile);
    // -2.097 + 0.1069*168 + 0.2466*62 ≈ 31.15 L
    expect(tbw).toBeCloseTo(31.15, 1);
    expect(widmarkR(femaleProfile)).toBeLessThan(widmarkR(maleProfile));
  });
});

describe('calculateBac', () => {
  const t0 = 1_700_000_000_000;

  it('returns zeros when no drinks are logged', () => {
    const res = calculateBac([], maleProfile, t0);
    expect(res.now).toEqual({ low: 0, mid: 0, high: 0 });
    expect(res.totalGrams).toBe(0);
    expect(res.zero.expectedMs).toBeNull();
  });

  it('shows monotonic ordering low <= mid <= high and reaches zero', () => {
    const drinks = [
      makeDrink({ id: '1', timestamp: t0, volumeMl: 500, abvPercent: 5 }),
      makeDrink({ id: '2', timestamp: t0 + 45 * 60_000, volumeMl: 500, abvPercent: 5 }),
    ];
    const res = calculateBac(drinks, maleProfile, t0 + 90 * 60_000);
    expect(res.now.low).toBeLessThanOrEqual(res.now.mid);
    expect(res.now.mid).toBeLessThanOrEqual(res.now.high);
    expect(res.peak.mid).toBeGreaterThan(0.4);
    expect(res.peak.mid).toBeLessThan(1.2);
    expect(res.zero.earliestMs).not.toBeNull();
    expect(res.zero.expectedMs).not.toBeNull();
    expect(res.zero.latestMs).not.toBeNull();
    expect(res.zero.earliestMs!).toBeLessThanOrEqual(res.zero.expectedMs!);
    expect(res.zero.expectedMs!).toBeLessThanOrEqual(res.zero.latestMs!);
  });

  it('delays peak when drinking with food vs empty stomach', () => {
    const empty = calculateBac([makeDrink({ timestamp: t0, withFood: false })], maleProfile, t0 + 30 * 60_000);
    const food = calculateBac([makeDrink({ timestamp: t0, withFood: true })], maleProfile, t0 + 30 * 60_000);
    expect(food.peak.timeMs).toBeGreaterThan(empty.peak.timeMs);
    expect(food.peak.mid).toBeLessThan(empty.peak.mid);
  });

  it('previews extra drink increasing peak and zero time', () => {
    const current = [makeDrink({ timestamp: t0, volumeMl: 500, abvPercent: 5 })];
    const preview = previewExtraDrink(
      current,
      { volumeMl: 40, abvPercent: 40, withFood: false },
      maleProfile,
      t0 + 60 * 60_000,
    );
    expect(preview.addedGrams).toBeCloseTo(12.8, 3);
    expect(preview.after.peak.mid).toBeGreaterThan(preview.current.peak.mid);
    expect(preview.after.zero.expectedMs!).toBeGreaterThan(preview.current.zero.expectedMs!);
  });
});

describe('frustumVolumeFraction', () => {
  it('is linear for cylindrical glass', () => {
    expect(frustumVolumeFraction(0, 60, 60)).toBe(0);
    expect(frustumVolumeFraction(0.5, 60, 60)).toBeCloseTo(0.5, 5);
    expect(frustumVolumeFraction(1, 60, 60)).toBe(1);
  });

  it('gives less than 50% volume at 50% height for flared conical glass', () => {
    const frac = frustumVolumeFraction(0.5, 50, 90);
    expect(frac).toBeGreaterThan(0);
    expect(frac).toBeLessThan(0.5);
  });

  it('computes volume in ml via glassVolumeAtHeight', () => {
    const glass: GlassTemplate = {
      id: 'g',
      name: 'Test',
      volumeMl: 400,
      bottomDiameterMm: 60,
      topDiameterMm: 80,
      heightMm: 140,
    };
    expect(glassVolumeAtHeight(glass, 0)).toBe(0);
    expect(glassVolumeAtHeight(glass, 1)).toBeCloseTo(400, 4);
    expect(glassVolumeAtHeight(glass, 0.5)).toBeLessThan(200);
  });
});

describe('water & hangover helpers', () => {
  const t0 = 1_700_000_000_000;

  it('gives honest advice when water is recommended or recently drunk', () => {
    const drinks = [
      makeDrink({ id: '1', timestamp: t0, volumeMl: 500, abvPercent: 5 }),
      makeDrink({ id: '2', timestamp: t0 + 30 * 60_000, volumeMl: 500, abvPercent: 5 }),
    ];
    const summary = calculateBac(drinks, maleProfile, t0 + 60 * 60_000);
    const noWater = evaluateWaterAdvice(summary, [], t0 + 60 * 60_000);
    expect(noWater.worthIt).toBe(true);
    expect(noWater.detail.toLowerCase()).toContain('senkt den pegel nicht');

    const water: WaterEntry[] = [{ id: 'w1', sessionId: 's1', volumeMl: 500, timestamp: t0 + 45 * 60_000 }];
    const withWater = evaluateWaterAdvice(summary, water, t0 + 60 * 60_000);
    expect(withWater.worthIt).toBe(false);
  });

  it('forecasts higher hangover risk for heavy load and short sleep', () => {
    const drinks = [
      makeDrink({ id: '1', timestamp: t0, volumeMl: 500, abvPercent: 5 }),
      makeDrink({ id: '2', timestamp: t0 + 30 * 60_000, volumeMl: 500, abvPercent: 5 }),
      makeDrink({ id: '3', timestamp: t0 + 60 * 60_000, volumeMl: 500, abvPercent: 5 }),
      makeDrink({ id: '4', timestamp: t0 + 90 * 60_000, volumeMl: 500, abvPercent: 5 }),
      makeDrink({ id: '5', timestamp: t0 + 120 * 60_000, volumeMl: 500, abvPercent: 5 }),
    ];
    const heavy = forecastHangover(drinks, [], maleProfile, t0 + 6 * 3_600_000, 'wichtig', t0 + 2 * 3_600_000);
    expect(['hoch', 'sehr hoch']).toContain(heavy.risk);
    expect(heavy.residualAtWake.high).toBeGreaterThan(0.1);
  });

  it('calibrates personal hangover stats from past rated evenings and symptoms', () => {
    const pastSessions = [
      {
        id: 'p1',
        label: 'Fr',
        startedAt: t0,
        endedAt: t0 + 3_600_000,
        hadHangover: true,
        hangoverRating: 8,
        hangoverSymptoms: ['kopfschmerzen' as const, 'muedigkeit' as const],
      },
      {
        id: 'p2',
        label: 'Sa',
        startedAt: t0 + 86_400_000,
        endedAt: t0 + 90_000_000,
        hadHangover: true,
        hangoverRating: 7,
        hangoverSymptoms: ['kopfschmerzen' as const],
      },
    ];
    const allDrinks = [
      { ...makeDrink({ id: 'd1', volumeMl: 500, abvPercent: 5 }), sessionId: 'p1' },
      { ...makeDrink({ id: 'd2', volumeMl: 500, abvPercent: 5 }), sessionId: 'p2' },
    ];
    const stats = summarizePersonalHangoverHistory(pastSessions, allDrinks, maleProfile);
    expect(stats.ratedCount).toBe(2);
    expect(stats.scoreOffset).toBeGreaterThan(0);
    expect(stats.topSymptoms[0].symptom).toBe('kopfschmerzen');
    expect(stats.avgGramsPerKgWithHangover).toBeCloseTo(20 / 80, 2);
  });
});
