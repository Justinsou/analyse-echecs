// Où lire et s'exercer pour chaque fiche. Les textes des fiches sont dans `textes/`, écrits pour ce site.
// Rien n'est demandé à ces sites avant que la personne clique.
import type { IdFiche, Langue } from '../textes/index.ts';

interface Liens {
  /** Thème des exercices de Lichess : https://lichess.org/training/themes (exercices sous licence CC0). */
  exercices: string;
  lecture: Partial<Record<Langue, { site: string; adresse: string }>>;
}

const OUVERTURE = {
  fr: { site: 'Wikipédia', adresse: 'https://fr.wikipedia.org/wiki/Ouverture_(%C3%A9checs)' },
  en: { site: 'Wikibooks', adresse: 'https://en.wikibooks.org/wiki/Chess/Basic_Openings' },
};
const CONSEILS = {
  fr: { site: 'Wikilivres', adresse: 'https://fr.wikibooks.org/wiki/Apprendre_%C3%A0_jouer_aux_%C3%A9checs/Conseils_g%C3%A9n%C3%A9raux' },
  en: { site: 'Wikibooks', adresse: 'https://en.wikibooks.org/wiki/Chess/Tactics' },
};
const tactique = (adresse: string) => ({ fr: { site: 'Wikipédia', adresse }, en: CONSEILS.en });

const STRATEGIE = { en: { site: 'Wikipedia', adresse: 'https://en.wikipedia.org/wiki/Chess_strategy' } };
const wikipedia = (fr: string, en: string) => ({
  fr: { site: 'Wikipédia', adresse: `https://fr.wikipedia.org/wiki/${fr}` },
  en: { site: 'Wikipedia', adresse: `https://en.wikipedia.org/wiki/${en}` },
});

export const LIENS: Record<IdFiche, Liens> = {
  developpement: { exercices: 'opening', lecture: OUVERTURE },
  dame: { exercices: 'opening', lecture: OUVERTURE },
  centre: { exercices: 'opening', lecture: OUVERTURE },
  roque: { exercices: 'exposedKing', lecture: OUVERTURE },
  sansDefense: { exercices: 'hangingPiece', lecture: CONSEILS },
  fourchette: { exercices: 'fork', lecture: tactique('https://fr.wikipedia.org/wiki/Fourchette_(%C3%A9checs)') },
  decouverte: { exercices: 'discoveredAttack', lecture: tactique('https://fr.wikipedia.org/wiki/Attaque_%C3%A0_la_d%C3%A9couverte') },
  defenseur: { exercices: 'capturingDefender', lecture: tactique('https://fr.wikipedia.org/wiki/Tactique_%C3%A9chiqu%C3%A9enne') },
  menace: { exercices: 'defensiveMove', lecture: CONSEILS },
  matPermis: { exercices: 'defensiveMove', lecture: CONSEILS },
  pionPasse: { exercices: 'advancedPawn', lecture: wikipedia('Finale_de_pions', 'Passed_pawn') },
  colonneOuverte: { exercices: 'rookEndgame', lecture: STRATEGIE },
  septieme: { exercices: 'rookEndgame', lecture: STRATEGIE },
  paireDeFous: { exercices: 'bishopEndgame', lecture: STRATEGIE },
  roi: { exercices: 'exposedKing', lecture: STRATEGIE },
  temps: { exercices: 'opening', lecture: STRATEGIE },
  roiActif: { exercices: 'pawnEndgame', lecture: wikipedia('Finale_de_pions', 'Chess_strategy') },
  matManque: { exercices: 'mateIn2', lecture: CONSEILS },
};
export const adresseExercices = (id: IdFiche) => `https://lichess.org/training/${LIENS[id].exercices}`;
