// Analyse complète d'une partie : une évaluation par position, puis le classement de chaque coup.
import {
  chances,
  changementDeMat,
  classer,
  precisions,
  type Couleur,
  type Evaluation,
  type Niveau,
  type Note,
  noterSansErreur,
} from './evaluation.ts';
import { finSurEchiquier, nombreDeCoups, type PartieLue } from './partie.ts';
import type { MenacesDuCoup } from './menaces.ts';
import type { Moteur } from './moteur.ts';

/** Profondeur de recherche de Stockfish pour chaque position. */
export const PROFONDEUR = 16;
const LONGUEUR_SUITE = 8;

export interface Position {
  evaluation: Evaluation;
  /** Meilleure suite à partir de cette position, en UCI. Vide si la partie est finie. */
  suite: string[];
}

export interface CoupAnalyse {
  note: Note;
  niveau: Niveau | null;
  /** Chances de gagner du joueur qui joue, avant et après son coup. */
  avant: number;
  apres: number;
  estLeMeilleur: boolean;
  /** Un mat forcé explique l'erreur mieux que le pourcentage. */
  mat: 'permis' | 'manque' | null;
}

export interface Analyse {
  positions: Position[];
  coups: CoupAnalyse[];
  precision: Record<Couleur, number | null>;
  /** Par demi-coup. Absent tant que la recherche n'est pas finie. */
  menaces?: Record<number, MenacesDuCoup>;
}

const autre = (c: Couleur): Couleur => (c === 'white' ? 'black' : 'white');

/** Déduit le classement et la précision à partir des positions déjà évaluées. */
export function conclure(partie: PartieLue, positions: Position[]): Analyse {
  return {
    positions,
    coups: partie.coups.map((coup, i) => {
      const avant = positions[i];
      const apres = positions[i + 1];
      const estLeMeilleur = avant.suite[0] === coup.uci;
      // À profondeur limitée, le coup choisi par le moteur peut sembler baisser un peu : ce n'est pas une erreur.
      const niveau = estLeMeilleur ? null : classer(avant.evaluation, apres.evaluation, coup.couleur);
      const seul = nombreDeCoups(i === 0 ? partie.fenDepart : partie.coups[i - 1].fen) === 1;
      const note: Note = seul
        ? 'force'
        : (niveau ?? (estLeMeilleur || apres.evaluation.type === 'mate' ? 'meilleur' : noterSansErreur(avant.evaluation, apres.evaluation, coup.couleur)));
      return {
        estLeMeilleur,
        niveau,
        note,
        mat: changementDeMat(avant.evaluation, apres.evaluation, coup.couleur),
        avant: chances(avant.evaluation, coup.couleur),
        apres: chances(apres.evaluation, coup.couleur),
      };
    }),
    precision: precisions(
      positions.map((p) => p.evaluation),
      partie.premierTrait,
    ),
  };
}

export interface Suivi {
  signal?: AbortSignal;
  /** Appelé après chaque position : nombre de positions faites, sur le total. */
  avance?: (faites: number, total: number) => void;
  profondeur?: number;
}

/** Évalue toutes les positions en les partageant entre les moteurs disponibles. */
export async function analyser(partie: PartieLue, moteurs: Moteur[], suivi: Suivi = {}): Promise<Analyse> {
  const profondeur = suivi.profondeur ?? PROFONDEUR;
  const uci = partie.coups.map((c) => c.uci);
  const total = partie.coups.length + 1;
  const positions = new Array<Position>(total);
  let prochaine = 0;
  let faites = 0;

  const travailler = async (moteur: Moteur) => {
    while (prochaine < total) {
      suivi.signal?.throwIfAborted();
      const i = prochaine++;
      const trait = i % 2 === 0 ? partie.premierTrait : autre(partie.premierTrait);
      const fen = i === 0 ? partie.fenDepart : partie.coups[i - 1].fen;
      const fin = finSurEchiquier(fen);
      if (fin === 'mat') {
        positions[i] = { evaluation: { type: 'mate', gagnant: autre(trait) }, suite: [] };
      } else if (fin === 'nulle') {
        positions[i] = { evaluation: { type: 'cp', valeur: 0 }, suite: [] };
      } else {
        const r = await moteur.evaluer(partie.fenDepart, uci.slice(0, i), trait, profondeur);
        positions[i] = { evaluation: r.evaluation, suite: r.suite.slice(0, LONGUEUR_SUITE) };
      }
      suivi.signal?.throwIfAborted();
      suivi.avance?.(++faites, total);
    }
  };

  await Promise.all(moteurs.map(travailler));
  return conclure(partie, positions);
}

/** Combien de coups de chaque note, pour un joueur. */
export function compterNotes(analyse: Analyse, partie: PartieLue, couleur: Couleur): Record<Note, number> {
  const compte: Record<Note, number> = { meilleur: 0, bon: 0, correct: 0, revoir: 0, erreur: 0, grosse: 0, force: 0 };
  analyse.coups.forEach((c, i) => {
    if (partie.coups[i].couleur === couleur) compte[c.note]++;
  });
  return compte;
}

export function compter(analyse: Analyse, partie: PartieLue, couleur: Couleur): Record<Niveau, number> {
  const compte: Record<Niveau, number> = { revoir: 0, erreur: 0, grosse: 0 };
  analyse.coups.forEach((c, i) => {
    if (c.niveau && partie.coups[i].couleur === couleur) compte[c.niveau]++;
  });
  return compte;
}
