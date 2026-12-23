// Les points de classement perdus dans une partie, et le coup où elle a basculé.
// Règle du fichier : quand un chiffre ne peut pas être établi, on rend null et le site ne l'affiche pas.
import type { Analyse } from './analyse.ts';
import type { PartieChessCom } from './chesscom.ts';
import { chances, type Couleur } from './evaluation.ts';
import type { PartieLue } from './partie.ts';

/** Classement du joueur après une partie classée, tel que chess.com le publie (« the player's rating after the game finished »). */
export interface Classement {
  id: string;
  fin: number;
  /** « rapid », « blitz », « bullet » ou « daily » : chaque cadence a son propre classement. */
  type: string;
  apres: number;
  /** 1 pour une victoire, 0,5 pour une nulle, 0 pour une défaite. */
  score: number;
  /** Classement de l'adversaire. */
  rival: number;
}

export interface Points {
  avant: number;
  apres: number;
}

/** Parties classées de la même cadence finies avant celle-ci, la plus récente en premier. */
const precedentes = (p: PartieChessCom, classements: Classement[]) =>
  classements.filter((c) => c.id !== p.id && c.type === p.typeCadence && c.fin <= p.fin).sort((a, b) => b.fin - a.fin);

/** Nombre de parties voisines regardées, avant et après, pour vérifier un changement de classement. */
const VOISINES = 10;
const VOISINES_MIN = 5;
/** Vrai quand il ne sert à rien de lire un mois de plus : toutes les voisines d'avant sont là. */
export const assezDePrecedentes = (p: PartieChessCom, classements: Classement[]) => precedentes(p, classements).length > VOISINES + 1;

/** Un changement de classement, et la surprise du résultat : 0,5 pour une victoire contre un joueur de même force, moins si l'adversaire est plus faible. */
const changement = (avant: number, { apres, score, rival }: Classement) => ({ ecart: apres - avant, surprise: score - 1 / (1 + 10 ** ((rival - avant) / 400)), score });
type Changement = ReturnType<typeof changement>;

/** Vrai quand le classement monte après une défaite ou descend après une victoire. */
const contraire = ({ ecart, score }: Changement) => (score === 0 && ecart > 0) || (score === 1 && ecart < 0);

/**
 * Vrai si le changement ressemble à ceux des parties voisines. Chess.com corrige parfois un classement entre deux parties (points rendus après une tricherie, par exemple).
 * L'écart entre deux classements ne vient alors pas seulement de la partie. On le voit quand il est trop grand ou trop petit pour la force de l'adversaire.
 */
function ressembleAuxVoisines(ici: Changement, voisines: Changement[]): boolean {
  const forces = voisines.filter((v) => Math.abs(v.surprise) >= 0.25).map((v) => v.ecart / v.surprise);
  // Trop peu de voisines pour vérifier : on ne sait pas, donc on se tait.
  if (forces.length < VOISINES_MIN) return false;
  const mediane = forces.sort((a, b) => a - b)[forces.length >> 1];
  const attendu = mediane * ici.surprise;
  return Math.abs(ici.ecart - attendu) <= Math.max(2, 0.25 * Math.abs(attendu));
}

/**
 * Classement avant et après la partie : celui publié après la partie classée précédente de la même cadence, puis celui publié après celle-ci.
 * Null pour une partie amicale, une première partie, deux parties finies à la même seconde (on ne sait pas laquelle compte en premier),
 * un changement contraire au résultat, ici ou dans une partie voisine, un changement qui ne ressemble pas à ceux des parties voisines, ou trop peu de voisines pour le vérifier.
 */
export function pointsDe(p: PartieChessCom, classements: Classement[]): Points | null {
  if (!p.classee) return null;
  const serie = classements.filter((c) => c.type === p.typeCadence).sort((a, b) => a.fin - b.fin);
  const rang = serie.findIndex((c) => c.id === p.id);
  if (rang < 1) return null;
  const changementDe = (i: number) =>
    i < 1 || i >= serie.length || serie[i].fin === serie[i - 1].fin || serie[i - 1].fin === serie[i - 2]?.fin || serie[i].fin === serie[i + 1]?.fin ? null : changement(serie[i - 1].apres, serie[i]);
  const ici = changementDe(rang);
  if (!ici || contraire(ici)) return null;
  const voisines: Changement[] = [];
  for (let i = rang - VOISINES; i <= rang + VOISINES; i++) {
    const c = i === rang ? null : changementDe(i);
    if (c) voisines.push(c);
  }
  if (voisines.some(contraire) || !ressembleAuxVoisines(ici, voisines)) return null;
  return { avant: serie[rang - 1].apres, apres: serie[rang].apres };
}

/** À partir de ces chances de gagner, en pour cent, la partie est encore jouable à égalité. */
export const EGALITE = 45;
/** Chute minimale, en points de pourcentage, pour dire qu'un coup a fait basculer la partie. C'est le seuil du niveau « Erreur ». */
export const CHUTE = 10;

export type Tournant =
  /** `n` : demi-coup de la bascule. */
  | { genre: 'coup'; n: number; avant: number; apres: number }
  /** À la dernière position, le perdant n'était pas en train de perdre : il a perdu au temps ou par abandon. */
  | { genre: 'jamais'; chances: number }
  | { genre: 'aucun' };

/**
 * Le coup après lequel le perdant ne revient plus à égalité, s'il est net.
 * On cherche la dernière fois où il avait au moins 45 % de chances avant de jouer. Le coup joué là doit être signalé comme une erreur, le faire passer sous 45 % et coûter au moins 10 points.
 */
export function trouverTournant(partie: PartieLue, analyse: Analyse, perdant: Couleur): Tournant {
  let dernier = -1;
  partie.coups.forEach((c, i) => {
    if (c.couleur === perdant && analyse.coups[i].avant >= EGALITE) dernier = i;
  });
  if (dernier < 0) return { genre: 'aucun' };
  const { avant, apres, niveau } = analyse.coups[dernier];
  if (apres >= EGALITE) {
    const fin = chances(analyse.positions.at(-1)!.evaluation, perdant);
    // Si la chute ne se voit qu'après la réponse de l'adversaire, le moteur l'a découverte en retard : on ne nomme pas de coup.
    return fin >= EGALITE ? { genre: 'jamais', chances: fin } : { genre: 'aucun' };
  }
  return niveau && avant - apres >= CHUTE ? { genre: 'coup', n: dernier + 1, avant, apres } : { genre: 'aucun' };
}
