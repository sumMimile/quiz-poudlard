# Le grand quiz de Poudlard

Quiz QCM sur l'univers de Harry Potter : plus de 7 400 questions, du niveau Moyen au niveau Légendaire, sur les romans (traduction de Jean-François Ménard), les films, l'univers étendu, les coulisses et les noms VF / VO.

Site : https://summimile.github.io/quiz-poudlard/ (installable comme application depuis le navigateur du téléphone).

## Fonctionnalités

| Domaine | Contenu |
| --- | --- |
| Modes | Classique (5 à 100 questions), Survie (3 vies, classée), Sans fin, Apprentissage (sans chrono), Expert (Légendaires, 20 s), Révision, Défi du jour |
| Configuration | Sources, tomes, films, thèmes, difficulté, nombre de questions, chrono, validation manuelle ; tout / rien, réinitialiser, tirage aléatoire, résumé en direct |
| Jeu | Progression, chrono circulaire, grandes cartes de réponse, retour immédiat non fondé sur la seule couleur (icône et libellé), explication, noms VO, source et lien, signalement |
| Résultats | Score, réussite, temps moyen, XP, niveau, succès, records battus, bilan par thème, erreurs commentées, rejouer, revoir les erreurs, partager |
| Progression | XP, niveaux titrés (de Première année à l'Ordre de Merlin), 20 succès vérifiables, maisons (choix ou questionnaire du Choixpeau), avatars |
| Statistiques | Totaux, courbe des scores, réussite par difficulté, source et thème, historique, classements |
| Révision | Carnet des erreurs avec réponse donnée, bonne réponse, tentatives ; répétition espacée (1, 3, 7, 16, 35 jours) ; par thème, difficiles, report |
| Défi du jour | 10 questions identiques pour tous (jour UTC), première tentative classée, série de jours, partage |
| Multijoueur | Même écran (même question pour tous ou chacun son tour) et duel en ligne (code d'invitation, pseudo, avatar, classement en direct, résultats par manche, revanche, équipes, jokers, élimination, historique) |
| Salon télé | La télé affiche le code, un QR code, les questions, le chrono, les résultats et le podium ; chacun répond sur son téléphone. Diffusion Chromecast / Android TV depuis Chrome sur ordinateur (l'onglet devient télécommande), recopie d'écran, ou navigateur de la télé ; enchaînement automatique ; lien d'invitation `#salon-code` |
| Lecture vocale | Lecture des questions et des propositions, annonce du résultat, bouton « Écouter », vitesse et voix réglables (synthèse vocale de l'appareil), musique atténuée pendant la lecture |
| Musique | « Valse du château », composition originale pour orchestre échantillonné (cordes, cuivres, chœur, harpe, timbales, célesta), quatre sections en boucle ; compte à rebours sonore des 5 dernières secondes et gong de fin |
| Confort | Musique et bruitages réglables, plein écran, hors ligne, clavier (1–4, Entrée), `prefers-reduced-motion` |

## Architecture

Aucune étape de compilation : des modules ES servis tels quels, compatibles avec GitHub Pages et avec l'artefact Claude.

| Fichier | Rôle |
| --- | --- |
| `index.html` | Coquille, navigation, icônes SVG |
| `css/app.css` | Système visuel (jetons de couleur, composants) |
| `js/engine.js` | Logique pure et testée : validation, scoring, XP, niveaux, succès, statistiques, répétition espacée, défi du jour, Choixpeau |
| `js/store.js` | État versionné (`hpquiz-v2`), migration depuis la version 1, nettoyage des données lues |
| `js/app.js` | Interface : routeur, vues, partie solo |
| `js/multi.js` | Multijoueur (même écran et duel en ligne) |
| `js/net.js` | Services : salons (Claude ou PeerJS), Firebase (classements, défi, signalements), IA dans Claude |
| `js/sound.js` | Musique synthétisée et bruitages |
| `js/voice.js` | Lecture vocale (Web Speech API) |
| `js/orchestra.js`, `audio/` | Partition originale et orchestre échantillonné (125 notes, 2,7 Mo, chargées seulement si la musique est active) |
| `questions.json`, `glossary.json` | Banque de questions et correspondances VF / VO |
| `sw.js`, `manifest.webmanifest` | Application installable et hors ligne |
| `tests/engine.test.mjs` | Tests (scoring, validation, XP, succès, statistiques, révision, défi, sauvegarde, migration) |

Tests : `node --test tests/engine.test.mjs` (Node 20 ou plus).

### Format d'une question

```json
{"id":"bt3-12","q":"…","a":"bonne réponse","w":["leurre","leurre","leurre"],"x":"explication","src":"Tome 3, ch. 5 « Le Détraqueur »","cat":"Personnages","lvl":2,"orig":"livres","url":"https://…"}
```

Niveaux : `0` Moyen (5 points), `1` Difficile (10), `2` Expert (20), `3` Légendaire (30). Les leurres ont été réécrits pour avoir la même longueur et le même niveau de détail que la bonne réponse (la bonne réponse n'est la plus longue que dans 28 % des questions, contre 25 % au hasard). `T` (tome), `F` (film) et `ch` (chapitre) sont déduits de `src` au chargement. Toute question invalide (réponse parmi les leurres, propositions en double, difficulté hors 1–3) est écartée.

## Données et migration

- L'état est enregistré dans `localStorage` sous `hpquiz-v2`. Les anciennes clés `hpquiz-v1*` sont lues une fois pour la migration (statistiques, erreurs, réglages, son, pseudo) et ne sont jamais effacées.
- Dans l'artefact Claude, l'état est aussi synchronisé dans le compte Claude du joueur ; les statistiques de la version 1 qui y étaient stockées sont reprises.
- Profil → « Copier mes données » exporte l'état complet en JSON, en prévision de comptes utilisateurs.

## Services en ligne

| Fonction | Site GitHub Pages | Artefact Claude |
| --- | --- | --- |
| Duel en ligne | PeerJS (pair à pair, relais public de secours) | Salons Claude |
| Classement général, Coupe des maisons | Firebase Firestore | Base Claude |
| Classement du défi du jour | Firebase (règles à jour requises) | Base Claude |
| Signalements | Firebase (`reports`) | Base Claude |
| Questions IA | Non disponible (nécessiterait une clé API côté serveur) | Oui, marquées « non vérifiée » |

Sans connexion, ces fonctions s'affichent comme indisponibles : aucune donnée n'est simulée.

### Règles Firestore

Le fichier `firestore.rules` doit être publié dans la console Firebase (Firestore → Règles). Il autorise :
- `scores/{uid}` : une ligne par appareil, record qui ne peut que monter, maison et avatar ;
- `daily/{jour}/scores/{uid}` : une seule tentative classée par jour et par appareil ;
- `reports/{id}` : création seule (lecture dans la console).

`firebase-config.js` contient la configuration publique du projet (ce n'est pas un secret : la sécurité repose sur les règles).

## Limites connues

- Défi du jour : il change si la banque de questions change (tirage déterministe sur la banque triée).
- Coupe des maisons : calculée à partir des 500 meilleurs scores en Survie, sans serveur d'agrégation.
- Duel sur le site : certains réseaux très filtrés bloquent la connexion pair à pair ; le jeu sur le même écran reste possible.
- Questions illustrées et reconnaissance d'objets : non disponibles, faute d'images libres de droits.
- Diffusion Chromecast : passe par l'API de présentation de Chrome sur ordinateur (rendu par l'ordinateur, envoyé à la télé). Sur téléphone, utiliser la recopie d'écran du système. Aucune application Cast n'est enregistrée auprès de Google.
- Lecture vocale : la qualité et la disponibilité des voix dépendent de l'appareil.
- Quelques noms VF rares viennent de sources de fans ; le bouton de signalement sert à les corriger.

## Déploiement

1. Pousser sur la branche `main` (GitHub Pages, dossier racine).
2. Publier `firestore.rules` dans la console Firebase après chaque modification des règles.
3. Le service worker récupère les nouveaux fichiers au lancement suivant (réseau d'abord, cache hors ligne).

## Crédits

- Instruments : banque de sons FluidR3_GM (Frank Wen), licence Creative Commons Attribution 3.0, via le projet midi-js-soundfonts de Benjamin Gleitzman.
- Musique : « Valse du château », composition originale pour ce quiz.

Projet de fans, sans lien avec Warner Bros. Entertainment ni J.K. Rowling.
