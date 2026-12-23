// Ce que le compte montre sur une période : des faits comptés, avec les parties derrière chaque chiffre. Rien n'est estimé.
import type { Mois, PartieChessCom, PartiesDuMois } from './chesscom.ts';
import type { Couleur } from './evaluation.ts';
import { AVANCE, type FaitsDePartie, type MatRate } from './faits.ts';
import { ouvertureDe } from './ouvertures.ts';
import { pointsDe, type Classement } from './points.ts';

/** Nombre de parties au maximum. Au-delà, on le dit et on propose des dates plus courtes. */
export const MAXIMUM = 500;
/** Mois de jeu parcourus au maximum pour trouver les parties les plus récentes. */
export const MOIS_MAXIMUM = 24;
/** En dessous, un pourcentage ne veut rien dire : le site le dit au lieu de conclure. */
export const ASSEZ = 20;

export type Periode = 'recentes' | '30' | '90' | 'dates';
export type Genre = 'toutes' | 'classees' | 'amicales';
export interface Filtre {
  periode: Periode;
  /** Dates au format du champ date, « 2026-12-01 », dans le fuseau de l'appareil. */
  du: string;
  au: string;
  genre: Genre;
}

const JOUR = 86_400_000;
const debutDe = (date: string) => new Date(`${date}T00:00:00`).getTime();
const jourSuivant = (date: string) => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.getTime();
};

/** Bornes de la période, en millisecondes : `debut` compris, `fin` exclue. */
export function bornes(f: Filtre, maintenant: number): { debut: number; fin: number } {
  if (f.periode === 'dates') return { debut: f.du ? debutDe(f.du) : 0, fin: f.au ? jourSuivant(f.au) : Infinity };
  if (f.periode === 'recentes') return { debut: 0, fin: Infinity };
  const d = new Date(maintenant);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - Number(f.periode) + 1);
  return { debut: d.getTime(), fin: Infinity };
}

export interface Lecture {
  parties: PartieChessCom[];
  /** Mois où chaque partie se trouve, pour la rouvrir. */
  mois: Map<string, Mois>;
  classements: Classement[];
  /** Il y avait plus de parties que le maximum dans la période. */
  coupee: boolean;
  /** Des mois plus anciens n'ont pas été lus. */
  moisLimites: boolean;
  /** Au moins un mois lu contient des variantes, laissées de côté. */
  variantes: boolean;
}

/** Lit les parties de la période, un mois à la fois, du plus récent au plus ancien. */
export async function lirePeriode(tous: Mois[], filtre: Filtre, maintenant: number, lire: (m: Mois) => Promise<PartiesDuMois>): Promise<Lecture> {
  const { debut, fin } = bornes(filtre, maintenant);
  const l: Lecture = { parties: [], mois: new Map(), classements: [], coupee: false, moisLimites: false, variantes: false };
  let lus = 0;
  for (const m of tous) {
    // Les mois de chess.com ne suivent pas le fuseau de l'appareil : on garde un jour de marge de chaque côté.
    const premier = Date.UTC(Number(m.annee), Number(m.mois) - 1, 1) - JOUR;
    const dernier = Date.UTC(Number(m.annee), Number(m.mois), 1) + JOUR;
    if (premier >= fin) continue;
    if (dernier <= debut) break;
    if (filtre.periode === 'recentes' && lus >= MOIS_MAXIMUM) {
      l.moisLimites = true;
      break;
    }
    const contenu = await lire(m);
    lus++;
    l.classements.push(...contenu.classements);
    if (contenu.variantes) l.variantes = true;
    for (const p of contenu.parties) {
      if (p.fin < debut || p.fin >= fin || (filtre.genre !== 'toutes' && p.classee !== (filtre.genre === 'classees'))) continue;
      if (l.parties.length === MAXIMUM) {
        l.coupee = true;
        break;
      }
      l.parties.push(p);
      l.mois.set(p.id, m);
    }
    if (l.coupee) break;
  }
  return l;
}

