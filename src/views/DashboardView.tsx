import { useState } from 'react';
import {
  evaluateWaterAdvice,
  forecastHangover,
  previewExtraDrink,
  summarizePersonalHangoverHistory,
} from '../core/calc';
import {
  defaultWakeUpAt,
  formatGrams,
  formatMl,
  formatPermille,
  formatPermilleRange,
  formatTime,
} from '../core/format';
import type {
  BacSummary,
  DrinkEntry,
  DrinkTemplate,
  Profile,
  Session,
  TomorrowPlan,
  WaterEntry,
} from '../core/types';
import { BacChart } from '../components/BacChart';
import {
  IconAlert,
  IconClose,
  IconDrop,
  IconMoon,
  IconRepeat,
  IconUndo,
} from '../components/Icons';

interface DashboardViewProps {
  profile: Profile;
  session: Session | null;
  pastSessions: Session[];
  allDrinks: DrinkEntry[];
  drinks: DrinkEntry[];
  waters: WaterEntry[];
  templates: DrinkTemplate[];
  summary: BacSummary;
  nowMs: number;
  onAddDrink: (tpl: DrinkTemplate, withFood: boolean) => void;
  onRepeatLast: () => void;
  onUndoLast: () => void;
  onAddWater: (volumeMl: number) => void;
  onUpdateSessionPlan: (wakeUpAt: number, plan: TomorrowPlan) => void;
  onEndSession: () => void;
  onGoDrinks: () => void;
}

