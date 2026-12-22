// Le grand quiz de Poudlard — interface. La logique pure est dans engine.js, la persistance dans store.js.
import * as E from './engine.js';
import {createStore, defaultSettings, MAX_GAMES, migrateV1} from './store.js';
import {createSound} from './sound.js';
import {getRooms, getCloud, getSample, STANDALONE} from './net.js';
import {initMulti} from './multi.js';
import {createVoice} from './voice.js';

/* ---------- utilitaires ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const ic = (n, c = 'i') => `<svg class="${c}" aria-hidden="true"><use href="#${n}"/></svg>`;
const av = (i, cls = '') => `<span class="avatar ${cls}" aria-hidden="true"><svg class="i"><use href="#a-${(i | 0) % 8}"/></svg></span>`;
const nf = n => Number(n || 0).toLocaleString('fr-FR');
const sec = ms => ms ? (ms / 1000).toFixed(1).replace('.', ',') + ' s' : '–';
const dfmt = t => new Date(t).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
const plural = (n, w, p = w + 's') => `${nf(n)} ${n > 1 ? p : w}`;
const HOUSE = id => E.HOUSES.find(h => h.id === id);
const houseCrest = (id, sm) => { const h = HOUSE(id); return h ? `<span class="crest" style="background:${h.color};color:${h.ink}">${ic('i-shield')}${esc(h.name)}</span>` : ''; };
const MODES = {
  classic: {name: 'Classique', icon: 'i-play', desc: 'Un nombre de questions fixé, de 5 à 100.'},
  survival: {name: 'Survie', icon: 'i-heart', desc: 'Trois vies : la partie s\u2019arrête à la troisième erreur. Compte pour le classement.'},
  endless: {name: 'Sans fin', icon: 'i-refresh', desc: 'Les questions s\u2019enchaînent jusqu\u2019à ce que vous arrêtiez.'},
  learning: {name: 'Apprentissage', icon: 'i-book', desc: 'Sans chrono ni vies, pour apprendre à son rythme.'},
  expert: {name: 'Expert', icon: 'i-bolt', desc: 'Uniquement des questions Légendaires, 20 secondes chacune.'},
  review: {name: 'Révision', icon: 'i-scroll', desc: 'Vos questions ratées, par répétition espacée.'}
};
const MODE_LABEL = {...Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.name])), daily: 'Défi du jour', multi: 'Multijoueur'};

const store = createStore();
const S = () => store.state;
const snd = createSound(() => S().sound);
const voice = createVoice(() => S().sound, on => snd.duck(on));
let speechNow = '';
/** Lecture automatique d'une question si l'option est activée ; mémorise le texte pour le bouton « Écouter ». */
function autoRead(q, opts) { speechNow = voice.questionText(q, opts); if (S().sound.tts) voice.speak(speechNow); }
const listenBtn = () => voice.ok ? `<button class="listen" type="button" data-act="listen" aria-label="Écouter la question">${ic('i-sound')}<span>Écouter</span></button>` : '';
let BANK = [], BYID = new Map(), CATS = [], GLO = [], DUP = null;
let cloud = null, sample = null, roomsP = null;
const rooms = () => roomsP || (roomsP = getRooms());

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 3600); }
const say = m => { $('#live').textContent = ''; setTimeout(() => { $('#live').textContent = m; }, 30); };
async function copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; } }

/* ---------- questions ---------- */
function voNames(q) {
  if (!GLO.length) return '';
  let txt = [q.q, q.a, q.x].join(' \u2016 '); const hits = [];
  for (const g of GLO) { if (hits.length >= 6) break; if (!g.re.test(txt)) continue; hits.push(g); txt = txt.replace(g.re, ' \u2016 '); }
  return hits.length ? `<p class="vo">En VO : ${hits.map(g => `<b>${esc(g.fr)}</b> \u2192 ${esc(g.en)}`).join(' \u00b7 ')}</p>` : '';
}
const where = q => [q.T ? 'Tome ' + q.T : '', q.F ? 'Film ' + q.F : ''].filter(Boolean).join(' · ');
function tagsHTML(q) {
  return `<div class="tags"><span class="tag l${q.lvl}">${E.LVL[q.lvl] || ''}</span><span class="tag">${esc(E.ORIG[q.orig] || '')}</span><span class="tag">${esc(q.cat)}</span>${where(q) ? `<span class="tag">${esc(where(q))}</span>` : ''}${q.ai ? '<span class="tag ai">Générée par IA, non vérifiée</span>' : ''}</div>`;
}
/** Carte de question commune au solo et au multijoueur. o : {opts, done, pick, correct, hide, sel, head, jok, mine} */
function qBlock(q, o) {
  const ans = o.opts.map((t, i) => {
    let c = '', st = '';
    if (o.done) {
      if (i === o.correct) { c = 'ok' + (i === o.pick ? ' pop' : ''); st = `${ic('i-check')}Bonne réponse`; }
      else if (i === o.pick) { c = 'ko shake'; st = `${ic('i-x')}Votre réponse`; }
      else c = 'dim';
    } else if (o.sel === i) c = 'sel';
    if (o.mine === i) { c += ' sel'; st = 'Votre choix'; }
    const hid = !o.done && o.hide?.includes(i);
    return `<button type="button" class="ans ${c}${hid ? ' gone' : ''}" data-i="${i}" ${o.done || hid || o.lock ? 'disabled' : ''} aria-label="Réponse ${'ABCD'[i]} : ${esc(t)}${st ? ' — ' + st.replace(/<[^>]+>/g, '') : ''}"><span class="k">${'ABCD'[i]}</span><span class="t">${esc(t)}</span>${st ? `<span class="st">${st}</span>` : ''}</button>`;
  }).join('');
  return (o.head || '') + tagsHTML(q) + `<div class="qrow"><p class="qtext" id="qtext">${esc(q.q)}</p>${o.done ? '' : listenBtn()}</div><div class="answers" role="group" aria-labelledby="qtext">${ans}</div>` + (o.jok || '');
}
function srcLine(q) {
  const link = /^https:\/\//.test(q.url || '') ? `<a href="${esc(q.url)}" target="_blank" rel="noopener">Consulter la source</a>` : '';
  return q.src || link ? `<p class="src">${q.src ? `<span>Source : ${esc(q.src)}</span>` : ''}${link}</p>` : '';
}
function fbBlock(q, good, timeout, extra, report = true) {
  const head = good ? `${ic('i-check')}Exact !` : timeout ? `${ic('i-clock')}Temps écoulé` : `${ic('i-x')}Pas tout à fait`;
  return `<div class="fb ${good ? 'good' : 'bad'}" role="status"><h3>${head}${extra ? ` <span class="small mute">${extra}</span>` : ''}</h3>${good ? '' : `<p>La bonne réponse : <strong>${esc(q.a)}</strong></p>`}<p>${esc(q.x)}</p>${voNames(q)}${srcLine(q)}${report && !q.ai ? `<button class="link" type="button" data-act="report" data-id="${esc(q.id)}">${ic('i-flag')} Signaler un problème</button><div class="report-slot"></div>` : ''}</div>`;
}
const revealBlock = q => `<div class="fb good"><h3>${ic('i-check')}Réponse : ${esc(q.a)}</h3><p>${esc(q.x)}</p>${voNames(q)}${srcLine(q)}</div>`;

const matchWith = D => q => D.orig.includes(q.orig) && (D.mode === 'expert' ? q.lvl === 3 : D.lvl.includes(q.lvl)) && D.cat.includes(q.cat)
  && (!q.T || D.tome.includes(q.T)) && (!q.F || D.film.includes(q.F));
const poolFor = D => BANK.filter(matchWith(D));
function drawFrom(pool) {
  if (!pool.length) return null;
  const seen = new Set(S().seen);
  let un = pool.filter(q => !seen.has(q.id));
  if (!un.length) { const ids = new Set(pool.map(q => q.id)); store.update(s => { s.seen = s.seen.filter(i => !ids.has(i)); }); un = pool; toast('Toute cette sélection a été vue : nouveau tirage.'); }
  return pick(un);
}
const drawQuestion = lvl => { const D = S().settings, p = poolFor(D); const l = lvl ? p.filter(q => q.lvl === lvl) : p; return drawFrom(l.length ? l : p); };
const roundLevel = () => { const ls = [...new Set(poolFor(S().settings).map(q => q.lvl))]; return ls.length ? pick(ls) : 0; };
const markSeen = id => store.update(s => { if (!s.seen.includes(id)) { s.seen.push(id); if (s.seen.length > 20000) s.seen.splice(0, 5000); } });

/* ---------- chronomètre ---------- */
let timer = null, tLeft = 0, tDur = 0;
function startTimer(dur, onEnd) {
  stopTimer(); tDur = dur; tLeft = dur; paintTimer(); if (!dur) return;
  timer = setInterval(() => {
    const was = Math.ceil(tLeft); tLeft = Math.max(0, tLeft - .25);
    // dernières secondes : tic-tac qui monte et s'accélère, puis gong
    if (tLeft > 0 && Math.ceil(tLeft) < was && was <= 5) snd.fx('hurry', Math.ceil(tLeft));
    else if (tLeft > 0 && tLeft <= 3 && tLeft % 1 === .5) snd.fx('hurry2');
    paintTimer();
    if (tLeft <= 0) { stopTimer(); snd.fx('timeup'); onEnd(); }
  }, 250);
}
function stopTimer() { clearInterval(timer); timer = null; }
function paintTimer() {
  for (const el of $$('[data-timer]')) {
    const f = tDur ? tLeft / tDur : 0, low = tLeft < Math.max(5, tDur / 4);
    el.classList.toggle('low', low);
    const c = el.querySelector('.fg'); if (c) c.style.strokeDashoffset = String(151 * (1 - f));
    const b = el.querySelector('b'); if (b) b.textContent = Math.ceil(tLeft);
    const i = el.querySelector('i'); if (i) i.style.width = f * 100 + '%';
  }
}
const ringHTML = () => `<div class="ring" data-timer role="timer" aria-label="Temps restant"><svg viewBox="0 0 54 54"><circle class="bg" cx="27" cy="27" r="24"/><circle class="fg" cx="27" cy="27" r="24" stroke-dasharray="151" stroke-dashoffset="0"/></svg><b>${Math.ceil(tLeft)}</b></div>`;

