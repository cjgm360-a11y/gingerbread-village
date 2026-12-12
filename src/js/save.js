// Local save. Two separate keys: game progress, and private calendar notes.
// Notes never leave this browser: they are not part of exports, postcards or the repo.
const KEY = 'gingerbread-village:v2';
const NOTES_KEY = 'gingerbread-village:notes';

export function defaultSave() {
  return {
    v: 2,
    started: false,
    houses: {},            // id -> 1 once a gift was delivered
    lampS: 0,              // how far along the course the street lamps have been lit
    gates: [],             // gate indices lit by ice-lake puzzles
    lights: { sledrun: false, ice: false, cookie: false },
    run: { best: 0, bestDelivered: 0, runs: 0, bestCombo: 0 },
    ice: { solved: [], stars: {}, daily: '' },
    cookies: [],           // { shape, img } (img is a small data URL)
    advent: {},            // seasonYear -> [day,...]
    finale: { seen: 0 },
    unlocks: { ribbon: false },
    settings: { sound: true, music: true, quality: 'auto' },
    player: null,          // { x, z, heading }
    trail: '',
    hints: {},
  };
}
function merge(base, data) {
  for (const k of Object.keys(data || {})) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && data[k] && typeof data[k] === 'object' && !Array.isArray(data[k])) merge(base[k], data[k]);
    else base[k] = data[k];
  }
  return base;
}
const store = () => { try { return window.localStorage; } catch { return null; } };

export function loadSave() {
  const s = store();
  try {
    const raw = s && s.getItem(KEY);
    if (raw) return merge(defaultSave(), JSON.parse(raw));
  } catch { /* corrupted save: start fresh */ }
  return defaultSave();
}
let pending = null;
export function writeSave(state, { now = false } = {}) {
  const s = store(); if (!s) return false;
  const doWrite = () => {
    pending = null;
    try { s.setItem(KEY, JSON.stringify(state)); return true; }
    catch {
      // quota: drop the heaviest optional data and retry
      try { const lite = { ...state, trail: '' }; s.setItem(KEY, JSON.stringify(lite)); return true; } catch { return false; }
    }
  };
  if (now) { if (pending) clearTimeout(pending); return doWrite(); }
  if (!pending) pending = setTimeout(doWrite, 400);
  return true;
}
export function resetSave() {
  const s = store(); if (s) s.removeItem(KEY);
  return defaultSave();
}
export function loadNotes() {
  const s = store();
  try { return JSON.parse((s && s.getItem(NOTES_KEY)) || '{}') || {}; } catch { return {}; }
}
export function writeNote(key, text) {
  const s = store(); if (!s) return;
  const n = loadNotes();
  if (text && text.trim()) n[key] = text.slice(0, 2000); else delete n[key];
  s.setItem(NOTES_KEY, JSON.stringify(n));
}
