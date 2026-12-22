// Faits de position qui expliquent une erreur tranquille : pions, colonnes, roi, pièces mal placées.
// Ne sert que quand la suite de Stockfish ne montre ni mat, ni matériel, ni tactique, ni menace.
// Chaque fait se lit sur l'échiquier. Quatre règles ont été retirées après relecture, parce que le fait était vrai sans expliquer l'erreur :
// le pion isolé, les pions doublés, la tour adverse qui prend une colonne et le simple pion au centre.
import { chances, type Couleur } from './evaluation.ts';
import type { Moteur } from './moteur.ts';
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { IdFiche } from '../textes/index.ts';

export type Conseil = { fiche: IdFiche | null } & (
  | { quoi: 'pionLaisse' | 'chasse' | 'roiDecouvert' | 'paireDeFous' }
  | { quoi: 'pionPasseAdverse'; case: string }
  // Ceux-là parlent du bon coup.
  | { quoi: 'pionLibre' | 'chasser' | 'pousserPasse' | 'creerPasse' | 'septieme' | 'roiActif' | 'echanger' }
  | { quoi: 'bloquerPasse' | 'attaquerCentre'; case: string }
  | { quoi: 'colonneOuverte'; colonne: string }
  | { quoi: 'retard'; lui: number; moi: number }
  | { quoi: 'meilleureCase'; piece: PieceSymbol; de: string; n: number; vers: string; m: number }
);

/** Les conseils qui parlent du coup joué. Les autres parlent du bon coup. */
export const DU_COUP_JOUE: ReadonlySet<Conseil['quoi']> = new Set(['pionLaisse', 'chasse', 'pionPasseAdverse', 'roiDecouvert', 'paireDeFous']);

/** Du plus parlant au moins parlant. On n'en dit qu'un. */
const ORDRE: Conseil['quoi'][] = [
  'pionLaisse', 'pionLibre', 'chasse', 'chasser', 'pionPasseAdverse', 'pousserPasse', 'creerPasse', 'bloquerPasse', 'roiDecouvert', 'septieme',
  'colonneOuverte', 'retard', 'attaquerCentre', 'roiActif', 'paireDeFous', 'meilleureCase', 'echanger',
];
/** Ceux qui tiennent même quand la réponse de l'adversaire frappe fort. */
const FORTS: ReadonlySet<Conseil['quoi']> = new Set(['pionLibre', 'pionLaisse', 'chasse', 'pionPasseAdverse', 'roiDecouvert']);

const VALEUR: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const autre = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const col = (s: string) => s.charCodeAt(0) - 97;
/** Rangée vue par `c` : 0 est la sienne. */
const rang = (s: string, c: Color) => (c === 'w' ? Number(s[1]) - 1 : 8 - Number(s[1]));
const pieces = (j: Chess, c: Color, type?: PieceSymbol): { square: Square; type: PieceSymbol }[] =>
  j.board().flat().flatMap((p) => (p && p.color === c && (!type || p.type === type) ? [p] : []));
const pions = (j: Chess, c: Color) => pieces(j, c, 'p').map((p) => p.square as string);
const jouer = (j: Chess, u: string): Move => j.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const moins = <X>(a: X[], ...retirer: X[][]) => a.filter((x) => !retirer.some((r) => r.includes(x)));

function passes(j: Chess, c: Color): string[] {
  const [moi, lui] = [pions(j, c), pions(j, autre(c))];
  return moi.filter(
    (s) => !lui.some((t) => Math.abs(col(t) - col(s)) <= 1 && rang(t, c) > rang(s, c)) && !moi.some((t) => col(t) === col(s) && rang(t, c) > rang(s, c)),
  );
}
const ouverte = (j: Chess, f: number) => ![...pions(j, 'w'), ...pions(j, 'b')].some((s) => col(s) === f);

