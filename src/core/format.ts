export function formatPermille(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export function formatPermilleRange(low: number, high: number): string {
  if (Math.abs(high - low) < 0.01) return `${formatPermille(low)} ‰`;
  return `${formatPermille(low)}–${formatPermille(high)} ‰`;
}

export function formatTime(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateShort(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export function formatGrams(grams: number): string {
  return `${grams.toFixed(1).replace('.', ',')} g`;
}

export function formatMl(ml: number): string {
  if (ml >= 1000) return `${(ml / 1000).toFixed(2).replace('.', ',')} l`;
  return `${Math.round(ml)} ml`;
}

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultSessionLabel(startedAt: number): string {
  const d = new Date(startedAt);
  const weekday = d.toLocaleDateString('de-DE', { weekday: 'short' });
  const date = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  return `${weekday}, ${date}`;
}

export function defaultWakeUpAt(nowMs: number): number {
  const d = new Date(nowMs);
  const wake = new Date(d);
  if (d.getHours() >= 18) {
    wake.setDate(wake.getDate() + 1);
  }
  wake.setHours(9, 30, 0, 0);
  if (wake.getTime() <= nowMs + 2 * 3_600_000) {
    wake.setTime(nowMs + 8 * 3_600_000);
  }
  return wake.getTime();
}
