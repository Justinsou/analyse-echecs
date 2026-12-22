// Explique une erreur avec des faits qu'on peut vérifier dans la suite de Stockfish : un mat, une pièce prise, un gain raté.
// Quand la suite ne montre rien de tel, le texte le dit. Il n'invente jamais de raison.
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { Analyse, Position } from './analyse.ts';
import { chances, type Couleur } from './evaluation.ts';
import { sanFrancais, type PartieLue } from './partie.ts';

const VALEURS: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NOMS: Record<PieceSymbol, [string, string]> = {
  k: ['roi', 'le'],
  q: ['dame', 'la'],
  r: ['tour', 'la'],
  b: ['fou', 'le'],
  n: ['cavalier', 'le'],
  p: ['pion', 'le'],
};
const PIECE_DU_SAN: Record<string, PieceSymbol> = { K: 'k', Q: 'q', R: 'r', B: 'b', N: 'n' };

export interface Explication {
  /** Ce que le coup joué coûte. */
  consequence: string;
  /** Ce que le bon coup apporte, quand la suite le montre. */
  gain: string | null;
  /** Réponse la plus forte de l'adversaire, en UCI, pour la flèche. */
  reponse: string | null;
  /** Vrai quand la conséquence nomme une perte de matériel. */
  perte: boolean;
}

/** « Dc7 » devient « la dame va en c7 ». Pour quelqu'un qui ne lit pas la notation. */
export function direCoup(san: string, prise?: PieceSymbol): string {
  if (san.startsWith('O-O-O')) return 'grand roque';
  if (san.startsWith('O-O')) return 'petit roque';
  const piece = PIECE_DU_SAN[san[0]] ?? 'p';
  const [nom, article] = NOMS[piece];
  const cases = san.match(/[a-h][1-8]/g);
  const promotion = san.match(/=([QRBN])/);
  const verbe = san.includes('x') ? (prise ? `prend ${NOMS[prise][1]} ${NOMS[prise][0]} en` : 'prend en') : 'va en';
  const suite = promotion ? ` et devient ${NOMS[PIECE_DU_SAN[promotion[1]]][0]}` : '';
  return `${article} ${nom} ${verbe} ${cases?.at(-1)}${suite}`;
}

/**
 * Ce qu'un coup fait sur l'échiquier, en une phrase : « Ce coup donne échec et attaque la tour en a8. »
 * Ce sont des faits qu'on lit dans la position. Rend null quand il n'y a rien de clair à dire.
 */
export function direEffet(fen: string, uci: string): string | null {
  const faits = lireFaits(fen, uci);
  return faits.length ? `Ce coup ${faits.slice(0, 2).join(' et ')}.` : null;
}

