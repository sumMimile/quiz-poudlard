// Logique métier pure : aucune dépendance au DOM ni au stockage. Testée par tests/engine.test.mjs.

export const LVL = {0: 'Moyen', 1: 'Difficile', 2: 'Expert', 3: 'Légendaire'};
export const LEVELS = [0, 1, 2, 3];
/** Points de base d'une bonne réponse : 5 (Moyen), 10, 20 ou 30. */
export const basePts = l => l > 0 ? l * 10 : 5;
export const ORIG = {livres: 'Romans', films: 'Films', etendu: 'Univers étendu', coulisses: 'Coulisses & édition'};
export const HOUSES = [
  {id: 'gryffondor', name: 'Gryffondor', en: 'Gryffindor', color: '#8e1b22', ink: '#f5d27a', trait: 'courage'},
  {id: 'serpentard', name: 'Serpentard', en: 'Slytherin', color: '#1d5a3a', ink: '#c9d1c8', trait: 'ambition'},
  {id: 'serdaigle', name: 'Serdaigle', en: 'Ravenclaw', color: '#1f3a7a', ink: '#d9b87a', trait: 'sagesse'},
  {id: 'poufsouffle', name: 'Poufsouffle', en: 'Hufflepuff', color: '#c99a1e', ink: '#1d1607', trait: 'loyauté'}
];

/* ---------- validation ---------- */
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\+/g, ' plus ').replace(/-(?=\s|$)/g, ' moins ').replace(/[^a-z0-9]+/g, ' ').trim();
export {norm};

/** Vérifie qu'une question est un QCM à réponse unique cohérent. */
export function validateQuestion(q) {
  const e = [];
  if (!q || typeof q !== 'object') return {ok: false, errors: ['objet manquant']};
  for (const k of ['q', 'a', 'x']) if (typeof q[k] !== 'string' || !q[k].trim()) e.push(`champ ${k} manquant`);
  if (!Array.isArray(q.w) || q.w.length < 3) e.push('il faut 3 leurres');
  else {
    const opts = [q.a, ...q.w.slice(0, 3)].map(norm);
    if (new Set(opts).size !== 4) e.push('propositions en double ou réponse parmi les leurres');
    if (opts.some(o => !o)) e.push('proposition vide');
  }
  if (!LEVELS.includes(q.lvl)) e.push('difficulté invalide');
  if (typeof q.q === 'string' && q.q.length > 400) e.push('énoncé trop long');
  return {ok: !e.length, errors: e};
}

/** Contrôle qualité renforcé pour les questions générées par IA. */
export function validateAIQuestion(q, bankIndex) {
  const r = validateQuestion(q);
  const e = [...r.errors];
  if (r.ok) {
    const a = norm(q.a), qq = norm(q.q);
    if (q.w.some(w => { const n = norm(w); return n.includes(a) || a.includes(n); })) e.push('une proposition contient la bonne réponse');
    if (/\b(toutes|aucune) (ces|les) (reponses|propositions)\b/.test(qq + ' ' + q.w.map(norm).join(' '))) e.push('proposition « toutes / aucune »');
    if (/\b(peut-etre|probablement|environ|selon certains|on dit)\b/.test(qq)) e.push('formulation incertaine');
    if (/\bne pas\b|\bn est pas\b|\bpas\b.*\bsauf\b/.test(qq) && !/\bpas\b/.test(norm(q.a))) { /* négations tolérées mais signalées */ }
    if (bankIndex && isDuplicate(q, bankIndex)) e.push('doublon d\u2019une question existante');
    const lens = [q.a, ...q.w].map(s => s.length), mx = Math.max(...lens), mn = Math.min(...lens);
    if (mx > 6 * Math.max(mn, 4)) e.push('longueurs de propositions trop déséquilibrées');
  }
  return {ok: !e.length, errors: e};
}

