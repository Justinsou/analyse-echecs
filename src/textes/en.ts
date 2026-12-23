// Every text on the site, in English. Same shape as `fr.ts`: TypeScript refuses a missing key.
import type { PieceSymbol } from 'chess.js';
import type { Couleur } from '../lib/evaluation.ts';
import type { Conseil } from '../lib/position.ts';
import type { Textes } from './fr.ts';
import { enFace, type Bascule, type Cible, type CoupADire, type Fait, type Sujet } from './types.ts';

const NAMES: Record<PieceSymbol, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const the = (p: PieceSymbol) => `the ${NAMES[p]}`;
const at = (c: Cible) => `${the(c.piece)} on ${c.case}`;
const place = (p: [PieceSymbol, string][]) => p.map(([piece, s]) => `${NAMES[piece]} ${s}`).join(', ');
const side = (c: Couleur) => (c === 'white' ? 'White' : 'Black');
/** « you », « your opponent » or « White ». */
const nom = (who: Sujet) => (who === 'tu' ? 'you' : who === 'lui' ? 'your opponent' : side(who));
/** Possessive: your, your opponent's, White's. */
const whose = (who: Sujet) => (who === 'tu' ? 'your' : `${nom(who)}'s`);
/** « you lose », « your opponent loses » or « White loses ». */
const v = (who: Sujet, you: string, it: string) => `${nom(who)} ${who === 'tu' ? you : it}`;
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const typeOf = (type: string) => ({ rapid: 'rapid ', blitz: 'blitz ', bullet: 'bullet ', daily: 'daily ' } as Record<string, string>)[type] ?? '';
const percent = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 });
const monthFormat = new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' });
const dayFormat = new Intl.DateTimeFormat('en-CA', { day: 'numeric', month: 'long' });
const momentFormat = new Intl.DateTimeFormat('en-CA', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit' });
/** « 4:12 p.m. » never breaks across two lines. */
const tie = (t: string) => t.replace(/(\d) ([ap]\.?m)/i, '$1\u00a0$2');

const MATERIAL = 'material';

function does(f: Fait): string {
  switch (f.quoi) {
    case 'mat':
      return 'is checkmate';
    case 'echec':
      return 'gives check';
    case 'double':
      return `attacks ${at(f.cibles[0])} and ${at(f.cibles[1])} at the same time`;
    case 'attaque':
      return `attacks ${at(f.cible)}`;
    case 'abri':
      return `gets ${the(f.piece)} out of danger`;
    case 'protege':
      return `protects ${at(f.cible)}`;
    case 'roque':
      return 'takes the king away from the centre and brings the rook out of the corner';
    case 'sort':
      return `brings out ${the(f.piece)}`;
  }
}

function list(pieces: PieceSymbol[]): string {
  const words = (['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]).flatMap((p) => {
    const n = pieces.filter((x) => x === p).length;
    if (!n) return [];
    return [n === 1 ? `a ${NAMES[p]}` : `${['two', 'three', 'four', 'five', 'six', 'seven', 'eight'][n - 2]} ${NAMES[p]}s`];
  });
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? '');
}

const against = (p: PieceSymbol[]) => (p.length ? ` for ${list(p)}` : '');
const then = (move: string, later: boolean) => (later ? `Then ${move}` : move);
const chances = (who: Sujet) => `${cap(whose(who))} winning chances`;

/** After a mistake by `who`. When it's the opponent, it's good news for the person. */
const changesFor = (who: Sujet): string => (who === 'lui' ? 'better for you' : who === 'tu' ? 'worse for you' : `worse for ${who === 'white' ? 'White' : 'Black'}`);

function shifted(b: Bascule, who: Sujet): string {
  const had = v(who, 'had', 'had');
  return {
    grosPerdu: `${whose(who)} big advantage is almost gone`,
    egalise: `${had} the advantage and the game is even again`,
    renverse: `${had} the advantage, and now ${v(enFace(who), 'have', 'has')} it`,
    egalPerdu: `the game was even and ${v(enFace(who), 'now have', 'now has')} the advantage`,
    pire: `${whose(enFace(who))} advantage is bigger than before`,
    reste: `${whose(who)} advantage is smaller than before`,
  }[b];
}

