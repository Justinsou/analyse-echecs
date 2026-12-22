// Ces tests font tourner le vrai Stockfish, celui qui est livré avec le site.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { EXEMPLES } from '../src/exemples.ts';
import { analyser, compter } from '../src/lib/analyse.ts';
import { garderAnalyse, lireAnalyse } from '../src/lib/memoire.ts';
import { lireInfo, Moteur } from '../src/lib/moteur.ts';
import { lirePgn } from '../src/lib/partie.ts';

const chemin = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url));
const ouverts: Moteur[] = [];

function moteurNode(): Moteur {
  const p = spawn(process.execPath, [chemin], { stdio: ['pipe', 'pipe', 'inherit'] });
  const m = new Moteur({
    envoyer: (c) => p.stdin.write(`${c}\n`),
    ecouter: (ligne, erreur) => {
      createInterface({ input: p.stdout }).on('line', ligne);
      p.on('error', erreur);
    },
    fermer: () => p.kill(),
  });
  ouverts.push(m);
  return m;
}
afterAll(() => ouverts.forEach((m) => m.fermer()));

describe('lecture des lignes du moteur', () => {
  const ligne = 'info depth 14 seldepth 20 multipv 1 score cp 35 nodes 1 nps 1 time 1 pv e2e4 e7e5';
  it('ramène le score au point de vue des Blancs', () => {
    expect(lireInfo(ligne, 'white')?.evaluation).toEqual({ type: 'cp', valeur: 35 });
    expect(lireInfo(ligne, 'black')?.evaluation).toEqual({ type: 'cp', valeur: -35 });
    expect(lireInfo(ligne.replace('cp 35', 'mate 2'), 'black')?.evaluation).toEqual({ type: 'mat', valeur: -2 });
  });
  it('ignore les bornes et les autres lignes', () => {
    expect(lireInfo(ligne.replace('cp 35', 'cp 35 lowerbound'), 'white')).toBeNull();
    expect(lireInfo('info string NNUE', 'white')).toBeNull();
    expect(lireInfo('bestmove e2e4', 'white')).toBeNull();
  });
});

describe('analyse complète avec Stockfish', () => {
  it('trouve les erreurs des perdants et rien de grave chez Morphy', { timeout: 120_000 }, async () => {
    const partie = lirePgn(EXEMPLES[0].pgn);
    const avances: number[] = [];
    const a = await analyser(partie, [moteurNode(), moteurNode()], { avance: (n) => avances.push(n) });

    expect(a.positions).toHaveLength(34);
    expect(avances.at(-1)).toBe(34);
    // 16. Db8+ force le mat au coup suivant.
    expect(a.positions[30].evaluation).toEqual({ type: 'mat', valeur: 2 });
    expect(a.positions[33].evaluation).toEqual({ type: 'mate', gagnant: 'white' });
    expect(a.coups[30].estLeMeilleur).toBe(true);
    // 9... b5 perd une pièce contre deux pions et l'attaque.
    expect(a.coups[17].niveau).not.toBeNull();
    const noirs = compter(a, partie, 'black');
    const blancs = compter(a, partie, 'white');
    expect(noirs.grosse + noirs.erreur).toBeGreaterThan(blancs.grosse + blancs.erreur);
    expect(a.precision.white!).toBeGreaterThan(a.precision.black!);
  });

  it('donne le même résultat avec un ou trois moteurs', { timeout: 60_000 }, async () => {
    const partie = lirePgn(EXEMPLES[0].pgn);
    const [seul, trois] = await Promise.all([
      analyser(partie, [moteurNode()], { profondeur: 12 }),
      analyser(partie, [moteurNode(), moteurNode(), moteurNode()], { profondeur: 12 }),
    ]);
    expect(trois).toEqual(seul);
  });

  it('voit un mat manqué et une dame donnée', { timeout: 60_000 }, async () => {
    // Test construit : les Blancs peuvent mater en f7 et jouent a3, puis les Noirs donnent leur dame.
    const partie = lirePgn('1. e4 e5 2. Bc4 Nc6 3. Qh5 d6 4. a3 Qh4 5. Qxh4 *');
    const a = await analyser(partie, [moteurNode()]);
    expect(a.positions[6].evaluation).toEqual({ type: 'mat', valeur: 1 });
    expect(a.positions[6].suite[0]).toBe('h5f7');
    expect(a.coups[6].niveau).toBe('grosse');
    expect(a.coups[7].niveau).toBe('grosse');
    expect(a.coups[8].niveau).toBeNull();
  });

  it('s’arrête quand on quitte la partie', async () => {
    const arret = new AbortController();
    const p = analyser(lirePgn(EXEMPLES[1].pgn), [moteurNode()], { signal: arret.signal, profondeur: 6, avance: (n) => n === 3 && arret.abort() });
    await expect(p).rejects.toThrow();
  });
});

describe('mémoire', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = new Proxy(
      { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) },
      { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
    );
  });
  it('rend exactement ce qui a été gardé', () => {
    const gardee = {
      positions: [
        { evaluation: { type: 'cp', valeur: -31 }, suite: ['e2e4', 'e7e5'] },
        { evaluation: { type: 'mat', valeur: -2 }, suite: ['a2a1q'] },
        { evaluation: { type: 'mate', gagnant: 'black' }, suite: [] },
      ],
      compte: { revoir: 1, erreur: 2, grosse: 3 },
    } as Parameters<typeof garderAnalyse>[1];
    garderAnalyse('x', gardee);
    expect(lireAnalyse('x')).toEqual(gardee);
    expect(lireAnalyse('inconnu')).toBeNull();
  });
});
