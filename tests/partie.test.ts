import { describe, expect, it } from 'vitest';
import { EXEMPLES } from '../src/exemples.ts';
import { ErreurPgn, finSurEchiquier, lirePgn, lireSuite, sanFrancais } from '../src/lib/partie.ts';
import { DECEMBRE } from './fixtures.ts';

describe('lecture du PGN', () => {
  it.each(EXEMPLES)('$titre se rejoue légalement jusqu’au mat', (e) => {
    const p = lirePgn(e.pgn);
    expect(p.coups.at(-1)!.san).toMatch(/#$/);
    expect(finSurEchiquier(p.coups.at(-1)!.fen)).toBe('mat');
  });
  it('lit le format de chess.com avec les horloges', () => {
    const p = lirePgn(DECEMBRE.games[0].pgn);
    expect(p.coups).toHaveLength(33);
    expect([p.blancs, p.noirs, p.resultat]).toEqual(['Adversaire_A', 'Joueur-Test', '1-0']);
    expect(p.coups[1]).toMatchObject({ numero: 1, couleur: 'black', uci: 'e7e5' });
  });
  it('numérote bien une partie qui commence par les Noirs', () => {
    const p = lirePgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 12"]\n\n12... Kd7 13. e4 Kd6 *');
    expect(p.premierTrait).toBe('black');
    expect(p.coups.map((c) => c.numero)).toEqual([12, 13, 13]);
  });
  it('refuse un texte illisible ou sans coup', () => {
    expect(() => lirePgn('bonjour tout le monde')).toThrow(ErreurPgn);
    expect(() => lirePgn('1. e4 e5 2. Ke4')).toThrow(ErreurPgn);
    expect(() => lirePgn('[White "a"]\n\n*')).toThrow(ErreurPgn);
  });
});

it('écrit les coups avec les lettres françaises', () => {
  expect(['Nf3', 'Qxd7+', 'Rad1', 'Bb5', 'Kf1', 'e8=Q#', 'exd8=N', 'O-O', 'bxc3'].map(sanFrancais)).toEqual([
    'Cf3', 'Dxd7+', 'Tad1', 'Fb5', 'Rf1', 'e8=D#', 'exd8=C', 'O-O', 'bxc3',
  ]);
});

it('rejoue une suite UCI et s’arrête au premier coup illégal', () => {
  const depart = lirePgn('1. e4 e5').fenDepart;
  expect(lireSuite(depart, ['e2e4', 'c7c5', 'e4e6', 'a7a6']).map((e) => e.san)).toEqual(['e4', 'c5']);
});
