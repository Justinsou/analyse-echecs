// Explique une erreur avec des faits qu'on peut vérifier dans la suite de Stockfish : un mat, une pièce prise, un gain raté.
// Quand la suite ne montre rien de tel, le texte le dit. Il n'invente jamais de raison.
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Analyse, Position } from './analyse.ts';
import { chances, type Couleur } from './evaluation.ts';
import { T, type Bascule, type Cible, type Fait, type IdFiche, type Motif, type Sujet } from '../textes/index.ts';
import { phraseMenace, type MenacesDuCoup } from './menaces.ts';
import type { PartieLue } from './partie.ts';
import { DU_COUP_JOUE } from './position.ts';
import { chercherTheme, type Theme } from './themes-lichess.ts';

export const VALEURS: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PIECE_DU_SAN: Record<string, PieceSymbol> = { K: 'k', Q: 'q', R: 'r', B: 'b', N: 'n' };

export interface Explication {
  /** Ce que le coup joué coûte. */
  consequence: string;
  /** La même chose sans la phrase de la fin, quand un titre la dit déjà. */
  court?: string;
  /** Ce que le bon coup apporte, quand la suite le montre. */
  gain: string | null;
  /** Réponse la plus forte de l'adversaire, en UCI, pour la flèche. */
  reponse: string | null;
  /** Vrai quand la conséquence nomme une perte de matériel. */
  perte: boolean;
  /** Vrai quand Stockfish ne montre ni mat ni matériel : c'est là qu'on cherche une menace. */
  generale: boolean;
  /** Fiche qui va avec cette erreur. */
  fiche: IdFiche | null;
  /** Le même constat, pour un titre court. */
  motif: Motif;
}

/** « Dc7 » devient « la dame va en c7 ». Pour quelqu'un qui ne lit pas la notation. */
export function direCoup(san: string, prise?: PieceSymbol): string {
  const roque = san.startsWith('O-O-O') ? 'grand' : san.startsWith('O-O') ? 'petit' : undefined;
  const promotion = san.match(/=([QRBN])/);
  return T().explication.coup({
    piece: PIECE_DU_SAN[san[0]] ?? 'p',
    roque,
    prend: san.includes('x'),
    prise,
    case: san.match(/[a-h][1-8]/g)?.at(-1) ?? '',
    promotion: promotion ? PIECE_DU_SAN[promotion[1]] : undefined,
  });
}

/**
 * Ce qu'un coup fait sur l'échiquier, en une phrase : « Ce coup donne échec et attaque la tour en a8. »
 * Ce sont des faits qu'on lit dans la position. Rend null quand il n'y a rien de clair à dire.
 */
export function direEffet(fen: string, uci: string): string | null {
  const faits = lireFaits(fen, uci);
  return faits.length ? T().explication.effet(faits.slice(0, 2)) : null;
}

