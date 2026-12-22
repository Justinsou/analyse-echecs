import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { compter, type Analyse, type CoupAnalyse } from '../lib/analyse.ts';
import { chances, NIVEAUX, texteEvaluation, type Couleur, type Niveau } from '../lib/evaluation.ts';
import { lireSuite, sanFrancais, type EtapeSuite, type PartieLue } from '../lib/partie.ts';
import { creerGraphique, type Graphique } from './graphique.ts';
import { h, pluriel, texteChances } from './dom.ts';
import { marqueNiveau } from './marque.ts';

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
  let suite: { etapes: EtapeSuite[]; index: number } | null = null;
  let graphique: Graphique | null = null;
  let plateau: Api;

  // ---------- plateau ----------
  const boite = h('div', { class: 'boite-plateau' });
  const barre = h('div', { class: 'barre-eval', 'aria-hidden': 'true' }, h('div', { class: 'part-blancs' }), h('span', { class: 'valeur' }));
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
  const suivante = bouton('Erreur suivante', () => allerErreur(1), 'principal');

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
      h('div', { class: 'plateau-et-barre' }, barre, h('div', { class: 'cadre-plateau' }, boite)),
      joueurBas,
      h('div', { class: 'navigation' }, debut, avant, apres, fin),
      annonce,
    ),
    h('div', { class: 'colonne-coup' }, etat, h('div', { class: 'boutons-erreurs' }, precedente, suivante), carte, placeGraphique),
    h('div', { class: 'colonne-details' }, bilan, h('h2', {}, 'Tous les coups'), listeCoups),
  );

  // ---------- déplacements ----------
  function aller(n: number): void {
    suite = null;
    demiCoup = Math.max(0, Math.min(total, n));
    afficher();
  }
  function pas(sens: 1 | -1): void {
    if (suite) {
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
    if (cible) aller(cible);
  }
  function voirSuite(): void {
    if (!analyse || demiCoup === 0) return;
    const fenAvant = demiCoup === 1 ? partie.fenDepart : partie.coups[demiCoup - 2].fen;
    suite = { etapes: lireSuite(fenAvant, analyse.positions[demiCoup - 1].suite), index: 1 };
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
        fleches.push({ orig, dest, brush: 'meilleur' });
      }
    } else if (analyse && coup && analyse.coups[demiCoup - 1].niveau) {
      const meilleur = analyse.positions[demiCoup - 1].suite[0];
      if (meilleur) {
        const [orig, dest] = cases(meilleur);
        fleches.push({ orig, dest, brush: 'meilleur' });
      }
    }

    plateau.set({
      fen,
      lastMove: dernier ? cases(dernier) : undefined,
      check: echec,
      turnColor: fen.split(' ')[1] === 'w' ? 'white' : 'black',
      drawable: { autoShapes: fleches },
    });
    const niveau = !suite && analyse && coup ? analyse.coups[demiCoup - 1].niveau : null;
    boite.dataset.niveau = niveau ?? '';

    const enDebut = suite ? suite.index === 0 : demiCoup === 0;
    const enFin = suite ? suite.index >= suite.etapes.length : demiCoup === total;
    debut.disabled = !suite && demiCoup === 0;
    fin.disabled = !suite && demiCoup === total;
    avant.disabled = enDebut;
    apres.disabled = enFin;

    const liste = erreurs();
    precedente.disabled = !liste.some((n) => n < demiCoup);
    suivante.disabled = !liste.some((n) => n > demiCoup);

    afficherBarre();
    afficherCarte();
    graphique?.placer(demiCoup);
    marquerCoupCourant();
  }

  function afficherBarre(): void {
    barre.classList.toggle('attente', !analyse || !!suite);
    if (!analyse) return;
    const e = analyse.positions[demiCoup].evaluation;
    const blancs = chances(e);
    barre.classList.toggle('noirs-en-bas', vue === 'black');
    (barre.firstElementChild as HTMLElement).style.setProperty('--part', `${blancs}%`);
    const valeur = barre.lastElementChild as HTMLElement;
    valeur.textContent = e.type === 'mat' ? `M${Math.abs(e.valeur)}` : texteEvaluation(e).replace('Mat', '#');
    valeur.classList.toggle('sur-blanc', blancs >= 50);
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

  function explication(couleur: Couleur, a: CoupAnalyse): string {
    if (a.mat === 'permis') return "Ce coup laisse l'adversaire forcer le mat.";
    if (a.mat === 'manque') return 'Ce coup laisse passer un mat forcé.';
    return `${chancesDe(couleur)} passent de ${texteChances(a.avant)} à ${texteChances(a.apres)}.`;
  }

  function afficherCarte(): void {
    if (suite) {
      const premier = suite.etapes[0];
      carte.replaceChildren(
        h('h2', {}, `Avec ${sanFrancais(premier.san)}`),
        h('p', { class: 'suite' }, ...suite.etapes.map((e, i) => h('span', { class: i === suite!.index - 1 ? 'ici' : '' }, `${sanFrancais(e.san)} `))),
        h('p', { class: 'aide' }, 'Suite proposée par Stockfish. Avance pour la voir coup par coup.'),
        bouton('Revenir à la partie', () => aller(demiCoup)),
      );
      return;
    }
    if (demiCoup === 0) {
      carte.replaceChildren(
        h('h2', {}, 'Position de départ'),
        h('p', { class: 'aide' }, analyse ? texteBilan() : 'Tu peux déjà rejouer la partie pendant que ça calcule.'),
      );
      return;
    }
    const coup = partie.coups[demiCoup - 1];
    const enfants: Node[] = [h('h2', {}, nomDuCoup(demiCoup))];
    if (analyse) {
      const a = analyse.coups[demiCoup - 1];
      if (a.niveau) {
        const etapes = lireSuite(fenDe(demiCoup - 1), analyse.positions[demiCoup - 1].suite.slice(0, 1));
        enfants.push(
          marqueNiveau(a.niveau, true),
          h('p', {}, explication(coup.couleur, a)),
        );
        if (etapes[0]) {
          enfants.push(
            h('p', { class: 'meilleur' }, 'Il fallait jouer ', h('strong', {}, sanFrancais(etapes[0].san)), '.'),
            bouton('Voir la meilleure suite', voirSuite),
          );
        }
      } else {
        const texte = coup.san.endsWith('#') ? 'Échec et mat.' : a.estLeMeilleur ? 'Le meilleur coup selon Stockfish.' : 'Rien à signaler.';
        enfants.push(h('p', { class: 'aide' }, texte));
      }
    }
    carte.replaceChildren(...enfants);
    annonce.textContent = carte.textContent;
  }

  function texteBilan(): string {
    const n = erreurs().length;
    if (!n) return 'Aucune erreur à revoir pour ce joueur.';
    return `${pluriel(n, 'coup')} à regarder. Commence par « Erreur suivante ».`;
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
      const b = h(
        'button',
        { type: 'button', class: `coup ${niveau ? `niveau-${niveau}` : ''}`, onclick: () => aller(i + 1) },
        sanFrancais(c.san),
        niveau ? marqueNiveau(niveau) : null,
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
    const haut = courant.offsetTop - listeCoups.offsetTop;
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
    const compte = compter(a, partie, vue);
    const p = a.precision[vue];
    bilan.hidden = false;
    chiffres.replaceChildren(
      h(
        'dl',
        { class: 'comptes-bilan' },
        ...(['grosse', 'erreur', 'revoir'] as Niveau[]).map((n) =>
          h('div', {}, h('dt', {}, marqueNiveau(n), compte[n] === 1 ? NIVEAUX[n].nom : NIVEAUX[n].pluriel), h('dd', {}, String(compte[n]))),
        ),
        h('div', {}, h('dt', {}, 'Précision'), h('dd', {}, p === null ? 'Aucune' : texteChances(p))),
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
  const pinceau = (cle: string, color: string) => ({ key: cle, color, opacity: 0.9, lineWidth: 12 });
  const couleurFleche = getComputedStyle(document.documentElement).getPropertyValue('--fleche').trim() || '#1c6e8c';
  plateau = Chessground(boite, {
    fen: partie.fenDepart,
    orientation: vue,
    viewOnly: true,
    coordinates: true,
    animation: { enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 160 },
    drawable: { enabled: false, visible: true, brushes: { meilleur: pinceau('meilleur', couleurFleche) } as never },
  });
  document.addEventListener('keydown', surTouche);
  const taille = new ResizeObserver(() => plateau.redrawAll());
  taille.observe(boite);

  const progres = h('progress', { max: total + 1, value: 0, 'aria-label': "Avancement de l'analyse" });
  const texteProgres = h('span', {}, "Préparation de l'analyse");
  etat.replaceChildren(texteProgres, progres);
  dessinerCoups();
  dessinerJoueurs();
  afficher();

  return {
    element,
    avancer(faites, sur) {
      progres.max = sur;
      progres.value = faites;
      texteProgres.textContent = `Analyse en cours, ${faites} positions sur ${sur}`;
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