/* ---------- IA (artefact Claude) ---------- */
let aiQ = [], aiAsked = [], aiBusy = null;
async function fetchAI(D) {
  if (!sample) return 0;
  if (aiBusy) return aiBusy;
  const src = D.orig.map(o => E.ORIG[o]).join(', '), lv = (D.mode === 'expert' ? [3] : D.lvl).map(l => E.LVL[l]).join(', ');
  const th = D.cat.length === CATS.length ? 'tous thèmes' : D.cat.join(', ');
  const prompt = `Tu es un spécialiste absolu de l'univers Harry Potter (7 romans dans la traduction française de Jean-François Ménard chez Gallimard, 8 films, Les Animaux fantastiques, L'Enfant maudit, écrits annexes, édition et traduction).
Rédige 5 questions de QCM en français, très pointues, jamais évidentes. Sources : ${src}. Niveaux : ${lv}. Thèmes : ${th}.
Règles : uniquement des faits dont tu es absolument certain ; une seule bonne réponse indiscutable ; trois leurres plausibles, de même nature et de longueur comparable, qui ne contiennent pas la bonne réponse ; pas de « toutes ces réponses » ; noms français des romans.
N'utilise aucun de ces sujets : ${aiAsked.slice(-40).join(' | ') || 'aucun'}.
Réponds uniquement avec un tableau JSON de 5 objets : {"q","a","w":[3 leurres],"x":"explication courte","src":"tome, chapitre ou film","cat":"thème court","lvl":1|2|3,"orig":"livres"|"films"|"etendu"|"coulisses"}.`;
  aiBusy = (async () => {
    try {
      const r = await sample.json(prompt, {modelTier: 'complex'});
      const arr = (Array.isArray(r) ? r : r?.questions || []).map((o, i) => o && E.enrich({id: 'ai' + Date.now() + i, ai: true, q: String(o.q || ''), a: String(o.a || ''), w: Array.isArray(o.w) ? o.w.slice(0, 3).map(String) : [], x: String(o.x || ''), src: String(o.src || ''), cat: String(o.cat || 'Divers').slice(0, 40), lvl: [1, 2, 3].includes(+o.lvl) ? +o.lvl : 2, orig: E.ORIG[o.orig] ? o.orig : 'livres'}))
        .filter(q => q && E.validateAIQuestion(q, DUP).ok);
      arr.forEach(q => aiAsked.push(q.q)); aiQ.push(...arr);
      return arr.length;
    } catch (e) {
      if (e?.code === 'not_granted') sample = null;
      return 0;
    } finally { aiBusy = null; }
  })();
  return aiBusy;
}

/* ---------- partie solo ---------- */
let GS = null, LAST = null;
const inGame = () => !!GS && !GS.done || multi.active();
function newGameState(cfg) {
  const D = structuredClone(cfg.settings || S().settings);
  const mode = cfg.mode || D.mode;
  const chrono = mode === 'learning' ? 0 : mode === 'expert' ? 20 : mode === 'daily' ? 30 : D.chrono;
  const total = mode === 'classic' || mode === 'expert' ? D.n : cfg.ids ? cfg.ids.length : 0;
  return {cfg, mode, D, chrono, total, ids: cfg.ids || null, daily: cfg.daily || null, ranked: !!cfg.ranked, idx: 0, answers: [], score: 0, streak: 0, lives: mode === 'survival' ? 3 : 0,
    q: null, opts: [], picked: -1, sel: -1, t0: 0, done: false, startedAt: Date.now(), wrongIds: []};
}
function startGame(cfg) {
  if (multi.open()) multi.quit(true);
  stopTimer(); GS = newGameState(cfg);
  if (GS.mode === 'review' && !GS.ids?.length) { GS = null; toast('Aucune question à réviser pour l\u2019instant.'); return go('revisions'); }
  if (GS.ids && !GS.ids.length) { GS = null; toast('Aucune question disponible.'); return; }
  if (!GS.ids && !poolFor(GS.D).length && !(sample && GS.D.ai !== 'off')) { GS = null; toast('Aucune question ne correspond à cette sélection.'); return go('jouer'); }
  go('partie'); nextQuestion();
}
async function nextQuestion() {
  const g = GS; if (!g) return;
  stopTimer();
  if (g.total && g.idx >= g.total) return finishGame(true);
  let q = null;
  if (g.ids) q = BYID.get(g.ids[g.idx]) || null;
  else {
    const pool = poolFor(g.D), unseen = pool.filter(x => !S().seen.includes(x.id)).length;
    if (sample && g.D.ai !== 'off' && (g.D.ai === 'mix' && Math.random() < .2 || !unseen)) {
      if (!aiQ.length) { $('#card').innerHTML = '<div class="load"><span class="dot"></span>Le Choixpeau compose de nouvelles questions…</div>'; await fetchAI(g.D); }
      q = aiQ.shift() || null; if (aiQ.length < 2) fetchAI(g.D);
    }
    if (!q) q = drawFrom(pool);
  }
  if (!q) { if (g.ids) { g.idx++; return nextQuestion(); } return finishGame(true); }
  if (GS !== g) return;
  g.q = q; g.picked = -1; g.sel = -1; g.idx++;
  g.opts = g.daily ? E.dailyOptions(q, g.daily) : shuffle([q.a, ...q.w.slice(0, 3)]);
  g.t0 = Date.now(); tLeft = g.chrono;
  renderGame();
  startTimer(g.chrono, () => answer(-2));
  $('#card .ans:not(:disabled)')?.focus({preventScroll: true});
  if (S().sound.tts) autoRead(q, g.opts); else { speechNow = voice.questionText(q, g.opts); say(`Question ${g.idx}. ${q.q}`); }
}
function hudHTML() {
  const g = GS, n = g.total;
  const stat = (l, v) => `<div class="stat"><span>${l}</span><strong>${v}</strong></div>`;
  const lives = g.mode === 'survival' ? `<div class="stat"><span>Vies</span><span class="hearts" aria-label="${g.lives} vies restantes">${[0, 1, 2].map(i => `<span class="${i < g.lives ? '' : 'off'}">${ic('i-heart')}</span>`).join('')}</span></div>` : '';
  const canStop = !n && g.mode !== 'survival';
  return `<div class="gbar">${stat('Question', n ? `${g.idx}/${n}` : g.idx)}${stat('Score', nf(g.score))}${stat('Série', g.streak)}${lives}<span class="sp"></span>${g.chrono && g.picked === -1 ? ringHTML() : ''}<button class="btn quiet sm" type="button" data-act="${canStop ? 'stop' : 'quit'}">${canStop ? 'Terminer' : 'Abandonner'}</button></div>
  ${n ? `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${g.idx}" aria-label="Progression"><i style="width:${(g.idx - (g.picked === -1 ? 1 : 0)) / n * 100}%"></i></div>` : ''}
  <p class="kick">${esc(g.daily ? `Défi du ${dfmt(g.daily + 'T12:00:00Z')}${g.ranked ? '' : ' · entraînement, non classé'}` : MODE_LABEL[g.mode])}</p>`;
}
function renderGame() {
  const g = GS; if (!g || !g.q) return;
  $('#hud').innerHTML = hudHTML();
  const done = g.picked !== -1;
  let h = qBlock(g.q, {opts: g.opts, done, pick: g.picked, correct: g.opts.indexOf(g.q.a), sel: g.sel});
  if (done) {
    const ok = g.opts[g.picked] === g.q.a, a = g.answers[g.answers.length - 1];
    h += fbBlock(g.q, ok, g.picked === -2, ok ? `+${a.pts} points` : '');
    const last = g.total ? g.idx >= g.total : (g.mode === 'survival' && g.lives <= 0);
    h += `<div class="next"><button class="btn" type="button" id="nx">${last ? `${ic('i-trophy')}Voir les résultats` : 'Question suivante'}</button>${g.total || g.mode === 'survival' ? '' : '<button class="btn quiet" type="button" data-act="stop">Terminer la partie</button>'}</div>`;
  } else if (S().settings.confirm) h += `<div class="next"><button class="btn" type="button" id="validate" ${g.sel < 0 ? 'disabled' : ''}>Valider ma réponse</button></div>`;
  $('#card').innerHTML = h;
  paintTimer();
}
function select(i) {
  const g = GS; if (!g || g.picked !== -1) return;
  if (S().settings.confirm && i >= 0) { g.sel = i; renderGame(); $(`#card .ans[data-i="${i}"]`)?.focus(); return; }
  answer(i);
}
function answer(i) {
  const g = GS; if (!g || g.picked !== -1) return;
  const ms = Date.now() - g.t0; stopTimer();
  g.picked = i;
  const q = g.q, ok = i >= 0 && E.isCorrect(q, g.opts[i]);
  g.streak = ok ? g.streak + 1 : 0;
  const pts = E.soloPoints(q, {ok, ms, chrono: g.chrono, streak: g.streak});
  g.score += pts;
  if (!ok && g.mode === 'survival') g.lives--;
  g.answers.push({id: q.id, cat: q.cat, lvl: q.lvl, orig: q.orig, T: q.T, F: q.F, ok, ms: i === -2 ? 0 : ms, pts, ai: !!q.ai, chosen: i >= 0 ? g.opts[i] : null});
  if (!ok) g.wrongIds.push(q.id);
  if (!q.ai) {
    markSeen(q.id);
    store.update(s => {
      const e = s.qs[q.id];
      if (ok && !E.isToReview(e) && g.mode !== 'review') { if (e) s.qs[q.id] = {...e, n: e.n + 1, ok: e.ok + 1, last: Date.now()}; }
      else s.qs[q.id] = E.srsUpdate(e, ok, Date.now(), i >= 0 ? g.opts[i] : null);
    });
  }
  snd.fx(ok ? 'ok' : 'ko');
  voice.stop();
  const verdict = ok ? 'Exact !' : `${i === -2 ? 'Temps écoulé.' : 'Raté.'} La bonne réponse était : ${q.a}.`;
  if (S().sound.tts && S().sound.ttsFb) setTimeout(() => voice.speak(verdict), 350); else say(verdict);
  renderGame();
  $('#nx')?.focus({preventScroll: true});
  if (sample && !g.ids && g.D.ai !== 'off' && aiQ.length < 2 && !aiBusy) fetchAI(g.D);
}
function finishGame(completed, silent) {
  const g = GS; if (!g || g.done) return;
  stopTimer(); g.done = true;
  if (!g.answers.length) { GS = null; return silent ? undefined : go('accueil'); }
  const s = E.summarize(g.answers, {mode: g.mode, completed, score: g.score});
  s.fastLegend = g.answers.filter(a => a.ok && a.lvl === 3 && a.ms > 0 && a.ms < 3000).length;
  const before = {...S().T}, lvlBefore = E.levelInfo(S().xp).level;
  const xp = E.xpForGame(s);
  let unlocked = [];
  store.update(st => {
    st.T = E.addToTotals(st.T, s);
    st.xp += xp;
    if (g.daily && g.ranked) st.daily[g.daily] = {score: g.score, ok: s.ok, n: s.n, t: Date.now()};
    st.games.unshift({t: Date.now(), mode: g.mode, n: s.n, ok: s.ok, score: g.score, ms: s.avgMs, xp, cats: s.cats, lvls: s.lvls, streak: s.bestStreak, completed, daily: g.daily || undefined, wrong: g.wrongIds.slice(0, 100)});
    st.games.length = Math.min(st.games.length, MAX_GAMES);
    unlocked = E.checkAchievements({s, T: st.T, xp: st.xp, profile: st.profile, dailyStreak: E.dailyStreak(st.daily, E.dayKey())}, st.ach);
    for (const id of unlocked) st.ach[id] = Date.now();
  });
  const records = [];
  if (g.score > before.bestScore && before.games) records.push(`Meilleur score : ${nf(g.score)} (avant ${nf(before.bestScore)})`);
  if (s.bestStreak > before.bestStreak && before.games) records.push(`Meilleure série : ${s.bestStreak} (avant ${before.bestStreak})`);
  LAST = {g, s, xp, unlocked, records, levelUp: E.levelInfo(S().xp).level > lvlBefore ? E.levelInfo(S().xp) : null};
  if (cloud && g.mode === 'survival' && completed) cloud.pushBest && pushBest(g.score);
  if (cloud && g.daily && g.ranked) cloud.submitDaily(g.daily, {score: g.score, ok: s.ok}, S().profile).catch(() => toast('Score gardé sur cet appareil : classement du jour injoignable.'));
  GS = null;
  if (silent) return;
  snd.fx(unlocked.length || records.length ? 'win' : 'end');
  go('resultats');
}
let myBest = 0;
async function pushBest(score) {
  if (!cloud || score <= myBest) return;
  try { await cloud.pushBest(score, S().profile); myBest = score; toast('Nouveau record ajouté au classement.'); }
  catch (e) { toast('Record gardé sur cet appareil : classement injoignable.'); }
}

