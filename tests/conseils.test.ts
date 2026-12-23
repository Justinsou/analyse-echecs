import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Position } from '../src/lib/analyse.ts';
import { expliquer } from '../src/lib/explication.ts';
import { adresseExercices, LIENS } from '../src/lib/fiches.ts';
import { passerLeTour, phraseMenace } from '../src/lib/menaces.ts';
import { lirePgn } from '../src/lib/partie.ts';
import { chercherTheme } from '../src/lib/themes-lichess.ts';
import { choisirLangue } from '../src/textes/index.ts';

vi.setConfig({ testTimeout: 20_000 });
afterEach(() => choisirLangue('fr'));
const cp = (valeur: number, suite = ''): Position => ({ evaluation: { type: 'cp', valeur }, suite: suite ? suite.split(' ') : [] });

describe('trois tactiques reconnues dans une suite', () => {
  it('fourchette avec échec', () => {
    // Vraie partie : 14...Dc6 15. Ce7+ attaque le roi et la dame.
    const fen = 'rn3rk1/pppq2pp/3p1p2/n3pN2/P3P3/2P5/1PPQ1PPP/R1B2RK1 b - - 3 14';
    expect(chercherTheme(fen, 'd7c6 f5e7 g8f7 e7c6 b8c6'.split(' '), 'w')).toMatchObject({
      nom: 'fourchette',
      echec: true,
      index: 1,
      cibles: [{ piece: 'q', case: 'c6' }],
    });
  });
  it('échec à la découverte', () => {
    const fen = '2kr3r/ppp1n3/2n2q2/8/2BP4/P3PN1p/1P3PP1/R2QR1K1 w - - 0 18';
    expect(chercherTheme(fen, 'g1h2 h3g2 h2g2 f6f5'.split(' '), 'b')).toMatchObject({ nom: 'decouverte', cible: null, derriere: { piece: 'r', case: 'h8' } });
  });
  it('prise du défenseur', () => {
    const fen = 'r1bqk2r/pppp1ppp/2n1pn2/8/1bB1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';
    expect(chercherTheme(fen, 'a2a3 b4c3 d2c3 f6e4 d1e2'.split(' '), 'b')).toMatchObject({ nom: 'defenseur', prise: 'n', protegee: { piece: 'p', case: 'e4' } });
  });
  it('nomme la pièce vraiment attaquée quand une autre se cachait derrière', () => {
    // Vraie partie : 31. Tg4 Cb6 ouvre la ligne du fou c8 vers la tour g4, et pas vers le pion h3 caché derrière.
    const fen = 'r1b5/3n4/p2k4/4p3/p1p5/2P3RP/B1P1N3/2K2n2 w - - 1 31';
    expect(chercherTheme(fen, 'g3g4 d7b6 g4g1 c8h3 g1h1 h3g2 h1h6 d6c5'.split(' '), 'b')).toMatchObject({ nom: 'decouverte', cible: { piece: 'r', case: 'g4' } });
  });
  it('ne voit rien dans un échange simple', () => {
    expect(chercherTheme('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'f2f3 e7e5 d2d4 d5e4 d4e5 d8d1 e1d1'.split(' '), 'b')).toBeNull();
  });
});

describe('menaces', () => {
  it('passe le tour, sauf quand le roi est en échec', () => {
    const fen = lirePgn('1. e4 e5 2. Qh5').coups.at(-1)!.fen;
    expect(passerLeTour(fen, 'w')?.split(' ')[1]).toBe('w');
    expect(passerLeTour(lirePgn('1. e4 e5 2. Qh5 Nc6 3. Qxf7+').coups.at(-1)!.fen, 'w')).toBeNull();
  });
  it('nomme un mat, une prise et un gain, et se tait quand rien n’est gagné', () => {
    const berger = lirePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4').coups.at(-1)!.fen;
    expect(phraseMenace({ suite: ['h5f7'], mat: 1 }, berger, 'w')).toBe('menace de faire mat avec Dxf7#');
    const fen = 'r1b2rk1/1p1p2pp/2n1pp2/p1q5/8/3B1R2/P1P3PP/2NRQ2K b - - 3 23';
    expect(phraseMenace({ suite: ['f3g3'], mat: null }, fen, 'w')).toBeNull();
  });
  it('se tait sur un mat trop lointain pour aider', () => {
    const berger = lirePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4').coups.at(-1)!.fen;
    expect(phraseMenace({ suite: ['h5f7'], mat: 5 }, berger, 'w')).toMatch(/mat en 5 coups/);
    expect(phraseMenace({ suite: ['h5f7'], mat: 6 }, berger, 'w')).toBeNull();
  });
  it('remplace la phrase générale, dans les deux langues', () => {
    const demande = {
      fenAvant: lirePgn('1. e4 e5 2. Qh5').coups.at(-1)!.fen,
      uci: 'a7a6',
      couleur: 'black' as const,
      avant: cp(-20, 'b8c6 f1c4 g7g6'),
      apres: cp(150, 'f1c4 g7g6 h5f3'),
      qui: 'tu' as const,
      menaces: { contre: { suite: ['h5f7'], mat: 1 }, pour: null },
    };
    expect(expliquer(demande)).toMatchObject({ consequence: "Ton adversaire répond Fc4 et menace de faire mat avec Dxf7#.", fiche: 'matPermis' });
    choisirLangue('en');
    expect(expliquer(demande).consequence).toBe('Your opponent replies Bc4 and threatens checkmate with Qxf7#.');
    choisirLangue('fr');
    expect(expliquer({ ...demande, menaces: null }).consequence).not.toMatch(/menace/);
  });
});

describe('fiches', () => {
  it('chaque fiche mène à une page de Lichess, et à une lecture dans la bonne langue', () => {
    for (const id of Object.keys(LIENS) as (keyof typeof LIENS)[]) {
      expect(adresseExercices(id)).toMatch(/^https:\/\/lichess\.org\/training\/[a-zA-Z0-9]+$/);
      // En français, on n'a pas trouvé de bonne page pour chaque sujet. Le lien doit alors manquer, pas mener ailleurs.
      expect(LIENS[id].lecture.en?.adresse).toMatch(/^https:\/\/en\.wiki/);
      expect(LIENS[id].lecture.fr?.adresse ?? 'https://fr.wiki').toMatch(/^https:\/\/fr\.wiki/);
    }
  });
});
