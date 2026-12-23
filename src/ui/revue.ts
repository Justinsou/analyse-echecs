import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Dests, Key } from 'chessground/types';
import { Chess } from 'chess.js';
import { compterNotes, type Analyse } from '../lib/analyse.ts';
import { chances, classer, type Couleur, type Evaluation, type Note } from '../lib/evaluation.ts';
import { conseiller, direCoup, direEffet, expliquerCoupDe, resumer, type Explication } from '../lib/explication.ts';
import { suitesDeMat, type Longueur, type MatRate } from '../lib/faits.ts';
import { adresseExercices, LIENS } from '../lib/fiches.ts';
import type { Reponse } from '../lib/moteur.ts';
import { lireCoupEcrit, lireSuite, type EtapeSuite, type PartieLue } from '../lib/partie.ts';
import { trouverTournant, type Points } from '../lib/points.ts';
import type { Proposition } from '../lib/propositions.ts';
import { creerGraphique, type Graphique } from './graphique.ts';
import { langueActuelle, T, type IdFiche, type Sujet } from '../textes/index.ts';
import { h } from './dom.ts';
import { marqueNiveau, marqueNote } from './marque.ts';

export interface OptionsRevue {
  partie: PartieLue;
  /** Nom des deux joueurs. */
  noms: Record<Couleur, string>;
  titre: string;
  detail: string;
  lien?: string;
  /** Joueur dont on montre les erreurs, au départ. */
  vue: Couleur;
  /** Vrai si `vue` est la personne qui utilise le site : on lui dit « tu ». */
  cestToi: boolean;
  /** Une partie de chess.com que la personne a perdue : pourquoi, et sa cadence. */
  defaite?: { raison: string; type: string };
  retour: { texte: string; action: () => void };
  /** Un mat raté à chercher en arrivant. */
  mat?: MatRate;
  /** Où reprendre, quand on refait l'écran dans une autre langue. */
  place?: Place;
  reessayer: () => void;
  /** Évalue la position obtenue après ces coups, pour juger un coup essayé à l'entraînement. */
  evaluer: (coups: string[], trait: Couleur) => Promise<Pick<Reponse, 'evaluation' | 'suite'>>;
  /** Les bons coups qu'on pouvait jouer à la place du demi-coup `n`. */
  proposer: { (n: number, dejaFait: true): Proposition[] | null; (n: number): Promise<Proposition[]> };
}

export interface Place {
  demiCoup: number;
  vue: Couleur;
  /** Vrai si la personne regarde encore le mat raté. */
  mat: boolean;
}

interface MatOuvert {
  en: Longueur;
  suites: string[][];
}

/** Où en est la personne quand elle cherche le bon coup elle-même. */
interface Essai {
  statut: 'cherche' | 'calcule' | 'trouve' | 'bon' | 'rate' | 'reponse';
  /** Coup essayé. */
  etape?: EtapeSuite;
  /** Un autre bon coup que celui de Stockfish : ce coup et la suite calculée. */
  ligne?: string[];
}

export interface Revue {
  element: HTMLElement;
  avancer(faites: number, total: number): void;
  /** `nouvelle` : l'analyse vient de finir sous les yeux de la personne. */
  terminer(analyse: Analyse, nouvelle?: boolean): void;
  /** Les menaces viennent d'être trouvées : l'explication affichée peut devenir plus précise. */
  preciser(analyse: Analyse): void;
  /** Le classement avant et après la partie vient d'être établi avec chess.com. */
  montrerPoints(points: Points): void;
  echouer(message: string): void;
  place(): Place;
  /** Au téléphone, place le texte sous le plateau quand il n'est pas visible. */
  montrerCarte(): void;
  detruire(): void;
}

const autre = (c: Couleur): Couleur => (c === 'white' ? 'black' : 'white');
const cases = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];

