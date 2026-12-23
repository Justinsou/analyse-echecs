import { describe, expect, it } from 'vitest';
import { EXEMPLES } from '../src/exemples.ts';
import type { Position } from '../src/lib/analyse.ts';
import { conclure } from '../src/lib/analyse.ts';
import { conseiller, direCoup, direEffet, echangeEnCours, expliquer, materiel, resumer } from '../src/lib/explication.ts';
import { lirePgn } from '../src/lib/partie.ts';

const DEPART = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const cp = (valeur: number, suite = ''): Position => ({ evaluation: { type: 'cp', valeur }, suite: suite ? suite.split(' ') : [] });
const mat = (valeur: number, suite: string): Position => ({ evaluation: { type: 'mat', valeur }, suite: suite.split(' ') });
const fenApres = (pgn: string) => lirePgn(pgn).coups.at(-1)!.fen;

describe('dire un coup en mots', () => {
  it.each([
    ['Nf3', 'le cavalier va en f3'],
    ['Qxb7+', 'la dame prend en b7'],
    ['e4', 'le pion va en e4'],
    ['exd5', 'le pion prend en d5'],
    ['Rad1', 'la tour va en d1'],
    ['O-O', 'petit roque'],
    ['O-O-O+', 'grand roque'],
    ['e8=Q#', 'le pion va en e8 et devient dame'],
  ])('%s', (san, texte) => expect(direCoup(san)).toBe(texte));
});

