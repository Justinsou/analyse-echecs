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
}

export interface Points {
  avant: number;
  apres: number;
}

/** Parties classées de la même cadence finies avant celle-ci, la plus récente en premier. */
const precedentes = (p: PartieChessCom, classements: Classement[]) =>
  classements.filter((c) => c.id !== p.id && c.type === p.typeCadence && c.fin <= p.fin).sort((a, b) => b.fin - a.fin);

export const aUnePrecedente = (p: PartieChessCom, classements: Classement[]) => precedentes(p, classements).length > 0;

/**
 * Classement avant et après la partie : celui publié après la partie classée précédente de la même cadence, puis celui publié après celle-ci.
 * Null pour une partie amicale, une première partie, deux parties finies à la même seconde (on ne sait pas laquelle compte en premier),
 * ou un changement contraire au résultat (chess.com corrige parfois un classement entre deux parties).
 */
export function pointsDe(p: PartieChessCom, classements: Classement[]): Points | null {
  if (!p.classee) return null;
  const [derniere, avantDerniere] = precedentes(p, classements);
  if (!derniere || derniere.fin === p.fin || derniere.fin === avantDerniere?.fin) return null;
  const points = { avant: derniere.apres, apres: p.classement };
  const ecart = points.apres - points.avant;
  if ((p.resultat === 'perdu' && ecart > 0) || (p.resultat === 'gagne' && ecart < 0)) return null;
  return points;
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