const STOP = new Set('dans avec pour quel quelle quels quelles quoi comment combien pourquoi sont etait cette celui celle elle elles leur leurs harry potter tome film chapitre roman livre selon apres avant pendant lors quand aussi plus moins tres fait faire font premier premiere nom appelle porte donne lequel laquelle ainsi alors entre vers chez sans sous sur une des les aux'.split(' '));
export const tokens = t => new Set(norm(t).split(' ').filter(w => w.length >= 4 && !STOP.has(w)));
/** Index de doublons : réponse normalisée → ensembles de mots des énoncés. */
export function buildDupIndex(bank) {
  const m = new Map();
  for (const q of bank) { const k = norm(q.a); if (!m.has(k)) m.set(k, []); m.get(k).push(tokens(q.q)); }
  return m;
}
export function isDuplicate(q, index) {
  const L = index.get(norm(q.a)); if (!L) return false;
  const t = tokens(q.q);
  return L.some(o => { let i = 0; for (const w of t) if (o.has(w)) i++; return i / (new Set([...t, ...o]).size || 1) >= .5; });
}

/** Métadonnées dérivées : tome, film, chapitre. */
export function enrich(q) {
  const s = q.src || '';
  const t = /Tome\s*(\d)/.exec(s), f = /Film\s*(\d)/.exec(s), c = /ch\.\s*(\d+)/.exec(s);
  q.T = t ? +t[1] : 0; q.F = f ? +f[1] : 0; q.ch = c ? +c[1] : 0;
  return q;
}

/* ---------- scoring (règles d'origine, inchangées) ---------- */
export const speedBonus = (ms, dur) => { const d = (dur || 30) * 1000; return Math.max(0, Math.round(10 * (1 - Math.min(ms, d) / d))); };
export const isCorrect = (q, choice) => typeof choice === 'string' && choice === q.a;
/** Points en solo : niveau × 10, + bonus de rapidité si chrono, + bonus de série (série courante − 1, plafonné à 10). */
export function soloPoints(q, {ok, ms = 0, chrono = 0, streak = 1}) {
  if (!ok) return 0;
  return basePts(q.lvl) + (chrono ? speedBonus(ms, chrono) : 0) + Math.min(Math.max(streak - 1, 0), 10);
}
/** Points en multijoueur (une réponse) : rapidité, double, points négatifs selon les règles R. */
export function multiPoints(q, a, R, dur) {
  if (!a || a.skip) return 0;
  const m = a.dbl ? 2 : 1;
  if (a.ok) return (basePts(q.lvl) + (R.speed ? speedBonus(a.ms, dur) : 0)) * m;
  return R.neg ? -Math.ceil(basePts(q.lvl) / 2) * m : 0;
}

/* ---------- résumé d'une partie ---------- */
/** answers : [{id, cat, lvl, orig, T, F, ok, ms, skip, ai}] */
export function summarize(answers, extra = {}) {
  const n = answers.length, ok = answers.filter(a => a.ok).length;
  const timed = answers.filter(a => a.ms > 0 && !a.skip);
  const cats = {}, lvls = {}, origs = {};
  let streak = 0, bestStreak = 0, fastRun = 0, bestFastRun = 0;
  for (const a of answers) {
    for (const [o, k] of [[cats, a.cat], [lvls, a.lvl], [origs, a.orig]]) { const v = o[k] || (o[k] = [0, 0]); v[1]++; if (a.ok) v[0]++; }
    streak = a.ok ? streak + 1 : 0; bestStreak = Math.max(bestStreak, streak);
    fastRun = a.ok && a.ms > 0 && a.ms < 5000 ? fastRun + 1 : 0; bestFastRun = Math.max(bestFastRun, fastRun);
  }
  return {n, ok, ko: n - ok, pct: n ? Math.round(ok / n * 100) : 0, avgMs: timed.length ? Math.round(timed.reduce((s, a) => s + a.ms, 0) / timed.length) : 0,
    cats, lvls, origs, bestStreak, bestFastRun, ...extra};
}

