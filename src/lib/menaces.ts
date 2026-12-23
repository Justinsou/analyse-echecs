// Ce qu'un joueur menace : on donne la position à Stockfish en passant le tour de l'autre, et on regarde ce qu'il gagnerait.
// Seulement pour les erreurs où la suite ne montre ni mat ni matériel perdu. Chaque menace est vérifiée plus à fond avant d'être dite.
import { Chess, type Color } from 'chess.js';
import { T } from '../textes/index.ts';
import type { Analyse, Position } from './analyse.ts';
import { annuler, expliquerCoupDe, materiel, tropLong, VALEURS } from './explication.ts';
import type { Moteur } from './moteur.ts';
import { validerConseil, type Conseil } from './position.ts';
import { chances } from './evaluation.ts';
import type { PartieLue } from './partie.ts';

export interface Menace {
  /** Suite qui réalise la menace, si l'autre ne fait rien. */
  suite: string[];
  /** Nombre de coups avant le mat, quand c'est un mat. */
  mat: number | null;
}

export interface MenacesDuCoup {
  /** Ce que la réponse de l'adversaire menace. */
  contre: Menace | null;
  /** Ce que le bon coup menaçait. */
  pour: Menace | null;
  /** Un fait de position vérifié, quand il n'y a pas de menace. */
  fait?: Conseil | null;
}

const RAPIDE = 12;
const SERIEUSE = 18;
/** Gain minimal, en points, pour parler d'une menace. */
const GAIN = 2;
const MAT_LISIBLE = 5;

/** La même position, mais c'est à `camp` de jouer. Null si l'autre est en échec : il ne pourrait pas passer. */
export function passerLeTour(fen: string, camp: Color): string | null {
  const champs = fen.split(' ');
  if (champs[1] === camp) return fen;
  if (new Chess(fen).isCheck()) return null;
  champs[1] = camp;
  champs[3] = '-';
  const passe = champs.join(' ');
  return new Chess(passe, { skipValidation: true }).isGameOver() ? null : passe;
}

function lireMenace(fen: string, camp: Color, p: Position): Menace | null {
  const e = p.evaluation;
  if (e.type === 'mat') return e.valeur > 0 === (camp === 'w') ? { suite: p.suite, mat: Math.abs(e.valeur) } : null;
  const m = materiel(fen, p.suite, camp);
  return m && m.points >= GAIN && m.alaFin >= GAIN ? { suite: p.suite, mat: null } : null;
}

async function menaceDe(moteur: Moteur, fen: string, camp: Color, profondeur: number): Promise<Menace | null> {
  const passe = passerLeTour(fen, camp);
  if (!passe) return null;
  const r = await moteur.evaluer(passe, [], camp === 'w' ? 'white' : 'black', profondeur);
  return lireMenace(passe, camp, { evaluation: r.evaluation, suite: r.suite.slice(0, 10) });
}

const jouer = (fen: string, ...coups: string[]): string => {
  const jeu = new Chess(fen);
  for (const u of coups) jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return jeu.fen();
};
const echange = (suite: string[]) => suite.length > 1 && suite[0].slice(2, 4) === suite[1].slice(2, 4);

/** Trouve, puis vérifie. La phrase doit rester possible avec la suite vérifiée. */
async function confirmer(moteur: Moteur, fen: string, camp: Color): Promise<Menace | null> {
  const sure = await menaceDe(moteur, fen, camp, SERIEUSE);
  return sure && phraseMenace(sure, fen, camp) ? sure : null;
}