/* ---------- vue : résultats ---------- */
function vResults() {
  const L = LAST; if (!L) return go('accueil');
  const {g, s, xp} = L, info = E.levelInfo(S().xp);
  const catRows = Object.entries(s.cats).sort((a, b) => b[1][1] - a[1][1]);
  const wrong = g.answers.filter(a => !a.ok && !a.ai);
  const title = s.ok === s.n && s.n >= 5 ? 'Sans faute !' : s.pct >= 80 ? 'Remarquable' : s.pct >= 50 ? 'Bien joué' : 'Partie terminée';
  $('[data-view="resultats"]').innerHTML = `
  <div class="grid" style="max-width:980px;margin:0 auto">
   <div class="card score-hero">
    <p class="kick">${esc(g.daily ? 'Défi du jour' + (g.ranked ? '' : ' · entraînement') : MODE_LABEL[g.mode])}</p>
    <h1>${title}</h1>
    <div class="big" aria-label="Score">${nf(g.score)}</div>
    <p class="mute">${s.ok} bonne${s.ok > 1 ? 's' : ''} réponse${s.ok > 1 ? 's' : ''} sur ${s.n} · ${s.pct} % · temps moyen ${sec(s.avgMs)}</p>
    <div>${`<span class="medal">${ic('i-star')}+${nf(xp)} XP</span>`}${L.levelUp ? `<span class="medal">${ic('i-trophy')}Niveau ${L.levelUp.level} : ${esc(L.levelUp.title)}</span>` : ''}${L.records.map(r => `<span class="medal">${ic('i-trophy')}${esc(r)}</span>`).join('')}</div>
    <div class="xpbar" style="max-width:420px;margin:16px auto 6px" role="progressbar" aria-valuenow="${info.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progression vers le niveau suivant"><i style="width:${info.pct}%"></i></div>
    <p class="small mute">Niveau ${info.level} · ${esc(info.title)} · ${nf(info.into)} / ${nf(info.need)} XP</p>
    <div class="row" style="justify-content:center;margin-top:14px">
     <button class="btn" type="button" data-act="replay">${ic('i-refresh')}Rejouer avec les mêmes paramètres</button>
     ${wrong.length ? `<button class="btn ghost" type="button" data-act="replay-wrong">${ic('i-scroll')}Revoir mes ${wrong.length} erreur${wrong.length > 1 ? 's' : ''}</button>` : ''}
     <button class="btn ghost" type="button" data-act="share">${ic('i-share')}Partager</button>
     <a class="btn quiet" href="#accueil">${ic('i-home')}Accueil</a>
    </div>
   </div>
   ${L.unlocked.length ? `<div class="card"><h2>Succès débloqué${L.unlocked.length > 1 ? 's' : ''}</h2><div class="badges">${L.unlocked.map(id => badgeHTML(E.ACHIEVEMENTS.find(a => a.id === id), true, true)).join('')}</div></div>` : ''}
   <div class="grid g2">
    <div class="card"><h2>Bilan</h2><div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr))">
     ${kpi(s.ok, 'bonnes réponses')}${kpi(s.ko, 'erreurs')}${kpi(s.pct + ' %', 'de réussite')}${kpi(sec(s.avgMs), 'par question')}${kpi(s.bestStreak, 'meilleure série')}${kpi(nf(xp), 'XP gagnée')}</div></div>
    <div class="card"><h2>Par thème</h2><div class="bars">${catRows.map(([c, [o, n]]) => barHTML(c, o, n)).join('')}</div></div>
   </div>
   ${wrong.length ? `<div class="card"><h2>Vos erreurs</h2><div class="list">${wrong.slice(0, 30).map(a => { const q = BYID.get(a.id); return q ? `<div class="item"><h4>${esc(q.q)}</h4><p class="small">${a.chosen ? `Votre réponse : <span style="color:var(--ko)">${esc(a.chosen)}</span> · ` : 'Pas de réponse · '}Bonne réponse : <strong class="gold">${esc(q.a)}</strong></p><p class="small mute">${esc(q.x)}</p>${srcLine(q)}</div>` : ''; }).join('')}</div></div>` : ''}
  </div>`;
}
const kpi = (v, l) => `<div class="kpi"><strong>${typeof v === 'number' ? nf(v) : esc(v)}</strong><span>${esc(l)}</span></div>`;
const barHTML = (label, o, n, extra = '') => { const p = E.pct(o, n); return `<div class="bar"><b>${esc(label)}</b><span>${p} % · ${nf(o)}/${nf(n)}${extra}</span><em><i style="width:${p}%"></i></em></div>`; };
function shareText() {
  const L = LAST; if (!L) return '';
  const {g, s} = L;
  const grid = g.answers.map(a => a.ok ? '■' : '□').join('');
  const head = g.daily ? `Défi Poudlard du ${dfmt(g.daily + 'T12:00:00Z')}` : `Le grand quiz de Poudlard · ${MODE_LABEL[g.mode]}`;
  return `${head}\n${s.ok}/${s.n} (${s.pct} %) · ${nf(g.score)} points\n${grid}\n${STANDALONE ? location.origin + location.pathname : ''}`.trim();
}
async function share() {
  const t = shareText();
  if (STANDALONE && navigator.share) { try { await navigator.share({text: t}); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  toast(await copy(t) ? 'Résultat copié : collez-le où vous voulez.' : 'Copie impossible ici.');
}

/* ---------- vue : accueil ---------- */
const castle = `<svg class="castle" viewBox="0 0 800 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0f1f"/><stop offset="1" stop-color="#1b2550"/></linearGradient><radialGradient id="moon"><stop offset="0" stop-color="#fff3d1" stop-opacity=".55"/><stop offset="1" stop-color="#fff3d1" stop-opacity="0"/></radialGradient></defs>
 <rect width="800" height="320" fill="url(#sky)"/><circle cx="660" cy="70" r="90" fill="url(#moon)"/><circle cx="660" cy="70" r="26" fill="#f6e7c4"/>
 <g fill="#efe3c4" opacity=".7"><circle cx="90" cy="40" r="1.4"/><circle cx="210" cy="80" r="1"/><circle cx="330" cy="30" r="1.6"/><circle cx="470" cy="60" r="1"/><circle cx="560" cy="24" r="1.3"/><circle cx="760" cy="130" r="1.2"/><circle cx="40" cy="120" r="1"/></g>
 <path d="M0 270C150 240 300 262 430 252S680 236 800 258V320H0Z" fill="#141c3c"/>
 <g fill="#070b18"><path d="M430 320V196h24v-18l12-34 12 34v18h22V150l17-52 17 52v62h24v-44l13-38 13 38v44h34V176l12-32 12 32v144z"/><path d="M640 320V222h16v-24l10-30 10 30v24h32v100z"/><path d="M360 320v-72h22v-20l11-30 11 30v20h40v72z"/><path d="M0 320C140 290 280 296 400 306L800 298V320Z"/></g>
 <g fill="#e8c16a"><rect x="530" y="170" width="5" height="10" rx="2.5"/><rect x="530" y="196" width="5" height="10" rx="2.5"/><rect x="586" y="196" width="4" height="9" rx="2"/><rect x="470" y="210" width="4" height="9" rx="2"/><rect x="660" y="238" width="4" height="8" rx="2"/><rect x="392" y="262" width="4" height="8" rx="2"/><rect x="612" y="232" width="4" height="8" rx="2"/></g></svg>`;
function settingsLabel(D) {
  const m = MODE_LABEL[D.mode] || 'Classique';
  return `${m}${D.mode === 'classic' || D.mode === 'expert' ? ' · ' + D.n + ' questions' : ''}${D.chrono && !['learning', 'expert'].includes(D.mode) ? ' · chrono ' + D.chrono + ' s' : ''}`;
}
function todayDaily() { const k = E.dayKey(); return {k, rec: S().daily[k] || null, streak: E.dailyStreak(S().daily, k)}; }
function profileCard() {
  const st = S(), p = st.profile, info = E.levelInfo(st.xp);
  return `<div class="card"><p class="kick">Votre profil</p><div class="prof">${av(p.avatar)}<div><h3 style="margin:0">${esc(p.name || 'Sorcier sans nom')}</h3><p class="small mute" style="margin:2px 0 0">Niveau ${info.level} · ${esc(info.title)}</p></div><span class="sp"></span>${houseCrest(p.house)}</div>
   <div class="xpbar" style="margin:14px 0 6px" role="progressbar" aria-valuenow="${info.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="XP vers le niveau suivant"><i style="width:${info.pct}%"></i></div>
   <p class="small mute">${nf(info.into)} / ${nf(info.need)} XP vers le niveau ${info.level + 1} · ${Object.keys(st.ach).length}/${E.ACHIEVEMENTS.length} succès</p>
   <a class="btn ghost sm" href="#profil">${p.house ? 'Voir le profil' : 'Choisir ma maison'}</a></div>`;
}
function vHome() {
  const st = S(), T = st.T, d = todayDaily();
  const due = Object.values(st.qs).filter(e => E.isDue(e, Date.now())).length, toRev = Object.values(st.qs).filter(E.isToReview).length;
  const best = st.games.filter(x => x.completed).sort((a, b) => b.score - a.score).slice(0, 3);
  $('[data-view="accueil"]').innerHTML = `
  <div class="hero">
   <div class="card welcome">${castle}
    <p class="kick">${nf(BANK.length)} questions vérifiées</p>
    <h1 id="h-home">Le grand quiz de Poudlard</h1>
    <p>Romans, films, univers étendu, coulisses et noms VF / VO : des questions pointues pour fans exigeants, du premier chapitre à l\u2019épilogue.</p>
    <div class="row"><button class="btn" type="button" data-act="quick">${ic('i-shuffle')}Partie rapide</button><a class="btn ghost" href="#regles">Règles et fonctionnalités</a></div>
   </div>
   <div class="entries">
    <button class="entry main" type="button" data-act="play-last"><span class="em">${ic('i-play')}</span><span><b>Jouer</b><span>${esc(settingsLabel(st.settings))}</span></span></button>
    <a class="entry" href="#jouer"><span class="em">${ic('i-sliders')}</span><span><b>Personnaliser une partie</b><span>Mode, sources, tomes, films, thèmes, difficulté</span></span></a>
    <a class="entry" href="#multijoueur"><span class="em">${ic('i-users')}</span><span><b>Jouer en multijoueur</b><span>Même écran ou duel en ligne avec un code</span></span></a>
   </div>
  </div>
  <div class="grid g3">
   <div class="card"><p class="kick">${ic('i-calendar')} Défi du ${dfmt(d.k + 'T12:00:00Z')}</p><h2>Défi du jour</h2>
    <p class="mute small">Les 10 mêmes questions pour tous les joueurs aujourd\u2019hui. Seule la première tentative compte.</p>
    ${d.rec ? `<div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:12px">${kpi(nf(d.rec.score), 'points')}${kpi(d.rec.ok + '/' + d.rec.n, 'bonnes')}${kpi(d.streak, d.streak > 1 ? 'jours d\u2019affilée' : 'jour')}</div>
      <button class="btn ghost" type="button" data-act="daily">Rejouer pour s\u2019entraîner</button>`
    : `<p>${d.streak ? `Série en cours : <b class="gold">${d.streak} jour${d.streak > 1 ? 's' : ''}</b>. ` : ''}Pas encore joué aujourd\u2019hui.</p><button class="btn wine" type="button" data-act="daily">${ic('i-calendar')}Relever le défi</button>`}
    <div id="dailyBoard" style="margin-top:14px"></div></div>
   ${profileCard()}
   <div class="card"><p class="kick">Vos statistiques</p><h2>En bref</h2>
    <div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr))">${kpi(T.games, 'parties')}${kpi(E.pct(T.ok, T.n) + ' %', 'de réussite')}${kpi(nf(T.bestScore), 'meilleur score')}${kpi(toRev, 'à réviser')}</div>
    <h3 style="margin-top:16px">Derniers records</h3>
    ${best.length ? `<ol class="lb">${best.map((x, i) => `<li><em>${i + 1}</em><span></span><span>${esc(MODE_LABEL[x.mode] || '')}<small>${dfmt(x.t)} · ${x.ok}/${x.n}</small></span><strong>${nf(x.score)}</strong></li>`).join('')}</ol>` : '<p class="empty">Terminez une partie pour inscrire un premier record.</p>'}
    <div class="row" style="margin-top:12px"><a class="btn ghost sm" href="#statistiques">Toutes les statistiques</a>${due ? `<a class="btn ghost sm" href="#revisions">${due} à revoir aujourd\u2019hui</a>` : ''}</div></div>
  </div>`;
  boardDaily($('#dailyBoard'), d.k, 5);
}
let unsubDaily = null;
function boardDaily(el, day, n) {
  if (!el) return;
  if (unsubDaily) { try { unsubDaily(); } catch (e) {} unsubDaily = null; }
  if (!cloud) { el.innerHTML = `<p class="small mute">Classement du jour : ${cloudReady ? 'indisponible (pas de connexion au service partagé).' : 'connexion…'}</p>`; return; }
  el.innerHTML = '<p class="small mute">Chargement du classement du jour…</p>';
  unsubDaily = cloud.subscribeDaily(day, rows => {
    if (!el.isConnected) return;
    if (!rows) { el.innerHTML = '<p class="small mute">Classement du jour injoignable (règles du service à mettre à jour ?).</p>'; return; }
    el.innerHTML = rows.length ? `<h3>Classement du jour</h3><ol class="lb">${rows.slice(0, n).map((r, i) => lbRow(i, r, nf(r.score), `${r.ok ?? '?'}/10`)).join('')}</ol>` : '<p class="small mute">Personne n\u2019a encore joué le défi aujourd\u2019hui.</p>';
  });
}
const lbRow = (i, r, val, sub = '') => `<li class="${r.me ? 'me' : ''}"><em>${i + 1}</em>${av(r.av, 'sm')}<span>${esc(r.name)}${r.me ? ' (vous)' : ''}<small>${r.house && HOUSE(r.house) ? esc(HOUSE(r.house).name) : ''}${sub ? (r.house ? ' · ' : '') + esc(sub) : ''}</small></span><strong>${val}</strong></li>`;

/* ---------- vue : configuration ---------- */
function vSetup() {
  const D = S().settings;
  const cntPool = poolFor(D).length;
  const chip = (k, v, l, on, num) => `<button type="button" class="chip${num ? ' num' : ''}" data-set="${k}" data-v="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`;
  const leg = (t, k) => `<legend>${t}${k ? `<span class="act"><button type="button" data-all="${k}">Tout sélectionner</button><button type="button" data-none="${k}">Tout désélectionner</button></span>` : ''}</legend>`;
  const counts = {}; for (const q of BANK) counts[q.cat] = (counts[q.cat] || 0) + 1;
  const TOMES = ["L'École des sorciers", 'La Chambre des secrets', "Le Prisonnier d'Azkaban", 'La Coupe de feu', "L'Ordre du Phénix", 'Le Prince de sang-mêlé', 'Les Reliques de la Mort'];
  const FILMS = [...TOMES.slice(0, 6), 'Reliques de la Mort, 1re partie', 'Reliques de la Mort, 2e partie'];
  const numbered = D.mode === 'classic' || D.mode === 'expert';
  $('[data-view="jouer"]').innerHTML = `
  <div class="head"><div><p class="kick">Personnaliser une partie</p><h1 id="h-setup">Préparez votre partie</h1><p>Choisissez un mode, puis affinez si vous le souhaitez : tout est déjà sélectionné.</p></div>
   <div class="row"><button class="btn quiet sm" type="button" data-act="setup-random">${ic('i-shuffle')}Sélection aléatoire</button><button class="btn quiet sm" type="button" data-act="setup-reset">${ic('i-refresh')}Réinitialiser</button></div></div>
  <div class="card">
   <fieldset class="fs">${leg('Mode de jeu')}<div class="tiles">${Object.entries(MODES).map(([k, m]) => `<button type="button" class="tile" data-mode="${k}" aria-pressed="${D.mode === k}"><b>${ic(m.icon)}${m.name}</b><span>${m.desc}</span></button>`).join('')}</div></fieldset>
   ${D.mode === 'review' ? `<p class="mute">Le mode Révision utilise vos erreurs enregistrées. Ouvrez la page <a href="#revisions">Révisions</a> pour choisir un thème ou les questions difficiles.</p>` : `
   <div class="grid g2" style="gap:0 28px">
    <div>
     <fieldset class="fs">${leg('Sources', 'orig')}<div class="chips">${Object.entries(E.ORIG).map(([k, l]) => chip('orig', k, l, D.orig.includes(k))).join('')}</div></fieldset>
     <fieldset class="fs">${leg('Difficulté')}<div class="chips">${Object.entries(E.LVL).map(([k, l]) => chip('lvl', k, l, D.mode === 'expert' ? k === '3' : D.lvl.includes(+k))).join('')}</div>${D.mode === 'expert' ? '<p class="small mute">Le mode Expert ne pose que des questions Légendaires.</p>' : ''}</fieldset>
     <fieldset class="fs">${leg('Tomes', 'tome')}<div class="chips">${TOMES.map((t, i) => `<button type="button" class="chip num" data-set="tome" data-v="${i + 1}" aria-pressed="${D.tome.includes(i + 1)}" title="${esc(t)}" aria-label="Tome ${i + 1} : ${esc(t)}">${i + 1}</button>`).join('')}</div></fieldset>
     <fieldset class="fs">${leg('Films', 'film')}<div class="chips">${FILMS.map((t, i) => `<button type="button" class="chip num" data-set="film" data-v="${i + 1}" aria-pressed="${D.film.includes(i + 1)}" title="${esc(t)}" aria-label="Film ${i + 1} : ${esc(t)}">${i + 1}</button>`).join('')}</div></fieldset>
    </div>
    <div>
     <fieldset class="fs">${leg('Thèmes', 'cat')}<div class="chips">${CATS.map(c => chip('cat', c, `${c} (${nf(counts[c])})`, D.cat.includes(c))).join('')}</div></fieldset>
     <fieldset class="fs">${leg('Rythme')}
      ${numbered ? `<div class="ctl"><label for="sN">Nombre de questions : <b class="gold" id="sNv">${D.n}</b></label><input type="range" id="sN" min="5" max="100" step="1" value="${D.n}"></div>` : ''}
      <div class="ctl"><label for="sChrono">Chronomètre<small>${D.mode === 'learning' ? 'Désactivé en apprentissage' : D.mode === 'expert' ? '20 secondes en mode Expert' : 'Bonus de rapidité jusqu\u2019à 10 points'}</small></label>
       <select id="sChrono" ${['learning', 'expert'].includes(D.mode) ? 'disabled' : ''}>${[0, 10, 20, 30, 60].map(v => `<option value="${v}" ${D.chrono === v ? 'selected' : ''}>${v ? v + ' secondes' : 'Désactivé'}</option>`).join('')}</select></div>
      <details class="adv"><summary>${ic('i-sliders')}Options avancées</summary>
       <div class="ctl"><label for="sConfirm">Validation manuelle<small>Choisir, puis confirmer sa réponse</small></label><input type="checkbox" class="sw" id="sConfirm" ${D.confirm ? 'checked' : ''}></div>
       ${voice.ok ? `<div class="ctl"><label for="sTtsQuick">Lecture vocale des questions<small>Vitesse et voix dans Profil › Son</small></label><input type="checkbox" class="sw" id="sTtsQuick" ${S().sound.tts ? 'checked' : ''}></div>` : ''}
       ${sample ? `<div class="ctl"><label for="sAi">Questions générées par IA<small>Signalées « non vérifiée », contrôlées automatiquement</small></label><select id="sAi"><option value="after" ${D.ai === 'after' ? 'selected' : ''}>Quand la sélection est épuisée</option><option value="mix" ${D.ai === 'mix' ? 'selected' : ''}>Mêlées (1 sur 5)</option><option value="off" ${D.ai === 'off' ? 'selected' : ''}>Jamais</option></select></div>` : ''}
      </details>
     </fieldset>
    </div>
   </div>`}
  </div>
  <div class="summary" aria-live="polite"><p><b>${esc(settingsLabel(D))}</b> · ${D.mode === 'review' ? `${Object.values(S().qs).filter(E.isToReview).length} questions à réviser` : `${D.orig.length}/4 sources · ${D.cat.length}/${CATS.length} thèmes · <b>${nf(cntPool)}</b> questions disponibles`}</p>
   <button class="btn" type="button" data-act="setup-start" ${D.mode !== 'review' && !cntPool ? 'disabled' : ''}>${ic('i-play')}Commencer</button></div>`;
}
function setSetting(fn) { store.update(s => fn(s.settings)); vSetup(); }
const ALLV = {orig: () => Object.keys(E.ORIG), tome: () => [1, 2, 3, 4, 5, 6, 7], film: () => [1, 2, 3, 4, 5, 6, 7, 8], cat: () => [...CATS]};
document.addEventListener('click', e => {
  const v = $('[data-view="jouer"]'); if (!v.contains(e.target)) return;
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.mode) return setSetting(D => { D.mode = t.dataset.mode; });
  if (t.dataset.all) return setSetting(D => { D[t.dataset.all] = ALLV[t.dataset.all](); });
  if (t.dataset.none) return setSetting(D => { D[t.dataset.none] = []; });
  if (t.dataset.set) {
    const k = t.dataset.set, val = ['lvl', 'tome', 'film'].includes(k) ? +t.dataset.v : t.dataset.v;
    if (k === 'lvl' && S().settings.mode === 'expert') return;
    return setSetting(D => { const a = D[k], i = a.indexOf(val); if (i >= 0) { if (k === 'lvl' && a.length === 1) return toast('Gardez au moins une difficulté.'); a.splice(i, 1); } else a.push(val); });
  }
});
document.addEventListener('input', e => { if (e.target.id === 'sN') $('#sNv').textContent = e.target.value; });
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'sN') setSetting(D => { D.n = +e.target.value; });
  if (id === 'sChrono') setSetting(D => { D.chrono = +e.target.value; });
  if (id === 'sConfirm') setSetting(D => { D.confirm = e.target.checked; });
  if (id === 'sAi') setSetting(D => { D.ai = e.target.value; });
});