/** Les faits, du plus parlant au moins parlant. Un mat ou une double attaque se dit seul. */
export function lireFaits(fen: string, uci: string): Fait[] {
  const avant = new Chess(fen);
  const apres = new Chess(fen);
  let c;
  try {
    c = apres.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return [];
  }
  if (apres.isCheckmate()) return [{ quoi: 'mat' }];
  const moi = c.color;
  const lui = moi === 'w' ? 'b' : 'w';
  const pieces = (jeu: Chess, camp: 'w' | 'b') => jeu.board().flat().filter((p) => p?.color === camp).map((p) => p!);
  /** Une pièce est en danger si une pièce moins chère l'attaque, ou si rien ne la protège. */
  const enDanger = (jeu: Chess, p: { square: Square; type: PieceSymbol; color: 'w' | 'b' }) => {
    const contre = jeu.attackers(p.square, p.color === 'w' ? 'b' : 'w');
    if (!contre.length) return false;
    return !jeu.attackers(p.square, p.color).length || contre.some((x) => jeu.get(x)!.type !== 'k' && VALEURS[jeu.get(x)!.type] < VALEURS[p.type]);
  };
  const cible = (p: { square: Square; type: PieceSymbol }): Cible => ({ piece: p.type, case: p.square });

  const faits: Fait[] = [];
  const type = c.promotion ?? c.piece;
  const visees = pieces(apres, lui)
    .filter((p) => p.type !== 'k' && p.type !== 'p' && apres.attackers(p.square, moi).includes(c.to))
    // Une pièce déjà attaquée par la même pièce avant le coup n'est pas un effet de ce coup.
    .filter((p) => !avant.attackers(p.square, moi).includes(c.from))
    .filter((p) => peutPrendre(apres, c.to, p.square))
    .filter((p) => !apres.attackers(p.square, lui).length || (type !== 'k' && VALEURS[type] < VALEURS[p.type]))
    .sort((a, b) => VALEURS[b.type] - VALEURS[a.type]);
  if (apres.isCheck()) faits.push({ quoi: 'echec' });
  if (visees.length > 1 && !faits.length) return [{ quoi: 'double', cibles: [cible(visees[0]), cible(visees[1])] }];
  if (visees.length) faits.push({ quoi: 'attaque', cible: cible(visees[0]) });

  const depart = { square: c.from, type: c.piece, color: moi };
  if (c.piece !== 'k' && c.piece !== 'p' && enDanger(avant, depart) && !enDanger(apres, { square: c.to, type, color: moi })) {
    faits.push({ quoi: 'abri', piece: c.piece });
  }
  const sauvee = pieces(avant, moi).find(
    (p) => p.type !== 'k' && p.type !== 'p' && p.square !== c.from && enDanger(avant, p) && apres.get(p.square)?.color === moi && !enDanger(apres, p),
  );
  if (sauvee) faits.push({ quoi: 'protege', cible: cible(sauvee) });
  if (c.isKingsideCastle() || c.isQueensideCastle()) faits.push({ quoi: 'roque' });
  else if (!faits.length && avant.moveNumber() <= 12 && (c.piece === 'n' || c.piece === 'b') && c.from[1] === (moi === 'w' ? '1' : '8')) {
    faits.push({ quoi: 'sort', piece: c.piece });
  }
  return faits;
}

/** Une pièce clouée devant son roi n'attaque rien. On le vérifie en redonnant le trait au même camp. */
function peutPrendre(jeu: Chess, de: Square, vers: Square): boolean {
  if (jeu.isCheck()) return true;
  const champs = jeu.fen().split(' ');
  champs[1] = champs[1] === 'w' ? 'b' : 'w';
  champs[3] = '-';
  try {
    return new Chess(champs.join(' ')).moves({ square: de, verbose: true }).some((m) => m.to === vers);
  } catch {
    return true;
  }
}

type Compte = Record<PieceSymbol, number>;

function compter(jeu: Chess, camp: 'w' | 'b'): Compte {
  const c: Compte = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (const rangee of jeu.board()) for (const x of rangee) if (x?.color === camp) c[x.type]++;
  return c;
}

const enPoints = (c: Compte) => (Object.keys(c) as PieceSymbol[]).reduce((s, p) => s + c[p] * VALEURS[p], 0);

export interface Bilan {
  /** Gain de matériel du camp au bout de la suite, en points. Négatif : il perd. */
  points: number;
  /** Même compte à la toute fin de la suite. S'il contredit `points`, on n'affirme rien. */
  alaFin: number;
  /** Vrai si la suite finit sur un coup sans prise. Sinon un échange peut être en cours, et on ne nomme pas les pièces. */
  complet: boolean;
  perdues: PieceSymbol[];
  gagnees: PieceSymbol[];
}

/**
 * Matériel gagné ou perdu par `camp` dans la suite. On s'arrête sur une position calme :
 * une suite coupée au milieu d'un échange donnerait un faux compte.
 */
