import type { Analyse } from '../lib/analyse.ts';
import { chances, type Couleur, type Niveau } from '../lib/evaluation.ts';
import type { PartieLue } from '../lib/partie.ts';
import { T, type Sujet } from '../textes/index.ts';
import { h, svg } from './dom.ts';
import { marqueNote } from './marque.ts';

export interface Graphique {
  element: HTMLElement;
  placer(demiCoup: number): void;
}

/** Une forme par gravité : la couleur ne suffit pas à tout le monde. */
const FORMES: Record<Niveau, string> = { revoir: 'M8 3a5 5 0 1 0 0 10A5 5 0 1 0 8 3z', erreur: 'M8 1.5 14.5 8 8 14.5 1.5 8z', grosse: 'M8 1.5 15 14H1z' };
/** À moins de cette distance, en pixels, la souris s'accroche à l'erreur. */
const AIMANT = 9;

/** Courbe des chances de gagner. `dessiner` la trace une fois, à la fin d'une analyse. La couleur du joueur suivi est en bas, comme sur le plateau. */
export function creerGraphique(partie: PartieLue, analyse: Analyse, vue: Couleur, qui: Sujet, aller: (n: number) => void, dessiner = false): Graphique {
  const t = T();
  const n = partie.coups.length;
  const part = analyse.positions.map((p) => chances(p.evaluation, vue));
  const x = (i: number) => (i / n) * 100;
  const y = (i: number) => 100 - part[i];
  const points = part.map((_, i) => `${x(i).toFixed(2)},${y(i).toFixed(2)}`);
  const courbe = (classe: string) =>
    svg(
      'svg',
      { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true', class: classe },
      svg('polygon', { points: `0,100 ${points.join(' ')} 100,100`, class: 'aire' }),
      svg('polyline', { points: points.join(' '), class: 'courbe' }),
    );
  const nom = (i: number) => {
    if (!i) return t.revue.depart;
    const c = partie.coups[i - 1];
    return `${c.numero}${c.couleur === 'white' ? '.' : '...'} ${t.notation(c.san)}`;
  };

  /** Vrai si l'adversaire de la personne a joué ce coup. On le dit, parce que la courbe montre les coups des deux joueurs. */
  const estALui = (i: number) => i > 0 && ((qui === 'tu' && partie.coups[i - 1].couleur !== vue) || (qui === 'lui' && partie.coups[i - 1].couleur === vue));

  const curseur = h('div', { class: 'curseur' });
  const point = h('div', { class: 'point' });
  const visee = h('div', { class: 'visee' });
  const reperes = new Map<number, HTMLElement>();
  analyse.coups.forEach((c, i) => {
    if (!c.niveau || partie.coups[i].couleur !== vue) return;
    const forme = svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, svg('path', { d: FORMES[c.niveau] }));
    reperes.set(i + 1, h('span', { class: `repere niveau-${c.niveau}`, style: `left:${x(i + 1)}%;top:${y(i + 1)}%;--part-x:${x(i + 1) / 100}` }, forme));
  });
  const titre = t.revue.courbe(qui);
  const cadre = h(
    'div',
    {
      class: `cadre-graphique ${dessiner ? 'dessin' : ''}`,
      role: 'slider',
      tabIndex: 0,
      'aria-label': titre,
      'aria-valuemin': '0',
      'aria-valuemax': String(n),
    },
    // Le calque coupe ce qui glisse trop loin à droite. Sans lui, la page s'élargit sur un téléphone.
    h('div', { class: 'calque' }, h('div', { class: 'plan' }, h('div', { class: 'milieu' }), courbe('toute'), courbe('jouee'), curseur, visee, ...reperes.values(), point)),
  );
  const bulle = h('div', { class: 'bulle', 'aria-hidden': 'true', hidden: true });
  const zone = h('div', { class: 'zone-graphique' }, cadre, bulle);

  let ici = 0;
  let vise: number | null = null;
  /** Montre la bulle sur un coup, ou la range. */
  function viser(i: number | null): void {
    if (i === vise) return;
    if (vise !== null) reperes.get(vise)?.classList.remove('vise');
    vise = i;
    zone.classList.toggle('survol', i !== null);
    bulle.hidden = i === null;
    if (i === null) return;
    reperes.get(i)?.classList.add('vise');
    zone.style.setProperty('--vx', `${x(i)}%`);
    zone.style.setProperty('--vy', `${y(i)}%`);
    const ecart = i ? Math.round(part[i]) - Math.round(part[i - 1]) : 0;
    bulle.replaceChildren(
      h('span', { class: 'bulle-coup' }, i ? h('span', { class: `pastille ${partie.coups[i - 1].couleur}` }) : null, h('strong', {}, nom(i)), estALui(i) ? h('span', {}, t.revue.deLui) : null, i ? marqueNote(analyse.coups[i - 1].note, true) : null),
      h('span', { class: 'bulle-chances' }, h('strong', {}, t.pour100(part[i])), ecart ? h('span', {}, t.revue.ecart(ecart)) : null),
    );
    // La bulle suit le coup sans sortir du graphique.
    const [l, w] = [zone.clientWidth, bulle.offsetWidth];
    bulle.style.setProperty('--bx', `${Math.max(0, Math.min(l - w, (l * x(i)) / 100 - w / 2))}px`);
  }
  function sous(e: PointerEvent, aimant: boolean): number {
    const r = cadre.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (aimant) {
      const proche = [...reperes.keys()].map((i) => [i, Math.abs((x(i) / 100) * r.width - px)]).sort((a, b) => a[1] - b[1])[0];
      if (proche && proche[1] <= AIMANT) return proche[0];
    }
    return Math.max(0, Math.min(n, Math.round((px / r.width) * n)));
  }
  const auClavier = () => cadre.matches(':focus-visible');

  cadre.addEventListener('pointerdown', (e) => {
    cadre.setPointerCapture(e.pointerId);
    cadre.classList.add('glisse');
    const i = sous(e, true);
    viser(i);
    aller(i);
    point.classList.remove('pose');
    void point.offsetWidth; // relance l'onde
    point.classList.add('pose');
  });
  cadre.addEventListener('pointermove', (e) => {
    const tient = cadre.hasPointerCapture(e.pointerId);
    if (!tient && e.pointerType === 'touch') return;
    const i = sous(e, !tient);
    viser(i);
    if (tient && i !== ici) aller(i);
  });
  cadre.addEventListener('pointerleave', () => viser(auClavier() ? ici : null));
  cadre.addEventListener('lostpointercapture', (e) => {
    cadre.classList.remove('glisse');
    if (e.pointerType === 'touch') viser(null);
  });
  // Les flèches gauche et droite marchent déjà partout sur la page.
  cadre.addEventListener('keydown', (e) => {
    const pas = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!pas) return;
    e.preventDefault();
    aller(Math.max(0, Math.min(n, ici + pas)));
  });
  cadre.addEventListener('focus', () => auClavier() && viser(ici));
  cadre.addEventListener('blur', () => viser(null));

  return {
    element: h(
      'figure',
      { class: 'graphique' },
      h('figcaption', {}, titre),
      h('div', { class: 'echelle', 'aria-hidden': 'true' }, ...[100, 50, 0].map((p) => h('span', {}, t.pour100(p)))),
      zone,
    ),
    placer(d) {
      ici = d;
      zone.style.setProperty('--x', `${x(d)}%`);
      zone.style.setProperty('--y', `${y(d)}%`);
      zone.classList.toggle('au-debut', d === 0);
      cadre.setAttribute('aria-valuenow', String(d));
      const note = d ? `, ${t.notes[analyse.coups[d - 1].note][0]}` : '';
      cadre.setAttribute('aria-valuetext', `${nom(d)}${estALui(d) ? `, ${t.revue.deLui}` : ''}${note}, ${t.pour100(part[d])}`);
      if (auClavier()) viser(d);
    },
  };
}