/* ---------- vue : révisions ---------- */
let revFilter = {cat: '', kind: 'all', page: 0};
function reviewList() {
  const now = Date.now();
  return Object.entries(S().qs).filter(([id, e]) => E.isToReview(e) && BYID.has(id)).map(([id, e]) => ({q: BYID.get(id), e}))
    .filter(({q, e}) => (!revFilter.cat || q.cat === revFilter.cat) && (revFilter.kind === 'all' || (revFilter.kind === 'due' ? E.isDue(e, now) : q.lvl === 3)))
    .sort((a, b) => a.e.due - b.e.due);
}
function vReview() {
  const all = Object.entries(S().qs).filter(([id, e]) => E.isToReview(e) && BYID.has(id));
  const now = Date.now(), due = all.filter(([, e]) => E.isDue(e, now)).length, hard = all.filter(([id]) => BYID.get(id).lvl === 3).length;
  const cats = [...new Set(all.map(([id]) => BYID.get(id).cat))].sort();
  const L = reviewList(), per = 20, pages = Math.max(1, Math.ceil(L.length / per)); revFilter.page = Math.min(revFilter.page, pages - 1);
  const items = L.slice(revFilter.page * per, revFilter.page * per + per);
  const when = e => e.due <= now ? 'à revoir maintenant' : 'à revoir le ' + dfmt(e.due);
  $('[data-view="revisions"]').innerHTML = `
  <div class="head"><div><p class="kick">Révision intelligente</p><h1 id="h-rev">Vos questions à revoir</h1><p>Chaque question ratée entre dans votre carnet. Réussie en révision, elle revient de plus en plus tard (1, 3, 7, 16 puis 35 jours) jusqu\u2019à être maîtrisée.</p></div></div>
  <div class="kpis" style="margin-bottom:16px">${kpi(all.length, 'dans le carnet')}${kpi(due, 'à revoir maintenant')}${kpi(hard, 'Légendaires')}${kpi(S().T.reviewOk, 'réussies en révision')}</div>
  <div class="card" style="margin-bottom:16px"><div class="row">
   <button class="btn" type="button" data-act="rev-due" ${due ? '' : 'disabled'}>${ic('i-scroll')}Réviser les ${due} questions du jour</button>
   <button class="btn ghost" type="button" data-act="rev-all" ${all.length ? '' : 'disabled'}>Rejouer toutes mes erreurs</button>
   <button class="btn ghost" type="button" data-act="rev-hard" ${hard ? '' : 'disabled'}>Questions difficiles</button>
   <span class="sp"></span>
   <label class="sr" for="revCat">Thème</label><select id="revCat" class="inp" style="width:auto">${['', ...cats].map(c => `<option value="${esc(c)}" ${revFilter.cat === c ? 'selected' : ''}>${c ? esc(c) : 'Tous les thèmes'}</option>`).join('')}</select>
   <label class="sr" for="revKind">Filtre</label><select id="revKind" class="inp" style="width:auto"><option value="all" ${revFilter.kind === 'all' ? 'selected' : ''}>Toutes</option><option value="due" ${revFilter.kind === 'due' ? 'selected' : ''}>À revoir maintenant</option><option value="hard" ${revFilter.kind === 'hard' ? 'selected' : ''}>Légendaires</option></select>
   ${revFilter.cat ? `<button class="btn wine sm" type="button" data-act="rev-cat">Réviser ce thème</button>` : ''}
  </div></div>
  ${L.length ? `<div class="list">${items.map(({q, e}) => `<div class="item"><h4>${esc(q.q)}</h4>
    <p class="small">${e.wrong ? `Votre réponse : <span style="color:var(--ko)">${esc(e.wrong)}</span> · ` : ''}Bonne réponse : <strong class="gold">${esc(q.a)}</strong></p>
    <p class="small mute">${esc(q.x)}</p>${srcLine(q)}
    <div class="meta"><span>${esc(q.cat)} · ${E.LVL[q.lvl]}</span><span>${plural(e.n, 'tentative')}, ${plural(e.miss || 0, 'erreur')}</span><span>Boîte ${e.box}/5 · ${when(e)}</span>
     <span class="row" style="gap:4px">Reporter : ${[1, 3, 7].map(d => `<button class="link" type="button" data-post="${esc(q.id)}" data-d="${d}">${d} j</button>`).join(' ')} · <button class="link" type="button" data-master="${esc(q.id)}">Je la connais</button></span></div></div>`).join('')}</div>
    ${pages > 1 ? `<div class="pager"><button class="btn quiet sm" type="button" data-page="-1" ${revFilter.page ? '' : 'disabled'}>Précédentes</button><span class="small mute">Page ${revFilter.page + 1} / ${pages}</span><button class="btn quiet sm" type="button" data-page="1" ${revFilter.page < pages - 1 ? '' : 'disabled'}>Suivantes</button></div>` : ''}`
  : `<p class="empty">${all.length ? 'Aucune question pour ce filtre.' : 'Votre carnet est vide : les questions ratées apparaîtront ici.'}</p>`}`;
}
const startReview = ids => startGame({mode: 'review', ids: shuffle(ids).slice(0, 50), settings: {...S().settings, chrono: 0}});
document.addEventListener('change', e => {
  if (e.target.id === 'revCat') { revFilter.cat = e.target.value; revFilter.page = 0; vReview(); }
  if (e.target.id === 'revKind') { revFilter.kind = e.target.value; revFilter.page = 0; vReview(); }
});
document.addEventListener('click', e => {
  const v = $('[data-view="revisions"]'); if (!v.contains(e.target)) return;
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.post) { store.update(s => { s.qs[t.dataset.post] = E.srsPostpone(s.qs[t.dataset.post], +t.dataset.d, Date.now()); }); toast(`Reportée de ${t.dataset.d} jour${t.dataset.d > 1 ? 's' : ''}.`); vReview(); }
  if (t.dataset.master) { store.update(s => { s.qs[t.dataset.master] = {...s.qs[t.dataset.master], box: 0, due: 0}; }); toast('Question retirée du carnet.'); vReview(); }
  if (t.dataset.page) { revFilter.page += +t.dataset.page; vReview(); }
});

