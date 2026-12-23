// Le texte et les flèches parlent à la personne, jamais à son adversaire. Signalé par un joueur : le site lui disait « il fallait jouer » pour un coup de l'autre.
import { afterEach, describe, expect, it } from 'vitest';
import type { Position } from '../src/lib/analyse.ts';
import { expliquer } from '../src/lib/explication.ts';
import { choisirLangue, T, type Sujet } from '../src/textes/index.ts';
import { ADVERSE } from './fixtures.ts';

const cp = (valeur: number, suite: string): Position => ({ evaluation: { type: 'cp', valeur }, suite: suite.split(' ') });
const mat = (valeur: number, suite: string): Position => ({ evaluation: { type: 'mat', valeur }, suite: suite.split(' ') });
/** Les Noirs jouent Fe6 et permettent la fourchette Cc7. */
const fourchette = (qui: Sujet) =>
  expliquer({ fenAvant: ADVERSE.fen, uci: 'c8e6', couleur: 'black', avant: cp(40, 'c8f5 e8c7 a8d8'), apres: cp(540, 'e8c7 e6g4 c7a8 f8f7'), qui }).consequence;

describe('à qui on parle', () => {
  afterEach(() => choisirLangue('fr'));

  it("après un coup de l'adversaire, c'est la personne qui répond", () => {
    expect(fourchette('lui')).toBe("Ta meilleure réponse est Cc7, qui attaque en même temps la tour en a8 et le fou en e6. C'est une fourchette. Au bout de la suite, ton adversaire a perdu une tour.");
    choisirLangue('en');
    expect(fourchette('lui')).toBe("Your best reply is Nc7, which attacks the rook on a8 and the bishop on e6 at the same time. It's a fork. By the end of the line, your opponent has lost a rook.");
  });
  it("après un coup de la personne, c'est l'adversaire qui répond", () => {
    expect(fourchette('tu')).toBe("Ton adversaire répond Cc7 et attaque en même temps la tour en a8 et le fou en e6. C'est une fourchette. Au bout de la suite, tu as perdu une tour.");
  });
  it('sans joueur suivi, on nomme les camps', () => {
    expect(fourchette('black')).toBe("Les Blancs répondent Cc7 et attaquent en même temps la tour en a8 et le fou en e6. C'est une fourchette. Au bout de la suite, les Noirs ont perdu une tour.");
  });
  it('le mat est pour le bon joueur', () => {
    const x = (qui: Sujet) => expliquer({ fenAvant: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', uci: 'g2g4', couleur: 'white', avant: cp(-60, 'e2e4 g8f6'), apres: mat(-1, 'd8h4'), qui }).consequence;
    expect(x('tu')).toBe('Ton adversaire fait mat avec Dh4#.');
    expect(x('lui')).toBe('Tu peux faire mat avec Dh4#.');
  });

  it("dit pour qui la position change, aussi quand rien d'autre n'est sûr", () => {
    const e = () => T().explication;
    expect(e().moinsBonne('lui')).toBe('La position devient meilleure pour toi selon Stockfish.');
    expect(e().moinsBonne('tu')).toBe('La position devient moins bonne pour toi selon Stockfish.');
    expect(e().moinsBonne('black')).toBe('La position devient moins bonne pour les Noirs selon Stockfish.');
    expect(e().rienPerdu(false, 'lui', null)).toBe('Tu ne gagnes pas de pièce tout de suite, mais la position devient meilleure pour toi.');
    choisirLangue('en');
    expect(e().moinsBonne('lui')).toBe('The position gets better for you according to Stockfish.');
  });

  /** Tous les textes qui dépendent de celui qui a joué, dans une langue. */
  const tous = (qui: Sujet): string[] => {
    const { explication: e, idees: i, revue: r } = T();
    const position = (c: object) => i.position(c as never, qui);
    return [
      ...(['grosPerdu', 'egalise', 'renverse', 'egalPerdu', 'pire', 'reste'] as const).map((b) => e.rienPerdu(false, qui, b)),
      e.rienPerdu(false, qui, null), e.rienPerdu(true, qui, null), e.moinsBonne(qui), e.laissePasserMat(qui), e.matAvec(qui, 'X'), e.matForce(qui, 'X', 3), e.reponse(qui, 'X', null, []), e.reponse(qui, 'X', null, [{ quoi: 'echec' }]), e.reponse(qui, 'X', { piece: 'q', case: 'd1', vientDeJouer: false }, []),
      e.perd(qui), e.aPerdu(qui, ['q'], []), e.reprendPasTout(qui), e.rateGain(qui), e.plusDeRoque(qui), e.gagne('X', qui, null), e.reprend('X', qui, null),
      i.adversaireMenace(qui, 'X', i.menaceMat('Y', 1)), i.roiSort(qui, 'X'), i.dameTot(qui), i.pionInutile(qui), i.pionCentre(qui), i.pieceRejouee(qui, 'n'),
      ...['chasse', 'chasser', 'pionPasseAdverse', 'pousserPasse', 'creerPasse', 'bloquerPasse', 'roiDecouvert', 'septieme', 'colonneOuverte', 'retard', 'paireDeFous', 'echanger'].map((quoi) => position({ quoi, case: 'e5', colonne: 'e', lui: 3, moi: 1 })),
      r.passent(qui, '40 %', '20 %'), r.dejaJouee(qui, '2 %'), r.matDejaForce(qui), r.dejaPerdue(qui), r.aJouer(qui), r.courbe(qui),
    ];
  };
  it.each(['fr', 'en'] as const)('aucun texte ne mélange les deux joueurs (%s)', (langue) => {
    choisirLangue(langue);
    for (const t of [...tous('white'), ...tous('black')]) expect(t, 'sans joueur suivi').not.toMatch(/\b(tu|toi|ton|ta|tes|l'adversaire|adversaire|you|your|opponent)\b(?! (camp|pion))/i);
    const [tu, lui] = [tous('tu'), tous('lui')];
    tu.forEach((t, k) => expect(lui[k], t).not.toBe(t));
    // « L'adversaire » tout court ne dit pas de qui.
    for (const t of [...tu, ...lui]) expect(t).not.toMatch(/\bl'adversaire\b|\bthe opponent\b/i);
    // Quand on suit une personne, « les Blancs » ou « les Noirs » ne s'appliquent à personne.
    for (const t of [...tu, ...lui]) expect(t).not.toMatch(/\b(Blancs|Noirs|White|Black)\b/);
    for (const t of lui) expect(t).not.toMatch(/ton adversaire (répond|fait mat|peut forcer)|your opponent (replies|mates|can force)/i);
  });
});