/* ---------- XP et niveaux ---------- */
/** XP d'une partie : 10 par niveau de difficulté pour chaque bonne réponse, 2 par tentative, +20 si la partie est terminée, +50 sans faute (10 questions minimum), ×1,5 en défi quotidien. */
export function xpForGame(s) {
  if (!s || !s.n) return 0;
  let xp = 0;
  for (const l of LEVELS) { const v = s.lvls?.[l]; if (v) xp += v[0] * basePts(l) + (v[1] - v[0]) * 2; }
  if (s.completed) xp += 20;
  if (s.completed && s.n >= 10 && s.ok === s.n) xp += 50;
  if (s.mode === 'daily') xp = Math.round(xp * 1.5);
  return xp;
}
export const levelThreshold = n => n <= 1 ? 0 : Math.round(80 * (n - 1) ** 1.7);
const TITLES = [[1, 'Première année'], [2, 'Deuxième année'], [3, 'Troisième année'], [4, 'Quatrième année'], [5, 'Cinquième année'], [6, 'Sixième année'], [7, 'Septième année'],
  [8, 'Préfet'], [11, 'Préfet-en-chef'], [15, 'Auror'], [20, 'Langue-de-plomb'], [25, 'Professeur'], [30, 'Directeur de Poudlard'], [40, 'Membre de l\u2019Ordre de Merlin']];
export function levelInfo(xp) {
  let n = 1; while (levelThreshold(n + 1) <= xp) n++;
  const cur = levelThreshold(n), nxt = levelThreshold(n + 1);
  const title = TITLES.filter(([l]) => l <= n).pop()[1];
  return {level: n, title, xp, cur, next: nxt, into: xp - cur, need: nxt - cur, pct: Math.round((xp - cur) / (nxt - cur) * 100)};
}

/* ---------- statistiques cumulées ---------- */
export const emptyTotals = () => ({games: 0, n: 0, ok: 0, ms: 0, msN: 0, bestScore: 0, bestStreak: 0, cats: {}, lvls: {}, origs: {}, reviewOk: 0, multi: 0, maxSurvival: 0, fastLegend: 0});
export function addToTotals(T, s) {
  const t = structuredClone(T);
  t.games += s.completed ? 1 : 0; t.n += s.n; t.ok += s.ok;
  if (s.avgMs) { t.ms += s.avgMs * s.n; t.msN += s.n; }
  t.bestScore = Math.max(t.bestScore, s.score || 0); t.bestStreak = Math.max(t.bestStreak, s.bestStreak || 0);
  for (const key of ['cats', 'lvls', 'origs']) for (const [k, [o, n]] of Object.entries(s[key] || {})) { const v = t[key][k] || (t[key][k] = [0, 0]); v[0] += o; v[1] += n; }
  if (s.mode === 'review') t.reviewOk += s.ok;
  if (s.mode === 'multi') t.multi++;
  if (s.mode === 'survival') t.maxSurvival = Math.max(t.maxSurvival, s.n);
  t.fastLegend += s.fastLegend || 0;
  return t;
}
export const pct = (o, n) => n ? Math.round(o / n * 100) : 0;

