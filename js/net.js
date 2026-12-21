// Connexions : salons en direct (Claude ou pair à pair) et services partagés (Claude db ou Firebase).
// Rien n'est simulé : chaque méthode renvoie null / false quand le service n'est pas joignable.

export const STANDALONE = !globalThis.claude?.use;

/* ---------- salons pair à pair (site autonome) ---------- */
const ICE = [{urls: 'stun:stun.l.google.com:19302'}, {urls: 'stun:global.stun.twilio.com:3478'},
  {urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject'},
  {urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject'},
  {urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject'}];
export const PeerRoom = {
  join(name, host) {
    return new Promise((res, rej) => {
      if (!globalThis.Peer) return rej({code: 'unavailable'});
      const hid = 'hpquiz-' + name, opts = {config: {iceServers: ICE}};
      const peer = host ? new Peer(hid, opts) : new Peer(opts);
      const pres = {}, conns = new Map();
      let me = null, hs = [], snap = [], hc = null, done = false;
      const ok = v => { done = true; res(v); }, ko = e => { if (!done) { done = true; try { peer.destroy(); } catch (x) {} rej(e); } };
      const fire = () => { snap = Object.entries(pres).map(([p, presence]) => ({peer: p, presence, sameTab: p === me, isMe: p === me, kind: 'viewer', by: null, guest: false})); hs.forEach(h => setTimeout(() => h({peers: snap}))); };
      const cast = () => { const m = {t: 'all', all: pres}; for (const c of conns.values()) if (c.open) try { c.send(m); } catch (x) {} };
      const api = {
        presence(p) { const c = {...(pres[me] || {}), ...p}; for (const k in p) if (p[k] === null) delete c[k]; pres[me] = JSON.parse(JSON.stringify(c)); if (host) cast(); else if (hc?.open) hc.send({t: 'p', p: pres[me]}); fire(); return Promise.resolve(); },
        peers: () => snap,
        onPeers(h) { hs.push(h); setTimeout(() => h({peers: snap})); return () => { hs = hs.filter(x => x !== h); }; },
        leave() { hs = []; try { peer.destroy(); } catch (x) {} return Promise.resolve(); }
      };
      peer.on('error', e => ko({code: e.type === 'unavailable-id' ? 'taken' : e.type === 'peer-unavailable' ? 'nohost' : e.type}));
      peer.on('open', id => {
        me = id; pres[id] = {};
        if (host) {
          peer.on('connection', c => {
            c.on('open', () => { conns.set(c.peer, c); cast(); });
            c.on('data', d => { if (d && d.t === 'p' && d.p && typeof d.p === 'object' && JSON.stringify(d.p).length < 6000) { pres[c.peer] = d.p; cast(); fire(); } });
            c.on('close', () => { conns.delete(c.peer); delete pres[c.peer]; cast(); fire(); });
          });
          ok(api);
        } else {
          hc = peer.connect(hid, {reliable: true});
          const to = setTimeout(() => ko({code: 'nohost'}), 15000);
          hc.on('open', () => { clearTimeout(to); hc.send({t: 'p', p: pres[id]}); ok(api); });
          hc.on('data', d => { if (d && d.t === 'all' && d.all && typeof d.all === 'object') { const mine = pres[id]; for (const k in pres) delete pres[k]; Object.assign(pres, d.all); pres[id] = mine; fire(); } });
          hc.on('close', () => { for (const k in pres) if (k !== id) delete pres[k]; fire(); });
        }
      });
    });
  }
};
const load = src => new Promise((ok, ko) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = ko; document.head.appendChild(x); });

/** Salons : namespace Claude « room » dans l'artefact, PeerJS sur le site. */
export async function getRooms() {
  if (!STANDALONE) {
    try { const r = await globalThis.claude.use('room'); return r ? {join: (n) => r.join(n), kind: 'claude'} : null; } catch (e) { return null; }
  }
  try { if (!globalThis.Peer) await load('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'); return {join: PeerRoom.join, kind: 'p2p'}; } catch (e) { return null; }
}

/* ---------- services partagés ---------- */
/**
 * cloud = {kind, uid, names(ids), subscribeTop(cb), pushBest(score, prof), subscribeDaily(day, cb), submitDaily(day, data, prof),
 *          houseCup(), report(r), loadPrivate(), savePrivate(obj)}
 */
export async function getCloud() {
  return STANDALONE ? firebaseCloud() : claudeCloud();
}

async function claudeCloud() {
  const C = globalThis.claude;
  try {
    const [db, user] = await Promise.all([C.use('db'), C.use('user')]);
    if (!db || !user) return null;
    const uid = await user.id(); if (!uid) return null;
    const names = async ids => { try { const ps = await user.profiles(ids); return Object.fromEntries(ids.map(i => [i, ps?.[i]?.name || ''])); } catch (e) { return {}; } };
    const priv = db.doc('data/users/' + uid + '/hpquiz2');
    return {
      kind: 'claude', uid, names,
      subscribeTop(cb) {
        return db.collection('scores').orderBy('best', 'desc').limit(20).onSnapshot(async sn => {
          const rows = sn.docs.map(d => d.data()).filter(r => r && r.u && typeof r.best === 'number');
          const nm = await names(rows.map(r => r.u));
          cb(rows.map(r => ({id: r.u, name: nm[r.u] || 'Sorcier anonyme', best: r.best, house: r.house || null, av: r.av | 0, me: r.u === uid})));
        }, () => cb(null));
      },
      async pushBest(best, p) { await db.doc('scores/' + uid).set({u: uid, best, t: Date.now(), house: p.house || null, av: p.avatar | 0}); return true; },
      subscribeDaily(day, cb) {
        return db.collection('dailyscores').where('d', '==', day).onSnapshot(async sn => {
          const rows = sn.docs.map(d => d.data()).filter(r => r && r.u && typeof r.s === 'number').sort((a, b) => b.s - a.s || a.t - b.t).slice(0, 20);
          const nm = await names(rows.map(r => r.u));
          cb(rows.map(r => ({id: r.u, name: nm[r.u] || 'Sorcier anonyme', score: r.s, ok: r.ok, house: r.house || null, av: r.av | 0, me: r.u === uid})));
        }, () => cb(null));
      },
      async submitDaily(day, d, p) { await db.doc('dailyscores/' + uid).set({u: uid, d: day, s: d.score, ok: d.ok, t: Date.now(), house: p.house || null, av: p.avatar | 0}); return true; },
      async houseCup() {
        const sn = await db.collection('scores').orderBy('best', 'desc').limit(500).get();
        return cupFrom(sn.docs.map(d => d.data()));
      },
      async report(r) { await db.collection('reports').doc(Date.now().toString(36) + Math.random().toString(36).slice(2, 7)).set({...r, u: uid, t: Date.now()}); return true; },
      async loadPrivate() { const s = await priv.get(); return s.exists ? s.data() : null; },
      async loadLegacy() { const s = await db.doc('data/users/' + uid + '/hpquiz').get(); return s.exists ? s.data() : null; },
      async savePrivate(o) { await priv.set(JSON.parse(JSON.stringify(o))); return true; }
    };
  } catch (e) { return null; }
}

function cupFrom(rows) {
  const c = {};
  for (const r of rows) if (r && r.house && typeof r.best === 'number') { const v = c[r.house] || (c[r.house] = {pts: 0, n: 0}); v.pts += r.best; v.n++; }
  return {houses: c, sample: rows.length};
}

async function firebaseCloud() {
  try {
    await load('firebase-config.js');
    const cfg = globalThis.FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey || !cfg.projectId) return null;
    const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
    await load(base + 'firebase-app-compat.js');
    await Promise.all([load(base + 'firebase-auth-compat.js'), load(base + 'firebase-firestore-compat.js')]);
    const fb = globalThis.firebase, app = fb.initializeApp(cfg), fs = fb.firestore(app);
    const uid = (await fb.auth(app).signInAnonymously()).user.uid;
    const clean = s => String(s || '').slice(0, 24) || 'Sorcier anonyme';
    const scoreDoc = (best, p, full) => full ? {name: clean(p.name), best, t: Date.now(), house: p.house || '', avatar: p.avatar | 0} : {name: clean(p.name), best, t: Date.now()};
    return {
      kind: 'firebase', uid, names: async () => ({}),
      subscribeTop(cb) {
        return fs.collection('scores').orderBy('best', 'desc').limit(20).onSnapshot(sn => {
          cb(sn.docs.map(d => ({id: d.id, ...d.data()})).filter(r => typeof r.best === 'number').map(r => ({id: r.id, name: clean(r.name), best: r.best, house: r.house || null, av: r.avatar | 0, me: r.id === uid})));
        }, () => cb(null));
      },
      async pushBest(best, p) {
        const ref = fs.collection('scores').doc(uid);
        try { await ref.set(scoreDoc(best, p, true)); } catch (e) { await ref.set(scoreDoc(best, p, false)); } // règles d'origine : sans maison
        return true;
      },
      subscribeDaily(day, cb) {
        return fs.collection('daily').doc(day).collection('scores').orderBy('score', 'desc').limit(20).onSnapshot(sn => {
          cb(sn.docs.map(d => ({id: d.id, ...d.data()})).map(r => ({id: r.id, name: clean(r.name), score: r.score, ok: r.ok, house: r.house || null, av: r.avatar | 0, me: r.id === uid})));
        }, () => cb(null));
      },
      async submitDaily(day, d, p) {
        await fs.collection('daily').doc(day).collection('scores').doc(uid).set({name: clean(p.name), score: d.score, ok: d.ok, t: Date.now(), house: p.house || '', avatar: p.avatar | 0});
        return true;
      },
      async houseCup() { const sn = await fs.collection('scores').orderBy('best', 'desc').limit(500).get(); return cupFrom(sn.docs.map(d => d.data())); },
      async report(r) { await fs.collection('reports').add({qid: String(r.qid).slice(0, 40), reason: String(r.reason).slice(0, 40), note: String(r.note || '').slice(0, 500), t: Date.now(), uid}); return true; },
      loadPrivate: async () => null, savePrivate: async () => false
    };
  } catch (e) { return null; }
}

/* ---------- IA (artefact Claude uniquement) ---------- */
export async function getSample() {
  if (STANDALONE) return null;
  try { return await globalThis.claude.use('sample'); } catch (e) { return null; }
}
