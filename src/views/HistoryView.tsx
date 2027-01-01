import { useState } from 'react';
import { calculateBac } from '../core/calc';
import {
  formatDateShort,
  formatGrams,
  formatMl,
  formatPermilleRange,
  formatTime,
} from '../core/format';
import type { DrinkEntry, Profile, Session, WaterEntry } from '../core/types';
import { BacChart } from '../components/BacChart';
import { IconTrash } from '../components/Icons';

interface HistoryViewProps {
  profile: Profile;
  sessions: Session[];
  allDrinks: DrinkEntry[];
  allWaters: WaterEntry[];
  onRateHangover: (sessionId: string, rating: number) => void;
  onDeleteSession: (sessionId: string) => void;
}

export function HistoryView({
  profile,
  sessions,
  allDrinks,
  allWaters,
  onRateHangover,
  onDeleteSession,
}: HistoryViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    sessions[0]?.id ?? null,
  );

  const selected = sessions.find((s) => s.id === selectedId) ?? sessions[0] ?? null;
  const sDrinks = selected ? allDrinks.filter((d) => d.sessionId === selected.id) : [];
  const sWaters = selected ? allWaters.filter((w) => w.sessionId === selected.id) : [];
  const summary = selected
    ? calculateBac(sDrinks, profile, selected.endedAt ?? Date.now())
    : null;
  const totalWater = sWaters.reduce((sum, w) => sum + w.volumeMl, 0);

  if (sessions.length === 0) {
    return (
      <section className="panel">
        <h2 className="section-title">Rückblick</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Sobald du deinen ersten Abend erfasst hast, erscheint er hier mit Graph und
          Kater-Bewertung für den Folgetag.
        </p>
      </section>
    );
  }

  return (
    <>
      <section className="panel">
        <h2 className="section-title">Abende</h2>
        <div className="list">
          {sessions.map((s) => {
            const ds = allDrinks.filter((d) => d.sessionId === s.id);
            const sum = calculateBac(ds, profile, s.endedAt ?? Date.now());
            const active = selected?.id === s.id;
            return (
              <div
                key={s.id}
                className="list-row"
                style={{ cursor: 'pointer' }}
                onClick={() => setSelectedId(s.id)}
              >
                <div className="list-row-main">
                  <div
                    className="list-row-title"
                    style={{ color: active ? 'var(--accent)' : 'var(--text)' }}
                  >
                    {s.label || formatDateShort(s.startedAt)}
                  </div>
                  <div className="list-row-meta tabular">
                    {ds.length} Drinks · Peak{' '}
                    {ds.length > 0 ? formatPermilleRange(sum.peak.low, sum.peak.high) : '0,00 ‰'}
                    {s.hangoverRating !== undefined ? ` · Kater ${s.hangoverRating}/10` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Abend löschen"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Abend „${s.label}“ wirklich löschen?`)) {
                      onDeleteSession(s.id);
                    }
                  }}
                >
                  <IconTrash size={17} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {selected && summary && (
        <>
          <section className="panel">
            <div className="toggle-row" style={{ padding: '0 0 10px' }}>
              <h2 className="section-title" style={{ margin: 0 }}>
                {selected.label}
              </h2>
              <span className="small muted tabular">
                {formatGrams(summary.totalGrams)} · Wasser {formatMl(totalWater)}
              </span>
            </div>
            <BacChart
              summary={summary}
              drinks={sDrinks}
              waters={sWaters}
              nowMs={selected.endedAt ?? Date.now()}
              isPast
              height={210}
            />
          </section>

          <section className="panel">
            <h2 className="section-title">Kater am Folgetag (0–10)</h2>
            <p className="small muted" style={{ margin: '0 0 12px' }}>
              0 = nichts gemerkt, 10 = richtig mies. Rein für deinen eigenen Überblick.
            </p>
            <div className="rating-grid">
              {Array.from({ length: 11 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  className={`rating-btn ${selected.hangoverRating === n ? 'active' : ''}`}
                  onClick={() => onRateHangover(selected.id, n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </section>

          {sDrinks.length > 0 && (
            <section className="panel">
              <h2 className="section-title">Drinks ({sDrinks.length})</h2>
              <div className="list">
                {sDrinks.map((d) => (
                  <div key={d.id} className="list-row">
                    <div className="list-row-main">
                      <div className="list-row-title">{d.name}</div>
                      <div className="list-row-meta tabular">
                        {formatTime(d.timestamp)} · {formatMl(d.volumeMl)} ·{' '}
                        {d.abvPercent.toFixed(1).replace('.', ',')} %
                      </div>
                    </div>
                    <span className="small muted tabular">{formatGrams(d.alcoholGrams)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