describe('compte du matériel', () => {
  it('ne compte pas un échange coupé au milieu', () => {
    // 1. e4 d5 2. exd5 : la suite finit sur une prise, on garde la position calme d'avant.
    expect(materiel(DEPART, ['e2e4', 'd7d5', 'e4d5'], 'w')?.points).toBe(0);
    expect(materiel(DEPART, ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5'], 'w')?.points).toBe(0);
  });
  it('voit un pion gagné', () => {
    expect(materiel(DEPART, ['e2e4', 'd7d5', 'e4d5', 'g8f6', 'f1b5', 'c7c6'], 'w')).toMatchObject({ points: 1, gagnees: ['p'], perdues: [] });
  });
});

describe('explication d’une erreur', () => {
  it('nomme la pièce qui vient de jouer et se fait prendre', () => {
    // 1. e4 e5 2. Dh5 Cc6 3. Dxf7+ : le roi prend la dame.
    const fenAvant = fenApres('1. e4 e5 2. Qh5 Nc6');
    const x = expliquer({
      fenAvant,
      uci: 'h5f7',
      couleur: 'white',
      avant: cp(20, 'f1c4 g7g6 h5f3 g8f6'),
      apres: cp(-900, 'e8f7 f1c4 f7e8 g1f3'),
      qui: 'tu' as const,
    });
    expect(x.consequence).toBe("Ton adversaire répond Rxf7 et prend la dame qui vient de jouer. Au bout de la suite, tu as perdu une dame contre un pion.");
    expect(x.reponse).toBe('e8f7');
    expect(x.gain).toBeNull();
  });
  it('dit le mat permis et le mat manqué', () => {
    const permis = expliquer({
      fenAvant: fenApres('1. f3 e5'),
      uci: 'g2g4',
      couleur: 'white',
      avant: cp(-60, 'e2e4 g8f6'),
      apres: mat(-1, 'd8h4'),
      qui: 'white' as const,
    });
    expect(permis.consequence).toBe('Les Noirs font mat avec Dh4#.');
    const manque = expliquer({
      fenAvant: fenApres('1. e4 e5 2. Bc4 Nc6 3. Qh5 d6'),
      uci: 'a2a3',
      couleur: 'white',
      avant: mat(1, 'h5f7'),
      apres: cp(0, 'g7g6 h5f3 g8f6 b1c3'),
      qui: 'tu' as const,
    });
    expect(manque.consequence).toBe('Ce coup laisse passer un mat forcé.');
    expect(manque.gain).toBe('Dxf7# faisait mat tout de suite.');
  });
  it("dit franchement quand aucune pièce ne se perd, sans inventer de raison", () => {
    const x = expliquer({
      fenAvant: DEPART,
      uci: 'g2g4',
      couleur: 'white',
      avant: cp(30, 'e2e4 e7e5 g1f3 b8c6'),
      apres: cp(-120, 'd7d5 h2h3 e7e5 f1g2'),
      qui: 'tu' as const,
    });
    expect(x.consequence).toBe("Tu pousses un pion de côté au lieu de jouer au centre. Ton adversaire répond d5. Rien n'est perdu tout de suite, mais la partie était égale et ton adversaire a maintenant l'avantage.");
    expect(x).toMatchObject({ gain: null, generale: true, fiche: 'centre' });
  });
  it("ne nomme pas les pièces quand la suite s'arrête en plein échange", () => {
    // L'Immortelle, 18. Fd6 : les Noirs prennent deux tours, mais la suite finit sur Dxa8, qui en reprend une.
    const partie = lirePgn(EXEMPLES.find((e) => e.id === 'exemple-immortelle')!.pgn);
    const x = expliquer({
      fenAvant: partie.coups[33].fen,
      uci: partie.coups[34].uci,
      couleur: 'white',
      avant: cp(500, 'a1e1 b8c6 c2c3 c5g1 f1g1 d7d6'),
      apres: cp(-100, 'b2a1 f1e2 c5g1 e4e5 f7f6 d5c7 e8d8 f3a8'),
      qui: 'tu' as const,
    });
    expect(x.consequence).toBe("Ton adversaire répond Dxa1+ et prend la tour en a1. Dans la suite, tu perds du matériel.");
  });
  it('voit un gain raté', () => {
    const fenAvant = fenApres('1. e4 d5 2. Nf3 h6');
    const x = expliquer({
      fenAvant,
      uci: 'h2h3',
      couleur: 'white',
      avant: cp(120, 'e4d5 g8f6 f1b5 c7c6'),
      apres: cp(-20, 'g8f6 e4e5 f6e4 d2d3'),
      qui: 'white' as const,
    });
    expect(x.consequence).toBe('Les Noirs répondent Cf6. Les Blancs ratent un gain.');
    expect(x.gain).toBe('Dans la suite de exd5, les Blancs gagnent un pion.');
  });
});

describe('cas trouvés en relisant de vraies parties', () => {
  // 4. Fxc6 : les Blancs viennent de prendre un cavalier.
  const fenAvant = fenApres('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6');
  it('dit « reprends » et non « gagnes » quand l’adversaire vient de prendre', () => {
    const partie = lirePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 h6 *');
    const echange = echangeEnCours(partie, 7, 'b');
    expect(echange).toBe(-3);
    const x = expliquer({ fenAvant, uci: 'h7h6', couleur: 'black', avant: cp(20, 'd7c6 d2d3 f8d6 b1c3'), apres: cp(300, 'c6d5 g8f6 d2d3 f8d6'), qui: 'tu' as const, echange });
    expect(x.gain).toBe('Dans la suite de dxc6, tu reprends un fou.');
  });
  it('remonte tout l’échange : prendre, se faire prendre, reprendre', () => {
    const partie = lirePgn('1. e4 d5 2. exd5 Qxd5 *');
    expect(echangeEnCours(partie, 4, 'w')).toBe(0);
    expect(echangeEnCours(partie, 3, 'b')).toBe(-1);
    expect(echangeEnCours(partie, 2, 'w')).toBe(0);
  });
  it('ne promet pas de gain dans une partie sans espoir', () => {
    const x = expliquer({
      fenAvant: '8/5p2/8/7k/6r1/5K2/8/7q w - - 0 48',
      uci: 'f3f2',
      couleur: 'white',
      avant: cp(-1182, 'f3e3 g4g3 e3d4 h1d5 d4d5 h5g4 d5c4 f7f5'),
      apres: cp(-1400, 'h1h3 f2e2 g4g2 e2f1'),
      qui: 'tu' as const,
    });
    expect(x.gain).toBeNull();
  });
  it('dit ce que fait la réponse de l’adversaire', () => {
    const x = expliquer({
      fenAvant: fenApres('1. e4 c5 2. Nf3 Nc6 3. Nc3 Nf6 4. d4 g6 5. d5'),
      uci: 'c6b4',
      couleur: 'black',
      avant: cp(300, 'c6d4 f3d4'),
      apres: cp(500, 'a2a3 b4a6 c1f4 d7d6'),
      qui: 'tu' as const,
    });
    expect(x.consequence).toBe("Ton adversaire répond a3 et attaque le cavalier en b4. Rien n'est perdu tout de suite, mais l'avantage de ton adversaire est plus grand qu'avant.");
  });
  it('ne dit pas qu’une pièce clouée attaque', () => {
    // La tour blanche en e4 est clouée par le fou en b7 : elle ne peut pas quitter la diagonale du roi en h1.
    expect(direEffet('6k1/1b6/8/8/r7/8/4R3/7K w - - 0 1', 'e2e4') ?? '').not.toMatch(/attaque/);
  });
});

describe('résumé de la partie', () => {
  it('classe les erreurs par coût et compte les occasions ratées', () => {
    const partie = lirePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *');
    const a = conclure(partie, [cp(20), cp(20), cp(20), cp(20), cp(400), cp(30), cp(700), cp(-300)]);
    const r = resumer(partie, a, 'white');
    expect(r).toEqual({ pires: [7, 5], total: 2, moment: null, occasions: 2 });
    expect(resumer(partie, a, 'black')).toMatchObject({ pires: [6, 4], total: 2, occasions: 1 });
  });
});

describe('ce qu’un coup fait', () => {
  it.each([
    ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'f1b5', 'Ce coup sort le fou de sa case de départ.'],
    ['4k3/8/8/8/3N4/8/8/4K2R w K - 0 20', 'e1g1', 'Ce coup éloigne le roi du centre et sort la tour du coin.'],
    // Fourchette : le cavalier attaque le roi et la tour.
    ['r3k3/8/8/3N4/8/8/8/4K3 w - - 0 30', 'd5c7', 'Ce coup donne échec et attaque la tour en a8.'],
    ['q3r3/8/8/3N4/8/8/7k/1K6 w - - 0 30', 'd5c7', 'Ce coup attaque en même temps la dame en a8 et la tour en e8.'],
    ['6k1/8/8/8/8/3p4/4R3/K7 w - - 0 30', 'a1b1', null],
    ['6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 30', 'e1e8', 'Ce coup fait échec et mat.'],
  ])('%s %s', (fen, uci, texte) => expect(direEffet(fen, uci)).toBe(texte));
  it('voit une pièce mise à l’abri et une pièce protégée', () => {
    expect(direEffet('6k1/8/8/8/8/3p4/4R3/K7 w - - 0 30', 'e2f2')).toBe("Ce coup met à l'abri la tour, qui était en danger.");
    expect(direEffet('3rk3/8/8/8/3N4/8/8/K3R3 b - - 0 30', 'e8f7')).toBeNull();
    expect(direEffet('3r2k1/8/8/8/3N4/8/8/K3R3 w - - 0 30', 'e1d1')).toBe('Ce coup protège le cavalier en d4.');
  });
});

describe('conseil', () => {
  it('commence par le compte qui l’explique, et se tait quand rien ne revient', () => {
    const partie = lirePgn('1. f3 e5 2. g4 Qh4# 0-1');
    const a = conclure(partie, [cp(20), cp(-60, 'e7e5'), cp(-60, 'e2e4'), mat(-1, 'd8h4'), { evaluation: { type: 'mate', gagnant: 'black' }, suite: [] }]);
    expect(conseiller(partie, a, 'white')?.texte).toMatch(/^1 erreur sur \d permet un mat\. /);
    expect(conseiller(partie, a, 'black')).toBeNull();
    expect(a.coups.map((c) => c.note)).toEqual(['revoir', 'meilleur', 'grosse', 'meilleur']);
  });
});
