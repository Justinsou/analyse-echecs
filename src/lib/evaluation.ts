// Transforme les évaluations de Stockfish en chances de gagner, puis classe les coups.
//
// Formules et seuils : code source public de Lichess.
//   chances de gagner  github.com/lichess-org/scalachess  core/src/main/scala/eval.scala
//   seuils et mats     github.com/lichess-org/lila        modules/tree/src/main/Advice.scala
//   précision          github.com/lichess-org/lila        modules/analyse/src/main/AccuracyPercent.scala

export type Couleur = 'white' | 'black';

/**
 * Évaluation d'une position, toujours du point de vue des Blancs.
 * `mat` est le nombre de coups avant le mat (positif : les Blancs matent).
 * `mate` est vrai quand le mat est déjà sur l'échiquier.
 */
export type Evaluation =
  | { type: 'cp'; valeur: number }
  | { type: 'mat'; valeur: number }
  | { type: 'mate'; gagnant: Couleur };

export type Niveau = 'revoir' | 'erreur' | 'grosse';

export const NIVEAUX: Record<Niveau, { nom: string; pluriel: string; barres: number }> = {
  revoir: { nom: 'À revoir', pluriel: 'À revoir', barres: 1 },
  erreur: { nom: 'Erreur', pluriel: 'Erreurs', barres: 2 },
  grosse: { nom: 'Grosse erreur', pluriel: 'Grosses erreurs', barres: 3 },
};

/** Note d'un coup, les bons aussi. Aucun superlatif : la note dit ce que le moteur mesure, rien de plus. */
export type Note = Niveau | 'meilleur' | 'bon' | 'correct' | 'force';

export const NOTES: Record<Note, { nom: string; pluriel: string }> = {
  meilleur: { nom: 'Meilleur coup', pluriel: 'Meilleurs' },
  bon: { nom: 'Bon coup', pluriel: 'Bons' },
  correct: { nom: 'Correct', pluriel: 'Corrects' },
  revoir: NIVEAUX.revoir,
  erreur: NIVEAUX.erreur,
  grosse: NIVEAUX.grosse,
  force: { nom: 'Seul coup possible', pluriel: 'Forcés' },
};

/** Au-dessous de cette perte, en points de pourcentage, un coup est « bon ». Au-dessus, il est « correct ». */
export const SEUIL_BON = 2;

/**
 * Note d'un coup sans erreur. Quand la partie est déjà jouée, les chances ne bougent presque plus :
 * perdre une dame ou se faire mater plus vite n'est pas « bon » pour autant.
 */
export function noterSansErreur(avant: Evaluation, apres: Evaluation, couleur: Couleur): 'bon' | 'correct' {
  if (sensDuMat(apres, couleur) === -1) return 'correct';
  if (chances(avant, couleur) - chances(apres, couleur) >= SEUIL_BON) return 'correct';
  if (avant.type === 'cp' && apres.type === 'cp' && (avant.valeur - apres.valeur) * signe(couleur) >= 100) return 'correct';
  return 'bon';
}

const PLAFOND_CP = 1000;
const MULTIPLICATEUR = -0.00368208;

/** Baisse des chances de gagner, en points de pourcentage, à partir de laquelle un coup est signalé. */
export const SEUILS: ReadonlyArray<readonly [number, Niveau]> = [
  [15, 'grosse'],
  [10, 'erreur'],
  [5, 'revoir'],
];

function signe(couleur: Couleur): 1 | -1 {
  return couleur === 'white' ? 1 : -1;
}

/** Centipions du point de vue des Blancs, plafonnés à 10 pions. Un mat vaut le plafond. */
export function enCentipions(e: Evaluation): number {
  if (e.type === 'cp') return Math.max(-PLAFOND_CP, Math.min(PLAFOND_CP, e.valeur));
  if (e.type === 'mat') return e.valeur > 0 ? PLAFOND_CP : -PLAFOND_CP;
  return e.gagnant === 'white' ? PLAFOND_CP : -PLAFOND_CP;
}

/** Chances de gagner de `couleur`, de 0 à 100. */
export function chances(e: Evaluation, couleur: Couleur = 'white'): number {
  const cp = enCentipions(e) * signe(couleur);
  return 100 / (1 + Math.exp(MULTIPLICATEUR * cp));
}

/** Un mat forcé vu par `couleur` : 1 si elle mate, -1 si elle se fait mater, 0 sinon. */
function sensDuMat(e: Evaluation, couleur: Couleur): -1 | 0 | 1 {
  if (e.type === 'cp') return 0;
  const blancsGagnent = e.type === 'mate' ? e.gagnant === 'white' : e.valeur > 0;
  return blancsGagnent === (couleur === 'white') ? 1 : -1;
}

