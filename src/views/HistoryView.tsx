import { useState } from 'react';
import {
  calculateBac,
  HANGOVER_SYMPTOM_LABELS,
  summarizePersonalHangoverHistory,
} from '../core/calc';
import {
  formatDateShort,
  formatGrams,
  formatMl,
  formatPermilleRange,
  formatTime,
} from '../core/format';
import type { DrinkEntry, HangoverSymptom, Profile, Session, WaterEntry } from '../core/types';
import { BacChart } from '../components/BacChart';
import { IconTrash } from '../components/Icons';

interface HistoryViewProps {
  profile: Profile;
  sessions: Session[];
  allDrinks: DrinkEntry[];
  allWaters: WaterEntry[];
  onUpdateHangover: (
    sessionId: string,
    patch: Pick<Session, 'hadHangover' | 'hangoverRating' | 'hangoverSymptoms' | 'hangoverNote'>,
  ) => void;
  onDeleteSession: (sessionId: string) => void;
}

const SYMPTOM_KEYS = Object.keys(HANGOVER_SYMPTOM_LABELS) as HangoverSymptom[];

export function HistoryView({
  profile,
  sessions,
  allDrinks,
  allWaters,
  onUpdateHangover,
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
  const personalStats = summarizePersonalHangoverHistory(sessions, allDrinks, profile);

  if (sessions.length === 0) {
    return (
      <section className="panel">
        <h2 className="section-title">Rückblick</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Sobald du deinen ersten Abend erfasst und beendet hast, erscheint er hier mit Graph und
          Kater-/Symptom-Rückmeldung für den Folgetag.
        </p>
      </section>
    );
  }

  const toggleSymptom = (sym: HangoverSymptom) => {
    if (!selected) return;
    const current = selected.hangoverSymptoms ?? [];
    const next = current.includes(sym)
      ? current.filter((x) => x !== sym)
      : [...current, sym];
    onUpdateHangover(selected.id, {
      hadHangover: true,
      hangoverRating: selected.hangoverRating && selected.hangoverRating > 0 ? selected.hangoverRating : 4,
      hangoverSymptoms: next,
    });
  };

  return (
    <>
      {personalStats.ratedCount > 0 && (
        <section className="panel-tight">
          <div className="section-title" style={{ marginBottom: 4 }}>
            Dein Muster ({personalStats.ratedCount}{' '}
            {personalStats.ratedCount === 1 ? 'Abend' : 'Abende'} bewertet)
          </div>
          <div className="small muted">
            {personalStats.avgGramsPerKgWithHangover !== null
              ? `Kater trat bisher im Schnitt ab ca. ${personalStats.avgGramsPerKgWithHangover.toFixed(1).replace('.', ',')} g/kg Alkohol auf.`
              : 'Bisher keine Abende mit Kater gemeldet.'}
            {personalStats.topSymptoms.length > 0 && (
              <>
                {' '}
                Häufigste Symptome:{' '}
                <strong style={{ color: 'var(--text)' }}>
                  {personalStats.topSymptoms
                    .map((s) => HANGOVER_SYMPTOM_LABELS[s.symptom])
                    .join(', ')}
                </strong>
                .
              </>
            )}
          </div>
        </section>
      )}

      <section className="panel">
        <h2 className="section-title">Abende</h2>
        <div className="list">
          {sessions.map((s) => {
            const ds = allDrinks.filter((d) => d.sessionId === s.id);
            const sum = calculateBac(ds, profile, s.endedAt ?? Date.now());
            const active = selected?.id === s.id;
            const statusText =
              s.hadHangover === false
                ? 'kein Kater'
                : s.hangoverRating !== undefined
                ? `Kater ${s.hangoverRating}/10`
                : null;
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
                    {statusText ? ` · ${statusText}` : ''}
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
            <h2 className="section-title">Nächster Tag: Kater & Symptome</h2>
            <p className="small muted" style={{ margin: '0 0 12px' }}>
              Fließt ab dem 2. bewerteten Abend automatisch in deine persönliche Kater-Prognose ein.
            </p>

            <div className="btn-row" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`btn btn-sm ${selected.hadHangover === false ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() =>
                  onUpdateHangover(selected.id, {
                    hadHangover: false,
                    hangoverRating: 0,
                    hangoverSymptoms: [],
                  })
                }
              >
                Kein Kater
              </button>
              <button
                type="button"
                className={`btn btn-sm ${selected.hadHangover === true ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() =>
                  onUpdateHangover(selected.id, {
                    hadHangover: true,
                    hangoverRating:
                      selected.hangoverRating && selected.hangoverRating > 0
                        ? selected.hangoverRating
                        : 4,
                    hangoverSymptoms: selected.hangoverSymptoms ?? [],
                  })
                }
              >
                Ja, hatte Kater
              </button>
            </div>

            {selected.hadHangover === true && (
              <div className="form-stack">
                <div>
                  <div className="small muted" style={{ marginBottom: 6 }}>
                    Stärke (0–10)
                  </div>
                  <div className="rating-grid">
                    {Array.from({ length: 11 }, (_, n) => (
                      <button
                        key={n}
                        type="button"
                        className={`rating-btn ${selected.hangoverRating === n ? 'active' : ''}`}
                        onClick={() =>
                          onUpdateHangover(selected.id, {
                            hadHangover: n > 0,
                            hangoverRating: n,
                            hangoverSymptoms: n > 0 ? selected.hangoverSymptoms ?? [] : [],
                          })
                        }
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="small muted" style={{ marginBottom: 6 }}>
                    Welche Symptome?
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {SYMPTOM_KEYS.map((sym) => {
                      const active = (selected.hangoverSymptoms ?? []).includes(sym);
                      return (
                        <button
                          key={sym}
                          type="button"
                          className={`chip ${active ? 'active' : ''}`}
                          onClick={() => toggleSymptom(sym)}
                        >
                          {HANGOVER_SYMPTOM_LABELS[sym]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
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