export function ecranRevue(options: OptionsRevue): Revue {
  const { partie } = options;
  // L'écran est refait au complet quand la langue change : on peut garder les textes.
  const t = T().revue;
  const san = T().notation;
  const texteChances = T().pour100;
  const total = partie.coups.length;
  let vue = options.place?.vue ?? options.vue;
  let demiCoup = options.place?.demiCoup ?? 0;
  let analyse: Analyse | null = null;
  let points: Points | null = null;
  let suite: { genre: 'bonne' | 'mauvaise'; etapes: EtapeSuite[]; index: number } | null = null;
  let essai: Essai | null = null;
  /** Un mat raté, ouvert à partir du bilan du compte : la position d'avant le coup, et toutes les façons de forcer le mat. Prouvé par les règles, sans moteur. */
  let mat: MatOuvert | null = null;
  let enTrain = false;
  /** L'exercice d'où vient la suite affichée, et le pas où elle a commencé : « Reculer » y ramène. */
  let exercice: { essai: Essai; debut: number } | null = null;
  /** L'exercice qu'on a quitté en reculant dans la partie. « Avancer » y ramène, sans montrer l'erreur jouée. */
  let reprise: { n: number; essai: Essai; mat: MatOuvert | null; enTrain: boolean } | null = null;
  let graphique: Graphique | null = null;
  let plateau: Api;
  let plateauActif = true;
  /** Dernier demi-coup montré. */
  let affiche = 0;
  const mouvement = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- plateau ----------
  const boite = h('div', { class: 'boite-plateau' });
  /** Note du coup, posée sur le coin de sa case d'arrivée. */
  const jeton = h('div', { class: 'jeton', 'aria-hidden': 'true', hidden: true });
  const barre = h('div', { class: 'barre-eval', 'aria-hidden': 'true' }, h('div', { class: 'part-suivi' }), h('span', { class: 'valeur' }));
  const joueurHaut = h('p', { class: 'joueur' });
  const joueurBas = h('p', { class: 'joueur' });
  const annonce = h('p', { class: 'cache', 'aria-live': 'polite' });
  /** La position en mots, pour qui ne voit pas le plateau. Elle se lit quand on y va, sans être annoncée à chaque coup. */
  const enMots = h('p', { class: 'cache' });

  const bouton = (texte: string, action: () => void, classe = '') =>
    h('button', { type: 'button', class: `bouton ${classe}`, onclick: action }, texte);
  const debut = bouton(t.debut, () => aller(0));
  const avant = bouton(t.reculer, () => pas(-1));
  const apres = bouton(t.avancer, () => pas(1));
  const fin = bouton(t.fin, () => aller(total));
  const precedente = bouton(t.precedente, () => allerErreur(-1));
  const suivante = bouton(t.suivante, () => continuer(), 'principal');
  // Au téléphone, ces trois boutons restent sous le pouce. Le plateau et l'explication restent à l'écran.
  const avantBas = bouton(t.reculer, () => (pas(-1), montrerCarte()));
  const apresBas = bouton(t.avancer, () => (pas(1), montrerCarte()));
  const suivanteBas = bouton(t.suivante, () => continuer(), 'principal');

  // ---------- panneau ----------
  const etat = h('div', { class: 'etat-analyse' });
  const choix = [options.vue, autre(options.vue)].map((c) =>
    h(
      'button',
      { type: 'button', 'aria-pressed': String(c === vue), onclick: () => changerVue(c) },
      h('span', { class: `pastille ${c}` }),
      options.cestToi ? (c === options.vue ? t.mesErreurs : t.sesErreurs) : c === 'white' ? T().blancs : T().noirs,
    ),
  );
  const chiffres = h('div');
  // La bascule reste en place quand on change de joueur, sinon sa pastille ne pourrait pas glisser.
  const bilan = h(
    'div',
    { class: 'bilan', hidden: true },
    h('div', { class: 'bascule', role: 'group', 'aria-label': t.joueurSuivi }, ...choix),
    chiffres,
    h('p', { class: 'aide' }, t.precision),
  );
  const placeGraphique = h('div');
  const carte = h('section', { class: 'carte-coup', 'aria-label': t.coupAffiche });
  const listeCoups = h('ol', { class: 'coups' });
  const repere = h('p', { class: 'repere-erreur' });
  const boutonsCoups: HTMLButtonElement[] = [];

  const element = h(
    'div',
    { class: 'revue' },
    h(
      'div',
      { class: 'tete-revue' },
      h('button', { type: 'button', class: 'lien-retour', onclick: options.retour.action }, options.retour.texte),
      h('h1', {}, options.titre),
      h(
        'p',
        { class: 'aide' },
        options.detail,
        options.lien ? ' ' : null,
        options.lien ? h('a', { href: options.lien, target: '_blank', rel: 'noopener' }, t.voirSurChessCom) : null,
      ),
    ),
    h(
      'div',
      { class: 'colonne-plateau' },
      joueurHaut,
      h('div', { class: 'plateau-et-barre' }, barre, h('div', { class: 'cadre-plateau' }, boite, jeton)),
      enMots,
      joueurBas,
      h('div', { class: 'navigation' }, debut, avant, apres, fin),
      annonce,
    ),
    h('div', { class: 'colonne-coup' }, h('div', { class: 'boutons-erreurs' }, precedente, suivante), etat, carte, placeGraphique),
    h('div', { class: 'colonne-details' }, bilan, h('h2', {}, t.tousLesCoups), listeCoups),
    h('div', { class: 'commandes-bas' }, avantBas, apresBas, suivanteBas),
  );

  // ---------- déplacements ----------
  function aller(n: number): void {
    suite = null;
    essai = null;
    mat = null;
    enTrain = false;
    exercice = null;
    reprise = null;
    demiCoup = Math.max(0, Math.min(total, n));
    afficher();
  }
  function pas(sens: 1 | -1): void {
    if (essai) pasExercice(essai, sens);
    else if (suite) {
      if (exercice && suite.index + sens < exercice.debut) return revenirExercice();
      suite.index = Math.max(0, Math.min(suite.etapes.length, suite.index + sens));
      afficher();
    } else if (reprise && sens === 1 && demiCoup === reprise.n - 2) {
      ({ n: demiCoup, essai, mat, enTrain } = reprise);
      reprise = null;
      afficher();
    } else {
      const garde = reprise;
      aller(demiCoup + sens);
      reprise = garde;
    }
  }
  /** Dans un exercice, « Avancer » et « Reculer » partent de ce qui est sur le plateau. L'erreur jouée dans la partie n'y revient jamais. */
  function pasExercice(ici: Essai, sens: 1 | -1): void {
    if (sens === 1) return suivreLigne();
    if (ici.etape && ici.statut !== 'rate') {
      // Un coup est joué sur le plateau : on le reprend, et l'exercice recommence.
      essai = { statut: 'cherche' };
      return repondre();
    }
    if (demiCoup === 1) return;
    const garde = { n: demiCoup, essai: ici, mat, enTrain };
    aller(demiCoup - 2);
    reprise = garde;
  }
  /** Les coups qui suivent la bonne réponse. Null tant qu'elle n'est pas trouvée ou montrée, et quand la partie finit là. */
  function ligneExercice(): { coups: string[]; debut: number } | null {
    if (!essai || !['trouve', 'bon', 'reponse'].includes(essai.statut)) return null;
    const { etape, ligne } = essai;
    const coups = mat ? (mat.suites.find(([premier]) => premier === etape?.uci) ?? mat.suites[0]) : (ligne ?? analyse!.positions[demiCoup - 1].suite);
    const debut = etape ? 2 : 1;
    return debut <= coups.length ? { coups, debut } : null;
  }
  function suivreLigne(): void {
    const l = ligneExercice();
    if (!l) return;
    exercice = { essai: essai!, debut: l.debut };
    suite = { genre: 'bonne', etapes: lireSuite(fenDe(demiCoup - 1), l.coups), index: l.debut };
    essai = null;
    afficher();
    montrerReponse();
  }
  function revenirExercice(): void {
    essai = exercice!.essai;
    exercice = null;
    suite = null;
    repondre();
  }
  function erreurs(): number[] {
    if (!analyse) return [];
    return analyse.coups.flatMap((c, i) => (c.niveau && partie.coups[i].couleur === vue ? [i + 1] : []));
  }
  function allerErreur(sens: 1 | -1): void {
    const liste = erreurs();
    const cible = sens === 1 ? liste.find((n) => n > demiCoup) : liste.filter((n) => n < demiCoup).at(-1);
    if (!cible) return;
    if (enTrain || reprise?.enTrain) chercher(cible);
    else aller(cible);
  }
  /** Bouton principal : l'erreur qui suit, puis le bilan quand il n'en reste plus. */
  function continuer(): void {
    if (erreurs().some((n) => n > demiCoup)) allerErreur(1);
    else aller(0);
    montrerCarte();
  }
  /** Au téléphone, place le texte du coup juste sous le plateau quand il n'est pas visible au complet. */
  function montrerCarte(): void {
    if (!matchMedia('(max-width: 42.5em)').matches) return;
    const c = carte.getBoundingClientRect();
    const sousPlateau = element.querySelector('.colonne-plateau')!.getBoundingClientRect().bottom;
    const bas = element.querySelector('.commandes-bas')!.getBoundingClientRect().top;
    if (c.top >= sousPlateau && c.bottom <= bas) return;
    const tete = element.querySelector('.tete-revue')!.getBoundingClientRect().bottom;
    scrollTo({ top: scrollY + tete, behavior: 'instant' });
  }
  /**
   * Pendant l'exercice, amène la réponse à l'écran, peu importe où la page était rendue. Le plateau reste visible avec elle quand l'écran est assez haut.
   * On ne bouge pas la page quand la réponse se voit déjà. `avecPlateau` : il faut aussi que le plateau se voie au complet, pour commencer un exercice.
   */
  function montrerReponse(avecPlateau = false): void {
    const cadre = (e: Element) => e.getBoundingClientRect();
    const colonne = element.querySelector('.colonne-plateau')!;
    const commandes = cadre(element.querySelector('.commandes-bas')!);
    const colle = getComputedStyle(colonne).position === 'sticky';
    const fond = commandes.height ? commandes.top : innerHeight;
    const haut = cadre(carte).top;
    const bas = cadre([...carte.children].filter((e) => e.matches('.titre-coup, p')).at(-1)!).bottom;
    const plateau = cadre(element.querySelector('.cadre-plateau')!);
    const visible = haut >= (colle ? cadre(colonne).bottom : 0) && bas <= fond;
    if (visible && !(avecPlateau && (plateau.top < 0 || plateau.bottom > fond))) return;
    // D'abord le plateau en haut de l'écran, avec la réponse à côté ou juste en dessous.
    let de = colle ? cadre(element.querySelector('.tete-revue')!).bottom + parseFloat(getComputedStyle(element).rowGap) : cadre(colonne).top - 8;
    // Sur un écran trop bas pour les deux, la réponse passe avant le haut du plateau.
    if (!colle && bas - de > fond) de = Math.min(bas - fond + 8, haut - 8);
    scrollTo({ top: scrollY + de, behavior: 'instant' });
  }
  function voirSuite(genre: 'bonne' | 'mauvaise'): void {
    if (!analyse || demiCoup === 0) return;
    const uci =
      genre === 'bonne'
        ? analyse.positions[demiCoup - 1].suite
        : [partie.coups[demiCoup - 1].uci, ...analyse.positions[demiCoup].suite];
    suite = { genre, etapes: lireSuite(fenDe(demiCoup - 1), uci), index: genre === 'bonne' ? 1 : 2 };
    suite.index = Math.min(suite.index, suite.etapes.length);
    afficher();
    montrerCarte();
  }

  // ---------- entraînement ----------
  function chercher(n: number): void {
    suite = null;
    exercice = null;
    reprise = null;
    enTrain = true;
    demiCoup = n;
    essai = { statut: 'cherche' };
    afficher();
    montrerCarte();
    montrerReponse(true);
  }
  /** Le résultat d'un essai, toujours visible. */
  function repondre(): void {
    afficher();
    montrerReponse();
  }
  function coupsPossibles(fen: string): Dests {
    const possibles: Dests = new Map();
    for (const c of new Chess(fen).moves({ verbose: true })) possibles.set(c.from, [...(possibles.get(c.from) ?? []), c.to]);
    return possibles;
  }
  function chercherMat(n: number, en: Longueur): void {
    demiCoup = n;
    mat = { en, suites: suitesDeMat(fenDe(n - 1), en) };
    essai = { statut: 'cherche' };
  }
  function essayerMat({ suites }: MatOuvert, coup: string): void {
    // Une promotion qui fait mat peut demander une autre pièce que la dame : on prend celle qui marche.
    const bonne = suites.find(([premier]) => premier.startsWith(coup));
    const pion = new Chess(fenDe(demiCoup - 1)).get(coup.slice(0, 2) as 'a1')?.type === 'p';
    const etape = lireSuite(fenDe(demiCoup - 1), [bonne?.[0] ?? coup + (pion && /[18]$/.test(coup) ? 'q' : '')])[0];
    if (etape) essai = { statut: bonne ? 'trouve' : 'rate', etape };
    repondre();
  }
  async function essayer(orig: string, dest: string): Promise<void> {
    if (mat && essai) return essayerMat(mat, orig + dest);
    if (!analyse || !essai) return;
    const cible = demiCoup;
    const position = analyse.positions[cible - 1];
    const meilleur = position.suite[0] ?? '';
    const pion = new Chess(fenDe(cible - 1)).get(orig as 'a1')?.type === 'p';
    const promotion = pion && /[18]$/.test(dest) ? (meilleur.startsWith(orig + dest) ? meilleur[4] : 'q') : '';
    const uci = orig + dest + (promotion ?? '');
    const etape = lireSuite(fenDe(cible - 1), [uci])[0];
    if (!etape) return afficher();
    if (uci === meilleur) essai = { statut: 'trouve', etape };
    else if (uci === partie.coups[cible - 1].uci) essai = { statut: 'rate', etape };
    else {
      const enCours: Essai = { statut: 'calcule', etape };
      essai = enCours;
      repondre();
      const { couleur } = partie.coups[cible - 1];
      try {
        const e = await options.evaluer([...partie.coups.slice(0, cible - 1).map((c) => c.uci), uci], autre(couleur));
        if (essai !== enCours) return;
        essai = classer(position.evaluation, e.evaluation, couleur) ? { statut: 'rate', etape } : { statut: 'bon', etape, ligne: [uci, ...e.suite] };
      } catch {
        if (essai !== enCours) return;
        essai = { statut: 'cherche' };
      }
    }
    repondre();
  }

  // ---------- affichage ----------
  const RANGS = 'kqrbnp';
  function decrire(fen: string): string {
    const toutes = new Chess(fen, { skipValidation: true }).board().flat().filter((p) => p !== null);
    const [blancs, noirs] = (['w', 'b'] as const).map((c) =>
      toutes.filter((p) => p.color === c).sort((a, b) => RANGS.indexOf(a.type) - RANGS.indexOf(b.type)).map((p): [typeof p.type, string] => [p.type, p.square]),
    );
    return t.pieces(blancs, noirs);
  }
  function fenDe(n: number): string {
    return n === 0 ? partie.fenDepart : partie.coups[n - 1].fen;
  }

  function afficher(): void {
    const coup = demiCoup ? partie.coups[demiCoup - 1] : null;
    let fen = fenDe(demiCoup);
    let dernier = coup?.uci;
    let echec = coup?.echec ?? false;
    const fleches: DrawShape[] = [];

    if (suite) {
      const etape = suite.index ? suite.etapes[suite.index - 1] : null;
      fen = etape?.fen ?? fenDe(demiCoup - 1);
      dernier = etape?.uci;
      echec = etape?.echec ?? false;
      const prochaine = suite.etapes[suite.index];
      if (prochaine) {
        const [orig, dest] = cases(prochaine.uci);
        const joueur = fen.split(' ')[1] === 'w' ? 'white' : 'black';
        // Quand on suit une personne, ses coups sont en vert et ceux de l'autre en rouge, dans toutes les suites.
        const bon = options.cestToi ? joueur === options.vue : suite.genre === 'bonne';
        fleches.push({ orig, dest, brush: bon ? 'meilleur' : 'reponse' });
      }
    } else if (essai) {
      const pose = essai.etape && essai.statut !== 'rate' ? essai.etape : null;
      const precedent = partie.coups[demiCoup - 2];
      fen = pose?.fen ?? fenDe(demiCoup - 1);
      dernier = pose?.uci ?? precedent?.uci;
      echec = pose?.echec ?? precedent?.echec ?? false;
      if (essai.statut === 'reponse' || essai.statut === 'bon') {
        fleches.push(...montrerMeilleur(fen, mat ? mat.suites[0][0] : analyse!.positions[demiCoup - 1].suite[0]));
      }
    } else if (analyse && coup && !['meilleur', 'force'].includes(analyse.coups[demiCoup - 1].note)) {
      const aLui = sujet(coup.couleur) === 'lui';
      const reponse = analyse.positions[demiCoup].suite[0];
      if (reponse && analyse.coups[demiCoup - 1].niveau) {
        const [orig, dest] = cases(reponse);
        // Vert : ce qui est bon pour la personne. Après une erreur de l'adversaire, c'est sa réponse à elle.
        fleches.push({ orig, dest, brush: aLui ? 'meilleur' : 'reponse' });
      }
      const meilleur = analyse.positions[demiCoup - 1].suite[0];
      if (meilleur && !aLui) fleches.push(...montrerMeilleur(fen, meilleur));
    }
    const aToi = essai?.statut === 'cherche' || essai?.statut === 'rate';

    // Les pièces glissent d'un coup au suivant. Sur un grand saut, elles bougeraient toutes à la fois.
    plateau.set({ animation: { enabled: mouvement && (!!suite || !!essai || Math.abs(demiCoup - affiche) <= 1) } });
    affiche = demiCoup;
    enMots.textContent = decrire(fen);
    plateau.set({
      fen,
      lastMove: dernier ? cases(dernier) : undefined,
      check: echec,
      turnColor: fen.split(' ')[1] === 'w' ? 'white' : 'black',
      drawable: { autoShapes: fleches },
      viewOnly: !aToi,
      selected: undefined,
      movable: { color: aToi ? coup!.couleur : undefined, dests: aToi ? coupsPossibles(fen) : new Map() },
    });
    // Le plateau n'écoute les doigts que pendant l'entraînement. Sinon il empêcherait de faire défiler la page.
    if (aToi !== plateauActif) {
      plateauActif = aToi;
      plateau.redrawAll();
    }
    poserJeton(!suite && !essai && analyse && coup ? analyse.coups[demiCoup - 1].note : null, coup?.uci.slice(2, 4));
    const niveau = !suite && !essai && analyse && coup ? analyse.coups[demiCoup - 1].niveau : null;
    boite.dataset.niveau = niveau ?? '';

    const enDebut = suite ? suite.index === 0 && !exercice : essai ? demiCoup === 1 && !(essai.etape && essai.statut !== 'rate') : demiCoup === 0;
    const enFin = suite ? suite.index >= suite.etapes.length : essai ? !ligneExercice() : demiCoup === total;
    debut.disabled = !suite && demiCoup === 0;
    fin.disabled = !suite && !essai && demiCoup === total;
    avant.disabled = avantBas.disabled = enDebut;
    apres.disabled = apresBas.disabled = enFin;

    const liste = erreurs();
    precedente.disabled = !liste.some((n) => n < demiCoup);
    const reste = liste.some((n) => n > demiCoup);
    for (const b of [suivante, suivanteBas]) {
      b.disabled = !reste && (!analyse || demiCoup === 0);
      b.textContent = reste || demiCoup === 0 || !analyse ? (demiCoup === 0 && reste ? t.premiere : t.suivante) : t.bilan;
    }
    const rang = liste.indexOf(demiCoup) + 1;
    repere.replaceChildren(...(rang ? [h('span', { class: 'cache' }, t.rangCache), t.rang(rang, liste.length)] : []));

    afficherBarre();
    afficherCarte();
    element.classList.toggle('cherche-mat', !!mat);
    graphique?.placer(demiCoup);
    marquerCoupCourant();
  }

  /**
   * Le coup qu'il fallait jouer, dessiné sur la position d'après. La pièce qui devait bouger est souvent celle qui vient de jouer :
   * une flèche partirait alors d'une case vide. On montre plutôt la pièce, transparente, là où elle devait aller.
   */
  function montrerMeilleur(fen: string, uci: string): DrawShape[] {
    const [orig, dest] = cases(uci);
    const avant = new Chess(fenDe(demiCoup - 1)).get(orig as 'a1');
    const ici = new Chess(fen, { skipValidation: true });
    if (!avant) return [];
    if (ici.get(orig as 'a1')?.color === avant.color) return [{ orig, dest, brush: 'meilleur' }];
    const rond: DrawShape = { orig: dest, brush: 'meilleur' };
    if (ici.get(dest as 'a1')) return [rond];
    const role = ({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const)[(uci[4] as 'q' | undefined) ?? avant.type];
    return [rond, { orig: dest, piece: { role, color: avant.color === 'w' ? 'white' : 'black' } }];
  }

  function poserJeton(note: Note | null, arrivee = ''): void {
    jeton.hidden = !note;
    if (!note) return;
    const colonne = arrivee.charCodeAt(0) - 97;
    const rangee = Number(arrivee[1]) - 1;
    const x = vue === 'white' ? colonne : 7 - colonne;
    const y = vue === 'white' ? 7 - rangee : rangee;
    // Au bord droit et en haut, le jeton rentre dans la case pour ne pas sortir du plateau.
    jeton.style.left = `${(Math.min(x + 1, 7.86) / 8) * 100}%`;
    jeton.style.top = `${(Math.max(y, 0.14) / 8) * 100}%`;
    const marque = marqueNote(note);
    jeton.replaceChildren(marque);
    jeton.className = `jeton ${marque.className.replace('niveau ', '')}`;
  }

  function afficherBarre(): void {
    barre.classList.toggle('attente', !analyse || !!suite || !!essai);
    if (!analyse) return;
    const e = analyse.positions[demiCoup].evaluation;
    // La barre dit la même chose que la courbe et le texte : les chances du joueur suivi, qui est en bas.
    const siennes = chances(e, vue);
    barre.classList.toggle('noirs-en-bas', vue === 'black');
    (barre.firstElementChild as HTMLElement).style.setProperty('--part', String(siennes / 100));
    const valeur = barre.lastElementChild as HTMLElement;
    valeur.textContent = e.type === 'mate' ? t.mat : texteChances(siennes);
    valeur.classList.toggle('sur-reste', siennes < 12);
  }

  function nomDuCoup(n: number): string {
    const c = partie.coups[n - 1];
    return `${c.numero}${c.couleur === 'white' ? '.' : '...'} ${san(c.san)}`;
  }

  /** « Tu » pour la personne, « ton adversaire » pour l'autre joueur, « les Noirs » quand on ne suit personne. */
  const sujet = (c: Couleur): Sujet => (options.cestToi ? (c === options.vue ? 'tu' : 'lui') : c);

  /** « Cd7 (le cavalier va en d7) » : la notation, puis les mots pour qui ne la lit pas. */
  function coupEnMots(e: EtapeSuite, classe: string): Node[] {
    return [h('strong', { class: classe }, san(e.san)), document.createTextNode(` (${direCoup(e.san, e.prise)})`)];
  }

  function expliquerCoup(n: number): Explication {
    return expliquerCoupDe(partie, analyse!, n, sujet(partie.coups[n - 1].couleur));
  }

  let ficheOuverte: IdFiche | null = null;
  /** Une courte leçon qui va avec l'erreur, avec où s'exercer et où en lire plus. Fermée au départ. */
  function fiche(id: IdFiche | null): Node[] {
    if (!id) return [];
    const [titre, texte] = T().fiches[id];
    const lecture = LIENS[id].lecture[langueActuelle()];
    const lien = (texteLien: string, href: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, texteLien);
    const bloc = h(
      'details',
      { class: 'coller fiche', open: ficheOuverte === id },
      h('summary', {}, t.fiche(titre)),
      h('p', {}, texte),
      h('p', { class: 'liens-fiche' }, lien(t.exercer, adresseExercices(id)), lecture ? lien(t.lireSur(lecture.site), lecture.adresse) : null),
    ) as HTMLDetailsElement;
    bloc.addEventListener('toggle', () => {
      if (bloc.open && ficheOuverte !== id) bloc.scrollIntoView({ block: 'nearest' });
      ficheOuverte = bloc.open ? id : ficheOuverte === id ? null : ficheOuverte;
    });
    return [bloc];
  }

  function afficherCarte(): void {
    if (suite) carte.replaceChildren(...carteSuite());
    else if (essai) carte.replaceChildren(...carteEssai());
    else if (demiCoup === 0) carte.replaceChildren(...carteBilan());
    else carte.replaceChildren(...carteCoup());
    if (demiCoup || suite) annonce.textContent = [...carte.querySelectorAll('h2, .niveau, p:not(details p)')].map((e) => e.textContent).join(', ');
  }

  function carteSuite(): Node[] {
    const { genre, etapes, index } = suite!;
    return [
      h('h2', {}, genre === 'bonne' ? t.avec(san(etapes[0].san)) : t.apres(san(etapes[0].san))),
      h('p', { class: 'suite' }, ...etapes.map((e, i) => h('span', { class: i === index - 1 ? 'ici' : '' }, `${san(e.san)} `))),
      h('p', { class: 'aide' }, mat ? t.suiteMat : t.suite),
      exercice ? bouton(t.revenirExercice, revenirExercice) : bouton(t.revenir, () => aller(demiCoup)),
    ];
  }

  function carteEssai(): Node[] {
    if (mat) return carteMat(mat);
    const { statut, etape } = essai!;
    const coup = partie.coups[demiCoup - 1];
    const x = expliquerCoup(demiCoup);
    const reponse = bouton(t.voirReponse, () => {
      essai = { statut: 'reponse' };
      repondre();
    });
    const arreter = bouton(t.arreter, () => aller(demiCoup));
    const bonCoup = lireSuite(fenDe(demiCoup - 1), analyse!.positions[demiCoup - 1].suite.slice(0, 1))[0];
    const gain = x.gain ? h('p', {}, x.gain) : null;
    const solution = bonCoup ? h('p', {}, t.coupDeStockfish, ...coupEnMots(bonCoup, 'bon'), '. ', x.generale && x.gain ? '' : direEffet(fenDe(demiCoup - 1), bonCoup.uci) ?? '') : null;
    const enTete = (t: string) => h('div', { class: 'titre-coup' }, h('h2', {}, t), repere);
    const garder = (...n: (Node | null)[]) => n.filter((e): e is Node => !!e);
    if (statut === 'trouve') return garder(enTete(t.oui(san(etape!.san))), h('p', {}, t.cestLeCoup, x.generale && x.gain ? '' : direEffet(fenDe(demiCoup - 1), etape!.uci) ?? ''), gain, h('div', { class: 'actions' }, arreter));
    if (statut === 'bon') return garder(enTete(t.ouiAussi(san(etape!.san))), solution, gain, h('div', { class: 'actions' }, arreter));
    if (statut === 'reponse') return garder(enTete(t.reponse), solution, gain, h('div', { class: 'actions' }, arreter));
    const memeCoup = etape?.uci === coup.uci;
    const qui = t.aJouer(sujet(coup.couleur));
    const titre = statut === 'calcule' ? t.verificationDe(san(etape!.san)) : statut === 'rate' ? t.pas(san(etape!.san)) : qui;
    const texte =
      statut === 'calcule'
        ? t.regarde
        : statut === 'rate'
          ? memeCoup
            ? t.memeCoup
            : t.rate
          : t.trouveMieux(san(coup.san));
    return [enTete(titre), h('p', {}, texte), h('div', { class: 'actions' }, reponse, arreter), ...(statut === 'calcule' ? [] : [saisieDuCoup()])];
  }

  /** Un mat raté. La personne le cherche, ou le regarde. */
  function carteMat({ en, suites }: MatOuvert): Node[] {
    const { statut, etape } = essai!;
    const joue = partie.coups[demiCoup - 1];
    const arreter = bouton(t.revenir, () => aller(demiCoup));
    const enTete = (texte: string) => h('div', { class: 'titre-coup' }, h('h2', {}, texte));
    if (statut === 'trouve' || statut === 'reponse') {
      const coups = suites.find(([premier]) => premier === etape?.uci) ?? suites[0];
      const [premier, reponse, final] = lireSuite(fenDe(demiCoup - 1), coups).map((e) => san(e.san));
      return [
        enTete(statut === 'trouve' ? t.oui(premier) : t.leMat),
        h('p', {}, en === 1 ? t.faitMat(premier) : t.forceMat(premier, reponse, final)),
        h('div', { class: 'actions' }, ...(en === 2 ? [bouton(t.voirSuiteMat, suivreLigne)] : []), arreter),
      ];
    }
    const voir = bouton(t.voirMat, () => {
      essai = { statut: 'reponse' };
      repondre();
    });
    return [
      enTete(statut === 'rate' ? t.pas(san(etape!.san)) : t.matLa(en)),
      h('p', {}, statut === 'rate' ? t.pasMat(en) : t.trouveMat(san(joue.san), en)),
      h('div', { class: 'actions' }, voir, arreter),
      saisieDuCoup(),
    ];
  }

  /** Pour s'entraîner sans souris ni écran tactile : on écrit le coup. Reste ouvert d'un essai à l'autre. */
  let saisieOuverte = false;
  function saisieDuCoup(): Node {
    const message = h('p', { class: 'erreur-champ', id: 'erreur-coup', role: 'alert' });
    const champ = h('input', { type: 'text', id: 'coup-ecrit', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxLength: 8, 'aria-describedby': 'erreur-coup' }) as HTMLInputElement;
    const formulaire = h(
      'form',
      {
        class: 'saisie-coup',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const uci = lireCoupEcrit(fenDe(demiCoup - 1), champ.value);
          if (!uci) {
            message.textContent = champ.value.trim() ? t.coupInvalide : t.coupVide;
            champ.focus();
            return;
          }
          void essayer(uci.slice(0, 2), uci.slice(2, 4)).then(() => {
            (carte.querySelector<HTMLElement>('#coup-ecrit') ?? carte.querySelector<HTMLElement>('.actions button'))?.focus();
            montrerReponse();
          });
        },
      },
      h('label', { htmlFor: 'coup-ecrit' }, t.tonCoup),
      h('div', { class: 'rangee-champ' }, champ, h('button', { type: 'submit', class: 'bouton' }, t.verifier)),
      message,
    );
    const bloc = h('details', { class: 'coller ecrire-coup' }, h('summary', {}, t.ecrire), formulaire) as HTMLDetailsElement;
    bloc.open = saisieOuverte;
    bloc.addEventListener('toggle', () => {
      // Sur téléphone, le champ s'ouvre sous la barre du bas : on l'amène à l'écran.
      if (bloc.open && !saisieOuverte) bloc.scrollIntoView({ block: 'nearest' });
      saisieOuverte = bloc.open;
    });
    return bloc;
  }

  function carteCoup(): Node[] {
    const coup = partie.coups[demiCoup - 1];
    const a = analyse?.coups[demiCoup - 1];
    const titre = h('h2', {}, nomDuCoup(demiCoup));
    if (!analyse || !a) return [titre];
    if (sujet(coup.couleur) === 'lui') return carteAdverse(titre);
    if (!a.niveau) {
      const avant = fenDe(demiCoup - 1);
      const prefere = lireSuite(avant, analyse.positions[demiCoup - 1].suite.slice(0, 1))[0];
      const tete = h('div', { class: 'titre-coup' }, titre, marqueNote(a.note, true));
      const effet = direEffet(avant, coup.uci);
      if (a.note === 'force') return [tete, h('p', {}, t.force)];
      if (a.note === 'meilleur' || !prefere) return [tete, h('p', {}, a.estLeMeilleur ? t.choisi : '', effet ?? ''), propositions(demiCoup)];
      return [
        tete,
        h('p', {}, t.prefere, ...coupEnMots(prefere, 'bon'), '. ', direEffet(avant, prefere.uci) ?? ''),
        ...suiteDuCorrect(demiCoup),
        h('div', { class: 'actions' }, bouton(t.voirPrefere, () => voirSuite('bonne'))),
        propositions(demiCoup),
      ];
    }
    const x = expliquerCoup(demiCoup);
    const bonCoup = lireSuite(fenDe(demiCoup - 1), analyse.positions[demiCoup - 1].suite.slice(0, 1))[0];
    const actions = h('div', { class: 'actions' });
    if (analyse.positions[demiCoup].suite.length) actions.append(bouton(t.voirPourquoi, () => voirSuite('mauvaise')));
    if (bonCoup) actions.append(bouton(t.voirBon, () => voirSuite('bonne')));
    return [
      h('div', { class: 'titre-coup' }, titre, marqueNiveau(a.niveau, true), repere),
      ...(bonCoup ? [h('p', {}, t.ilFallait, ...coupEnMots(bonCoup, 'bon'), '. ', x.gain ?? direEffet(fenDe(demiCoup - 1), bonCoup.uci) ?? '')] : []),
      h('p', {}, x.consequence),
      ...(a.mat ? [] : [h('p', { class: 'aide' }, t.passent(sujet(coup.couleur), texteChances(a.avant), texteChances(a.apres)))]),
      actions,
      propositions(demiCoup),
      ...fiche(x.fiche),
    ];
  }

  /** Un coup de l'adversaire. D'abord ce que la personne pouvait en faire. Ce que l'autre avait de mieux reste fermé : ce n'est pas un conseil pour elle. */
  function carteAdverse(titre: HTMLElement): Node[] {
    const n = demiCoup;
    const a = analyse!.coups[n - 1];
    const x = expliquerCoup(n);
    const reponse = a.niveau ? analyse!.positions[n].suite[0] : undefined;
    const suivant = partie.coups[n];
    const avant = fenDe(n - 1);
    const prefere = a.estLeMeilleur ? undefined : lireSuite(avant, analyse!.positions[n - 1].suite.slice(0, 1))[0];
    const chancesDuJoueurSuivi = vue === options.vue ? t.passent('tu', texteChances(100 - a.avant), texteChances(100 - a.apres)) : t.passent('lui', texteChances(a.avant), texteChances(a.apres));
    const garder = (...e: (Node | false | null | undefined | '')[]) => e.filter((y): y is Node => !!y);
    const remplir = () => garder(
      h('p', {}, t.prefere, ...coupEnMots(prefere!, 'bon'), '. ', (a.niveau && x.gain) || (direEffet(avant, prefere!.uci) ?? '')),
      ...(a.niveau ? [] : suiteDuCorrect(n)),
      h('div', { class: 'actions' }, bouton(t.voirPrefere, () => voirSuite('bonne'))),
      propositions(n),
      h('p', { class: 'aide' }, t.sesChances),
    );
    const mieux = prefere && a.note !== 'force' ? (h('details', { class: 'coller fiche a-la-place' }, h('summary', {}, t.alaPlace)) as HTMLDetailsElement) : null;
    // Les autres coups se calculent seulement si la personne ouvre le bloc.
    mieux?.addEventListener('toggle', () => mieux.open && mieux.childElementCount === 1 && mieux.append(...remplir()));
    return garder(
      h('div', { class: 'titre-coup' }, titre, a.niveau ? marqueNiveau(a.niveau, true) : marqueNote(a.note, true), a.niveau && repere),
      h('p', { class: 'a-lui' }, t.sonCoup(!!reponse)),
      a.niveau && h('p', {}, x.consequence),
      reponse && suivant && h('p', {}, suivant.uci === reponse ? t.tuLasJoue : t.tuAsJoue(san(suivant.san))),
      a.niveau && !a.mat && h('p', { class: 'aide' }, chancesDuJoueurSuivi),
      reponse && h('div', { class: 'actions' }, bouton(t.voirTaReponse, () => voirSuite('mauvaise'))),
      mieux,
    );
  }

  let attente = 0;
  /** Les bons coups qu'on pouvait jouer ici. Calculés seulement pour le coup qu'on regarde, pour ménager le téléphone. */
  function propositions(n: number): Node {
    clearTimeout(attente);
    const bloc = h('div', { class: 'propositions' }, h('h3', {}, t.bonsCoups));
    const montrer = (liste: Proposition[]) => {
      const fen = fenDe(n - 1);
      const lignes = liste.flatMap((p) => {
        const etapes = lireSuite(fen, p.suite);
        if (!etapes.length) return [];
        const voir = () => {
          suite = { genre: 'bonne', etapes, index: 1 };
          afficher();
          montrerCarte();
        };
        return [
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', class: 'ligne-proposition', onclick: voir },
              h('strong', {}, san(etapes[0].san)),
              h('span', {}, direCoup(etapes[0].san, etapes[0].prise), p.uci === partie.coups[n - 1].uci ? h('em', {}, t.coupJoue) : null),
              h('span', { class: 'part' }, texteChances(p.chances)),
            ),
          ),
        ];
      });
      bloc.replaceChildren(bloc.firstElementChild!, h('ul', {}, ...lignes), ...(lignes.length === 1 ? [h('p', { class: 'aide' }, t.seulBon)] : []));
    };
    const deja = options.proposer(n, true);
    if (deja) montrer(deja);
    else {
      bloc.append(h('p', { class: 'aide' }, t.compare));
      // Quand on avance vite, on ne calcule pas chaque coup qui passe.
      attente = setTimeout(() => {
        options.proposer(n).then((liste) => bloc.isConnected && montrer(liste), () => bloc.remove());
      }, 350);
    }
    return bloc;
  }

  /** Ce qui sépare un coup sans erreur du coup préféré. */
  function suiteDuCorrect(n: number): Node[] {
    const a = analyse!.coups[n - 1];
    const { couleur } = partie.coups[n - 1];
    const aide = (texte: string) => h('p', { class: 'aide' }, texte);
    if (a.note === 'bon') return [aide(t.minime)];
    const contre = (p: { evaluation: Evaluation }) => p.evaluation.type === 'mat' && p.evaluation.valeur > 0 === (couleur === 'black');
    if (contre(analyse!.positions[n - 1])) return [aide(t.matDejaForce(sujet(couleur)))];
    const x = expliquerCoup(n);
    if (contre(analyse!.positions[n])) return [h('p', {}, x.consequence), aide(t.dejaPerdue(sujet(couleur)))];
    const [avant, apres] = [texteChances(a.avant), texteChances(a.apres)];
    return [
      ...(x.perte ? [h('p', {}, x.consequence)] : []),
      aide(avant === apres ? t.dejaJouee(sujet(couleur), avant) : t.passent(sujet(couleur), avant, apres)),
    ];
  }

  /** Pour une partie perdue : les vrais points perdus, et le coup où elle a basculé. Rien de deviné, et on dit quand aucun coup n'est net. */
  function blocTournant(): Node[] {
    const { defaite } = options;
    if (!defaite || !options.cestToi || vue !== options.vue || !analyse) return [];
    const tournant = trouverTournant(partie, analyse, options.vue);
    const perdus = points ? points.avant - points.apres : 0;
    const texte: Node[] = [];
    if (tournant.genre === 'coup') {
      const { n, avant, apres } = tournant;
      texte.push(
        h('p', {}, t.basculeA, h('strong', {}, nomDuCoup(n)), t.chute(texteChances(avant), texteChances(apres))),
        ...(perdus ? [h('p', { class: 'aide' }, t.pasUnSeul)] : []),
        bouton(t.voirCeCoup, () => (aller(n), montrerCarte())),
      );
    } else texte.push(h('p', {}, tournant.genre === 'jamais' ? t.jamaisPerdant(texteChances(tournant.chances), defaite.raison) : t.aucunTournant));
    return [
      h(
        'section',
        { class: 'tournant' },
        h('h3', {}, perdus && tournant.genre === 'coup' ? t.coupDesPoints : perdus ? t.pointsPerdus(perdus) : t.coupTournant),
        ...(perdus && points ? [...(tournant.genre === 'coup' ? [h('p', { class: 'points-perdus' }, t.pointsPerdus(perdus))] : []), h('p', {}, t.passeDe(defaite.type, points.avant, points.apres))] : []),
        ...texte,
      ),
    ];
  }

  function carteBilan(): Node[] {
    if (!analyse) {
      return [h('h2', {}, t.depart), h('p', { class: 'aide' }, t.patience)];
    }
    const r = resumer(partie, analyse, vue);
    const lui = sujet(vue) === 'lui';
    const titre = h('h2', {}, lui ? t.sesErreursTitre : t.aRetenir);
    const siens = partie.coups.filter((c) => c.couleur === vue).length;
    if (!r.total) return [titre, ...blocTournant(), h('p', {}, t.sansErreur(siens))];
    const phrases = [t.total(r.total, siens)];
    if (r.moment) phrases.push(r.moment);
    if (r.occasions) phrases.push(lui ? t.sesOccasions(r.occasions) : t.occasions(r.occasions));
    const pires = r.pires.slice(0, 3);
    // Un conseil s'adresse à la personne. Les erreurs de l'adversaire n'en donnent pas.
    const conseil = lui ? null : conseiller(partie, analyse, vue);
    return [
      titre,
      ...blocTournant(),
      h('p', {}, phrases.join(' ')),
      ...(conseil ? [h('p', { class: 'conseil' }, h('strong', {}, t.conseil), conseil.texte), ...fiche(conseil.fiche)] : []),
      h('p', { class: 'aide' }, t.pires(pires.length)),
      h(
        'ul',
        { class: 'pires' },
        ...pires.map((n) => {
          const c = analyse!.coups[n - 1];
          const cout = c.mat === 'permis' ? t.matPermis : c.mat === 'manque' ? t.matManque : t.deA(texteChances(c.avant), texteChances(c.apres));
          return h('li', {}, h('button', { type: 'button', class: 'ligne-pire', onclick: () => (aller(n), montrerCarte()) }, h('strong', {}, nomDuCoup(n)), marqueNiveau(c.niveau!), h('span', {}, cout)));
        }),
      ),
      h('div', { class: 'actions' }, bouton(t.entrainer, () => chercher(erreurs()[0]))),
    ];
  }

  function dessinerCoups(): void {
    boutonsCoups.length = 0;
    const lignes: HTMLElement[] = [];
    let ligne: HTMLElement | null = null;
    partie.coups.forEach((c, i) => {
      if (c.couleur === 'white' || !ligne) {
        ligne = h('li', {}, h('span', { class: 'numero' }, `${c.numero}.`));
        if (c.couleur === 'black') ligne.append(h('span', { class: 'saute' }, '...'));
        lignes.push(ligne);
      }
      const niveau = analyse?.coups[i].niveau;
      const note = analyse?.coups[i].note;
      const b = h(
        'button',
        { type: 'button', class: `coup ${niveau ? `niveau-${niveau}` : ''}`, onclick: () => (aller(i + 1), montrerCarte()) },
        san(c.san),
        note ? marqueNote(note) : null,
      );
      boutonsCoups.push(b);
      ligne.append(b);
    });
    listeCoups.replaceChildren(...lignes);
  }

  function marquerCoupCourant(): void {
    boutonsCoups.forEach((b, i) => {
      if (i === demiCoup - 1) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    const courant = boutonsCoups[demiCoup - 1];
    if (!courant) {
      listeCoups.scrollTop = 0;
      return;
    }
    // Garde le coup visible dans la liste sans faire bouger la page.
    const haut = courant.getBoundingClientRect().top - listeCoups.getBoundingClientRect().top + listeCoups.scrollTop;
    if (haut < listeCoups.scrollTop || haut > listeCoups.scrollTop + listeCoups.clientHeight - 48) {
      listeCoups.scrollTop = haut - listeCoups.clientHeight / 2;
    }
  }

  function dessinerJoueurs(): void {
    const texte = (c: Couleur) => options.noms[c];
    for (const [el, c] of [[joueurHaut, autre(vue)], [joueurBas, vue]] as const) {
      el.replaceChildren(h('span', { class: `pastille ${c}` }), texte(c), h('span', { class: 'cache' }, `, ${T().camp(c)}`));
    }
  }

  function dessinerBilan(nouvelle = false): void {
    if (!analyse) return;
    const a = analyse;
    bilan.hidden = false;
    const camps = [options.vue, autre(options.vue)];
    const comptes = camps.map((c) => compterNotes(a, partie, c));
    const noms = options.cestToi ? [t.toi, t.lui] : camps.map((c) => (c === 'white' ? T().blancs : T().noirs));
    const lignes = (['meilleur', 'bon', 'correct', 'revoir', 'erreur', 'grosse', 'force'] as Note[]).filter((n) => n !== 'force' || comptes.some((c) => c.force));
    chiffres.replaceChildren(
      h(
        'table',
        { class: 'notes' },
        h('caption', { class: 'cache' }, t.tableau),
        h('thead', {}, h('tr', {}, h('td', {}), ...noms.map((n) => h('th', { scope: 'col' }, n)))),
        h(
          'tbody',
          {},
          ...lignes.map((n) =>
            h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'nom-note' }, marqueNote(n), T().notes[n][1])), ...comptes.map((c) => h('td', { class: c[n] ? '' : 'zero' }, String(c[n])))),
          ),
          h('tr', {}, h('th', { scope: 'row' }, t.lignePrecision), ...camps.map((c) => h('td', {}, a.precision[c] === null ? t.precisionVide : texteChances(a.precision[c])))),
        ),
      ),
    );
    graphique = creerGraphique(partie, a, vue, sujet(vue), aller, nouvelle);
    placeGraphique.replaceChildren(graphique.element);
  }

  function changerVue(c: Couleur): void {
    if (c === vue) return;
    vue = c;
    plateau.set({ orientation: vue });
    dessinerJoueurs();
    choix.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (vue === options.vue))));
    dessinerBilan();
    afficher();
  }

  function surTouche(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).matches?.('input, textarea, select')) return;
    const action = { ArrowLeft: () => pas(-1), ArrowRight: () => pas(1), Home: () => aller(0), End: () => aller(total) }[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  }

  // ---------- démarrage ----------
  const pinceau = (cle: string, color: string, lineWidth: number) => ({ key: cle, color, opacity: 0.9, lineWidth });
  const couleur = (nom: string) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
  plateau = Chessground(boite, {
    fen: partie.fenDepart,
    orientation: vue,
    viewOnly: false, // sinon le plateau ne branche jamais la souris ni le doigt
    coordinates: true,
    premovable: { enabled: false },
    movable: { free: false, showDests: true, events: { after: (orig, dest) => void essayer(orig, dest) } },
    animation: { enabled: mouvement, duration: 160 },
    drawable: { enabled: false, visible: true, brushes: { meilleur: pinceau('meilleur', couleur('--fleche'), 12), reponse: pinceau('reponse', couleur('--fleche-reponse'), 7) } as never },
  });
  document.addEventListener('keydown', surTouche);
  const taille = new ResizeObserver(() => {
    // Quand on quitte l'écran, la boîte tombe à zéro : les flèches n'auraient plus de place.
    if (boite.clientWidth) plateau.redrawAll();
  });
  taille.observe(boite);

  let depart = 0;
  let premieres = 0;
  const progres = h('progress', { max: total + 1, value: 0, 'aria-label': t.avancement });
  const texteProgres = h('span', {}, t.preparation);
  etat.replaceChildren(texteProgres, progres);
  /** Mesuré sur cet appareil pendant l'analyse. On attend quelques positions avant de donner un chiffre. */
  function tempsRestant(faites: number, sur: number): string {
    if (!depart) {
      depart = performance.now();
      premieres = faites;
    }
    if (faites - premieres < 6) return '';
    const secondes = (((performance.now() - depart) / (faites - premieres)) * (sur - faites)) / 1000;
    if (secondes < 5) return t.presqueFini;
    return secondes < 60 ? t.encoreSecondes(Math.ceil(secondes / 5) * 5) : t.encoreMinutes(Math.round(secondes / 60));
  }

  dessinerCoups();
  dessinerJoueurs();
  if (options.mat && options.place?.mat !== false) chercherMat(options.mat.n, options.mat.en);
  afficher();

  return {
    element,
    avancer(faites, sur) {
      progres.max = sur;
      progres.value = faites;
      texteProgres.textContent = t.enCours(Math.floor((faites / sur) * 100), tempsRestant(faites, sur));
    },
    terminer(a, nouvelle = false) {
      analyse = a;
      etat.hidden = true;
      dessinerCoups();
      dessinerBilan(nouvelle);
      afficher();
    },
    preciser(a) {
      const avant = analyse?.menaces;
      analyse = a;
      // On ne touche à la carte que si le coup affiché y gagne quelque chose.
      const m = a.menaces?.[demiCoup];
      if (!avant && !suite && !essai && (m?.contre || m?.pour || m?.fait)) afficherCarte();
    },
    montrerPoints(p) {
      points = p;
      if (analyse && demiCoup === 0 && !suite && !essai) afficherCarte();
    },
    place: () => ({ demiCoup, vue, mat: !!mat }),
    montrerCarte,
    echouer(message) {
      etat.replaceChildren(h('p', { role: 'alert' }, message), bouton(t.relancer, options.reessayer));
    },
    detruire() {
      clearTimeout(attente);
      document.removeEventListener('keydown', surTouche);
      taille.disconnect();
      plateau.destroy();
    },
  };
}
