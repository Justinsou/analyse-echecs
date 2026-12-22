// Marques du site. Une erreur : une, deux ou trois barres. Un bon coup : un jeton de feutre plein, à moitié ou vide.
// La forme suffit, la couleur s'ajoute.
import { BARRES, type Niveau, type Note } from '../lib/evaluation.ts';
import { T } from '../textes/index.ts';
import { h, svg } from './dom.ts';

export function marqueNiveau(niveau: Niveau, avecTexte = false): HTMLElement {
  const barres = BARRES[niveau];
  const dessin = svg(
    'svg',
    { viewBox: '0 0 14 14', class: 'barres', 'aria-hidden': 'true' },
    ...[0, 1, 2].map((i) =>
      svg('rect', { x: 1 + i * 4.5, y: 9 - i * 4, width: 3, height: 4 + i * 4, class: i < barres ? 'plein' : 'vide' }),
    ),
  );
  return h('span', { class: `niveau niveau-${niveau}` }, dessin, h('span', { class: avecTexte ? '' : 'cache' }, T().niveaux[niveau]));
}

/** Marque de n'importe quelle note, bonne ou mauvaise. */
export function marqueNote(note: Note, avecTexte = false): HTMLElement {
  if (note === 'revoir' || note === 'erreur' || note === 'grosse') return marqueNiveau(note, avecTexte);
  const rond = svg('circle', { cx: 7, cy: 7, r: 5, class: 'rond' });
  const formes: Record<typeof note, SVGElement[]> = {
    meilleur: [svg('circle', { cx: 7, cy: 7, r: 6, class: 'plein' })],
    bon: [rond, svg('path', { d: 'M7 2a5 5 0 0 1 0 10z', class: 'plein' })],
    correct: [rond],
    force: [svg('rect', { x: 2, y: 5.8, width: 10, height: 2.4, class: 'plein' })],
  };
  const dessin = svg('svg', { viewBox: '0 0 14 14', class: 'barres', 'aria-hidden': 'true' }, ...formes[note]);
  return h('span', { class: `niveau note-${note}` }, dessin, h('span', { class: avecTexte ? '' : 'cache' }, T().notes[note][0]));
}