/** Colonnes autour du roi roqué qui ont encore un pion devant lui. Null si le roi n'est pas à l'abri sur un côté. */
function bouclier(j: Chess, c: Color): number | null {
  const roi = pieces(j, c, 'k')[0].square;
  const r = rang(roi, c);
  if (r > 1 || col(roi) === 3 || col(roi) === 4) return null;
  return [-1, 0, 1].filter((d) => pions(j, c).some((s) => col(s) === col(roi) + d && rang(s, c) > r && rang(s, c) - r <= 2)).length;
}

/** Cases où la pièce peut aller sans être attaquée par un pion ou une pièce moins chère. */
function casesSures(j: Chess, s: Square): number {
  const p = j.get(s)!;
  let n = 0;
  for (const rangee of '12345678') {
    for (const c of 'abcdefgh') {
      const t = (c + rangee) as Square;
      if (t === s || !j.attackers(t, p.color).includes(s) || j.get(t)?.color === p.color) continue;
      if (j.attackers(t, autre(p.color)).some((x) => j.get(x)!.type !== 'k' && VALEUR[j.get(x)!.type] < VALEUR[p.type])) continue;
      n++;
    }
  }
  return n;
}

/** Combien de cavaliers et de fous ont quitté leur case de départ. */
function sorties(j: Chess, c: Color): number {
  const r = c === 'w' ? '1' : '8';
  const chezLui = (f: string, t: PieceSymbol) => j.get((f + r) as Square)?.type === t && j.get((f + r) as Square)?.color === c;
  return 4 - [chezLui('b', 'n'), chezLui('g', 'n'), chezLui('c', 'b'), chezLui('f', 'b')].filter(Boolean).length;
}

export interface Erreur {
  fen: string;
  /** Coup joué, en UCI. */
  uci: string;
  /** Meilleure suite, bon coup compris. */
  bonne: string[];
  /** Suite après le coup joué, réponse comprise. */
  mauvaise: string[];
  /** Chances de gagner perdues, en points. */
  chute: number;
}

/** Le fait le plus parlant, ou rien. */
export const chercherConseil = (e: Erreur): Conseil | null => listerConseils(e)[0] ?? null;

