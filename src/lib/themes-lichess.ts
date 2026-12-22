// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Reconnaît trois tactiques dans une suite de coups : la fourchette, l'attaque à la découverte et la prise d'un défenseur.
//
// Ce fichier est une adaptation en TypeScript d'une partie de lichess-puzzler, de Thibault Duplessis (ornicar) et ses contributeurs :
//   https://github.com/ornicar/lichess-puzzler   tagger/cook.py et tagger/util.py
//   fonctions fork, discovered_attack, discovered_check, capturing_defender, is_in_bad_spot, is_hanging, is_defended
// Il reste sous licence GNU AGPL 3.0, comme l'original. Le texte est dans LICENSE-AGPL, à la racine du dépôt.
// Le reste du site est sous GPL 3.0 ou plus récente. L'article 13 des deux licences permet de les combiner.
//
// Changements, décembre 2026 : réécrit pour chess.js, limité à trois thèmes et aux deux premiers coups du camp qui attaque,
// rend le coup et les pièces en cause au lieu d'une étiquette, et écarte les pièces clouées qui ne peuvent pas prendre.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Cible } from '../textes/types.ts';

export type Theme = { san: string; uci: string; /** Rang du coup dans la suite reçue. */ index: number } & (
  | { nom: 'fourchette'; cibles: Cible[]; echec: boolean }
  /** `cible` est nulle quand la pièce de derrière donne échec. */
  | { nom: 'decouverte'; part: PieceSymbol; derriere: Cible; cible: Cible | null }
  | { nom: 'defenseur'; prise: PieceSymbol; protegee: Cible }
);

const VALEURS: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };
const inverse = (c: Color): Color => (c === 'w' ? 'b' : 'w');

interface Noeud {
  coup: Move;
  avant: Chess;
  apres: Chess;
}

function estDefendue(jeu: Chess, s: Square): boolean {
  const piece = jeu.get(s)!;
  if (jeu.attackers(s, piece.color).length) return true;
  // Défense à travers l'attaquant : s'il prend, une pièce placée derrière lui peut reprendre.
  for (const a of jeu.attackers(s, inverse(piece.color))) {
    if (!'qrb'.includes(jeu.get(a)!.type)) continue;
    const sans = new Chess(jeu.fen(), { skipValidation: true });
    sans.remove(a);
    if (sans.attackers(s, piece.color).length) return true;
  }
  return false;
}

/** Attaquée, et sans défense ou prenable par une pièce moins chère. */
function malPlacee(jeu: Chess, s: Square): boolean {
  const piece = jeu.get(s)!;
  const contre = jeu.attackers(s, inverse(piece.color));
  if (!contre.length) return false;
  return !estDefendue(jeu, s) || contre.some((a) => jeu.get(a)!.type !== 'k' && VALEURS[jeu.get(a)!.type] < VALEURS[piece.type]);
}

const pieces = (jeu: Chess, camp: Color) => jeu.board().flat().flatMap((p) => (p && p.color === camp ? [p] : []));

/** Une pièce clouée devant son roi ne menace rien. */
function peutPrendre(jeu: Chess, de: Square, vers: Square): boolean {
  if (jeu.isCheck()) return true;
  const champs = jeu.fen().split(' ');
  champs[1] = champs[1] === 'w' ? 'b' : 'w';
  champs[3] = '-';
  return new Chess(champs.join(' '), { skipValidation: true }).moves({ square: de, verbose: true }).some((m) => m.to === vers);
}

/** Vrai si `s` est strictement entre `a` et `b`, sur une rangée, une colonne ou une diagonale. */
function entre(a: Square, b: Square, s: Square): boolean {
  const xy = (c: Square) => [c.charCodeAt(0), Number(c[1])];
  const [[ax, ay], [bx, by], [sx, sy]] = [xy(a), xy(b), xy(s)];
  const [dx, dy] = [bx - ax, by - ay];
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return false;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 1; i < n; i++) if (ax + (dx / n) * i === sx && ay + (dy / n) * i === sy) return true;
  return false;
}

/**
 * Cherche la première tactique de `camp` dans la suite. Le premier coup de la suite est celui de l'autre joueur :
 * c'est l'erreur qui permet la tactique.
 */
