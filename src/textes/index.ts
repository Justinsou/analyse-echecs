// Langue du site. Au premier passage, on suit celle du navigateur. Ensuite, on garde le choix de la personne.
import { en } from './en.ts';
import { fr, type Textes } from './fr.ts';
import type { Langue } from './types.ts';

export { enFace } from './types.ts';
export type { IdFiche, Textes } from './fr.ts';
export type { Bascule, Cible, CoupADire, Fait, IdHabitude, Langue, Motif, Sujet } from './types.ts';

const TEXTES: Record<Langue, Textes> = { fr, en };
let langue: Langue = 'fr';

/** Textes dans la langue du moment. À relire à chaque affichage, jamais à garder dans une constante. */
export const T = (): Textes => TEXTES[langue];
export const langueActuelle = (): Langue => langue;
export function choisirLangue(l: Langue): void {
  langue = l;
}

/** La première langue du navigateur que le site parle. Sinon le français. */
export function langueDuNavigateur(preferees: readonly string[]): Langue {
  for (const p of preferees) {
    const l = p.slice(0, 2).toLowerCase();
    if (l === 'fr' || l === 'en') return l;
  }
  return 'fr';
}