export function listerConseils(e: Erreur): Conseil[] {
  const [avant, J, B, finMal, finBien] = [e.fen, e.fen, e.fen, e.fen, e.fen].map((f) => new Chess(f));
  const c = avant.turn();
  const lui = autre(c);
  if (!e.bonne.length) return [];
  const joue = jouer(J, e.uci);
  const bon = jouer(B, e.bonne[0]);
  for (const u of [e.uci, ...e.mauvaise]) jouer(finMal, u);
  for (const u of e.bonne) jouer(finBien, u);
  const R = new Chess(J.fen());
  const rep = e.mauvaise.length ? jouer(R, e.mauvaise[0]) : null;
  const demi = (avant.moveNumber() - 1) * 2 + (c === 'w' ? 0 : 1);
  // La même réponse arrive aussi après le bon coup : ce n'est pas la faute du coup joué.
  const repPropre = rep && !e.bonne.some((u, i) => i % 2 === 1 && u === e.mauvaise[0]) ? rep : null;
  // Le coup joué revient plus tard dans la bonne suite : il n'est pas mauvais en soi, seulement trop tôt.
  const dansLaBonne = e.bonne.some((u, i) => i > 0 && i % 2 === 0 && u === e.uci);
  const calme = !bon.captured && !bon.promotion;
  const trouves: Conseil[] = [];
  const dire = (x: Conseil) => trouves.push(x);

  // Pions.
  for (const s of moins(passes(J, lui), passes(avant, lui), passes(B, lui), passes(finBien, lui))) {
    if (passes(finMal, lui).includes(s)) dire({ quoi: 'pionPasseAdverse', case: s, fiche: 'pionPasse' });
  }
  // Un pion passé explique un coup quand il reste peu de pièces. Avant, d'autres raisons comptent plus.
  const reste = [...pieces(avant, 'w'), ...pieces(avant, 'b')];
  const finale = reste.filter((p) => 'nbrq'.includes(p.type)).length <= 6;
  if (finale && calme && bon.piece === 'p' && passes(avant, c).includes(bon.from) && joue.from !== bon.from) dire({ quoi: 'pousserPasse', fiche: 'pionPasse' });
  if (finale && bon.piece === 'p' && (!bon.captured || bon.captured === 'p') && passes(B, c).includes(bon.to) && !passes(avant, c).includes(bon.from) && passes(finBien, c).some((s) => col(s) === col(bon.to))) {
    dire({ quoi: 'creerPasse', fiche: 'pionPasse' });
  }
  if (bon.piece !== 'p') {
    const devant = passes(avant, lui).find((s) => rang(s, lui) >= 3 && bon.to === s[0] + (Number(s[1]) + (lui === 'w' ? 1 : -1)));
    if (devant) dire({ quoi: 'bloquerPasse', case: devant, fiche: 'pionPasse' });
  }

  // Roi.
  const [x, y, z] = [bouclier(avant, c), bouclier(J, c), bouclier(B, c)];
  if (joue.piece === 'p' && calme && !joue.captured && !dansLaBonne && x && y !== null && y < x && (z === null || z >= x) && pieces(avant, lui, 'q').length) dire({ quoi: 'roiDecouvert', fiche: 'roi' });
  const centre = (s: string) => Math.max(Math.abs(col(s) - 3.5), Math.abs(Number(s[1]) - 4.5));
  if (
    bon.piece === 'k' && calme && !avant.isCheck() && centre(bon.to) < centre(bon.from) &&
    !reste.some((p) => p.type === 'q') && reste.filter((p) => 'nbr'.includes(p.type)).length <= 6
  ) dire({ quoi: 'roiActif', fiche: 'roiActif' });

  // Tours.
  if (bon.piece === 'r' && calme) {
    if (bon.from[0] !== bon.to[0] && ouverte(B, col(bon.to)) && !ouverte(avant, col(bon.from))) dire({ quoi: 'colonneOuverte', colonne: bon.to[0], fiche: 'colonneOuverte' });
    // La tour doit y rester : un échange tout de suite n'est pas une invasion.
    if (rang(bon.to, c) === 6 && rang(bon.from, c) < 6 && !e.bonne.slice(1, 4).some((u) => u.slice(0, 2) === bon.to || u.slice(2, 4) === bon.to)) dire({ quoi: 'septieme', fiche: 'septieme' });
  }

  // Pièces.
  if (joue.from === bon.from && (joue.piece === 'n' || joue.piece === 'b') && calme && !joue.captured && !J.isCheck()) {
    const [n, m] = [casesSures(J, joue.to), casesSures(B, bon.to)];
    if (m - n >= 4 && n <= 4) dire({ quoi: 'meilleureCase', piece: joue.piece, de: joue.to, n, vers: bon.to, m, fiche: null });
  }
  const materiel = reste.reduce((t, p) => t + (avant.get(p.square)!.color === c ? 1 : -1) * VALEUR[p.type], 0);
  if (bon.captured && !joue.captured && bon.piece !== 'p' && bon.captured !== 'p' && VALEUR[bon.piece] === VALEUR[bon.captured] && materiel >= 3) dire({ quoi: 'echanger', fiche: null });
  if (joue.piece === 'b' && joue.captured === 'n' && pieces(avant, c, 'b').length === 2 && pieces(avant, lui, 'b').length === 2 && rep?.to === joue.to && !dansLaBonne && !(bon.piece === 'b' && bon.captured === 'n')) dire({ quoi: 'paireDeFous', fiche: 'paireDeFous' });
  const depart = c === 'w' ? '1' : '8';
  if (demi < 24) {
    const [moi, elle] = [sorties(J, c), sorties(J, lui)];
    const sort = (m: Move) => (m.piece === 'n' || m.piece === 'b') && m.from[1] === depart;
    if (elle - moi >= 2 && sort(bon) && !sort(joue) && !avant.isCheck() && rep?.to !== joue.to) dire({ quoi: 'retard', lui: elle, moi, fiche: 'developpement' });
  }

  // Centre et temps.
  if (bon.piece === 'p' && calme) {
    const visees = pieces(B, lui).filter((p) => B.attackers(p.square, c).includes(bon.to));
    if (demi < 30 && ['d4', 'e4', 'd5', 'e5'].includes(bon.to)) {
      if (visees[0]?.type === 'p') dire({ quoi: 'attaquerCentre', case: visees[0].square, fiche: 'centre' });
    }
    const chassee = visees.find((p) => p.type !== 'p' && p.type !== 'k');
    if (chassee && e.bonne[1]?.slice(0, 2) === chassee.square && !B.get(e.bonne[1].slice(2, 4) as Square)) dire({ quoi: 'chasser', fiche: 'temps' });
  }
  if (repPropre?.piece === 'p' && !repPropre.captured) {
    const chassee = pieces(R, c).find((p) => p.type !== 'p' && p.type !== 'k' && R.attackers(p.square, lui).includes(repPropre.to));
    // Seulement la pièce qui vient de jouer, ou celle que le bon coup déplaçait.
    if (chassee && (chassee.square === joue.to || chassee.square === bon.from) && e.mauvaise[1]?.slice(0, 2) === chassee.square && !R.get(e.mauvaise[1].slice(2, 4) as Square)) dire({ quoi: 'chasse', fiche: 'temps' });
  }
  if (bon.captured === 'p' && !bon.isEnPassant() && !avant.attackers(bon.to, lui).length && joue.to !== bon.to && e.bonne[1]?.slice(2, 4) !== bon.to) dire({ quoi: 'pionLibre', fiche: 'sansDefense' });
  if (
    repPropre?.captured === 'p' && !repPropre.isEnPassant() && !J.attackers(repPropre.to, c).length &&
    (joue.to === repPropre.to || (finBien.get(repPropre.to)?.type === 'p' && finBien.get(repPropre.to)?.color === c)) &&
    !(joue.captured && joue.to === repPropre.to) && e.mauvaise[1]?.slice(2, 4) !== repPropre.to
  ) dire({ quoi: 'pionLaisse', fiche: 'sansDefense' });

  // Une raison tranquille n'explique pas une punition par la force.
  const force = e.chute >= 20 || (rep && (R.isCheck() || (rep.captured && rep.to !== joue.to)));
  const gardes = force ? trouves.filter((t) => FORTS.has(t.quoi)) : trouves;
  return gardes.sort((a, b) => ORDRE.indexOf(a.quoi) - ORDRE.indexOf(b.quoi));
}

