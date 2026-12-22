import { describe, expect, it } from 'vitest';
import { chances, classer, noterSansErreur, precisions, texteEvaluation, type Evaluation } from '../src/lib/evaluation.ts';

const cp = (valeur: number): Evaluation => ({ type: 'cp', valeur });
const mat = (valeur: number): Evaluation => ({ type: 'mat', valeur });
/** Centipions qui donnent `p` % de chances aux Blancs. */
const pour = (p: number) => cp(Math.log(p / (100 - p)) / 0.00368208);

describe('chances de gagner', () => {
  it('valent 50 % à égalité et se complètent entre les deux joueurs', () => {
    expect(chances(cp(0))).toBe(50);
    expect(chances(cp(137)) + chances(cp(137), 'black')).toBeCloseTo(100);
  });
  it('traitent un mat comme dix pions', () => {
    expect(chances(mat(3))).toBe(chances(cp(1000)));
    expect(chances({ type: 'mate', gagnant: 'black' })).toBe(chances(cp(-1000)));
  });
});

describe('classement des coups', () => {
  it.each([
    [4.9, null],
    [5.1, 'revoir'],
    [9.9, 'revoir'],
    [10.1, 'erreur'],
    [14.9, 'erreur'],
    [15.1, 'grosse'],
  ])('une baisse de %s points donne %s', (baisse, attendu) => {
    expect(classer(pour(60), pour(60 - baisse), 'white')).toBe(attendu);
    expect(classer(pour(40), pour(40 + baisse), 'black')).toBe(attendu);
  });
  it('ne signale jamais un coup qui améliore la position', () => {
    expect(classer(cp(0), cp(300), 'white')).toBeNull();
    expect(classer(cp(0), cp(-300), 'black')).toBeNull();
  });
  it('signale un mat permis, sauf si la partie était déjà perdue', () => {
    expect(classer(cp(0), mat(-2), 'white')).toBe('grosse');
    expect(classer(cp(-800), mat(-2), 'white')).toBe('erreur');
    expect(classer(cp(-1200), mat(-2), 'white')).toBeNull();
    expect(classer(cp(0), mat(2), 'black')).toBe('grosse');
  });
  it('signale un mat manqué, moins fort si la position reste gagnante', () => {
    expect(classer(mat(2), cp(100), 'white')).toBe('grosse');
    expect(classer(mat(2), cp(800), 'white')).toBe('erreur');
    expect(classer(mat(2), cp(1200), 'white')).toBe('revoir');
  });
  it('ne dit pas « bon » d’un coup qui perd une pièce ou se fait mater dans une partie déjà jouée', () => {
    expect(noterSansErreur(cp(30), cp(20), 'white')).toBe('bon');
    expect(noterSansErreur(cp(-1058), cp(-1562), 'white')).toBe('correct');
    expect(noterSansErreur(mat(-3), mat(-1), 'white')).toBe('correct');
    expect(noterSansErreur(mat(3), mat(4), 'white')).toBe('bon');
  });
  it('accepte de mater plus lentement ou de donner mat', () => {
    expect(classer(mat(2), mat(5), 'white')).toBeNull();
    expect(classer(mat(1), { type: 'mate', gagnant: 'white' }, 'white')).toBeNull();
    expect(classer(mat(-3), mat(-1), 'white')).toBeNull();
  });
});

describe('précision', () => {
  it('donne 100 quand rien ne baisse', () => {
    const p = precisions([cp(20), cp(20), cp(20), cp(20)]);
    expect(p.white).toBeCloseTo(100);
    expect(p.black).toBeCloseTo(100);
  });
  it('baisse seulement pour le joueur fautif', () => {
    const p = precisions([cp(0), cp(0), cp(500), cp(500), cp(500)]);
    expect(p.white).toBeCloseTo(100);
    expect(p.black!).toBeLessThan(60);
  });
  it('respecte le joueur qui commence', () => {
    const p = precisions([cp(0), cp(500), cp(500)], 'black');
    expect(p.black!).toBeLessThan(60);
    expect(p.white).toBeCloseTo(100);
  });
  it('ne donne rien sans coup', () => expect(precisions([cp(0)])).toEqual({ white: null, black: null }));
});

it('écrit les évaluations en français', () => {
  expect([cp(140), cp(-30), cp(2), mat(-3), { type: 'mate', gagnant: 'white' } as Evaluation].map(texteEvaluation)).toEqual([
    '+1,4', '−0,3', '0,0', 'Mat en 3', 'Mat',
  ]);
});
