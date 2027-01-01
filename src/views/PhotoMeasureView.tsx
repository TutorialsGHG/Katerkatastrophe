import { useMemo, useRef, useState } from 'react';
import { alcoholGrams, glassVolumeAtHeight } from '../core/calc';
import { DEFAULT_ROI, detectFillLine, loadImageToCanvasData } from '../core/fillDetect';
import { formatGrams, formatMl, makeId } from '../core/format';
import type { GlassTemplate } from '../core/types';
import { IconAlert, IconCamera, IconCheck, IconPlus } from '../components/Icons';

interface PhotoMeasureViewProps {
  glasses: GlassTemplate[];
  withFoodDefault: boolean;
  onSaveGlass: (glass: GlassTemplate) => void;
  onAddMeasuredDrink: (drink: {
    name: string;
    volumeMl: number;
    abvPercent: number;
    withFood: boolean;
  }) => void;
}

interface PhotoState {
  dataUrl: string;
  imageData: ImageData;
  heightFraction: number;
  confident: boolean;
  autoDetected: boolean;
}

function GlassStencil({ glass }: { glass: GlassTemplate }) {
  const { topY, bottomY, topHalfW, bottomHalfW } = DEFAULT_ROI;
  // Slightly mirror actual taper ratio clamped to reasonable visual width
  const ratio = Math.min(1.5, Math.max(0.65, glass.bottomDiameterMm / Math.max(1, glass.topDiameterMm)));
  const bHalf = Math.min(topHalfW, bottomHalfW * (ratio / 0.85));

  const xTL = (0.5 - topHalfW) * 100;
  const xTR = (0.5 + topHalfW) * 100;
  const xBL = (0.5 - bHalf) * 100;
  const xBR = (0.5 + bHalf) * 100;
  const yT = topY * 100;
  const yB = bottomY * 100;

  return (
    <svg className="photo-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polygon
        points={`${xTL},${yT} ${xTR},${yT} ${xBR},${yB} ${xBL},${yB}`}
        fill="none"
        stroke="#f3ede6"
        strokeOpacity="0.65"
        strokeWidth="0.6"
        strokeDasharray="2 1.5"
      />
      <line x1={xTL} y1={yT} x2={xTR} y2={yT} stroke="#f3ede6" strokeOpacity="0.85" strokeWidth="0.8" />
      <line x1={xBL} y1={yB} x2={xBR} y2={yB} stroke="#f3ede6" strokeOpacity="0.85" strokeWidth="0.8" />
    </svg>
  );
}

