import { describe, expect, it } from 'vitest';
import { trierPropositions } from '../src/lib/propositions.ts';

const cp = (valeur: number) => ({ type: 'cp', valeur }) as const;

describe('bons coups possibles', () => {
  const meilleur = { evaluation: cp(100), suite: ['e2e4', 'e7e5'] };

  it("garde le premier choix de l'analyse en tête, même si la comparaison en préfère un autre", () => {
    const liste = trierPropositions(
      [
        { evaluation: cp(120), suite: ['d2d4'] },
        { evaluation: cp(95), suite: ['e2e4'] },
        { evaluation: cp(90), suite: ['g1f3'] },
      ],
      meilleur,
      'white',
    );
    expect(liste.map((p) => p.uci)).toEqual(['e2e4', 'd2d4', 'g1f3']);
    expect(liste[1].chances).toBeLessThanOrEqual(liste[0].chances);
  });

  it('ne propose jamais un coup qui serait signalé comme une erreur', () => {
    const liste = trierPropositions(
      [
        { evaluation: cp(100), suite: ['e2e4'] },
        { evaluation: cp(-300), suite: ['f2f3'] },
      ],
      meilleur,
      'white',
    );
    expect(liste.map((p) => p.uci)).toEqual(['e2e4']);
  });

  it('compte les chances du côté des Noirs', () => {
    const noirs = { evaluation: cp(-200), suite: ['e7e5'] };
    const liste = trierPropositions(
      [
        { evaluation: cp(-190), suite: ['c7c5'] },
        { evaluation: cp(300), suite: ['f7f6'] },
      ],
      noirs,
      'black',
    );
    expect(liste.map((p) => p.uci)).toEqual(['e7e5', 'c7c5']);
    expect(liste[0].chances).toBeGreaterThan(50);
  });

  it('montre trois coups au plus, et rien sans suite', () => {
    const lignes = ['e2e4', 'd2d4', 'g1f3', 'c2c4', 'b1c3'].map((c, i) => ({ evaluation: cp(100 - i), suite: [c] }));
    expect(trierPropositions(lignes, meilleur, 'white')).toHaveLength(3);
    expect(trierPropositions(lignes, { evaluation: cp(0), suite: [] }, 'white')).toEqual([]);
  });
});
