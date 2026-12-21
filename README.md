# Le grand quiz de Poudlard

Quiz QCM sans fin sur l'univers de Harry Potter : environ 1 050 questions pointues sur les romans (traduction de Jean-François Ménard), les films, l'univers étendu, les coulisses de l'édition et les noms VF / VO.

- **Solo** : formats sans fin, trois vies ou 10 / 20 / 50 questions, chrono réglable, révision des erreurs, filtres par source, tome, film, difficulté et thème.
- **Même écran** : 2 à 8 joueurs, « même question pour tous » ou « chacun sa question ».
- **Duel entre téléphones** : une personne crée un salon (code de 4 lettres), les autres le rejoignent depuis ce même site. Connexion directe entre appareils (WebRTC via PeerJS), sans compte.
- **Règles** : équipes par maison, bonus de rapidité, points négatifs, jokers (50/50, Passer, Double), élimination.
- **Appli installable** : sur le téléphone, menu du navigateur puis « Ajouter à l'écran d'accueil ». Le solo et le même écran marchent ensuite hors ligne.

## Mettre le site en ligne (GitHub Pages)

1. Dans **Settings → General → Danger Zone**, passer le dépôt en **Public** (GitHub Pages gratuit exige un dépôt public).
2. Dans **Settings → Pages**, choisir **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis **Save**.
3. Après une minute, le site est disponible à l'adresse `https://summimile.github.io/quiz-poudlard/`.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | L'application complète (HTML, CSS, JavaScript) |
| `questions.json` | La banque de questions |
| `glossary.json` | Les correspondances de noms français / anglais affichées après chaque réponse |
| `manifest.webmanifest`, `icon-*.png` | Installation comme appli |
| `sw.js` | Mise en cache pour le jeu hors ligne |

## Limites connues

- Le duel passe par le service gratuit de mise en relation PeerJS et, si besoin, par un relais public (Open Relay). Sur certains réseaux très filtrés, la connexion peut échouer : le jeu sur le même écran reste possible.
- Les records restent sur chaque téléphone ; il n'y a pas de classement commun en ligne (il faudrait une base de données, par exemple Firebase).
- Les questions ont été rédigées puis vérifiées à partir de sources en ligne (Encyclopédie Harry Potter, HP-Lexicon, wiki Harry Potter, table des matières Gallimard) ; quelques erreurs peuvent subsister.

Harry Potter est une marque de Warner Bros. Entertainment et J.K. Rowling. Ce quiz est un projet de fans, sans lien avec les ayants droit.
