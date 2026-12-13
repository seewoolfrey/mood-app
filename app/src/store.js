// Check-ins live on the device only, in IndexedDB. One record per date + slot.
// Shape: { id: 'YYYY-MM-DD|morning', date, slot, mood, at }

const DB = 'mood-tap', STORE = 'checkins', VERSION = 1;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const result = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}

export const deviceStore = {
  all: () => tx('readonly', (s) => s.getAll()),
  put: (date, slot, mood) => tx('readwrite', (s) => s.put({ id: `${date}|${slot}`, date, slot, mood, at: new Date().toISOString() })),
  remove: (date, slot) => tx('readwrite', (s) => s.delete(`${date}|${slot}`)),
  replaceAll: (records) => tx('readwrite', (s) => {
    s.clear();
    for (const r of records) s.put({ id: `${r.date}|${r.slot}`, date: r.date, slot: r.slot, mood: r.mood, at: r.at || null });
  }),
};

/** In-memory store for the ?demo view: nothing is saved. */
export function memoryStore(seed) {
  const map = new Map(seed.map((r) => [`${r.date}|${r.slot}`, { ...r, id: `${r.date}|${r.slot}` }]));
  return {
    all: async () => [...map.values()],
    put: async (date, slot, mood) => { map.set(`${date}|${slot}`, { id: `${date}|${slot}`, date, slot, mood }); },
    remove: async (date, slot) => { map.delete(`${date}|${slot}`); },
    replaceAll: async () => { throw new Error('Import is off in the demo.'); },
  };
}

const MOODS = new Set(['up', 'fine', 'down']), SLOT_SET = new Set(['morning', 'evening']);

/** Validate an imported file's contents. Returns clean records or throws with a readable message. */
export function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("That file isn't a Traffic Light Mood export."); }
  const list = Array.isArray(data) ? data : data && data.checkins;
  if (!Array.isArray(list)) throw new Error("That file isn't a Traffic Light Mood export.");
  const out = list.filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && SLOT_SET.has(r.slot) && MOODS.has(r.mood));
  if (!out.length && list.length) throw new Error('No check-ins in that file could be read.');
  return out.map(({ date, slot, mood, at }) => ({ date, slot, mood, at: typeof at === 'string' ? at : null }));
}