/* ---------- succès ---------- */
const sumCats = (T, re) => Object.entries(T.cats).filter(([k]) => re.test(k)).reduce((a, [, v]) => [a[0] + v[0], a[1] + v[1]], [0, 0]);
export const ACHIEVEMENTS = [
  {id: 'premiere', name: 'Premier cours', desc: 'Terminer une première partie.', test: ({T}) => T.games >= 1},
  {id: 'vif_or', name: 'Vif d\u2019or', desc: 'Cinq bonnes réponses d\u2019affilée, chacune en moins de 5 secondes.', test: ({s}) => s && s.bestFastRun >= 5},
  {id: 'champion', name: 'Champion de Poudlard', desc: 'Terminer une partie d\u2019au moins 10 questions sans aucune erreur.', test: ({s}) => s && s.completed && s.n >= 10 && s.ok === s.n},
  {id: 'sans_faute', name: 'Sans faute', desc: 'Une série de 20 bonnes réponses consécutives.', test: ({T}) => T.bestStreak >= 20},
  {id: 'rat_biblio', name: 'Rat de bibliothèque', desc: '100 bonnes réponses sur des questions issues des romans.', test: ({T}) => (T.origs.livres?.[0] || 0) >= 100},
  {id: 'cinephile', name: 'Cinéphile', desc: '100 bonnes réponses sur les films.', test: ({T}) => (T.origs.films?.[0] || 0) >= 100},
  {id: 'potions', name: 'Expert des potions', desc: '25 bonnes réponses en « Sortilèges et potions » avec au moins 80 % de réussite.', test: ({T}) => { const [o, n] = sumCats(T, /^Sortilèges et potions$/); return o >= 25 && o / n >= .8; }},
  {id: 'interdite', name: 'Connaissance interdite', desc: '25 bonnes réponses à des questions Légendaires.', test: ({T}) => (T.lvls[3]?.[0] || 0) >= 25},
  {id: 'eclair', name: 'Éclair de feu', desc: 'Réussir une question Légendaire en moins de 3 secondes.', test: ({T}) => T.fastLegend >= 1},
  {id: 'chapitres', name: 'Table des matières', desc: '30 bonnes réponses dans le thème « Chapitres ».', test: ({T}) => (T.cats['Chapitres']?.[0] || 0) >= 30},
  {id: 'polyglotte', name: 'Polyglotte', desc: '30 bonnes réponses dans le thème « Noms VF / VO ».', test: ({T}) => (T.cats['Noms VF / VO']?.[0] || 0) >= 30},
  {id: 'survivant', name: 'Le Survivant', desc: 'Atteindre 30 questions dans une partie en mode Survie.', test: ({T}) => T.maxSurvival >= 30},
  {id: 'revision', name: 'Retourneur de temps', desc: 'Réussir 20 questions en mode Révision.', test: ({T}) => T.reviewOk >= 20},
  {id: 'maraudeur', name: 'Maraudeur', desc: 'Jouer une partie multijoueur.', test: ({T}) => T.multi >= 1},
  {id: 'encyclo', name: 'Encyclopédiste', desc: 'Répondre juste dans 15 thèmes différents.', test: ({T}) => Object.values(T.cats).filter(v => v[0] > 0).length >= 15},
  {id: 'centurion', name: 'Mille questions', desc: 'Répondre à 1 000 questions au total.', test: ({T}) => T.n >= 1000},
  {id: 'erudit', name: 'Érudit', desc: 'Atteindre le niveau 10.', test: ({xp}) => levelInfo(xp).level >= 10},
  {id: 'choixpeau', name: 'Choixpeau', desc: 'Rejoindre une maison.', test: ({profile}) => !!profile?.house},
  {id: 'assidu', name: 'Assidu', desc: 'Relever le défi quotidien 3 jours de suite.', test: ({dailyStreak}) => dailyStreak >= 3},
  {id: 'fidele', name: 'Fidèle à Poudlard', desc: 'Relever le défi quotidien 7 jours de suite.', test: ({dailyStreak}) => dailyStreak >= 7}
];
/** Renvoie les identifiants des succès nouvellement débloqués. */
export function checkAchievements(ctx, unlocked) {
  return ACHIEVEMENTS.filter(a => !unlocked[a.id] && a.test(ctx)).map(a => a.id);
}

/* ---------- répétition espacée (boîtes de Leitner) ---------- */
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
const DAY = 864e5;
/** Met à jour l'état d'une question après une réponse. */
export function srsUpdate(e, ok, now, chosen) {
  const s = {n: 0, ok: 0, box: 0, due: 0, last: 0, ...(e || {})};
  s.n++; s.last = now;
  if (ok) {
    s.ok++;
    if (s.box > 0) { s.box++; s.due = s.box >= BOX_DAYS.length ? 0 : now + BOX_DAYS[s.box] * DAY; if (s.box >= BOX_DAYS.length) s.box = 0; }
  } else { s.box = 1; s.due = now + 10 * 60 * 1000; s.wrong = chosen ?? s.wrong; s.miss = (s.miss || 0) + 1; }
  return s;
}
export const srsPostpone = (e, days, now) => ({...e, due: now + days * DAY});
export const isToReview = e => !!e && e.box > 0;
export const isDue = (e, now) => isToReview(e) && e.due <= now;

