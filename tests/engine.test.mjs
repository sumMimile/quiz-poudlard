// Tests des fonctions critiques. Lancer : node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import {createStore, migrateV1, sanitize, KEY} from '../js/store.js';

const q = (o = {}) => ({id: 'x1', q: 'Quel est le nom du hibou de Harry ?', a: 'Hedwige', w: ['Coquecigrue', 'Errol', 'Hermès'], x: 'Explication.', lvl: 2, cat: 'Créatures', orig: 'livres', src: 'Tome 1, ch. 5', ...o});

test('validation : une question correcte passe', () => assert.equal(E.validateQuestion(q()).ok, true));
test('validation : réponse parmi les leurres refusée', () => assert.equal(E.validateQuestion(q({w: ['Hedwige', 'Errol', 'Hermès']})).ok, false));
test('validation : doublon de proposition (accents/casse) refusé', () => assert.equal(E.validateQuestion(q({w: ['errol', 'Errol', 'Hermès']})).ok, false));
test('validation : difficulté invalide refusée', () => assert.equal(E.validateQuestion(q({lvl: 4})).ok, false));
test('validation IA : proposition contenant la réponse refusée', () => {
  const r = E.validateAIQuestion(q({w: ['Hedwige la chouette', 'Errol', 'Hermès']}));
  assert.equal(r.ok, false);
});
test('validation IA : doublon de la banque détecté', () => {
  const idx = E.buildDupIndex([q({id: 'b'})]);
  assert.equal(E.validateAIQuestion(q({q: 'Quel est le nom du hibou de Harry Potter ?'}), idx).ok, false);
  assert.equal(E.validateAIQuestion(q({q: 'Comment s\u2019appelle la chouette blanche offerte par Hagrid ?'}), idx).ok, true);
});
test('réponse : seule la bonne proposition est correcte', () => {
  assert.equal(E.isCorrect(q(), 'Hedwige'), true);
  assert.equal(E.isCorrect(q(), 'Errol'), false);
  assert.equal(E.isCorrect(q(), undefined), false);
});

test('score solo : règles d\u2019origine', () => {
  assert.equal(E.soloPoints(q({lvl: 3}), {ok: true, streak: 1}), 30);
  assert.equal(E.soloPoints(q({lvl: 1}), {ok: true, streak: 4}), 13);
  assert.equal(E.soloPoints(q({lvl: 2}), {ok: true, streak: 30}), 30); // bonus de série plafonné à 10
  assert.equal(E.soloPoints(q({lvl: 2}), {ok: false, streak: 5}), 0);
  assert.equal(E.soloPoints(q({lvl: 1}), {ok: true, streak: 1, chrono: 30, ms: 0}), 20); // rapidité max = 10
  assert.equal(E.speedBonus(15000, 30), 5);
  assert.equal(E.speedBonus(40000, 30), 0);
});
test('niveau Moyen : 5 points, pénalité 3, XP 5', () => {
  assert.equal(E.validateQuestion(q({lvl: 0})).ok, true);
  assert.equal(E.soloPoints(q({lvl: 0}), {ok: true, streak: 1}), 5);
  assert.equal(E.multiPoints(q({lvl: 0}), {ok: false}, {neg: true}, 30), -3);
  const s = E.summarize([ans(true, {lvl: 0}), ans(false, {lvl: 0})], {completed: false, mode: 'classic'});
  assert.equal(E.xpForGame(s), 5 + 2);
});
test('score multijoueur : double, négatifs, passer', () => {
  const R = {speed: false, neg: true};
  assert.equal(E.multiPoints(q({lvl: 2}), {ok: true, dbl: true}, R, 30), 40);
  assert.equal(E.multiPoints(q({lvl: 2}), {ok: false}, R, 30), -10);
  assert.equal(E.multiPoints(q({lvl: 2}), {ok: false, dbl: true}, R, 30), -20);
  assert.equal(E.multiPoints(q({lvl: 2}), {skip: true}, R, 30), 0);
  assert.equal(E.multiPoints(q({lvl: 2}), {ok: false}, {neg: false}, 30), 0);
});