/* ---------- vue : statistiques ---------- */
function lineChart(vals) {
  if (vals.length < 2) return '<p class="empty">Le graphique apparaîtra après deux parties terminées.</p>';
  const w = 640, h = 180, p = 28, mx = Math.max(...vals, 1);
  const pts = vals.map((v, i) => [p + i * (w - 2 * p) / (vals.length - 1), h - p - v / mx * (h - 2 * p)]);
  const d = pts.map((x, i) => (i ? 'L' : 'M') + x[0].toFixed(1) + ' ' + x[1].toFixed(1)).join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Score des ${vals.length} dernières parties, de ${nf(vals[0])} à ${nf(vals[vals.length - 1])}, maximum ${nf(mx)}"><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4b25e" stop-opacity=".35"/><stop offset="1" stop-color="#d4b25e" stop-opacity="0"/></linearGradient></defs>
   ${[0, .5, 1].map(f => `<line class="gl" x1="${p}" x2="${w - p}" y1="${h - p - f * (h - 2 * p)}" y2="${h - p - f * (h - 2 * p)}"/><text x="2" y="${h - p - f * (h - 2 * p) + 4}">${nf(Math.round(mx * f))}</text>`).join('')}
   <path class="ar" d="${d}L${pts[pts.length - 1][0]} ${h - p}L${pts[0][0]} ${h - p}Z"/><path class="ln" d="${d}"/>${pts.map((x, i) => `<circle cx="${x[0]}" cy="${x[1]}" r="3" fill="#ecd391"><title>Partie ${i + 1} : ${nf(vals[i])} points</title></circle>`).join('')}</svg>`;
}
let unsubTop = null;
function vStats() {
  const st = S(), T = st.T, info = E.levelInfo(st.xp);
  const games = st.games, done = games.filter(g => g.completed);
  const series = done.slice(0, 30).reverse().map(g => g.score);
  const cats = Object.entries(T.cats).sort((a, b) => b[1][1] - a[1][1]);
  $('[data-view="statistiques"]').innerHTML = `
  <div class="head"><div><p class="kick">Tableau de bord</p><h1 id="h-stats">Vos statistiques</h1><p>Calculées à partir des parties enregistrées sur cet appareil${!STANDALONE ? ' et votre compte Claude' : ''}.</p></div></div>
  <div class="kpis" style="margin-bottom:16px;grid-template-columns:repeat(4,minmax(0,1fr))">${kpi(T.games, 'parties terminées')}${kpi(nf(T.n), 'questions répondues')}${kpi(E.pct(T.ok, T.n) + ' %', 'taux de réussite')}${kpi(nf(T.bestScore), 'meilleur score')}${kpi(sec(T.msN ? T.ms / T.msN : 0), 'temps moyen')}${kpi(T.bestStreak, 'meilleure série')}${kpi('Niv. ' + info.level, nf(st.xp) + ' XP')}${kpi(Object.keys(st.ach).length + '/' + E.ACHIEVEMENTS.length, 'succès')}</div>
  <div class="grid g2">
   <div class="card"><h2>Score des dernières parties</h2>${lineChart(series)}</div>
   <div class="card"><h2>Par difficulté</h2><div class="bars">${E.LEVELS.map(l => barHTML(E.LVL[l], T.lvls[l]?.[0] || 0, T.lvls[l]?.[1] || 0)).join('')}</div>
    <h2 style="margin-top:20px">Par source</h2><div class="bars">${Object.entries(E.ORIG).map(([k, l]) => barHTML(l, T.origs[k]?.[0] || 0, T.origs[k]?.[1] || 0)).join('')}</div></div>
   <div class="card"><h2>Par thème</h2>${cats.length ? `<div class="bars">${cats.map(([c, [o, n]]) => barHTML(c, o, n)).join('')}</div>` : '<p class="empty">Aucune réponse enregistrée pour l\u2019instant.</p>'}</div>
   <div class="card"><h2>Classements</h2><div id="topBoard"><p class="small mute">${cloud ? 'Chargement…' : cloudReady ? 'Classement indisponible : pas de connexion au service partagé.' : 'Connexion…'}</p></div><div id="cupBoard" style="margin-top:16px"></div><div id="dailyBoard2" style="margin-top:16px"></div></div>
  </div>
  <div class="card" style="margin-top:16px"><h2>Historique des parties</h2>${games.length ? `<div class="scroll"><table><thead><tr><th>Date</th><th>Mode</th><th class="n">Score</th><th class="n">Bonnes</th><th class="n">Réussite</th><th class="n">XP</th></tr></thead><tbody>
   ${games.slice(0, 50).map(g => `<tr><td>${dfmt(g.t)}</td><td>${esc(MODE_LABEL[g.mode] || g.mode)}${g.completed ? '' : ' <span class="small mute">(interrompue)</span>'}${g.rank ? ` <span class="small mute">· ${g.rank}e/${g.players}</span>` : ''}</td><td class="n">${g.mode === 'multi' ? nf(g.score) : nf(g.score)}</td><td class="n">${g.n ? g.ok + '/' + g.n : '–'}</td><td class="n">${g.n ? E.pct(g.ok, g.n) + ' %' : '–'}</td><td class="n">${nf(g.xp || 0)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Aucune partie enregistrée pour l\u2019instant.</p>'}</div>`;
  boards();
}
function boards() {
  const el = $('#topBoard'); if (!el) return;
  boardDaily($('#dailyBoard2'), E.dayKey(), 10);
  if (!cloud) return;
  if (unsubTop) { try { unsubTop(); } catch (e) {} }
  unsubTop = cloud.subscribeTop(rows => {
    if (!el.isConnected) return;
    if (!rows) { el.innerHTML = '<p class="small mute">Classement injoignable.</p>'; return; }
    const me = rows.find(r => r.me); if (me) myBest = Math.max(myBest, me.best);
    el.innerHTML = `<h3>Classement général · mode Survie</h3>${rows.length ? `<ol class="lb">${rows.map((r, i) => lbRow(i, r, nf(r.best))).join('')}</ol>` : '<p class="small mute">Aucun score pour l\u2019instant : terminez une partie en mode Survie.</p>'}`;
  });
  cloud.houseCup().then(c => {
    const el2 = $('#cupBoard'); if (!el2) return;
    const rows = E.HOUSES.map(h => ({h, ...(c.houses[h.id] || {pts: 0, n: 0})})).sort((a, b) => b.pts - a.pts);
    el2.innerHTML = `<h3>Coupe des quatre maisons</h3><p class="small mute">Somme des meilleurs scores en Survie des joueurs de chaque maison (${plural(c.sample, 'joueur classé', 'joueurs classés')}).</p><div class="bars">${rows.map(r => `<div class="bar"><b>${esc(r.h.name)}</b><span>${nf(r.pts)} pts · ${plural(r.n, 'joueur')}</span><em><i style="width:${rows[0].pts ? r.pts / rows[0].pts * 100 : 0}%;background:${r.h.color}"></i></em></div>`).join('')}</div>`;
  }).catch(() => {});
}

/* ---------- vue : profil ---------- */
let sorting = null;
function badgeHTML(a, on, isNew) {
  return `<div class="bdg ${on ? 'on' : ''} ${isNew ? 'new' : ''}">${ic(on ? 'i-trophy' : 'i-shield')}<b>${esc(a.name)}</b><span>${esc(a.desc)}</span>${on && S().ach[a.id] ? `<span class="small gold">Obtenu le ${dfmt(S().ach[a.id])}</span>` : ''}</div>`;
}
function vProfile() {
  const st = S(), p = st.profile, info = E.levelInfo(st.xp);
  const houseIcon = i => `<svg viewBox="0 0 24 24" class="i">${['<path d="M4 18c2-6 5-10 8-12 3 2 6 6 8 12M8 13h8"/>', '<path d="M6 19c4 0 10-1 10-5s-8-3-8-7 4-4 8-3"/><path d="M16 4l2-1"/>', '<path d="M3 14c4-1 6-5 9-9 3 4 5 8 9 9-4 1-6 3-9 6-3-3-5-5-9-6z"/>', '<path d="M5 15c0-5 3-9 7-9s7 4 7 9H5zM9 12h.01M15 12h.01"/>'][i]}</svg>`;
  $('[data-view="profil"]').innerHTML = `
  <div class="head"><div><p class="kick">Profil</p><h1 id="h-prof">${esc(p.name || 'Votre profil')}</h1><p>Niveau ${info.level} · ${esc(info.title)} · ${nf(st.xp)} XP</p></div></div>
  <div class="grid g2">
   <div class="card"><h2>Identité</h2>
    <label class="small mute" for="pName">Pseudo (affiché dans les classements et les duels)</label>
    <input class="inp" id="pName" maxlength="24" value="${esc(p.name)}" placeholder="Ex. Hermione" autocomplete="off">
    <p class="small mute" style="margin:14px 0 6px">Avatar</p>
    <div class="avs" role="group" aria-label="Choix de l\u2019avatar">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<button type="button" data-av="${i}" aria-pressed="${p.avatar === i}" aria-label="Avatar ${['chouette', 'chat', 'cerf', 'Vif d\u2019or', 'baguette', 'balai', 'Choixpeau', 'éclair'][i]}">${av(i)}</button>`).join('')}</div>
    <div class="xpbar" style="margin:18px 0 6px"><i style="width:${info.pct}%"></i></div><p class="small mute">${nf(info.into)} / ${nf(info.need)} XP vers le niveau ${info.level + 1}</p>
   </div>
   <div class="card"><h2>Votre maison</h2>
    ${sorting ? sortingHTML() : `<div class="houses" role="group" aria-label="Choix de la maison">${E.HOUSES.map((h, i) => `<button type="button" class="house" data-house="${h.id}" aria-pressed="${p.house === h.id}" style="background:${h.color};color:${h.ink}">${houseIcon(i)}<b>${h.name}</b><span>${h.trait}</span></button>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button class="btn ghost" type="button" data-act="sort-start">Laisser le Choixpeau décider</button>${p.house ? '<button class="btn quiet sm" type="button" data-house="">Quitter ma maison</button>' : ''}</div>`}
   </div>
  </div>
  <div class="card" style="margin-top:16px"><h2>Succès · ${Object.keys(st.ach).length}/${E.ACHIEVEMENTS.length}</h2><div class="badges">${E.ACHIEVEMENTS.map(a => badgeHTML(a, !!st.ach[a.id])).join('')}</div></div>
  <div class="card" style="margin-top:16px"><h2>Données</h2><p class="small mute">Vos données restent sur cet appareil${!STANDALONE ? ' et sont synchronisées avec votre compte Claude' : ''}. Copiez-les pour les sauvegarder.</p>
   <div class="row"><button class="btn ghost sm" type="button" data-act="export">Copier mes données</button><button class="btn quiet sm" type="button" data-act="wipe">Réinitialiser ma progression</button></div></div>${soundCard()}`;
}
function sortingHTML() {
  const i = sorting.length, Q = E.SORTING[i];
  return `<p class="kick">Question ${i + 1} sur ${E.SORTING.length}</p><h3>${esc(Q.q)}</h3><div class="list">${Q.a.map(([t, h], k) => `<button type="button" class="ans" data-sort="${h}"><span class="k">${'ABCD'[k]}</span><span>${esc(t)}</span></button>`).join('')}</div><button class="link" type="button" data-act="sort-cancel">Annuler</button>`;
}
function setHouse(id) {
  store.update(s => { s.profile.house = id || null; });
  if (id) { const got = E.checkAchievements({T: S().T, xp: S().xp, profile: S().profile, dailyStreak: 0}, S().ach).filter(x => x === 'choixpeau'); if (got.length) { store.update(s => { s.ach.choixpeau = Date.now(); }); snd.fx('badge'); toast('Succès débloqué : Choixpeau'); } }
  if (cloud && myBest) cloud.pushBest(myBest, S().profile).catch(() => {});
}
document.addEventListener('click', e => {
  const v = $('[data-view="profil"]'); if (!v.contains(e.target)) return;
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.av) { store.update(s => { s.profile.avatar = +t.dataset.av; }); vProfile(); }
  if ('house' in t.dataset) { setHouse(t.dataset.house); vProfile(); }
  if (t.dataset.act === 'sort-start') { sorting = []; vProfile(); }
  if (t.dataset.act === 'sort-cancel') { sorting = null; vProfile(); }
  if ('sort' in t.dataset) {
    sorting.push(+t.dataset.sort);
    if (sorting.length >= E.SORTING.length) { const h = E.HOUSES[E.sortHouse(sorting)]; sorting = null; setHouse(h.id); vProfile(); snd.fx('win'); toast(`Le Choixpeau a parlé : ${h.name} !`); }
    else vProfile();
  }
  if (t.dataset.act === 'export') copy(JSON.stringify(S())).then(ok => toast(ok ? 'Données copiées.' : 'Copie impossible ici.'));
  if (t.dataset.act === 'wipe') {
    if (t.dataset.c !== '1') { t.dataset.c = '1'; t.textContent = 'Cliquer à nouveau pour tout effacer'; return; }
    store.reset(); toast('Progression réinitialisée.'); vProfile();
  }
});
document.addEventListener('change', e => { if (e.target.id === 'pName') { store.update(s => { s.profile.name = e.target.value.trim().slice(0, 24); }); toast('Pseudo enregistré.'); if (cloud && myBest) cloud.pushBest(myBest, S().profile).catch(() => {}); } });

