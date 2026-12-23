// Un plateau de Chessground prêt à servir, avec le choix de la pièce quand un pion arrive au bout.
import { Chessground } from 'chessground';
import type { DrawShape } from 'chessground/draw';
import type { Dests, Key } from 'chessground/types';
import { Chess, type PieceSymbol } from 'chess.js';
import type { Couleur, Niveau } from '../lib/evaluation.ts';
import { lireCoupEcrit } from '../lib/partie.ts';
import { T } from '../textes/index.ts';
import { h } from './dom.ts';

export interface Pose {
  fen: string;
  /** Coup à souligner, en UCI. */
  dernier?: string;
  /** Couleur de ce coup. Sans couleur : le jaune du dernier coup. */
  teinte?: Niveau | 'bon';
  fleches?: DrawShape[];
  jouable?: boolean;
}

export interface Plateau {
  element: HTMLElement;
  montrer(pose: Pose): void;
  detruire(): void;
}

const RANGS = 'kqrbnp';
export const cases = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];
export const auTrait = (fen: string): Couleur => (fen.split(' ')[1] === 'w' ? 'white' : 'black');

export function coupsPossibles(fen: string): Dests {
  const possibles: Dests = new Map();
  for (const c of new Chess(fen).moves({ verbose: true })) possibles.set(c.from, [...(possibles.get(c.from) ?? []), c.to]);
  return possibles;
}

/** La position en mots, pour les lecteurs d'écran. */
export function decrire(fen: string): string {
  const toutes = new Chess(fen, { skipValidation: true }).board().flat().filter((p) => p !== null);
  const [blancs, noirs] = (['w', 'b'] as const).map((c) =>
    toutes.filter((p) => p.color === c).sort((a, b) => RANGS.indexOf(a.type) - RANGS.indexOf(b.type)).map((p): [typeof p.type, string] => [p.type, p.square]),
  );
  return T().revue.pieces(blancs, noirs);
}

export function pinceaux(): never {
  const couleur = (nom: string) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
  const pinceau = (key: string, nom: string, lineWidth: number) => ({ key, color: couleur(nom), opacity: 0.9, lineWidth });
  return { meilleur: pinceau('meilleur', '--fleche', 12), reponse: pinceau('reponse', '--fleche-reponse', 7) } as never;
}

/** Nombre de cases qui changent d'une position à l'autre. Un roque en change quatre. */
function ecart(a: string, b: string): number {
  const lire = (fen: string) => fen.split(' ')[0].replace(/\d/g, (n) => ' '.repeat(Number(n))).replaceAll('/', '');
  const [x, y] = [lire(a), lire(b)];
  return x.length === y.length ? [...x].filter((c, i) => c !== y[i]).length : 64;
}