export function materiel(fen: string, suite: string[], camp: 'w' | 'b'): Bilan | null {
  const jeu = new Chess(fen);
  const adverse = camp === 'w' ? 'b' : 'w';
  const depart = { moi: compter(jeu, camp), lui: compter(jeu, adverse) };
  let calme: { moi: Compte; lui: Compte } | null = null;
  let avantPrise = false;
  for (const u of suite) {
    const ici = { moi: compter(jeu, camp), lui: compter(jeu, adverse) };
    let c;
    try {
      c = jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch {
      break;
    }
    avantPrise = !!c.captured || !!c.promotion;
    // Après un coup calme, le compte est le même qu'avant lui.
    if (!avantPrise) calme = ici;
  }
  if (!calme) return null;
  const ecart = (a: Compte, b: Compte) =>
    (['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]).flatMap((p) => Array<PieceSymbol>(Math.max(0, a[p] - b[p])).fill(p));
  const compte = (moi: Compte, lui: Compte) => enPoints(moi) - enPoints(depart.moi) - (enPoints(lui) - enPoints(depart.lui));
  return {
    complet: !avantPrise,
    alaFin: compte(compter(jeu, camp), compter(jeu, adverse)),
    points: compte(calme.moi, calme.lui),
    perdues: ecart(depart.moi, calme.moi),
    gagnees: ecart(depart.lui, calme.lui),
  };
}

/**
 * Retire ce qui s'annule : un cavalier contre un cavalier n'apprend rien.
 * Sauf quand la phrase vient de nommer une pièce prise qui disparaîtrait du compte : on dit alors tout l'échange.
 */
function net(b: Bilan, dite?: PieceSymbol, cote: 'perdues' | 'gagnees' = 'perdues'): Bilan {
  const resultat = annuler(b);
  return dite && b[cote].includes(dite) && !resultat[cote].includes(dite) ? b : resultat;
}

/** Un titre nomme deux pièces au plus. Au-delà, il dit « du matériel ». */
function pourTitre(b: Pick<Bilan, 'perdues' | 'gagnees'> | null): Pick<Bilan, 'perdues' | 'gagnees'> {
  if (!b) return { perdues: [], gagnees: [] };
  const { perdues, gagnees } = annuler(b);
  return perdues.length + gagnees.length > 2 ? { perdues: [], gagnees: [] } : { perdues, gagnees };
}

export function annuler<B extends Pick<Bilan, 'perdues' | 'gagnees'>>(b: B): B {
  const perdues = [...b.perdues];
  const gagnees = [...b.gagnees];
  for (const p of b.perdues) {
    const i = gagnees.indexOf(p);
    if (i >= 0) {
      gagnees.splice(i, 1);
      perdues.splice(perdues.indexOf(p), 1);
    }
  }
  return { ...b, perdues, gagnees };
}

/**
 * Matériel pris, moins matériel rendu, par `camp` dans les prises qui viennent de se suivre juste avant `n`.
 * Négatif : l'adversaire vient de prendre, et reprendre n'est pas un gain.
 */
export function echangeEnCours(partie: PartieLue, n: number, camp: 'w' | 'b'): number {
  let points = 0;
  for (let i = n - 1; i >= 0; i--) {
    const fen = i ? partie.coups[i - 1].fen : partie.fenDepart;
    const { uci } = partie.coups[i];
    const c = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    if (!c.captured && !c.promotion) break;
    const valeur = (c.captured ? VALEURS[c.captured] : 0) + (c.promotion ? VALEURS[c.promotion] - 1 : 0);
    points += c.color === camp ? valeur : -valeur;
  }
  return points;
}

interface Demande {
  fenAvant: string;
  /** Coup joué, en UCI. */
  uci: string;
  couleur: Couleur;
  avant: Position;
  apres: Position;
  /** Qui a joué ce coup : la personne, son adversaire, ou un camp. */
  qui: Sujet;
  /** Voir `echangeEnCours`. */
  echange?: number;
  /** Position et coup de l'adversaire juste avant. Sert à reconnaître une tactique que ce coup permettait. */
  precedent?: { fen: string; uci: string } | null;
  /** Cases où ce joueur a déjà posé une pièce. Sert à voir qu'il rejoue la même. */
  sorties?: ReadonlySet<string>;
  /** Menaces trouvées par `chercherMenaces`, quand elles sont prêtes. */
  menaces?: MenacesDuCoup | null;
}

const jouerUci = (jeu: Chess, u: string) => jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

export function expliquer(demande: Demande): Explication {
  const { fenAvant, uci, couleur, avant, apres, qui, echange = 0 } = demande;
  const t = T().explication;
  const camp = couleur === 'white' ? 'w' : 'b';
  const signe = couleur === 'white' ? 1 : -1;

  const jeu = new Chess(fenAvant);
  const meilleurUci = avant.suite[0];
  let meilleur = '';
  let prisDuMeilleur: PieceSymbol | undefined;
  if (meilleurUci) {
    const c = jouerUci(jeu, meilleurUci);
    meilleur = T().notation(c.san);
    prisDuMeilleur = c.captured;
    jeu.undo();
  }
  const joue = jouerUci(jeu, uci);
  const reponseUci = apres.suite[0] ?? null;
  const reponse = reponseUci ? jouerUci(jeu, reponseUci) : null;
  const rep = reponse ? T().notation(reponse.san) : '';

  // Ce que le bon coup apporte.
  const matPourMoi = avant.evaluation.type === 'mat' && avant.evaluation.valeur * signe > 0 ? Math.abs(avant.evaluation.valeur) : 0;
  const bienJouer = materiel(fenAvant, avant.suite, camp);
  const malJouer = materiel(fenAvant, [uci, ...apres.suite], camp);
  let gain: string | null = null;
  let reprise = false;
  /** Ce que le bon coup gagne, quand on peut le nommer. */
  let gainNomme: { gagnees: PieceSymbol[]; perdues: PieceSymbol[] } = { gagnees: [], perdues: [] };
  if (matPourMoi) gain = matPourMoi === 1 ? t.faisaitMat(meilleur) : t.forcaitMat(meilleur, matPourMoi);
  else if (bienJouer && bienJouer.points >= 1 && bienJouer.alaFin >= 1 && bienJouer.points > (malJouer?.points ?? 0)) {
    const n = net(bienJouer, prisDuMeilleur, 'gagnees');
    // Dans une partie sans espoir, la suite de Stockfish peut rendre des pièces pour rien. On ne promet pas de gain.
    if (chances(avant.evaluation, couleur) < 5) gain = null;
    else if (bienJouer.points + echange <= 0) {
      gain = t.reprend(meilleur, qui, bienJouer.complet && n.gagnees.length && !n.perdues.length ? n.gagnees : null);
      reprise = true;
    } else if (!bienJouer.complet || echange < 0 || tropLong(n)) gain = t.gagne(meilleur, qui, null);
    else if (n.gagnees.length) {
      gain = t.gagne(meilleur, qui, n.gagnees, n.perdues);
      gainNomme = { gagnees: n.gagnees, perdues: n.perdues };
    }
  }

  const fin = { gain, reponse: reponseUci, perte: false, generale: false, fiche: null as IdFiche | null, motif: { quoi: 'bascule', bilan: null } as Motif };

  // Ce que le coup joué coûte, du plus grave au moins grave.
  if (apres.evaluation.type === 'mate') return { ...fin, fiche: 'matPermis', motif: { quoi: 'matPermis', en: 1 }, consequence: t.permetMat };
  const matContre = apres.evaluation.type === 'mat' && apres.evaluation.valeur * signe < 0 ? Math.abs(apres.evaluation.valeur) : 0;
  if (matContre) return { ...fin, fiche: 'matPermis', motif: { quoi: 'matPermis', en: matContre }, consequence: matContre === 1 ? t.matAvec(qui, rep) : t.matForce(qui, rep, matContre) };

  // La réponse de l'adversaire est un fait : on la dit toujours, avec ce qu'elle prend.
  const prise = reponse?.captured;
  // Ce que la réponse fait sur l'échiquier : souvent, c'est toute l'explication.
  const faits = reponse && !prise ? lireFaits(joue.after, reponseUci!).filter((f) => f.quoi !== 'sort' && f.quoi !== 'roque') : [];
  const debut = reponse ? t.reponse(qui, rep, prise ? { piece: prise, case: caseDeLaPrise(reponse), vientDeJouer: reponse.to === joue.to } : null, faits) : '';
  if (matPourMoi) return { ...fin, fiche: 'matManque', motif: { quoi: 'matManque', en: matPourMoi }, perte: !!prise, consequence: phrases(t.laissePasserMat(qui), prise && debut) };

  // Une tactique reconnue dans la suite de l'adversaire, puis dans la nôtre.
  const contre = chercherTheme(fenAvant, [uci, ...apres.suite], camp === 'w' ? 'b' : 'w');
  const pour = demande.precedent && meilleurUci ? chercherTheme(demande.precedent.fen, [demande.precedent.uci, ...avant.suite], camp) : null;
  const ideeContre = contre && direTheme(contre, contre.nom === 'defenseur' ? !!prise : fourchetteDite(contre, faits));

  if (coute(bienJouer, malJouer)) {
    fin.perte = true;
    fin.fiche = contre ? FICHE_DU_THEME[contre.nom] : 'sansDefense';
    const { perdues, gagnees } = net(malJouer!, prise);
    let total: string | null = t.aPerdu(qui, perdues, gagnees);
    const flou = !malJouer!.complet || !perdues.length || tropLong({ perdues, gagnees });
    fin.motif = { quoi: 'perte', ...pourTitre(flou ? null : { perdues, gagnees }) };
    if (flou) total = t.perd(qui);
    // La prise vient d'être dite : on ne la répète pas quand c'est tout ce qui se perd.
    else if (perdues.length === 1 && perdues[0] === prise && !gagnees.length) total = null;
    return { ...fin, consequence: phrases(debut, ideeContre, total), court: flou ? phrases(debut, ideeContre) : undefined };
  }
  if (reprise) return { ...fin, motif: { quoi: 'reprise' }, consequence: phrases(debut, ideeContre, t.reprendPasTout(qui)) };
  if (gain) {
    return { ...fin, motif: { quoi: 'gain', ...pourTitre(gainNomme) }, gain: phrases(gain, pour && direTheme(pour, false)), fiche: pour ? FICHE_DU_THEME[pour.nom] : prise ? null : 'sansDefense', consequence: phrases(debut, ideeContre, t.rateGain(qui)), court: phrases(debut, ideeContre) };
  }

  // Rien de visible dans le matériel. On cherche une idée vérifiable, sinon on le dit franchement.
  const roque = perdLeRoque(joue.before, joue.after, camp) && !(meilleurUci && perdLeRoque(fenAvant, apresCoup(fenAvant, meilleurUci), camp));
  const plusDeRoque = roque && !joue.isKingsideCastle() && !joue.isQueensideCastle() ? t.plusDeRoque(qui) : null;
  const idee = chercherIdee(demande, qui, { joue, faits, ideeContre, contre, plusDeRoque: !!plusDeRoque });
  // « Attaque la dame » dit déjà « menace de prendre la dame ».
  const visee = demande.menaces?.pour?.mat === null ? demande.menaces.pour.suite[0].slice(2, 4) : '';
  const dejaDite = !!meilleurUci && lireFaits(fenAvant, meilleurUci).slice(0, 2).some((f) => f.quoi === 'attaque' && f.cible.case === visee);
  const menacePour = demande.menaces?.pour && meilleurUci && !dejaDite ? phraseMenace(demande.menaces.pour, apresCoup(fenAvant, meilleurUci), camp) : null;
  const plus = (pour && direTheme(pour, fourchetteDite(pour, meilleurUci ? lireFaits(fenAvant, meilleurUci).slice(0, 2) : []))) ?? (menacePour && T().idees.bonCoupMenace(menacePour));
  // Encore rien : un fait de position, puis ce qui change dans la partie.
  const [chancesAvant, chancesApres] = [chances(avant.evaluation, couleur), chances(apres.evaluation, couleur)];
  const position = !idee && !plus && !plusDeRoque ? (demande.menaces?.fait ?? null) : null;
  const fait = position && T().idees.position(position, qui);
  const duCoup = !!position && DU_COUP_JOUE.has(position.quoi);
  const apresLaReponse = position?.quoi === 'pionLaisse' || position?.quoi === 'chasse';
  const gainDit = plus ?? (duCoup ? null : fait);
  const calme = malJouer && malJouer.points + echange >= 0 && malJouer.points >= 0 && malJouer.alaFin >= 0;
  const dit = [plusDeRoque, idee?.avant, duCoup && !apresLaReponse && fait, idee?.reponse ?? debut, idee?.apres, duCoup && apresLaReponse && fait];
  return {
    ...fin,
    generale: true,
    court: phrases(...dit),
    motif: { quoi: 'bascule', bilan: basculeDe(chancesAvant, chancesApres) },
    gain: gainDit ? phrases(meilleurUci && !seSuffit(position?.quoi) && direEffet(fenAvant, meilleurUci), gainDit) : null,
    fiche: idee?.fiche ?? position?.fiche ?? (plusDeRoque ? 'roque' : pour ? FICHE_DU_THEME[pour.nom] : plus ? 'menace' : null),
    consequence: phrases(
      ...dit,
      idee?.reponse || idee?.apres || apresLaReponse ? null : calme ? t.rienPerdu(!!prise, qui, basculeDe(chancesAvant, chancesApres)) : t.moinsBonne(qui),
    ),
  };
}

/** Explique le demi-coup `n` d'une partie analysée. */
export function expliquerCoupDe(partie: PartieLue, a: Analyse, n: number, qui: Sujet): Explication {
  const c = partie.coups[n - 1];
  const fen = (k: number) => (k ? partie.coups[k - 1].fen : partie.fenDepart);
  return expliquer({
    fenAvant: fen(n - 1),
    uci: c.uci,
    couleur: c.couleur,
    avant: a.positions[n - 1],
    apres: a.positions[n],
    qui,
    echange: echangeEnCours(partie, n - 1, c.couleur === 'white' ? 'w' : 'b'),
    precedent: n > 1 ? { fen: fen(n - 2), uci: partie.coups[n - 2].uci } : null,
    sorties: new Set(partie.coups.slice(0, n - 1).flatMap((x) => (x.couleur === c.couleur ? [x.uci.slice(2, 4)] : []))),
    menaces: a.menaces?.[n],
  });
}

/** Ces phrases disent déjà tout ce que fait le bon coup. */
const seSuffit = (quoi?: string) => quoi === 'attaquerCentre';

/** Où en était la partie, et où elle en est. Sous 44 % l'adversaire est devant, au-dessus de 56 % c'est ce joueur. */
export function basculeDe(avant: number, apres: number): Bascule | null {
  const zone = (x: number) => (x < 44 ? 'derriere' : x <= 56 ? 'egal' : 'devant');
  const [a, b] = [zone(avant), zone(apres)];
  if (a === 'devant') return b === 'devant' ? 'reste' : b === 'egal' ? (avant >= 70 ? 'grosPerdu' : 'egalise') : 'renverse';
  if (b !== 'derriere') return null;
  return a === 'egal' ? 'egalPerdu' : 'pire';
}

const phrases = (...p: (string | null | undefined | false)[]) => p.filter(Boolean).join(' ');

const FICHE_DU_THEME: Record<Theme['nom'], IdFiche> = { fourchette: 'fourchette', decouverte: 'decouverte', defenseur: 'defenseur' };

/** La phrase d'avant a-t-elle déjà nommé ce que la fourchette attaque ? */
function fourchetteDite(x: Theme, faits: Fait[]): boolean {
  if (x.nom !== 'fourchette') return false;
  const vues = faits.flatMap((f) => (f.quoi === 'double' ? f.cibles : f.quoi === 'attaque' ? [f.cible] : [])).map((c) => c.case);
  return x.echec ? vues.includes(x.cibles[0].case) && faits.some((f) => f.quoi === 'echec') : x.cibles.every((c) => vues.includes(c.case));
}

/** `dite` : la phrase d'avant a déjà nommé le coup et ce qu'il attaque ou prend. */
function direTheme(x: Theme, dite: boolean): string | null {
  const i = T().idees;
  const coup = T().notation(x.san);
  const plusTard = x.index > 1;
  if (x.nom === 'fourchette') return dite && !plusTard ? i.cestUneFourchette : i.fourchette(coup, x.cibles, x.echec, plusTard);
  if (x.nom === 'defenseur') return dite && !plusTard ? i.ilProtegeait(x.protegee) : i.defenseur(coup, x.prise, x.protegee, plusTard);
  return x.cible ? i.decouverte(coup, x.part, x.derriere, x.cible, plusTard) : i.echecDecouvert(coup, x.part, x.derriere, plusTard);
}

interface Idee {
  /** Dit avant la réponse de l'adversaire. */
  avant?: string;
  /** Remplace la phrase de la réponse. */
  reponse?: string;
  /** Dit après, à la place de « la position devient moins bonne ». */
  apres?: string;
  fiche: IdFiche | null;
}

/** La meilleure explication d'une erreur qui ne perd rien tout de suite : une tactique, une menace, puis un principe. Une seule. */
function chercherIdee(
  d: Demande,
  qui: Sujet,
  { joue, faits, ideeContre, contre, plusDeRoque }: { joue: Move; faits: Fait[]; ideeContre: string | null; contre: Theme | null; plusDeRoque: boolean },
): Idee | null {
  const i = T().idees;
  const camp = joue.color;
  const reponseUci = d.apres.suite[0];
  if (contre && ideeContre) return { apres: ideeContre, fiche: FICHE_DU_THEME[contre.nom] };
  if (d.menaces?.contre && reponseUci) {
    const san = new Chess(joue.after);
    const rep = T().notation(jouerUci(san, reponseUci).san);
    const m = phraseMenace(d.menaces.contre, san.fen(), camp === 'w' ? 'b' : 'w');
    // La réponse attaquait déjà cette pièce : la phrase habituelle le dit aussi bien.
    const deja = d.menaces.contre.mat === null && faits.some((f) => (f.quoi === 'attaque' ? f.cible.case : '') === d.menaces!.contre!.suite[0].slice(2, 4));
    if (m && !deja) return { reponse: i.adversaireMenace(qui, rep, m), fiche: d.menaces.contre.mat !== null ? 'matPermis' : 'menace' };
  }
  const meilleurUci = d.avant.suite[0];
  if (!meilleurUci) return null;
  const avant = new Chess(d.fenAvant);
  const bon = jouerUci(new Chess(d.fenAvant), meilleurUci);
  if (joue.captured && bon.to === joue.to && bon.from !== joue.from) return { avant: i.mauvaisePrise(bon.piece === joue.piece), fiche: null };

  if (!plusDeRoque && joue.piece !== 'k') {
    const roi = roiForce(joue.before, [d.uci, ...d.apres.suite], camp);
    if (roi && !roiForce(joue.before, d.avant.suite, camp)) return { apres: i.roiSort(qui, T().notation(roi)), fiche: 'roque' };
  }

  // Principes du début de partie, seulement quand le bon coup faisait exactement le contraire.
  if (avant.moveNumber() > 10 || joue.captured || avant.isCheck() || new Chess(joue.after).isCheck()) return null;
  const rangee = camp === 'w' ? '1' : '8';
  const sort = (bon.piece === 'n' || bon.piece === 'b') && bon.from[1] === rangee;
  const centre = bon.piece === 'p' && /[de]/.test(bon.from[0]) && bon.from[1] === (camp === 'w' ? '2' : '7');
  if (bon.isKingsideCastle() || bon.isQueensideCastle()) return { fiche: 'roque' };
  if (joue.piece === 'q' && joue.from === `d${rangee}` && (sort || centre)) return { avant: i.dameTot(qui), fiche: 'dame' };
  if (joue.piece === 'p' && !/[de]/.test(joue.from[0])) {
    if (sort) return { avant: i.pionInutile(qui), fiche: 'developpement' };
    if (centre && /[abgh]/.test(joue.from[0])) return { avant: i.pionCentre(qui), fiche: 'centre' };
  }
  if ((joue.piece === 'n' || joue.piece === 'b') && sort && joue.from[1] !== rangee && d.sorties?.has(joue.from) && !avant.isAttacked(joue.from, camp === 'w' ? 'b' : 'w')) {
    return { avant: i.pieceRejouee(qui, joue.piece), fiche: 'developpement' };
  }
  return null;
}

/** Le roi, qui avait encore le droit de roquer, doit jouer dans les premiers coups de la suite. Rend ce coup. */
function roiForce(fen: string, suite: string[], camp: 'w' | 'b'): string | null {
  if (!(camp === 'w' ? /[KQ]/ : /[kq]/).test(fen.split(' ')[2]) || !/q/.test(fen.split(' ')[0]) || !/Q/.test(fen.split(' ')[0])) return null;
  const jeu = new Chess(fen);
  for (const u of suite.slice(0, 5)) {
    const c = jouerUci(jeu, u);
    if (c.color === camp && c.piece === 'k') return c.isKingsideCastle() || c.isQueensideCastle() ? null : c.san;
  }
  return null;
}

/** Le coup joué perd du matériel, et le bon coup en perdait moins. */
function coute(bien: Bilan | null, mal: Bilan | null): boolean {
  return !!mal && mal.points <= -1 && mal.alaFin <= -1 && mal.points < (bien?.points ?? 0);
}

/** Au-delà de quatre pièces, la liste embrouille plus qu'elle n'aide. */
export const tropLong = (b: { perdues: PieceSymbol[]; gagnees: PieceSymbol[] }) => b.perdues.length + b.gagnees.length > 4;

function apresCoup(fen: string, uci: string): string {
  return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).after;
}

function perdLeRoque(avant: string, apres: string, camp: 'w' | 'b'): boolean {
  const droit = (fen: string) => (camp === 'w' ? /[KQ]/ : /[kq]/).test(fen.split(' ')[2]);
  return droit(avant) && !droit(apres);
}

/** Case de la pièce prise. Elle diffère de la case d'arrivée pour une prise en passant. */
function caseDeLaPrise(c: { from: string; to: string; flags: string }): string {
  return c.flags.includes('e') ? c.to[0] + c.from[1] : c.to;
}

/**
 * Un seul conseil pour la prochaine partie, tiré de ce qui revient dans les erreurs de celle-ci.
 * Il commence toujours par le compte qui l'explique. Rien ne revient : pas de conseil.
 */
export function conseiller(partie: PartieLue, analyse: Analyse, couleur: Couleur): { texte: string; fiche: IdFiche } | null {
  const fautes = analyse.coups.flatMap((c, i) => (c.niveau && partie.coups[i].couleur === couleur ? [i] : []));
  const total = fautes.length;
  if (!total) return null;
  const mats = fautes.filter((i) => analyse.coups[i].mat === 'permis' && analyse.coups[i].niveau !== 'revoir').length;
  const prises = fautes.filter((i) => {
    const uci = analyse.positions[i + 1].suite[0];
    if (!uci) return false;
    if (!new Chess(partie.coups[i].fen).get(uci.slice(2, 4) as Square)) return false;
    const fen = i ? partie.coups[i - 1].fen : partie.fenDepart;
    const camp = couleur === 'white' ? 'w' : 'b';
    return coute(materiel(fen, analyse.positions[i].suite, camp), materiel(fen, [partie.coups[i].uci, ...analyse.positions[i + 1].suite], camp));
  }).length;
  const occasions = fautes.filter((i) => i > 0 && analyse.coups[i - 1].niveau).length;
  const t = T().conseils;
  if (mats) return { texte: t.mats(mats, total), fiche: 'matPermis' };
  if (prises >= 2) return { texte: t.prises(prises, total), fiche: 'sansDefense' };
  if (occasions >= 2) return { texte: t.occasions(occasions, total), fiche: 'menace' };
  return null;
}

export interface Resume {
  /** Demi-coups des erreurs, de la plus coûteuse à la moins coûteuse. */
  pires: number[];
  total: number;
  /** Où tombent les erreurs, quand plus de la moitié tombe au même endroit. */
  moment: string | null;
  /** Erreurs commises juste après une erreur de l'adversaire. */
  occasions: number;
}

/** La gravité d'abord, puis les chances perdues. Un mat permis dans une partie déjà perdue ne passe pas devant une vraie bévue. */
function cout(a: Analyse, i: number): number {
  const c = a.coups[i];
  return c.avant - c.apres + { revoir: 0, erreur: 100, grosse: 200 }[c.niveau!];
}

export function resumer(partie: PartieLue, analyse: Analyse, couleur: Couleur): Resume {
  const fautes = analyse.coups.flatMap((c, i) => (c.niveau && partie.coups[i].couleur === couleur ? [i] : []));
  const tranches: ['debut' | 'milieu' | 'fin', (n: number) => boolean][] = [
    ['debut', (n) => n <= 10],
    ['milieu', (n) => n > 10 && n <= 25],
    ['fin', (n) => n > 25],
  ];
  let moment: string | null = null;
  if (fautes.length >= 3) {
    for (const [quand, dedans] of tranches) {
      const n = fautes.filter((i) => dedans(partie.coups[i].numero)).length;
      if (n > fautes.length / 2) moment = T().revue.moment(n, fautes.length, quand);
    }
  }
  return {
    pires: [...fautes].sort((x, y) => cout(analyse, y) - cout(analyse, x)).map((i) => i + 1),
    total: fautes.length,
    moment,
    occasions: fautes.filter((i) => i > 0 && analyse.coups[i - 1].niveau).length,
  };
}
