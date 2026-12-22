import type { PieceSymbol } from 'chess.js';
import type { Couleur } from '../lib/evaluation.ts';

/** Ce qu'une erreur change dans la partie, d'après les chances de gagner avant et après. */
export type Bascule = 'grosPerdu' | 'egalise' | 'renverse' | 'egalPerdu' | 'pire' | 'reste';

export type Langue = 'fr' | 'en';

/** À qui on parle : la personne elle-même, ou un des deux camps. */
export type Sujet = 'tu' | Couleur;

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