/** Dit si le coup de `couleur` a permis un mat forcé contre elle ou laissé passer le sien. */
export function changementDeMat(avant: Evaluation, apres: Evaluation, couleur: Couleur): 'permis' | 'manque' | null {
  const a = sensDuMat(avant, couleur);
  const b = sensDuMat(apres, couleur);
  if (a === 1 && b !== 1) return 'manque';
  if (a === 0 && b === -1) return 'permis';
  return null;
}

/** Niveau d'erreur du coup joué par `couleur`, ou null si le coup est correct. */
export function classer(avant: Evaluation, apres: Evaluation, couleur: Couleur): Niveau | null {
  if (avant.type === 'cp' && apres.type === 'cp') {
    const baisse = chances(avant, couleur) - chances(apres, couleur);
    return SEUILS.find(([seuil]) => baisse >= seuil)?.[1] ?? null;
  }

  const mat = changementDeMat(avant, apres, couleur);
  if (!mat) return null;
  // Moins grave quand ça change peu la partie : déjà perdue (mat permis) ou encore gagnante (mat manqué).
  const reste = mat === 'permis' ? avant : apres;
  const cp = reste.type === 'cp' ? reste.valeur * signe(couleur) * (mat === 'permis' ? -1 : 1) : 0;
  // Le mat arrive dans une partie déjà perdue : ce coup n'a rien changé.
  if (cp > 999) return mat === 'permis' ? null : 'revoir';
  if (cp > 700) return 'erreur';
  return 'grosse';
}

function precisionDuCoup(avant: number, apres: number): number {
  if (apres >= avant) return 100;
  const brut = 103.1668100711649 * Math.exp(-0.04354415386753951 * (avant - apres)) - 3.166924740191411;
  return Math.max(0, Math.min(100, brut + 1));
}

function moyenne(valeurs: number[]): number {
  return valeurs.reduce((s, v) => s + v, 0) / valeurs.length;
}

function ecartType(valeurs: number[]): number {
  const m = moyenne(valeurs);
  return Math.sqrt(moyenne(valeurs.map((v) => (v - m) ** 2)));
}

/**
 * Précision de chaque joueur sur toute la partie, de 0 à 100.
 * `evaluations` contient la position de départ puis celle après chaque coup.
 */
export function precisions(
  evaluations: Evaluation[],
  premierTrait: Couleur = 'white',
): Record<Couleur, number | null> {
  const w = evaluations.map((e) => chances(e));
  const resultat: Record<Couleur, number | null> = { white: null, black: null };
  if (w.length < 2) return resultat;

  const taille = Math.max(2, Math.min(8, Math.floor((w.length - 1) / 10)));
  const fenetres: number[][] = [];
  for (let i = 0; i < Math.min(taille, w.length) - 2; i++) fenetres.push(w.slice(0, taille));
  for (let i = 0; i + taille <= w.length; i++) fenetres.push(w.slice(i, i + taille));
  const poids = fenetres.map((f) => Math.max(0.5, Math.min(12, ecartType(f))));

  const coups: Record<Couleur, { p: number; poids: number }[]> = { white: [], black: [] };
  for (let i = 0; i + 1 < w.length; i++) {
    const blanc = (i % 2 === 0) === (premierTrait === 'white');
    const p = blanc ? precisionDuCoup(w[i], w[i + 1]) : precisionDuCoup(w[i + 1], w[i]);
    coups[blanc ? 'white' : 'black'].push({ p, poids: poids[i] ?? 0.5 });
  }

  for (const couleur of ['white', 'black'] as const) {
    const liste = coups[couleur];
    if (!liste.length) continue;
    const total = liste.reduce((s, c) => s + c.poids, 0);
    const ponderee = liste.reduce((s, c) => s + c.p * c.poids, 0) / total;
    const harmonique = liste.length / liste.reduce((s, c) => s + 1 / Math.max(1, c.p), 0);
    resultat[couleur] = (ponderee + harmonique) / 2;
  }
  return resultat;
}

/** Texte court : « +1,4 », « −0,3 », « Mat en 3 », « Mat ». */
export function texteEvaluation(e: Evaluation): string {
  if (e.type === 'mate') return 'Mat';
  if (e.type === 'mat') return `Mat en ${Math.abs(e.valeur)}`;
  const pions = Math.abs(e.valeur / 100).toFixed(1).replace('.', ',');
  if (pions === '0,0') return '0,0';
  return `${e.valeur > 0 ? '+' : '−'}${pions}`;
}
