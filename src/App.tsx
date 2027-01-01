import { useCallback, useEffect, useMemo, useState } from 'react';
import { alcoholGrams, calculateBac } from './core/calc';
import { db, ensureSeeded } from './core/db';
import { defaultSessionLabel, defaultWakeUpAt, makeId } from './core/format';
import type {
  DrinkEntry,
  DrinkTemplate,
  GlassTemplate,
  Profile,
  Session,
  TomorrowPlan,
  WaterEntry,
} from './core/types';
import {
  IconCamera,
  IconHistory,
  IconHome,
  IconPlus,
  IconSettings,
} from './components/Icons';
import { DashboardView } from './views/DashboardView';
import { DrinksView } from './views/DrinksView';
import { PhotoMeasureView } from './views/PhotoMeasureView';
import { HistoryView } from './views/HistoryView';
import { ProfileView } from './views/ProfileView';

type Tab = 'dashboard' | 'drinks' | 'photo' | 'history' | 'profile';

const DEFAULT_PROFILE: Profile = {
  id: 1,
  weightKg: 75,
  heightCm: 178,
  age: 25,
  sex: 'm',
  updatedAt: 0,
};

export function App() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [withFoodDefault, setWithFoodDefault] = useState(false);

  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [hasSavedProfile, setHasSavedProfile] = useState(false);
  const [templates, setTemplates] = useState<DrinkTemplate[]>([]);
  const [glasses, setGlasses] = useState<GlassTemplate[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [allDrinks, setAllDrinks] = useState<DrinkEntry[]>([]);
  const [allWaters, setAllWaters] = useState<WaterEntry[]>([]);

  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);

  const showToast = useCallback((text: string, undo?: () => void) => {
    setToast({ text, undo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Refresh "now" every 30s so curve and live BAC stay current
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const reloadAll = useCallback(async () => {
    await ensureSeeded();
    const [p, tpls, gls, sess, drs, wts] = await Promise.all([
      db.profile.get(1),
      db.templates.toArray(),
      db.glasses.toArray(),
      db.sessions.orderBy('startedAt').reverse().toArray(),
      db.drinks.orderBy('timestamp').toArray(),
      db.waters.orderBy('timestamp').toArray(),
    ]);
    if (p) {
      setProfile(p);
      setHasSavedProfile(true);
    } else {
      setHasSavedProfile(false);
    }
    setTemplates(tpls);
    setGlasses(gls);
    setSessions(sess);
    setAllDrinks(drs);
    setAllWaters(wts);
    setReady(true);
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  // Active session = newest session without endedAt
  const activeSession = useMemo(
    () => sessions.find((s) => !s.endedAt) ?? null,
    [sessions],
  );

  const sessionDrinks = useMemo(
    () => (activeSession ? allDrinks.filter((d) => d.sessionId === activeSession.id) : []),
    [activeSession, allDrinks],
  );

  const sessionWaters = useMemo(
    () => (activeSession ? allWaters.filter((w) => w.sessionId === activeSession.id) : []),
    [activeSession, allWaters],
  );

  const summary = useMemo(
    () => calculateBac(sessionDrinks, profile, nowMs),
    [sessionDrinks, profile, nowMs],
  );

  const pastSessions = useMemo(
    () => sessions.filter((s) => Boolean(s.endedAt) || s.id !== activeSession?.id),
    [sessions, activeSession],
  );

  const ensureActiveSession = useCallback(async (): Promise<Session> => {
    if (activeSession) return activeSession;
    const now = Date.now();
    const created: Session = {
      id: makeId(),
      label: defaultSessionLabel(now),
      startedAt: now,
      wakeUpAt: defaultWakeUpAt(now),
      tomorrowPlan: 'normal',
    };
    await db.sessions.put(created);
    setSessions((prev) => [created, ...prev]);
    return created;
  }, [activeSession]);

  const handleAddDrinkEntry = useCallback(
    async (data: {
      name: string;
      category: DrinkEntry['category'];
      volumeMl: number;
      abvPercent: number;
      withFood: boolean;
      fromPhoto?: boolean;
    }) => {
      const session = await ensureActiveSession();
      const now = Date.now();
      const entry: DrinkEntry = {
        id: makeId(),
        sessionId: session.id,
        name: data.name,
        category: data.category,
        volumeMl: data.volumeMl,
        abvPercent: data.abvPercent,
        alcoholGrams: alcoholGrams(data.volumeMl, data.abvPercent),
        withFood: data.withFood,
        timestamp: now,
        fromPhoto: data.fromPhoto,
      };
      await db.drinks.put(entry);
      setAllDrinks((prev) => [...prev, entry]);
      setNowMs(now);
      setTab('dashboard');
      showToast(`${entry.name} erfasst`, () => {
        void db.drinks.delete(entry.id).then(() => {
          setAllDrinks((prev) => prev.filter((d) => d.id !== entry.id));
        });
      });
    },
    [ensureActiveSession, showToast],
  );

  const handleAddDrinkTemplate = useCallback(
    (tpl: DrinkTemplate, withFood: boolean) => {
      void handleAddDrinkEntry({
        name: tpl.name,
        category: tpl.category,
        volumeMl: tpl.volumeMl,
        abvPercent: tpl.abvPercent,
        withFood,
      });
    },
    [handleAddDrinkEntry],
  );

  const handleRepeatLast = useCallback(() => {
    const last = sessionDrinks[sessionDrinks.length - 1];
    if (!last) return;
    void handleAddDrinkEntry({
      name: last.name,
      category: last.category,
      volumeMl: last.volumeMl,
      abvPercent: last.abvPercent,
      withFood: last.withFood,
    });
  }, [sessionDrinks, handleAddDrinkEntry]);

  const handleUndoLast = useCallback(() => {
    const last = sessionDrinks[sessionDrinks.length - 1];
    if (!last) return;
    void db.drinks.delete(last.id).then(() => {
      setAllDrinks((prev) => prev.filter((d) => d.id !== last.id));
      showToast(`„${last.name}“ entfernt`);
    });
  }, [sessionDrinks, showToast]);

  const handleAddWater = useCallback(
    async (volumeMl: number) => {
      const session = await ensureActiveSession();
      const now = Date.now();
      const entry: WaterEntry = {
        id: makeId(),
        sessionId: session.id,
        volumeMl,
        timestamp: now,
      };
      await db.waters.put(entry);
      setAllWaters((prev) => [...prev, entry]);
      setNowMs(now);
      showToast(`Wasser (${volumeMl} ml) erfasst`, () => {
        void db.waters.delete(entry.id).then(() => {
          setAllWaters((prev) => prev.filter((w) => w.id !== entry.id));
        });
      });
    },
    [ensureActiveSession, showToast],
  );

  const handleUpdateSessionPlan = useCallback(
    async (wakeUpAt: number, plan: TomorrowPlan) => {
      const session = await ensureActiveSession();
      const updated = { ...session, wakeUpAt, tomorrowPlan: plan };
      await db.sessions.put(updated);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    },
    [ensureActiveSession],
  );

  const handleEndSession = useCallback(async () => {
    if (!activeSession) return;
    if (!confirm('Aktuellen Abend abschließen und in den Rückblick verschieben?')) return;
    const ended = { ...activeSession, endedAt: Date.now() };
    await db.sessions.put(ended);
    setSessions((prev) => prev.map((s) => (s.id === ended.id ? ended : s)));
    showToast('Abend beendet – im Rückblick findest du ihn wieder.');
  }, [activeSession, showToast]);

  const handleSaveTemplate = useCallback(async (tpl: DrinkTemplate) => {
    await db.templates.put(tpl);
    setTemplates((prev) => {
      const exists = prev.some((t) => t.id === tpl.id);
      return exists ? prev.map((t) => (t.id === tpl.id ? tpl : t)) : [...prev, tpl];
    });
  }, []);

  const handleDeleteTemplate = useCallback(async (id: string) => {
    await db.templates.delete(id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleToggleFavorite = useCallback(
    async (id: string) => {
      const target = templates.find((t) => t.id === id);
      if (!target) return;
      const updated = { ...target, favorite: !target.favorite };
      await db.templates.put(updated);
      setTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
    },
    [templates],
  );

  const handleSaveGlass = useCallback(async (glass: GlassTemplate) => {
    await db.glasses.put(glass);
    setGlasses((prev) => [...prev, glass]);
  }, []);

  const handleSaveProfile = useCallback(async (next: Profile) => {
    const saved = { ...next, id: 1, updatedAt: Date.now() };
    await db.profile.put(saved);
    setProfile(saved);
    setHasSavedProfile(true);
  }, []);

  const handleUpdateHangover = useCallback(
    async (
      sessionId: string,
      patch: Pick<Session, 'hadHangover' | 'hangoverRating' | 'hangoverSymptoms' | 'hangoverNote'>,
    ) => {
      const s = sessions.find((x) => x.id === sessionId);
      if (!s) return;
      const updated = { ...s, ...patch };
      await db.sessions.put(updated);
      setSessions((prev) => prev.map((x) => (x.id === sessionId ? updated : x)));
    },
    [sessions],
  );

  const handleDeleteSession = useCallback(async (sessionId: string) => {
    await db.transaction('rw', [db.sessions, db.drinks, db.waters], async () => {
      await db.sessions.delete(sessionId);
      await db.drinks.where('sessionId').equals(sessionId).delete();
      await db.waters.where('sessionId').equals(sessionId).delete();
    });
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setAllDrinks((prev) => prev.filter((d) => d.sessionId !== sessionId));
    setAllWaters((prev) => prev.filter((w) => w.sessionId !== sessionId));
  }, []);

  if (!ready) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <span className="muted small">Lade lokale Daten …</span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="app-brand">Katerkatastrophe</span>
        <span className="app-subnote">Schätzung · kein Messgerät</span>
      </header>

      <main className="app-main">
        {!hasSavedProfile && tab === 'dashboard' && (
          <div className="alert alert-warn">
            <div>
              <strong>Profil noch nicht hinterlegt.</strong> Bitte trage kurz Gewicht, Größe, Alter
              und Geschlecht ein, damit die Schätzung passt.{' '}
              <button
                type="button"
                style={{ textDecoration: 'underline', color: 'var(--accent)', fontWeight: 600 }}
                onClick={() => setTab('profile')}
              >
                Zum Profil
              </button>
            </div>
          </div>
        )}

        {tab === 'dashboard' && (
          <DashboardView
            profile={profile}
            session={activeSession}
            pastSessions={pastSessions}
            allDrinks={allDrinks}
            drinks={sessionDrinks}
            waters={sessionWaters}
            templates={templates}
            summary={summary}
            nowMs={nowMs}
            onAddDrink={handleAddDrinkTemplate}
            onRepeatLast={handleRepeatLast}
            onUndoLast={handleUndoLast}
            onAddWater={handleAddWater}
            onUpdateSessionPlan={handleUpdateSessionPlan}
            onEndSession={handleEndSession}
            onGoDrinks={() => setTab('drinks')}
          />
        )}

        {tab === 'drinks' && (
          <DrinksView
            templates={templates}
            withFoodDefault={withFoodDefault}
            onChangeWithFoodDefault={setWithFoodDefault}
            onAddDrink={handleAddDrinkTemplate}
            onSaveTemplate={handleSaveTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {tab === 'photo' && (
          <PhotoMeasureView
            glasses={glasses}
            withFoodDefault={withFoodDefault}
            onSaveGlass={handleSaveGlass}
            onAddMeasuredDrink={(d) =>
              void handleAddDrinkEntry({
                name: d.name,
                category: 'mische',
                volumeMl: d.volumeMl,
                abvPercent: d.abvPercent,
                withFood: d.withFood,
                fromPhoto: true,
              })
            }
          />
        )}

        {tab === 'history' && (
          <HistoryView
            profile={profile}
            sessions={pastSessions}
            allDrinks={allDrinks}
            allWaters={allWaters}
            onUpdateHangover={handleUpdateHangover}
            onDeleteSession={handleDeleteSession}
          />
        )}

        {tab === 'profile' && (
          <ProfileView
            profile={profile}
            onSaveProfile={handleSaveProfile}
            onAfterImport={() => void reloadAll()}
          />
        )}
      </main>

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Rückgängig
            </button>
          )}
        </div>
      )}

      <nav className="bottom-nav" aria-label="Hauptnavigation">
        <div className="bottom-nav-inner">
          <button
            type="button"
            className={`nav-item ${tab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            <IconHome size={20} />
            <span>Übersicht</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'drinks' ? 'active' : ''}`}
            onClick={() => setTab('drinks')}
          >
            <IconPlus size={20} />
            <span>Drink</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'photo' ? 'active' : ''}`}
            onClick={() => setTab('photo')}
          >
            <IconCamera size={20} />
            <span>Foto</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'history' ? 'active' : ''}`}
            onClick={() => setTab('history')}
          >
            <IconHistory size={20} />
            <span>Abende</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => setTab('profile')}
          >
            <IconSettings size={20} />
            <span>Profil</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
export default App;
