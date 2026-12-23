// Réponse au même format que l'API de chess.com, relevé le 22 décembre 2026 sur une vraie réponse.
// Les joueurs sont inventés et les coups viennent de parties historiques : ce sont des parties de test.
import { EXEMPLES } from '../src/exemples.ts';

const coups = (i: number) => EXEMPLES[i].pgn.split('\n\n')[1];

/** Ajoute une horloge après chaque coup et répète le numéro pour les Noirs, comme le fait chess.com. */
function facon(i: number, blancs: string, noirs: string): string {
  const sans = coups(i).split(/\s+/).filter((m) => !/^\d+\.$/.test(m) && !/^(1-0|0-1|1\/2-1\/2)$/.test(m));
  const texte = sans
    .map((s, k) => `${Math.floor(k / 2) + 1}${k % 2 ? '...' : '.'} ${s} {[%clk 0:02:${String(59 - (k % 50)).padStart(2, '0')}.4]}`)
    .join(' ');
  return `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.0${i + 1}"]\n[Round "-"]\n[White "${blancs}"]\n[Black "${noirs}"]\n[Result "1-0"]\n[CurrentPosition "8/8/8/8/8/8/8/8 b - -"]\n[ECOUrl "https://www.chess.com/openings/Test...4.Bg2-Bg7"]\n[TimeControl "600"]\n[Termination "${blancs} won by checkmate"]\n\n${texte} 1-0\n`;
}

const joueur = (username: string, rating: number, result: string) => ({ username, rating, result, uuid: 'x', '@id': 'x' });

export const ARCHIVES = {
  archives: ['2026/10', '2026/12'].map((m) => `https://api.chess.com/pub/player/joueur-test/games/${m}`),
};

export const DECEMBRE = {
  games: [
    {
      url: 'https://www.chess.com/game/live/1', uuid: 'test-1', pgn: facon(0, 'Adversaire_A', 'Joueur-Test'),
      time_control: '600', end_time: 1764612000, rated: true, time_class: 'rapid', rules: 'chess',
      white: joueur('Adversaire_A', 812, 'win'), black: joueur('Joueur-Test', 790, 'checkmated'),
    },
    {
      url: 'https://www.chess.com/game/live/2', uuid: 'test-2', pgn: facon(2, 'Joueur-Test', 'Adversaire_B'),
      time_control: '180+2', end_time: 1764698400, rated: true, time_class: 'blitz', rules: 'chess',
      white: joueur('Joueur-Test', 798, 'win'), black: joueur('Adversaire_B', 805, 'checkmated'),
    },
    {
      url: 'https://www.chess.com/game/live/3', uuid: 'test-3', pgn: 'variante',
      time_control: '180', end_time: 1764784800, rated: true, time_class: 'blitz', rules: 'chess960',
      white: joueur('Joueur-Test', 800, 'win'), black: joueur('Adversaire_C', 700, 'resigned'),
    },
  ],
};

/** Des parties d'avant, sans PGN : leurs changements de classement servent à vérifier ceux des parties de test. */
const avant = (type: string, cadence: string, fin: number, bas: number, pas: number) =>
  [0, 1, 0, 1, 0, 1].map((haut, i) => ({
    url: `https://www.chess.com/game/live/${type}${i}`, uuid: `avant-${type}-${i}`,
    time_control: cadence, end_time: fin + 1000 * i, rated: true, time_class: type, rules: 'chess',
    white: joueur('Joueur-Test', bas + pas * haut, haut ? 'win' : 'resigned'), black: joueur('Adversaire_G', bas + pas * (1 - haut), haut ? 'resigned' : 'win'),
  }));

/** Le mois d'avant : une partie rapide et une partie blitz sans PGN, que le site ne sait pas analyser mais dont le classement compte, puis une défaite nette. */
export const OCTOBRE = {
  games: [
    ...avant('rapid', '600', 1760900000, 782, 8),
    ...avant('blitz', '180', 1760900500, 781, 9),
    {
      url: 'https://www.chess.com/game/live/0', uuid: 'test-0',
      time_control: '600', end_time: 1761000000, rated: true, time_class: 'rapid', rules: 'chess',
      white: joueur('Joueur-Test', 798, 'win'), black: joueur('Adversaire_D', 801, 'resigned'),
    },
    {
      url: 'https://www.chess.com/game/live/00', uuid: 'test-00',
      time_control: '180', end_time: 1761000100, rated: true, time_class: 'blitz', rules: 'chess',
      white: joueur('Joueur-Test', 799, 'win'), black: joueur('Adversaire_D', 801, 'resigned'),
    },
    {
      url: 'https://www.chess.com/game/live/01', uuid: 'test-01', 
      pgn: '[White "Adversaire_E"]\n[Black "Joueur-Test"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0\n',
      time_control: '180', end_time: 1761000900, rated: true, time_class: 'blitz', rules: 'chess',
      white: joueur('Adversaire_E', 810, 'win'), black: joueur('Joueur-Test', 790, 'checkmated'),
    },
  ],
};

/** Fin de partie signalée par un joueur : 24... Fe6 est une erreur des Noirs, et les Blancs peuvent répondre Cc7. `miroir` : la même, couleurs échangées. */
export const ADVERSE = {
  fen: 'r1b1Nk2/p6p/1pp3p1/3p2P1/8/6P1/PPP4P/4R1K1 b - - 0 24',
  pgn: (reponse: string) => `[White "Joueur-Test"]\n[Black "Adversaire_F"]\n[SetUp "1"]\n[FEN "r1b1Nk2/p6p/1pp3p1/3p2P1/8/6P1/PPP4P/4R1K1 b - - 0 24"]\n[Result "1-0"]\n\n24... Be6 25. ${reponse} Bg4 1-0`,
  miroir: '[White "Adversaire_F"]\n[Black "Joueur-Test"]\n[SetUp "1"]\n[FEN "4r1k1/ppp4p/6p1/8/3P2p1/1PP3P1/P6P/R1B1nK2 w - - 0 24"]\n[Result "0-1"]\n\n24. Be3 Nc2 25. Bg5 0-1',
};