async function menacesDuCoup(moteur: Moteur, fenAvant: string, uci: string, avant: Position, apres: Position): Promise<MenacesDuCoup> {
  const moi = fenAvant.split(' ')[1] as Color;
  const lui = moi === 'w' ? 'b' : 'w';
  const joue = jouer(fenAvant, uci);
  let contre: Menace | null = null;
  let pour: Menace | null = null;

  if (apres.suite.length && !echange(apres.suite)) {
    const reponse = jouer(joue, apres.suite[0]);
    // Une menace qui existait déjà avant l'erreur, ou qui reste après le bon coup, n'explique pas l'erreur.
    if (
      (await menaceDe(moteur, reponse, lui, RAPIDE)) &&
      !(await menaceDe(moteur, fenAvant, lui, RAPIDE)) &&
      !(avant.suite.length > 1 && (await menaceDe(moteur, jouer(fenAvant, avant.suite[0], avant.suite[1]), lui, RAPIDE)))
    ) {
      contre = await confirmer(moteur, reponse, lui);
    }
  }
  if (avant.suite.length && !echange(avant.suite)) {
    const bon = jouer(fenAvant, avant.suite[0]);
    const m = await menaceDe(moteur, bon, moi, RAPIDE);
    if (m && !(await menaceDe(moteur, joue, moi, RAPIDE))) {
      const sure = await confirmer(moteur, bon, moi);
      // Une prise déjà possible avant le bon coup n'est pas une menace que ce coup crée.
      const dejaLa = sure && new Chess(fenAvant).moves({ verbose: true }).some((c) => c.captured && c.lan === sure.suite[0]);
      if (!dejaLa) pour = sure;
    }
  }
  if (contre || pour || !avant.suite.length) return { contre, pour };
  const trait = moi === 'w' ? 'white' : 'black';
  const chute = chances(avant.evaluation, trait) - chances(apres.evaluation, trait);
  return { contre, pour, fait: await validerConseil(moteur, { fen: fenAvant, uci, bonne: avant.suite, mauvaise: apres.suite, chute }) };
}

/** Demi-coups dont l'explication reste générale : ceux où une menace peut aider. */
export function coupsSansRaison(partie: PartieLue, analyse: Analyse): number[] {
  return analyse.coups.flatMap((c, i) => (c.niveau && expliquerCoupDe(partie, analyse, i + 1, partie.coups[i].couleur).generale ? [i + 1] : []));
}

/** Cherche les menaces des erreurs demandées, en partageant le travail entre les moteurs. */
export async function chercherMenaces(partie: PartieLue, analyse: Analyse, coups: number[], moteurs: Moteur[], signal?: AbortSignal): Promise<Record<number, MenacesDuCoup>> {
  const trouvees: Record<number, MenacesDuCoup> = {};
  const file = [...coups];
  await Promise.all(
    moteurs.map(async (moteur) => {
      for (let n = file.shift(); n !== undefined; n = file.shift()) {
        signal?.throwIfAborted();
        const fen = n > 1 ? partie.coups[n - 2].fen : partie.fenDepart;
        trouvees[n] = await menacesDuCoup(moteur, fen, partie.coups[n - 1].uci, analyse.positions[n - 1], analyse.positions[n]);
      }
    }),
  );
  signal?.throwIfAborted();
  return trouvees;
}

/** « menace de prendre le pion en b2 ». Null quand on ne peut pas nommer ce qui serait gagné : mieux vaut se taire. */
export function phraseMenace(m: Menace, fen: string, camp: Color): string | null {
  const passe = passerLeTour(fen, camp);
  if (!passe) return null;
  const t = T().idees;
  const jeu = new Chess(passe, { skipValidation: true });
  let coup;
  try {
    coup = jeu.move({ from: m.suite[0].slice(0, 2), to: m.suite[0].slice(2, 4), promotion: m.suite[0][4] });
  } catch {
    return null;
  }
  const san = T().notation(coup.san);
  // Au-delà de cinq coups, un mat annoncé n'aide plus à comprendre, et la suite gardée ne va pas jusqu'au bout.
  if (m.mat !== null) return m.mat <= MAT_LISIBLE ? t.menaceMat(san, m.mat) : null;
  const b = materiel(passe, m.suite, camp);
  if (!b) return null;
  const { perdues, gagnees } = annuler(b);
  // Prise simple : on nomme la pièce visée. Il faut qu'elle soit vraiment gagnée, pas seulement échangée.
  if (coup.captured && VALEURS[coup.captured] >= GAIN && !perdues.length && gagnees.includes(coup.captured)) {
    return t.menacePrise({ piece: coup.captured, case: coup.isEnPassant() ? coup.to[0] + coup.from[1] : coup.to });
  }
  if (!b.complet || perdues.length || !gagnees.length || tropLong({ perdues, gagnees })) return null;
  return t.menaceGain(san, gagnees);
}
