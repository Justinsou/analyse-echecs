// Une partie, racontée une erreur à la fois : l'erreur, l'exercice dedans, puis les habitudes à garder et les coups manqués à rejouer.
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Analyse } from '../lib/analyse.ts';
import { chances, classer, type Couleur, type Evaluation } from '../lib/evaluation.ts';
import { direCoup, direEffet, expliquerCoupDe } from '../lib/explication.ts';
import { choisir, habitudes, type Choix } from '../lib/histoire.ts';
import { lireSuite } from '../lib/partie.ts';
import { T, type Sujet } from '../textes/index.ts';
import { h } from './dom.ts';
import { cases, creerPlateau, miniPlateau, saisie, type Pose } from './plateau.ts';
import { creerReleve, type Releve } from './releve.ts';
import type { OptionsRevue, Revue } from './revue.ts';

type Ecran = 'erreur' | 'question' | 'calcul' | 'rate' | 'reponse' | 'fin';

interface Essai {
  uci: string;
  evaluation?: Evaluation;
  /** Réponse la plus forte de l'autre. */
  reponse?: string;
}

/** Tout ce qu'il faut pour refaire l'écran au même endroit. */
export interface PlaceHistoire {
  vue: Couleur;
  ecran: Ecran;
  /** Rang de l'erreur affichée. */
  i: number;
  essai: Essai | null;
  /** Demi-coups dont la personne a trouvé un bon coup elle-même. */
  trouves: number[];
  /** Les coups manqués qu'elle rejoue, et où elle en est. */
  file: number[] | null;
  rang: number;
  /** Coups joués depuis la reprise, quand elle continue la partie. */
  releve: string[] | null;
}

export type OptionsHistoire = Omit<OptionsRevue, 'place' | 'mat' | 'proposer' | 'defaite' | 'versHistoire'> & {
  place?: PlaceHistoire;
  toutVoir: () => void;
};

export type Histoire = Omit<Revue, 'place' | 'montrerPoints' | 'montrerCarte'> & { place(): PlaceHistoire };

const autre = (c: Couleur): Couleur => (c === 'white' ? 'black' : 'white');
const PAUSE_ERREUR = 600;
const PAUSE_REPONSE = 1000;

