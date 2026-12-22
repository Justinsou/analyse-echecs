import type { Analyse } from '../lib/analyse.ts';
import { chances, type Couleur } from '../lib/evaluation.ts';
import type { PartieLue } from '../lib/partie.ts';
import { T, type Sujet } from '../textes/index.ts';
import { h, svg } from './dom.ts';

export interface Graphique {
  element: HTMLElement;
  placer(demiCoup: number): void;
}

/** Courbe des chances de gagner. `dessiner` la trace une fois, à la fin d'une analyse. La couleur du joueur suivi est en bas, comme sur le plateau. */
export function creerGraphique(partie: PartieLue, analyse: Analyse, vue: Couleur, qui: Sujet, aller: (n: number) => void, dessiner = false): Graphique {
  const n = partie.coups.length;
  const x = (i: number) => (i / n) * 100;
  const y = (i: number) => 100 - chances(analyse.positions[i].evaluation, vue);
  const points = analyse.positions.map((_, i) => `${x(i).toFixed(2)},${y(i).toFixed(2)}`);

  const dessin = svg(
    'svg',
    { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('polygon', { points: `0,100 ${points.join(' ')} 100,100`, class: 'aire' }),
    svg('line', { x1: 0, x2: 100, y1: 50, y2: 50, class: 'milieu' }),
    svg('polyline', { points: points.join(' '), class: 'courbe' }),
  );
  const curseur = h('div', { class: 'curseur' });
  const point = h('div', { class: 'point' });
  const reperes = analyse.coups.flatMap((c, i) =>
    c.niveau && partie.coups[i].couleur === vue
      ? [h('span', { class: `repere niveau-${c.niveau}`, style: `left:${x(i + 1)}%;top:${y(i + 1)}%;--part-x:${x(i + 1) / 100}`, title: T().niveaux[c.niveau] })]
      : [],
  );
  const cadre = h('div', { class: `cadre-graphique ${dessiner ? 'dessin' : ''}` }, dessin, curseur, ...reperes, point);
  const viser = (e: PointerEvent) => {
    const r = cadre.getBoundingClientRect();
    aller(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))));
  };
  cadre.addEventListener('pointerdown', (e) => {
    cadre.setPointerCapture(e.pointerId);
    cadre.classList.add('glisse');
    viser(e);
  });
  cadre.addEventListener('pointermove', (e) => {
    if (cadre.hasPointerCapture(e.pointerId)) viser(e);
  });
  cadre.addEventListener('lostpointercapture', () => cadre.classList.remove('glisse'));

  return {
    element: h(
      'figure',
      { class: 'graphique' },
      h('figcaption', {}, T().revue.courbe(qui)),
      cadre,
    ),
    placer(d) {
      for (const el of [curseur, point]) {
        el.style.setProperty('--x', `${x(d)}%`);
        el.style.setProperty('--y', `${y(d)}%`);
      }
    },
  };
}
