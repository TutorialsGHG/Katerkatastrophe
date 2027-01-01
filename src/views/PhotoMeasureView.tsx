import { useMemo, useRef, useState } from 'react';
import { alcoholGrams, glassVolumeAtHeight } from '../core/calc';
import { DEFAULT_ROI, detectFillLine, loadImageToCanvasData } from '../core/fillDetect';
import { formatGrams, formatMl } from '../core/format';
import type { GlassTemplate } from '../core/types';
import { IconAlert, IconCamera, IconCheck } from '../components/Icons';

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
}

interface SpiritPreset {
  id: string;
  label: string;
  abv: number;
}

const SPIRIT_PRESETS: SpiritPreset[] = [
  { id: 'vodka', label: 'Vodka', abv: 37.5 },
  { id: 'rum', label: 'Rum', abv: 40 },
  { id: 'gin', label: 'Gin', abv: 40 },
  { id: 'korn', label: 'Korn', abv: 32 },
  { id: 'whisky', label: 'Whisky', abv: 40 },
  { id: 'likoer', label: 'Likör', abv: 15 },
];

const SIMPLE_GLASSES: GlassTemplate[] = [
  {
    id: 'simple-small',
    name: 'Klein',
    volumeMl: 250,
    bottomDiameterMm: 62,
    topDiameterMm: 74,
    heightMm: 105,
  },
  {
    id: 'simple-normal',
    name: 'Normal',
    volumeMl: 350,
    bottomDiameterMm: 62,
    topDiameterMm: 78,
    heightMm: 138,
  },
  {
    id: 'simple-big',
    name: 'Groß',
    volumeMl: 500,
    bottomDiameterMm: 64,
    topDiameterMm: 90,
    heightMm: 145,
  },
];

function GlassStencil({ glass }: { glass: GlassTemplate }) {
  const { topY, bottomY, topHalfW, bottomHalfW } = DEFAULT_ROI;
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
      <div className="photo-line-handle" style={{ top: `${linePercent}%`, height: 40, marginTop: -20 }}>
        <div className="photo-line-bar" style={{ height: 3 }} />
        <span className="photo-line-tag" style={{ fontSize: '0.82rem', padding: '4px 9px' }}>
          {Math.round(ml)} ml
        </span>
      </div>
    </div>
  );
}

