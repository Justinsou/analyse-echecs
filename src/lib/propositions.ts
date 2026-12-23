// Les bons coups possibles dans une position : ce que le joueur pouvait jouer, pas seulement le premier choix de Stockfish.
import type { Position } from './analyse.ts';
import { chances, classer, type Couleur } from './evaluation.ts';
import type { Moteur, Reponse } from './moteur.ts';

export interface Proposition {
  uci: string;
  /** Chances de gagner du joueur après ce coup, en pour cent. */
  chances: number;
  /** Suite de Stockfish, coup proposé compris. */
  suite: string[];
}

const MAXIMUM = 3;
/** Un coup de plus que la liste, pour savoir s'il n'y a vraiment qu'un seul bon coup. */
const COMPARES = MAXIMUM + 1;
const PROFONDEUR = 16;
/** Quelques positions demanderaient près d'une minute. On s'arrête avant, avec ce qui est trouvé. */
const LIMITE = 3000;

/**
 * Garde les coups qui ne seraient pas signalés comme une erreur, les meilleurs d'abord.
 * `meilleur` vient de l'analyse de la partie : il reste en tête, pour que le site ne se contredise pas d'une ligne à l'autre.
 */
export function trierPropositions(lignes: Reponse[], meilleur: Position, trait: Couleur): Proposition[] {
  const premier = meilleur.suite[0];
  if (!premier) return [];
  const sommet = chances(meilleur.evaluation, trait);
  const autres = lignes
    .filter((l) => l.suite.length && l.suite[0] !== premier && !classer(meilleur.evaluation, l.evaluation, trait))
    .map((l) => ({ uci: l.suite[0], chances: Math.min(sommet, chances(l.evaluation, trait)), suite: l.suite.slice(0, 8) }))
    .sort((a, b) => b.chances - a.chances);
  return [{ uci: premier, chances: sommet, suite: meilleur.suite }, ...autres].slice(0, MAXIMUM);
}

export async function proposer(moteur: Moteur, fen: string, trait: Couleur, meilleur: Position): Promise<Proposition[]> {
  return trierPropositions(await moteur.comparer(fen, trait, PROFONDEUR, COMPARES, LIMITE), meilleur, trait);
}
