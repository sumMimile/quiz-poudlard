// Persistance versionnée (localStorage) et migration depuis la version 1.
// Les anciennes clés « hpquiz-v1* » ne sont jamais effacées : elles restent comme sauvegarde.
import {emptyTotals} from './engine.js';

export const KEY = 'hpquiz-v2';
const OLD = 'hpquiz-v1';
export const MAX_GAMES = 200;

export const defaultSettings = () => ({
  orig: ['livres', 'films', 'etendu', 'coulisses'], lvl: [0, 1, 2, 3], cat: [], tome: [], film: [],
  mode: 'classic', n: 20, chrono: 0, confirm: false, ai: 'after'
});
export const defaultState = () => ({
  v: 2,
  profile: {name: '', house: null, avatar: 0},
  xp: 0,
  T: emptyTotals(),
  games: [],          // historique des parties (les plus récentes en premier, 200 au plus)
  qs: {},             // état par question : n, ok, box, due, last, wrong, miss
  seen: [],           // questions déjà posées (tirage sans répétition)
  ach: {},            // succès débloqués : id → horodatage
  daily: {},          // défi quotidien : jour → {score, ok, n, t}
  settings: defaultSettings(),
  sound: {mus: true, musV: 35, sfx: true, sfxV: 70, tts: false, ttsOpts: true, ttsFb: true, ttsRate: 1, ttsVoice: ''},
  multi: {mode: 'meme', rounds: 10, speed: true, neg: false, jok: true, elim: false, team: false, pl: [{n: '', tm: 0}, {n: '', tm: 1}]},
  reports: [],
  updated: 0
});

/** Migration v1 → v2 : statistiques, erreurs, réglages, son, joueurs et pseudo. */
export function migrateV1(get) {
  const s = defaultState();
  const j = k => { try { return JSON.parse(get(k)); } catch (e) { return null; } };
  const st = j(OLD), set = j(OLD + '-s'), mc = j(OLD + '-m'), nick = j(OLD + '-nick');
  if (st) {
    s.T.n = st.total || 0; s.T.ok = st.ok || 0; s.T.bestScore = st.bestScore || 0; s.T.bestStreak = st.best || 0;
    for (const [c, v] of Object.entries(st.cat || {})) if (Array.isArray(v)) s.T.cats[c] = [v[0] | 0, v[1] | 0];
    s.seen = Array.isArray(st.seen) ? st.seen : [];
    const now = Date.now();
    for (const id of st.miss || []) s.qs[id] = {n: 1, ok: 0, box: 1, due: now, last: now, miss: 1};
  }
  if (set) {
    const S = s.settings;
    for (const k of ['orig', 'lvl', 'cat', 'tome', 'film']) if (Array.isArray(set[k])) S[k] = set[k];
    S.chrono = typeof set.chrono === 'boolean' ? (set.chrono ? 30 : 0) : (+set.chrono || 0);
    const fmt = set.fmt || (set.lives === false ? 'free' : 'lives');
    S.mode = fmt === 'lives' ? 'survival' : fmt === 'free' ? 'endless' : 'classic';
    S.n = /^n\d+$/.test(fmt) ? +fmt.slice(1) : (+set.n || 20);
    if (set.ai) S.ai = set.ai;
    if (set.snd) s.sound = {...s.sound, ...set.snd};
  }
  if (mc) s.multi = {...s.multi, ...mc};
  if (nick) { s.profile.name = nick.n || ''; s.multi.tm = nick.tm; }
  return s;
}

/** Nettoie un état lu (stockage ou serveur) : garde uniquement des valeurs attendues. */
export function sanitize(x) {
  const d = defaultState();
  if (!x || typeof x !== 'object' || x.v !== 2) return d;
  const o = {...d, ...x};
  o.profile = {...d.profile, ...(x.profile || {})};
  o.T = {...d.T, ...(x.T || {})};
  o.settings = {...d.settings, ...(x.settings || {})};
  o.sound = {...d.sound, ...(x.sound || {})};
  o.multi = {...d.multi, ...(x.multi || {})};
  for (const k of ['games', 'seen', 'reports']) if (!Array.isArray(o[k])) o[k] = [];
  for (const k of ['qs', 'ach', 'daily']) if (!o[k] || typeof o[k] !== 'object') o[k] = {};
  o.xp = Math.max(0, +o.xp || 0);
  o.games = o.games.slice(0, MAX_GAMES);
  o.settings.n = Math.min(100, Math.max(5, +o.settings.n || 20));
  o.multi.rounds = Math.min(100, Math.max(5, +o.multi.rounds || 10));
  return o;
}

export function createStore(storage = globalThis.localStorage) {
  const get = k => { try { return storage.getItem(k); } catch (e) { return null; } };
  let state;
  try { const raw = get(KEY); state = raw ? sanitize(JSON.parse(raw)) : migrateV1(get); } catch (e) { state = migrateV1(get); }
  const subs = new Set();
  let timer = null;
  const store = {
    get state() { return state; },
    /** Applique une modification et programme l'enregistrement. */
    update(fn) { fn(state); state.updated = Date.now(); clearTimeout(timer); timer = setTimeout(store.flush, 300); subs.forEach(f => f(state)); },
    flush() { clearTimeout(timer); try { storage.setItem(KEY, JSON.stringify(state)); } catch (e) {} },
    /** Remplace l'état (synchronisation serveur) si celui-ci est plus récent. */
    adopt(remote) { const r = sanitize(remote); if (r.updated > state.updated) { state = r; store.flush(); subs.forEach(f => f(state)); return true; } return false; },
    reset() { const keep = {profile: state.profile, settings: state.settings, sound: state.sound, multi: state.multi}; state = {...defaultState(), ...keep, updated: Date.now()}; store.flush(); subs.forEach(f => f(state)); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); }
  };
  return store;
}
