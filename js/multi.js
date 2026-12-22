// Multijoueur : même écran (tour par tour ou même question pour tous) et duel en ligne (salons Claude ou pair à pair).
// Règles et scoring inchangés par rapport à la version précédente.
export function initMulti(C) {
  const {$, esc, shuffle, pick, ic, av, nf, toast, snd, store, S, E} = C;
  const plural = (n, w) => `${nf(n)} ${n > 1 ? w + 's' : w}`;
  const HN = E.HOUSES.map(h => h.name);
  let mm = null;   // 'local' | 'online' | null
  let open = false; // un écran multijoueur est affiché (configuration ou partie)
  let M = null, O = null, armed = false, hide = [];
  const card = () => $('#card'), hud = () => $('#hud');
  const myTeam = () => { const i = E.HOUSES.findIndex(h => h.id === S().profile.house); return i >= 0 ? i : (S().multi.tm | 0); };
  const timerBar = '<div class="prog" data-timer style="margin:-4px 0 16px"><i style="width:100%"></i></div>';
  const jokHTML = (jk, on) => {
    if (!on) return '';
    const b = (k, l) => `<button type="button" class="jk" data-jk="${k}" ${jk[k] ? '' : 'disabled'}>${l}</button>`;
    return `<div class="jks"><span class="small mute">Jokers</span>${b('ff', '50/50')}${b('skip', 'Passer')}${b('dbl', jk.armed ? 'Double activé' : 'Double ×2')}</div>`;
  };
  function rankHTML(r) {
    let rank = 0;
    return `<ol class="lb">${r.map((p, i) => { if (i === 0 || p.s < r[i - 1].s) rank = i + 1; return `<li class="${p.me ? 'me' : ''}"><em>${rank}</em>${p.av !== undefined ? av(p.av, 'sm') : '<span></span>'}<span>${esc(p.n)}${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</span><strong>${nf(p.s)}</strong></li>`; }).join('')}</ol>`;
  }
  const teamsOf = (players, team) => team ? E.HOUSES.map((h, k) => ({k, n: h.name, s: players.filter(p => p.tm === k).reduce((a, p) => a + p.s, 0), c: players.filter(p => p.tm === k).length})).filter(x => x.c) : [];
  const hudTeams = t => t.map(x => `<div class="team" style="background:${E.HOUSES[x.k].color};color:${E.HOUSES[x.k].ink}"><span>${esc(x.n)}</span><strong style="color:inherit">${nf(x.s)}</strong></div>`).join('');
  const saveMC = fn => store.update(s => fn(s.multi));

  /* ================= même écran ================= */
  const L = {
    setup() {
      C.stopTimer(); mm = null; M = null; open = true; hud().innerHTML = '';
      const MC = S().multi, p = MC.pl;
      const ck = (id, l, s) => `<div class="ctl"><label for="r_${id}">${l}<small>${s}</small></label><input type="checkbox" class="sw" id="r_${id}" ${MC[id] ? 'checked' : ''}></div>`;
      card().innerHTML = `<form class="setupf" id="mForm"><p class="kick">Multijoueur</p><h2>Partie sur le même écran</h2>
      <label class="l" for="mMode">Déroulement</label><select class="inp" id="mMode"><option value="meme" ${MC.mode === 'meme' ? 'selected' : ''}>Même question pour tous, réponses cachées</option><option value="tour" ${MC.mode === 'tour' ? 'selected' : ''}>Chacun sa question, à tour de rôle</option></select>
      <label class="l">Joueurs (2 à 8)</label><div class="pi">${p.map((x, i) => `<div class="pr"><input class="inp" id="mp${i}" value="${esc(x.n)}" placeholder="Joueur ${i + 1}" maxlength="24" autocomplete="off" aria-label="Nom du joueur ${i + 1}">${MC.team ? `<select class="inp" id="mt${i}" aria-label="Maison du joueur ${i + 1}">${HN.map((h, k) => `<option value="${k}" ${k === x.tm ? 'selected' : ''}>${h}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>
      <div class="row" style="margin-top:10px">${p.length < 8 ? '<button class="btn ghost sm" type="button" id="mAdd">Ajouter un joueur</button>' : ''}${p.length > 2 ? '<button class="btn quiet sm" type="button" id="mDel">Retirer le dernier</button>' : ''}</div>
      <div class="ctl" style="margin-top:8px"><label for="mRounds">Nombre de manches : <b class="gold rv">${MC.rounds}</b></label><input type="range" id="mRounds" min="5" max="100" step="1" value="${MC.rounds}"></div>
      <label class="l">Règles</label>
      ${ck('team', 'Équipes par maison', 'Les points de chaque maison s\u2019additionnent')}${ck('speed', 'Bonus de rapidité', 'Jusqu\u2019à 10 points selon le temps, +5 au plus rapide')}${ck('neg', 'Points négatifs', 'Une erreur coûte la moitié des points de la question')}${ck('jok', 'Jokers', '50/50, Passer et Double, une fois chacun par partie')}${ck('elim', 'Élimination', 'Le dernier au score est éliminé à la fin de chaque manche')}
      <p class="small mute">Les sources, thèmes, difficultés et le chrono de la page « Jouer » s\u2019appliquent.</p>
      <div class="row"><button class="btn" type="submit">Commencer</button><button class="btn quiet" type="button" id="mCancel">Annuler</button></div></form>`;
    },
    read() {
      if (!$('#mForm')) return;
      saveMC(MC => {
        MC.mode = $('#mMode').value; MC.rounds = +$('#mRounds').value;
        for (const k of ['team', 'speed', 'neg', 'jok', 'elim']) MC[k] = $('#r_' + k).checked;
        MC.pl = MC.pl.map((x, i) => ({n: ($('#mp' + i)?.value || '').trim(), tm: $('#mt' + i) ? +$('#mt' + i).value : x.tm}));
      });
    },
    start() {
      const MC = S().multi;
      M = {mode: MC.mode, R: {speed: MC.speed, neg: MC.neg, jok: MC.jok, elim: MC.elim, team: MC.team}, rounds: MC.rounds, round: 1,
        p: MC.pl.map((x, i) => ({n: x.n || 'Joueur ' + (i + 1), tm: x.tm, s: 0, ok: 0, cnt: 0, out: false, jk: {ff: 1, skip: 1, dbl: 1}})), act: [], k: 0, ph: '', q: null, opts: [], ans: {}, lvl: 0};
      mm = 'local'; open = true; L.roundStart();
    },
    roundStart() {
      M.act = M.p.map((p, i) => p.out ? -1 : i).filter(i => i >= 0);
      M.k = 0; M.ans = {}; M.lvl = C.roundLevel();
      if (M.mode === 'meme') { M.q = C.drawQuestion(M.lvl); if (!M.q) return noQ(); C.markSeen(M.q.id); M.opts = shuffle([M.q.a, ...M.q.w.slice(0, 3)]); M.ph = 'hand'; }
      else M.ph = 'turn';
      L.step();
    },
    get who() { return M.p[M.act[M.k]]; },
    step() {
      C.stopTimer(); hide = []; armed = false; L.hud();
      if (M.ph === 'hand') {
        card().innerHTML = `<div class="hand"><p class="turn">Manche ${M.round}/${M.rounds}</p><h2>Au tour de ${esc(L.who.n)}</h2><p class="mute">Les autres joueurs détournent les yeux. Même question pour tous ; les réponses restent cachées jusqu\u2019à la fin de la manche.</p><div class="row" style="justify-content:center"><button class="btn" id="mShow" type="button">Je suis ${esc(L.who.n)}, afficher la question</button></div></div>`;
        $('#mShow').focus({preventScroll: true}); return;
      }
      if (M.ph === 'turn') { M.q = C.drawQuestion(M.lvl); if (!M.q) return noQ(); C.markSeen(M.q.id); M.opts = shuffle([M.q.a, ...M.q.w.slice(0, 3)]); }
      M.ph = 'q'; M.t0 = Date.now(); C.setTLeft(S().settings.chrono);
      L.drawQ();
      C.autoRead(M.q, M.opts);
      C.startTimer(S().settings.chrono, () => L.answer(-2));
      card().querySelector('.ans:not(:disabled)')?.focus({preventScroll: true});
    },
    drawQ(done, i) {
      const head = `<p class="turn">Au tour de <b>${esc(L.who.n)}</b>${M.R.team ? ' · ' + HN[L.who.tm] : ''} · manche ${M.round}/${M.rounds}</p>${S().settings.chrono && !done ? timerBar : ''}`;
      card().innerHTML = C.qBlock(M.q, {opts: M.opts, done, pick: i, correct: M.opts.indexOf(M.q.a), hide, head, jok: done ? '' : jokHTML({...L.who.jk, armed}, M.R.jok)});
      C.paintTimer();
    },
    joker(k) {
      const p = L.who; if (!p.jk[k] || M.ph !== 'q') return;
      p.jk[k] = 0; snd.fx('joker');
      if (k === 'ff') { const wrong = M.opts.map((t, i) => t === M.q.a ? -1 : i).filter(i => i >= 0); hide = shuffle(wrong).slice(0, 2); L.drawQ(); }
      if (k === 'dbl') { armed = true; L.drawQ(); }
      if (k === 'skip') L.answer(-3);
    },
    answer(i) {
      if (!M || M.ph !== 'q') return;
      C.stopTimer(); C.voice.stop();
      const pi = M.act[M.k], p = M.p[pi];
      const a = {i, ms: Date.now() - M.t0, ok: i >= 0 && E.isCorrect(M.q, M.opts[i]), dbl: armed, skip: i === -3};
      p.cnt++; if (a.ok) p.ok++;
      M.ans[pi] = a;
      if (M.mode === 'tour') {
        a.pts = E.multiPoints(M.q, a, M.R, S().settings.chrono); p.s += a.pts; snd.fx(a.skip ? 'joker' : a.ok ? 'ok' : 'ko');
        M.ph = 'fb'; L.drawQ(true, i);
        const last = M.k === M.act.length - 1;
        const nx = last ? (L.willEnd() ? 'Voir le classement' : 'Manche suivante') : 'Au tour de ' + esc(M.p[M.act[M.k + 1]].n);
        card().insertAdjacentHTML('beforeend', C.fbBlock(M.q, a.ok, i === -2, a.skip ? '(question passée)' : `(${a.pts > 0 ? '+' : ''}${a.pts} points)`) + `<div class="next"><button class="btn" id="nx" type="button">${nx}</button></div>`);
        L.hud(); $('#nx').focus({preventScroll: true}); return;
      }
      M.k++; snd.fx('tap');
      if (M.k < M.act.length) { M.ph = 'hand'; return L.step(); }
      L.reveal();
    },
    reveal() {
      const R = M.R, q = M.q; let fast = null;
      for (const pi of M.act) { const a = M.ans[pi]; a.pts = E.multiPoints(q, a, R, S().settings.chrono); if (R.speed && a.ok && (fast === null || a.ms < M.ans[fast].ms)) fast = pi; }
      if (fast !== null && M.act.filter(pi => M.ans[pi].ok).length > 1) { M.ans[fast].pts += 5; M.ans[fast].fast = true; }
      for (const pi of M.act) M.p[pi].s += M.ans[pi].pts;
      { const k = M.act.some(pi => M.ans[pi].ok) ? 'ok' : 'ko'; setTimeout(() => snd.fx(k), 250); }
      M.ph = 'fb'; M.k = M.act.length - 1;
      const rows = M.act.map(pi => { const a = M.ans[pi], p = M.p[pi]; const what = a.skip ? 'a passé' : a.i === -2 ? 'temps écoulé' : 'a répondu ' + 'ABCD'[a.i]; return `<li class="${a.ok ? 'good' : 'bad'}"><span class="mk">${ic(a.ok ? 'i-check' : 'i-x')}</span><b>${esc(p.n)}</b><span>${what}${a.dbl ? ' · double' : ''}${a.fast ? ' · le plus rapide' : ''}</span><strong>${a.pts > 0 ? '+' : ''}${a.pts}</strong></li>`; }).join('');
      card().innerHTML = C.qBlock(q, {opts: M.opts, done: true, pick: -1, correct: M.opts.indexOf(q.a), head: `<p class="turn">Manche ${M.round}/${M.rounds} · résultats</p>`}) + C.revealBlock(q) + `<ul class="res">${rows}</ul><div class="next"><button class="btn" id="nx" type="button">${L.willEnd() ? 'Voir le classement' : 'Manche suivante'}</button></div>`;
      L.hud(); $('#nx').focus({preventScroll: true});
    },
    loser() {
      if (!M.R.elim) return null;
      const act = M.p.filter(p => !p.out); if (act.length < 2) return null;
      const min = Math.min(...act.map(p => p.s)), low = act.filter(p => p.s === min);
      return low.length === 1 ? low[0] : null;
    },
    willEnd() { return M.round >= M.rounds || (M.R.elim && M.p.filter(p => !p.out).length - (L.loser() ? 1 : 0) <= 1); },
    next() {
      if (!M || M.ph === 'end' || M.ph === 'hand') return;
      if (M.mode === 'tour' && M.k < M.act.length - 1) { M.k++; M.ph = 'turn'; return L.step(); }
      if (M.R.elim) { const lo = L.loser(); if (lo) { lo.out = true; toast(`${lo.n} est éliminé·e.`); } else if (M.p.filter(p => !p.out).length > 1) toast('Égalité en dernière place : personne n\u2019est éliminé.'); }
      if (M.round >= M.rounds || M.p.filter(p => !p.out).length <= 1) return L.results();
      M.round++; L.roundStart();
    },
    results() {
      C.stopTimer(); M.ph = 'end'; L.hud(); snd.fx('win');
      let h = '<div class="score-hero">';
      const t = teamsOf(M.p, M.R.team).sort((a, b) => b.s - a.s);
      if (M.R.team) h += `<p class="kick">Coupe des maisons</p><h2>${t.length > 1 && t[0].s === t[1].s ? 'Égalité entre les maisons !' : esc(t[0].n) + ' remporte la coupe'}</h2>${rankHTML(t.map(x => ({n: x.n, s: x.s, sub: x.c + ' joueur' + (x.c > 1 ? 's' : '')})))}<h3 style="margin-top:20px">Joueurs</h3>`;
      const r = M.p.map(p => ({n: p.n, s: p.s, sub: `${p.ok}/${p.cnt} bonnes réponses${p.out ? ' · éliminé·e' : ''}${M.R.team ? ' · ' + HN[p.tm] : ''}`})).sort((a, b) => b.s - a.s);
      if (!M.R.team) h += `<p class="kick">Classement final</p><h2>${r.length > 1 && r[0].s === r[1].s ? 'Égalité !' : esc(r[0].n) + ' l\u2019emporte'}</h2>`;
      h += rankHTML(r) + '<div class="row" style="justify-content:center;margin-top:16px"><button class="btn" id="mAgain" type="button">Revanche</button><button class="btn ghost" id="mEdit" type="button">Changer les joueurs</button><button class="btn quiet" id="mExit" type="button">Quitter</button></div></div>';
      card().innerHTML = h;
      C.record({score: r[0].s, players: M.p.length, label: `Même écran · victoire de ${r[0].n}${M.R.team ? ' (' + t[0].n + ')' : ''}`, n: M.p.reduce((a, p) => a + p.cnt, 0), ok: M.p.reduce((a, p) => a + p.ok, 0)});
    },
    hud() {
      if (!M) return;
      const t = teamsOf(M.p, M.R.team), cw = M.ph !== 'end' && M.act[M.k];
      hud().innerHTML = `<div class="pls">${hudTeams(t)}${M.p.map((p, i) => `<div class="${i === cw ? 'on' : ''}${p.out ? ' out' : ''}"><span>${esc(p.n)}</span><strong>${nf(p.s)}</strong></div>`).join('')}<div style="border:0;background:none"><span class="small mute">Manche ${M.round}/${M.rounds}</span></div><button class="btn quiet sm" id="mQuit" type="button">Quitter</button></div>`;
    }
  };
  const noQ = () => { card().innerHTML = '<p class="empty">Aucune question ne correspond aux réglages de la page « Jouer ». Élargissez la sélection.</p>'; };

  /* ================= duel en ligne ================= */
  const OL = {
    async setup() {
      C.stopTimer(); mm = 'online'; open = true; hud().innerHTML = '';
      if (O) return OL.draw();
      card().innerHTML = '<div class="load"><span class="dot"></span>Connexion au service de salons…</div>';
      const R = await C.rooms();
      if (mm !== 'online') return;
      OL.R = R;
      if (!R) { card().innerHTML = `<div class="setupf"><p class="kick">Duel en ligne</p><h2>Salons indisponibles</h2><p>Le service de salons n\u2019a pas pu être joint (réseau, ou affichage qui ne le permet pas). Le jeu sur le même écran reste possible.</p><div class="row"><button class="btn ghost" type="button" id="mExit">Retour</button></div></div>`; return; }
      const MC = S().multi;
      card().innerHTML = `<form class="setupf" id="oForm"><p class="kick">Duel en ligne</p><h2>Rejoindre ou créer un salon</h2><p class="small mute">Chacun ouvre cette page sur son appareil. Une personne crée le salon et donne le code aux autres.${R.kind === 'claude' ? ' Vos adversaires doivent avoir accès à cette page sur claude.ai.' : ''}</p>
      <label class="l" for="oNm">Votre pseudo</label><input class="inp" id="oNm" maxlength="24" value="${esc(S().profile.name)}" placeholder="Ex. Hermione" autocomplete="off">
      <label class="l" for="oTm">Votre maison (mode équipes)</label><select class="inp" id="oTm">${HN.map((h, k) => `<option value="${k}" ${k === myTeam() ? 'selected' : ''}>${h}</option>`).join('')}</select>
      <div class="row" style="margin-top:16px"><button class="btn" type="button" id="oCreate">Créer un salon privé</button></div>
      <label class="l" for="oCode">Ou rejoindre avec un code d\u2019invitation</label><div class="row"><input class="inp" id="oCode" maxlength="8" placeholder="Code à 4 lettres" autocomplete="off" style="max-width:12em;text-transform:uppercase"><button class="btn ghost" type="submit">Rejoindre</button></div>
      <div class="row" style="margin-top:12px"><button class="btn quiet" type="button" id="mExit">Retour</button></div></form>`;
    },
    async enter(code, host, display) {
      if (!OL.R) { OL.R = await C.rooms(); if (!OL.R) { toast('Service de salons injoignable.'); return OL.setup(); } }
      if (!display) {
        const nm = ($('#oNm')?.value || S().profile.name).trim().slice(0, 24), tm = $('#oTm') ? +$('#oTm').value : myTeam();
        if (!nm) { toast('Choisissez d\u2019abord un pseudo.'); $('#oNm')?.focus(); return; }
        store.update(s => { s.profile.name = nm; s.multi.tm = tm; });
      }
      if (!/^[a-z]{4}$/.test(code)) { toast('Le code est fait de 4 lettres.'); return; }
      card().innerHTML = '<div class="load"><span class="dot"></span>Connexion au salon…</div>';
      let R;
      try { R = await OL.R.join('duel-' + code, host); }
      catch (e) { toast({not_permitted: 'Les salons ne sont pas ouverts pour vous sur cette page.', nohost: 'Salon introuvable : vérifiez le code, ou que l\u2019organisateur a bien le salon ouvert.', taken: 'Ce code est déjà pris, recréez un salon.'}[e?.code] || 'Connexion impossible, réessayez.'); O = null; return OL.setup(); }
      const MC = S().multi;
      O = {R, code, host, display: !!display, st: null, sec: null, lastR: 0, t0: 0, my: null, jk: {ff: 1, skip: 1, dbl: 1}, armed: false, hide: [], key: '', tmo: null, snd: '', recorded: ''};
      R.onPeers(() => OL.tick(), () => {});
      if (host) O.st = {ph: 'lobby', code, disp: display ? 1 : 0, cfg: {rounds: MC.rounds, speed: MC.speed, neg: MC.neg, jok: MC.jok, elim: MC.elim, team: MC.team, auto: MC.auto !== false}, sc: {}, r: 0};
      document.body.classList.toggle('tv', !!display);
      await OL.me(); OL.tick();
    },
    create(display) { const a = 'abcdefghjkmnpqrstuvwxyz'; return OL.enter(Array.from({length: 4}, () => pick([...a])).join(''), true, display); },
    join() { OL.enter(($('#oCode')?.value || '').trim().toLowerCase(), false); },
    me() { if (!O) return; const p = O.display ? {disp: 1} : {nm: S().profile.name || 'Sorcier', tm: myTeam(), av: S().profile.avatar | 0}; if (O.host) { p.host = O.code; p.st = O.st; } return O.R.presence(p).catch(() => {}); },
    myPeer() { return O.R.peers().find(p => p.sameTab)?.peer; },
    hostSt() { if (O.host) return O.st; const h = O.R.peers().find(p => p.presence?.host === O.code && p.presence?.st && !p.sameTab); return h ? h.presence.st : null; },
    players() { return O.R.peers().filter(p => p.presence && typeof p.presence.nm === 'string'); },
    async leave() { C.stopTimer(); clearTimeout(O?.tmo); clearTimeout(O?.auto); document.body.classList.remove('tv'); try { await O?.R.leave(); } catch (e) {} O = null; TV.notify(); },
    cfgChange() {
      if (!O?.host || O.st.ph !== 'lobby') return;
      const c = O.st.cfg; c.rounds = +$('#oRounds').value;
      for (const k of ['team', 'speed', 'neg', 'jok', 'elim']) c[k] = $('#o_' + k).checked;
      saveMC(MC => { MC.rounds = c.rounds; for (const k of ['team', 'speed', 'neg', 'jok', 'elim']) MC[k] = c[k]; });
      O.R.presence({st: O.st}).catch(() => {}); OL.tick();
    },
    hostSync() {
      const st = O.st, ps = OL.players();
      if (st.ph === 'lobby') {
        const sc = {};
        for (const p of ps) sc[p.peer] = {n: String(p.presence.nm).slice(0, 24), tm: HN[+p.presence.tm] ? +p.presence.tm : 0, av: (+p.presence.av | 0) % 8, s: 0, ok: 0, cnt: 0, out: false};
        if (JSON.stringify(sc) !== JSON.stringify(st.sc)) { st.sc = sc; O.R.presence({st}).catch(() => {}); }
      }
      if (st.ph === 'q') {
        const act = Object.keys(st.sc).filter(k => !st.sc[k].out && ps.some(p => p.peer === k));
        const done = act.filter(k => ps.find(p => p.peer === k)?.presence?.ans?.r === st.r);
        if (act.length && done.length === act.length) OL.hostReveal();
      }
    },
    hostStart() {
      if (!O?.host) return;
      if (Object.keys(O.st.sc).length < (O.display ? 1 : 2)) return toast(O.display ? 'Attendez qu\u2019au moins un joueur rejoigne le salon.' : 'Il faut au moins deux joueurs dans le salon.');
      for (const k in O.st.sc) Object.assign(O.st.sc[k], {s: 0, ok: 0, cnt: 0, out: false});
      O.st.r = 0; O.st.end = false; OL.hostQ();
    },
    hostQ() {
      const st = O.st; st.r++;
      const q = C.drawQuestion(C.roundLevel()); if (!q) return toast('Aucune question pour ces réglages.');
      C.markSeen(q.id);
      const o = shuffle([q.a, ...q.w.slice(0, 3)]), a = o.indexOf(q.a);
      O.sec = {q, a};
      st.ph = 'q'; st.dur = S().settings.chrono || 30; st.rev = null;
      st.q = {q: q.q, o, lvl: q.lvl, cat: q.cat, orig: q.orig, ff: shuffle([0, 1, 2, 3].filter(i => i !== a)).slice(0, 2)};
      O.R.presence({st}).catch(() => {});
      clearTimeout(O.tmo); O.tmo = setTimeout(OL.hostReveal, (st.dur + 2) * 1000);
      OL.tick();
    },
    hostReveal() {
      const st = O?.st; if (!st || st.ph !== 'q') return;
      clearTimeout(O.tmo);
      const ps = OL.players(), {q, a} = O.sec, Cf = st.cfg, res = {};
      let fast = null, nOk = 0;
      for (const k of Object.keys(st.sc)) {
        const sc = st.sc[k]; if (sc.out) continue;
        const pa = ps.find(p => p.peer === k)?.presence?.ans;
        const an = pa && pa.r === st.r ? {i: +pa.i, ms: Math.max(0, +pa.ms || 0), dbl: !!pa.dbl, skip: !!pa.skip} : {i: -2, ms: st.dur * 1000};
        an.ok = an.i === a && !an.skip;
        an.pts = E.multiPoints(q, an, Cf, st.dur);
        if (an.ok) { nOk++; if (Cf.speed && (!fast || an.ms < res[fast].ms)) fast = k; }
        res[k] = an; sc.cnt++; if (an.ok) sc.ok++;
      }
      if (fast && nOk > 1) { res[fast].pts += 5; res[fast].fast = 1; }
      for (const k in res) st.sc[k].s += res[k].pts;
      let elim = null;
      if (Cf.elim) { const act = Object.keys(st.sc).filter(k => !st.sc[k].out); if (act.length > 1) { const min = Math.min(...act.map(k => st.sc[k].s)), low = act.filter(k => st.sc[k].s === min); if (low.length === 1) { st.sc[low[0]].out = true; elim = low[0]; } } }
      const left = Object.keys(st.sc).filter(k => !st.sc[k].out).length;
      st.end = st.r >= Cf.rounds || (Cf.elim && left <= 1);
      st.ph = 'rev';
      st.rev = {a, x: String(q.x).slice(0, 500), src: String(q.src || '').slice(0, 120), ans: q.a, res: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, {i: v.i, ok: v.ok ? 1 : 0, pts: v.pts, f: v.fast ? 1 : 0, d: v.dbl ? 1 : 0, sk: v.skip ? 1 : 0}])), elim};
      if (O.display && Cf.auto) { clearTimeout(O.auto); O.autoAt = Date.now() + 10000; O.auto = setTimeout(OL.hostNext, 10000); }
      O.R.presence({st}).catch(() => {}); OL.tick();
    },
    hostNext() { if (!O?.host) return; clearTimeout(O.auto); O.autoAt = 0; if (O.st.ph === 'rev') { if (O.st.end) { O.st.ph = 'end'; O.R.presence({st: O.st}).catch(() => {}); OL.tick(); } else OL.hostQ(); } },
    hostLobby() { if (!O?.host) return; O.st.ph = 'lobby'; O.st.r = 0; O.st.sc = {}; O.st.end = false; OL.hostSync(); O.R.presence({st: O.st}).catch(() => {}); OL.tick(); },
    answer(i) {
      const hs = OL.hostSt(); if (!hs || hs.ph !== 'q' || O.my) return;
      C.stopTimer();
      O.my = {r: hs.r, i, ms: Date.now() - O.t0, dbl: O.armed, skip: i === -3}; C.voice.stop();
      O.R.presence({ans: O.my}).catch(() => {}); snd.fx('tap');
      O.key = ''; OL.tick();
    },
    joker(k) {
      const hs = OL.hostSt(); if (!hs || hs.ph !== 'q' || O.my || !O.jk[k]) return;
      O.jk[k] = 0; snd.fx('joker');
      if (k === 'ff') O.hide = hs.q.ff || [];
      if (k === 'dbl') O.armed = true;
      if (k === 'skip') return OL.answer(-3);
      O.key = ''; OL.tick();
    },
    tick() {
      if (!O || mm !== 'online') return;
      if (O.host) OL.hostSync();
      const hs = OL.hostSt();
      if (hs && hs.ph === 'q' && hs.r !== O.lastR) {
        O.lastR = hs.r; O.t0 = Date.now(); O.my = null; O.armed = false; O.hide = []; C.setTLeft(hs.dur);
        if (hs.r === 1) O.jk = {ff: 1, skip: 1, dbl: 1};
        setTimeout(() => C.autoRead({q: hs.q.q}, hs.q.o), 150);
        C.startTimer(hs.dur, () => { if (!O?.display) OL.answer(-2); });
      }
      const ps = OL.players();
      const answered = hs?.ph === 'q' ? ps.filter(p => p.presence?.ans?.r === hs.r).length : 0;
      const key = JSON.stringify([hs?.ph, hs?.r, hs?.ph === 'lobby' ? [hs.sc, hs.cfg] : 0, answered, O.my, O.jk, O.armed, O.hide, hs?.ph === 'rev' || hs?.ph === 'end' ? hs.sc : 0]);
      OL.hud();
      if (key === O.key) return;
      O.key = key; OL.draw(hs, ps, answered);
    },
    draw(hs, ps, answered) {
      if (!O) return OL.setup();
      hs = hs ?? OL.hostSt(); ps = ps ?? OL.players();
      if (O.display) { TV.notify(hs); return TV.draw(hs, ps, answered); }
      const me = OL.myPeer(), el = card();
      const leave = '<button class="btn quiet" type="button" id="oLeave">Quitter le salon</button>';
      if (!hs) { el.innerHTML = `<div class="setupf"><p class="kick">Salon ${esc(O.code.toUpperCase())}</p><h2>En attente de l\u2019organisateur…</h2><p class="mute">Vérifiez le code s\u2019il n\u2019apparaît pas d\u2019ici quelques secondes, ou si l\u2019organisateur a quitté le salon.</p><div class="row">${leave}</div></div>`; return; }
      const sc = hs.sc || {}, Cf = hs.cfg || {};
      const rules = [Cf.team && 'équipes', Cf.speed && 'rapidité', Cf.neg && 'points négatifs', Cf.jok && 'jokers', Cf.elim && 'élimination'].filter(Boolean).join(', ') || 'classiques';
      if (hs.ph === 'lobby') {
        const list = Object.entries(sc).map(([k, p]) => `<li class="${k === me ? 'me' : ''}"><em>\u2022</em>${av(p.av, 'sm')}<span>${esc(p.n)}${k === me ? ' (vous)' : ''}<small>${Cf.team ? esc(HN[p.tm] || '') : ''}</small></span><strong></strong></li>`).join('');
        const ck = (id, l) => `<div class="ctl"><label for="o_${id}">${l}</label><input type="checkbox" class="sw" id="o_${id}" ${Cf[id] ? 'checked' : ''}></div>`;
        const cfg = O.host ? `<div id="oCfg"><div class="ctl"><label for="oRounds">Nombre de questions : <b class="gold rv">${Cf.rounds}</b></label><input type="range" id="oRounds" min="5" max="100" step="1" value="${Cf.rounds}"></div>${ck('team', 'Équipes par maison')}${ck('speed', 'Bonus de rapidité')}${ck('neg', 'Points négatifs')}${ck('jok', 'Jokers')}${ck('elim', 'Élimination à chaque question')}<p class="small mute">Les sources, thèmes, difficultés et le chrono (30 s par défaut) de votre page « Jouer » s\u2019appliquent.</p></div>`
          : `<p class="mute">Règles : ${esc(rules)} · ${Cf.rounds} questions. L\u2019organisateur lance la partie.</p>`;
        el.innerHTML = `<div class="setupf"><p class="kick">Salon privé</p><h2>Code d\u2019invitation</h2><p class="code" aria-label="Code ${esc(O.code.split('').join(' '))}">${esc(O.code.toUpperCase())}</p><p class="small mute">Vos adversaires choisissent « Duel en ligne », puis saisissent ce code.</p><label class="l">Participants (${Object.keys(sc).length})</label><ol class="lb">${list || '<li class="empty" style="display:block">Personne pour l\u2019instant.</li>'}</ol>${cfg}<div class="row" style="margin-top:12px">${O.host ? '<button class="btn" type="button" id="oGo">Lancer la partie</button>' : ''}${leave}</div></div>`;
        return;
      }
      const head = `<p class="turn">Question ${hs.r}/${Cf.rounds} · salon ${esc(O.code.toUpperCase())}</p>`;
      const meOut = sc[me]?.out, inGame = !!sc[me];
      if (hs.ph === 'q') {
        const q = {...hs.q, id: 'duel', ai: false};
        const n = Object.keys(sc).filter(k => !sc[k].out).length;
        if (!inGame || meOut) { el.innerHTML = head + `<p class="qtext">${esc(q.q)}</p><p class="mute">${meOut ? 'Vous êtes éliminé·e : vous suivez la partie.' : 'Partie en cours : vous la suivez en spectateur.'} ${answered}/${n} ont répondu.</p>`; return; }
        if (O.my) { el.innerHTML = C.qBlock(q, {opts: q.o, done: false, lock: true, mine: O.my.i, head}) + `<p class="wait">${O.my.skip ? 'Question passée.' : O.my.i === -2 ? 'Temps écoulé.' : 'Réponse ' + 'ABCD'[O.my.i] + ' envoyée.'} En attente des autres : ${answered}/${n} ont répondu.</p>`; return; }
        el.innerHTML = C.qBlock(q, {opts: q.o, done: false, hide: O.hide, head: head + timerBar, jok: jokHTML({...O.jk, armed: O.armed}, Cf.jok)}) + `<p class="small mute">${answered}/${n} ont répondu.</p>`;
        C.paintTimer(); el.querySelector('.ans:not(:disabled)')?.focus({preventScroll: true});
        return;
      }
      C.stopTimer();
      if (hs.ph === 'rev') {
        if (O.snd !== 'r' + hs.r) { O.snd = 'r' + hs.r; const mr = hs.rev?.res?.[me]; snd.fx(mr ? (mr.ok ? 'ok' : 'ko') : 'tap'); }
        const rv = hs.rev, q = {...hs.q, id: 'duel', a: rv.ans, x: rv.x, src: rv.src}, mine = rv.res[me];
        const rows = Object.entries(rv.res).sort((a, b) => b[1].pts - a[1].pts).map(([k, a]) => `<li class="${a.ok ? 'good' : 'bad'}"><span class="mk">${ic(a.ok ? 'i-check' : 'i-x')}</span><b>${esc(sc[k]?.n || '?')}${k === me ? ' (vous)' : ''}</b><span>${a.sk ? 'a passé' : a.i === -2 ? 'pas de réponse' : 'a répondu ' + 'ABCD'[a.i]}${a.d ? ' · double' : ''}${a.f ? ' · le plus rapide' : ''}</span><strong>${a.pts > 0 ? '+' : ''}${a.pts}</strong></li>`).join('');
        el.innerHTML = C.qBlock(q, {opts: hs.q.o, done: true, pick: mine ? mine.i : -1, correct: rv.a, head}) + C.revealBlock(q) + `<h3 style="margin-top:16px">Résultats de la manche</h3><ul class="res">${rows}</ul>${rv.elim ? `<p class="mute">${esc(sc[rv.elim]?.n)} est éliminé·e.</p>` : ''}<div class="next">${O.host ? `<button class="btn" id="nx" type="button">${hs.end ? 'Voir le classement' : 'Question suivante'}</button>` : '<span class="mute">L\u2019organisateur passe à la suite.</span>'}${leave}</div>`;
        return;
      }
      if (O.snd !== 'end' + hs.r) { O.snd = 'end' + hs.r; snd.fx('win'); }
      const ranked = Object.entries(sc).sort((a, b) => b[1].s - a[1].s);
      const myRank = ranked.findIndex(([k]) => k === me) + 1;
      if (myRank && O.recorded !== O.code + hs.r) { O.recorded = O.code + hs.r; C.record({score: sc[me].s, rank: myRank, players: ranked.length, label: `Duel en ligne · salon ${O.code.toUpperCase()}`, n: sc[me].cnt, ok: sc[me].ok}); }
      el.innerHTML = `<div class="score-hero">${OL.board(hs, me)}<div class="row" style="justify-content:center;margin-top:16px">${O.host ? '<button class="btn" type="button" id="oAgain">Revanche dans ce salon</button>' : '<span class="mute">L\u2019organisateur peut lancer une revanche.</span>'}${leave}</div></div>`;
    },
    board(hs, me) {
      const sc = hs.sc || {}, Cf = hs.cfg || {};
      const ps = Object.entries(sc).map(([k, p]) => ({...p, k}));
      let h = '';
      if (Cf.team) { const t = teamsOf(ps, true).sort((a, b) => b.s - a.s); h += `<p class="kick">Coupe des maisons</p><h2>${t.length > 1 && t[0].s === t[1].s ? 'Égalité entre les maisons !' : esc(t[0]?.n) + ' remporte la coupe'}</h2>${rankHTML(t.map(x => ({n: x.n, s: x.s, sub: x.c + ' joueur' + (x.c > 1 ? 's' : '')})))}`; }
      const r = ps.map(p => ({n: p.n + (p.k === me ? ' (vous)' : ''), s: p.s, av: p.av, me: p.k === me, sub: `${p.ok}/${p.cnt} bonnes réponses${p.out ? ' · éliminé·e' : ''}${Cf.team ? ' · ' + (HN[p.tm] || '') : ''}`})).sort((a, b) => b.s - a.s);
      if (!Cf.team) h += `<p class="kick">Classement final</p><h2>${r.length > 1 && r[0].s === r[1].s ? 'Égalité !' : esc(r[0]?.n) + ' l\u2019emporte'}</h2>`;
      return h + rankHTML(r);
    },
    hud() {
      if (!O || O.display) { hud().innerHTML = ''; return; }
      const hs = OL.hostSt(), sc = hs?.sc || {}, me = OL.myPeer();
      const ps = Object.entries(sc).map(([k, p]) => ({...p, k})).sort((a, b) => b.s - a.s);
      const t = teamsOf(ps, hs?.cfg?.team);
      hud().innerHTML = `<div class="pls">${hs && hs.ph !== 'lobby' ? hudTeams(t) : ''}${ps.map(p => `<div class="${p.k === me ? 'on' : ''}${p.out ? ' out' : ''}">${av(p.av, 'sm')}<span>${esc(p.n)}</span>${hs.ph === 'lobby' ? '' : `<strong>${nf(p.s)}</strong>`}</div>`).join('')}<div style="border:0;background:none"><span class="small mute">Salon ${esc(O.code.toUpperCase())}${O.host ? ' · vous organisez' : ''}</span></div></div>`;
    }
  };

  /* ================= salon télé ================= */
  const joinUrl = code => C.standalone ? `${location.origin}${location.pathname}#salon-${code}` : '';
  let qrLib = null;
  const loadQR = () => qrLib || (qrLib = new Promise((ok, ko) => { if (globalThis.qrcode) return ok(globalThis.qrcode); const x = document.createElement('script'); x.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js'; x.onload = () => ok(globalThis.qrcode); x.onerror = ko; document.head.appendChild(x); }));
  const TV = {
    listeners: new Set(),
    notify(hs) { const st = hs || (O && O.st); const msg = O ? {code: O.code, ph: st?.ph, r: st?.r, rounds: st?.cfg?.rounds, players: Object.keys(st?.sc || {}).length, auto: !!st?.cfg?.auto, end: !!st?.end} : {closed: true}; TV.listeners.forEach(f => f(msg)); },
    setup() {
      C.stopTimer(); mm = 'online'; open = true; hud().innerHTML = '';
      if (O) return OL.draw();
      const MC = S().multi, cast = C.standalone && 'PresentationRequest' in globalThis;
      const ck = (id, l, s) => `<div class="ctl"><label for="t_${id}">${l}${s ? `<small>${s}</small>` : ''}</label><input type="checkbox" class="sw" id="t_${id}" ${(id === 'auto' ? MC.auto !== false : MC[id]) ? 'checked' : ''}></div>`;
      card().innerHTML = `<form class="setupf" id="tForm"><p class="kick">Salon télé</p><h2>Le quiz sur grand écran</h2>
       <p class="mute">La télé affiche le code, les questions, le chrono et les scores ; chaque joueur répond sur son téléphone, depuis ce site, avec le code du salon.</p>
       <div class="ctl"><label for="tRounds">Nombre de questions : <b class="gold rv">${MC.rounds}</b></label><input type="range" id="tRounds" min="5" max="100" step="1" value="${MC.rounds}"></div>
       ${ck('auto', 'Enchaînement automatique', 'Question suivante 10 secondes après les résultats : pratique avec une télécommande')}${ck('team', 'Équipes par maison', '')}${ck('speed', 'Bonus de rapidité', '')}${ck('neg', 'Points négatifs', '')}${ck('jok', 'Jokers', '')}${ck('elim', 'Élimination à chaque question', '')}
       <p class="small mute">Les sources, thèmes, difficultés et le chrono de la page « Jouer » s\u2019appliquent (30 secondes si le chrono est désactivé).</p>
       <div class="row" style="margin-top:12px">${cast ? `<button class="btn" type="button" id="tCast">${ic('i-expand')}Diffuser sur la télé (Chromecast, Android TV)</button>` : ''}<button class="btn ${cast ? 'ghost' : ''}" type="submit">Ouvrir le salon sur cet écran</button><button class="btn quiet" type="button" id="mExit">Retour</button></div>
       <details class="adv" style="margin-top:14px"><summary>${ic('i-book')}Comment afficher le quiz sur la télé ?</summary>
        <div class="list" style="margin-top:8px">
         ${cast ? '<div class="item"><h4>Avec Chrome sur ordinateur</h4><p class="small mute" style="margin:0">« Diffuser sur la télé » envoie le grand écran vers votre Chromecast ou Android TV ; cet onglet devient la télécommande (lancer, question suivante, revanche).</p></div>' : ''}
         <div class="item"><h4>Avec un téléphone Android</h4><p class="small mute" style="margin:0">Ouvrez le salon sur ce téléphone, puis tirez le volet des réglages rapides et touchez « Caster l\u2019écran » (ou « Smart View », selon la marque) pour choisir la télé. Les autres joueurs rejoignent depuis leur propre téléphone.</p></div>
         <div class="item"><h4>Avec un ordinateur ou une tablette</h4><p class="small mute" style="margin:0">Dans Chrome : menu ⋮ puis « Caster… », choisissez la télé, puis ouvrez le salon dans cet onglet. Sur iPhone ou Mac, utilisez la recopie AirPlay vers une Apple TV ou une télé compatible.</p></div>
         <div class="item"><h4>Directement sur la télé</h4><p class="small mute" style="margin:0">Si la télé a un navigateur, ouvrez ce site, puis « Multijoueur » et « Salon télé ». Tout se pilote avec les flèches et la touche OK de la télécommande.</p></div>
        </div></details></form>`;
    },
    read() {
      if (!$('#tForm')) return S().multi;
      saveMC(MC => { MC.rounds = +$('#tRounds').value; MC.auto = $('#t_auto').checked; for (const k of ['team', 'speed', 'neg', 'jok', 'elim']) MC[k] = $('#t_' + k).checked; });
      return S().multi;
    },
    async open() { mm = 'online'; open = true; card().innerHTML = '<div class="load"><span class="dot"></span>Ouverture du salon…</div>'; OL.R = await C.rooms(); if (!OL.R) { toast('Service de salons injoignable.'); return TV.setup(); } await OL.create(true); },
    /* Chromecast / Android TV : l'onglet présente la page télé (rendue par Chrome) et sert de télécommande. */
    async cast() {
      const MC = TV.read(), so = S().sound, cfg = {v: {tts: so.tts, ttsOpts: so.ttsOpts, ttsRate: so.ttsRate, mus: so.mus, sfx: so.sfx}, s: S().settings, m: {rounds: MC.rounds, auto: MC.auto !== false, team: MC.team, speed: MC.speed, neg: MC.neg, jok: MC.jok, elim: MC.elim}};
      const url = `${location.origin}${location.pathname}?tv=1&c=${encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(cfg)))))}`;
      let conn;
      try { conn = await new PresentationRequest([url]).start(); }
      catch (e) { if (e?.name !== 'AbortError') toast('Diffusion impossible depuis ce navigateur : utilisez « Caster l\u2019écran » ou « Caster l\u2019onglet ».'); return; }
      TV.remote(conn);
    },
    remote(conn) {
      mm = 'online'; open = true;
      let last = {};
      const send = cmd => { try { conn.send(JSON.stringify({cmd})); } catch (e) {} };
      const draw = () => {
        const m = last;
        const status = m.closed ? 'Salon fermé.' : !m.code ? 'Connexion à la télé…' : m.ph === 'lobby' ? `${plural(m.players, 'joueur')} dans le salon` : m.ph === 'end' ? 'Partie terminée' : `Question ${m.r}/${m.rounds} · ${m.ph === 'q' ? 'les joueurs répondent' : 'résultats'}`;
        card().innerHTML = `<div class="setupf" id="tRemote"><p class="kick">Diffusion sur la télé</p><h2>Télécommande</h2>${m.code ? `<p class="code">${esc(m.code.toUpperCase())}</p><p class="small mute">Les joueurs rejoignent depuis leur téléphone : « Multijoueur », « Duel en ligne », puis ce code (ou le QR code affiché à l\u2019écran).</p>` : ''}
          <p class="gold">${esc(status)}</p>
          <div class="row" style="margin-top:12px">${m.ph === 'lobby' ? `<button class="btn" type="button" data-tv="start" ${m.players ? '' : 'disabled'}>Lancer la partie</button>` : ''}${m.ph === 'rev' ? `<button class="btn" type="button" data-tv="next">${m.end ? 'Voir le classement' : 'Question suivante'}</button>` : ''}${m.ph === 'end' ? '<button class="btn" type="button" data-tv="again">Revanche</button>' : ''}<button class="btn quiet" type="button" data-tv="stop">Arrêter la diffusion</button></div></div>`;
      };
      conn.onmessage = e => { try { last = JSON.parse(e.data); } catch (x) { return; } draw(); };
      conn.onclose = () => { last = {closed: true}; draw(); };
      conn.onterminate = () => { last = {closed: true}; draw(); };
      TV.conn = conn; TV.send = send; draw();
    },
    /* Côté télé (page présentée) : obéir à la télécommande. */
    async receive(cfg) {
      store.update(s => { if (cfg.s) Object.assign(s.settings, cfg.s); if (cfg.m) Object.assign(s.multi, cfg.m); if (cfg.v) Object.assign(s.sound, cfg.v); });
      await TV.open();
      const attach = c => {
        TV.listeners.add(m => { try { c.send(JSON.stringify(m)); } catch (e) {} });
        c.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch (x) { return; }
          if (d.cmd === 'start') OL.hostStart(); if (d.cmd === 'next') OL.hostNext(); if (d.cmd === 'again') OL.hostLobby(); if (d.cmd === 'stop') { OL.leave(); try { c.terminate(); } catch (x) {} } };
        TV.notify();
      };
      const rcv = navigator.presentation?.receiver;
      if (rcv) { const list = await rcv.connectionList; list.connections.forEach(attach); list.onconnectionavailable = e => attach(e.connection); }
    },
    draw(hs, ps, answered) {
      const el = card(), sc = hs?.sc || {}, Cf = hs?.cfg || {};
      const players = Object.entries(sc).map(([k, p]) => ({...p, k}));
      const board = (n = 6) => { const r = players.slice().sort((a, b) => b.s - a.s).slice(0, n); return `<ol class="lb tvlb">${r.map((p, i) => `<li><em>${i + 1}</em>${av(p.av, 'sm')}<span>${esc(p.n)}${p.out ? '<small>éliminé·e</small>' : Cf.team ? `<small>${esc(HN[p.tm] || '')}</small>` : ''}</span><strong>${nf(p.s)}</strong></li>`).join('')}</ol>`; };
      const close = `<button class="btn quiet" type="button" id="oLeave">Fermer le salon</button>`;
      if (!hs || hs.ph === 'lobby') {
        const url = joinUrl(O.code);
        el.innerHTML = `<div class="tvwrap"><div class="tvjoin"><p class="kick">Salon télé · rejoignez avec votre téléphone</p><p class="tvcode">${esc(O.code.toUpperCase())}</p>
          <p class="tvhint">${url ? `Scannez le QR code, ou ouvrez <b>${esc(location.host + location.pathname)}</b> puis « Multijoueur » › « Duel en ligne » et saisissez ce code.` : '« Multijoueur » › « Duel en ligne », puis saisissez ce code.'}</p>
          <div id="tvqr" class="tvqr" aria-hidden="true"></div></div>
          <div class="tvside"><h2>Joueurs (${players.length})</h2>${players.length ? `<div class="tvplayers">${players.map(p => `<div>${av(p.av)}<b>${esc(p.n)}</b>${Cf.team ? `<span>${esc(HN[p.tm] || '')}</span>` : ''}</div>`).join('')}</div>` : '<p class="mute">En attente des joueurs…</p>'}
          <p class="small mute">${Cf.rounds} questions${Cf.auto ? ' · enchaînement automatique' : ''}</p>
          <div class="row"><button class="btn" type="button" id="oGo" ${players.length ? '' : 'disabled'}>Lancer la partie</button>${close}</div></div></div>`;
        if (url) loadQR().then(q => { const box = $('#tvqr'); if (!box || !q) return; const qr = q(0, 'M'); qr.addData(url); qr.make(); box.innerHTML = qr.createSvgTag({cellSize: 6, margin: 2, scalable: true}); }).catch(() => {});
        return;
      }
      if (hs.ph === 'q') {
        const n = players.filter(p => !p.out).length;
        const done = new Set(ps.filter(p => p.presence?.ans?.r === hs.r).map(p => p.peer));
        el.innerHTML = `<div class="tvq"><p class="turn">Question ${hs.r}/${Cf.rounds} · ${esc(E.LVL[hs.q.lvl] || '')} · ${esc(hs.q.cat)}</p>${'<div class="prog" data-timer style="margin:0 0 20px"><i style="width:100%"></i></div>'}
          <p class="tvtext">${esc(hs.q.q)}</p>
          <div class="tvans">${hs.q.o.map((t, i) => `<div class="tvopt"><span class="k">${'ABCD'[i]}</span><span>${esc(t)}</span></div>`).join('')}</div>
          <div class="tvstatus"><span>${answered}/${n} ont répondu</span><span class="tvdots">${players.filter(p => !p.out).map(p => `<span class="${done.has(p.k) ? 'on' : ''}" title="${esc(p.n)}">${av(p.av, 'sm')}</span>`).join('')}</span></div></div>`;
        C.paintTimer(); return;
      }
      if (hs.ph === 'rev') {
        const rv = hs.rev, rows = Object.entries(rv.res).sort((a, b) => b[1].pts - a[1].pts);
        const left = O.autoAt ? Math.max(0, Math.round((O.autoAt - Date.now()) / 1000)) : 0;
        el.innerHTML = `<div class="tvq"><p class="turn">Question ${hs.r}/${Cf.rounds} · résultats</p><p class="tvtext small2">${esc(hs.q.q)}</p>
          <div class="tvans">${hs.q.o.map((t, i) => `<div class="tvopt ${i === rv.a ? 'ok' : 'dim'}"><span class="k">${i === rv.a ? ic('i-check') : 'ABCD'[i]}</span><span>${esc(t)}</span></div>`).join('')}</div>
          <p class="tvx">${esc(rv.x)}</p>
          <div class="tvcols"><ul class="res">${rows.slice(0, 8).map(([k, a]) => `<li class="${a.ok ? 'good' : 'bad'}"><span class="mk">${ic(a.ok ? 'i-check' : 'i-x')}</span><b>${esc(sc[k]?.n || '?')}</b><span>${a.sk ? 'a passé' : a.i === -2 ? 'pas de réponse' : 'réponse ' + 'ABCD'[a.i]}${a.f ? ' · le plus rapide' : ''}</span><strong>${a.pts > 0 ? '+' : ''}${a.pts}</strong></li>`).join('')}</ul>${board(6)}</div>
          <div class="row" style="margin-top:14px"><button class="btn" id="nx" type="button">${hs.end ? 'Voir le classement' : 'Question suivante'}</button>${Cf.auto ? `<span class="mute" id="tvauto">Suite automatique dans ${left} s</span>` : ''}${close}</div></div>`;
        if (Cf.auto) { clearInterval(TV.cd); TV.cd = setInterval(() => { const x = $('#tvauto'); if (!x || !O?.autoAt) return clearInterval(TV.cd); x.textContent = `Suite automatique dans ${Math.max(0, Math.round((O.autoAt - Date.now()) / 1000))} s`; }, 500); }
        $('#nx')?.focus({preventScroll: true});
        return;
      }
      const r = players.slice().sort((a, b) => b.s - a.s);
      el.innerHTML = `<div class="tvq">${OL.board(hs, null)}<div class="row" style="justify-content:center;margin-top:18px"><button class="btn" type="button" id="oAgain">Revanche</button>${close}</div></div>`;
      $('#oAgain')?.focus({preventScroll: true});
      if (O.snd !== 'end' + hs.r) { O.snd = 'end' + hs.r; snd.fx('win'); }
    }
  };

  /* ================= interface ================= */
  function exit() { if (O) OL.leave(); C.stopTimer(); mm = null; M = null; open = false; hud().innerHTML = ''; C.onExit(); }
  $('#card').addEventListener('change', e => {
    if (e.target.id === 'r_team') { L.read(); L.setup(); }
    if (e.target.closest('#oCfg')) OL.cfgChange();
  });
  $('#card').addEventListener('input', e => { if (e.target.type === 'range') { const b = e.target.closest('.ctl')?.querySelector('.rv'); if (b) b.textContent = e.target.value; } });
  $('#card').addEventListener('submit', e => {
    if (e.target.id === 'mForm') { e.preventDefault(); L.read(); L.start(); }
    if (e.target.id === 'oForm') { e.preventDefault(); OL.join(); }
    if (e.target.id === 'tForm') { e.preventDefault(); TV.read(); TV.open(); }
  });
  $('#hud').addEventListener('click', e => { if (e.target.closest('#mQuit')) exit(); });
  return {
    active: () => !!mm && (mm === 'local' ? !!M && M.ph !== 'end' : !!O),
    open: () => open,
    setupLocal: () => { if (O) OL.leave(); L.setup(); },
    setupOnline: (code) => { M = null; OL.setup().then(() => { if (code && $('#oCode')) { $('#oCode').value = code; if (S().profile.name) OL.join(); else $('#oNm')?.focus(); } }); },
    setupTV: () => { M = null; TV.setup(); },
    receiveCast: cfg => { M = null; TV.receive(cfg); },
    quit(silent) { if (TV.conn) { try { TV.send('stop'); } catch (e) {} TV.conn = null; } if (O) OL.leave(); C.stopTimer(); mm = null; M = null; open = false; },
    onClick(e) {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.tv) { if (t.dataset.tv === 'stop') { TV.send('stop'); try { TV.conn.terminate(); } catch (x) {} TV.conn = null; return exit(); } return TV.send(t.dataset.tv); }
      if (t.classList.contains('ans') && !t.disabled) { const i = +t.dataset.i; return mm === 'local' ? L.answer(i) : OL.answer(i); }
      if (t.dataset.jk) return mm === 'local' ? L.joker(t.dataset.jk) : OL.joker(t.dataset.jk);
      switch (t.id) {
        case 'nx': return mm === 'online' ? OL.hostNext() : L.next();
        case 'mShow': M.ph = 'show'; return L.step();
        case 'mAdd': L.read(); saveMC(MC => { MC.pl.push({n: '', tm: MC.pl.length % 4}); }); L.setup(); return $('#mp' + (S().multi.pl.length - 1))?.focus();
        case 'mDel': L.read(); saveMC(MC => { MC.pl.pop(); }); return L.setup();
        case 'mCancel': case 'mExit': return exit();
        case 'mAgain': return L.start();
        case 'mEdit': return L.setup();
        case 'oCreate': return OL.create();
        case 'oGo': return OL.hostStart();
        case 'oLeave': { const tv = O?.display; OL.leave(); return tv ? TV.setup() : OL.setup(); }
        case 'oAgain': return OL.hostLobby();
        case 'tCast': return TV.cast();
      }
    }
  };
}