/** Les faits, du plus parlant au moins parlant. Un mat ou une double attaque se dit seul. */
function lireFaits(fen: string, uci: string): string[] {
  const avant = new Chess(fen);
  const apres = new Chess(fen);
  let c;
  try {
    c = apres.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return [];
  }
  if (apres.isCheckmate()) return ['fait échec et mat'];
  const moi = c.color;
  const lui = moi === 'w' ? 'b' : 'w';
  const pieces = (jeu: Chess, camp: 'w' | 'b') => jeu.board().flat().filter((p) => p?.color === camp).map((p) => p!);
  /** Une pièce est en danger si une pièce moins chère l'attaque, ou si rien ne la protège. */
  const enDanger = (jeu: Chess, p: { square: Square; type: PieceSymbol; color: 'w' | 'b' }) => {
    const contre = jeu.attackers(p.square, p.color === 'w' ? 'b' : 'w');
    if (!contre.length) return false;
    return !jeu.attackers(p.square, p.color).length || contre.some((x) => jeu.get(x)!.type !== 'k' && VALEURS[jeu.get(x)!.type] < VALEURS[p.type]);
  };
  const nommer = (p: { square: Square; type: PieceSymbol }) => `${NOMS[p.type][1]} ${NOMS[p.type][0]} en ${p.square}`;

  const faits: string[] = [];
  const type = c.promotion ?? c.piece;
  const visees = pieces(apres, lui)
    .filter((p) => p.type !== 'k' && p.type !== 'p' && apres.attackers(p.square, moi).includes(c.to))
    // Une pièce déjà attaquée par la même pièce avant le coup n'est pas un effet de ce coup.
    .filter((p) => !avant.attackers(p.square, moi).includes(c.from))
    .filter((p) => peutPrendre(apres, c.to, p.square))
    .filter((p) => !apres.attackers(p.square, lui).length || (type !== 'k' && VALEURS[type] < VALEURS[p.type]))
    .sort((a, b) => VALEURS[b.type] - VALEURS[a.type]);
  if (apres.isCheck()) faits.push('donne échec');
  if (visees.length > 1 && !faits.length) return [`attaque en même temps ${nommer(visees[0])} et ${nommer(visees[1])}`];
  if (visees.length) faits.push(`attaque ${nommer(visees[0])}`);

  const depart = { square: c.from, type: c.piece, color: moi };
  if (c.piece !== 'k' && c.piece !== 'p' && enDanger(avant, depart) && !enDanger(apres, { square: c.to, type, color: moi })) {
    const [nom, article] = NOMS[c.piece];
    faits.push(`met à l'abri ${article} ${nom}, qui était en danger`);
  }
  const sauvee = pieces(avant, moi).find(
    (p) => p.type !== 'k' && p.type !== 'p' && p.square !== c.from && enDanger(avant, p) && apres.get(p.square)?.color === moi && !enDanger(apres, p),
  );
  if (sauvee) faits.push(`protège ${nommer(sauvee)}`);
  if (c.isKingsideCastle() || c.isQueensideCastle()) faits.push('éloigne le roi du centre et sort la tour du coin');
  else if (!faits.length && avant.moveNumber() <= 12 && (c.piece === 'n' || c.piece === 'b') && c.from[1] === (moi === 'w' ? '1' : '8')) {
    faits.push(`sort ${NOMS[c.piece][1]} ${NOMS[c.piece][0]} de sa case de départ`);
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

interface Bilan {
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

/** « une tour et deux pions ». */
function enumerer(pieces: PieceSymbol[]): string {
  const groupes = (['q', 'r', 'b', 'n', 'p'] as PieceSymbol[])
    .map((p) => [p, pieces.filter((x) => x === p).length] as const)
    .filter(([, n]) => n);
  const mots = groupes.map(([p, n]) => {
    const [nom, article] = NOMS[p];
    if (n === 1) return `${article === 'la' ? 'une' : 'un'} ${nom}`;
    return `${['deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'][n - 2]} ${nom}s`;
  });
  return mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : (mots[0] ?? '');
}

/**
 * Retire ce qui s'annule : un cavalier contre un cavalier n'apprend rien.
 * Sauf quand la phrase vient de nommer une pièce prise qui disparaîtrait du compte : on dit alors tout l'échange.
 */
function net(b: Bilan, dite?: PieceSymbol, cote: 'perdues' | 'gagnees' = 'perdues'): Bilan {
  const resultat = annuler(b);
  return dite && b[cote].includes(dite) && !resultat[cote].includes(dite) ? b : resultat;
}

function annuler(b: Bilan): Bilan {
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
  /** On dit « tu » à la personne qui a joué ce coup. */
  tutoyer: boolean;
  /** Voir `echangeEnCours`. */
  echange?: number;
}

export function expliquer({ fenAvant, uci, couleur, avant, apres, tutoyer, echange = 0 }: Demande): Explication {
  const camp = couleur === 'white' ? 'w' : 'b';
  const signe = couleur === 'white' ? 1 : -1;
  const sujet = tutoyer ? 'tu' : couleur === 'white' ? 'les Blancs' : 'les Noirs';
  const verbe = (tu: string, ils: string) => `${sujet} ${tutoyer ? tu : ils}`;
  const Verbe = (tu: string, ils: string) => {
    const t = verbe(tu, ils);
    return t[0].toUpperCase() + t.slice(1);
  };

  const jeu = new Chess(fenAvant);
  const meilleurUci = avant.suite[0];
  let meilleur = '';
  let prisDuMeilleur: PieceSymbol | undefined;
  if (meilleurUci) {
    const c = jeu.move({ from: meilleurUci.slice(0, 2), to: meilleurUci.slice(2, 4), promotion: meilleurUci[4] });
    meilleur = sanFrancais(c.san);
    prisDuMeilleur = c.captured;
    jeu.undo();
  }
  const joue = jeu.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const reponseUci = apres.suite[0] ?? null;
  const reponse = reponseUci
    ? jeu.move({ from: reponseUci.slice(0, 2), to: reponseUci.slice(2, 4), promotion: reponseUci[4] })
    : null;
  const rep = reponse ? sanFrancais(reponse.san) : '';

  // Ce que le bon coup apporte.
  const matPourMoi = avant.evaluation.type === 'mat' && avant.evaluation.valeur * signe > 0 ? Math.abs(avant.evaluation.valeur) : 0;
  const bienJouer = materiel(fenAvant, avant.suite, camp);
  const malJouer = materiel(fenAvant, [uci, ...apres.suite], camp);
  let gain: string | null = null;
  let reprise = false;
  if (matPourMoi) gain = matPourMoi === 1 ? `${meilleur} faisait mat tout de suite.` : `${meilleur} forçait le mat en ${matPourMoi} coups.`;
  else if (bienJouer && bienJouer.points >= 1 && bienJouer.alaFin >= 1 && bienJouer.points > (malJouer?.points ?? 0)) {
    const n = net(bienJouer, prisDuMeilleur, 'gagnees');
    // Dans une partie sans espoir, la suite de Stockfish peut rendre des pièces pour rien. On ne promet pas de gain.
    if (chances(avant.evaluation, couleur) < 5) gain = null;
    else if (bienJouer.points + echange <= 0) {
      const quoi = bienJouer.complet && n.gagnees.length && !n.perdues.length ? enumerer(n.gagnees) : 'du matériel';
      gain = `Dans la suite de ${meilleur}, ${verbe('reprends', 'reprennent')} ${quoi}.`;
      reprise = true;
    } else if (!bienJouer.complet || echange < 0 || tropLong(n)) gain = `Dans la suite de ${meilleur}, ${verbe('gagnes', 'gagnent')} du matériel.`;
    else if (n.gagnees.length) {
      gain = `Dans la suite de ${meilleur}, ${verbe('gagnes', 'gagnent')} ${enumerer(n.gagnees)}${n.perdues.length ? ` contre ${enumerer(n.perdues)}` : ''}.`;
    }
  }

  const fin = { gain, reponse: reponseUci, perte: false };

  // Ce que le coup joué coûte, du plus grave au moins grave.
  if (apres.evaluation.type === 'mate') return { ...fin, consequence: 'Ce coup permet le mat.' };
  const matContre = apres.evaluation.type === 'mat' && apres.evaluation.valeur * signe < 0 ? Math.abs(apres.evaluation.valeur) : 0;
  if (matContre) {
    return {
      ...fin,
      consequence: matContre === 1 ? `L'adversaire fait mat avec ${rep}.` : `L'adversaire peut forcer le mat en ${matContre} coups. Ça commence par ${rep}.`,
    };
  }
  // La réponse de l'adversaire est un fait : on la dit toujours, avec ce qu'elle prend.
  let debut = '';
  let prise: PieceSymbol | undefined;
  if (reponse) {
    prise = reponse.captured;
    debut = `L'adversaire répond ${rep}`;
    if (prise) {
      const [nom, article] = NOMS[prise];
      debut += reponse.to === joue.to ? ` et prend ${article} ${nom} qui vient de jouer` : ` et prend ${article} ${nom} en ${cible(reponse)}`;
    } else {
      // Ce que la réponse fait sur l'échiquier : souvent, c'est toute l'explication.
      const [un, deux] = lireFaits(joue.after, reponseUci!).filter((f) => !/^(sort|éloigne)/.test(f));
      if (un === 'donne échec') debut += deux ? `, ${un} et ${deux}` : ', avec échec';
      else if (un) debut += ` et ${un}`;
    }
    debut += '. ';
  }
  if (matPourMoi) return { ...fin, perte: !!prise, consequence: `Ce coup laisse passer un mat forcé.${prise ? ` ${debut.trim()}` : ''}` };

  if (coute(bienJouer, malJouer)) {
    fin.perte = true;
    const { perdues, gagnees } = net(malJouer!, prise);
    if (!malJouer!.complet || !perdues.length || tropLong({ perdues, gagnees })) return { ...fin, consequence: `${debut}Dans la suite, ${verbe('perds', 'perdent')} du matériel.` };
    // La prise vient d'être dite : on ne la répète pas quand c'est tout ce qui se perd.
    if (perdues.length === 1 && perdues[0] === prise && !gagnees.length) return { ...fin, consequence: debut.trim() };
    const contre = gagnees.length ? ` contre ${enumerer(gagnees)}` : '';
    return { ...fin, consequence: `${debut}Au bout de la suite, ${verbe('as perdu', 'ont perdu')} ${enumerer(perdues)}${contre}.` };
  }
  if (reprise) return { ...fin, consequence: `${debut}${Verbe('ne reprends pas tout', 'ne reprennent pas tout')} ce que l'autre vient de prendre.` };
  if (gain) return { ...fin, consequence: `${debut}${Verbe('rates', 'ratent')} un gain.` };
  const roque = perdLeRoque(joue.before, joue.after, camp) && !(meilleurUci && perdLeRoque(fenAvant, apresCoup(fenAvant, meilleurUci), camp));
  if (roque && !joue.isKingsideCastle() && !joue.isQueensideCastle()) debut = `${Verbe('ne peux plus', 'ne peuvent plus')} roquer. ${debut}`;
  return {
    ...fin,
    consequence:
      malJouer && malJouer.points + echange >= 0 && malJouer.points >= 0 && malJouer.alaFin >= 0
        ? `${debut}${prise ? "Au bout de la suite, rien n'est perdu" : "Rien n'est perdu tout de suite"}, mais la position devient moins bonne.`
        : `${debut}La position devient moins bonne selon Stockfish.`,
  };
}

/** Le coup joué perd du matériel, et le bon coup en perdait moins. */
function coute(bien: Bilan | null, mal: Bilan | null): boolean {
  return !!mal && mal.points <= -1 && mal.alaFin <= -1 && mal.points < (bien?.points ?? 0);
}

/** Au-delà de quatre pièces, la liste embrouille plus qu'elle n'aide. */
const tropLong = (b: { perdues: PieceSymbol[]; gagnees: PieceSymbol[] }) => b.perdues.length + b.gagnees.length > 4;

function apresCoup(fen: string, uci: string): string {
  return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).after;
}

function perdLeRoque(avant: string, apres: string, camp: 'w' | 'b'): boolean {
  const droit = (fen: string) => (camp === 'w' ? /[KQ]/ : /[kq]/).test(fen.split(' ')[2]);
  return droit(avant) && !droit(apres);
}

/** Case de la pièce prise. Elle diffère de la case d'arrivée pour une prise en passant. */
function cible(c: { from: string; to: string; flags: string }): string {
  return c.flags.includes('e') ? c.to[0] + c.from[1] : c.to;
}

/**
 * Un seul conseil pour la prochaine partie, tiré de ce qui revient dans les erreurs de celle-ci.
 * Il commence toujours par le compte qui l'explique. Rien ne revient : pas de conseil.
 */
export function conseiller(partie: PartieLue, analyse: Analyse, couleur: Couleur): string | null {
  const fautes = analyse.coups.flatMap((c, i) => (c.niveau && partie.coups[i].couleur === couleur ? [i] : []));
  const total = fautes.length;
  if (!total) return null;
  const sur = (n: number) => `${n} erreur${n > 1 ? 's' : ''} sur ${total}`;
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
  if (mats) return `${sur(mats)} permet${mats > 1 ? 'tent' : ''} un mat. Avant de jouer, regarde tous les échecs que l'autre peut donner.`;
  if (prises >= 2) return `${sur(prises)} perdent du matériel dès la réponse de l'autre. Avant de jouer, regarde ce qu'il peut prendre.`;
  if (occasions >= 2) return `${sur(occasions)} suivent une erreur de l'autre. Après chacun de ses coups, demande-toi ce qu'il vient de changer.`;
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
  const tranches: [string, (n: number) => boolean][] = [
    ['dans les dix premiers coups', (n) => n <= 10],
    ['entre le coup 11 et le coup 25', (n) => n > 10 && n <= 25],
    ['après le coup 25', (n) => n > 25],
  ];
  let moment: string | null = null;
  if (fautes.length >= 3) {
    for (const [texte, dedans] of tranches) {
      const n = fautes.filter((i) => dedans(partie.coups[i].numero)).length;
      if (n > fautes.length / 2) moment = n === fautes.length ? `Elles arrivent toutes ${texte}.` : `${n} sur ${fautes.length} arrivent ${texte}.`;
    }
  }
  return {
    pires: [...fautes].sort((x, y) => cout(analyse, y) - cout(analyse, x)).map((i) => i + 1),
    total: fautes.length,
    moment,
    occasions: fautes.filter((i) => i > 0 && analyse.coups[i - 1].niveau).length,
  };
}