export function creerPlateau(orientation: Couleur, jouer: (uci: string) => void): Plateau {
  const mouvement = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const boite = h('div', { class: 'boite-plateau' });
  const promotion = h('div', { class: 'promotion', role: 'group', 'aria-label': T().releve.promotion, hidden: true });
  const enMots = h('p', { class: 'cache' });
  const element = h('div', { class: 'cadre-bois' }, h('div', { class: 'cadre-plateau' }, boite, promotion), enMots);
  let pose: Pose = { fen: 'start' };
  let actif = true;

  const plateau = Chessground(boite, {
    orientation,
    viewOnly: false, // sinon le plateau ne branche jamais la souris ni le doigt
    coordinates: true,
    premovable: { enabled: false },
    movable: { free: false, showDests: true, events: { after: (de, vers) => surCoup(de, vers) } },
    animation: { enabled: mouvement, duration: 200 },
    drawable: { enabled: false, visible: true, brushes: pinceaux() },
  });
  const taille = new ResizeObserver(() => {
    if (boite.clientWidth) plateau.redrawAll();
  });
  taille.observe(boite);

  function surCoup(de: string, vers: string): void {
    if (new Chess(pose.fen).get(de as 'a1')?.type !== 'p' || !/[18]$/.test(vers)) return jouer(de + vers);
    const t = T().releve;
    const choix = (['q', 'n', 'r', 'b'] as const).map((p: Exclude<PieceSymbol, 'k' | 'p'>) =>
      h('button', { type: 'button', class: 'bouton', onclick: () => ((promotion.hidden = true), jouer(de + vers + p)) }, t.pieces[p]),
    );
    promotion.replaceChildren(
      h('p', {}, t.promotion),
      ...choix,
      h('button', { type: 'button', class: 'bouton annuler-promotion', onclick: () => montrer(pose) }, t.annuler),
    );
    promotion.hidden = false;
    choix[0].focus({ preventScroll: true });
  }

  function montrer(p: Pose): void {
    // Les pièces glissent d'un coup au suivant. Sur un grand saut, elles bougeraient toutes à la fois.
    plateau.set({ animation: { enabled: mouvement && ecart(pose.fen, p.fen) <= 5 } });
    pose = p;
    promotion.hidden = true;
    const trait = auTrait(p.fen);
    enMots.textContent = decrire(p.fen);
    boite.dataset.niveau = p.teinte ?? '';
    plateau.set({
      fen: p.fen,
      lastMove: p.dernier ? cases(p.dernier) : undefined,
      check: new Chess(p.fen, { skipValidation: true }).isCheck(),
      turnColor: trait,
      drawable: { autoShapes: p.fleches ?? [] },
      viewOnly: !p.jouable,
      selected: undefined,
      movable: { color: p.jouable ? trait : undefined, dests: p.jouable ? coupsPossibles(p.fen) : new Map() },
    });
    element.classList.toggle('jouable', !!p.jouable);
    // Le plateau n'écoute les doigts que quand on peut jouer. Sinon il empêcherait de faire défiler la page.
    if (!!p.jouable !== actif) {
      actif = !!p.jouable;
      plateau.redrawAll();
    }
  }

  return {
    element,
    montrer,
    detruire() {
      taille.disconnect();
      plateau.destroy();
    },
  };
}

/** Un petit plateau sans aucune interaction, pour la bande du bas. */
export function miniPlateau(fen: string, orientation: Couleur, dernier: string): HTMLElement {
  const role = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
  const place = (s: string) => {
    const [x, y] = [s.charCodeAt(0) - 97, Number(s[1]) - 1];
    return `left:${(orientation === 'white' ? x : 7 - x) * 12.5}%;top:${(orientation === 'white' ? 7 - y : y) * 12.5}%`;
  };
  const jeu = new Chess(fen, { skipValidation: true });
  return h(
    'span',
    { class: 'mini cg-wrap', 'aria-hidden': 'true' },
    ...cases(dernier).map((s) => h('i', { style: place(s) })),
    ...jeu.board().flat().flatMap((p) => {
      if (!p) return [];
      const piece = document.createElement('piece');
      piece.className = `${role[p.type]} ${p.color === 'w' ? 'white' : 'black'}`;
      piece.setAttribute('style', place(p.square));
      return [piece];
    }),
  );
}

/** Pour jouer sans souris ni écran tactile : on écrit le coup. `ouverte` se garde d'un coup à l'autre. */
export function saisie(fen: string, etat: { ouverte: boolean }, jouer: (uci: string) => void): HTMLElement {
  const t = T().revue;
  const message = h('p', { class: 'erreur-champ', id: 'erreur-coup', role: 'alert' });
  const champ = h('input', { type: 'text', id: 'coup-ecrit', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxLength: 8, 'aria-describedby': 'erreur-coup' }) as HTMLInputElement;
  const formulaire = h(
    'form',
    {
      class: 'saisie-coup',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const uci = lireCoupEcrit(fen, champ.value);
        if (uci) return jouer(uci);
        message.textContent = champ.value.trim() ? t.coupInvalide : t.coupVide;
        champ.focus();
      },
    },
    h('label', { htmlFor: 'coup-ecrit' }, t.tonCoup),
    h('div', { class: 'rangee-champ' }, champ, h('button', { type: 'submit', class: 'bouton' }, t.verifier)),
    message,
  );
  const bloc = h('details', { class: 'coller ecrire-coup' }, h('summary', {}, t.ecrire), formulaire) as HTMLDetailsElement;
  bloc.open = etat.ouverte;
  bloc.addEventListener('toggle', () => (etat.ouverte = bloc.open));
  return bloc;
}
