// Ce que montre « Histoire » : les erreurs qui comptent le plus dans une partie, une à la fois, puis les habitudes à garder.
// Tout vient de l'analyse de cette partie. Quand rien de précis ne se vérifie, on n'en tire pas d'habitude.
import { Chess } from 'chess.js';
import type { Analyse } from './analyse.ts';
import type { Couleur, Niveau } from './evaluation.ts';
import { expliquerCoupDe, lireFaits, resumer, VALEURS } from './explication.ts';
import type { PartieLue } from './partie.ts';
import type { IdHabitude } from '../textes/index.ts';

/** Au-delà, l'histoire est trop longue. Les autres erreurs restent dans toute l'analyse. */
export const MAXIMUM = 6;

export interface Choix {
  /** Demi-coups à montrer, dans l'ordre de la partie. */
  erreurs: number[];
  niveau: Niveau | null;
  /** Vrai quand il y en avait plus que le maximum. */
  coupe: boolean;
  /** Erreurs de la partie qui ne sont pas montrées, tous niveaux compris. */
  autres: number;
}

/** Les grosses erreurs. S'il n'y en a pas, toutes les autres erreurs, et `niveau` est celui de la pire. Au plus six, les plus coûteuses. */
export function choisir(partie: PartieLue, analyse: Analyse, couleur: Couleur): Choix {
  const { pires } = resumer(partie, analyse, couleur);
  const niveau = (['grosse', 'erreur', 'revoir'] as const).find((x) => pires.some((n) => analyse.coups[n - 1].niveau === x)) ?? null;
  const memes = niveau === 'grosse' ? pires.filter((n) => analyse.coups[n - 1].niveau === niveau) : pires;
  const erreurs = memes.slice(0, MAXIMUM).sort((a, b) => a - b);
  return { erreurs, niveau, coupe: memes.length > erreurs.length, autres: pires.length - erreurs.length };
}

export interface Habitude {
  id: IdHabitude;
  /** Numéros des coups d'où elle vient. */
  coups: number[];
}

/** L'habitude qui aurait évité cette erreur, si un fait de la partie la montre. */
export function habitudeDe(partie: PartieLue, analyse: Analyse, n: number): IdHabitude | null {
  const coup = partie.coups[n - 1];
  const { motif, fiche } = expliquerCoupDe(partie, analyse, n, 'tu');
  const reponse = analyse.positions[n].suite[0];
  const jouer = (fen: string, uci: string) => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (motif.quoi === 'matPermis') return reponse ? (/[+#]$/.test(jouer(coup.fen, reponse).san) ? 'echec' : 'roi') : null;
  const meilleur = analyse.positions[n - 1].suite[0];
  const bon = meilleur ? jouer(n > 1 ? partie.coups[n - 2].fen : partie.fenDepart, meilleur) : null;
  if (motif.quoi === 'matManque') return bon && /[+#]$/.test(bon.san) ? 'matManque' : null;
  if (motif.quoi === 'gain') return bon?.captured ? 'capture' : null;
  if (motif.quoi !== 'perte' || !reponse) return null;
  if (fiche === 'fourchette') return 'fourchette';
  const r = jouer(coup.fen, reponse);
  if (!r.captured) {
    if (/\+$/.test(r.san)) return 'echec';
    return lireFaits(coup.fen, reponse).some((f) => f.quoi === 'attaque' || f.quoi === 'double') ? 'attaquee' : null;
  }
  // Un échange n'est pas une pièce laissée : on ne garde que ce qui n'est pas repris tout de suite, ou qui valait plus que la pièce qui prend.
  const repris = analyse.positions[n].suite[1]?.slice(2, 4) === r.to;
  if (repris && VALEURS[r.captured] <= VALEURS[r.piece]) return null;
  return r.to === coup.uci.slice(2, 4) ? 'prise' : 'laisse';
}

/** Au plus deux habitudes : celles qui reviennent le plus, puis celles des erreurs les plus coûteuses. */
export function habitudes(partie: PartieLue, analyse: Analyse, erreurs: number[]): Habitude[] {
  const par = new Map<IdHabitude, number[]>();
  for (const n of erreurs) {
    const id = habitudeDe(partie, analyse, n);
    if (id) par.set(id, [...(par.get(id) ?? []), n]);
  }
  const cout = (ns: number[]) => Math.max(...ns.map((n) => analyse.coups[n - 1].avant - analyse.coups[n - 1].apres));
  return [...par]
    .sort(([, a], [, b]) => b.length - a.length || cout(b) - cout(a))
    .slice(0, 2)
    .map(([id, ns]) => ({ id, coups: ns.map((n) => partie.coups[n - 1].numero) }));
}
