import { describe, expect, it } from 'vitest';
import type { Mois, PartieChessCom, PartiesDuMois } from '../src/lib/chesscom.ts';
import { lireFaits, suitesDeMat } from '../src/lib/faits.ts';
import { ouvertureDe } from '../src/lib/ouvertures.ts';
import { lireSuite } from '../src/lib/partie.ts';
import { bornes, lirePeriode, MAXIMUM, relever, releverMats, releverTemps, type Filtre } from '../src/lib/releve.ts';
import { fr } from '../src/textes/fr.ts';

const eco = (nom: string) => `[ECOUrl "https://www.chess.com/openings/${nom}"]`;
let numero = 0;
const partie = (p: Partial<PartieChessCom>): PartieChessCom => ({
  id: `p${numero++}`, url: '', pgn: eco('Sicilian-Defense-2.Nf3'), fin: 0, cadence: '180', typeCadence: 'blitz', couleur: 'white',
  resultat: 'gagne', raison: 'checkmated', adversaire: { nom: 'x', classement: 1000 }, classement: 1000, classee: true, ...p,
});
const filtre = (f: Partial<Filtre> = {}): Filtre => ({ periode: 'recentes', du: '', au: '', genre: 'toutes', ...f });
const contenu = (parties: PartieChessCom[]): PartiesDuMois => ({ parties, variantes: 0, maj: null, classements: [] });

describe("nom de l'ouverture", () => {
  it.each([
    ['Sicilian-Defense-Old-Sicilian-Variation-3.d4-cxd4', 'Sicilian Defense'],
    ['Closed-Sicilian-Defense-2...Nc6', 'Sicilian Defense'],
    ['Queens-Gambit-Declined-3.Nc3-Nf6', 'Queens Gambit Declined'],
    ['Caro-Kann-Defense-Advance-Variation...4.Nf3', 'Caro Kann Defense'],
    ['Queens-Pawn-Opening-Accelerated-London-System-2...Nf6', 'London System'],
    ['Kings-Pawn-Opening-Wayward-Queen-Attack', 'Kings Pawn Opening'],
    ['Ruy-Lopez-Opening-Morphy-Defense-4.Ba4', 'Ruy Lopez Opening'],
    ['Van-t-Kruijs-Opening-1...e5', 'Van t Kruijs Opening'],
  ])('%s', (adresse, nom) => expect(ouvertureDe(eco(adresse))).toBe(nom));
  it("n'invente pas de nom", () => {
    expect(ouvertureDe('1. e4 e5')).toBeNull();
    expect(ouvertureDe(eco('Undefined'))).toBeNull();
  });
});

describe('période', () => {
  const midi = new Date(2026, 11, 22, 12).getTime();
  it('compte les jours dans le fuseau de la personne, bornes comprises', () => {
    expect(bornes(filtre({ periode: 'dates', du: '2026-12-01', au: '2026-12-02' }), midi)).toEqual({ debut: new Date(2026, 11, 1).getTime(), fin: new Date(2026, 11, 3).getTime() });
    expect(bornes(filtre({ periode: '30' }), midi).debut).toBe(new Date(2026, 10, 23).getTime());
  });
  const mois: Mois[] = ['12', '11', '10'].map((m) => ({ annee: '2026', mois: m }));
  const le = (m: number, j: number, p: Partial<PartieChessCom> = {}) => partie({ fin: new Date(2026, m - 1, j, 12).getTime(), ...p });
  const listes: Record<string, PartieChessCom[]> = { '12': [le(12, 20), le(12, 2, { classee: false })], '11': [le(11, 30), le(11, 5)], '10': [le(10, 1)] };
  const lus: string[] = [];
  const lire = async (m: Mois) => (lus.push(m.mois), contenu(listes[m.mois]));
  it('ne lit que les mois utiles', async () => {
    const l = await lirePeriode(mois, filtre({ periode: 'dates', du: '2026-11-10', au: '2026-12-10' }), midi, lire);
    expect(l.parties.map((p) => p.id)).toEqual([listes['12'][1].id, listes['11'][0].id]);
    expect(lus).toEqual(['12', '11']);
    expect(l.mois.get(listes['11'][0].id)).toBe(mois[1]);
  });
  it('sépare les parties classées et amicales', async () => {
    expect((await lirePeriode(mois, filtre({ genre: 'amicales' }), midi, lire)).parties).toEqual([listes['12'][1]]);
    expect((await lirePeriode(mois, filtre({ genre: 'classees' }), midi, lire)).parties).toHaveLength(4);
  });
  it("s'arrête au maximum, et le dit seulement quand il reste des parties", async () => {
    const pleine = Array.from({ length: MAXIMUM }, () => le(12, 3));
    const l = await lirePeriode(mois, filtre(), midi, async (m) => contenu(m.mois === '12' ? pleine : m.mois === '11' ? [] : [le(10, 1)]));
    expect([l.parties.length, l.coupee]).toEqual([MAXIMUM, true]);
    const juste = await lirePeriode(mois.slice(0, 2), filtre(), midi, async (m) => contenu(m.mois === '12' ? pleine : []));
    expect([juste.parties.length, juste.coupee]).toEqual([MAXIMUM, false]);
  });
});

