// Orchestre échantillonné (FluidR3_GM, licence Creative Commons Attribution 3.0) et partition originale.
// « Valse du château » : thème original en mi mineur, 3/4, quatre sections (célesta, cordes, cuivres sombres, tutti).
const B = 'audio/';
const N = {C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11};
const m = s => { const r = /^([A-G]#?)(\d)$/.exec(s); return 12 * (+r[2] + 1) + N[r[1]]; };

// Thème A (8 mesures) et thème B (8 mesures) : [note, durée en noires]
const A = [['E4', 1], ['B4', 1.5], ['A4', .5], ['G4', 1], ['F#4', 1], ['B3', 1], ['C4', 1], ['E4', 1], ['A4', 1], ['D#4', 3],
  ['E4', 1], ['B4', 1.5], ['C5', .5], ['D5', 1], ['C5', 1], ['B4', 1], ['A4', 1], ['F#4', 1], ['D#4', 1], ['E4', 3]];
const Bt = [['B3', 2], ['C4', 1], ['D#4', 2], ['E4', 1], ['F#4', 1], ['G4', 1], ['A4', 1], ['B4', 3], ['C5', 2], ['B4', 1],
  ['A4', 1], ['G4', 1], ['F#4', 1], ['E4', 1], ['D#4', 1], ['C4', 1], ['B3', 3]];
// accords par mesure : [basse, notes de l'accord]
const CH = {Em: [40, [52, 55, 59]], Am: [45, [57, 60, 64]], B7: [35, [51, 54, 57, 59]], G: [43, [55, 59, 62]], B: [35, [54, 59, 63]], C: [36, [48, 52, 55]]};
const HA = ['Em', 'Em', 'Am', 'B7', 'Em', 'G', 'B7', 'Em'], HB = ['Em', 'B7', 'Em', 'B', 'Am', 'Em', 'C', 'B7'];

/** Partition complète : liste d'événements {b (temps en noires), i (instrument), n (MIDI), d (durée), v (volume)}. */
export function score() {
  const ev = [], add = (b, i, n, d, v) => ev.push({b, i, n, d, v});
  const melody = (theme, start, inst, shift, v) => { let b = start; for (const [s, d] of theme) { add(b, inst, m(s) + shift, d, v); b += d; } };
  const harp = (bar, ch, v = .2) => { const [, c] = CH[ch]; [c[0] + 12, c[1] + 12, c[2] + 12, c[0] + 24, c[1] + 24, c[2] + 24].forEach((n, k) => add(bar * 3 + k * .5, 'orchestral_harp', n, 1.5, v)); };
  // Section 1 (mesures 0-7) : célesta seul, cordes en trémolo, harpe
  melody(A, 0, 'celesta', 12, .55);
  HA.forEach((ch, k) => { const [bs, c] = CH[ch]; add(k * 3, 'contrabass', bs, 3, .22); c.forEach(n => add(k * 3, 'tremolo_strings', n, 3, .07)); if (k % 2) harp(k, ch, .14); });
  // Section 2 (8-15) : thème aux cordes, pizzicati, cors, roulement de timbales
  melody(A, 24, 'string_ensemble_1', 12, .42); melody(A, 24, 'string_ensemble_1', 0, .3);
  HA.forEach((ch, k) => { const bar = 8 + k, [bs, c] = CH[ch]; add(bar * 3, 'pizzicato_strings', bs + 12, 1, .38); add(bar * 3 + 1, 'pizzicato_strings', c[0], 1, .25); add(bar * 3 + 2, 'pizzicato_strings', c[2], 1, .25); harp(bar, ch, .16);
    if (k === 3 || k === 7) c.slice(0, 3).forEach(n => add(bar * 3, 'french_horn', n, 3, .2)); });
  for (let s = 0; s < 12; s++) add(15 * 3 + s * .25, 'timpani', 40, .3, .1 + s * .025);
  // Section 3 (16-23) : partie sombre — cors et trombones, chœur, ostinato des violoncelles, timbales
  melody(Bt, 48, 'french_horn', 0, .42); melody(Bt, 48, 'trombone', -12, .28);
  HB.forEach((ch, k) => { const bar = 16 + k, [bs, c] = CH[ch]; c.forEach(n => add(bar * 3, 'choir_aahs', n, 3, .1));
    [0, 0, 7, 0, 6, 0].forEach((o, e) => add(bar * 3 + e * .5, 'cello', bs + 12 + o, .5, .28));
    if (k % 2 === 0) add(bar * 3, 'timpani', bs < 40 ? bs + 12 : bs, 1.5, .42); add(bar * 3, 'contrabass', bs, 3, .2); });
  // Section 4 (24-31) : tutti — thème aux cordes et au célesta, cors, harpe, final en crescendo
  melody(A, 72, 'string_ensemble_1', 12, .48); melody(A, 72, 'string_ensemble_1', 0, .32); melody(A, 72, 'celesta', 24, .25);
  HA.forEach((ch, k) => { const bar = 24 + k, [bs, c] = CH[ch]; c.slice(0, 3).forEach(n => add(bar * 3, 'french_horn', n, 3, .14)); add(bar * 3, 'contrabass', bs, 3, .26); add(bar * 3, 'cello', bs + 12, 3, .16); harp(bar, ch, .18);
    if (k === 7) add(bar * 3, 'timpani', 40, 3, .5); });
  for (let s = 0; s < 12; s++) add(30 * 3 + s * .25, 'timpani', 40, .3, .08 + s * .03);
  return {ev: ev.sort((a, b) => a.b - b.b), beats: 32 * 3};
}

export function createOrchestra(getCtx, getDest) {
  const buf = {}, man = {};
  const sustain = new Set(['string_ensemble_1', 'tremolo_strings', 'choir_aahs', 'french_horn', 'trombone', 'contrabass', 'cello']);
  let loading = null, ready = false, timer = null, on = false, t0 = 0, idx = 0, loopN = 0, rev = null, out = null;
  const S = score(), BEAT = 60 / 66, LOOP = S.beats * BEAT;
  function bus() {
    const c = getCtx();
    if (out && out.context === c) return out;
    out = c.createGain(); out.gain.value = 8; // les échantillons sont enregistrés à faible niveau
    // réverbération de salle de concert (réponse impulsionnelle synthétique, 2,8 s)
    const len = c.sampleRate * 2.8, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6; }
    rev = c.createConvolver(); rev.buffer = ir;
    const wet = c.createGain(); wet.gain.value = .32;
    out.connect(getDest()); out.connect(rev); rev.connect(wet); wet.connect(getDest());
    return out;
  }
  const api = {
    get ready() { return ready; },
    load() {
      if (loading) return loading;
      const c = getCtx();
      loading = fetch(B + 'manifest.json').then(r => r.json()).then(mf => {
        Object.assign(man, mf);
        const jobs = [];
        for (const [inst, notes] of Object.entries(mf)) { buf[inst] = {}; for (const n of notes) jobs.push(fetch(`${B}${inst}/${n}.mp3`).then(r => r.arrayBuffer()).then(a => c.decodeAudioData(a)).then(b => { buf[inst][n] = b; }).catch(() => {})); }
        return Promise.all(jobs);
      }).then(() => { ready = Object.values(buf).some(o => Object.keys(o).length); return ready; }).catch(() => { loading = null; return false; });
      return loading;
    },
    /** Joue une note échantillonnée (transposée depuis l'échantillon le plus proche). */
    note(inst, n, t, dur, vel) {
      const set = buf[inst]; if (!set) return;
      const keys = Object.keys(set).map(Number); if (!keys.length) return;
      const k = keys.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
      const c = getCtx(), b = set[k], rate = 2 ** ((n - k) / 12), g = c.createGain();
      const sus = sustain.has(inst), att = sus ? Math.min(.25, dur * .3) : .004, rel = sus ? .6 : Math.min(1.8, b.duration / rate);
      const end = t + (sus ? dur : Math.min(dur + rel, b.duration / rate));
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + att);
      if (sus) { g.gain.setValueAtTime(vel, Math.max(t + att, end - .05)); g.gain.linearRampToValueAtTime(0, end + rel); }
      g.connect(bus());
      // notes tenues plus longues que l'échantillon : relances en fondu enchaîné
      const span = b.duration / rate - .35;
      for (let s = t, first = true; s < end && (first || sus); s += Math.max(.4, span), first = false) {
        const src = c.createBufferSource(), fg = c.createGain(); src.buffer = b; src.playbackRate.value = rate;
        fg.gain.setValueAtTime(first ? 1 : 0, s); if (!first) fg.gain.linearRampToValueAtTime(1, s + .3);
        src.connect(fg); fg.connect(g); src.start(s); src.stop(Math.min(s + b.duration / rate, end + rel + .1));
      }
    },
    start() {
      if (on || !ready) return; on = true;
      const c = getCtx(); t0 = c.currentTime + .2; idx = 0; loopN = 0;
      timer = setInterval(api.sched, 150); api.sched();
    },
    stop() { on = false; clearInterval(timer); },
    sched() {
      if (!on) return;
      const c = getCtx(); if (c.state !== 'running') return;
      const horizon = c.currentTime + 1.2;
      for (;;) {
        if (idx >= S.ev.length) { idx = 0; loopN++; }
        const e = S.ev[idx], t = t0 + loopN * LOOP + e.b * BEAT;
        if (t > horizon) break;
        if (t >= c.currentTime - .05) api.note(e.i, e.n, t, e.d * BEAT, e.v);
        idx++;
      }
    }
  };
  return api;
}
