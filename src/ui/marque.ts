// Marque de gravité du site : une, deux ou trois barres. La forme suffit, la couleur s'ajoute.
import { NIVEAUX, type Niveau } from '../lib/evaluation.ts';
import { h, svg } from './dom.ts';

export function marqueNiveau(niveau: Niveau, avecTexte = false): HTMLElement {
  const { nom, barres } = NIVEAUX[niveau];
  const dessin = svg(
    'svg',
    { viewBox: '0 0 14 14', class: 'barres', 'aria-hidden': 'true' },
    ...[0, 1, 2].map((i) =>
      svg('rect', { x: 1 + i * 4.5, y: 9 - i * 4, width: 3, height: 4 + i * 4, class: i < barres ? 'plein' : 'vide' }),
    ),
  );
  return h('span', { class: `niveau niveau-${niveau}` }, dessin, h('span', { class: avecTexte ? '' : 'cache' }, nom));
}
