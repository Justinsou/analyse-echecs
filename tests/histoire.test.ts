import { afterEach, describe, expect, it } from 'vitest';
import { conclure, type Position } from '../src/lib/analyse.ts';
import { expliquerCoupDe } from '../src/lib/explication.ts';
import { choisir, habitudes, MAXIMUM } from '../src/lib/histoire.ts';
import { lirePgn } from '../src/lib/partie.ts';
import { choisirLangue, T } from '../src/textes/index.ts';

afterEach(() => choisirLangue('fr'));
const cp = (valeur: number, suite = ''): Position => ({ evaluation: { type: 'cp', valeur }, suite: suite ? suite.split(' ') : [] });
const analyser = (pgn: string, positions: Position[]) => {
  const partie = lirePgn(pgn);
  return { partie, analyse: conclure(partie, positions) };
};
/** 4. Cxe5 laisse Dg5 attaquer deux pièces. Avant, Cxd4 était bon. */
const FOURCHETTE = analyser('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 *', [
  cp(30), cp(30), cp(30), cp(30), cp(30), cp(30),
  cp(150, 'f3d4 e5d4 e1g1'),
  cp(-250, 'd8g5 e5f7 g5g2 h1f1 g2e4 c4e2 d4f3'),
  cp(-250),
]);

describe('histoire', () => {
  it('montre les grosses erreurs, dans l’ordre de la partie, et compte les autres', () => {
    // Trois niveaux : à revoir, erreur, grosse erreur.
    const { partie, analyse } = analyser('1. e4 e5 2. a3 a6 3. h3 h6 4. b3 b6 *', [cp(0), cp(-60), cp(-60), cp(-190), cp(-190), cp(-400), cp(-400), cp(-400), cp(-400)]);
    const c = choisir(partie, analyse, 'white');
    expect(c.niveau).toBe(analyse.coups[4].niveau);
    expect(c.erreurs.length + c.autres).toBe(analyse.coups.filter((x) => x.niveau).length);
    expect([...c.erreurs].sort((a, b) => a - b)).toEqual(c.erreurs);
  });
  it('n’invente rien quand il n’y a pas d’erreur', () => {
    const { partie, analyse } = analyser('1. e4 *', [cp(20), cp(20)]);
    for (const camp of ['white', 'black'] as const) expect(choisir(partie, analyse, camp)).toEqual({ erreurs: [], niveau: null, coupe: false, autres: 0 });
    expect(habitudes(partie, analyse, [])).toEqual([]);
  });
  it('s’arrête à six erreurs, les plus coûteuses', () => {
    const { partie, analyse } = analyser(
      '1. a3 a6 2. b3 b6 3. c3 c6 4. d3 d6 5. e3 e6 6. f3 f6 7. g3 g6 8. h3 h6 *',
      [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [cp(0), cp(-300 - 20 * k)]).concat(cp(0)),
    );
    const c = choisir(partie, analyse, 'white');
    expect(c.erreurs).toEqual([5, 7, 9, 11, 13, 15]);
    expect(c.erreurs).toHaveLength(MAXIMUM);
    expect(c.coupe && c.autres).toBe(2);
    expect(T().histoire.titre('grosse', 6, 'tu', true)).toBe('Tes 6 plus grosses erreurs');
  });
  it('tire l’habitude d’un fait de la partie, avec le numéro du coup', () => {
    const { partie, analyse } = FOURCHETTE;
    const { erreurs } = choisir(partie, analyse, 'white');
    expect(erreurs).toEqual([7]);
    for (const h of habitudes(partie, analyse, erreurs)) expect(h.coups).toEqual([4]);
  });
  it('un échange repris tout de suite n’est pas une pièce laissée', () => {
    // 2. Cf3 d6 3. d3 Fg4 4. a3 Fxf3 5. Dxf3 : la prise est reprise.
    const { partie, analyse } = analyser('1. e4 e5 2. Nf3 d6 3. d3 Bg4 4. a3 *', [cp(30), cp(30), cp(30), cp(30), cp(30), cp(30), cp(30, 'f1e2'), cp(-300, 'g4f3 d1f3 b8c6')]);
    expect(habitudes(partie, analyse, [7])).toEqual([]);
  });
  it('le titre dit ce que l’erreur coûte, dans les deux langues et pour chaque personne', () => {
    const { titreErreur } = T().histoire;
    expect(titreErreur(4, { quoi: 'perte', perdues: ['n'], gagnees: ['p'] }, 'tu')).toBe('Coup 4, tu perds un cavalier contre un pion');
    expect(titreErreur(4, { quoi: 'perte', perdues: [], gagnees: [] }, 'black')).toBe('Coup 4, les Noirs perdent du matériel');
    expect(titreErreur(9, { quoi: 'matPermis', en: 3 }, 'tu')).toBe('Coup 9, tu laisses un mat en 3');
    choisirLangue('en');
    expect(T().histoire.titreErreur(4, { quoi: 'gain', perdues: [], gagnees: ['r'] }, 'white')).toBe('Move 4, White could win a rook');
    expect(T().histoire.titreErreur(9, { quoi: 'matManque', en: 1 }, 'tu')).toBe('Move 9, you miss a mate in 1');
  });
  it('un mat raté en 1 donne son titre et regarde les échecs', () => {
    const mat = (v: number, suite: string): Position => ({ evaluation: { type: 'mat', valeur: v }, suite: suite.split(' ') });
    const { partie, analyse } = analyser('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 *', [cp(30), cp(30), cp(30), cp(30), cp(30), cp(0), mat(1, 'h5f7'), cp(-700, 'f6h5')]);
    expect(expliquerCoupDe(partie, analyse, 7, 'tu').motif).toEqual({ quoi: 'matManque', en: 1 });
    expect(habitudes(partie, analyse, [7])).toEqual([{ id: 'matManque', coups: [4] }]);
  });
});