/* ---------- vue : multijoueur et règles ---------- */
function vMulti() {
  const hist = S().games.filter(g => g.mode === 'multi').slice(0, 15);
  $('[data-view="multijoueur"]').innerHTML = `
  <div class="head"><div><p class="kick">Multijoueur</p><h1 id="h-multi">Jouer à plusieurs</h1><p>Même règles de score pour tous : niveau de la question × 10, avec bonus de rapidité, points négatifs, jokers, équipes et élimination au choix.</p></div></div>
  <div class="grid g2">
   <button class="entry main" type="button" data-act="multi-local"><span class="em">${ic('i-users')}</span><span><b>Sur le même écran</b><span>2 à 8 joueurs. Même question pour tous (réponses cachées) ou chacun son tour.</span></span></button>
   <button class="entry" type="button" data-act="multi-online"><span class="em">${ic('i-share')}</span><span><b>Duel en ligne</b><span>Chacun sur son appareil, dans un salon privé ouvert avec un code à 4 lettres.</span></span></button>
   <button class="entry" type="button" data-act="multi-tv" style="grid-column:1/-1"><span class="em">${ic('i-expand')}</span><span><b>Salon télé</b><span>La télé affiche les questions et les scores (Chromecast, Android TV, recopie d\u2019écran) ; chacun répond sur son téléphone.</span></span></button>
  </div>
  <div class="card" style="margin-top:16px"><h2>Historique des duels</h2>${hist.length ? `<ol class="lb">${hist.map((g, i) => `<li><em>${g.rank || '–'}</em><span></span><span>${esc(g.label || 'Partie')}<small>${dfmt(g.t)} · ${g.players} joueurs${g.rank ? ` · ${g.rank === 1 ? 'victoire' : g.rank + 'e place'}` : ''}</small></span><strong>${nf(g.score)}</strong></li>`).join('')}</ol>` : '<p class="empty">Vos parties à plusieurs apparaîtront ici.</p>'}</div>`;
}
function vRules() {
  $('[data-view="regles"]').innerHTML = `
  <div class="head"><div><p class="kick">Mode d\u2019emploi</p><h1 id="h-rules">Règles et fonctionnalités</h1></div></div>
  <div class="grid g2">
   <div class="card"><h2>Les modes</h2><div class="list">${Object.values(MODES).map(m => `<div class="item"><h4>${ic(m.icon)} ${m.name}</h4><p class="small mute" style="margin:0">${m.desc}</p></div>`).join('')}<div class="item"><h4>${ic('i-calendar')} Défi du jour</h4><p class="small mute" style="margin:0">10 questions identiques pour tous les joueurs (2 Moyennes, 3 Difficiles, 3 Expertes, 2 Légendaires), 30 secondes chacune. Seule la première tentative de la journée (UTC) est classée ; les suivantes servent d\u2019entraînement.</p></div></div></div>
   <div class="card"><h2>Le score</h2><p>Chaque bonne réponse rapporte <b>5 points</b> au niveau Moyen, puis <b>10 points par niveau</b> de difficulté (10, 20 ou 30). Avec le chrono, un bonus de rapidité ajoute jusqu\u2019à 10 points. Chaque bonne réponse d\u2019une série ajoute 1 point de plus, jusqu\u2019à 10.</p>
    <h2 style="margin-top:18px">L\u2019expérience</h2><p>5 XP par bonne réponse Moyenne, 10 XP par niveau de difficulté au-delà, 2 XP par tentative, 20 XP pour une partie terminée et 50 XP pour un sans-faute (10 questions minimum). Le défi du jour rapporte 50 % de plus. Les niveaux deviennent progressivement plus longs à atteindre, de Première année à Directeur de Poudlard.</p>
    <h2 style="margin-top:18px">La révision</h2><p>Une question ratée entre dans votre carnet. Réussie en révision, elle passe dans la boîte suivante et revient après 1, 3, 7, 16 puis 35 jours, jusqu\u2019à être maîtrisée.</p></div>
   <div class="card"><h2>Les succès</h2><div class="list">${E.ACHIEVEMENTS.map(a => `<div class="item"><h4>${esc(a.name)}</h4><p class="small mute" style="margin:0">${esc(a.desc)}</p></div>`).join('')}</div></div>
   <div class="card"><h2>Questions et sources</h2><p>Les ${nf(BANK.length)} questions de la banque ont été rédigées à partir des romans (traduction de Jean-François Ménard), des films et de sources publiques (Encyclopédie Harry Potter, HP-Lexicon, Wikipédia), puis dédoublonnées et contrôlées automatiquement : une seule bonne réponse, propositions distinctes. Après chaque réponse, l\u2019explication indique la source et, quand elle existe, un lien vers la page consultée.</p>
    <p>Une erreur ? Le bouton <b>Signaler un problème</b> sous chaque explication l\u2019enregistre${STANDALONE ? ' et l\u2019envoie au service du site quand il est joignable' : ' et l\u2019envoie à l\u2019auteur de la page quand c\u2019est possible'}.</p>
    ${!STANDALONE ? '<p>Les questions générées par IA (dans Claude seulement) sont marquées « non vérifiée » et passent un contrôle automatique : réponse unique, propositions distinctes, pas de doublon avec la banque.</p>' : ''}
    <h2 style="margin-top:18px">Musique</h2><p>« Valse du château », composition originale pour ce quiz. Instruments : banque de sons FluidR3_GM de Frank Wen, licence Creative Commons Attribution 3.0, via le projet midi-js-soundfonts de Benjamin Gleitzman.</p>
    <h2 style="margin-top:18px">Raccourcis clavier</h2><p>Touches 1 à 4 (ou A à D) pour répondre, Entrée pour valider ou continuer.</p></div>
  </div>`;
}