export function ecranHistoire(options: OptionsHistoire): Histoire {
  const { partie } = options;
  // L'écran est refait au complet quand la langue change : on peut garder les textes.
  const t = T().histoire;
  const tr = T().revue;
  const san = T().notation;
  const pour100 = T().pour100;
  const mouvement = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const p: PlaceHistoire = options.place ? structuredClone(options.place) : { vue: options.vue, ecran: 'erreur', i: 0, essai: null, trouves: [], file: null, rang: 0, releve: null };
  let analyse: Analyse | null = null;
  let choix: Choix = { erreurs: [], niveau: null, coupe: false, autres: 0 };
  let releve: Releve | null = null;
  let attente = 0;
  /** Change à chaque écran : un calcul qui arrive trop tard est ignoré. */
  let tour = 0;
  const ecriture = { ouverte: false };

  let plateau = creerPlateau(p.vue, (uci) => void essayer(uci));
  const cote = h('div', { class: 'cote-plateau' }, plateau.element);
  const h1 = h('h1', {}, t.recherche);
  const sous = h('p', { class: 'sous-titre' });
  const dit = h('div', { class: 'dit' });
  const etapes = h('ol', { class: 'etapes', 'aria-label': t.etapes });
  const bande = h('ol', { class: 'bande', 'aria-label': t.etapes });
  const annonce = h('p', { class: 'cache', 'aria-live': 'polite' });
  const pages = [
    h(
      'div',
      { class: 'tete-h' },
      h('button', { type: 'button', class: 'bouton retour-h', onclick: options.retour.action }, h('i', { class: 'chevron' }), h('span', {}, options.retour.texte)),
      h('div', { class: 'titres' }, h1, sous),
      h('button', { type: 'button', class: 'bouton tout-voir', title: t.toutVoirAide, onclick: options.toutVoir }, t.toutVoir),
    ),
    etapes,
    h('div', { class: 'scene' }, cote, dit),
    bande,
    h(
      'p',
      { class: 'aide infos-partie' },
      `${options.titre}. ${options.detail}`,
      options.lien ? ' ' : null,
      options.lien ? h('a', { href: options.lien, target: '_blank', rel: 'noopener' }, tr.voirSurChessCom) : null,
    ),
    annonce,
  ];
  const element = h('div', { class: 'histoire' }, ...pages);

  const fenDe = (n: number) => (n ? partie.coups[n - 1].fen : partie.fenDepart);
  const qui = (): Sujet => (options.cestToi ? 'tu' : p.vue);
  const demiCoup = () => choix.erreurs[p.i];
  const bouton = (texte: string, action: () => void, classe = '') => h('button', { type: 'button', class: `bouton ${classe}`, onclick: action }, texte);
  const actions = (...b: Node[]) => h('div', { class: 'actions-h' }, ...b);
  const expliquer = (n: number) => expliquerCoupDe(partie, analyse!, n, qui());
  /** Le titre dit déjà ce que l'erreur coûte : on ne le répète pas en dessous. */
  const constat = (n: number) => expliquer(n).court || expliquer(n).consequence;
  const titreErreur = (n: number) => t.titreErreur(partie.coups[n - 1].numero, expliquer(n).motif, qui());

  // ---------- déplacements ----------
  function aller(changements: Partial<PlaceHistoire>): void {
    tour++;
    Object.assign(p, { essai: null }, changements);
    afficher(true);
  }
  function versErreur(i: number): void {
    aller({ ecran: 'erreur', i, file: null });
  }
  /** Après une erreur ou un exercice : la suivante, ou la fin. */
  function continuer(): void {
    if (p.file) {
      const rang = p.rang + 1;
      return rang < p.file.length ? aller({ ecran: 'question', rang, i: choix.erreurs.indexOf(p.file[rang]) }) : aller({ ecran: 'fin', file: null });
    }
    if (p.i + 1 < choix.erreurs.length) versErreur(p.i + 1);
    else aller({ ecran: 'fin' });
  }
  const derniere = () => (p.file ? p.rang + 1 >= p.file.length : p.i + 1 >= choix.erreurs.length);

  async function essayer(uci: string): Promise<void> {
    if (!analyse || (p.ecran !== 'question' && p.ecran !== 'calcul')) return;
    const n = demiCoup();
    const { couleur, uci: joue } = partie.coups[n - 1];
    const position = analyse.positions[n - 1];
    const bon = (e: Essai) => aller({ ecran: 'reponse', essai: e, trouves: [...new Set([...p.trouves, n])] });
    if (uci === position.suite[0]) return bon({ uci });
    if (uci === joue) return aller({ ecran: 'rate', essai: { uci, reponse: analyse.positions[n].suite[0] } });
    aller({ ecran: 'calcul', essai: { uci } });
    const ici = tour;
    try {
      const e = await options.evaluer([...partie.coups.slice(0, n - 1).map((c) => c.uci), uci], autre(couleur));
      if (ici !== tour) return;
      const essai = { uci, evaluation: e.evaluation, reponse: e.suite[0] };
      if (classer(position.evaluation, e.evaluation, couleur)) aller({ ecran: 'rate', essai });
      else bon(essai);
    } catch {
      if (ici !== tour) return;
      aller({ ecran: 'question' });
      dire(t.pasVerifie(san(lireSuite(fenDe(n - 1), [uci])[0].san)));
    }
  }
  /** Remplace la consigne de l'exercice, sans changer d'écran. */
  function dire(texte: string): void {
    dit.querySelector('p')!.textContent = texte;
    annonce.textContent = texte;
  }

  // ---------- la relève ----------
  /** La position d'où la personne peut continuer, après le bon coup et la réponse de l'autre. Null quand la partie est finie. */
  function reprise(): string[] | null {
    const n = demiCoup();
    const { suite } = analyse!.positions[n - 1];
    const bon = p.essai ? p.essai.uci : suite[0];
    if (!bon) return null;
    const reponse = bon === suite[0] ? suite[1] : p.essai?.reponse;
    const avant = [...partie.coups.slice(0, n - 1).map((c) => c.uci), bon, ...(reponse ? [reponse] : [])];
    const jeu = new Chess(partie.fenDepart);
    for (const u of avant) jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return jeu.isGameOver() ? null : avant;
  }
  function ouvrirReleve(joues: string[]): void {
    const avant = reprise();
    if (!avant) return;
    tour++;
    clearTimeout(attente);
    releve = creerReleve({
      fenDepart: partie.fenDepart, avant, joues,
      moi: p.vue, coup: partie.coups[demiCoup() - 1].numero, evaluer: options.evaluer,
      revenir: () => {
        releve!.detruire();
        releve = null;
        element.replaceChildren(...pages);
        afficher(true);
      },
    });
    element.replaceChildren(releve.element);
    versLeHaut();
    releve.element.querySelector('h2')!.focus({ preventScroll: true });
  }

  // ---------- affichage ----------
  /** Au téléphone, l'écran commence toujours en haut : le plateau et la réponse se voient ensemble. */
  function versLeHaut(): void {
    const titre = (element.querySelector('.dit h2') ?? element).getBoundingClientRect();
    const boite = element.querySelector('.cadre-plateau')!.getBoundingClientRect();
    if (boite.top >= 0 && titre.top >= 0 && titre.bottom <= innerHeight && boite.top < innerHeight / 2) return;
    scrollTo({ top: scrollY + element.getBoundingClientRect().top, behavior: 'instant' });
  }

  function afficher(suivre = false): void {
    clearTimeout(attente);
    // Le bouton pressé va disparaître : au clavier et au lecteur d'écran, on repart du nouveau titre.
    const focus = suivre && element.contains(document.activeElement);
    dessinerTete();
    element.dataset.ecran = p.ecran;
    dit.className = `dit ${p.ecran === 'reponse' ? 'oui' : p.ecran === 'rate' ? 'non' : ''}`;
    const contenu = !choix.erreurs.length ? carteSansErreur() : { erreur: carteErreur, question: carteQuestion, calcul: carteQuestion, rate: carteRate, reponse: carteReponse, fin: carteFin }[p.ecran]();
    dit.replaceChildren(...contenu);
    const titre = dit.querySelector('h2')!;
    titre.tabIndex = -1;
    if (!suivre) return;
    annonce.textContent = [...dit.querySelectorAll(':scope > h2, :scope > p')].map((e) => e.textContent).join(' ');
    if (focus || document.activeElement === document.body) titre.focus({ preventScroll: true });
    versLeHaut();
  }

  function dessinerTete(): void {
    const { erreurs, niveau, coupe } = choix;
    h1.textContent = p.file ? t.manque(p.rang + 1, p.file.length) : niveau ? t.titre(niveau, erreurs.length, qui(), coupe) : t.aucune;
    if (options.cestToi) sous.textContent = t.tuAs(p.vue);
    else sous.replaceChildren(h('button', { type: 'button', class: 'lien-retour', onclick: changerCote }, t.voirCote(autre(p.vue))));
    const ici = p.ecran === 'fin' ? -1 : p.i;
    const courant = (i: number) => (i === ici ? 'step' : undefined);
    etapes.replaceChildren(
      ...erreurs.map((n, i) => h('li', {}, h('button', { type: 'button', class: ici < 0 || i < ici ? 'vue' : '', 'aria-label': `${tr.rang(i + 1, erreurs.length)}. ${titreErreur(n)}`, 'aria-current': courant(i), onclick: () => versErreur(i) }))),
    );
    bande.replaceChildren(
      ...erreurs.map((n, i) => {
        const c = partie.coups[n - 1];
        return h('li', {}, h('button', { type: 'button', 'aria-current': courant(i), onclick: () => versErreur(i) }, miniPlateau(c.fen, p.vue, c.uci), h('span', {}, titreErreur(n))));
      }),
    );
    etapes.hidden = bande.hidden = !erreurs.length;
  }

  function changerCote(): void {
    p.vue = autre(p.vue);
    plateau.detruire();
    plateau = creerPlateau(p.vue, (uci) => void essayer(uci));
    cote.replaceChildren(plateau.element);
    if (analyse) choix = choisir(partie, analyse, p.vue);
    aller({ ecran: 'erreur', i: 0, trouves: [], file: null });
    sous.querySelector('button')?.focus({ preventScroll: true });
  }

  /** Montre une position, puis la suivante après une pause. Sans mouvement, on va tout de suite à la dernière. */
  function enchainer(avant: Pose, apres: Pose, pause: number): void {
    if (!mouvement) return plateau.montrer(apres);
    plateau.montrer(avant);
    attente = window.setTimeout(() => plateau.montrer(apres), pause);
  }
  const fleche = (uci: string | undefined, brush: 'meilleur' | 'reponse'): DrawShape[] => {
    if (!uci) return [];
    const [orig, dest] = cases(uci);
    return [{ orig, dest, brush }];
  };

  function ligneChances(n: number): Node[] {
    const { avant, apres, mat } = analyse!.coups[n - 1];
    if (mat || Math.round(avant) <= Math.round(apres)) return [];
    const [debut, milieu, fin] = t.chances(qui());
    return [h('p', { class: 'chances' }, debut, h('strong', {}, pour100(avant)), milieu, h('strong', { class: 'basse' }, pour100(apres)), fin)];
  }

  function carteErreur(): Node[] {
    const n = demiCoup();
    const coup = partie.coups[n - 1];
    enchainer(
      { fen: fenDe(n - 1), dernier: partie.coups[n - 2]?.uci },
      { fen: coup.fen, dernier: coup.uci, teinte: analyse!.coups[n - 1].niveau!, fleches: fleche(analyse!.positions[n].suite[0], 'reponse') },
      PAUSE_ERREUR,
    );
    return [
      h('h2', {}, titreErreur(n)),
      h('p', {}, constat(n)),
      ...ligneChances(n),
      actions(bouton(t.essayer(qui()), () => aller({ ecran: 'question' }), 'principal'), bouton(derniere() ? t.aLaFin : t.suivante, continuer)),
    ];
  }

  function carteQuestion(): Node[] {
    const n = demiCoup();
    const coup = partie.coups[n - 1];
    const calcul = p.ecran === 'calcul' ? lireSuite(fenDe(n - 1), [p.essai!.uci])[0] : null;
    plateau.montrer(calcul ? { fen: calcul.fen, dernier: calcul.uci } : { fen: fenDe(n - 1), dernier: partie.coups[n - 2]?.uci, jouable: true });
    return [
      h('h2', {}, t.aToi(coup.numero, qui())),
      h('p', {}, calcul ? t.regarde(san(calcul.san)) : t.consigne(san(coup.san), qui())),
      ...(calcul ? [] : [saisie(fenDe(n - 1), ecriture, (uci) => void essayer(uci))]),
      actions(bouton(tr.voirReponse, () => aller({ ecran: 'reponse' })), bouton(t.passer, continuer)),
    ];
  }

  function carteRate(): Node[] {
    const n = demiCoup();
    const { uci, reponse } = p.essai!;
    const etape = lireSuite(fenDe(n - 1), [uci])[0];
    const suite = reponse ? lireSuite(etape.fen, [reponse])[0] : null;
    plateau.montrer({ fen: etape.fen, dernier: uci, teinte: 'grosse', fleches: fleche(suite?.uci, 'reponse') });
    return [
      h('h2', {}, t.pas(san(etape.san))),
      h('p', {}, [uci === partie.coups[n - 1].uci ? t.memeCoup : t.coute, suite && t.repondrait(san(suite.san), qui())].filter(Boolean).join(' ')),
      actions(bouton(t.essayerEncore, () => aller({ ecran: 'question' }), 'principal'), bouton(tr.voirReponse, () => aller({ ecran: 'reponse' }))),
    ];
  }

  function carteReponse(): Node[] {
    const n = demiCoup();
    const avant = fenDe(n - 1);
    const { suite } = analyse!.positions[n - 1];
    const { avant: chancesAvant, apres, mat } = analyse!.coups[n - 1];
    const x = expliquer(n);
    const uci = p.essai?.uci ?? suite[0];
    const leMeilleur = uci === suite[0];
    const [bon, reponse] = lireSuite(avant, [uci, ...(leMeilleur ? suite.slice(1, 2) : p.essai!.reponse ? [p.essai!.reponse] : [])]);
    const coup = san(bon.san);
    const mots = direCoup(bon.san, bon.prise);
    const texte = [
      `${mots[0].toUpperCase()}${mots.slice(1)}.`,
      !(leMeilleur && x.gain) && direEffet(avant, uci),
      leMeilleur ? x.gain : t.leMeilleur(san(lireSuite(avant, suite.slice(0, 1))[0].san)),
    ];
    const gardees = leMeilleur ? chancesAvant : chances(p.essai!.evaluation!, partie.coups[n - 1].couleur);
    if (!mat && Math.round(gardees) > Math.round(apres)) texte.push(t.garde(qui(), pour100(gardees), pour100(apres)));
    if (reponse) texte.push(t.repond(san(reponse.san), qui()));
    const pose: Pose = { fen: bon.fen, dernier: bon.uci, teinte: 'bon' };
    if (reponse) enchainer(pose, { fen: reponse.fen, dernier: reponse.uci }, PAUSE_REPONSE);
    else plateau.montrer(pose);
    return [
      h('h2', {}, !p.essai ? t.leBonCoup(coup) : leMeilleur ? tr.oui(coup) : tr.ouiAussi(coup)),
      h('p', {}, texte.filter(Boolean).join(' ')),
      actions(bouton(derniere() ? t.aLaFin : t.suivante, continuer, 'principal'), ...(reprise() ? [bouton(t.continuerPartie, () => ouvrirReleve([]))] : [])),
    ];
  }

  function carteFin(): Node[] {
    const { erreurs, autres } = choix;
    const derniers = partie.coups.at(-1)!;
    plateau.montrer({ fen: derniers.fen, dernier: derniers.uci });
    // Une habitude s'adresse à la personne. Quand on ne suit personne, il n'y en a pas.
    const liste = options.cestToi ? habitudes(partie, analyse!, erreurs) : [];
    const trouves = erreurs.filter((n) => p.trouves.includes(n));
    const manques = erreurs.filter((n) => !p.trouves.includes(n));
    const rejouer = () => aller({ ecran: 'question', file: manques, rang: 0, i: erreurs.indexOf(manques[0]) });
    return [
      h('h2', {}, liste.length ? t.prochaine : t.fini),
      ...liste.map(({ id, coups }) => h('p', { class: 'habitude' }, h('strong', {}, t.habitudes[id][0]), ` ${t.habitudes[id][1]} ${t.auxCoups(coups)}`)),
      h('p', { class: 'aide' }, [t.score(trouves.length, erreurs.length), autres && t.autres(autres)].filter(Boolean).join(' ')),
      actions(manques.length ? bouton(t.rejouer(manques.length), rejouer, 'principal') : bouton(t.revoir(erreurs.length), () => versErreur(0), 'principal')),
    ];
  }

  function carteSansErreur(): Node[] {
    const dernier = partie.coups.at(-1)!;
    plateau.montrer({ fen: dernier.fen, dernier: dernier.uci });
    const siens = partie.coups.filter((c) => c.couleur === p.vue).length;
    return [h('h2', {}, t.sansErreur), h('p', {}, tr.sansErreur(siens)), actions(bouton(t.toutVoir, options.toutVoir, 'principal'))];
  }

  // ---------- pendant l'analyse ----------
  const progres = h('progress', { max: partie.coups.length + 1, value: 0, 'aria-label': tr.avancement });
  const texteProgres = h('p', { class: 'aide' }, tr.preparation);
  function carteAttente(): void {
    const dernier = partie.coups.at(-1)!;
    plateau.montrer({ fen: dernier.fen, dernier: dernier.uci });
    if (options.cestToi) sous.textContent = t.tuAs(p.vue);
    etapes.hidden = bande.hidden = true;
    dit.replaceChildren(h('h2', {}, t.attente), progres, texteProgres, h('p', {}, t.attenteTexte));
  }

  function surTouche(e: KeyboardEvent): void {
    // Les flèches passent d'une erreur à l'autre. Pendant un exercice, elles ne font rien : la réponse ne s'échappe pas.
    if (releve || !choix.erreurs.length || !['erreur', 'fin'].includes(p.ecran) || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).matches?.('input, textarea, select')) return;
    const action = { ArrowRight: () => p.ecran === 'erreur' && continuer(), ArrowLeft: () => (p.ecran === 'fin' ? versErreur(choix.erreurs.length - 1) : p.i > 0 && versErreur(p.i - 1)) }[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  }
  document.addEventListener('keydown', surTouche);
  carteAttente();

  return {
    element,
    avancer(faites, sur) {
      progres.max = sur;
      progres.value = faites;
      texteProgres.textContent = tr.enCours(Math.floor((faites / sur) * 100), '');
    },
    terminer(a, nouvelle = false) {
      analyse = a;
      choix = choisir(partie, a, p.vue);
      // Un calcul en cours ne survit pas au changement de langue : on revient à la question.
      if (p.ecran === 'calcul') Object.assign(p, { ecran: 'question', essai: null });
      const joues = p.releve;
      p.releve = null;
      afficher(nouvelle);
      if (joues) ouvrirReleve(joues);
    },
    preciser(a) {
      analyse = a;
      if (releve || p.ecran !== 'erreur' || !choix.erreurs.length) return;
      const texte = dit.querySelector('p')!;
      const mieux = constat(demiCoup());
      if (texte.textContent !== mieux) texte.textContent = mieux;
    },
    echouer(message) {
      dit.replaceChildren(h('h2', {}, t.echec), h('p', { role: 'alert' }, message), actions(bouton(tr.relancer, options.reessayer, 'principal')));
    },
    place: () => ({ ...p, releve: releve ? [...releve.joues()] : null }),
    detruire() {
      tour++;
      clearTimeout(attente);
      document.removeEventListener('keydown', surTouche);
      releve?.detruire();
      plateau.detruire();
    },
  };
}