export function PhotoMeasureView({
  withFoodDefault,
  onAddMeasuredDrink,
}: PhotoMeasureViewProps) {
  const [spiritId, setSpiritId] = useState<string>(
    () => (typeof localStorage !== 'undefined' && localStorage.getItem('kater_last_spirit')) || 'vodka',
  );
  const [sizeId, setSizeId] = useState<string>(
    () => (typeof localStorage !== 'undefined' && localStorage.getItem('kater_last_glass')) || 'simple-normal',
  );
  const [withFood, setWithFood] = useState(withFoodDefault);

  const [photo1, setPhoto1] = useState<PhotoState | null>(null);
  const [photo2, setPhoto2] = useState<PhotoState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const input1Ref = useRef<HTMLInputElement | null>(null);
  const input2Ref = useRef<HTMLInputElement | null>(null);

  const spirit = SPIRIT_PRESETS.find((s) => s.id === spiritId) ?? SPIRIT_PRESETS[0];
  const glass = SIMPLE_GLASSES.find((g) => g.id === sizeId) ?? SIMPLE_GLASSES[1];

  const selectSpirit = (id: string) => {
    setSpiritId(id);
    if (typeof localStorage !== 'undefined') localStorage.setItem('kater_last_spirit', id);
  };

  const selectSize = (id: string) => {
    setSizeId(id);
    if (typeof localStorage !== 'undefined') localStorage.setItem('kater_last_glass', id);
  };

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
        });
      } else {
        const minH = photo1 ? Math.min(0.9, photo1.heightFraction + 0.03) : 0.05;
        const res = detectFillLine(imageData, DEFAULT_ROI, photo1?.imageData ?? null, minH, 0.98);
        setPhoto2({
          dataUrl,
          imageData,
          heightFraction: res.heightFraction,
          confident: res.confident,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Foto konnte nicht geladen werden.');
    } finally {
      setBusy(false);
    }
  };

  const result = useMemo(() => {
    if (!photo1) return null;
    const spiritMl = glassVolumeAtHeight(glass, photo1.heightFraction);
    const totalMl = photo2
      ? Math.max(spiritMl, glassVolumeAtHeight(glass, photo2.heightFraction))
      : glass.volumeMl;
    const grams = alcoholGrams(spiritMl, spirit.abv);
    const effectiveAbv = totalMl > 0 ? (grams / (totalMl * 0.8)) * 100 : spirit.abv;
    return { spiritMl, totalMl, grams, effectiveAbv };
  }, [glass, photo1, photo2, spirit.abv]);

  const handleQuickLog = (cl: number, label: string) => {
    onAddMeasuredDrink({
      name: `${spirit.label}-Mische ${label}`,
      volumeMl: cl * 10,
      abvPercent: spirit.abv,
      withFood,
    });
  };

  const handleLogPhoto = () => {
    if (!result) return;
    onAddMeasuredDrink({
      name: `${spirit.label}-Mische (Foto)`,
      volumeMl: Math.round(result.totalMl),
      abvPercent: Number(result.effectiveAbv.toFixed(1)),
      withFood,
    });
    setPhoto1(null);
    setPhoto2(null);
  };

  return (
    <>
      {/* 1-tap spirit + glass size (no typing, no mm, remembered automatically) */}
      <section className="panel">
        <h2 className="section-title">Was ist im Glas?</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {SPIRIT_PRESETS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`chip ${spirit.id === s.id ? 'active' : ''}`}
              style={{ width: '100%', padding: '0 8px', minHeight: 44 }}
              onClick={() => selectSpirit(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="small dim" style={{ marginTop: 8 }}>
          Automatisch {spirit.abv.toString().replace('.', ',')} % Vol. angenommen.
        </div>
      </section>

      {/* Instant party shortcut: NO photo needed */}
      <section className="panel">
        <h2 className="section-title">Schnell ohne Foto</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flexDirection: 'column', gap: 2, padding: '10px 6px', minHeight: 68 }}
            onClick={() => handleQuickLog(2, 'schwach')}
          >
            <span style={{ fontWeight: 600 }}>Schwach</span>
            <span className="small dim">2 cl</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flexDirection: 'column', gap: 2, padding: '10px 6px', minHeight: 68 }}
            onClick={() => handleQuickLog(4, 'normal')}
          >
            <span style={{ fontWeight: 600 }}>Normal</span>
            <span className="small dim">4 cl</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flexDirection: 'column', gap: 2, padding: '10px 6px', minHeight: 68 }}
            onClick={() => handleQuickLog(6, 'stark')}
          >
            <span style={{ fontWeight: 600 }}>Stark</span>
            <span className="small dim">6 cl</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="alert alert-danger">
          <IconAlert size={18} />
          <div>{error}</div>
        </div>
      )}

      {/* Simple photo flow */}
      <section className="panel">
        <div className="toggle-row" style={{ padding: '0 0 10px' }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            Oder per Foto
          </h2>
          <div className="switch">
            <button type="button" className={!withFood ? 'active' : ''} onClick={() => setWithFood(false)}>
              Leer
            </button>
            <button type="button" className={withFood ? 'active' : ''} onClick={() => setWithFood(true)}>
              Gegessen
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
          {SIMPLE_GLASSES.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`chip ${glass.id === g.id ? 'active' : ''}`}
              style={{ width: '100%', minHeight: 42 }}
              onClick={() => selectSize(g.id)}
            >
              {g.name}
            </button>
          ))}
        </div>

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
            className="btn btn-primary btn-block"
            style={{ minHeight: 56 }}
            disabled={busy}
            onClick={() => input1Ref.current?.click()}
          >
            <IconCamera size={20} />
            {busy ? 'Analysiere …' : 'Foto 1: Nur der Schnaps'}
          </button>
        ) : (
          <div className="form-stack">
            <div className="toggle-row" style={{ padding: 0 }}>
              <span className="small muted">Linie auf die Füllhöhe tippen/ziehen</span>
              <button
                type="button"
                className="small muted"
                style={{ textDecoration: 'underline' }}
                onClick={() => input1Ref.current?.click()}
              >
                Neu
              </button>
            </div>
            {!photo1.confident && (
              <div className="alert alert-warn">
                <IconAlert size={18} />
                <div>Unsicher erkannt – kurz auf die richtige Höhe tippen.</div>
              </div>
            )}
            <DraggableStage
              photo={photo1}
              glass={glass}
              label="Foto 1 Schnaps"
              onChangeHeight={(u) =>
                setPhoto1((prev) => (prev ? { ...prev, heightFraction: u, confident: true } : prev))
              }
            />
          </div>
        )}

        <div className="small dim" style={{ marginTop: 10 }}>
          Fotos werden nicht gespeichert. Formkorrektur läuft automatisch im Hintergrund.
        </div>
      </section>

      {photo1 && (
        <section className="panel">
          <div className="toggle-row" style={{ padding: '0 0 8px' }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              Foto 2 (optional): Aufgefüllt
            </h2>
            {photo2 && (
              <button
                type="button"
                className="small muted"
                style={{ textDecoration: 'underline' }}
                onClick={() => input2Ref.current?.click()}
              >
                Neu
              </button>
            )}
          </div>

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
              Foto 2: Mit Mische voll
            </button>
          ) : (
            <div className="form-stack">
              {!photo2.confident && (
                <div className="alert alert-warn">
                  <IconAlert size={18} />
                  <div>Unsicher erkannt – kurz auf die Gesamthöhe tippen.</div>
                </div>
              )}
              <DraggableStage
                photo={photo2}
                glass={glass}
                label="Foto 2 aufgefüllt"
                onChangeHeight={(u) =>
                  setPhoto2((prev) => (prev ? { ...prev, heightFraction: u, confident: true } : prev))
                }
              />
            </div>
          )}
        </section>
      )}

      {result && (
        <section className="panel">
          <div className="stats-row" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
            <div>
              <div className="stat-label">{spirit.label} (Foto 1)</div>
              <div className="stat-value">{formatMl(result.spiritMl)}</div>
              <div className="stat-sub">{formatGrams(result.grams)} Alkohol</div>
            </div>
            <div>
              <div className="stat-label">Gesamt</div>
              <div className="stat-value">{formatMl(result.totalMl)}</div>
              <div className="stat-sub">
                ca. {result.effectiveAbv.toFixed(1).replace('.', ',')} % Vol.
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ marginTop: 14, minHeight: 54 }}
            onClick={handleLogPhoto}
          >
            <IconCheck size={18} />
            Speichern & Fotos verwerfen
          </button>
        </section>
      )}
    </>
  );
}