/* ---------- signalement ---------- */
function reportForm(slot, id) {
  slot.innerHTML = `<form class="report" data-qid="${esc(id)}"><label class="small mute" for="rr">Quel est le problème ?</label>
   <select id="rr" class="inp"><option>La bonne réponse est fausse</option><option>Plusieurs réponses sont possibles</option><option>Question ambiguë ou mal formulée</option><option>Faute ou nom mal traduit</option><option>Autre</option></select>
   <label class="small mute" for="rn">Précision (facultatif)</label><input id="rn" class="inp" maxlength="300" autocomplete="off">
   <div class="row"><button class="btn sm" type="submit">Envoyer le signalement</button><button class="btn quiet sm" type="button" data-act="report-cancel">Annuler</button></div></form>`;
  $('#rr', slot).focus();
}
document.addEventListener('submit', async e => {
  const f = e.target.closest('form.report'); if (!f) return;
  e.preventDefault();
  const r = {qid: f.dataset.qid, reason: $('#rr', f).value, note: $('#rn', f).value.trim()};
  store.update(s => { s.reports.unshift({...r, t: Date.now()}); s.reports.length = Math.min(s.reports.length, 100); });
  let sent = false;
  if (cloud) { try { sent = await cloud.report(r); } catch (x) { sent = false; } }
  f.outerHTML = `<p class="small">${sent ? 'Merci : signalement envoyé.' : `Signalement enregistré sur cet appareil (le service partagé n\u2019a pas pu le recevoir). <button class="link" type="button" data-act="report-copy" data-txt="${esc(`Question ${r.qid} — ${r.reason}${r.note ? ' — ' + r.note : ''}`)}">Copier le signalement</button>`}</p>`;
});

/* ---------- multijoueur ---------- */
const multi = initMulti({
  $, $$, esc, shuffle, pick, ic, av, nf, toast, say, snd, store, S, E, rooms, standalone: STANDALONE, autoRead, voice,
  drawQuestion, roundLevel, markSeen, qBlock, fbBlock, revealBlock, startTimer, stopTimer, paintTimer,
  getTLeft: () => tLeft, setTLeft: v => { tLeft = v; },
  go, onExit: () => go('multijoueur'),
  record(entry) {
    store.update(st => {
      const s = {n: 0, ok: 0, mode: 'multi', completed: true, score: entry.score, cats: {}, lvls: {}, origs: {}, bestStreak: 0};
      st.T = E.addToTotals(st.T, s);
      st.games.unshift({t: Date.now(), mode: 'multi', n: entry.n || 0, ok: entry.ok || 0, score: entry.score, xp: 0, completed: true, rank: entry.rank, players: entry.players, label: entry.label});
      st.games.length = Math.min(st.games.length, MAX_GAMES);
      const got = E.checkAchievements({T: st.T, xp: st.xp, profile: st.profile, dailyStreak: 0}, st.ach);
      for (const id of got) st.ach[id] = Date.now();
      if (got.length) setTimeout(() => toast('Succès débloqué : ' + got.map(id => E.ACHIEVEMENTS.find(a => a.id === id).name).join(', ')), 600);
    });
  }
});