function sayPosition(c: Conseil, who: Sujet): string {
  const your = whose(who);
  const name = nom(who);
  const other = enFace(who);
  switch (c.quoi) {
    case 'pionLaisse': return 'Nothing was defending that pawn.';
    case 'pionLibre': return 'Nothing was defending that pawn.';
    case 'chasse': return `That piece has to move, and ${v(who, 'lose', 'loses')} a move.`;
    case 'chasser': return `${cap(v(other, 'have', 'has'))} to move that piece, and ${v(who, 'gain', 'gains')} a move.`;
    case 'pionPasseAdverse': return `This move gives ${nom(other)} a passed pawn on ${c.case}: no pawn can stop it any more.`;
    case 'pousserPasse': return `This move pushes ${your} passed pawn, which no enemy pawn can stop.`;
    case 'creerPasse': return `This move gives ${name} a passed pawn, which no enemy pawn can stop.`;
    case 'bloquerPasse': return `This move blocks ${whose(other)} passed pawn on ${c.case}.`;
    case 'roiDecouvert': return `${cap(v(who, 'push', 'pushes'))} a pawn that was protecting ${who === 'tu' ? 'your' : 'the'} king.`;
    case 'septieme': return `This move brings ${your} rook into ${other === 'tu' ? 'your' : 'the enemy'} camp, on the second to last rank.`;
    case 'colonneOuverte': return `This move puts ${your} rook on the ${c.colonne}-file, which has no pawns left.`;
    case 'retard': return `${cap(v(other, 'already have', 'already has'))} ${c.lui} knights and bishops out, and ${v(who, 'have', 'has')} ${c.moi || 'none'}.`;
    case 'attaquerCentre': return `This move pushes a pawn in the centre and attacks the pawn on ${c.case}.`;
    case 'roiActif': return 'Without queens, the king becomes a strong piece. This move brings it closer to the centre.';
    case 'paireDeFous': return `${cap(v(who, 'trade', 'trades'))} a bishop for a knight. ${cap(v(other, 'keep', 'keeps'))} both bishops, and ${v(who, 'have', 'has')} only one.`;
    case 'meilleureCase': return `On ${c.vers}, ${the(c.piece)} has ${c.m} safe squares to go to. On ${c.de}, it has ${c.n || 'none'}.`;
    case 'echanger': return `${cap(v(who, 'have', 'has'))} more material. Trading pieces makes the game simpler.`;
  }
}

