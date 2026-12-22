import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Dests, Key } from 'chessground/types';
import { Chess } from 'chess.js';
import { compterNotes, type Analyse } from '../lib/analyse.ts';
import { chances, classer, NOTES, type Couleur, type Evaluation, type Note } from '../lib/evaluation.ts';
import { conseiller, direCoup, direEffet, echangeEnCours, expliquer, resumer, type Explication } from '../lib/explication.ts';
import { lireCoupEcrit, lireSuite, sanFrancais, type EtapeSuite, type PartieLue } from '../lib/partie.ts';
import { creerGraphique, type Graphique } from './graphique.ts';
import { h, pluriel, texteChances } from './dom.ts';
import { marqueNiveau, marqueNote } from './marque.ts';

export interface OptionsRevue {
  partie: PartieLue;
  titre: string;
  detail: string;
  lien?: string;
  /** Joueur dont on montre les erreurs, au départ. */
  vue: Couleur;
  /** Vrai si `vue` est la personne qui utilise le site : on lui dit « tu ». */
  cestToi: boolean;
  retour: { texte: string; action: () => void };
  reessayer: () => void;
  /** Évalue la position obtenue après ces coups, pour juger un coup essayé à l'entraînement. */
  evaluer: (coups: string[], trait: Couleur) => Promise<Evaluation>;
}

/** Où en est la personne quand elle cherche le bon coup elle-même. */
interface Essai {
  statut: 'cherche' | 'calcule' | 'trouve' | 'bon' | 'rate' | 'reponse';
  /** Coup essayé. */
  etape?: EtapeSuite;
}

export interface Revue {
  element: HTMLElement;
  avancer(faites: number, total: number): void;
  /** `nouvelle` : l'analyse vient de finir sous les yeux de la personne. */
  terminer(analyse: Analyse, nouvelle?: boolean): void;
  echouer(message: string): void;
  detruire(): void;
}

const autre = (c: Couleur): Couleur => (c === 'white' ? 'black' : 'white');
const cases = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];
const NOMS: Record<Couleur, string> = { white: 'les Blancs', black: 'les Noirs' };