export function chercherTheme(fen: string, suite: string[], camp: Color): Theme | null {
  const noeuds: Noeud[] = [];
  const jeu = new Chess(fen);
  for (const u of suite) {
    const avant = new Chess(jeu.fen(), { skipValidation: true });
    try {
      const coup = jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      noeuds.push({ coup, avant, apres: new Chess(jeu.fen(), { skipValidation: true }) });
    } catch {
      break;
    }
  }
  if (noeuds[1]?.coup.color !== camp) return null;
  // Une reprise dès le deuxième coup : l'attaque à la découverte n'explique plus rien ensuite.
  let decouvertePossible = true;
  for (const index of [1, 3]) {
    const n = noeuds[index];
    if (!n) return null;
    const base = { san: n.coup.san, uci: n.coup.lan, index };
    const f = fourchette(n, camp);
    if (f && noeuds[index + 2]) return { ...base, ...f };

    const donneurs = n.apres.isCheck() ? n.apres.attackers(pieces(n.apres, inverse(camp)).find((p) => p.type === 'k')!.square, camp) : [];
    if (donneurs.length && !donneurs.includes(n.coup.to) && n.coup.piece !== 'k') {
      return { ...base, nom: 'decouverte', part: n.coup.piece, derriere: { piece: n.apres.get(donneurs[0])!.type, case: donneurs[0] }, cible: null };
    }
    const [reponse, prise] = [noeuds[index + 1], noeuds[index + 2]];
    if (!prise) continue;
    if (prise.coup.captured && decouvertePossible) {
      if (reponse.coup.to === prise.coup.to) decouvertePossible = false;
      else if (
        entre(prise.coup.from, prise.coup.to, n.coup.from) &&
        prise.coup.to !== n.coup.to &&
        prise.coup.from !== n.coup.to &&
        n.coup.piece !== 'k' &&
        !prise.coup.isEnPassant() &&
        // Une prise aussitôt reprise à valeur égale est un échange, pas une tactique.
        gagne(prise, noeuds[index + 3])
      ) {
        const derriere = { piece: prise.coup.piece, case: prise.coup.from };
        const vise = (c: Square) => n.apres.attackers(c, camp).includes(prise.coup.from);
        // La pièce prise pouvait être cachée derrière une autre, qui s'est enfuie : c'est cette autre qui était attaquée.
        const cible = vise(prise.coup.to)
          ? { piece: prise.coup.captured, case: prise.coup.to }
          : vise(reponse.coup.from)
            ? { piece: reponse.coup.piece, case: reponse.coup.from }
            : null;
        if (cible) return { ...base, nom: 'decouverte', part: n.coup.piece, derriere, cible };
      }
    }
    const d = defenseur(n, reponse, prise);
    if (d) return { ...base, ...d };
  }
  return null;
}

function gagne(prise: Noeud, suivant: Noeud | undefined): boolean {
  const { captured, piece, to } = prise.coup;
  if (VALEURS[captured!] > VALEURS[piece]) return true;
  return suivant ? suivant.coup.to !== to : !estDefendue(prise.avant, to);
}

function fourchette(n: Noeud, camp: Color): { nom: 'fourchette'; cibles: Cible[]; echec: boolean } | null {
  const { to } = n.coup;
  if (malPlacee(n.apres, to)) return null;
  const valeur = VALEURS[n.apres.get(to)!.type];
  const lui = inverse(camp);
  const cibles = pieces(n.apres, lui).filter(
    (p) =>
      p.type !== 'p' &&
      n.apres.attackers(p.square, camp).includes(to) &&
      (VALEURS[p.type] > valeur || (!estDefendue(n.apres, p.square) && !n.apres.attackers(to, lui).includes(p.square))) &&
      (p.type === 'k' || peutPrendre(n.apres, to, p.square)),
  );
  if (cibles.length < 2) return null;
  const autres = cibles.filter((p) => p.type !== 'k').sort((a, b) => VALEURS[b.type] - VALEURS[a.type]);
  return { nom: 'fourchette', cibles: autres.map((p) => ({ piece: p.type, case: p.square })), echec: autres.length < cibles.length };
}

function defenseur(n: Noeud, reponse: Noeud, prise: Noeud): { nom: 'defenseur'; prise: PieceSymbol; protegee: Cible } | null {
  const { captured, to, piece, from } = prise.coup;
  if (!captured || prise.coup.isEnPassant() || !n.coup.captured) return null;
  if (piece === 'k' || VALEURS[captured] > VALEURS[piece]) return null;
  if (estDefendue(prise.avant, to) || reponse.coup.to === to) return null;
  if (n.apres.isCheck() || n.coup.to === from || n.avant.isCheck()) return null;
  // La pièce prise en premier protégeait bien celle qui tombe ensuite.
  if (!n.avant.get(to) || !n.avant.attackers(to, inverse(n.coup.color)).includes(n.coup.to)) return null;
  return { nom: 'defenseur', prise: n.coup.captured, protegee: { piece: captured, case: to } };
}