type Resultat = PartieChessCom['resultat'];
export type ParResultat = Record<Resultat, PartieChessCom[]>;
export interface Ouverture {
  /** Nom anglais de chess.com. Null pour les parties sans nom d'ouverture. */
  nom: string | null;
  parties: PartieChessCom[];
  par: ParResultat;
}

const separer = (parties: PartieChessCom[]): ParResultat => ({
  gagne: parties.filter((p) => p.resultat === 'gagne'),
  nulle: parties.filter((p) => p.resultat === 'nulle'),
  perdu: parties.filter((p) => p.resultat === 'perdu'),
});

/** Groupe les parties selon une clé, le plus grand groupe en premier. */
function grouper<K>(parties: PartieChessCom[], cle: (p: PartieChessCom) => K): [K, PartieChessCom[]][] {
  const groupes = new Map<K, PartieChessCom[]>();
  for (const p of parties) {
    const k = cle(p);
    const g = groupes.get(k);
    if (g) g.push(p);
    else groupes.set(k, [p]);
  }
  return [...groupes].sort((a, b) => b[1].length - a[1].length);
}

export interface Releve {
  par: ParResultat;
  /** Façons de finir, avec le code de chess.com, la plus fréquente en premier. */
  fins: Record<Resultat, [string, PartieChessCom[]][]>;
  ouvertures: Record<Couleur, Ouverture[]>;
}

export function relever(parties: PartieChessCom[]): Releve {
  const par = separer(parties);
  const finsDe = (r: Resultat) => grouper(par[r], (p) => p.raison);
  const ouverturesDe = (c: Couleur) =>
    grouper(
      parties.filter((p) => p.couleur === c),
      (p) => ouvertureDe(p.pgn),
    ).map(([nom, siennes]) => ({ nom, parties: siennes, par: separer(siennes) }));
  return {
    par,
    fins: { gagne: finsDe('gagne'), nulle: finsDe('nulle'), perdu: finsDe('perdu') },
    ouvertures: { white: ouverturesDe('white'), black: ouverturesDe('black') },
  };
}

export interface MatDePartie extends MatRate {
  partie: PartieChessCom;
}

export interface Mats {
  /** Parties lues au complet. Les autres ne comptent pas. */
  lues: number;
  /** Mats en 1 ratés, puis mats en 2. */
  rates: [MatDePartie[], MatDePartie[]];
  occasions: [number, number];
}

export function releverMats(parties: PartieChessCom[], faits: Map<string, FaitsDePartie | null>): Mats {
  const mats: Mats = { lues: 0, rates: [[], []], occasions: [0, 0] };
  for (const partie of parties) {
    const f = faits.get(partie.id);
    if (!f) continue;
    mats.lues++;
    for (const m of f.mats) mats.rates[m.en - 1].push({ ...m, partie });
    mats.occasions[0] += f.occasions[0];
    mats.occasions[1] += f.occasions[1];
  }
  return mats;
}

export interface Temps {
  /** Défaites au temps. */
  parties: PartieChessCom[];
  /** Points perdus par partie, seulement quand ils sont établis. */
  points: Map<string, number>;
  total: number;
  /** Défaites au temps avec au moins `AVANCE` de matériel de plus à la dernière position. Null tant que les parties ne sont pas toutes lues. */
  enAvance: PartieChessCom[] | null;
  /** Défaites au temps dont la dernière position n'a pas pu être lue. */
  illisibles: number;
}

export function releverTemps(parties: PartieChessCom[], classements: Classement[], faits: Map<string, FaitsDePartie | null> | null): Temps {
  const perdues = parties.filter((p) => p.resultat === 'perdu' && p.raison === 'timeout');
  const points = new Map<string, number>();
  let total = 0;
  for (const p of perdues) {
    const change = pointsDe(p, classements);
    if (!change) continue;
    points.set(p.id, change.avant - change.apres);
    total += change.avant - change.apres;
  }
  return {
    parties: perdues,
    points,
    total,
    enAvance: faits && perdues.filter((p) => (faits.get(p.id)?.avance ?? 0) >= AVANCE),
    illisibles: faits ? perdues.filter((p) => !faits.get(p.id)).length : 0,
  };
}
