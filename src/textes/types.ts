import type { PieceSymbol } from 'chess.js';
import type { Couleur } from '../lib/evaluation.ts';

/** Ce qu'une erreur change dans la partie, d'après les chances de gagner avant et après. */
export type Bascule = 'grosPerdu' | 'egalise' | 'renverse' | 'egalPerdu' | 'pire' | 'reste';

export type Langue = 'fr' | 'en';

/**
 * Qui a joué : la personne (« tu »), son adversaire (« lui »), ou un camp quand on ne suit personne.
 * On ne dit jamais « l'adversaire » sans savoir de qui : la réponse à un coup de « lui », c'est « tu » qui la joues.
 */
export type Sujet = 'tu' | 'lui' | Couleur;

/** L'autre joueur. */
export const enFace = (qui: Sujet): Sujet => ({ tu: 'lui', lui: 'tu', white: 'black', black: 'white' } as const)[qui];

/** Une pièce nommée avec sa case. */
export interface Cible {
  piece: PieceSymbol;
  case: string;
}

/** Ce qu'un coup fait sur l'échiquier. La langue s'occupe des mots. */
export type Fait =
  | { quoi: 'mat' }
  | { quoi: 'echec' }
  | { quoi: 'double'; cibles: [Cible, Cible] }
  | { quoi: 'attaque'; cible: Cible }
  | { quoi: 'abri'; piece: PieceSymbol }
  | { quoi: 'protege'; cible: Cible }
  | { quoi: 'roque' }
  | { quoi: 'sort'; piece: PieceSymbol };

export interface CoupADire {
  piece: PieceSymbol;
  roque?: 'petit' | 'grand';
  prend: boolean;
  prise?: PieceSymbol;
  case: string;
  promotion?: PieceSymbol;
}

/** Ce que coûte une erreur, en un mot, pour lui donner un titre. Une liste vide : on sait qu'il y a du matériel, sans pouvoir le nommer. */
export type Motif =
  | { quoi: 'matPermis' | 'matManque'; en: number }
  | { quoi: 'perte' | 'gain'; perdues: PieceSymbol[]; gagnees: PieceSymbol[] }
  | { quoi: 'reprise' }
  | { quoi: 'bascule'; bilan: Bascule | null };

/** Une habitude tirée des erreurs de la partie. */
export type IdHabitude = 'fourchette' | 'prise' | 'laisse' | 'attaquee' | 'echec' | 'roi' | 'matManque' | 'capture';
