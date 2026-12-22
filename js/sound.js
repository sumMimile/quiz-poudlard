import {createOrchestra} from './orchestra.js';
// Musique originale (valse au célesta, synthétisée) et bruitages. Aucun fichier audio.
export function createSound(getPrefs) {
  const S = {
    ctx: null, on: false, tm: null, nx: 0, i: 0, seed: 1,
    init() {
      if (S.ctx) return true;
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return false;
      try { S.ctx = new AC(); } catch (e) { return false; }
      const c = S.ctx, comp = c.createDynamicsCompressor();
      S.mg = c.createGain(); S.sg = c.createGain(); S.bus = c.createGain();
      S.mg.connect(comp); S.sg.connect(comp); comp.connect(c.destination);
      const d = c.createDelay(1), fb = c.createGain(), wet = c.createGain(), lp = c.createBiquadFilter();
      d.delayTime.value = .36; fb.gain.value = .3; wet.gain.value = .3; lp.type = 'lowpass'; lp.frequency.value = 2400;
      S.bus.connect(S.mg); S.bus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(S.mg);
      S.gains(0);
      return true;
    },
    ducked: false,
    duck(on) { S.ducked = !!on; S.gains(.15); },
    gains(t = .2) {
      if (!S.ctx) return; const p = getPrefs(), n = S.ctx.currentTime;
      S.mg.gain.setTargetAtTime(p.mus ? (p.musV / 100) ** 1.5 * .55 * (S.ducked ? .25 : 1) : 0, n, t || .01);
      S.sg.gain.setTargetAtTime(p.sfx ? (p.sfxV / 100) ** 1.5 * .9 : 0, n, .02);
    },
    unlock() {
      if (!S.init()) return;
      if (S.ctx.state === 'suspended') S.ctx.resume().catch(() => {});
      S.gains(); getPrefs().mus ? S.start() : S.stop();
    },
    hz: m => 440 * 2 ** ((m - 69) / 12),
    tone(f, t, dur, type, g, dest, att = .005, f2) {
      const c = S.ctx, o = c.createOscillator(), a = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + att); a.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.connect(a); a.connect(dest); o.start(t); o.stop(t + dur + .05);
    },
    bell(m, t, g, dest) { const f = S.hz(m); S.tone(f, t, 1.8, 'sine', g, dest); S.tone(f * 2, t, .7, 'sine', g * .3, dest); S.tone(f * 3.01, t, .25, 'sine', g * .1, dest); },
    rnd() { S.seed = (S.seed * 16807) % 2147483647; return S.seed / 2147483647; },
    // Musique originale « mystère au château » : mi mineur, 3/4 lent, célesta chromatique sur une basse qui descend
    // par demi-tons (Mi, Ré#, Ré, Do#…), nappe de cordes frémissante et glissando de harpe. Aucun thème existant n'est repris.
    // Chaque mesure : basse (MIDI), accord de la nappe, motif de six croches en demi-tons au-dessus de la tonique de l'accord (null = silence).
    BARS: [
      {b: 40, c: [52, 55, 59], r: 64, m: [7, 12, 15, 14, 15, 19]},
      {b: 39, c: [51, 55, 59], r: 64, m: [19, 18, 15, null, 12, 11]},
      {b: 38, c: [50, 55, 59], r: 64, m: [12, 15, 19, 22, 21, 19]},
      {b: 37, c: [49, 55, 58], r: 61, m: [18, 17, 14, null, 11, 9]},
      {b: 36, c: [48, 52, 59], r: 60, m: [7, 11, 16, 19, 18, 16]},
      {b: 35, c: [47, 51, 57], r: 59, m: [13, 12, 8, null, 7, 6]},
      {b: 33, c: [45, 52, 54], r: 57, m: [10, 12, 15, 17, 15, 12]},
      {b: 35, c: [47, 51, 54, 57], r: 59, m: [13, 12, 11, 8, 7, null]},
      {b: 40, c: [52, 55, 59], r: 64, m: [19, null, 22, 21, 19, 15]},
      {b: 41, c: [53, 57, 59], r: 65, m: [11, 13, 18, 17, 13, 11]},
      {b: 40, c: [52, 55, 59], r: 64, m: [12, 14, 15, 18, 19, 22]},
      {b: 35, c: [47, 51, 54, 57], r: 59, m: [20, 19, 16, null, 13, 8]}
    ],
    orch: null,
    start() {
      if (S.on || !S.ctx) return; S.on = true;
      if (!S.orch) S.orch = createOrchestra(() => S.ctx, () => S.mg);
      if (S.orch.ready) return S.orch.start();
      // en attendant les échantillons : version synthétique, puis bascule vers l'orchestre
      S.nx = S.ctx.currentTime + .15; S.i = 0; S.tm = setInterval(S.sched, 120);
      S.orch.load().then(ok => { if (ok && S.on) { clearInterval(S.tm); S.tm = null; S.orch.start(); } });
    },
    stop() { S.on = false; clearInterval(S.tm); S.tm = null; S.orch?.stop(); },
    pad(ch, t, dur) {
      // cordes en trémolo : deux scies désaccordées, filtrées, gain modulé
      const c = S.ctx, lp = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 900; lfo.frequency.value = 6.5; lg.gain.value = .012;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.028, t + dur * .35); g.gain.linearRampToValueAtTime(0, t + dur);
      lfo.connect(lg); lg.connect(g.gain); lp.connect(g); g.connect(S.bus);
      for (const m of ch) for (const d of [-4, 4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = S.hz(m); o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + .05); }
      lfo.start(t); lfo.stop(t + dur + .05);
    },
    sched() {
      if (!S.on || !S.tm || S.ctx.state !== 'running') return;
      const beat = 60 / 72, e8 = beat / 2, B = S.BARS;
      while (S.nx < S.ctx.currentTime + .5) {
        const bar = Math.floor(S.i / 6) % B.length, pos = S.i % 6, M = B[bar], t = S.nx;
        if (pos === 0) {
          S.tone(S.hz(M.b), t, beat * 2.8, 'triangle', .17, S.bus, .02);       // basse pizzicato
          S.tone(S.hz(M.b - 12), t, beat * 1.2, 'sine', .12, S.bus, .01);
          S.pad(M.c, t, beat * 3);
          if (bar % 4 === 3) for (let k = 0; k < 8; k++) S.bell(M.r + 12 + [0, 3, 7, 10, 12, 15, 19, 24][k], t + beat * 1.5 + k * .045, .035, S.bus); // glissando de harpe
        }
        const off = M.m[pos];
        if (off !== null) S.bell(M.r + off, t, pos === 0 ? .12 : pos % 2 ? .075 : .09, S.bus);
        S.nx += e8; S.i++;
      }
    },
    fx(k, n) {
      if (!getPrefs().sfx || !S.init() || S.ctx.state !== 'running') return;
      const t = S.ctx.currentTime + .01, g = S.sg;
      const lp = f => { const b = S.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.connect(g); return b; };
      if (k === 'ok') [72, 76, 79, 84].forEach((m, i) => S.bell(m + 12, t + i * .07, .22, g));
      if (k === 'ko') { S.tone(196, t, .35, 'sawtooth', .12, lp(900), .01, 147); S.tone(147, t + .18, .5, 'sawtooth', .12, lp(700), .01, 104); }
      if (k === 'tick') S.tone(1760, t, .05, 'square', .05, g, .001);
      if (k === 'hurry') { const n = Math.max(1, Math.min(5, arguments[1] || 5)), f = 880 * 2 ** ((5 - n) / 6); S.tone(f, t, .07, 'square', .06 + (5 - n) * .012, g, .001); S.tone(f / 4, t, .18, 'sine', .14 + (5 - n) * .03, g, .002, f / 6); }
      if (k === 'hurry2') S.tone(1320, t, .04, 'square', .05, g, .001);
      if (k === 'timeup') { S.tone(130.8, t, 1.1, 'sawtooth', .1, lp(500), .005, 98); S.tone(98, t, 1.4, 'sine', .22, g, .01, 73.4); S.tone(196, t + .02, .6, 'triangle', .07, g, .005); }
      if (k === 'tap') S.bell(81, t, .12, g);
      if (k === 'joker') { S.tone(300, t, .35, 'sine', .14, g, .02, 1400); S.bell(88, t + .25, .1, g); }
      if (k === 'win') [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]].forEach((c, i) => c.forEach(m => S.bell(m + 12, t + i * .22, .14, g)));
      if (k === 'end') [76, 72, 69, 64].forEach((m, i) => S.bell(m + 12, t + i * .16, .14, g));
      if (k === 'badge') [79, 83, 86, 91].forEach((m, i) => S.bell(m + 12, t + i * .09, .16, g));
    }
  };
  addEventListener('pointerdown', () => S.unlock(), {once: true, capture: true});
  addEventListener('keydown', () => S.unlock(), {once: true, capture: true});
  document.addEventListener('visibilitychange', () => { if (!S.ctx) return; document.hidden ? S.ctx.suspend().catch(() => {}) : S.ctx.resume().catch(() => {}); });
  return S;
}