/** Écart, en points de chances de gagner, sous lequel deux coups se valent. */
const PAREIL = 4;

/**
 * Garde un conseil seulement s'il explique vraiment l'erreur, avec les cinq meilleurs coups de la position :
 * le bon coup reste bon, le coup joué reste une erreur, et aucun autre coup aussi bon ne se passe de ce que le conseil vante.
 */
export async function validerConseil(moteur: Moteur, e: Erreur): Promise<Conseil | null> {
  const possibles = listerConseils(e);
  // Une chute aussi forte a une raison plus grave, que le site ne sait pas nommer.
  if (!possibles.length || e.chute >= 25) return null;
  const trait: Couleur = new Chess(e.fen).turn() === 'w' ? 'white' : 'black';
  const lignes = await moteur.comparer(e.fen, trait, PROFONDEUR_VERIF, 5);
  if (!lignes.length) return null;
  const mieux = chances(lignes[0].evaluation, trait);
  const ecart = (l: (typeof lignes)[number]) => mieux - chances(l.evaluation, trait);
  const pareils = lignes.filter((l) => ecart(l) <= PAREIL);
  if (!pareils.some((l) => l.suite[0] === e.bonne[0])) return null;
  if (lignes.some((l) => l.suite[0] === e.uci && ecart(l) < 4)) return null;
  const rivaux = pareils.filter((l) => l.suite[0] !== e.bonne[0]).map((l) => listerConseils({ ...e, bonne: l.suite.slice(0, 8) }).map((x) => x.quoi));
  return possibles.find((x) => DU_COUP_JOUE.has(x.quoi) || rivaux.every((r) => r.includes(x.quoi))) ?? null;
}
const PROFONDEUR_VERIF = 18;