/* ---------- actions globales ---------- */
function quickSettings() { return {...defaultSettings(), cat: [...CATS], tome: ALLV.tome(), film: ALLV.film(), mode: 'classic', n: 10}; }
function startDaily() {
  const k = E.dayKey(), ids = E.dailyQuestions(BANK, k).map(q => q.id);
  startGame({mode: 'daily', ids, daily: k, ranked: !S().daily[k], settings: {...quickSettings(), chrono: 30}});
}
function replay() {
  const L = LAST; if (!L) return;
  const c = L.g.cfg;
  if (c.daily) return startDaily();
  if (c.mode === 'review') return startReview(Object.entries(S().qs).filter(([id, e]) => E.isToReview(e) && BYID.has(id)).map(([id]) => id));
  startGame({...c});
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'listen') { if (speechNow) voice.speak(speechNow); return; }
  if (a === 'tts-test') { voice.speak('Bienvenue au grand quiz de Poudlard. Quel est le nom du hibou de Harry ?'); return; }
  if (a === 'quick') return startGame({mode: 'classic', settings: quickSettings()});
  if (a === 'play-last') { const D = S().settings; return D.mode === 'review' ? startReview(Object.entries(S().qs).filter(([id, x]) => E.isDue(x, Date.now()) && BYID.has(id)).map(([id]) => id)) : startGame({mode: D.mode, settings: D}); }
  if (a === 'daily') return startDaily();
  if (a === 'setup-start') { const D = S().settings; return D.mode === 'review' ? go('revisions') : startGame({mode: D.mode, settings: D}); }
  if (a === 'setup-reset') { store.update(s => { s.settings = {...defaultSettings(), cat: [...CATS], tome: ALLV.tome(), film: ALLV.film()}; }); toast('Paramètres réinitialisés.'); return vSetup(); }
  if (a === 'setup-random') {
    const sub = (arr, min) => { const s = shuffle(arr); return s.slice(0, Math.max(min, Math.ceil(Math.random() * s.length))); };
    store.update(s => { const D = s.settings; D.mode = pick(['classic', 'classic', 'survival', 'expert', 'learning']); D.orig = sub(Object.keys(E.ORIG), 1); D.cat = sub(CATS, 4); D.lvl = sub([0, 1, 2, 3], 1).sort(); D.n = pick([10, 15, 20, 30]); D.chrono = pick([0, 20, 30]); D.tome = ALLV.tome(); D.film = ALLV.film(); });
    if (!poolFor(S().settings).length) store.update(s => { s.settings.cat = [...CATS]; s.settings.orig = Object.keys(E.ORIG); });
    toast('Paramètres tirés au sort.'); return vSetup();
  }
  if (a === 'replay') return replay();
  if (a === 'replay-wrong') return startReview(LAST.g.answers.filter(x => !x.ok && !x.ai).map(x => x.id));
  if (a === 'share') return share();
  if (a === 'stop') return finishGame(true);
  if (a === 'quit') { toast('Partie interrompue : elle est enregistrée comme telle.'); return finishGame(false); }
  if (a === 'rev-due') return startReview(Object.entries(S().qs).filter(([id, x]) => E.isDue(x, Date.now()) && BYID.has(id)).map(([id]) => id));
  if (a === 'rev-all') return startReview(Object.entries(S().qs).filter(([id, x]) => E.isToReview(x) && BYID.has(id)).map(([id]) => id));
  if (a === 'rev-hard') return startReview(Object.entries(S().qs).filter(([id, x]) => E.isToReview(x) && BYID.get(id)?.lvl === 3).map(([id]) => id));
  if (a === 'rev-cat') return startReview(Object.entries(S().qs).filter(([id, x]) => E.isToReview(x) && BYID.get(id)?.cat === revFilter.cat).map(([id]) => id));
  if (a === 'multi-local') { if (GS && !GS.done) finishGame(false, true); multi.setupLocal(); return go('partie'); }
  if (a === 'multi-online') { if (GS && !GS.done) finishGame(false, true); multi.setupOnline(); return go('partie'); }
  if (a === 'multi-tv') { if (GS && !GS.done) finishGame(false, true); multi.setupTV(); return go('partie'); }
  if (a === 'report') { const slot = t.nextElementSibling; if (slot) reportForm(slot, t.dataset.id); return; }
  if (a === 'report-cancel') { t.closest('form').remove(); return; }
  if (a === 'report-copy') return copy(t.dataset.txt).then(ok => toast(ok ? 'Signalement copié.' : 'Copie impossible.'));
});
$('#card').addEventListener('click', e => {
  if (multi.open()) return multi.onClick(e);
  const t = e.target.closest('button'); if (!t) return;
  if (t.classList.contains('ans') && !t.disabled) return select(+t.dataset.i);
  if (t.id === 'validate') return answer(GS.sel);
  if (t.id === 'nx') { const g = GS; if (!g) return; const last = g.total ? g.idx >= g.total : (g.mode === 'survival' && g.lives <= 0); return last ? finishGame(true) : nextQuestion(); }
});
addEventListener('keydown', e => {
  if (e.target.closest('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (!$('[data-view="partie"]').classList.contains('on')) return;
  const k = e.key.toLowerCase(), m = {'1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3}[k];
  if (m !== undefined) { const b = $(`#card .ans[data-i="${m}"]`); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
  if (k === 'enter' && !e.target.closest('button')) { const b = $('#validate:not(:disabled)') || $('#nx') || $('#mShow'); if (b) { e.preventDefault(); b.click(); } }
});

/* ---------- en-tête : niveau, son, plein écran ---------- */
function header() {
  const info = E.levelInfo(S().xp), pill = $('#lvlPill');
  pill.querySelector('b').textContent = info.level; pill.querySelector('i span').style.width = info.pct + '%';
  pill.setAttribute('aria-label', `Profil : niveau ${info.level}, ${info.title}`);
  const off = !S().sound.mus && !S().sound.sfx, b = $('#btnSound');
  b.innerHTML = ic(off ? 'i-mute' : 'i-sound'); b.setAttribute('aria-label', off ? 'Remettre le son' : 'Couper le son');
}
$('#btnSound').onclick = () => {
  store.update(s => { const o = s.sound; if (o.mus || o.sfx) { o._was = {mus: o.mus, sfx: o.sfx}; o.mus = false; o.sfx = false; } else Object.assign(o, o._was && (o._was.mus || o._was.sfx) ? o._was : {mus: true, sfx: true}); });
  snd.unlock(); snd.gains(); header(); toast(S().sound.mus || S().sound.sfx ? 'Son activé. Réglages fins dans Profil > Son.' : 'Son coupé.');
};
$('#btnFull').onclick = async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch (e) { toast('Plein écran indisponible ici.'); } };
store.subscribe(() => header());

/* ---------- réglages sonores (dans le profil) ---------- */
function soundCard() {
  const s = S().sound;
  return `<div class="card" style="margin-top:16px" id="soundCard"><h2>Son</h2>
   <div class="ctl"><label for="sMus">Musique de fond<small>Valse originale pour orchestre (cordes, cuivres, chœur, célesta) ; échantillons FluidR3, licence CC BY 3.0</small></label><input type="checkbox" class="sw" id="sMus" ${s.mus ? 'checked' : ''}></div>
   <div class="ctl"><label for="sMusV">Volume de la musique</label><input type="range" id="sMusV" min="0" max="100" value="${s.musV}"></div>
   <div class="ctl"><label for="sSfx">Bruitages<small>Réponses, chrono, succès</small></label><input type="checkbox" class="sw" id="sSfx" ${s.sfx ? 'checked' : ''}></div>
   <div class="ctl"><label for="sSfxV">Volume des bruitages</label><input type="range" id="sSfxV" min="0" max="100" value="${s.sfxV}"></div>
   <h3 style="margin-top:18px">Lecture vocale</h3>
   ${voice.ok ? `<div class="ctl"><label for="sTts">Lire les questions à voix haute<small>Synthèse vocale de votre appareil ; le bouton « Écouter » reste disponible sur chaque question</small></label><input type="checkbox" class="sw" id="sTts" ${s.tts ? 'checked' : ''}></div>
   <div class="ctl"><label for="sTtsOpts">Lire aussi les quatre propositions</label><input type="checkbox" class="sw" id="sTtsOpts" ${s.ttsOpts ? 'checked' : ''}></div>
   <div class="ctl"><label for="sTtsFb">Annoncer le résultat<small>« Exact ! » ou la bonne réponse</small></label><input type="checkbox" class="sw" id="sTtsFb" ${s.ttsFb ? 'checked' : ''}></div>
   <div class="ctl"><label for="sTtsRate">Vitesse de lecture : <b class="gold" id="sTtsRateV">${String(s.ttsRate).replace('.', ',')}</b></label><input type="range" id="sTtsRate" min="0.6" max="1.6" step="0.1" value="${s.ttsRate}"></div>
   <div class="ctl"><label for="sTtsVoice">Voix<small>${voice.voices().length ? plural(voice.voices().length, 'voix française') : 'Aucune voix française détectée : la voix par défaut sera utilisée'}</small></label><select id="sTtsVoice"><option value="">Automatique</option>${voice.voices().map(v => `<option ${v.name === s.ttsVoice ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
   <button class="btn ghost sm" type="button" data-act="tts-test">${ic('i-sound')}Tester la voix</button>` : '<p class="small mute">La synthèse vocale n\u2019est pas disponible dans ce navigateur.</p>'}</div>`;
}
document.addEventListener('change', e => {
  const id = e.target.id;
  if (['sTts', 'sTtsOpts', 'sTtsFb', 'sTtsRate', 'sTtsVoice', 'sTtsQuick'].includes(id)) {
    store.update(s => { const o = s.sound; if (id === 'sTts' || id === 'sTtsQuick') o.tts = e.target.checked; if (id === 'sTtsOpts') o.ttsOpts = e.target.checked; if (id === 'sTtsFb') o.ttsFb = e.target.checked; if (id === 'sTtsRate') o.ttsRate = +e.target.value; if (id === 'sTtsVoice') o.ttsVoice = e.target.value; });
    if (id === 'sTts' || id === 'sTtsQuick') { if (e.target.checked) voice.speak('Lecture vocale activée.'); else voice.stop(); }
    if (id === 'sTtsRate' || id === 'sTtsVoice') voice.speak('Voici la nouvelle voix.');
    return;
  }
  if (!['sMus', 'sSfx', 'sMusV', 'sSfxV'].includes(id)) return;
  store.update(s => { const o = s.sound; if (id === 'sMus') o.mus = e.target.checked; if (id === 'sSfx') o.sfx = e.target.checked; if (id === 'sMusV') o.musV = +e.target.value; if (id === 'sSfxV') o.sfxV = +e.target.value; });
  snd.unlock(); snd.gains(); if (id === 'sSfx' || id === 'sSfxV') snd.fx('tap');
});
document.addEventListener('input', e => { if (e.target.id === 'sTtsRate') $('#sTtsRateV').textContent = e.target.value.replace('.', ','); if (e.target.id === 'sMusV' || e.target.id === 'sSfxV') { store.state.sound[e.target.id === 'sMusV' ? 'musV' : 'sfxV'] = +e.target.value; snd.gains(.05); } });

/* ---------- routeur ---------- */
const VIEWS = {accueil: vHome, jouer: vSetup, partie: null, resultats: vResults, revisions: vReview, statistiques: vStats, profil: vProfile, multijoueur: vMulti, regles: vRules};
let current = '';
function go(v, silent) { if (location.hash.slice(1) === v) route(); else { if (silent) history.replaceState(null, '', '#' + v); location.hash = v; } }
function route() {
  let v = location.hash.slice(1) || 'accueil';
  const inv = /^salon-([a-z]{4})$/.exec(v);
  if (inv) { if (!BANK.length) return; if (GS && !GS.done) finishGame(false, true); multi.setupOnline(inv[1]); history.replaceState(null, '', '#partie'); v = 'partie'; }
  if (!(v in VIEWS)) v = 'accueil';
  if (v === 'partie' && !inGame() && !multi.open()) v = 'accueil';
  if (v === 'resultats' && !LAST) v = 'accueil';
  if (current === 'partie' && v !== 'partie') {
    if (GS && !GS.done) { toast('Partie interrompue : elle est enregistrée comme telle.'); finishGame(false, true); }
    if (multi.open()) multi.quit(true);
  }
  current = v;
  voice.stop();
  $$('section[data-view]').forEach(s => s.classList.toggle('on', s.dataset.view === v));
  $$('.nav a, .tabs a').forEach(a => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.body.classList.toggle('playing', v === 'partie');
  if (VIEWS[v]) VIEWS[v]();
  if (v !== 'partie') scrollTo(0, 0);
  const h = $(`[data-view="${v}"] h1`); if (h && v !== 'partie') { h.setAttribute('tabindex', '-1'); h.focus({preventScroll: true}); }
}
addEventListener('hashchange', route);

/* ---------- démarrage ---------- */
let cloudReady = false;
async function boot() {
  header();
  $('[data-view="accueil"]').innerHTML = '<div class="load"><span class="dot"></span>Ouverture de la bibliothèque…</div>';
  try {
    const r = await fetch('questions.json');
    if (!r.ok) throw new Error(r.status);
    const raw = await r.json();
    BANK = raw.filter(q => E.validateQuestion(q).ok).map(E.enrich);
  } catch (e) { $('[data-view="accueil"]').innerHTML = '<p class="empty">Impossible de charger les questions. Vérifiez la connexion puis rechargez la page.</p>'; return; }
  BYID = new Map(BANK.map(q => [q.id, q])); CATS = [...new Set(BANK.map(q => q.cat))].sort((a, b) => a.localeCompare(b, 'fr'));
  // paramètres explicites : listes vides d'anciennes versions = tout sélectionné
  store.update(s => { const D = s.settings; if (!D._m0) { D._m0 = 1; if ([1, 2, 3].every(l => D.lvl.includes(l)) && !D.lvl.includes(0)) D.lvl = [0, ...D.lvl]; } if (!D.cat.length) D.cat = [...CATS]; if (!D.tome.length) D.tome = ALLV.tome(); if (!D.film.length) D.film = ALLV.film(); D.cat = D.cat.filter(c => CATS.includes(c)); if (!D.cat.length) D.cat = [...CATS]; });
  route();
  const tvq = STANDALONE && new URLSearchParams(location.search).get('tv') === '1' && new URLSearchParams(location.search).get('c');
  if (tvq) { try { const cfg = JSON.parse(decodeURIComponent(escape(atob(tvq)))); multi.receiveCast(cfg); history.replaceState(null, '', location.pathname + '#partie'); route(); } catch (e) { toast('Paramètres de diffusion illisibles.'); } }
  fetch('glossary.json').then(r => r.json()).then(g => {
    const rx = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    GLO = g.filter(x => x && x.fr && x.en && x.fr !== x.en).sort((a, b) => b.fr.length - a.fr.length)
      .map(x => ({fr: x.fr, en: x.en, re: new RegExp('(?<![\\p{L}\\p{N}])' + rx(x.fr) + '(?![\\p{L}\\p{N}])', 'u')}));
  }).catch(() => {});
  setTimeout(() => { DUP = E.buildDupIndex(BANK); }, 1500);
  getSample().then(s => { sample = s; }).catch(() => {});
  getCloud().then(async c => {
    cloud = c; cloudReady = true;
    if (c && c.kind === 'claude') {
      try {
        const r = await c.loadPrivate();
        if (r) { r.seen = S().seen; store.adopt(r); }
        else { // reprise des statistiques de la version 1 enregistrées dans le compte Claude
          const old = await c.loadLegacy();
          if (old && (old.total || 0) > S().T.n) {
            const m = migrateV1(k => k === 'hpquiz-v1' ? JSON.stringify(old) : null);
            store.update(st => { st.T = {...st.T, n: m.T.n, ok: m.T.ok, bestScore: Math.max(st.T.bestScore, m.T.bestScore), bestStreak: Math.max(st.T.bestStreak, m.T.bestStreak), cats: {...m.T.cats, ...st.T.cats}}; st.qs = {...m.qs, ...st.qs}; st.seen = [...new Set([...st.seen, ...m.seen])]; });
          }
        }
      } catch (e) {}
      let t = null; store.subscribe(() => { clearTimeout(t); t = setTimeout(() => { const st = S(); c.savePrivate({...st, seen: []}).catch(() => {}); }, 2500); });
    }
    if (['accueil', 'statistiques'].includes(current)) VIEWS[current]();
  }).catch(() => { cloudReady = true; });
  if (STANDALONE && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
addEventListener('pagehide', () => store.flush());