function DraggableStage({
  photo,
  glass,
  label,
  onChangeHeight,
}: {
  photo: PhotoState;
  glass: GlassTemplate;
  label: string;
  onChangeHeight: (u: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const updateFromClientY = (clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const normY = (clientY - rect.top) / rect.height;
    const u = (DEFAULT_ROI.bottomY - normY) / (DEFAULT_ROI.bottomY - DEFAULT_ROI.topY);
    onChangeHeight(Math.min(1, Math.max(0, u)));
  };

  const linePercent =
    (DEFAULT_ROI.bottomY - photo.heightFraction * (DEFAULT_ROI.bottomY - DEFAULT_ROI.topY)) * 100;
  const ml = glassVolumeAtHeight(glass, photo.heightFraction);

  return (
    <div
      ref={stageRef}
      className="photo-stage"
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        updateFromClientY(e.clientY);
      }}
      onPointerMove={(e) => {
        if (dragging.current) updateFromClientY(e.clientY);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
    >
      <img src={photo.dataUrl} alt={label} draggable={false} />
      <GlassStencil glass={glass} />
      <div className="photo-line-handle" style={{ top: `${linePercent}%` }}>
        <div className="photo-line-bar" />
        <span className="photo-line-tag">{Math.round(ml)} ml</span>
      </div>
    </div>
  );
}

export function PhotoMeasureView({
  glasses,
  withFoodDefault,
  onSaveGlass,
  onAddMeasuredDrink,
}: PhotoMeasureViewProps) {
  const [glassId, setGlassId] = useState(glasses[0]?.id ?? '');
  const [spiritName, setSpiritName] = useState('Vodka / Mische');
  const [spiritAbv, setSpiritAbv] = useState('37.5');
  const [withFood, setWithFood] = useState(withFoodDefault);

  const [photo1, setPhoto1] = useState<PhotoState | null>(null);
  const [photo2, setPhoto2] = useState<PhotoState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showNewGlass, setShowNewGlass] = useState(false);
  const [ngName, setNgName] = useState('');
  const [ngVol, setNgVol] = useState('400');
  const [ngBot, setNgBot] = useState('60');
  const [ngTop, setNgTop] = useState('80');
  const [ngHeight, setNgHeight] = useState('140');

  const input1Ref = useRef<HTMLInputElement | null>(null);
  const input2Ref = useRef<HTMLInputElement | null>(null);

  const glass = glasses.find((g) => g.id === glassId) ?? glasses[0];

  const handleFile = async (slot: 1 | 2, file: File) => {
    setBusy(true);
    setError(null);
    try {
      const { imageData, dataUrl } = await loadImageToCanvasData(file);
      if (slot === 1) {
        const res = detectFillLine(imageData, DEFAULT_ROI, null, 0.03, 0.7);
        setPhoto1({
          dataUrl,
          imageData,
          heightFraction: res.heightFraction,
          confident: res.confident,
          autoDetected: true,
        });
      } else {
        const minH = photo1 ? Math.min(0.9, photo1.heightFraction + 0.03) : 0.05;
        const res = detectFillLine(
          imageData,
          DEFAULT_ROI,
          photo1?.imageData ?? null,
          minH,
          0.98,
        );
        setPhoto2({
          dataUrl,
          imageData,
          heightFraction: res.heightFraction,
          confident: res.confident,
          autoDetected: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Foto konnte nicht verarbeitet werden.');
    } finally {
      setBusy(false);
    }
  };

  const result = useMemo(() => {
    if (!glass || !photo1) return null;
    const spiritMl = glassVolumeAtHeight(glass, photo1.heightFraction);
    const totalMl = photo2 ? Math.max(spiritMl, glassVolumeAtHeight(glass, photo2.heightFraction)) : spiritMl;
    const abv = Math.max(0, Math.min(100, Number(spiritAbv) || 0));
    const grams = alcoholGrams(spiritMl, abv);
    const effectiveAbv = totalMl > 0 ? (grams / (totalMl * 0.8)) * 100 : abv;
    return { spiritMl, totalMl, grams, effectiveAbv, spiritAbvNum: abv };
  }, [glass, photo1, photo2, spiritAbv]);

  const handleLog = () => {
    if (!result) return;
    onAddMeasuredDrink({
      name: `${spiritName.trim() || 'Mische'} (Foto)`,
      volumeMl: Math.round(result.totalMl),
      abvPercent: Number(result.effectiveAbv.toFixed(1)),
      withFood,
    });
    // Discard photos from memory right away
    setPhoto1(null);
    setPhoto2(null);
  };

  const handleAddGlass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ngName.trim()) return;
    const created: GlassTemplate = {
      id: makeId(),
      name: ngName.trim(),
      volumeMl: Math.max(20, Number(ngVol) || 300),
      bottomDiameterMm: Math.max(10, Number(ngBot) || 60),
      topDiameterMm: Math.max(10, Number(ngTop) || 70),
      heightMm: Math.max(20, Number(ngHeight) || 120),
    };
    onSaveGlass(created);
    setGlassId(created.id);
    setShowNewGlass(false);
    setNgName('');
  };

  return (
    <>
      <section className="panel">
        <div className="toggle-row" style={{ padding: '0 0 10px' }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            1. Glas & Spirituose
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowNewGlass((v) => !v)}
          >
            <IconPlus size={15} />
            Eigenes Glas
          </button>
        </div>

        <div className="form-stack">
          <div className="field">
            <label htmlFor="pm-glass">Glasvorlage (mit Formkorrektur)</label>
            <select
              id="pm-glass"
              value={glass?.id ?? ''}
              onChange={(e) => setGlassId(e.target.value)}
            >
              {glasses.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} (Ø {g.bottomDiameterMm}→{g.topDiameterMm} mm)
                </option>
              ))}
            </select>
          </div>

          {showNewGlass && (
            <form className="form-stack" onSubmit={handleAddGlass} style={{ paddingTop: 6 }}>
              <div className="field">
                <label htmlFor="ng-name">Name des Glases</label>
                <input
                  id="ng-name"
                  required
                  value={ngName}
                  onChange={(e) => setNgName(e.target.value)}
                  placeholder="z. B. WG-Longdrink"
                />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="ng-vol">Volumen (ml)</label>
                  <input id="ng-vol" type="number" min="20" value={ngVol} onChange={(e) => setNgVol(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ng-h">Höhe (mm)</label>
                  <input id="ng-h" type="number" min="20" value={ngHeight} onChange={(e) => setNgHeight(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ng-bot">Ø Boden (mm)</label>
                  <input id="ng-bot" type="number" min="10" value={ngBot} onChange={(e) => setNgBot(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ng-top">Ø Rand (mm)</label>
                  <input id="ng-top" type="number" min="10" value={ngTop} onChange={(e) => setNgTop(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="btn btn-secondary btn-sm">
                Glas speichern
              </button>
            </form>
          )}

          <div className="form-grid">
            <div className="field">
              <label htmlFor="pm-name">Spirituose</label>
              <input
                id="pm-name"
                value={spiritName}
                onChange={(e) => setSpiritName(e.target.value)}
                placeholder="z. B. Vodka"
              />
            </div>
            <div className="field">
              <label htmlFor="pm-abv">Vol.-% Spirituose</label>
              <input
                id="pm-abv"
                type="number"
                min="1"
                max="96"
                step="0.1"
                value={spiritAbv}
                onChange={(e) => setSpiritAbv(e.target.value)}
              />
            </div>
          </div>

          <div className="toggle-row" style={{ padding: 0 }}>
            <span className="small muted">Aufnahme</span>
            <div className="switch">
              <button type="button" className={!withFood ? 'active' : ''} onClick={() => setWithFood(false)}>
                Ohne Essen
              </button>
              <button type="button" className={withFood ? 'active' : ''} onClick={() => setWithFood(true)}>
                Mit Essen
              </button>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="alert alert-danger">
          <IconAlert size={18} />
          <div>{error}</div>
        </div>
      )}

      {/* Photo 1: Spirit only (no ice) */}
      <section className="panel">
        <div className="toggle-row" style={{ padding: '0 0 8px' }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            2. Foto 1: Nur Spirituose (ohne Eis)
          </h2>
          {photo1 && (
            <button type="button" className="small muted" onClick={() => input1Ref.current?.click()}>
              Neu
            </button>
          )}
        </div>
        <p className="small muted" style={{ margin: '0 0 12px' }}>
          Glas möglichst gerade in die Umriss-Schablone halten. Fotos werden nicht gespeichert.
        </p>

        <input
          ref={input1Ref}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(1, f);
            e.target.value = '';
          }}
        />

        {!photo1 ? (
          <button
            type="button"
            className="btn btn-secondary btn-block"
            disabled={busy}
            onClick={() => input1Ref.current?.click()}
          >
            <IconCamera size={18} />
            {busy ? 'Analysiere …' : 'Foto 1 aufnehmen / wählen'}
          </button>
        ) : (
          <div className="form-stack">
            {!photo1.confident && (
              <div className="alert alert-warn">
                <IconAlert size={18} />
                <div>
                  Erkennung unsicher – bitte zieh die Linie per Finger genau auf die Füllhöhe der
                  Spirituose.
                </div>
              </div>
            )}
            <DraggableStage
              photo={photo1}
              glass={glass}
              label="Foto 1 Spirituose"
              onChangeHeight={(u) =>
                setPhoto1((prev) => (prev ? { ...prev, heightFraction: u, confident: true } : prev))
              }
            />
          </div>
        )}
      </section>

      {/* Photo 2: With mixer */}
      {photo1 && (
        <section className="panel">
          <div className="toggle-row" style={{ padding: '0 0 8px' }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              3. Foto 2: Mit Mischgetränk
            </h2>
            {photo2 && (
              <button type="button" className="small muted" onClick={() => input2Ref.current?.click()}>
                Neu
              </button>
            )}
          </div>
          <p className="small muted" style={{ margin: '0 0 12px' }}>
            Optional für die Gesamtmenge. Alkoholmenge kommt allein aus Foto 1.
          </p>

          <input
            ref={input2Ref}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(2, f);
              e.target.value = '';
            }}
          />

          {!photo2 ? (
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={busy}
              onClick={() => input2Ref.current?.click()}
            >
              <IconCamera size={18} />
              {busy ? 'Analysiere …' : 'Foto 2 aufnehmen / wählen'}
            </button>
          ) : (
            <div className="form-stack">
              {!photo2.confident && (
                <div className="alert alert-warn">
                  <IconAlert size={18} />
                  <div>
                    Erkennung unsicher – bitte die Linie manuell auf die gesamte Füllhöhe ziehen.
                  </div>
                </div>
              )}
              <DraggableStage
                photo={photo2}
                glass={glass}
                label="Foto 2 mit Mischgetränk"
                onChangeHeight={(u) =>
                  setPhoto2((prev) => (prev ? { ...prev, heightFraction: u, confident: true } : prev))
                }
              />
            </div>
          )}
        </section>
      )}

      {/* Result */}
      {result && (
        <section className="panel">
          <h2 className="section-title">Ergebnis (inkl. Formkorrektur)</h2>
          <div className="stats-row" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
            <div>
              <div className="stat-label">Spirituose (Foto 1)</div>
              <div className="stat-value">{formatMl(result.spiritMl)}</div>
              <div className="stat-sub">{formatGrams(result.grams)} Alkohol</div>
            </div>
            <div>
              <div className="stat-label">Gesamtmenge</div>
              <div className="stat-value">{formatMl(result.totalMl)}</div>
              <div className="stat-sub">
                ca. {result.effectiveAbv.toFixed(1).replace('.', ',')} % Vol.
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ marginTop: 14 }}
            onClick={handleLog}
          >
            <IconCheck size={18} />
            Drink erfassen & Fotos verwerfen
          </button>
        </section>
      )}
    </>
  );
}
