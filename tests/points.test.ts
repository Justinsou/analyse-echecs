import { describe, expect, it } from 'vitest';
import { conclure, type Position } from '../src/lib/analyse.ts';
import { convertirPartie, lirePartiesDuMois, type PartieChessCom } from '../src/lib/chesscom.ts';
import { lirePgn } from '../src/lib/partie.ts';
import { pointsDe, trouverTournant, type Classement } from '../src/lib/points.ts';
import { DECEMBRE, OCTOBRE } from './fixtures.ts';

const perdue = convertirPartie(DECEMBRE.games[0], 'joueur-test')!;
const partie = (p: Partial<PartieChessCom>): PartieChessCom => ({ ...perdue, id: 'p', fin: 1000, typeCadence: 'rapid', classement: 1551, resultat: 'perdu', classee: true, ...p });
const c = (id: string, fin: number, apres: number, plus: Partial<Classement> = {}): Classement => ({ id, fin, type: 'rapid', apres, score: 1, rival: 1550, ...plus });
/** La partie à vérifier : une défaite contre un joueur de même force. */
const elle = (plus: Partial<Classement> = {}) => c('p', 1000, 1551, { score: 0, ...plus });

describe('points perdus', () => {
  it('prend la dernière partie classée de la même cadence', () => {
    expect(pointsDe(partie({}), [c('a', 500, 1540), c('b', 900, 1561), c('x', 950, 1200, { type: 'blitz' }), elle(), c('z', 2000, 1560)])).toEqual({ avant: 1561, apres: 1551 });
  });
  it("n'invente rien quand le chiffre ne peut pas être établi", () => {
    expect(pointsDe(partie({}), [elle()]), 'première partie').toBeNull();
    expect(pointsDe(partie({ classee: false }), [c('b', 900, 1561)]), 'partie amicale').toBeNull();
    expect(pointsDe(partie({}), [c('b', 1000, 1561), elle()]), 'finies à la même seconde').toBeNull();
    expect(pointsDe(partie({}), [c('b', 900, 1561), elle(), c('z', 1000, 1540)]), 'finies à la même seconde').toBeNull();
    expect(pointsDe(partie({}), [c('a', 900, 1561), c('b', 900, 1570), elle()]), 'ordre inconnu juste avant').toBeNull();
    expect(pointsDe(partie({}), [c('b', 900, 1540), elle()]), 'une défaite qui fait monter').toBeNull();
    expect(pointsDe(partie({ resultat: 'gagne' }), [c('b', 900, 1561), elle({ score: 1 })]), 'une victoire qui fait descendre').toBeNull();
    expect(pointsDe(partie({}), [c('a', 800, 1570), c('b', 900, 1561), elle()]), 'une partie voisine contredit son résultat').toBeNull();
  });
  it('une nulle peut faire monter ou descendre', () => {
    expect(pointsDe(partie({ resultat: 'nulle' }), [c('b', 900, 1540), elle({ score: 0.5 })])).toEqual({ avant: 1540, apres: 1551 });
    expect(pointsDe(partie({ resultat: 'nulle' }), [c('b', 900, 1553), elle({ score: 0.5 })])).toEqual({ avant: 1553, apres: 1551 });
  });
  it('se tait quand le changement ne ressemble pas à ceux des parties voisines', () => {
    // Six victoires à 8 points contre des joueurs de même force, puis la défaite.
    const avec = (apres: number, rival = 1561) => pointsDe(partie({}), [...[1513, 1521, 1529, 1537, 1545, 1553, 1561].map((r, i) => c(`v${i}`, 100 * (i + 1), r, { rival: r })), elle({ apres, rival })]);
    expect(avec(1553)).toEqual({ avant: 1561, apres: 1553 });
    expect(avec(1551, 1461)).toEqual({ avant: 1561, apres: 1551 });
    expect(avec(1557), 'des points rendus entre les deux').toBeNull();
    expect(avec(1520), 'une correction en plus').toBeNull();
  });
  it('compte une partie sans PGN, mais ni les variantes ni les parties amicales', async () => {
    const lire = (corps: unknown) => lirePartiesDuMois('joueur-test', { annee: '2026', mois: '10' }, { fetch: async () => new Response(JSON.stringify(corps)) });
    const octobre = await lire(OCTOBRE);
    expect(octobre.parties.map((p) => p.id)).toEqual(['test-01']);
    expect(octobre.classements[0]).toEqual({ id: 'test-0', fin: 1761000000000, type: 'rapid', apres: 798, score: 1, rival: 801 });
    expect(octobre.classements).toHaveLength(3);
    expect(pointsDe(octobre.parties[0], octobre.classements)).toEqual({ avant: 799, apres: 790 });
    const decembre = await lire({ games: [...DECEMBRE.games, { ...DECEMBRE.games[0], uuid: 'amicale', rated: false }] });
    expect(decembre.classements.map((x) => x.id)).toEqual(['test-1', 'test-2']);
    expect(pointsDe(perdue, [...decembre.classements, ...octobre.classements])).toEqual({ avant: 798, apres: 790 });
  });
});

describe('le coup où ça bascule', () => {
  const jeu = lirePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *');
  // Une évaluation par position, en centipions pour les Blancs. Aucune suite : aucun coup n'est « le meilleur ».
  const avec = (cp: number[]) => trouverTournant(jeu, conclure(jeu, cp.map((valeur): Position => ({ evaluation: { type: 'cp', valeur }, suite: [] }))), 'white');

  it('trouve le dernier coup après lequel on ne revient plus', () => {
    // Première chute, puis retour à égalité, puis la vraie bascule au troisième coup des Blancs.
    expect(avec([20, -300, 0, 0, 0, -400, -400])).toMatchObject({ genre: 'coup', n: 5 });
  });
  it("ne choisit pas de coup quand l'avantage part petit à petit", () => {
    expect(avec([0, -40, -40, -90, -90, -140, -140]).genre).toBe('aucun');
  });
  it("dit quand la personne n'était pas en train de perdre", () => {
    expect(avec([0, 0, 0, 0, 0, 300, 300])).toMatchObject({ genre: 'jamais' });
  });
  it("ne nomme pas de coup quand la chute n'apparaît qu'après la réponse de l'adversaire", () => {
    expect(avec([0, 0, 0, 0, 0, 0, -500]).genre).toBe('aucun');
  });
});
