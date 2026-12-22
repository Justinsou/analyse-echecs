# Analyse de parties d'échecs

Site gratuit qui montre à un joueur ses erreurs, partie par partie. Il entre son nom chess.com, rien d'autre. Pas de compte, pas de paiement, pas de serveur : tout le calcul se fait dans son navigateur.

## Comment ça marche

1. `src/lib/chesscom.ts` va chercher les mois puis les parties avec l'API publique de chess.com, un appel à la fois.
2. `src/lib/partie.ts` lit le PGN et prépare chaque position.
3. `src/lib/moteur.ts` pilote Stockfish 19 (version lite, un seul fil) dans un Web Worker. Jusqu'à trois moteurs se partagent les positions.
4. `src/lib/analyse.ts` évalue chaque position à profondeur 16, puis `src/lib/evaluation.ts` classe chaque coup.
5. `src/lib/explication.ts` dit ce que fait le bon coup, donne au plus un conseil par partie, et dit ce que chaque erreur coûte, seulement avec des faits visibles dans la suite de Stockfish (mat, pièce prise, matériel perdu). Sinon, il cherche une menace ou un principe d'ouverture que le bon coup suivait. S'il ne trouve rien, il dit que la position devient moins bonne, sans inventer de raison.
6. `src/lib/themes-lichess.ts` reconnaît trois tactiques dans la suite de Stockfish : la fourchette, l'attaque à la découverte et la prise d'un défenseur.
7. `src/lib/menaces.ts` cherche ce que l'adversaire menace quand rien n'est perdu tout de suite. On passe le tour d'un joueur et on demande à Stockfish ce que l'autre gagnerait. Le site affiche l'analyse d'abord, et cherche les menaces ensuite.
8. `src/lib/fiches.ts` relie une erreur à une courte fiche, avec un lien vers les exercices de Lichess et une page à lire. Les fiches sont écrites pour ce site.
9. `src/lib/memoire.ts` garde les analyses dans le navigateur, pour ne pas les refaire.

Un coup est signalé quand il fait baisser les chances de gagner : 5 points « À revoir », 10 points « Erreur », 15 points « Grosse erreur ». Les autres coups ont aussi une note : « Meilleur coup » (le choix du moteur), « Bon coup » (moins de 2 points perdus), « Correct » (moins de 5, ou un coup qui ne change rien parce que la partie est déjà jouée) et « Seul coup possible ». Pas de superlatif. Les formules et les seuils des erreurs viennent du code source public de Lichess. Une différence : un mat permis dans une partie déjà perdue n'est pas signalé. Les adresses sont en haut de `src/lib/evaluation.ts`.

## Langues

Tous les textes sont dans `src/textes/`, en français et en anglais. La première visite suit la langue du navigateur, et le français quand ce n'est ni l'un ni l'autre. Le bouton en haut et en bas de la page change la langue, et le choix reste dans le navigateur. Un lien avec `?lang=en` ou `?lang=fr` ouvre le site dans cette langue. TypeScript refuse de construire le site s'il manque un texte dans une langue.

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

## Mise en ligne

Chaque envoi sur `main` lance les tests, construit le site et le met sur GitHub Pages (`.github/workflows/site.yml`). Le lien vers le code source, demandé par la licence GPL, est ajouté au pied de page à ce moment.

chess.com demande aux sites de ne pas reprendre ses couleurs de plateau, ses dessins de pièces, ses sons ni ses icônes de classement. Ce site a ses propres marques de gravité et utilise les pièces de Colin M. L. Burnett, livrées avec Chessground.

## Logo

Un pion posé sur la table, et une dame dans son reflet : le coup joué, et le coup qu'il fallait voir. Les fichiers sont dans `logo/`, en version foncée, claire, noire et blanche.

## Licences

Le code est sous licence GPL 3.0 ou plus récente. Voir `LICENSE`. Un seul fichier est sous une autre licence : `src/lib/themes-lichess.ts`, adapté de [lichess-puzzler](https://github.com/ornicar/lichess-puzzler), est sous AGPL 3.0 ou plus récente. Voir `LICENSE-AGPL`. L'article 13 des deux licences permet de les combiner.

* [Stockfish.js](https://github.com/nmrugg/stockfish.js) : GPL 3.0
* [Chessground](https://github.com/lichess-org/chessground) : GPL 3.0 ou plus récente
* Exercices de Lichess : le site y mène par un lien, il ne les copie pas
* chess.js : BSD 2 clauses
* Polices Young Serif et Instrument Sans : SIL Open Font License 1.1
* [Photo des pièces](https://unsplash.com/photos/beige-wooden-chess-pieces-dELtyCFlNG0) : Randy Fath, licence Unsplash

Ce site n'est pas affilié à chess.com.
