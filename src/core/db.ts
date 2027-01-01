import Dexie, { type Table } from 'dexie';
import { DEFAULT_DRINKS, DEFAULT_GLASSES } from './catalog';
import type {
  DrinkEntry,
  DrinkTemplate,
  ExportData,
  GlassTemplate,
  Profile,
  Session,
  WaterEntry,
} from './types';

export class KaterDb extends Dexie {
  profile!: Table<Profile, number>;
  templates!: Table<DrinkTemplate, string>;
  glasses!: Table<GlassTemplate, string>;
  sessions!: Table<Session, string>;
  drinks!: Table<DrinkEntry, string>;
  waters!: Table<WaterEntry, string>;

  constructor() {
    super('katerkatastrophe');
    this.version(1).stores({
      profile: 'id',
      templates: 'id, category, favorite',
      glasses: 'id',
      sessions: 'id, startedAt',
      drinks: 'id, sessionId, timestamp',
      waters: 'id, sessionId, timestamp',
    });
  }
}

export const db = new KaterDb();

const SEED_VERSION = '2';

export async function ensureSeeded(): Promise<void> {
  const templateCount = await db.templates.count();
  const appliedVersion =
    typeof localStorage !== 'undefined' ? localStorage.getItem('kater_seed_v') : null;

  if (templateCount === 0) {
    await db.templates.bulkPut(DEFAULT_DRINKS);
    if (typeof localStorage !== 'undefined') localStorage.setItem('kater_seed_v', SEED_VERSION);
  } else if (appliedVersion !== SEED_VERSION) {
    // Add missing defaults and refresh built-in names/favorites without touching custom drinks
    const existing = await db.templates.toArray();
    const existingMap = new Map(existing.map((t) => [t.id, t]));
    const updates: DrinkTemplate[] = [];
    for (const def of DEFAULT_DRINKS) {
      const cur = existingMap.get(def.id);
      if (!cur) {
        updates.push(def);
      } else if (!cur.isCustom) {
        updates.push({
          ...cur,
          name: def.name,
          source: def.source,
          favorite: cur.favorite || def.favorite,
        });
      }
    }
    if (updates.length > 0) {
      await db.templates.bulkPut(updates);
    }
    if (typeof localStorage !== 'undefined') localStorage.setItem('kater_seed_v', SEED_VERSION);
  }

  const glassCount = await db.glasses.count();
  if (glassCount === 0) {
    await db.glasses.bulkPut(DEFAULT_GLASSES);
  }
}

export async function buildExportData(): Promise<ExportData> {
  const [profile, templates, glasses, sessions, drinks, waters] = await Promise.all([
    db.profile.get(1),
    db.templates.toArray(),
    db.glasses.toArray(),
    db.sessions.toArray(),
    db.drinks.toArray(),
    db.waters.toArray(),
  ]);

  return {
    version: 1,
    exportedAt: Date.now(),
    profile: profile ?? null,
    templates,
    glasses,
    sessions,
    drinks,
    waters,
  };
}

export async function importExportData(raw: unknown): Promise<{
  sessions: number;
  drinks: number;
  waters: number;
}> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Ungültige JSON-Datei.');
  }
  const data = raw as Partial<ExportData>;
  if (data.version !== 1) {
    throw new Error('Nicht unterstütztes Export-Format (erwartet Version 1).');
  }
  if (!Array.isArray(data.sessions) || !Array.isArray(data.drinks) || !Array.isArray(data.waters)) {
    throw new Error('Unvollständige Export-Daten (sessions/drinks/waters fehlen).');
  }

  await db.transaction(
    'rw',
    [db.profile, db.templates, db.glasses, db.sessions, db.drinks, db.waters],
    async () => {
      if (data.profile) {
        await db.profile.put({ ...data.profile, id: 1 });
      }
      if (Array.isArray(data.templates) && data.templates.length > 0) {
        await db.templates.clear();
        await db.templates.bulkPut(data.templates);
      }
      if (Array.isArray(data.glasses) && data.glasses.length > 0) {
        await db.glasses.clear();
        await db.glasses.bulkPut(data.glasses);
      }
      await db.sessions.clear();
      await db.drinks.clear();
      await db.waters.clear();
      if (data.sessions!.length > 0) await db.sessions.bulkPut(data.sessions!);
      if (data.drinks!.length > 0) await db.drinks.bulkPut(data.drinks!);
      if (data.waters!.length > 0) await db.waters.bulkPut(data.waters!);
    },
  );

  return {
    sessions: data.sessions.length,
    drinks: data.drinks.length,
    waters: data.waters.length,
  };
}
