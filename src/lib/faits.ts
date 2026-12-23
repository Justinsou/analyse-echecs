// Des faits sur une partie, établis avec les règles du jeu. Aucun moteur, aucune estimation. Le calcul roule dans un Worker, voir `lecteur.ts`.
import type { Couleur } from './evaluation.ts';
import { attacks, queenAttacks } from 'chessops/attacks';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import type { Move, NormalMove, Role } from 'chessops/types';
import { makeUci, opposite } from 'chessops/util';

const PROMOTIONS: Role[] = ['queen', 'knight', 'rook', 'bishop'];

/** Tous les coups permis, promotions comprises. */
function coupsPermis(p: Chess): NormalMove[] {
  const coups: NormalMove[] = [];
  const ctx = p.ctx();
  for (const from of p.board[p.turn]) {
    const pion = p.board.pawn.has(from);
    for (const to of p.dests(from, ctx)) {
      if (pion && (to < 8 || to >= 56)) for (const promotion of PROMOTIONS) coups.push({ from, to, promotion });
      else coups.push({ from, to });
    }
  }
  return coups;
}

function apres(p: Chess, coup: Move): Chess {
  const q = p.clone();
  q.play(coup);
  return q;
}
const estMat = (p: Chess) => p.isCheck() && !p.hasDests();

/** Trie vite les coups qui peuvent donner échec. Peut en garder trop, jamais trop peu : `estMat` décide ensuite. */
function peutDonnerEchec(p: Chess): (c: NormalMove) => boolean {
  const roi = p.board.kingOf(opposite(p.turn));
  if (roi === undefined) return () => false;
  const { occupied } = p.board;
  // Une pièce sur une ligne ou une diagonale du roi peut découvrir l'échec d'une autre en partant.
  const lignes = queenAttacks(roi, occupied);
  return (c) => {
    if (lignes.has(c.from)) return true;
    const role = c.promotion ?? p.board.getRole(c.from)!;
    // Le roque s'écrit « le roi prend sa tour », et la prise en passant vide une deuxième case.
    if (role === 'king') return p.board[p.turn].has(c.to);
    if (role === 'pawn' && (c.from & 7) !== (c.to & 7) && !occupied.has(c.to)) return true;
    return attacks({ role, color: p.turn }, c.to, occupied.without(c.from)).has(roi);
  };
}

function matEnUn(p: Chess): NormalMove | null {
  const possible = peutDonnerEchec(p);
  for (const c of coupsPermis(p)) if (possible(c) && estMat(apres(p, c))) return c;
  return null;
}

/** Vrai si toutes les réponses à cette position permettent un mat en 1. Le pat n'en est pas un. */
function toutesPerdent(p: Chess, essayer: NormalMove | null): { oui: boolean; refute: NormalMove | null } {
  const reponses = coupsPermis(p);
  if (!reponses.length) return { oui: false, refute: null };
  // La réponse qui a réfuté le coup d'avant réfute souvent celui-ci aussi : on commence par elle, pour aller plus vite.
  const i = essayer ? reponses.findIndex((r) => r.from === essayer.from && r.to === essayer.to) : -1;
  if (i > 0) reponses.unshift(...reponses.splice(i, 1));
  for (const r of reponses) if (!matEnUn(apres(p, r))) return { oui: false, refute: r };
  return { oui: true, refute: null };
}

export type Longueur = 1 | 2;

/** Tous les premiers coups qui forcent le mat en `en` coups. On essaie tous les coups et toutes les réponses. `un` : s'arrête au premier trouvé. */
function premiersCoups(p: Chess, en: Longueur, un = false): NormalMove[] {
  const trouves: NormalMove[] = [];
  let refute: NormalMove | null = null;
  for (const c of coupsPermis(p)) {
    const q = apres(p, c);
    if (en === 1) {
      if (!estMat(q)) continue;
    } else {
      const r = toutesPerdent(q, refute);
      refute = r.refute ?? refute;
      if (!r.oui) continue;
    }
    trouves.push(c);
    if (un) break;
  }
  return trouves;
}

/** Un coup écrit comme chess.js l'attend. Chessops écrit le roque « le roi prend sa tour ». */
function ecrire(p: Chess, c: NormalMove): string {
  const roque = p.board.king.has(c.from) && p.board[p.turn].has(c.to);
  return makeUci(roque ? { from: c.from, to: (c.from & 56) + (c.to > c.from ? 6 : 2) } : c);
}

/** Les suites de mat à partir d'une position : le premier coup, et en 2 coups, une réponse puis le mat. */
export function suitesDeMat(fen: string, en: Longueur): string[][] {
  const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  return premiersCoups(p, en).map((c) => {
    if (en === 1) return [ecrire(p, c)];
    const q = apres(p, c);
    const reponse = coupsPermis(q)[0];
    const r = apres(q, reponse);
    return [ecrire(p, c), ecrire(q, reponse), ecrire(r, matEnUn(r)!)];
  });
}

export interface MatRate {
  /** Demi-coup joué à la place du mat. */
  n: number;
  en: Longueur;
  /** Numéro de ce coup sur la feuille de partie. */
  coup: number;
}

export interface FaitsDePartie {
  mats: MatRate[];
  /** Nombre de positions où un mat en 1 était possible, puis un mat en 2. Le mat a été joué, ou il est dans `mats`. */
  occasions: [number, number];
  /** Matériel du joueur moins celui de l'autre, à la dernière position : dame 9, tour 5, fou et cavalier 3, pion 1. */
  avance: number;
}

const VALEURS: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
function avanceDe(p: Chess, joueur: Couleur): number {
  let total = 0;
  for (const [, piece] of p.board) total += piece.color === joueur ? VALEURS[piece.role] : -VALEURS[piece.role];
  return total;
}

/**
 * Lit une partie. Un mat est raté quand il était forcé et que le coup joué ne le garde pas.
 * Null si la partie ne se lit pas au complet.
 */
export function lireFaits(pgn: string, joueur: Couleur): FaitsDePartie | null {
  const jeu = parsePgn(pgn)[0];
  const depart = jeu && startingPosition(jeu.headers);
  if (!depart?.isOk || depart.value.rules !== 'chess') return null;
  let p = depart.value as Chess;
  const mats: MatRate[] = [];
  const occasions: [number, number] = [0, 0];
  let n = 0;
  for (const { san } of jeu.moves.mainline()) {
    n++;
    const coup = parseSan(p, san);
    if (!coup) return null;
    const suivante = apres(p, coup);
    if (p.turn === joueur) {
      if (estMat(suivante)) occasions[0]++;
      else if (matEnUn(p)) {
        occasions[0]++;
        mats.push({ n, en: 1, coup: p.fullmoves });
      } else if (toutesPerdent(suivante, null).oui) occasions[1]++;
      else if (premiersCoups(p, 2, true).length) {
        occasions[1]++;
        mats.push({ n, en: 2, coup: p.fullmoves });
      }
    }
    p = suivante;
  }
  return n ? { mats, occasions, avance: avanceDe(p, joueur) } : null;
}

/** À partir de cette avance, la valeur d'une tour, on le dit. */
export const AVANCE = 5;