export const en: Textes = {
  code: 'en-CA',
  autreLangue: 'Français',
  titreSite: 'Chess game analysis',
  description: 'Enter your chess.com username and see your mistakes, game by game. Free, no account.',
  allerAuContenu: 'Skip to content',
  logo: 'Game analysis, home',
  pied: {
    source: "Games from chess.com's public API. Not affiliated with chess.com or Lichess.",
    credits: 'Credits and licences',
    analyse: 'Analysis by ',
    plateau: ', board and pieces from ',
    themes: '. Tactical themes are recognized with code from ',
    photo: '. Photo by ',
    licence: '. Free software under the GPL 3.0 licence, with one part under the AGPL 3.0.',
    code: 'Source code',
  },

  notation: (san) => san,
  pour100: (n) => `${percent.format(n)}%`,
  mois: (t) => monthFormat.format(t),
  jour: (t) => dayFormat.format(t),
  moment: (t) => tie(momentFormat.format(t)),
  heure: (t) => tie(timeFormat.format(t)),

  blancs: 'White',
  noirs: 'Black',
  camp: side,
  niveaux: { revoir: 'Worth a look', erreur: 'Mistake', grosse: 'Big mistake' },
  notes: {
    meilleur: ['Best move', 'Best'],
    bon: ['Good move', 'Good'],
    correct: ['Okay', 'Okay'],
    revoir: ['Worth a look', 'Worth a look'],
    erreur: ['Mistake', 'Mistakes'],
    grosse: ['Big mistake', 'Big mistakes'],
    force: ['Only legal move', 'Forced'],
  },
  erreurs: (n) => plural(n, 'mistake'),

  accueil: {
    titre: 'See your mistakes, game by game',
    chapeau: 'The site gets your games, analyzes them on your device, explains what each mistake cost you and shows you the right move.',
    apercu: 'In this preview, searching by username is blocked. Try a famous game or paste a PGN below.',
    nom: 'Your chess.com username',
    voir: 'See my games',
    aideNom: 'Just your username. No password, no account to create.',
    nomInvalide: 'A chess.com username only has letters, numbers, hyphens and underscores.',
    nomVide: 'Enter your chess.com username to continue.',
    recentes: 'Your last opened games',
    pasAnalysee: 'not analyzed yet',
    aRevoir: (n) => `${plural(n, 'mistake')} to review`,
    aucuneErreur: 'no mistakes',
    recente: (result, day, state) => `${result} on ${day}, ${state}`,
    effacer: 'Erase my username and my analyses from this device',
    exemples: 'Try it with a famous game',
    coller: 'Paste a game played elsewhere',
    pgn: 'Game in PGN format',
    pgnVide: 'Paste a game to continue.',
    analyser: 'Analyze this game',
  },
  resultats: { gagne: 'Won', perdu: 'Lost', nulle: 'Draw' },
  contre: (name) => `Against ${name}`,

  partiesDe: (name) => `Games by ${name}`,
  liste: {
    analyser: 'Analyze',
    aucuneErreur: 'No mistakes',
    nouvelle: 'New',
    classement: (after, before) => `Your rating: ${after}${before === null ? '' : after === before ? ', unchanged' : after > before ? `, up ${plural(after - before, 'point')}` : `, down ${plural(before - after, 'point')}`}`,
    avec: { white: 'With White', black: 'With Black' },
    mois: 'Month',
    precedent: 'Previous month',
    suivant: 'Next month',
    actualiser: 'Refresh',
    verification: 'Checking',
    demande: 'Asking chess.com for your latest games.',
    trouvees: (n) => (n > 1 ? `${n} new games, at the top of the list.` : 'Your new game is at the top of the list.'),
    rien: (time, updated) => `Nothing new at ${time}.${updated ? ` chess.com last updated this list at ${updated}.` : ''}`.replace('m..', 'm.'),
    attends: ['Just finished a game? Wait a little and try again, or ', 'paste your game here', '.'],
    verifie: (time) => `Checked at ${time}.`.replace('m..', 'm.'),
    chargement: 'Loading games',
    reessayer: 'Try again',
    variantes: (n) => `${plural(n, 'variant game')} (Chess960 and others) ${n > 1 ? 'are' : 'is'} not shown.`,
    vide: 'No games to analyze this month. Pick another month.',
    plus: (n) => `Show more games (${n} more)`,
    compte: (n) => `${plural(n, 'game')} this month. Pick the one you want to understand.`,
  },
  raisons: {
    checkmated: 'by checkmate',
    resigned: 'by resignation',
    timeout: 'on time',
    abandoned: 'game abandoned',
    agreed: 'by agreement',
    repetition: 'by repetition',
    stalemate: 'by stalemate',
    insufficient: 'insufficient material',
    '50move': '50-move rule',
    timevsinsufficient: 'timeout vs insufficient material',
  },
  cadence: {
    jours: (n) => `${plural(n, 'day')} per move`,
    minutes: (n) => `${n} min`,
    secondes: (n) => `${n} s`,
  },

  problemes: {
    introuvable: "chess.com can't find this username. Check the spelling.",
    occupe: 'chess.com is getting too many requests. Try again in a minute.',
    serveur: (status) => `chess.com answered with an error (${status}). Try again later.`,
    reseau: "Can't reach chess.com. Check your connection and try again.",
    inconnu: 'Something went wrong. Reload the page and try again.',
    nomInvalide: "This chess.com username doesn't look valid.",
    apercu: "This preview can't call chess.com. The search will work on the real site.",
    aucunePartie: (name) => `${name} has no finished games on chess.com yet.`,
    illisible: 'Unreadable game',
    sansCoup: 'This game has no moves to analyze.',
    moteur: "The analysis stopped. The engine couldn't continue on this device.",
  },
  pgn: {
    lien: "That's a link, not a game. Copy the text of the game, the PGN, or enter your chess.com username above.",
    variante: (name) => `This game is a variant (${name}). The site only analyzes standard chess.`,
    plusieurs: 'There is more than one game in this text. Paste one game at a time.',
    illisible: "This text isn't a readable game. Copy the whole PGN and try again.",
    vide: 'This game has no moves.',
    sansResultat: 'This game has no result. The site only analyzes finished games. Paste the whole PGN, with the result at the end.',
  },

  revue: {
    versAccueil: 'Back to home',
    versListe: 'Back to the list',
    collee: 'Pasted game.',
    entre: (white, black) => `${white} vs ${black}`,
    exemple: (detail) => `Historic game given as an example. ${detail}.`,
    detail: (result, colour, reason, pace) =>
      `${[{ gagne: 'You won', perdu: 'You lost', nulle: 'Draw' }[result], `with ${side(colour)}`, reason].filter(Boolean).join(' ')}. ${pace}.`,
    voirSurChessCom: 'View on chess.com',
    debut: 'Start',
    fin: 'End',
    reculer: 'Back',
    avancer: 'Next',
    precedente: 'Previous mistake',
    suivante: 'Next mistake',
    premiere: 'First mistake',
    bilan: 'Back to summary',
    mesErreurs: 'You',
    sesErreurs: 'Them',
    joueurSuivi: 'Player followed',
    precision: "Accuracy uses Lichess's public formula. It will differ from chess.com's.",
    coupAffiche: 'The move shown',
    tousLesCoups: 'All moves',
    mat: 'Mate',
    rang: (n, of) => `${n} of ${of}`,
    rangCache: 'Mistake ',
    toi: 'You',
    lui: 'Them',
    tableau: 'Number of moves with each rating, for each player',
    lignePrecision: 'Accuracy',
    precisionVide: 'None',
    courbe: (who) => `${chances(who)} during the game`,
    ecart: (n) => `${plural(Math.abs(n), 'point')} ${n < 0 ? 'less' : 'more'}`,
    pieces: (white, black) => `Position. White: ${place(white)}. Black: ${place(black)}.`,
    avancement: 'Analysis progress',
    preparation: 'Getting the analysis ready',
    enCours: (p, left) => `Analyzing, ${p}%${left}`,
    presqueFini: ', almost done',
    encoreSecondes: (n) => `, about ${n} seconds left`,
    encoreMinutes: (n) => `, about ${plural(n, 'minute')} left`,
    relancer: 'Restart the analysis',
    ilFallait: 'The right move was ',
    prefere: 'Stockfish prefers ',
    choisi: "Stockfish's choice. ",
    force: 'No other move was legal.',
    voirPourquoi: 'See why',
    voirBon: 'See the right move',
    voirPrefere: 'See the preferred move',
    bonsCoups: 'Good moves here',
    compare: 'Stockfish is comparing the possible moves.',
    seulBon: 'Stockfish sees only one good move here. Every other move costs more winning chances.',
    coupJoue: 'played',
    sonCoup: (mistake) => (mistake ? "This is your opponent's mistake. Here is how to use it." : "This is your opponent's move."),
    tuLasJoue: "That's what you played.",
    tuAsJoue: (move) => `In the game, you played ${move}.`,
    voirTaReponse: 'See your reply',
    alaPlace: 'What your opponent could have played instead',
    sesChances: 'The percentages are their winning chances, not yours.',
    sesErreursTitre: "Your opponent's mistakes",
    deLui: 'your opponent',
    passent: (who, before, after) => `${chances(who)} go from ${before} to ${after}.`,
    dejaJouee: (who, left) => `The game was already decided. ${chances(who)} stay at ${left}.`,
    minime: 'The gap between the two is tiny.',
    matDejaForce: (who) => `${cap(v(enFace(who), 'already had', 'already had'))} a forced mate. This move doesn't change the result.`,
    dejaPerdue: (who) => (who === 'lui' ? 'The game was already won for you according to Stockfish.' : 'The game was already lost according to Stockfish.'),
    avec: (move) => `With ${move}`,
    apres: (move) => `After ${move}`,
    suite: 'The line calculated by Stockfish. Press Next to see it move by move.',
    revenir: 'Back to the game',
    depart: 'Starting position',
    patience: 'You can already replay the game while it calculates.',
    aRetenir: 'What to remember from this game',
    coupDesPoints: 'The move that cost you your points',
    coupTournant: 'The move where the game turned',
    pointsPerdus: (n) => (n > 1 ? `${n} points lost` : '1 point lost'),
    passeDe: (type, before, after) => `Your chess.com ${typeOf(type)}rating goes from ${before} to ${after} with this loss.`,
    basculeA: 'The game turns at ',
    chute: (before, after) => `. Your winning chances go from ${before} to ${after}, and you never get back to an even game.`,
    pasUnSeul: 'The points come from the whole loss, not from this move alone.',
    voirCeCoup: 'See this move',
    aucunTournant: 'Stockfish does not show a single move that clearly turned this game.',
    jamaisPerdant: (chances, reason) => `You were not losing. In the last position, you still had a ${chances} chance of winning according to Stockfish.${({ timeout: ' You lost on time.', resigned: ' You resigned.', abandoned: ' You left the game.' } as Record<string, string>)[reason] ?? ''}`,
    sansErreur: (moves) => `No mistakes to review in ${plural(moves, 'move')}.`,
    total: (n, moves) => `${plural(n, 'mistake')} to review in ${plural(moves, 'move')}.`,
    moment: (n, of, when) => {
      const where = { debut: 'in the first ten moves', milieu: 'between move 11 and move 25', fin: 'after move 25' }[when];
      return n === of ? `They all come ${where}.` : `${n} of ${of} come ${where}.`;
    },
    sesOccasions: (n) => (n === 1 ? 'Once, their mistake comes right after one of yours.' : `${n} times, their mistake comes right after one of yours.`),
    occasions: (n) =>
      n === 1 ? 'Once, the mistake comes right after a mistake by the other player: a missed chance.' : `${n} times, the mistake comes right after a mistake by the other player: missed chances.`,
    conseil: 'Tip. ',
    pires: (n) => (n > 1 ? 'The most costly moves' : 'The move to review'),
    matPermis: 'mate allowed',
    matManque: 'mate missed',
    deA: (before, after) => `${before} to ${after}`,
    entrainer: 'Practise these mistakes',
    voirReponse: 'Show the answer',
    arreter: 'Stop',
    coupDeStockfish: "Stockfish's move is ",
    oui: (move) => `Yes, ${move}`,
    ouiAussi: (move) => `Yes, ${move} is good too`,
    cestLeCoup: "That's Stockfish's move. ",
    reponse: 'The answer',
    aJouer: (who) => (who === 'tu' ? "It's your turn" : who === 'lui' ? "Play for your opponent" : `${side(who)} to move`),
    verificationDe: (move) => `Checking ${move}`,
    pas: (move) => `Not ${move}`,
    regarde: 'Stockfish is looking at your move.',
    memeCoup: "That's the move played in the game. Look for something else.",
    rate: 'This move also costs winning chances. Try again.',
    trouveMieux: (move) => `In the game, the move was ${move}. Find a better one on the board.`,
    coupInvalide: "This move can't be played in this position.",
    coupVide: 'Type a move to continue.',
    tonCoup: 'Your move, for example Nf3 or g1f3',
    verifier: 'Check',
    ecrire: 'Type the move instead',
    fiche: (title) => `Lesson: ${title}`,
    exercer: 'Practise on Lichess',
    lireSur: (site) => `Read more on ${site}`,
  },

  explication: {
    materiel: MATERIAL,
    coup(c: CoupADire): string {
      if (c.roque) return c.roque === 'grand' ? 'castling queenside' : 'castling kingside';
      const verb = c.prend ? (c.prise ? `takes ${the(c.prise)} on` : 'takes on') : 'goes to';
      return `${the(c.piece)} ${verb} ${c.case}${c.promotion ? ` and becomes a ${NAMES[c.promotion]}` : ''}`;
    },
    effet: (facts) => `This move ${facts.map(does).join(' and ')}.`,
    faisaitMat: (move) => `${move} was checkmate on the spot.`,
    forcaitMat: (move, n) => `${move} forced mate in ${n}.`,
    reprend: (move, who, what) => `In the line after ${move}, ${v(who, 'win back', 'wins back')} ${what ? list(what) : MATERIAL}.`,
    gagne: (move, who, what, cost = []) => `In the line after ${move}, ${v(who, 'win', 'wins')} ${what ? list(what) + against(cost) : MATERIAL}.`,
    permetMat: 'This move allows checkmate.',
    matAvec: (who, move) => `${cap(v(enFace(who), 'can checkmate', 'mates'))} with ${move}.`,
    matForce: (who, move, n) => `${cap(nom(enFace(who)))} can force mate in ${n}. It starts with ${move}.`,
    reponse(who, move, taken, facts) {
      if (who === 'lui') {
        const what = taken ? [`takes ${taken.vientDeJouer ? `${the(taken.piece)} that just moved` : at(taken)}`] : facts.slice(0, 2).map(does);
        return `Your best reply is ${move}${what.length ? `, which ${what.join(' and ')}` : ''}.`;
      }
      const start = `${cap(v(enFace(who), 'reply', 'replies'))} ${move}`;
      if (taken) return `${start} and takes ${taken.vientDeJouer ? `${the(taken.piece)} that just moved` : at(taken)}.`;
      const [one, two] = facts;
      if (!one) return `${start}.`;
      if (one.quoi === 'echec') return two ? `${start}, ${does(one)} and ${does(two)}.` : `${start}, with check.`;
      return `${start} and ${does(one)}.`;
    },
    laissePasserMat: (who) => (who === 'lui' ? 'Your opponent misses a forced mate.' : 'This move misses a forced mate.'),
    perd: (who) => `In the line that follows, ${v(who, 'lose', 'loses')} ${MATERIAL}.`,
    aPerdu: (who, what, gain) => `By the end of the line, ${v(who, 'have lost', 'has lost')} ${list(what)}${against(gain)}.`,
    reprendPasTout: (who) => `${cap(v(who, "don't win back", "doesn't win back"))} everything ${nom(enFace(who))} just took.`,
    rateGain: (who) => `${cap(v(who, 'miss', 'misses'))} a chance to win material.`,
    plusDeRoque: (who) => `${cap(v(who, 'can no longer', 'can no longer'))} castle.`,
    rienPerdu: (atTheEnd, who, shift) => `${who === 'lui' ? (atTheEnd ? "By the end of the line you don't win a piece" : "You don't win a piece right away") : atTheEnd ? 'By the end of the line nothing is lost' : 'Nothing is lost right away'}, but ${shift ? shifted(shift, who) : `the position gets ${changesFor(who)}`}.`,
    moinsBonne: (who) => `The position gets ${changesFor(who)} according to Stockfish.`,
  },

  idees: {
    fourchette(move, targets, check, later) {
      const names = targets.map(at);
      const what = check ? `gives check and attacks ${names[0]} at the same time` : `attacks ${names.slice(0, -1).join(', ')} and ${names.at(-1)} at the same time`;
      return `${then(move, later)} ${what}: it's a fork.`;
    },
    cestUneFourchette: "It's a fork.",
    echecDecouvert: (move, mover, behind, later) => `${later ? 'Then, with' : 'With'} ${move}, ${the(mover)} steps aside and ${at(behind)} gives check: it's a discovered check.`,
    decouverte: (move, mover, behind, target, later) =>
      `${later ? 'Then, with' : 'With'} ${move}, ${the(mover)} steps aside and opens the line from ${at(behind)} to ${at(target)}: it's a discovered attack.`,
    defenseur: (move, taken, guarded, later) => `${then(move, later)} takes ${the(taken)} that was protecting ${at(guarded)}.`,
    ilProtegeait: (guarded) => `The captured piece was protecting ${at(guarded)}.`,
    menaceMat: (move, n) => (n > 1 ? `threatens mate in ${n}, starting with ${move}` : `threatens checkmate with ${move}`),
    menacePrise: (target) => `threatens to take ${at(target)}`,
    menaceGain: (move, what) => `threatens ${move}, which would win ${list(what)}`,
    adversaireMenace: (who, move, threat) => (who === 'lui' ? `Your best reply is ${move}, which ${threat}.` : `${cap(v(enFace(who), 'reply', 'replies'))} ${move} and ${threat}.`),
    bonCoupMenace: (threat) => `This move ${threat}.`,
    mauvaisePrise: (samePiece) => (samePiece ? 'It was the right capture, but with the wrong pawn.' : 'It was the right capture, but with the wrong piece.'),
    roiSort: (who, move) => `In the line that follows, ${whose(who)} king plays ${move} and ${v(who, 'can no longer', 'can no longer')} castle.`,
    dameTot: (who) => `${cap(v(who, 'bring', 'brings'))} the queen out while other pieces are still waiting.`,
    pionInutile: (who) => `${cap(v(who, 'push', 'pushes'))} a pawn instead of bringing out a piece.`,
    pionCentre: (who) => `${cap(v(who, 'push', 'pushes'))} a side pawn instead of playing in the centre.`,
    position: sayPosition,
    pieceRejouee: (who, piece) => `${cap(v(who, 'move', 'moves'))} ${the(piece)} again instead of bringing out another piece.`,
  },

  conseils: {
    mats: (n, of) => `${n} of ${plural(of, 'mistake')} ${n > 1 ? 'allow' : 'allows'} checkmate. Before you move, look at every check the other player can give.`,
    prises: (n, of) => `${n} of ${plural(of, 'mistake')} lose material on the very next move. Before you move, look at what the other player can take.`,
    occasions: (n, of) => `${n} of ${plural(of, 'mistake')} come right after a mistake by the other player. After each of their moves, ask yourself what it just changed.`,
  },

  fiches: {
    developpement: ['bring out your pieces', 'Early on, every move counts. Bring out your knights and bishops first, one piece at a time. Moving the same piece twice or pushing a side pawn gives the other player time to bring out theirs.'],
    dame: ['the queen out too early', 'The queen is worth a lot, so it has to run as soon as a smaller piece attacks it. The other player brings out pieces while chasing it, and you lose moves. Bring out your knights and bishops first.'],
    centre: ['the centre', 'The squares e4, d4, e5 and d5 matter most early on. A pawn in the centre takes up space and opens the way for your bishops and your queen. A piece in the centre can go anywhere.'],
    roque: ['castling', 'In the centre, the king is easy to attack. Castling takes it to safety and brings the rook out of the corner in a single move. Once the king moves, castling is gone, so castle fairly early.'],
    sansDefense: ['undefended pieces', 'A piece that nothing protects can be taken for free. When you move a piece, look at what it was protecting. Before you let go of it, check that each of your pieces is protected or out of danger.'],
    fourchette: ['the fork', "One piece attacks two at the same time. The other player can only save one. The knight is the most dangerous, because it jumps over other pieces. Be careful when two of your pieces are one knight's jump from the same square."],
    decouverte: ['the discovered attack', 'A piece steps aside and opens the line of another one behind it. Both can threaten something at the same time. Always look at what stands behind the piece the other player can move.'],
    defenseur: ['take the defender', 'When one piece protects another, you can take the one doing the protecting. The other piece is then left undefended. Ask yourself which of your pieces is doing all the work.'],
    menace: ['what the other player wants', 'After each of their moves, ask yourself what they would play if you skipped your turn. If they win something, deal with it first, or find a stronger threat.'],
    matPermis: ["the other player's checks", 'Before you move, look at every check the other player will be able to give, even the ones that look silly. Keep a square where your king can escape.'],
    pionPasse: ['the passed pawn', "No enemy pawn can stop it any more, either in front of it or on the files next to it. Push yours when it's safe. Block the other player's with a piece."],
    colonneOuverte: ['the open file', "This is a file with no pawns on it. A rook placed there sees far and can get into the enemy camp. When a file opens, ask yourself who will put a rook on it first."],
    septieme: ['the rook in the enemy camp', "On the second to last rank, your rook attacks the pawns that haven't moved yet and bothers the king. Look for an open file to bring it there."],
    paireDeFous: ['the two bishops', "Together, your two bishops cover the light squares and the dark squares. Don't give up a bishop for a knight without a reason, especially when the other player keeps theirs."],
    roi: ['the pawns in front of your king', 'After castling, the pawns in front of your king protect it. A pawn never moves back, so push them only when you have a good reason.'],
    temps: ['gaining a move', 'When a pawn attacks a piece, that piece has to move. Meanwhile, the other player goes on with their plan. Before you place a piece, check whether a pawn can chase it away.'],
    roiActif: ['the king in the endgame', "When few pieces are left, the king is less likely to be mated. Bring it closer to the centre to help your pawns and attack the other player's."],
    matManque: ['look for checkmate', "When the other king is exposed, look at all your checks first, one by one, then at the replies. There are often only one or two, so it's easy to calculate."],
  },
};
