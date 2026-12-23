import { afterEach, describe, expect, it } from 'vitest';
import type { Position } from '../src/lib/analyse.ts';
import { basculeDe, expliquer } from '../src/lib/explication.ts';
import { garderAnalyse, lireAnalyse } from '../src/lib/memoire.ts';
import type { Moteur, Reponse } from '../src/lib/moteur.ts';
import { chercherConseil, listerConseils, validerConseil, type Erreur } from '../src/lib/position.ts';
import { choisirLangue } from '../src/textes/index.ts';

afterEach(() => choisirLangue('fr'));
const l = (s: string) => s.split(' ');
const cp = (valeur: number, suite: string): Position => ({ evaluation: { type: 'cp', valeur }, suite: l(suite) });

// De vraies parties, relues une par une.
const pionDuRoi: Erreur = {
  fen: 'r3nrk1/pppqbppp/3p4/4p3/P3P3/1PNPBQ1P/2P2PP1/R4RK1 b - - 0 13',
  uci: 'g7g5', bonne: l('c7c6 d3d4 e5d4 e3d4 f7f5 e4e5'), mauvaise: l('d3d4 f7f6 g2g4 f8f7 d4d5 h7h5'), chute: 13.9,
};
const chasseLeFou: Erreur = {
  fen: '2kr3r/1pp5/p1npq1pp/3Nppb1/1PP1P3/2P2Q1P/P3NPP1/R3K2R w KQ - 0 17',
  uci: 'a2a4', bonne: l('h3h4 g5f6 b4b5 a6b5 c4b5 c6e7'), mauvaise: l('d8f8 e1g1 c6b8 a4a5 b8d7'), chute: 12.9,
};
const pionDonne: Erreur = {
  fen: 'r1bqkbnr/ppp1pppp/2n5/3p4/3P4/2P5/PP2PPPP/RNBQKBNR w KQkq - 1 3',
  uci: 'e2e4', bonne: l('g1f3 c8f5 e2e3 a7a6'), mauvaise: l('d5e4 b1d2 f7f5 d2c4'), chute: 8.1,
};

describe('faits de position', () => {
  it('reconnaît un pion du roi avancé, une pièce chassée et un pion donné', () => {
    expect(chercherConseil(pionDuRoi)).toMatchObject({ quoi: 'roiDecouvert', fiche: 'roi' });
    expect(chercherConseil(chasseLeFou)).toMatchObject({ quoi: 'chasser', fiche: 'temps' });
    expect(chercherConseil(pionDonne)).toMatchObject({ quoi: 'pionLaisse', fiche: 'sansDefense' });
  });
  it("ne blâme pas un coup que la bonne suite joue plus tard", () => {
    const e = { ...pionDuRoi, bonne: l('c7c6 d3d4 g7g5 d4d5') };
    expect(listerConseils(e).map((x) => x.quoi)).not.toContain('roiDecouvert');
  });
  it("n'explique pas une grosse perte par une raison tranquille", () => {
    expect(listerConseils({ ...chasseLeFou, chute: 35 }).map((x) => x.quoi)).not.toContain('chasser');
  });
  it('ne parle pas de développement à quelqu’un en échec', () => {
    const e: Erreur = {
      fen: 'rnbqkbnr/ppp3pp/8/1B1PNp2/4p3/2N5/PPPP1PPP/R1BQK2R b KQkq - 1 7',
      uci: 'c7c6', bonne: l('c8d7 d1h5 g7g6 e5g6'), mauvaise: l('d5c6 b8c6 e5c6 b7c6'), chute: 8.4,
    };
    expect(listerConseils(e).map((x) => x.quoi)).not.toContain('retard');
  });
});

describe('vérification par Stockfish avant de le dire', () => {
  const moteur = (...lignes: [number, string][]) =>
    ({ comparer: async () => lignes.map(([valeur, s]): Reponse => ({ evaluation: { type: 'cp', valeur }, suite: l(s) }) as Reponse) }) as unknown as Moteur;

  it('garde un conseil confirmé', async () => {
    expect(await validerConseil(moteur([150, 'h3h4 g5f6 b4b5'], [20, 'e1g1 d8f8']), chasseLeFou)).toMatchObject({ quoi: 'chasser' });
  });
  it('se tait quand la perte est trop grosse pour un détail de position', async () => {
    expect(await validerConseil(moteur([150, 'c7c6 d3d4'], [20, 'a7a6 d3d4']), { ...pionDuRoi, chute: 30 })).toBeNull();
  });
  it("se tait quand le bon coup n'est plus bon, ou que le coup joué l'est presque autant", async () => {
    expect(await validerConseil(moteur([150, 'e1g1 d8f8'], [20, 'h3h4 g5f6']), chasseLeFou)).toBeNull();
    expect(await validerConseil(moteur([150, 'h3h4 g5f6 b4b5'], [140, 'a2a4 d8f8']), chasseLeFou)).toBeNull();
  });
  it("se tait quand un coup aussi bon n'a pas ce que le conseil vante", async () => {
    expect(await validerConseil(moteur([150, 'h3h4 g5f6 b4b5'], [145, 'e1g1 d8f8']), chasseLeFou)).toBeNull();
  });
});

describe('ce qui change dans la partie', () => {
  it('nomme la bascule', () => {
    expect([basculeDe(80, 50), basculeDe(60, 50), basculeDe(60, 30), basculeDe(50, 30), basculeDe(30, 10), basculeDe(90, 70), basculeDe(50, 46)]).toEqual([
      'grosPerdu', 'egalise', 'renverse', 'egalPerdu', 'pire', 'reste', null,
    ]);
  });
  it('dit le fait dans les deux langues, avec sa fiche', () => {
    const demande = {
      fenAvant: chasseLeFou.fen, uci: 'a2a4', couleur: 'white' as const, qui: 'tu' as const,
      avant: cp(150, 'h3h4 g5f6 b4b5 a6b5'), apres: cp(0, 'd8f8 e1g1 c6b8'),
      menaces: { contre: null, pour: null, fait: { quoi: 'chasser' as const, fiche: 'temps' as const } },
    };
    expect(expliquer(demande)).toMatchObject({ fiche: 'temps', gain: "Ce coup attaque le fou en g5. Ton adversaire doit bouger cette pièce, et tu gagnes un coup." });
    choisirLangue('en');
    expect(expliquer(demande).gain).toMatch(/bishop on g5/);
  });
});

describe('mémoire', () => {
  it('garde le fait de position avec les menaces', () => {
    const boite = new Map<string, string>();
    const avant = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (k: string) => boite.get(k) ?? null, setItem: (k: string, v: string) => boite.set(k, v), removeItem: (k: string) => boite.delete(k), key: () => null, get length() { return boite.size; } },
    });
    const menaces = { 3: { contre: { suite: ['e2e4'], mat: null }, pour: null, fait: { quoi: 'colonneOuverte' as const, colonne: 'd', fiche: 'colonneOuverte' as const } }, 5: { contre: null, pour: null, fait: null } };
    garderAnalyse('x', { positions: [cp(10, 'e2e4')], compte: { revoir: 1, erreur: 0, grosse: 0 }, menaces });
    expect(lireAnalyse('x')?.menaces).toEqual(menaces);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: avant });
  });
});
