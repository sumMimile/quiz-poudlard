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
    // La mineur, 3/4 à 84 : Lam Fa Rém Mi | Lam Do Rém Mi — célesta arpégé sur une nappe douce
    CH: [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59], [57, 60, 64], [48, 52, 55], [50, 53, 57], [52, 56, 59]],
    start() { if (S.on || !S.ctx) return; S.on = true; S.nx = S.ctx.currentTime + .15; S.i = 0; S.tm = setInterval(S.sched, 120); },
    stop() { S.on = false; clearInterval(S.tm); },
    sched() {
      if (!S.on || S.ctx.state !== 'running') return;
      const beat = 60 / 84, e8 = beat / 2;
      while (S.nx < S.ctx.currentTime + .5) {
        const bar = Math.floor(S.i / 6) % 8, pos = S.i % 6, ch = S.CH[bar], t = S.nx;
        if (bar === 0 && pos === 0 && S.i % 48 === 0) S.seed = 1 + Math.floor(S.i / 48) % 7 * 977;
        if (pos === 0) { S.tone(S.hz(ch[0] - 12), t, beat * 2.6, 'triangle', .16, S.bus, .02); for (const m of ch) S.tone(S.hz(m), t, beat * 3.1, 'triangle', .035, S.bus, .5); }
        if (pos === 2 || pos === 4) S.tone(S.hz(ch[1]), t, beat * .9, 'triangle', .04, S.bus, .01);
        const r = S.rnd();
        if (!(pos % 2 === 1 && r < .35)) {
          const pool = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24, ch[1] + 24];
          let m = pool[Math.floor(S.rnd() * pool.length)];
          if (pos === 5 && bar % 4 === 3) m = ch[2] + 24;
          S.bell(m, t, pos === 0 ? .13 : .085, S.bus);
        }
        S.nx += e8; S.i++;
      }
    },
    fx(k) {
      if (!getPrefs().sfx || !S.init() || S.ctx.state !== 'running') return;
      const t = S.ctx.currentTime + .01, g = S.sg;
      const lp = f => { const b = S.ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.connect(g); return b; };
      if (k === 'ok') [72, 76, 79, 84].forEach((m, i) => S.bell(m + 12, t + i * .07, .22, g));
      if (k === 'ko') { S.tone(196, t, .35, 'sawtooth', .12, lp(900), .01, 147); S.tone(147, t + .18, .5, 'sawtooth', .12, lp(700), .01, 104); }
      if (k === 'tick') S.tone(1760, t, .05, 'square', .05, g, .001);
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
