// data.js — the store. Browser IndexedDB is the source of truth for this build
// (Supabase was swapped out per the owner's decision to keep it key-free / offline-native).
// Small hand-rolled promise wrapper — no external dependency, works fully offline.

const DB_NAME = 'rebuild-protocol';
const DB_VERSION = 1;

/** Object stores that hold user-generated rows (program/exercises/subs live in program.js as seed). */
const STORES = {
  sessions:   { keyPath: 'id', indexes: [['date', 'date'], ['status', 'status']] },
  setLogs:    { keyPath: 'id', indexes: [['sessionId', 'sessionId'], ['exerciseId', 'exerciseId']] },
  painLogs:   { keyPath: 'id', indexes: [['sessionId', 'sessionId'], ['exerciseId', 'exerciseId']] },
  swaps:      { keyPath: 'id', indexes: [['sessionId', 'sessionId'], ['exerciseId', 'exerciseId']] },
  bodyweight: { keyPath: 'date' },
  nutrition:  { keyPath: 'date' },
  settings:   { keyPath: 'key' },
};

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: cfg.keyPath });
          for (const [idxName, idxKey] of cfg.indexes || []) {
            store.createIndex(idxName, idxKey, { unique: false });
          }
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

function tx(store, mode) {
  return openDB().then((db) => db.transaction(store, mode).objectStore(store));
}
const done = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

/** Monotonic-ish id without external deps (time + random suffix). */
export function newId(prefix = 'r') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export const db = {
  async put(store, value) { return done((await tx(store, 'readwrite')).put(value)); },
  async get(store, key) { return done((await tx(store, 'readonly')).get(key)); },
  async all(store) { return done((await tx(store, 'readonly')).getAll()); },
  async delete(store, key) { return done((await tx(store, 'readwrite')).delete(key)); },
  async byIndex(store, index, value) {
    const os = await tx(store, 'readonly');
    return done(os.index(index).getAll(value));
  },
  async clear(store) { return done((await tx(store, 'readwrite')).clear()); },
};

// --- Settings (units, increments, progression mode, phase config) ---
const DEFAULT_SETTINGS = {
  units: 'lb',
  progressionMode: 'auto',   // 'auto' | 'manual'
  barWeight: 45,
  weeksInOverride: null,      // if set, forces weeksIn for the engine
  phaseStartDate: null,       // ISO date the phase began; drives weeksIn
  appName: 'Rebuild Protocol',
};

export async function getSettings() {
  const rows = await db.all('settings');
  const merged = { ...DEFAULT_SETTINGS };
  for (const r of rows) merged[r.key] = r.value;
  return merged;
}
export async function setSetting(key, value) { return db.put('settings', { key, value }); }

/** Weeks into the phase, from phaseStartDate (or override), min 1. */
export async function weeksInPhase(refDate = new Date()) {
  const s = await getSettings();
  if (typeof s.weeksInOverride === 'number') return Math.max(1, s.weeksInOverride);
  if (!s.phaseStartDate) return 1;
  const weeks = Math.floor((refDate.getTime() - Date.parse(s.phaseStartDate)) / (7 * 86400000)) + 1;
  return Math.max(1, weeks);
}

// --- Convenience reads used across screens ---
export async function getSessionsSorted() {
  const s = await db.all('sessions');
  return s.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.startedAt || 0) - (a.startedAt || 0));
}
export async function getSetLogsFor(sessionId) { return db.byIndex('setLogs', 'sessionId', sessionId); }
export async function getPainLogsFor(sessionId) { return db.byIndex('painLogs', 'sessionId', sessionId); }
export async function getSwapsFor(sessionId) { return db.byIndex('swaps', 'sessionId', sessionId); }

/** All completed sessions with logs joined — used by history, charts, exports. */
export async function getFullHistory() {
  const sessions = await getSessionsSorted();
  const out = [];
  for (const sess of sessions) {
    out.push({
      session: sess,
      sets: await getSetLogsFor(sess.id),
      pains: await getPainLogsFor(sess.id),
      swaps: await getSwapsFor(sess.id),
    });
  }
  return out;
}

/**
 * Most recent completed performance for one exercise (feeds the progression engine).
 * @returns {{reps:number[], completed:boolean[], rpe:number[], weight:number|null, pain:{score:number,sharp:boolean}|null, date:string}|null}
 */
export async function lastPerformance(exerciseId, beforeSessionId = null) {
  const sessions = (await getSessionsSorted()).filter((s) => s.status === 'completed');
  for (const s of sessions) {
    if (beforeSessionId && s.id === beforeSessionId) continue;
    const sets = (await getSetLogsFor(s.id)).filter((x) => x.exerciseId === exerciseId).sort((a, b) => a.setIndex - b.setIndex);
    if (!sets.length) continue;
    const pains = (await getPainLogsFor(s.id)).filter((x) => x.exerciseId === exerciseId);
    const pain = pains.length
      ? { score: Math.max(...pains.map((p) => p.score || 0)), sharp: pains.some((p) => p.sharp) }
      : null;
    return {
      reps: sets.map((x) => x.reps ?? 0),
      completed: sets.map((x) => !!x.completed),
      rpe: sets.map((x) => x.rpe).filter((r) => typeof r === 'number'),
      weight: sets.reduce((mx, x) => Math.max(mx, x.weight || 0), 0) || null,
      pain,
      date: s.date,
    };
  }
  return null;
}

/** Danger op guard is handled in the UI; this just wipes user data (keeps seed constants intact). */
export async function resetAllData() {
  for (const store of Object.keys(STORES)) await db.clear(store);
}
