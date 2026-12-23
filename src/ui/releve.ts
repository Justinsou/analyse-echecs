// La relève : la personne reprend la partie après le bon coup, et Stockfish joue pour l'autre, jusqu'au mat si elle veut.
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Couleur } from '../lib/evaluation.ts';
import type { Reponse } from '../lib/moteur.ts';
import { T } from '../textes/index.ts';
import { h } from './dom.ts';
import { cases, creerPlateau, saisie } from './plateau.ts';

export interface OptionsReleve {
  fenDepart: string;
  /** Tous les coups depuis `fenDepart`, jusqu'à la position où la personne reprend. */
  avant: string[];
  /** Coups joués depuis la reprise, quand l'écran est refait dans une autre langue. */
  joues: string[];
  moi: Couleur;
  /** Numéro du coup où elle reprend. */
  coup: number;
  evaluer: (coups: string[], trait: Couleur) => Promise<Pick<Reponse, 'evaluation' | 'suite'>>;
  revenir: () => void;
}

export interface Releve {
  element: HTMLElement;
  joues(): string[];
  detruire(): void;
}

/** Temps minimal avant la réponse de l'autre, pour qu'on ait le temps de voir son propre coup. */
const PAUSE = 600;

export function creerReleve(o: OptionsReleve): Releve {
  const t = T().releve;
  const san = T().notation;
  let joues = [...o.joues];
  let indice: 'calcul' | 'piece' | 'coup' | 'rate' | null = null;
  let meilleur = '';
  let panne = false;
  /** Change à chaque action : une réponse qui arrive trop tard est ignorée. */
  let tour = 0;
  const ecriture = { ouverte: false };

  const plateau = creerPlateau(o.moi, jouer);
  const titre = h('h2', { tabIndex: -1 });
  const ligne = h('p', { class: 'ligne-releve' });
  const aide = h('p', { class: 'aide-releve' });
  const annonce = h('p', { class: 'cache', 'aria-live': 'polite' });
  const principal = h('button', { type: 'button', class: 'bouton principal' });
  const annuler = h('button', { type: 'button', class: 'bouton', onclick: () => reculer() }, t.annuler);
  const recommencer = h('button', { type: 'button', class: 'bouton', onclick: () => reprendre() }, t.recommencer);
  const clavier = h('div');
  const element = h(
    'div',
    { class: 'releve' },
    h('div', { class: 'tete-h' }, h('button', { type: 'button', class: 'bouton retour-partie', onclick: o.revenir }, h('i', { class: 'chevron' }), T().revue.revenir), h('h1', { class: 'depuis' }, t.depuis(o.coup))),
    h('div', { class: 'scene' }, plateau.element, h('div', { class: 'dit' }, titre, ligne, aide, clavier, h('div', { class: 'actions-h' }, principal, h('div', { class: 'petites' }, annuler, recommencer)))),
    annonce,
  );

  /** La partie au complet, pour que la répétition et les 50 coups comptent juste. */
  function lire(): Chess {
    const jeu = new Chess(o.fenDepart);
    for (const u of [...o.avant, ...joues]) jeu.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return jeu;
  }
  const camp = o.moi === 'white' ? 'w' : 'b';
  const lui: Couleur = o.moi === 'white' ? 'black' : 'white';
  /** Vrai quand la personne a joué au moins un coup. L'autre commence quand la reprise tombe sur son tour. */
  const aJoue = (jeu: Chess) => jeu.history({ verbose: true }).slice(o.avant.length).some((c) => c.color === camp);

  function jouer(uci: string): void {
    tour++;
    joues.push(uci);
    indice = null;
    panne = false;
    rendre();
    suivre();
  }

  /** Fait répondre l'autre, si c'est à lui. */
  function suivre(): void {
    const jeu = lire();
    if (jeu.isGameOver() || jeu.turn() === camp) return;
    const ici = ++tour;
    const pause = new Promise((ok) => setTimeout(ok, PAUSE));
    Promise.all([o.evaluer([...o.avant, ...joues], lui), pause]).then(
      ([r]) => {
        if (ici !== tour) return;
        if (!r.suite[0]) throw new Error('Aucun coup.');
        joues.push(r.suite[0]);
        rendre();
      },
    ).catch(() => {
      if (ici !== tour) return;
      panne = true;
      rendre();
    });
  }

  function demanderIndice(): void {
    const ici = ++tour;
    indice = 'calcul';
    rendre();
    o.evaluer([...o.avant, ...joues], o.moi).then((r) => {
      if (ici !== tour) return;
      if (!r.suite[0]) throw new Error('Aucun coup.');
      meilleur = r.suite[0];
      indice = 'piece';
      rendre();
    }).catch(() => {
      if (ici !== tour) return;
      indice = 'rate';
      rendre();
    });
  }

  function reculer(): void {
    tour++;
    indice = null;
    panne = false;
    // On enlève la réponse de l'autre et le dernier coup de la personne.
    do joues.pop();
    while (joues.length && lire().turn() !== camp);
    rendre();
    suivre();
  }

  function reprendre(): void {
    tour++;
    joues = [];
    indice = null;
    panne = false;
    rendre();
    suivre();
  }

  function rendre(): void {
    const jeu = lire();
    const fini = jeu.isGameOver();
    const aMoi = jeu.turn() === camp;
    const histoire = jeu.history({ verbose: true });
    const dernier = histoire.at(-1);
    const depuis = histoire.slice(o.avant.length);
    const joue = aJoue(jeu);
    const fleches: DrawShape[] = [];
    let texte: string;
    let sous = '';
    let action: [string, (() => void) | null];

    if (fini) {
      texte = jeu.isCheckmate() ? (aMoi ? t.perdu : t.gagne) : t.nulle;
      if (!jeu.isCheckmate()) sous = t.raisonNulle[jeu.isStalemate() ? 'stalemate' : jeu.isInsufficientMaterial() ? 'insufficient' : jeu.isThreefoldRepetition() ? 'repetition' : '50move'];
      action = [t.recommencerDici, reprendre];
    } else if (!aMoi) {
      texte = depuis.length ? t.reflechit(san(dernier!.san)) : t.vaRepondre;
      if (panne) sous = t.pasRepondu;
      action = panne ? [t.reessayer, () => ((panne = false), rendre(), suivre())] : [t.indice, null];
    } else {
      texte = depuis.length ? t.repond(san(dernier!.san)) : t.tuJoues;
      if (!joue) sous = t.consigne;
      const bon = indice === 'piece' || indice === 'coup' ? new Chess(jeu.fen()).move({ from: meilleur.slice(0, 2), to: meilleur.slice(2, 4), promotion: meilleur[4] }) : null;
      if (indice === 'calcul') action = [t.calcule, null];
      else if (indice === 'rate') {
        sous = t.pasIndice;
        action = [t.reessayer, demanderIndice];
      } else if (indice === 'piece') {
        sous = t.regardePiece({ piece: bon!.piece, case: bon!.from });
        fleches.push({ orig: cases(meilleur)[0], brush: 'meilleur' });
        action = [t.voirMeilleur, () => ((indice = 'coup'), rendre())];
      } else if (indice === 'coup') {
        sous = t.meilleur(san(bon!.san));
        const [orig, dest] = cases(meilleur);
        fleches.push({ orig, dest, brush: 'meilleur' });
        action = [t.jouer, () => jouer(meilleur)];
      } else action = [t.indice, demanderIndice];
    }

    const avaitFocus = element.contains(document.activeElement);
    if (!joue && [annuler, recommencer].includes(document.activeElement as HTMLButtonElement)) titre.focus({ preventScroll: true });
    titre.textContent = texte;
    // Les huit derniers coups suffisent : la ligne ne pousse pas les boutons hors de l'écran.
    const derniers = depuis.slice(-8).map((c) => san(c.san)).join(' ');
    ligne.textContent = joue ? t.coups(`${depuis.length > 8 ? '... ' : ''}${derniers}`) : '';
    aide.textContent = sous;
    annonce.textContent = [texte, sous].filter(Boolean).join('. ');
    principal.textContent = action[0];
    // Pas `disabled` : le bouton garderait la place mais perdrait le focus à chaque réponse.
    principal.setAttribute('aria-disabled', String(!action[1]));
    principal.onclick = action[1];
    // Leur place est gardée : rien ne bouge quand ils apparaissent.
    for (const b of [annuler, recommencer]) b.style.visibility = joue ? '' : 'hidden';
    clavier.replaceChildren(...(aMoi && !fini ? [saisie(jeu.fen(), ecriture, (uci) => (jouer(uci), titre.focus({ preventScroll: true })))] : []));
    plateau.montrer({ fen: jeu.fen(), dernier: dernier && dernier.from + dernier.to, teinte: fini && jeu.isCheckmate() && !aMoi ? 'bon' : undefined, fleches, jouable: aMoi && !fini });
    // Un bouton qui disparaît ne doit pas laisser le clavier sans repère.
    if (avaitFocus && !element.contains(document.activeElement)) titre.focus({ preventScroll: true });
  }

  rendre();
  suivre();
  return {
    element,
    joues: () => joues,
    detruire() {
      tour++;
      plateau.detruire();
    },
  };
}