export function ecranRevue(options: OptionsRevue): Revue {
  const { partie } = options;
  const total = partie.coups.length;
  let vue = options.vue;
  let demiCoup = 0;
  let analyse: Analyse | null = null;
  let suite: { genre: 'bonne' | 'mauvaise'; etapes: EtapeSuite[]; index: number } | null = null;
  let essai: Essai | null = null;
  let enTrain = false;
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

  const bouton = (texte: string, action: () => void, classe = '') =>
    h('button', { type: 'button', class: `bouton ${classe}`, onclick: action }, texte);
  const debut = bouton('Début', () => aller(0));
  const avant = bouton('Reculer', () => pas(-1));
  const apres = bouton('Avancer', () => pas(1));
  const fin = bouton('Fin', () => aller(total));
  const precedente = bouton('Erreur précédente', () => allerErreur(-1));
  const suivante = bouton('Erreur suivante', () => continuer(), 'principal');
  // Au téléphone, ces trois boutons restent sous le pouce. Le plateau et l'explication restent à l'écran.
  const avantBas = bouton('Reculer', () => (pas(-1), montrerCarte()));
  const apresBas = bouton('Avancer', () => (pas(1), montrerCarte()));
  const suivanteBas = bouton('Erreur suivante', () => continuer(), 'principal');

  // ---------- panneau ----------
  const etat = h('div', { class: 'etat-analyse' });
  const choix = [options.vue, autre(options.vue)].map((c) =>
    h(
      'button',
      { type: 'button', 'aria-pressed': String(c === vue), onclick: () => changerVue(c) },
      h('span', { class: `pastille ${c}` }),
      options.cestToi ? (c === options.vue ? 'Mes erreurs' : 'Ses erreurs') : c === 'white' ? 'Blancs' : 'Noirs',
    ),
  );
  const chiffres = h('div');
  // La bascule reste en place quand on change de joueur, sinon sa pastille ne pourrait pas glisser.
  const bilan = h(
    'div',
    { class: 'bilan', hidden: true },
    h('div', { class: 'bascule', role: 'group', 'aria-label': 'Joueur suivi' }, ...choix),
    chiffres,
    h('p', { class: 'aide' }, 'La précision suit la formule publique de Lichess. Elle sera différente de celle de chess.com.'),
  );
  const placeGraphique = h('div');
  const carte = h('section', { class: 'carte-coup', 'aria-label': 'Le coup affiché' });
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
        options.lien ? h('a', { href: options.lien, target: '_blank', rel: 'noopener' }, 'Voir sur chess.com') : null,
      ),
    ),
    h(
      'div',
      { class: 'colonne-plateau' },
      joueurHaut,
      h('div', { class: 'plateau-et-barre' }, barre, h('div', { class: 'cadre-plateau' }, boite, jeton)),
      joueurBas,
      h('div', { class: 'navigation' }, debut, avant, apres, fin),
      annonce,
    ),
    h('div', { class: 'colonne-coup' }, h('div', { class: 'boutons-erreurs' }, precedente, suivante), etat, carte, placeGraphique),
    h('div', { class: 'colonne-details' }, bilan, h('h2', {}, 'Tous les coups'), listeCoups),
    h('div', { class: 'commandes-bas' }, avantBas, apresBas, suivanteBas),
  );

  // ---------- déplacements ----------
  function aller(n: number): void {
    suite = null;
    essai = null;
    enTrain = false;
    demiCoup = Math.max(0, Math.min(total, n));
    afficher();
  }
  function pas(sens: 1 | -1): void {
    if (essai) aller(sens === 1 ? demiCoup : demiCoup - 1);
    else if (suite) {
      suite.index = Math.max(0, Math.min(suite.etapes.length, suite.index + sens));
      afficher();
    } else aller(demiCoup + sens);
  }
  function erreurs(): number[] {
    if (!analyse) return [];
    return analyse.coups.flatMap((c, i) => (c.niveau && partie.coups[i].couleur === vue ? [i + 1] : []));
  }
  function allerErreur(sens: 1 | -1): void {
    const liste = erreurs();
    const cible = sens === 1 ? liste.find((n) => n > demiCoup) : liste.filter((n) => n < demiCoup).at(-1);
    if (!cible) return;
    if (enTrain) chercher(cible);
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
    if (!matchMedia('(max-width: 680px)').matches) return;
    const c = carte.getBoundingClientRect();
    const sousPlateau = element.querySelector('.colonne-plateau')!.getBoundingClientRect().bottom;
    const bas = element.querySelector('.commandes-bas')!.getBoundingClientRect().top;
    if (c.top >= sousPlateau && c.bottom <= bas) return;
    const tete = element.querySelector('.tete-revue')!.getBoundingClientRect().bottom;
    scrollTo({ top: scrollY + tete, behavior: 'instant' });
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
    enTrain = true;
    demiCoup = n;
    essai = { statut: 'cherche' };
    afficher();
    montrerCarte();
  }
  function coupsPossibles(fen: string): Dests {
    const possibles: Dests = new Map();
    for (const c of new Chess(fen).moves({ verbose: true })) possibles.set(c.from, [...(possibles.get(c.from) ?? []), c.to]);
    return possibles;
  }
  async function essayer(orig: string, dest: string): Promise<void> {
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
      afficher();
      const { couleur } = partie.coups[cible - 1];
      try {
        const e = await options.evaluer([...partie.coups.slice(0, cible - 1).map((c) => c.uci), uci], autre(couleur));
        if (essai !== enCours) return;
        essai = { statut: classer(position.evaluation, e, couleur) ? 'rate' : 'bon', etape };
      } catch {
        if (essai !== enCours) return;
        essai = { statut: 'cherche' };
      }
    }
    afficher();
  }

  // ---------- affichage ----------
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
        fleches.push({ orig, dest, brush: suite.genre === 'bonne' ? 'meilleur' : 'reponse' });
      }
    } else if (essai) {
      const pose = essai.etape && essai.statut !== 'rate' ? essai.etape : null;
      const precedent = partie.coups[demiCoup - 2];
      fen = pose?.fen ?? fenDe(demiCoup - 1);
      dernier = pose?.uci ?? precedent?.uci;
      echec = pose?.echec ?? precedent?.echec ?? false;
      if (essai.statut === 'reponse' || essai.statut === 'bon') {
        const [orig, dest] = cases(analyse!.positions[demiCoup - 1].suite[0]);
        fleches.push({ orig, dest, brush: 'meilleur' });
      }
    } else if (analyse && coup && !['meilleur', 'force'].includes(analyse.coups[demiCoup - 1].note)) {
      const reponse = analyse.positions[demiCoup].suite[0];
      if (reponse && analyse.coups[demiCoup - 1].niveau) {
        const [orig, dest] = cases(reponse);
        fleches.push({ orig, dest, brush: 'reponse' });
      }
      const meilleur = analyse.positions[demiCoup - 1].suite[0];
      if (meilleur) {
        const [orig, dest] = cases(meilleur);
        fleches.push({ orig, dest, brush: 'meilleur' });
      }
    }
    const aToi = essai?.statut === 'cherche' || essai?.statut === 'rate';

    // Les pièces glissent d'un coup au suivant. Sur un grand saut, elles bougeraient toutes à la fois.
    plateau.set({ animation: { enabled: mouvement && (!!suite || !!essai || Math.abs(demiCoup - affiche) <= 1) } });
    affiche = demiCoup;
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

    const enDebut = suite ? suite.index === 0 : demiCoup === 0;
    const enFin = suite ? suite.index >= suite.etapes.length : !essai && demiCoup === total;
    debut.disabled = !suite && demiCoup === 0;
    fin.disabled = !suite && !essai && demiCoup === total;
    avant.disabled = avantBas.disabled = enDebut;
    apres.disabled = apresBas.disabled = enFin;

    const liste = erreurs();
    precedente.disabled = !liste.some((n) => n < demiCoup);
    const reste = liste.some((n) => n > demiCoup);
    for (const b of [suivante, suivanteBas]) {
      b.disabled = !reste && (!analyse || demiCoup === 0);
      b.textContent = reste || demiCoup === 0 || !analyse ? (demiCoup === 0 && reste ? 'Première erreur' : 'Erreur suivante') : 'Revoir le bilan';
    }
    const rang = liste.indexOf(demiCoup) + 1;
    repere.replaceChildren(...(rang ? [h('span', { class: 'cache' }, 'Erreur '), `${rang} sur ${liste.length}`] : []));

    afficherBarre();
    afficherCarte();
    graphique?.placer(demiCoup);
    marquerCoupCourant();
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
    valeur.textContent = e.type === 'mate' ? 'Mat' : texteChances(siennes);
    valeur.classList.toggle('sur-reste', siennes < 12);
  }

  function nomDuCoup(n: number): string {
    const c = partie.coups[n - 1];
    return `${c.numero}${c.couleur === 'white' ? '.' : '...'} ${sanFrancais(c.san)}`;
  }

  /** « Tes chances » pour la personne, « Les chances des Noirs » pour l'autre joueur. */
  function chancesDe(couleur: Couleur): string {
    if (options.cestToi && couleur === options.vue) return 'Tes chances de gagner';
    return `Les chances de gagner ${couleur === 'white' ? 'des Blancs' : 'des Noirs'}`;
  }

  /** « Cd7 (le cavalier va en d7) » : la notation, puis les mots pour qui ne la lit pas. */
  function coupEnMots(e: EtapeSuite, classe: string): Node[] {
    return [h('strong', { class: classe }, sanFrancais(e.san)), document.createTextNode(` (${direCoup(e.san, e.prise)})`)];
  }

  function expliquerCoup(n: number): Explication {
    const c = partie.coups[n - 1];
    const a = analyse!;
    return expliquer({
      fenAvant: fenDe(n - 1),
      uci: c.uci,
      couleur: c.couleur,
      avant: a.positions[n - 1],
      apres: a.positions[n],
      tutoyer: options.cestToi && c.couleur === options.vue,
      echange: echangeEnCours(partie, n - 1, c.couleur === 'white' ? 'w' : 'b'),
    });
  }

  function afficherCarte(): void {
    if (suite) carte.replaceChildren(...carteSuite());
    else if (essai) carte.replaceChildren(...carteEssai());
    else if (demiCoup === 0) carte.replaceChildren(...carteBilan());
    else carte.replaceChildren(...carteCoup());
    if (demiCoup || suite) annonce.textContent = [...carte.querySelectorAll('h2, .niveau, p')].map((e) => e.textContent).join(', ');
  }

  function carteSuite(): Node[] {
    const { genre, etapes, index } = suite!;
    return [
      h('h2', {}, genre === 'bonne' ? `Avec ${sanFrancais(etapes[0].san)}` : `Après ${sanFrancais(etapes[0].san)}`),
      h('p', { class: 'suite' }, ...etapes.map((e, i) => h('span', { class: i === index - 1 ? 'ici' : '' }, `${sanFrancais(e.san)} `))),
      h('p', { class: 'aide' }, 'La suite calculée par Stockfish. Avance pour la voir coup par coup.'),
      bouton('Revenir à la partie', () => aller(demiCoup)),
    ];
  }

  function carteEssai(): Node[] {
    const { statut, etape } = essai!;
    const coup = partie.coups[demiCoup - 1];
    const x = expliquerCoup(demiCoup);
    const reponse = bouton('Voir la réponse', () => {
      essai = { statut: 'reponse' };
      afficher();
    });
    const arreter = bouton('Arrêter', () => aller(demiCoup));
    const bonCoup = lireSuite(fenDe(demiCoup - 1), analyse!.positions[demiCoup - 1].suite.slice(0, 1))[0];
    const gain = x.gain ? h('p', {}, x.gain) : null;
    const solution = bonCoup ? h('p', {}, 'Le coup de Stockfish est ', ...coupEnMots(bonCoup, 'bon'), '. ', direEffet(fenDe(demiCoup - 1), bonCoup.uci) ?? '') : null;
    const enTete = (t: string) => h('div', { class: 'titre-coup' }, h('h2', {}, t), repere);
    const garder = (...n: (Node | null)[]) => n.filter((e): e is Node => !!e);
    if (statut === 'trouve') return garder(enTete(`Oui, ${sanFrancais(etape!.san)}`), h('p', {}, `C'est le coup de Stockfish. ${direEffet(fenDe(demiCoup - 1), etape!.uci) ?? ''}`), gain, h('div', { class: 'actions' }, arreter));
    if (statut === 'bon') return garder(enTete(`Oui, ${sanFrancais(etape!.san)} est bon aussi`), solution, gain, h('div', { class: 'actions' }, arreter));
    if (statut === 'reponse') return garder(enTete('La réponse'), solution, gain, h('div', { class: 'actions' }, arreter));
    const memeCoup = etape?.uci === coup.uci;
    const qui = options.cestToi && coup.couleur === options.vue ? "C'est à toi de jouer" : `C'est aux ${coup.couleur === 'white' ? 'Blancs' : 'Noirs'} de jouer`;
    const titre = statut === 'calcule' ? `Vérification de ${sanFrancais(etape!.san)}` : statut === 'rate' ? `Pas ${sanFrancais(etape!.san)}` : qui;
    const texte =
      statut === 'calcule'
        ? 'Stockfish regarde ton coup.'
        : statut === 'rate'
          ? memeCoup
            ? "C'est le coup joué dans la partie. Cherche autre chose."
            : 'Ce coup coûte aussi des chances de gagner. Essaie encore.'
          : `Dans la partie, le coup était ${sanFrancais(coup.san)}. Trouve mieux sur le plateau.`;
    return [enTete(titre), h('p', {}, texte), h('div', { class: 'actions' }, reponse, arreter), ...(statut === 'calcule' ? [] : [saisieDuCoup()])];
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
            message.textContent = champ.value.trim() ? 'Ce coup ne se joue pas dans cette position.' : 'Écris un coup pour continuer.';
            champ.focus();
            return;
          }
          void essayer(uci.slice(0, 2), uci.slice(2, 4)).then(() => (carte.querySelector<HTMLElement>('#coup-ecrit') ?? carte.querySelector<HTMLElement>('.actions button'))?.focus());
        },
      },
      h('label', { htmlFor: 'coup-ecrit' }, 'Ton coup, par exemple Cf3 ou g1f3'),
      h('div', { class: 'rangee-champ' }, champ, h('button', { type: 'submit', class: 'bouton' }, 'Vérifier')),
      message,
    );
    const bloc = h('details', { class: 'coller ecrire-coup' }, h('summary', {}, 'Écrire le coup au clavier'), formulaire) as HTMLDetailsElement;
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
    if (!a.niveau) {
      const avant = fenDe(demiCoup - 1);
      const prefere = lireSuite(avant, analyse.positions[demiCoup - 1].suite.slice(0, 1))[0];
      const tete = h('div', { class: 'titre-coup' }, titre, marqueNote(a.note, true));
      const effet = direEffet(avant, coup.uci);
      if (a.note === 'force') return [tete, h('p', {}, "Aucun autre coup n'était permis.")];
      if (a.note === 'meilleur' || !prefere) return [tete, h('p', {}, a.estLeMeilleur ? 'Le coup choisi par Stockfish. ' : '', effet ?? '')];
      return [
        tete,
        h('p', {}, 'Stockfish préfère ', ...coupEnMots(prefere, 'bon'), '. ', direEffet(avant, prefere.uci) ?? ''),
        ...suiteDuCorrect(demiCoup),
        h('div', { class: 'actions' }, bouton('Voir le coup préféré', () => voirSuite('bonne'))),
      ];
    }
    const x = expliquerCoup(demiCoup);
    const bonCoup = lireSuite(fenDe(demiCoup - 1), analyse.positions[demiCoup - 1].suite.slice(0, 1))[0];
    const actions = h('div', { class: 'actions' });
    if (analyse.positions[demiCoup].suite.length) actions.append(bouton('Voir pourquoi', () => voirSuite('mauvaise')));
    if (bonCoup) actions.append(bouton('Voir le bon coup', () => voirSuite('bonne')));
    return [
      h('div', { class: 'titre-coup' }, titre, marqueNiveau(a.niveau, true), repere),
      ...(bonCoup ? [h('p', {}, 'Il fallait jouer ', ...coupEnMots(bonCoup, 'bon'), '. ', x.gain ?? direEffet(fenDe(demiCoup - 1), bonCoup.uci) ?? '')] : []),
      h('p', {}, x.consequence),
      ...(a.mat ? [] : [h('p', { class: 'aide' }, `${chancesDe(coup.couleur)} passent de ${texteChances(a.avant)} à ${texteChances(a.apres)}.`)]),
      actions,
    ];
  }

  /** Ce qui sépare un coup sans erreur du coup préféré. */
  function suiteDuCorrect(n: number): Node[] {
    const a = analyse!.coups[n - 1];
    const { couleur } = partie.coups[n - 1];
    const aide = (t: string) => h('p', { class: 'aide' }, t);
    if (a.note === 'bon') return [aide("L'écart entre les deux est minime.")];
    const contre = (p: { evaluation: Evaluation }) => p.evaluation.type === 'mat' && p.evaluation.valeur > 0 === (couleur === 'black');
    if (contre(analyse!.positions[n - 1])) return [aide("L'adversaire avait déjà un mat forcé. Ce coup ne change pas le résultat.")];
    const x = expliquerCoup(n);
    if (contre(analyse!.positions[n])) return [h('p', {}, x.consequence), aide('La partie était déjà perdue selon Stockfish.')];
    const [avant, apres] = [texteChances(a.avant), texteChances(a.apres)];
    return [
      ...(x.perte ? [h('p', {}, x.consequence)] : []),
      aide(avant === apres ? `La partie était déjà jouée. ${chancesDe(couleur)} restent à ${avant}.` : `${chancesDe(couleur)} passent de ${avant} à ${apres}.`),
    ];
  }

  function carteBilan(): Node[] {
    if (!analyse) {
      return [h('h2', {}, 'Position de départ'), h('p', { class: 'aide' }, 'Tu peux déjà rejouer la partie pendant que ça calcule.')];
    }
    const r = resumer(partie, analyse, vue);
    const titre = h('h2', {}, 'À retenir de cette partie');
    const siens = partie.coups.filter((c) => c.couleur === vue).length;
    if (!r.total) return [titre, h('p', {}, `Aucune erreur à revoir sur ${pluriel(siens, 'coup')}.`)];
    const phrases = [`${pluriel(r.total, 'erreur')} à revoir sur ${pluriel(siens, 'coup')}.`];
    if (r.moment) phrases.push(r.moment);
    if (r.occasions) {
      phrases.push(r.occasions === 1 ? "Une fois, l'erreur suit une erreur de l'autre joueur : une occasion ratée." : `${r.occasions} fois, l'erreur suit une erreur de l'autre joueur : des occasions ratées.`);
    }
    const pires = r.pires.slice(0, 3);
    const conseil = conseiller(partie, analyse, vue);
    return [
      titre,
      h('p', {}, phrases.join(' ')),
      ...(conseil ? [h('p', { class: 'conseil' }, h('strong', {}, 'Conseil. '), conseil)] : []),
      h('p', { class: 'aide' }, pires.length > 1 ? 'Les coups qui ont coûté le plus cher' : 'Le coup à revoir'),
      h(
        'ul',
        { class: 'pires' },
        ...pires.map((n) => {
          const c = analyse!.coups[n - 1];
          const cout = c.mat === 'permis' ? 'mat permis' : c.mat === 'manque' ? 'mat manqué' : `${texteChances(c.avant)} à ${texteChances(c.apres)}`;
          return h('li', {}, h('button', { type: 'button', class: 'ligne-pire', onclick: () => (aller(n), montrerCarte()) }, h('strong', {}, nomDuCoup(n)), marqueNiveau(c.niveau!), h('span', {}, cout)));
        }),
      ),
      h('div', { class: 'actions' }, bouton("M'entraîner sur ces erreurs", () => chercher(erreurs()[0]))),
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
        sanFrancais(c.san),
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
    const texte = (c: Couleur) => (c === 'white' ? partie.blancs : partie.noirs);
    for (const [el, c] of [[joueurHaut, autre(vue)], [joueurBas, vue]] as const) {
      el.replaceChildren(h('span', { class: `pastille ${c}` }), texte(c), h('span', { class: 'cache' }, `, ${NOMS[c]}`));
    }
  }

  function dessinerBilan(nouvelle = false): void {
    if (!analyse) return;
    const a = analyse;
    bilan.hidden = false;
    const camps = [options.vue, autre(options.vue)];
    const comptes = camps.map((c) => compterNotes(a, partie, c));
    const noms = options.cestToi ? ['Toi', "L'autre"] : camps.map((c) => (c === 'white' ? 'Blancs' : 'Noirs'));
    const lignes = (['meilleur', 'bon', 'correct', 'revoir', 'erreur', 'grosse', 'force'] as Note[]).filter((n) => n !== 'force' || comptes.some((c) => c.force));
    chiffres.replaceChildren(
      h(
        'table',
        { class: 'notes' },
        h('caption', { class: 'cache' }, 'Nombre de coups de chaque note, pour chaque joueur'),
        h('thead', {}, h('tr', {}, h('td', {}), ...noms.map((n) => h('th', { scope: 'col' }, n)))),
        h(
          'tbody',
          {},
          ...lignes.map((n) =>
            h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'nom-note' }, marqueNote(n), NOTES[n].pluriel)), ...comptes.map((c) => h('td', { class: c[n] ? '' : 'zero' }, String(c[n])))),
          ),
          h('tr', {}, h('th', { scope: 'row' }, 'Précision'), ...camps.map((c) => h('td', {}, a.precision[c] === null ? 'Aucune' : texteChances(a.precision[c])))),
        ),
      ),
    );
    graphique = creerGraphique(partie, a, vue, aller, nouvelle);
    graphique.element.querySelector('figcaption')!.textContent = `${chancesDe(vue)} pendant la partie`;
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
  const taille = new ResizeObserver(() => plateau.redrawAll());
  taille.observe(boite);

  let depart = 0;
  let premieres = 0;
  const progres = h('progress', { max: total + 1, value: 0, 'aria-label': "Avancement de l'analyse" });
  const texteProgres = h('span', {}, "Préparation de l'analyse");
  etat.replaceChildren(texteProgres, progres);
  /** Mesuré sur cet appareil pendant l'analyse. On attend quelques positions avant de donner un chiffre. */
  function tempsRestant(faites: number, sur: number): string {
    if (!depart) {
      depart = performance.now();
      premieres = faites;
    }
    if (faites - premieres < 6) return '';
    const secondes = (((performance.now() - depart) / (faites - premieres)) * (sur - faites)) / 1000;
    if (secondes < 5) return ', presque fini';
    return secondes < 60 ? `, encore environ ${Math.ceil(secondes / 5) * 5} secondes` : `, encore environ ${pluriel(Math.round(secondes / 60), 'minute')}`;
  }

  dessinerCoups();
  dessinerJoueurs();
  afficher();

  return {
    element,
    avancer(faites, sur) {
      progres.max = sur;
      progres.value = faites;
      texteProgres.textContent = `Analyse en cours, ${Math.floor((faites / sur) * 100)} %${tempsRestant(faites, sur)}`;
    },
    terminer(a, nouvelle = false) {
      analyse = a;
      etat.hidden = true;
      dessinerCoups();
      dessinerBilan(nouvelle);
      afficher();
    },
    echouer(message) {
      etat.replaceChildren(h('p', { role: 'alert' }, message), bouton('Relancer l’analyse', options.reessayer));
    },
    detruire() {
      document.removeEventListener('keydown', surTouche);
      taille.disconnect();
      plateau.destroy();
    },
  };
}