function toTimeInputValue(epochMs: number): string {
  const d = new Date(epochMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseTimeToNextEpoch(hhmm: string, nowMs: number): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return defaultWakeUpAt(nowMs);
  const target = new Date(nowMs);
  target.setHours(h, m, 0, 0);
  if (target.getTime() <= nowMs + 15 * 60_000) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export function DashboardView({
  profile,
  session,
  pastSessions,
  allDrinks,
  drinks,
  waters,
  templates,
  summary,
  nowMs,
  onAddDrink,
  onRepeatLast,
  onUndoLast,
  onAddWater,
  onUpdateSessionPlan,
  onEndSession,
  onGoDrinks,
}: DashboardViewProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewTplId, setPreviewTplId] = useState<string>(templates[0]?.id ?? '');
  const [previewWithFood, setPreviewWithFood] = useState(false);
  const [showHangover, setShowHangover] = useState(false);

  const lastDrink = drinks.length > 0 ? drinks[drinks.length - 1] : null;
  const waterAdvice = evaluateWaterAdvice(summary, waters, nowMs);
  const totalWaterMl = waters.reduce((s, w) => s + w.volumeMl, 0);

  const wakeUpAt = session?.wakeUpAt ?? defaultWakeUpAt(nowMs);
  const plan: TomorrowPlan = session?.tomorrowPlan ?? 'normal';
  const personalStats = summarizePersonalHangoverHistory(pastSessions, allDrinks, profile);
  const hangover =
    drinks.length > 0
      ? forecastHangover(drinks, waters, profile, wakeUpAt, plan, nowMs, personalStats)
      : null;

  const previewTemplate = templates.find((t) => t.id === previewTplId) ?? templates[0] ?? null;
  const preview =
    previewOpen && previewTemplate
      ? previewExtraDrink(
          drinks,
          {
            volumeMl: previewTemplate.volumeMl,
            abvPercent: previewTemplate.abvPercent,
            withFood: previewWithFood,
          },
          profile,
          nowMs,
        )
      : null;

  const highRisk = summary.now.mid >= 2.0 || summary.peak.high >= 2.5;
  const elevated = !highRisk && (summary.now.mid >= 1.2 || summary.peak.high >= 1.6);

  return (
    <>
      {/* Hero current estimate */}
      <section className="hero">
        <div className="hero-label">
          <span>Aktuelle Schätzung</span>
          {session && <span className="dim">{session.label}</span>}
        </div>
        <div className="hero-value">
          {formatPermille(summary.now.mid)}
          <span className="hero-unit">‰</span>
        </div>
        <div className="hero-range">
          Spanne {formatPermilleRange(summary.now.low, summary.now.high)}
        </div>

        <div className="stats-row">
          <div>
            <div className="stat-label">Höchstwert (ca. {formatTime(summary.peak.timeMs)})</div>
            <div className="stat-value">
              {drinks.length > 0 ? formatPermilleRange(summary.peak.low, summary.peak.high) : '–'}
            </div>
          </div>
          <div>
            <div className="stat-label">Voraussichtlich 0,0 ‰</div>
            <div className="stat-value">
              {summary.zero.expectedMs ? `ca. ${formatTime(summary.zero.expectedMs)}` : '–'}
            </div>
            {summary.zero.earliestMs && summary.zero.latestMs && (
              <div className="stat-sub">
                {formatTime(summary.zero.earliestMs)}–{formatTime(summary.zero.latestMs)}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Safety warnings (no driving clearance, ever) */}
      {highRisk && (
        <div className="alert alert-danger" role="alert">
          <IconAlert size={20} />
          <div>
            <strong>Hoher Schätzwert.</strong> Bitte Trinkpause einlegen und nicht allein bleiben.
            Bei Nicht-Ansprechbarkeit sofort <strong>112</strong> rufen und stabile Seitenlage.
          </div>
        </div>
      )}
      {elevated && (
        <div className="alert alert-warn" role="alert">
          <IconAlert size={20} />
          <div>
            <strong>Deutliche Beeinträchtigung wahrscheinlich.</strong> Schätzung, kein Messgerät.
            Mach langsam und pass auf dich auf.
          </div>
        </div>
      )}

      {/* Main SVG chart */}
      <section className="panel">
        <BacChart
          summary={summary}
          drinks={drinks}
          waters={waters}
          nowMs={nowMs}
          previewSummary={preview?.after ?? null}
        />
      </section>

      {/* One-handed primary actions */}
      <section className="form-stack">
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={lastDrink ? onRepeatLast : onGoDrinks}
          >
            <IconRepeat size={18} />
            {lastDrink ? 'Nochmal das Gleiche' : 'Drink erfassen'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (!previewTplId && templates[0]) setPreviewTplId(templates[0].id);
              setPreviewOpen(true);
            }}
          >
            Noch einer?
          </button>
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onUndoLast}
            disabled={!lastDrink}
          >
            <IconUndo size={16} />
            Letzten entfernen
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onAddWater(300)}
          >
            <IconDrop size={16} />
            + Wasser (0,3 l)
          </button>
        </div>
      </section>

      {/* Honest water assessment */}
      <section className="panel-tight">
        <div className="section-title" style={{ marginBottom: 6 }}>
          Zwischenwasser ({formatMl(totalWaterMl)})
        </div>
        <div style={{ fontWeight: 560, marginBottom: 4 }}>{waterAdvice.headline}</div>
        <div className="small muted">{waterAdvice.detail}</div>
      </section>

      {/* Hangover forecast */}
      {hangover && (
        <section className="panel">
          <div className="toggle-row" style={{ padding: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconMoon size={18} />
              <span style={{ fontWeight: 580 }}>Kater-Prognose</span>
            </div>
            <span
              className={`risk-pill ${
                hangover.risk === 'niedrig'
                  ? 'risk-low'
                  : hangover.risk === 'mittel'
                  ? 'risk-mid'
                  : 'risk-high'
              }`}
            >
              {hangover.risk}
            </span>
          </div>

          <div className="small muted" style={{ marginTop: 10 }}>
            Restalkohol um {formatTime(wakeUpAt)}:{' '}
            <strong style={{ color: 'var(--text)' }}>
              {formatPermilleRange(hangover.residualAtWake.low, hangover.residualAtWake.high)}
            </strong>
          </div>

          <ul style={{ margin: '10px 0 0', paddingLeft: 18 }} className="small muted">
            {hangover.reasons.map((r, i) => (
              <li key={i} style={{ marginBottom: 4 }}>
                {r}
              </li>
            ))}
          </ul>

          <button
            type="button"
            className="btn btn-ghost btn-sm btn-block"
            style={{ marginTop: 12 }}
            onClick={() => setShowHangover((v) => !v)}
          >
            {showHangover ? 'Einstellungen ausblenden' : 'Aufstehzeit & Plan anpassen'}
          </button>

          {showHangover && (
            <div className="form-grid" style={{ marginTop: 12 }}>
              <div className="field">
                <label htmlFor="wakeup-input">Aufstehzeit</label>
                <input
                  id="wakeup-input"
                  type="time"
                  value={toTimeInputValue(wakeUpAt)}
                  onChange={(e) =>
                    onUpdateSessionPlan(parseTimeToNextEpoch(e.target.value, nowMs), plan)
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="plan-select">Plan für morgen</label>
                <select
                  id="plan-select"
                  value={plan}
                  onChange={(e) =>
                    onUpdateSessionPlan(wakeUpAt, e.target.value as TomorrowPlan)
                  }
                >
                  <option value="entspannt">Entspannt</option>
                  <option value="normal">Normal</option>
                  <option value="wichtig">Wichtiger Termin</option>
                </select>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Compact evening log */}
      {drinks.length > 0 && (
        <section className="panel">
          <div className="toggle-row" style={{ padding: '0 0 8px' }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              Heute ({drinks.length} Drinks · {formatGrams(summary.totalGrams)})
            </h2>
            {session && (
              <button
                type="button"
                className="small muted"
                style={{ textDecoration: 'underline' }}
                onClick={onEndSession}
              >
                Abend beenden
              </button>
            )}
          </div>
          <div className="list">
            {[...drinks]
              .reverse()
              .slice(0, 6)
              .map((d) => (
                <div key={d.id} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{d.name}</div>
                    <div className="list-row-meta tabular">
                      {formatTime(d.timestamp)} · {formatMl(d.volumeMl)} ·{' '}
                      {d.abvPercent.toFixed(1).replace('.', ',')} % · {formatGrams(d.alcoholGrams)}
                      {d.withFood ? ' · mit Essen' : ''}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      <div className="disclaimer-footer">
        Nur eine rechnerische Schätzung (Widmark/Watson), kein Messgerät. Bitte triff keine
        Entscheidungen zur Fahrtüchtigkeit auf Basis dieser App.
      </div>

      {/* "Noch einer?" preview modal */}
      {previewOpen && (
        <div className="modal-backdrop" onClick={() => setPreviewOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Noch einer? (Vorschau)</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Schließen"
                onClick={() => setPreviewOpen(false)}
              >
                <IconClose size={20} />
              </button>
            </div>

            <div className="form-stack">
              <div className="field">
                <label htmlFor="preview-drink">Getränk</label>
                <select
                  id="preview-drink"
                  value={previewTemplate?.id ?? ''}
                  onChange={(e) => setPreviewTplId(e.target.value)}
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.abvPercent.toFixed(1).replace('.', ',')} %)
                    </option>
                  ))}
                </select>
              </div>

              <div className="toggle-row" style={{ padding: 0 }}>
                <span className="small muted">Aufnahme</span>
                <div className="switch">
                  <button
                    type="button"
                    className={!previewWithFood ? 'active' : ''}
                    onClick={() => setPreviewWithFood(false)}
                  >
                    Ohne Essen
                  </button>
                  <button
                    type="button"
                    className={previewWithFood ? 'active' : ''}
                    onClick={() => setPreviewWithFood(true)}
                  >
                    Mit Essen
                  </button>
                </div>
              </div>

              {preview && (
                <div className="stats-row" style={{ marginTop: 4 }}>
                  <div>
                    <div className="stat-label">Neuer Höchstwert</div>
                    <div className="stat-value">
                      {formatPermilleRange(preview.after.peak.low, preview.after.peak.high)}
                    </div>
                    <div className="stat-sub">
                      ca. {formatTime(preview.after.peak.timeMs)} (+
                      {formatGrams(preview.addedGrams)})
                    </div>
                  </div>
                  <div>
                    <div className="stat-label">Neuer Zeitpunkt 0,0 ‰</div>
                    <div className="stat-value">
                      {preview.after.zero.expectedMs
                        ? `ca. ${formatTime(preview.after.zero.expectedMs)}`
                        : '–'}
                    </div>
                    {preview.after.zero.earliestMs && preview.after.zero.latestMs && (
                      <div className="stat-sub">
                        {formatTime(preview.after.zero.earliestMs)}–
                        {formatTime(preview.after.zero.latestMs)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="btn-row" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPreviewOpen(false)}
                >
                  Lieber nicht
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (previewTemplate) onAddDrink(previewTemplate, previewWithFood);
                    setPreviewOpen(false);
                  }}
                >
                  Trotzdem erfassen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
