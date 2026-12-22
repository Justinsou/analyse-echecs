// Lit un PGN et prépare tout ce qu'il faut pour rejouer la partie.
import { Chess, type PieceSymbol } from 'chess.js';
import type { Couleur } from './evaluation.ts';

export interface Coup {
  /** 1 pour le premier coup des Blancs, 2 pour la réponse des Noirs, etc. */
  demiCoup: number;
  numero: number;
  couleur: Couleur;
  san: string;
  uci: string;
  /** Position après le coup. */
  fen: string;
  echec: boolean;
}

export interface PartieLue {
  fenDepart: string;
  premierTrait: Couleur;
  coups: Coup[];
  blancs: string;
  noirs: string;
  resultat: string;
  date: string | null;
}

export class ErreurPgn extends Error {}

const LETTRES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

/** Notation française : « Nf3 » devient « Cf3 », « e8=Q » devient « e8=D ». */
export function sanFrancais(san: string): string {
  return san.replace(/^[KQRBN]|(?<==)[QRBN]/g, (l) => LETTRES[l]);
}

export function lirePgn(pgn: string): PartieLue {
  const jeu = new Chess();
  try {
    jeu.loadPgn(pgn.trim());
  } catch {
    throw new ErreurPgn("Ce texte n'est pas une partie lisible. Copie le PGN au complet et réessaie.");
  }
  const historique = jeu.history({ verbose: true });
  if (!historique.length) throw new ErreurPgn('Cette partie ne contient aucun coup.');

  const entetes = jeu.getHeaders();
  const lire = (cle: string) => {
    const v = entetes[cle];
    return v && !/^\?+(\.\?+)*$/.test(v) ? v : null;
  };
  const fenDepart = historique[0].before;
  const premierTrait: Couleur = historique[0].color === 'w' ? 'white' : 'black';
  const premierNumero = Number(fenDepart.split(' ')[5]) || 1;
  const decalage = premierTrait === 'white' ? 0 : 1;

  return {
    fenDepart,
    premierTrait,
    blancs: lire('White') ?? 'Blancs',
    noirs: lire('Black') ?? 'Noirs',
    resultat: lire('Result') ?? '*',
    date: lire('UTCDate') ?? lire('Date'),
    coups: historique.map((c, i) => ({
      demiCoup: i + 1,
      numero: premierNumero + Math.floor((i + decalage) / 2),
      couleur: c.color === 'w' ? 'white' : 'black',
      san: c.san,
      uci: c.from + c.to + (c.promotion ?? ''),
      fen: c.after,
      echec: /[+#]$/.test(c.san),
    })),
  };
}

export interface EtapeSuite {
  san: string;
  uci: string;
  fen: string;
  echec: boolean;
  /** Pièce prise par ce coup. */
  prise?: PieceSymbol;
}

/** Rejoue une suite de coups UCI à partir d'une position. S'arrête au premier coup illégal. */
export function lireSuite(fen: string, uci: string[]): EtapeSuite[] {
  const jeu = new Chess(fen);
  const etapes: EtapeSuite[] = [];
  for (const u of uci) {
    try {
      const c = jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      etapes.push({ san: c.san, uci: u, fen: c.after, echec: /[+#]$/.test(c.san), prise: c.captured });
    } catch {
      break;
    }
  }
  return etapes;
}

export const nombreDeCoups = (fen: string): number => new Chess(fen).moves().length;

/** Le site n'aide jamais pendant une partie : il faut un résultat, ou une fin sur l'échiquier. */
export function estTerminee(partie: PartieLue): boolean {
  return partie.resultat !== '*' || finSurEchiquier(partie.coups.at(-1)!.fen) !== null;
}

/** Fin de partie sur l'échiquier : mat, nulle immédiate, ou null si la partie continue. */
export function finSurEchiquier(fen: string): 'mat' | 'nulle' | null {
  const jeu = new Chess(fen);
  if (jeu.isCheckmate()) return 'mat';
  if (jeu.isStalemate() || jeu.isInsufficientMaterial()) return 'nulle';
  return null;
}
