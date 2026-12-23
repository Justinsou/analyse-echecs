# Analyse de parties d'échecs

Site gratuit qui montre à un joueur ses erreurs, partie par partie. Il entre son nom chess.com, rien d'autre. Pas de compte, pas de paiement, pas de serveur : tout le calcul se fait dans son navigateur.

## Comment ça marche

1. `src/lib/chesscom.ts` va chercher les mois puis les parties avec l'API publique de chess.com, un appel à la fois.
2. `src/lib/partie.ts` lit le PGN et prépare chaque position.
3. `src/lib/moteur.ts` pilote Stockfish 19 (version lite, un seul fil) dans un Web Worker. Jusqu'à trois moteurs se partagent les positions.
4. `src/lib/analyse.ts` évalue chaque position à profondeur 16, puis `src/lib/evaluation.ts` classe chaque coup.
5. `src/lib/explication.ts` dit ce que fait le bon coup, donne au plus un conseil par partie, et dit ce que chaque erreur coûte, seulement avec des faits visibles dans la suite de Stockfish (mat, pièce prise, matériel perdu). Sinon, il cherche une menace, un principe d'ouverture ou un fait de position. S'il ne trouve rien, il dit seulement ce qui change dans la partie (« tu avais l'avantage et la partie est de nouveau égale »), sans inventer de raison.
6. `src/lib/themes-lichess.ts` reconnaît trois tactiques dans la suite de Stockfish : la fourchette, l'attaque à la découverte et la prise d'un défenseur.
7. `src/lib/menaces.ts` cherche ce que l'adversaire menace quand rien n'est perdu tout de suite. On passe le tour d'un joueur et on demande à Stockfish ce que l'autre gagnerait. Le site affiche l'analyse d'abord, et cherche les menaces ensuite.
8. `src/lib/position.ts` cherche un fait de position quand il n'y a ni pièce perdue, ni tactique, ni menace : un pion passé, un pion du roi avancé trop tôt, une pièce chassée par un pion, une colonne ouverte. Avant de le dire, Stockfish compare les cinq meilleurs coups à profondeur 18. Le site se tait si le bon coup n'est plus bon, si le coup joué l'est presque autant, ou si un autre coup aussi bon n'a pas ce que le conseil vante.
9. `src/lib/fiches.ts` relie une erreur à une courte fiche, avec un lien vers les exercices de Lichess et une page à lire. Les fiches sont écrites pour ce site.
10. `src/lib/memoire.ts` garde les analyses dans le navigateur, pour ne pas les refaire.
11. `src/lib/propositions.ts` montre jusqu'à trois bons coups pour le coup affiché, à profondeur 16 et 3 secondes au plus. Un coup qui serait signalé comme une erreur n'est jamais proposé. Le calcul se fait seulement pour le coup qu'on regarde.
12. `src/lib/points.ts` montre les points perdus dans une défaite, et le coup où la partie bascule. Chess.com donne le classement d'après chaque partie. Les points sont l'écart avec la partie classée d'avant, dans la même cadence. Le site n'affiche rien quand cet écart n'est pas sûr : partie non classée, pas de partie d'avant dans les trois derniers mois, deux parties finies à la même seconde, écart contraire au résultat (ici ou dans une des dix parties voisines de chaque côté), ou écart qui ne va pas avec la force de l'adversaire quand on le compare aux parties voisines. Chess.com corrige parfois un classement entre deux parties. Le coup qui fait basculer est le dernier coup joué avec au moins 45 % de chances de gagner, s'il est signalé comme une erreur et coûte au moins 10 points de chances. Sinon, le site dit qu'aucun coup n'est net.
13. `src/lib/faits.ts` cherche dans chaque position si le joueur pouvait forcer le mat en 1 ou en 2 coups. Il essaie tous les coups et toutes les réponses avec [chessops](https://github.com/niklasf/chessops), sans moteur : ce sont des preuves, pas des avis. Le calcul roule dans des Web Workers (`src/lib/lecteur.ts`).
14. `src/lib/releve.ts` fait le bilan du compte sur une période : résultats, fins de partie, ouvertures (`src/lib/ouvertures.ts`), mats ratés et défaites au temps. Il compte au plus les 500 parties les plus récentes de la période, et chaque chiffre s'ouvre sur ses parties. En dessous de 20 parties, le site dit que ce n'est pas assez pour conclure. Il ne conseille pas d'ouverture à travailler, parce qu'un écart sur quelques dizaines de parties vient souvent du hasard.

Un coup est signalé quand il fait baisser les chances de gagner : 5 points « À revoir », 10 points « Erreur », 15 points « Grosse erreur ». Les autres coups ont aussi une note : « Meilleur coup » (le choix du moteur), « Bon coup » (moins de 2 points perdus), « Correct » (moins de 5, ou un coup qui ne change rien parce que la partie est déjà jouée) et « Seul coup possible ». Pas de superlatif. Les formules et les seuils des erreurs viennent du code source public de Lichess. Une différence : un mat permis dans une partie déjà perdue n'est pas signalé. Les adresses sont en haut de `src/lib/evaluation.ts`.

## Langues

Tous les textes sont dans `src/textes/`, en français et en anglais. La première visite suit la langue du navigateur, et le français quand ce n'est ni l'un ni l'autre. Le bouton en haut et en bas de la page change la langue, et le choix reste dans le navigateur. Un lien avec `?lang=en` ou `?lang=fr` ouvre le site dans cette langue. TypeScript refuse de construire le site s'il manque un texte dans une langue.

## Vérifier les conseils

Les conseils ont été relus un par un sur de vraies parties, dont des parties chess.com. Quatre types ont été retirés parce que le fait était vrai sans expliquer l'erreur : le pion isolé, les pions doublés, la tour adverse qui prend une colonne et le simple pion au centre. La relecture n'a pas été faite par un entraîneur.

## Commandes

Il faut Node.js 22 ou plus récent.

```sh
npm install
npm run dev              # site en local
npm test                 # tests, dont une vraie analyse avec Stockfish
npm run build            # site prêt à mettre en ligne, dans dist/
npm run fichier-unique   # le site au complet dans un seul fichier : dist/analyse-echecs.html
CHROMIUM=/chemin/vers/chromium npm run test:navigateur
```

`npm run test:navigateur` demande un site déjà construit avec `npm run build`.

## Changer le style

Les couleurs, les polices et les rayons sont dans `src/styles/jetons.css`. Le reste du CSS utilise seulement ces jetons.

## Accessibilité

* Les chiffres et les lettres sont sur le cadre du plateau, jamais sous une pièce.
* Une couleur ne porte jamais seule une information : les notes ont une forme, les erreurs du graphique aussi, et la flèche de la réponse est en pointillé.
* Le graphique est un curseur (`role="slider"`) : il se lit et se déplace au clavier. La position du plateau est écrite en mots pour les lecteurs d'écran.
* Les paliers de mise en page sont en `em`, pour suivre la taille de texte choisie dans le navigateur.

## Mise en ligne

Chaque envoi sur `main` lance les tests, construit le site et le met sur GitHub Pages (`.github/workflows/site.yml`). Le lien vers le code source, demandé par la licence GPL, est ajouté au pied de page à ce moment.

chess.com demande aux sites de ne pas reprendre ses couleurs de plateau, ses dessins de pièces, ses sons ni ses icônes de classement. Ce site a ses propres marques de gravité et utilise les pièces de Colin M. L. Burnett, livrées avec Chessground.

## Logo

Un pion posé sur la table, et une dame dans son reflet : le coup joué, et le coup qu'il fallait voir. Les fichiers sont dans `logo/`, en version foncée, claire, noire et blanche.

## Licences

Le code est sous licence GPL 3.0 ou plus récente. Voir `LICENSE`. Un seul fichier est sous une autre licence : `src/lib/themes-lichess.ts`, adapté de [lichess-puzzler](https://github.com/ornicar/lichess-puzzler), est sous AGPL 3.0 ou plus récente. Voir `LICENSE-AGPL`. L'article 13 des deux licences permet de les combiner.

* [Stockfish.js](https://github.com/nmrugg/stockfish.js) : GPL 3.0
* [Chessground](https://github.com/lichess-org/chessground) : GPL 3.0 ou plus récente
* Les faits de position reprennent des idées courantes d'échecs, réécrites pour ce site. Quatre projets libres ont aidé à choisir lesquelles : chess-review (AGPL 3.0), open-chess, Luft et cara (GPL 3.0). Aucun code ni texte n'en vient.
* Exercices de Lichess : le site y mène par un lien, il ne les copie pas
* chess.js : BSD 2 clauses
* Polices Young Serif et Instrument Sans : SIL Open Font License 1.1
* [Photo des pièces](https://unsplash.com/photos/beige-wooden-chess-pieces-dELtyCFlNG0) : Randy Fath, licence Unsplash

Ce site n'est pas affilié à chess.com.
