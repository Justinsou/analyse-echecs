import { describe, expect, it } from 'vitest';
import { EXEMPLES } from '../src/exemples.ts';
import { ErreurPgn, finSurEchiquier, lireCoupEcrit, lirePgn, lireSuite } from '../src/lib/partie.ts';
import { fr } from '../src/textes/fr.ts';
import { DECEMBRE } from './fixtures.ts';

describe('lecture du PGN', () => {
  it.each(EXEMPLES)('$id se rejoue légalement jusqu’au mat', (e) => {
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
  expect(['Nf3', 'Qxd7+', 'Rad1', 'Bb5', 'Kf1', 'e8=Q#', 'exd8=N', 'O-O', 'bxc3'].map(fr.notation)).toEqual([
    'Cf3', 'Dxd7+', 'Tad1', 'Fb5', 'Rf1', 'e8=D#', 'exd8=C', 'O-O', 'bxc3',
  ]);
});

it('rejoue une suite UCI et s’arrête au premier coup illégal', () => {
  const depart = lirePgn('1. e4 e5').fenDepart;
  expect(lireSuite(depart, ['e2e4', 'c7c5', 'e4e6', 'a7a6']).map((e) => e.san)).toEqual(['e4', 'c5']);
});

describe('coup écrit au clavier', () => {
  const fen = lirePgn('1. e4 e5 2. Bc4 Bc5 3. Nf3 Nf6').coups.at(-1)!.fen;
  it.each([
    ['Cxe5', 'f3e5'],
    ['cxe5', 'f3e5'],
    ['Nxe5', 'f3e5'],
    ['f3e5', 'f3e5'],
    ['F3-E5', 'f3e5'],
    ['O-O', 'e1g1'],
    ['0-0', 'e1g1'],
    ['d4', 'd2d4'],
    ['Fxf7+', 'c4f7'],
    ['bonjour', null],
    ['e8', null],
    ['', null],
  ])('%s', (texte, uci) => expect(lireCoupEcrit(fen, texte)).toBe(uci));
});

describe('partie collée', () => {
  const erreur = (pgn: string) => {
    try {
      lirePgn(pgn);
    } catch (e) {
      const { raison, detail } = e as ErreurPgn;
      return [raison, detail].filter(Boolean).join(' ');
    }
    return null;
  };
  it('lit une partie notée en français', () => {
    const p = lirePgn('[White "Rémi"]\n[Result "1-0"]\n\n1. e4 e5 2. Cf3 Cc6 3. Fb5 {Cf3 ?} a6 1-0');
    expect(p.coups.map((c) => c.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(p.blancs).toBe('Rémi');
  });
  it('dit ce qui ne va pas', () => {
    expect(erreur('https://www.chess.com/game/live/1')).toBe('lien');
    expect(erreur('[Variant "Chess960"]\n[Result "1-0"]\n\n1. e4 e5 1-0')).toBe('variante Chess960');
    expect(erreur('[Result "1-0"]\n\n1. e4 1-0\n\n[Result "0-1"]\n\n1. d4 0-1')).toBe('plusieurs');
    expect(erreur('salut')).toBe('illisible');
    expect(erreur('[Variant "Standard"]\n[Result "1-0"]\n\n1. e4 e5 1-0')).toBeNull();
  });
});