describe('relevé', () => {
  const parties = [
    partie({}), partie({ couleur: 'black', resultat: 'perdu', raison: 'timeout' }), partie({ resultat: 'nulle', raison: 'stalemate' }),
    partie({ pgn: eco('French-Defense-2.d4'), resultat: 'perdu', raison: 'timeout' }), partie({ pgn: '', resultat: 'perdu', raison: 'resigned' }),
  ];
  it('chaque partie est comptée une fois, dans chaque section', () => {
    const r = relever(parties);
    expect([r.par.gagne.length, r.par.nulle.length, r.par.perdu.length]).toEqual([1, 1, 3]);
    expect(r.fins.perdu.map(([code, p]) => [code, p.length])).toEqual([['timeout', 2], ['resigned', 1]]);
    expect(r.ouvertures.white.map((o) => [o.nom, o.parties.length])).toEqual([['Sicilian Defense', 2], ['French Defense', 1], [null, 1]]);
    expect(r.ouvertures.black.map((o) => o.parties.length)).toEqual([1]);
  });
  it('le temps : seulement les défaites, et les parties illisibles sont dites', () => {
    const [, noire, , blanche] = parties;
    const faits = new Map([[noire.id, { mats: [], occasions: [0, 0] as [number, number], avance: 5 }], [blanche.id, null]]);
    const t = releverTemps(parties, [], faits);
    expect([t.parties.length, t.enAvance!.length, t.illisibles, t.points.size]).toEqual([2, 1, 1, 0]);
    expect(releverMats(parties, faits).lues).toBe(1);
  });
});

describe('mats', () => {
  it('compte les occasions jouées et ratées', () => {
    // 4. Dxf7# est là au 4e coup des Blancs, qui jouent autre chose.
    expect(lireFaits('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 Nxh5 *', 'white')).toMatchObject({ mats: [{ n: 7, en: 1, coup: 4 }], occasions: [1, 0] });
    expect(lireFaits('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0', 'white')).toMatchObject({ mats: [], occasions: [1, 0], avance: 1 });
    expect(lireFaits("1. e4 e5 2. Qxb7 *", 'white')).toBeNull();
  });
  it('écrit un mat par le roque comme le reste du site le lit', () => {
    const fen = '5k2/R7/6Q1/8/8/8/8/4K2R w K - 0 1';
    const coups = suitesDeMat(fen, 1).map(([c]) => c);
    expect(coups).toContain('e1g1');
    for (const c of coups) expect(lireSuite(fen, [c])[0].san).toMatch(/#$/);
  });
});

describe('textes du bilan', () => {
  it('écrit « 1er », et garde les autres jours', () => {
    const le = (j: number) => new Date(2026, 11, j, 12).getTime();
    expect(fr.jour(le(1), le(22))).toBe('1er décembre');
    expect(fr.jour(le(11), le(22))).toBe('11 décembre');
    expect(fr.jour(le(1), new Date(2027, 0, 3).getTime())).toBe('1er décembre 2026');
    expect(fr.moment(le(1))).toMatch(/^1er décembre à/);
    expect(fr.bilan.portee(11, le(1), le(21))).toBe('11 parties finies, du 1er décembre 2026 au 21 décembre 2026.');
  });
  it('nomme les ouvertures acceptées et refusées, et garde un nom inconnu', () => {
    expect(['Danish Gambit Declined', 'Center Game Accepted', 'Nimzowitsch Defense Declined', 'Queens Gambit Accepted', 'Old Benoni Defense'].map(fr.bilan.ouverture)).toEqual([
      'Gambit danois refusé', 'Partie du centre acceptée', 'Défense Nimzowitsch refusée', 'Gambit de la dame accepté', 'Old Benoni Defense',
    ]);
  });
});