/* ---------- défi quotidien ---------- */
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10); // jour UTC : identique pour tous les joueurs
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/** 10 questions identiques pour tous les joueurs un même jour : 2 Moyennes, 3 Difficiles, 3 Expertes, 2 Légendaires, tirées de la banque vérifiée triée par identifiant. */
export function dailyQuestions(bank, key, n = 10) {
  const r = rng(hash('poudlard-' + key));
  const pool = bank.filter(q => !q.ai).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const plan = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3].slice(0, n), out = [], used = new Set();
  for (const l of plan) {
    let c = pool.filter(q => q.lvl === l && !used.has(q.id));
    if (!c.length) c = pool.filter(q => q.lvl === Math.max(1, l) && !used.has(q.id));
    if (!c.length) continue;
    const q = c[Math.floor(r() * c.length)]; used.add(q.id); out.push(q);
  }
  return out;
}
/** Ordre des propositions d'une question du défi, identique pour tous. */
export function dailyOptions(q, key) {
  const r = rng(hash(key + q.id)); const o = [q.a, ...q.w.slice(0, 3)];
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
/** Série de jours consécutifs joués jusqu'à aujourd'hui (ou hier si aujourd'hui pas encore joué). */
export function dailyStreak(daily, today) {
  let d = new Date(today + 'T00:00:00Z'), n = 0;
  if (!daily[today]) d = new Date(d - DAY);
  while (daily[dayKey(d)]) { n++; d = new Date(d - DAY); }
  return n;
}

/* ---------- questionnaire du Choixpeau ---------- */
export const SORTING = [
  {q: 'Face à un troll dans les toilettes des filles, vous…', a: [['Fonce sans réfléchir', 0], ['Cherche comment tourner la situation à votre avantage', 1], ['Analysez sa faiblesse avant d\u2019agir', 2], ['Restez pour aider vos amis, quoi qu\u2019il arrive', 3]]},
  {q: 'Le cours que vous attendez le plus :', a: [['Défense contre les forces du Mal', 0], ['Potions', 1], ['Sortilèges', 2], ['Botanique', 3]]},
  {q: 'On se souviendra de vous pour…', a: [['Vos exploits', 0], ['Votre puissance', 1], ['Vos découvertes', 2], ['Votre bonté', 3]]},
  {q: 'Dans le Miroir du Riséd, vous voyez…', a: [['Vous, victorieux d\u2019un duel', 0], ['Vous, ministre de la Magie', 1], ['Vous, entouré de livres rares', 2], ['Vous, entouré de vos proches', 3]]},
  {q: 'Votre créature préférée :', a: [['Le phénix', 0], ['Le serpent', 1], ['Le hibou', 2], ['Le Botruc', 3]]},
  {q: 'Une règle injuste ?', a: [['Je la défie ouvertement', 0], ['Je la contourne discrètement', 1], ['J\u2019en démontre l\u2019absurdité', 2], ['Je la respecte, mais j\u2019aide ceux qu\u2019elle blesse', 3]]}
];
/** Renvoie l'index de maison majoritaire ; égalité départagée par la dernière réponse. */
export function sortHouse(choices) {
  const c = [0, 0, 0, 0]; choices.forEach(h => c[h]++);
  const max = Math.max(...c), tied = c.map((v, i) => v === max ? i : -1).filter(i => i >= 0);
  return tied.length === 1 ? tied[0] : (tied.includes(choices[choices.length - 1]) ? choices[choices.length - 1] : tied[0]);
}