const ans = (ok, o = {}) => ({id: 'q', cat: 'Personnages', lvl: 2, orig: 'livres', ok, ms: 3000, ...o});
test('résumé de partie', () => {
  const s = E.summarize([ans(true), ans(true), ans(false), ans(true, {lvl: 3})]);
  assert.equal(s.n, 4); assert.equal(s.ok, 3); assert.equal(s.pct, 75); assert.equal(s.bestStreak, 2);
  assert.deepEqual(s.lvls[2], [2, 3]); assert.equal(s.avgMs, 3000);
});
test('XP : calcul et bonus', () => {
  const s = E.summarize(Array.from({length: 10}, () => ans(true, {lvl: 1})), {completed: true, mode: 'classic'});
  assert.equal(E.xpForGame(s), 100 + 20 + 50);
  const d = E.summarize([ans(true, {lvl: 3}), ans(false, {lvl: 1})], {completed: true, mode: 'daily'});
  assert.equal(E.xpForGame(d), Math.round((30 + 2 + 20) * 1.5));
  assert.equal(E.xpForGame({n: 0}), 0);
});
test('niveaux : seuils croissants et cohérents', () => {
  assert.equal(E.levelInfo(0).level, 1);
  assert.equal(E.levelInfo(E.levelThreshold(5)).level, 5);
  assert.equal(E.levelInfo(E.levelThreshold(5) - 1).level, 4);
  for (let n = 2; n < 50; n++) assert.ok(E.levelThreshold(n + 1) > E.levelThreshold(n));
  const i = E.levelInfo(500); assert.ok(i.pct >= 0 && i.pct <= 100);
});
test('succès : déblocage vérifiable et non répété', () => {
  const s = E.summarize(Array.from({length: 10}, () => ans(true, {ms: 2000})), {completed: true, mode: 'classic'});
  const T = E.addToTotals(E.emptyTotals(), s);
  const got = E.checkAchievements({s, T, xp: 0, profile: {}, dailyStreak: 0}, {});
  assert.ok(got.includes('premiere')); assert.ok(got.includes('champion')); assert.ok(got.includes('vif_or'));
  assert.ok(!got.includes('sans_faute'));
  const again = E.checkAchievements({s, T, xp: 0, profile: {}, dailyStreak: 0}, Object.fromEntries(got.map(g => [g, 1])));
  assert.equal(again.length, 0);
});
test('statistiques cumulées', () => {
  let T = E.emptyTotals();
  T = E.addToTotals(T, E.summarize([ans(true), ans(false)], {completed: true, score: 20, mode: 'classic'}));
  T = E.addToTotals(T, E.summarize([ans(true, {cat: 'Chapitres'})], {completed: true, score: 50, mode: 'survival'}));
  assert.equal(T.games, 2); assert.equal(T.n, 3); assert.equal(T.ok, 2); assert.equal(T.bestScore, 50);
  assert.deepEqual(T.cats['Personnages'], [1, 2]); assert.equal(T.maxSurvival, 1);
});
test('répétition espacée', () => {
  const now = 1e12;
  let e = E.srsUpdate(undefined, false, now, 'Errol');
  assert.equal(e.box, 1); assert.equal(e.wrong, 'Errol'); assert.ok(E.isToReview(e));
  e = E.srsUpdate(e, true, now); assert.equal(e.box, 2); assert.equal(e.due, now + 3 * 864e5);
  assert.equal(E.isDue(e, now), false); assert.equal(E.isDue(e, now + 4 * 864e5), true);
  for (let i = 0; i < 4; i++) e = E.srsUpdate(e, true, now);
  assert.equal(E.isToReview(e), false); // maîtrisée
  assert.equal(E.srsUpdate(undefined, true, now).box, 0); // une bonne réponse hors révision n'entre pas en révision
});
test('défi quotidien : identique pour une même date, différent un autre jour', () => {
  const bank = Array.from({length: 300}, (_, i) => q({id: 'q' + String(i).padStart(3, '0'), lvl: 1 + i % 3, a: 'A' + i, w: ['B' + i, 'C' + i, 'D' + i]}));
  const a = E.dailyQuestions(bank, '2026-12-21'), b = E.dailyQuestions([...bank].reverse(), '2026-12-21'), c = E.dailyQuestions(bank, '2026-12-22');
  assert.equal(a.length, 10); assert.deepEqual(a.map(x => x.id), b.map(x => x.id)); assert.notDeepEqual(a.map(x => x.id), c.map(x => x.id));
  assert.deepEqual(E.dailyOptions(a[0], '2026-12-21'), E.dailyOptions(a[0], '2026-12-21'));
  assert.deepEqual(a.map(x => x.lvl), [1, 1, 1, 1, 1, 2, 2, 2, 3, 3]); // sans question Moyenne dans la banque de test : repli sur Difficile
  const bank2 = bank.concat(Array.from({length: 30}, (_, i) => q({id: 'm' + i, lvl: 0, a: 'M' + i, w: ['N' + i, 'O' + i, 'P' + i]})));
  assert.deepEqual(E.dailyQuestions(bank2, '2026-12-21').map(x => x.lvl), [0, 0, 1, 1, 1, 2, 2, 2, 3, 3]);
});
test('série de défis quotidiens', () => {
  assert.equal(E.dailyStreak({'2026-12-19': 1, '2026-12-20': 1, '2026-12-21': 1}, '2026-12-21'), 3);
  assert.equal(E.dailyStreak({'2026-12-19': 1, '2026-12-20': 1}, '2026-12-21'), 2);
  assert.equal(E.dailyStreak({'2026-12-18': 1}, '2026-12-21'), 0);
});
test('Choixpeau : maison majoritaire', () => {
  assert.equal(E.sortHouse([0, 0, 1, 2, 0, 3]), 0);
  assert.equal(E.sortHouse([1, 2, 1, 2, 3, 2]), 2);
});

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m}; };
test('stockage : migration depuis la version 1 sans perte', () => {
  const s = mem({'hpquiz-v1': JSON.stringify({total: 40, ok: 30, bestScore: 900, best: 7, cat: {Créatures: [3, 4]}, seen: ['a', 'b'], miss: ['c']}),
    'hpquiz-v1-s': JSON.stringify({chrono: true, fmt: 'n50', orig: ['livres'], snd: {mus: false}}), 'hpquiz-v1-nick': JSON.stringify({n: 'Émile', tm: 2})});
  const st = createStore(s).state;
  assert.equal(st.T.n, 40); assert.equal(st.T.ok, 30); assert.equal(st.T.bestScore, 900); assert.deepEqual(st.T.cats['Créatures'], [3, 4]);
  assert.deepEqual(st.seen, ['a', 'b']); assert.equal(st.qs.c.box, 1);
  assert.equal(st.settings.chrono, 30); assert.equal(st.settings.mode, 'classic'); assert.equal(st.settings.n, 50); assert.deepEqual(st.settings.orig, ['livres']);
  assert.equal(st.sound.mus, false); assert.equal(st.profile.name, 'Émile');
});
test('stockage : sauvegarde puis relecture', () => {
  const s = mem(); const a = createStore(s);
  a.update(x => { x.xp = 321; x.games.unshift({t: 1, score: 50}); x.ach.premiere = 1; }); a.flush();
  const b = createStore(s).state;
  assert.equal(b.xp, 321); assert.equal(b.games[0].score, 50); assert.equal(b.ach.premiere, 1);
  assert.ok(s.m.has(KEY));
});
test('stockage : données corrompues ignorées', () => {
  const s = mem({[KEY]: '{oops'}); assert.equal(createStore(s).state.v, 2);
  const x = sanitize({v: 2, settings: {n: 999}, games: 'x'}); assert.equal(x.settings.n, 100); assert.deepEqual(x.games, []);
});
