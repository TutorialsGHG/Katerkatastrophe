export type Sex = 'm' | 'w';

export interface Profile {
  id: number; // always 1
  weightKg: number;
  heightCm: number;
  age: number;
  sex: Sex;
  updatedAt: number;
}

export type DrinkCategory = 'bier' | 'wein' | 'sekt' | 'mische' | 'kurze' | 'eigene';

export interface DrinkTemplate {
  id: string;
  name: string;
  category: DrinkCategory;
  volumeMl: number;
  abvPercent: number;
  /** Manufacturer or standard source note (no invented numbers). */
  source: string;
  favorite: boolean;
  isCustom?: boolean;
}

export interface DrinkEntry {
  id: string;
  sessionId: string;
  name: string;
  category: DrinkCategory;
  volumeMl: number;
  abvPercent: number;
  alcoholGrams: number;
  withFood: boolean;
  timestamp: number;
  /** True if logged via photo measurement. */
  fromPhoto?: boolean;
}

export interface WaterEntry {
  id: string;
  sessionId: string;
  volumeMl: number;
  timestamp: number;
}

export type TomorrowPlan = 'entspannt' | 'normal' | 'wichtig';

export type HangoverSymptom =
  | 'kopfschmerzen'
  | 'uebelkeit'
  | 'muedigkeit'
  | 'schwindel'
  | 'durst'
  | 'lichtempfindlich'
  | 'konzentration';

export interface Session {
  id: string;
  label: string;
  startedAt: number;
  endedAt?: number;
  /** Planned wake-up time (epoch ms) for hangover forecast. */
  wakeUpAt?: number;
  tomorrowPlan?: TomorrowPlan;
  /** Next-day self-report: did you have a hangover? */
  hadHangover?: boolean;
  /** Optional next-day self-rating 0–10. */
  hangoverRating?: number;
  /** Reported symptoms on the next day. */
  hangoverSymptoms?: HangoverSymptom[];
  hangoverNote?: string;
}

export interface GlassTemplate {
  id: string;
  name: string;
  volumeMl: number;
  /** Bottom diameter in mm (ratio to topDiameterMm matters for volume curve). */
  bottomDiameterMm: number;
  /** Top diameter in mm. Equal to bottomDiameterMm for cylinder. */
  topDiameterMm: number;
  heightMm: number;
}

export interface BacRange {
  low: number;
  mid: number;
  high: number;
}

export interface BacPoint {
  t: number;
  low: number;
  mid: number;
  high: number;
}

export interface BacSummary {
  now: BacRange;
  peak: {
    low: number;
    mid: number;
    high: number;
    timeMs: number;
  };
  zero: {
    earliestMs: number | null;
    expectedMs: number | null;
    latestMs: number | null;
  };
  totalGrams: number;
  points: BacPoint[];
}

export interface WaterAdvice {
  worthIt: boolean;
  headline: string;
  detail: string;
}

export type HangoverRisk = 'niedrig' | 'mittel' | 'hoch' | 'sehr hoch';

export interface HangoverForecast {
  risk: HangoverRisk;
  residualAtWake: BacRange;
  sleepHours: number;
  reasons: string[];
}

export interface ExportData {
  version: 1;
  exportedAt: number;
  profile: Profile | null;
  templates: DrinkTemplate[];
  glasses: GlassTemplate[];
  sessions: Session[];
  drinks: DrinkEntry[];
  waters: WaterEntry[];
}
