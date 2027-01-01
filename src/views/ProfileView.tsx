import { useRef, useState } from 'react';
import { watsonTotalBodyWaterL, widmarkR } from '../core/calc';
import { buildExportData, importExportData } from '../core/db';
import type { Profile, Sex } from '../core/types';
import { IconCheck, IconDownload, IconUpload } from '../components/Icons';

interface ProfileViewProps {
  profile: Profile;
  onSaveProfile: (profile: Profile) => void;
  onAfterImport: () => void;
}

export function ProfileView({ profile, onSaveProfile, onAfterImport }: ProfileViewProps) {
  const [weightKg, setWeightKg] = useState(String(profile.weightKg));
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [age, setAge] = useState(String(profile.age));
  const [sex, setSex] = useState<Sex>(profile.sex);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [ioMsg, setIoMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const previewProfile: Profile = {
    id: 1,
    weightKg: Math.max(30, Number(weightKg) || profile.weightKg),
    heightCm: Math.max(120, Number(heightCm) || profile.heightCm),
    age: Math.max(16, Number(age) || profile.age),
    sex,
    updatedAt: Date.now(),
  };

  const tbw = watsonTotalBodyWaterL(previewProfile);
  const r = widmarkR(previewProfile);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(previewProfile);
    setSavedMsg('Profil lokal gespeichert.');
    setTimeout(() => setSavedMsg(null), 2500);
  };

  const handleExport = async () => {
    const data = await buildExportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const date = new Date().toISOString().slice(0, 10);
    a.download = `katerkatastrophe-export-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setIoMsg('JSON-Export heruntergeladen.');
  };

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await importExportData(parsed);
      onAfterImport();
      setIoMsg(`Import fertig: ${res.sessions} Abende, ${res.drinks} Drinks, ${res.waters} Wasser.`);
    } catch (err) {
      setIoMsg(err instanceof Error ? err.message : 'Import fehlgeschlagen.');
    }
  };

  return (
    <>
      <section className="panel">
        <h2 className="section-title">Dein Profil</h2>
        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="prof-weight">Gewicht (kg)</label>
              <input
                id="prof-weight"
                type="number"
                min="30"
                max="250"
                step="0.5"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="prof-height">Größe (cm)</label>
              <input
                id="prof-height"
                type="number"
                min="120"
                max="230"
                step="1"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="prof-age">Alter (Jahre)</label>
              <input
                id="prof-age"
                type="number"
                min="16"
                max="110"
                step="1"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="prof-sex">Geschlecht (Watson)</label>
              <select
                id="prof-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as Sex)}
              >
                <option value="m">Männlich</option>
                <option value="w">Weiblich</option>
              </select>
            </div>
          </div>

          <div className="small muted tabular">
            Körperwasser (Watson): <strong style={{ color: 'var(--text)' }}>{tbw.toFixed(1).replace('.', ',')} l</strong> · Widmark-Faktor r ≈{' '}
            <strong style={{ color: 'var(--text)' }}>{r.toFixed(2).replace('.', ',')}</strong>
          </div>

          <button type="submit" className="btn btn-primary btn-block">
            <IconCheck size={18} />
            Speichern
          </button>
          {savedMsg && <div className="small" style={{ color: 'var(--accent)' }}>{savedMsg}</div>}
        </form>
      </section>

      <section className="panel">
        <h2 className="section-title">Daten Export & Import</h2>
        <p className="small muted" style={{ margin: '0 0 12px' }}>
          Alle Daten liegen ausschließlich lokal in deinem Browser (IndexedDB). Kein Server, kein
          Konto.
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={handleExport}>
            <IconDownload size={18} />
            JSON-Export
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileRef.current?.click()}
          >
            <IconUpload size={18} />
            JSON-Import
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = '';
            }}
          />
        </div>
        {ioMsg && (
          <div className="small muted" style={{ marginTop: 10 }}>
            {ioMsg}
          </div>
        )}
      </section>

      <section className="panel-tight">
        <h2 className="section-title" style={{ marginBottom: 6 }}>
          Wichtige Hinweise
        </h2>
        <p className="small muted" style={{ margin: '0 0 6px' }}>
          Diese App berechnet nur eine grobe Schätzung (Widmark mit Watson-Körperwasser, Abbau
          0,1–0,2 ‰/h). Sie ist kein Messgerät und ersetzt keinen Atem- oder Bluttest.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          Im Notfall (jemand ist nicht ansprechbar, atmet auffällig oder erbricht im Liegen):
          sofort <strong style={{ color: 'var(--text)' }}>112</strong> rufen und in die stabile
          Seitenlage bringen.
        </p>
      </section>
    </>
  );
}
