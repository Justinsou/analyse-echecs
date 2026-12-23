// Tous les textes du site en français. `en.ts` a la même forme, et TypeScript refuse une clé oubliée.
import type { PieceSymbol } from 'chess.js';
import type { Couleur } from '../lib/evaluation.ts';
import type { Conseil } from '../lib/position.ts';
import { enFace, type Bascule, type Cible, type CoupADire, type Fait, type IdHabitude, type Motif, type Sujet } from './types.ts';

const NOMS: Record<PieceSymbol, [string, string]> = {
  k: ['roi', 'le'],
  q: ['dame', 'la'],
  r: ['tour', 'la'],
  b: ['fou', 'le'],
  n: ['cavalier', 'le'],
  p: ['pion', 'le'],
};
const LETTRES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
const le = (p: PieceSymbol) => `${NOMS[p][1]} ${NOMS[p][0]}`;
const du = (p: PieceSymbol) => (NOMS[p][1] === 'la' ? `de la ${NOMS[p][0]}` : `du ${NOMS[p][0]}`);
const placer = (p: [PieceSymbol, string][]) => p.map(([piece, s]) => `${NOMS[piece][0]} ${s}`).join(', ');
const nommer = (c: Cible) => `${le(c.piece)} en ${c.case}`;
const camp = (c: Couleur): string => (c === 'white' ? 'les Blancs' : 'les Noirs');
/** « tu perds », « ton adversaire perd » ou « les Noirs perdent ». */
const v = (qui: Sujet, tu: string, il: string, ils: string) => (qui === 'tu' ? `tu ${tu}` : qui === 'lui' ? `ton adversaire ${il}` : `${camp(qui)} ${ils}`);
/** « toi », « lui » ou « les Noirs », sans verbe. */
const seul = (qui: Sujet) => (qui === 'tu' ? 'toi' : qui === 'lui' ? 'lui' : camp(qui));
/** « à ton adversaire », « à toi » ou « aux Noirs ». */
const a = (qui: Sujet) => (qui === 'tu' ? 'à toi' : qui === 'lui' ? 'à ton adversaire' : qui === 'white' ? 'aux Blancs' : 'aux Noirs');
/** « de ton adversaire » ou « des Noirs ». Pour « tu », la phrase dit « ton » ou « ta ». */
const de = (qui: Sujet) => (qui === 'tu' ? 'de toi' : qui === 'lui' ? 'de ton adversaire' : qui === 'white' ? 'des Blancs' : 'des Noirs');
const possessif = (qui: Sujet): [string, string] => (qui === 'tu' ? ['ton', 'ta'] : qui === 'lui' ? ['son', 'sa'] : ['leur', 'leur']);
const maj = (t: string) => t[0].toUpperCase() + t.slice(1);
const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const typeDe = (type: string) => ({ rapid: 'en rapide ', blitz: 'en blitz ', bullet: 'en bullet ', daily: 'en parties quotidiennes ' } as Record<string, string>)[type] ?? '';
const pourcent = new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 });
const formatMois = new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric' });
const formatJour = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long' });
const formatMoment = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const formatDate = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' });
const formatHeure = new Intl.DateTimeFormat('fr-CA', { hour: 'numeric', minute: '2-digit' });
/** « 1er décembre », pas « 1 décembre ». */
const premier = (t: string) => t.replace(/^1 /, '1er ');
/** « 16 h 12 » ne se coupe pas au bout d'une ligne. */
const lier = (t: string) => t.replace(/(\d) h (\d)/, '$1\u00a0h\u00a0$2');

/** Noms français des ouvertures de chess.com. Une ouverture qui manque garde son nom anglais. */
const OUVERTURES: Record<string, string> = {
  'Alekhines Defense': 'Défense Alekhine',
  'Anderssens Opening': 'Ouverture Anderssen',
  'Benko Gambit': 'Gambit Benko',
  'Benoni Defense': 'Défense Benoni',
  'Birds Opening': 'Ouverture Bird',
  'Bishops Opening': 'Ouverture du fou',
  'Blackmar Diemer Gambit': 'Gambit Blackmar-Diemer',
  'Bogo Indian Defense': 'Défense bogo-indienne',
  'Budapest Gambit': 'Gambit de Budapest',
  'Caro Kann Defense': 'Défense Caro-Kann',
  'Catalan Opening': 'Ouverture catalane',
  'Center Game': 'Partie du centre',
  'Colle System': 'Système Colle',
  'Danish Gambit': 'Gambit danois',
  'Dutch Defense': 'Défense hollandaise',
  'English Opening': 'Ouverture anglaise',
  'Englund Gambit': 'Gambit Englund',
  'Four Knights Game': 'Partie des quatre cavaliers',
  'French Defense': 'Défense française',
  'Giuoco Piano Game': 'Giuoco piano',
  'Grob Opening': 'Ouverture Grob',
  'Grunfeld Defense': 'Défense Grünfeld',
  'Indian Game': 'Partie indienne',
  'Italian Game': 'Partie italienne',
  'Kings Fianchetto Opening': 'Fianchetto du côté du roi',
  'Kings Gambit': 'Gambit du roi',
  'Kings Gambit Accepted': 'Gambit du roi accepté',
  'Kings Gambit Declined': 'Gambit du roi refusé',
  'Kings Indian Attack': 'Attaque est-indienne',
  'Kings Indian Defense': 'Défense est-indienne',
  'Kings Pawn Opening': 'Ouverture du pion roi',
  'Latvian Gambit': 'Gambit letton',
  'London System': 'Système de Londres',
  'Mieses Opening': 'Ouverture Mieses',
  'Modern Defense': 'Défense moderne',
  'Nimzo Indian Defense': 'Défense nimzo-indienne',
  'Nimzowitsch Defense': 'Défense Nimzowitsch',
  'Nimzowitsch Larsen Attack': 'Attaque Nimzowitsch-Larsen',
  'Old Indian Defense': 'Défense vieille-indienne',
  'Owens Defense': 'Défense Owen',
  'Petrovs Defense': 'Défense Petrov',
  'Philidor Defense': 'Défense Philidor',
  'Pirc Defense': 'Défense Pirc',
  'Polish Opening': 'Ouverture polonaise',
  'Ponziani Opening': 'Ouverture Ponziani',
  'Queens Gambit': 'Gambit de la dame',
  'Queens Gambit Accepted': 'Gambit de la dame accepté',
  'Queens Gambit Declined': 'Gambit de la dame refusé',
  'Queens Indian Defense': 'Défense ouest-indienne',
  'Queens Pawn Opening': 'Ouverture du pion dame',
  'Reti Opening': 'Ouverture Réti',
  'Ruy Lopez Opening': 'Partie espagnole',
  'Saragossa Opening': 'Ouverture Saragosse',
  'Scandinavian Defense': 'Défense scandinave',
  'Scotch Game': 'Partie écossaise',
  'Semi Slav Defense': 'Défense semi-slave',
  'Sicilian Defense': 'Défense sicilienne',
  'Slav Defense': 'Défense slave',
  'Tarrasch Defense': 'Défense Tarrasch',
  'Three Knights Opening': 'Ouverture des trois cavaliers',
  'Trompowsky Attack': 'Attaque Trompowsky',
  'Van Geet Opening': 'Ouverture Van Geet',
  'Van t Kruijs Opening': "Ouverture Van 't Kruijs",
  'Vienna Game': 'Partie viennoise',
};
/** « Danish Gambit Declined » : le nom connu, puis « refusé ». */
function nomOuverture(nom: string): string {
  const [, base, suite] = nom.match(/^(.*) (Accepted|Declined)$/) ?? [];
  const fr = OUVERTURES[nom] ?? (base && OUVERTURES[base]);
  if (!fr || OUVERTURES[nom]) return fr ?? nom;
  return `${fr} ${suite === 'Accepted' ? 'accepté' : 'refusé'}${/^(Défense|Partie|Ouverture|Attaque)/.test(fr) ? 'e' : ''}`;
}

/** Du matériel, sans le nommer. */
const MATERIEL = 'du matériel';

function faire(f: Fait): string {
  switch (f.quoi) {
    case 'mat':
      return 'fait échec et mat';
    case 'echec':
      return 'donne échec';
    case 'double':
      return `attaque en même temps ${nommer(f.cibles[0])} et ${nommer(f.cibles[1])}`;
    case 'attaque':
      return `attaque ${nommer(f.cible)}`;
    case 'abri':
      return `met à l'abri ${le(f.piece)}, qui était en danger`;
    case 'protege':
      return `protège ${nommer(f.cible)}`;
    case 'roque':
      return 'éloigne le roi du centre et sort la tour du coin';
    case 'sort':
      return `sort ${le(f.piece)} de sa case de départ`;
  }
}

/** Le même effet, dit de tout un camp : « et attaquent la tour en a8 ». */
function faireAuPluriel(f: Fait): string {
  return faire(f).replace(/^(fait|donne|attaque|met|protège|éloigne|sort)/, (m) => ({ fait: 'font', met: 'mettent', sort: 'sortent' } as Record<string, string>)[m] ?? `${m}nt`);
}

function enumerer(pieces: PieceSymbol[]): string {
  const mots = (['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]).flatMap((p) => {
    const n = pieces.filter((x) => x === p).length;
    if (!n) return [];
    const [nom, article] = NOMS[p];
    if (n === 1) return [`${article === 'la' ? 'une' : 'un'} ${nom}`];
    return [`${['deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'][n - 2]} ${nom}s`];
  });
  return mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : (mots[0] ?? '');
}

const contre = (p: PieceSymbol[]) => (p.length ? ` contre ${enumerer(p)}` : '');
const ensuite = (coup: string, plusTard: boolean) => (plusTard ? `Ensuite, ${coup}` : coup);

export const fr = {
  code: 'fr-CA',
  autreLangue: 'English',
  titreSite: "Analyse de parties d'échecs",
  description: 'Entre ton nom chess.com et vois tes erreurs, partie par partie. Gratuit, sans compte.',
  allerAuContenu: 'Aller au contenu',
  logo: 'Analyse de parties, accueil',
  pied: {
    source: "Parties de l'API publique de chess.com. Site non affilié à chess.com ni à Lichess.",
    credits: 'Crédits et licences',
    analyse: 'Analyse par ',
    plateau: ', plateau et pièces de ',
    mats: '. Les mats sont cherchés avec ',
    themes: '. Les thèmes tactiques sont reconnus avec du code de ',
    photo: '. Photo de ',
    licence: '. Logiciel libre sous licence GPL 3.0, avec une partie sous AGPL 3.0.',
    code: 'Code source',
  },

  notation: (san: string) => san.replace(/^[KQRBN]|(?<==)[QRBN]/g, (l) => LETTRES[l]),
  pour100: (n: number) => `${pourcent.format(n)}\u00a0%`,
  mois: (t: Date) => formatMois.format(t),
  /** Avec l'année quand ce n'est pas l'année en cours. */
  jour: (t: number, maintenant = Date.now()) => premier((new Date(t).getFullYear() === new Date(maintenant).getFullYear() ? formatJour : formatDate).format(t)),
  moment: (t: number) => premier(lier(formatMoment.format(t))),
  heure: (t: number) => lier(formatHeure.format(t)),

  blancs: 'Blancs',
  noirs: 'Noirs',
  /** Pour les lecteurs d'écran, après le nom du joueur. */
  camp,
  niveaux: { revoir: 'À revoir', erreur: 'Erreur', grosse: 'Grosse erreur' },
  notes: {
    meilleur: ['Meilleur coup', 'Meilleurs'],
    bon: ['Bon coup', 'Bons'],
    correct: ['Correct', 'Corrects'],
    revoir: ['À revoir', 'À revoir'],
    erreur: ['Erreur', 'Erreurs'],
    grosse: ['Grosse erreur', 'Grosses erreurs'],
    force: ['Seul coup possible', 'Forcés'],
  },
  erreurs: (n: number) => pluriel(n, 'erreur'),

  accueil: {
    titre: 'Vois tes erreurs, partie par partie',
    chapeau: "Le site va chercher tes parties, les analyse sur ton appareil, t'explique ce que chaque erreur a coûté et te montre le bon coup.",
    apercu: 'Dans cet aperçu, la recherche par nom est bloquée. Essaie une partie célèbre ou colle un PGN plus bas.',
    nom: 'Ton nom chess.com',
    voir: 'Voir mes parties',
    aideNom: 'Ton nom seulement. Aucun mot de passe, aucun compte à créer.',
    nomInvalide: 'Un nom chess.com contient seulement des lettres, des chiffres, des tirets et des barres de soulignement.',
    nomVide: 'Entre ton nom chess.com pour continuer.',
    recentes: 'Tes dernières parties ouvertes',
    pasAnalysee: 'pas encore analysée',
    aRevoir: (n: number) => `${pluriel(n, 'erreur')} à revoir`,
    aucuneErreur: 'aucune erreur',
    recente: (resultat: string, jour: string, etat: string) => `${resultat} le ${jour}, ${etat}`,
    effacer: 'Effacer mon nom et mes analyses de cet appareil',
    exemples: 'Essayer avec une partie célèbre',
    coller: 'Coller une partie jouée ailleurs',
    pgn: 'Partie en format PGN',
    pgnVide: 'Colle une partie pour continuer.',
    analyser: 'Analyser cette partie',
  },
  resultats: { gagne: 'Gagnée', perdu: 'Perdue', nulle: 'Nulle' },
  contre: (nom: string) => `Contre ${nom}`,

  /** Le h reste avec « de », on ne sait pas s'il est aspiré. */
  partiesDe: (nom: string) => `Parties ${/^[aeiouy]/i.test(nom) ? "d'" : 'de '}${nom}`,
  liste: {
    analyser: 'Analyser',
    aucuneErreur: 'Aucune erreur',
    nouvelle: 'Nouvelle',
    classement: (apres: number, avant: number | null) =>
      `Ton classement : ${apres}${avant === null ? '' : apres === avant ? ', inchangé' : apres > avant ? `, ${pluriel(apres - avant, 'point')} de plus` : `, ${pluriel(avant - apres, 'point')} de moins`}`,
    avec: { white: 'Avec les Blancs', black: 'Avec les Noirs' },
    mois: 'Mois',
    precedent: 'Mois précédent',
    suivant: 'Mois suivant',
    actualiser: 'Actualiser',
    verification: 'Vérification',
    demande: 'Je demande tes dernières parties à chess.com.',
    trouvees: (n: number) => (n > 1 ? `${n} nouvelles parties, en haut de la liste.` : 'Ta nouvelle partie est en haut de la liste.'),
    rien: (heure: string, maj: string | null) => `Rien de nouveau à ${heure}.${maj ? ` La liste de chess.com date de ${maj}.` : ''}`,
    attends: ['Tu viens de finir une partie? Attends un peu et réessaie, ou ', 'colle ta partie ici', '.'],
    verifie: (heure: string) => `Vérifié à ${heure}.`,
    chargement: 'Chargement des parties',
    reessayer: 'Réessayer',
    variantes: (n: number) => `${pluriel(n, 'partie')} de variante (Chess960 et autres) ${n > 1 ? 'ne sont pas affichées' : "n'est pas affichée"}.`,
    vide: 'Aucune partie à analyser ce mois-ci. Choisis un autre mois.',
    plus: (n: number) => `Afficher plus de parties (${n} de plus)`,
    compte: (n: number) => `${pluriel(n, 'partie')} ce mois. Choisis celle que tu veux comprendre.`,
  },
  bilan: {
    ouvrir: 'Voir mon bilan',
    ouvrirAide: 'Comment tes parties finissent, tes ouvertures, tes mats ratés et ce que le temps t\'a coûté.',
    titre: (nom: string) => `Bilan ${/^[aeiouy]/i.test(nom) ? "d'" : 'de '}${nom}`,
    retour: 'Retour à la liste',
    periode: 'Période',
    periodes: { recentes: '500 dernières parties', 30: '30 derniers jours', 90: '90 derniers jours', dates: 'Dates au choix' },
    genre: 'Parties',
    genres: { toutes: 'Classées et amicales', classees: 'Classées seulement', amicales: 'Amicales seulement' },
    du: 'Du',
    au: 'Au',
    datesInversees: 'La date de fin est avant la date de début.',
    lecture: (n: number) => `Lecture de tes parties. ${pluriel(n, 'partie')} pour l'instant.`,
    portee: (n: number, debut: number, fin: number) => {
      const [de, a] = [debut, fin].map((t) => premier(formatDate.format(t)));
      return `${pluriel(n, 'partie finie', 'parties finies')}, ${de === a ? `le ${de}` : `du ${de} au ${a}`}.`;
    },
    mode: 'Tout est compté dans tes parties, rien n\'est estimé. Appuie sur une ligne pour voir les parties.',
    coupee: 'Le bilan s\'arrête aux 500 parties les plus récentes. Pour voir les autres, choisis des dates plus courtes.',
    moisLimites: 'Le site a cherché dans tes 24 derniers mois de jeu.',
    sansVariantes: 'Les parties de variante (Chess960 et autres) ne sont pas comptées.',
    peu: (n: number) => `${pluriel(n, 'partie')}, ce n'est pas assez pour conclure. Ces chiffres disent seulement ce qui est arrivé.`,
    vide: 'Aucune partie finie pour ces choix. Essaie une autre période.',
    resultats: 'Tes résultats',
    issues: { gagne: 'Gagnées', nulle: 'Nulles', perdu: 'Perdues' },
    fins: 'Comment finissent tes parties',
    quand: { gagne: 'Quand tu gagnes', perdu: 'Quand tu perds', nulle: 'Quand la partie est nulle' },
    /** Dit toujours qui : « L'autre abandonne » ou « Tu abandonnes ». */
    facons: {
      gagne: { checkmated: 'Tu fais mat', resigned: "L'autre abandonne", timeout: "L'autre n'a plus de temps", abandoned: "L'autre quitte la partie" },
      perdu: { checkmated: "L'autre fait mat", resigned: 'Tu abandonnes', timeout: 'Tu n\'as plus de temps', abandoned: 'Tu quittes la partie' },
      nulle: { agreed: "D'un commun accord", repetition: 'Même position trois fois', stalemate: 'Pat', insufficient: 'Plus assez de pièces pour faire mat', '50move': 'Règle des 50 coups', timevsinsufficient: 'Temps écoulé, mais pas assez de pièces pour faire mat' },
    } as Record<'gagne' | 'perdu' | 'nulle', Record<string, string>>,
    autreFin: 'Autre fin',
    mats: 'Les mats que tu as ratés',
    calcul: (faites: number, sur: number) => `Lecture des positions, ${faites} parties sur ${sur}.`,
    calculRate: 'La lecture des positions n\'a pas marché sur cet appareil.',
    enUn: 'Mats en 1',
    enDeux: 'Mats en 2',
    rates: (n: number, sur: number) => `${pluriel(n, 'raté')} sur ${pluriel(sur, 'occasion')}`,
    sansOccasion: 'aucune occasion',
    toutJoue: (sur: number) => (sur > 1 ? `les ${sur} occasions jouées` : 'la seule occasion jouée'),
    aideMats: 'Une occasion, c\'est une position où le mat était forcé, quoi que l\'autre joue. C\'est prouvé avec les règles du jeu. Ça ne veut pas dire que tu as perdu la partie à cause de ça.',
    illisibles: (n: number) => `${pluriel(n, 'partie')} n'${n > 1 ? 'ont' : 'a'} pas pu être lue${n > 1 ? 's' : ''} et ne compte${n > 1 ? 'nt' : ''} pas ici.`,
    mat: (en: 1 | 2, coup: number) => `mat en ${en}, coup ${coup}`,
    temps: 'Ce que le temps t\'a coûté',
    auTemps: 'Défaites au temps',
    enAvance: 'Avec une avance en pièces',
    pointsEnTout: (n: number, sur: number, tout: number) =>
      sur === tout ? `${pluriel(n, 'point')} de classement perdu${n > 1 ? 's' : ''} dans ${tout > 1 ? 'ces parties' : 'cette partie'}.` : `${pluriel(n, 'point')} de classement perdu${n > 1 ? 's' : ''} dans ${sur} de ces ${tout} parties. Pour les autres, c'est une partie amicale, ou on ne peut pas le vérifier.`,
    pointsInconnus: 'Les points perdus ne sont pas connus : ce sont des parties amicales, ou on ne peut pas les vérifier.',
    aideAvance: 'Une avance, c\'est au moins 5 points de pièces de plus que l\'autre à la dernière position, la valeur d\'une tour. La dame vaut 9, la tour 5, le fou et le cavalier 3, le pion 1. Ça ne dit pas que la position était gagnée.',
    aucuneAuTemps: 'Aucune défaite au temps.',
    points: (n: number) => (n > 1 ? `${n} points perdus` : `${n} point perdu`),
    ouvertures: 'Tes ouvertures',
    avec: { white: 'Avec les Blancs', black: 'Avec les Noirs' },
    aideOuvertures: 'Ces chiffres disent ce qui est arrivé. Ils ne disent pas quelle ouverture travailler : même sur quelques dizaines de parties, un écart est souvent du hasard.',
    moins: 'Moins de 20 parties, pas assez pour conclure',
    sansNom: 'Sans nom d\'ouverture',
    compte: (g: number, n: number, p: number) => `${pluriel(g, 'gagnée')}, ${pluriel(n, 'nulle')}, ${pluriel(p, 'perdue')}`,
    toutesOuvertures: (n: number) => `Afficher les ${n} autres ouvertures`,
    uneOuverture: 'Afficher une autre ouverture',
    aucuneCouleur: 'Aucune partie de cette couleur.',
    plus: (n: number) => `Afficher plus de parties (${n} de plus)`,
    ouverture: nomOuverture,
  },
  raisons: {
    checkmated: 'par mat',
    resigned: 'par abandon',
    timeout: 'au temps',
    abandoned: 'partie quittée',
    agreed: "d'un commun accord",
    repetition: 'par répétition',
    stalemate: 'par pat',
    insufficient: 'matériel insuffisant',
    '50move': 'règle des 50 coups',
    timevsinsufficient: 'temps contre matériel insuffisant',
  } as Record<string, string>,
  cadence: {
    jours: (n: number) => `${pluriel(n, 'jour')} par coup`,
    minutes: (n: number) => `${String(n).replace('.', ',')} min`,
    secondes: (n: number) => `${n} s`,
  },

  problemes: {
    introuvable: "chess.com ne trouve pas ce nom. Vérifie l'orthographe.",
    occupe: 'chess.com reçoit trop de demandes. Réessaie dans une minute.',
    serveur: (statut: string) => `chess.com a répondu avec une erreur (${statut}). Réessaie plus tard.`,
    reseau: 'Impossible de joindre chess.com. Vérifie ta connexion et réessaie.',
    inconnu: 'Quelque chose a mal tourné. Recharge la page et réessaie.',
    nomInvalide: 'Ce nom chess.com ne semble pas valide.',
    apercu: 'Cet aperçu ne peut pas appeler chess.com. La recherche marchera sur le vrai site.',
    aucunePartie: (nom: string) => `${nom} n'a encore aucune partie terminée sur chess.com.`,
    illisible: 'Partie illisible',
    sansCoup: 'Cette partie ne contient aucun coup à analyser.',
    moteur: "L'analyse s'est arrêtée. Le moteur n'a pas pu continuer sur cet appareil.",
  },
  pgn: {
    lien: "C'est un lien, pas une partie. Copie plutôt le texte de la partie, le PGN, ou entre ton nom chess.com plus haut.",
    variante: (nom: string) => `Cette partie est une variante (${nom}). Le site analyse seulement les échecs classiques.`,
    plusieurs: "Il y a plus d'une partie dans ce texte. Colle une seule partie à la fois.",
    illisible: "Ce texte n'est pas une partie lisible. Copie le PGN au complet et réessaie.",
    vide: 'Cette partie ne contient aucun coup.',
    sansResultat: "Cette partie n'a pas de résultat. Le site analyse seulement les parties terminées. Colle le PGN au complet, avec le résultat à la fin.",
  },

  revue: {
    versAccueil: "Retour à l'accueil",
    versListe: 'Retour à la liste',
    versBilan: 'Retour au bilan',
    // Un mat raté, ouvert à partir du bilan du compte.
    matLa: (en: 1 | 2) => `Il y avait un mat en ${en}`,
    trouveMat: (coup: string, en: 1 | 2) => `Dans la partie, tu as joué ${coup}. Trouve ${en === 1 ? 'le coup qui fait mat' : 'le premier coup du mat'} sur le plateau.`,
    pasMat: (en: 1 | 2): string => (en === 1 ? 'Ce coup ne fait pas mat. Essaie encore.' : "Ce coup ne force pas le mat en 2. L'autre peut s'en sortir. Essaie encore."),
    voirMat: 'Voir le mat',
    faitMat: (coup: string) => `${coup} fait mat.`,
    forceMat: (coup: string, reponse: string, mat: string) => `Après ${coup}, l'autre ne peut plus éviter le mat au coup suivant. Par exemple, ${reponse} puis ${mat}.`,
    leMat: 'Le mat',
    voirSuiteMat: 'Voir la suite',
    suiteMat: "Une suite qui mène au mat. L'autre peut répondre autrement, le mat arrive quand même au coup suivant.",
    collee: 'Partie collée.',
    entre: (blancs: string, noirs: string) => `${blancs} contre ${noirs}`,
    exemple: (detail: string) => `Partie historique donnée en exemple. ${detail}.`,
    detail: (resultat: 'gagne' | 'perdu' | 'nulle', couleur: Couleur, raison: string, cadence: string) =>
      `${[{ gagne: 'Tu as gagné', perdu: 'Tu as perdu', nulle: 'Partie nulle' }[resultat], couleur === 'white' ? 'avec les Blancs' : 'avec les Noirs', raison].filter(Boolean).join(' ')}. ${cadence}.`,
    voirSurChessCom: 'Voir sur chess.com',
    debut: 'Début',
    fin: 'Fin',
    reculer: 'Reculer',
    avancer: 'Avancer',
    precedente: 'Erreur précédente',
    suivante: 'Erreur suivante',
    premiere: 'Première erreur',
    bilan: 'Revoir le bilan',
    mesErreurs: 'Mes erreurs',
    sesErreurs: 'Ses erreurs',
    joueurSuivi: 'Joueur suivi',
    precision: 'La précision suit la formule publique de Lichess. Elle sera différente de celle de chess.com.',
    coupAffiche: 'Le coup affiché',
    tousLesCoups: 'Tous les coups',
    mat: 'Mat',
    rang: (n: number, sur: number) => `${n} sur ${sur}`,
    rangCache: 'Erreur ',
    toi: 'Toi',
    lui: "L'autre",
    tableau: 'Nombre de coups de chaque note, pour chaque joueur',
    lignePrecision: 'Précision',
    precisionVide: 'Aucune',
    courbe: (qui: Sujet) => `${chancesDe(qui)} pendant la partie`,
    /** Points gagnés ou perdus par rapport au coup d'avant. */
    ecart: (n: number) => `${Math.abs(n)} ${Math.abs(n) > 1 ? 'points' : 'point'} ${n < 0 ? 'de moins' : 'de plus'}`,
    /** Pour les lecteurs d'écran : où sont les pièces. */
    pieces: (blancs: [PieceSymbol, string][], noirs: [PieceSymbol, string][]) =>
      `Position. Blancs : ${placer(blancs)}. Noirs : ${placer(noirs)}.`,
    avancement: "Avancement de l'analyse",
    preparation: "Préparation de l'analyse",
    enCours: (pour100: number, reste: string) => `Analyse en cours, ${pour100} %${reste}`,
    presqueFini: ', presque fini',
    encoreSecondes: (n: number) => `, encore environ ${n} secondes`,
    encoreMinutes: (n: number) => `, encore environ ${pluriel(n, 'minute')}`,
    relancer: "Relancer l'analyse",
    // La carte du coup.
    ilFallait: 'Il fallait jouer ',
    prefere: 'Stockfish préfère ',
    choisi: 'Le coup choisi par Stockfish. ',
    force: "Aucun autre coup n'était permis.",
    voirPourquoi: 'Voir pourquoi',
    voirBon: 'Voir le bon coup',
    voirPrefere: 'Voir le coup préféré',
    bonsCoups: 'Bons coups possibles',
    compare: 'Stockfish compare les coups possibles.',
    seulBon: "Stockfish ne voit qu'un seul bon coup ici. Les autres font perdre plus de chances.",
    coupJoue: 'joué',
    /** Sous le titre d'un coup que la personne n'a pas joué. */
    sonCoup: (erreur: boolean): string => (erreur ? "C'est une erreur de ton adversaire. Voici comment en profiter." : "C'est un coup de ton adversaire."),
    tuLasJoue: "C'est ce que tu as joué.",
    tuAsJoue: (coup: string) => `Dans la partie, tu as joué ${coup}.`,
    voirTaReponse: 'Voir ta réponse',
    /** Ce que l'adversaire avait de mieux. Fermé au départ : ce n'est pas un conseil pour la personne. */
    alaPlace: 'Ce que ton adversaire pouvait jouer de mieux',
    sesChances: 'Les pourcentages sont ses chances de gagner, pas les tiennes.',
    sesErreursTitre: 'Les erreurs de ton adversaire',
    deLui: 'ton adversaire',
    passent: (qui: Sujet, avant: string, apres: string) => `${chancesDe(qui)} passent de ${avant} à ${apres}.`,
    dejaJouee: (qui: Sujet, reste: string) => `La partie était déjà jouée. ${chancesDe(qui)} restent à ${reste}.`,
    minime: "L'écart entre les deux est minime.",
    matDejaForce: (qui: Sujet) => `${maj(v(enFace(qui), 'avais', 'avait', 'avaient'))} déjà un mat forcé. Ce coup ne change pas le résultat.`,
    dejaPerdue: (qui: Sujet): string => (qui === 'lui' ? 'La partie était déjà gagnée pour toi selon Stockfish.' : 'La partie était déjà perdue selon Stockfish.'),
    // Une suite de Stockfish.
    avec: (coup: string) => `Avec ${coup}`,
    apres: (coup: string) => `Après ${coup}`,
    suite: 'La suite calculée par Stockfish. Avance pour la voir coup par coup.',
    revenir: 'Revenir à la partie',
    revenirExercice: "Revenir à l'exercice",
    // Le bilan.
    depart: 'Position de départ',
    patience: 'Tu peux déjà rejouer la partie pendant que ça calcule.',
    aRetenir: 'À retenir de cette partie',
    // Une partie perdue sur chess.com : les vrais points perdus, et le coup où ça bascule.
    coupDesPoints: "Le coup qui t'a coûté tes points",
    coupTournant: 'Le coup où la partie a basculé',
    pointsPerdus: (n: number) => (n > 1 ? `${n} points perdus` : '1 point perdu'),
    passeDe: (type: string, avant: number, apres: number) => `Ton classement chess.com ${typeDe(type)}passe de ${avant} à ${apres} avec cette défaite.`,
    basculeA: 'La partie bascule à ',
    chute: (avant: string, apres: string) => `. Tes chances de gagner passent de ${avant} à ${apres}, et tu ne reviens plus à égalité.`,
    pasUnSeul: 'Les points viennent de la défaite au complet, pas de ce coup à lui seul.',
    voirCeCoup: 'Voir ce coup',
    aucunTournant: 'Stockfish ne montre pas de coup qui fait clairement basculer cette partie à lui seul.',
    jamaisPerdant: (chances: string, raison: string) =>
      `Tu n'étais pas en train de perdre. À la dernière position, tu avais encore ${chances} de chances de gagner selon Stockfish.${({ timeout: ' Tu as perdu au temps.', resigned: ' Tu as abandonné.', abandoned: ' Tu as quitté la partie.' } as Record<string, string>)[raison] ?? ''}`,
    sansErreur: (coups: number) => `Aucune erreur à revoir sur ${pluriel(coups, 'coup')}.`,
    total: (n: number, coups: number) => `${pluriel(n, 'erreur')} à revoir sur ${pluriel(coups, 'coup')}.`,
    moment: (n: number, sur: number, quand: 'debut' | 'milieu' | 'fin') => {
      const ou = { debut: 'dans les dix premiers coups', milieu: 'entre le coup 11 et le coup 25', fin: 'après le coup 25' }[quand];
      return n === sur ? `Elles arrivent toutes ${ou}.` : `${n} sur ${sur} arrivent ${ou}.`;
    },
    sesOccasions: (n: number) => (n === 1 ? 'Une fois, son erreur suit une des tiennes.' : `${n} fois, son erreur suit une des tiennes.`),
    occasions: (n: number) =>
      n === 1 ? "Une fois, l'erreur suit une erreur de l'autre joueur : une occasion ratée." : `${n} fois, l'erreur suit une erreur de l'autre joueur : des occasions ratées.`,
    conseil: 'Conseil. ',
    pires: (n: number): string => (n > 1 ? 'Les coups qui ont coûté le plus cher' : 'Le coup à revoir'),
    matPermis: 'mat permis',
    matManque: 'mat manqué',
    deA: (avant: string, apres: string) => `${avant} à ${apres}`,
    entrainer: "M'entraîner sur ces erreurs",
    // L'entraînement.
    voirReponse: 'Voir la réponse',
    arreter: 'Arrêter',
    coupDeStockfish: 'Le coup de Stockfish est ',
    oui: (coup: string) => `Oui, ${coup}`,
    ouiAussi: (coup: string) => `Oui, ${coup} est bon aussi`,
    cestLeCoup: "C'est le coup de Stockfish. ",
    reponse: 'La réponse',
    aJouer: (qui: Sujet) => (qui === 'tu' ? "C'est à toi de jouer" : qui === 'lui' ? 'Joue à la place de ton adversaire' : `C'est aux ${qui === 'white' ? 'Blancs' : 'Noirs'} de jouer`),
    verificationDe: (coup: string) => `Vérification de ${coup}`,
    pas: (coup: string) => `Pas ${coup}`,
    regarde: 'Stockfish regarde ton coup.',
    memeCoup: "C'est le coup joué dans la partie. Cherche autre chose.",
    rate: 'Ce coup coûte aussi des chances de gagner. Essaie encore.',
    trouveMieux: (coup: string) => `Dans la partie, le coup était ${coup}. Trouve mieux sur le plateau.`,
    coupInvalide: 'Ce coup ne se joue pas dans cette position.',
    coupVide: 'Écris un coup pour continuer.',
    tonCoup: 'Ton coup, par exemple Cf3 ou g1f3',
    verifier: 'Vérifier',
    ecrire: 'Écrire le coup au clavier',
    // Les fiches.
    fiche: (titre: string) => `Fiche : ${titre}`,
    exercer: "S'exercer sur Lichess",
    lireSur: (site: string) => `En lire plus sur ${site}`,
  },

  histoire: {
    /** « Tes 5 grosses erreurs ». `coupe` : il y en a d'autres aussi graves. */
    titre(niveau: 'grosse' | 'erreur' | 'revoir', n: number, qui: Sujet, coupe: boolean): string {
      const aQui = qui === 'tu' ? '' : ` ${de(qui)}`;
      if (niveau === 'revoir') return `${pluriel(n, 'coup')}${aQui} à revoir`;
      const quoi = coupe ? 'plus grosses erreurs' : niveau === 'grosse' ? (n > 1 ? 'grosses erreurs' : 'grosse erreur') : n > 1 ? 'erreurs' : 'erreur';
      if (n === 1) return qui === 'tu' ? `${niveau === 'grosse' ? 'Ta' : 'Ton'} ${quoi}` : `${niveau === 'grosse' ? 'La ' : "L'"}${quoi}${aQui}`;
      return `${qui === 'tu' ? 'Tes' : 'Les'} ${n} ${quoi}${aQui}`;
    },
    aucune: 'Aucune erreur',
    recherche: 'Analyse de la partie',
    tuAs: (c: Couleur) => `Tu as ${camp(c)}`,
    voirCote: (c: Couleur) => `Voir ${camp(c)}`,
    toutVoir: "Toute l'analyse",
    toutVoirAide: "Toute l'analyse : la liste des coups, le graphique et les conseils",
    revenir: 'Erreur par erreur',
    etapes: 'Les erreurs de cette partie',
    attente: 'Recherche des erreurs',
    attenteTexte: "La première erreur s'ouvre ici dès que c'est prêt.",
    echec: "L'analyse s'est arrêtée",
    /** « Coup 4, tu perds un cavalier ». */
    titreErreur(coup: number, m: Motif, qui: Sujet): string {
      const lui = enFace(qui);
      const quoi = ((): string => {
        switch (m.quoi) {
          case 'matPermis': return `${v(qui, 'laisses', 'laisse', 'laissent')} un mat en ${m.en}`;
          case 'matManque': return `${v(qui, 'rates', 'rate', 'ratent')} un mat en ${m.en}`;
          case 'perte': return `${v(qui, 'perds', 'perd', 'perdent')} ${m.perdues.length ? enumerer(m.perdues) + contre(m.gagnees) : MATERIEL}`;
          case 'gain': return `${v(qui, 'pouvais', 'pouvait', 'pouvaient')} gagner ${m.gagnees.length ? enumerer(m.gagnees) + contre(m.perdues) : MATERIEL}`;
          case 'reprise': return `${v(qui, 'ne reprends pas tout', 'ne reprend pas tout', 'ne reprennent pas tout')}`;
          case 'bascule':
            switch (m.bilan) {
              case 'grosPerdu': return `${v(qui, 'perds', 'perd', 'perdent')} presque tout ${possessif(qui)[0]} avantage`;
              case 'egalise': return `${v(qui, 'perds', 'perd', 'perdent')} ${possessif(qui)[0]} avantage`;
              case 'renverse': return `l'avantage passe ${qui === 'tu' ? "à l'autre" : a(lui)}`;
              case 'egalPerdu': return `${qui === 'tu' ? "l'autre prend" : v(lui, 'prends', 'prend', 'prennent')} l'avantage`;
              case 'reste': return `${v(qui, 'perds', 'perd', 'perdent')} une partie de ${possessif(qui)[0]} avantage`;
              case 'pire': return `${v(qui, 'prends', 'prend', 'prennent')} plus de retard`;
              default: return `${v(qui, 'perds', 'perd', 'perdent')} des chances`;
            }
        }
      })();
      return `Coup ${coup}, ${quoi}`;
    },
    /** Le texte se coupe autour des deux chiffres, pour les mettre en valeur. */
    chances: (qui: Sujet): [string, string, string] => [`${chancesDe(qui)} : `, ' avant, ', ' après.'],
    essayer: (qui: Sujet): string => (qui === 'tu' ? 'À toi, trouve mieux' : 'Trouve mieux'),
    suivante: 'Erreur suivante',
    aLaFin: 'Voir la fin',
    precedente: 'Erreur précédente',
    aToi: (coup: number, qui: Sujet) => `Coup ${coup}, ${qui === 'tu' ? "c'est à toi" : `aux ${qui === 'white' ? 'Blancs' : 'Noirs'} de jouer`}`,
    encore: 'Essaie encore',
    consigne: (coup: string, qui: Sujet) => `${qui === 'tu' ? `Tu avais joué ${coup}` : `Le coup joué était ${coup}`}. Touche une pièce, puis la case où tu l'envoies.`,
    regarde: (coup: string) => `Stockfish regarde ${coup}.`,
    pasVerifie: (coup: string) => `Stockfish n'a pas pu vérifier ${coup} sur cet appareil. Joue-le encore pour réessayer.`,
    passer: 'Passer',
    pas: (coup: string) => `Pas ${coup}`,
    memeCoup: "C'est le coup joué dans la partie.",
    repondrait: (coup: string, qui: Sujet) => `${qui === 'tu' ? "L'autre répondrait" : `${maj(camp(qui === 'white' ? 'black' : 'white'))} répondraient`} ${coup}. La flèche te le montre.`,
    repond: (coup: string, qui: Sujet) => `${qui === 'tu' ? "L'autre répond" : `${maj(camp(qui === 'white' ? 'black' : 'white'))} répondent`} ${coup}.`,
    coute: 'Ce coup coûte aussi des chances de gagner.',
    essayerEncore: 'Essayer encore',
    leBonCoup: (coup: string) => `Le bon coup : ${coup}`,
    leMeilleur: (coup: string) => `Le meilleur, selon Stockfish, était ${coup}.`,
    garde: (qui: Sujet, avec: string, sans: string) => `${maj(v(qui, 'gardes', 'garde', 'gardent'))} ${avec} de chances de gagner, au lieu de ${sans}.`,
    continuerPartie: 'Continuer la partie',
    // La fin.
    prochaine: 'Pour ta prochaine partie',
    fini: "C'est tout pour cette partie",
    habitudes: {
      fourchette: ['Attention aux fourchettes', "Regarde si une pièce de l'autre peut en attaquer deux des tiennes en même temps."],
      prise: ['Avant de bouger une pièce', "Regarde si l'autre peut la prendre là où elle va."],
      laisse: ['Avant de jouer', "Regarde tout ce que l'autre peut prendre, pas seulement la pièce que tu bouges."],
      attaquee: ["Pense au coup de l'autre", 'Avant de jouer, cherche laquelle de tes pièces il peut attaquer ensuite.'],
      echec: ['Pense à ton roi', "Avant de jouer, cherche tous les échecs que l'autre peut te donner."],
      roi: ['Pense à ton roi', "Avant de jouer, regarde ce que l'autre prépare contre lui."],
      matManque: ["Regarde d'abord tes échecs", 'Un échec peut mener au mat.'],
      capture: ["Regarde d'abord ce que tu peux prendre", 'Vérifie chaque prise avant de choisir ton coup.'],
    } as Record<IdHabitude, [string, string]>,
    auxCoups: (n: number[]) => (n.length === 1 ? `(coup ${n[0]})` : `(coups ${n.slice(0, -1).join(', ')} et ${n.at(-1)})`),
    score: (trouves: number, sur: number) =>
      trouves ? (sur === 1 ? 'Tu as trouvé le bon coup.' : `Tu as trouvé ${trouves} bons coups sur ${sur}.`.replace('trouvé 1 bons coups', 'trouvé 1 bon coup')) : "Tu n'as pas encore trouvé de bon coup toi-même.",
    autres: (n: number) => (n === 1 ? "Il y a une autre erreur dans toute l'analyse." : `Il y a ${n} autres erreurs dans toute l'analyse.`),
    rejouer: (n: number) => (n === 1 ? 'Rejouer le coup manqué' : `Rejouer les ${n} coups manqués`),
    revoir: (n: number) => (n === 1 ? "Revoir l'erreur" : `Revoir les ${n} erreurs`),
    manque: (n: number, sur: number) => `Coup manqué ${n} sur ${sur}`,
    sansErreur: 'Rien à corriger ici',
  },
  releve: {
    depuis: (coup: number) => `Depuis le coup ${coup}`,
    tuJoues: "Tu joues, l'autre répond",
    consigne: "Tu peux aller jusqu'au mat, et annuler autant de fois que tu veux. L'autre, c'est Stockfish, et il joue très fort.",
    reflechit: (coup: string) => `${coup}, l'autre réfléchit`,
    vaRepondre: "L'autre réfléchit",
    repond: (coup: string) => `L'autre joue ${coup}. À toi`,
    coups: (ligne: string) => `Depuis ta reprise : ${ligne}`,
    gagne: 'Échec et mat, tu gagnes',
    perdu: 'Échec et mat, tu perds',
    nulle: 'Partie nulle',
    raisonNulle: { stalemate: "Celui qui doit jouer n'a plus aucun coup permis, et son roi n'est pas en échec. C'est un pat.", repetition: 'La même position est arrivée trois fois.', insufficient: 'Il ne reste plus assez de pièces pour faire mat.', '50move': 'Cinquante coups ont passé sans prise ni coup de pion.' },
    indice: 'Donne-moi un indice',
    calcule: 'Stockfish calcule',
    regardePiece: (c: Cible) => `Regarde ${nommer(c)}. C'est la pièce à jouer.`,
    voirMeilleur: 'Voir le meilleur coup',
    meilleur: (coup: string) => `Le meilleur coup : ${coup}, selon Stockfish. Joue-le, ou essaie autre chose.`,
    jouer: 'Jouer ce coup',
    annuler: 'Annuler',
    recommencer: 'Recommencer',
    recommencerDici: "Recommencer d'ici",
    pasRepondu: "Stockfish n'a pas pu répondre sur cet appareil.",
    pasIndice: "Stockfish n'a pas pu calculer cette position sur cet appareil. Aucun coup ne s'affiche, parce qu'il ne serait pas vérifié.",
    reessayer: 'Réessayer',
    promotion: 'Ton pion devient',
    pieces: { q: 'Dame', r: 'Tour', b: 'Fou', n: 'Cavalier' },
  },

  explication: {
    materiel: MATERIEL,
    coup(c: CoupADire): string {
      if (c.roque) return c.roque === 'grand' ? 'grand roque' : 'petit roque';
      const verbe = c.prend ? (c.prise ? `prend ${le(c.prise)} en` : 'prend en') : 'va en';
      return `${le(c.piece)} ${verbe} ${c.case}${c.promotion ? ` et devient ${NOMS[c.promotion][0]}` : ''}`;
    },
    effet: (faits: Fait[]) => `Ce coup ${faits.map(faire).join(' et ')}.`,
    faisaitMat: (coup: string) => `${coup} faisait mat tout de suite.`,
    forcaitMat: (coup: string, n: number) => `${coup} forçait le mat en ${n} coups.`,
    reprend: (coup: string, qui: Sujet, quoi: PieceSymbol[] | null) => `Dans la suite de ${coup}, ${v(qui, 'reprends', 'reprend', 'reprennent')} ${quoi ? enumerer(quoi) : MATERIEL}.`,
    gagne: (coup: string, qui: Sujet, quoi: PieceSymbol[] | null, pour: PieceSymbol[] = []) =>
      `Dans la suite de ${coup}, ${v(qui, 'gagnes', 'gagne', 'gagnent')} ${quoi ? enumerer(quoi) + contre(pour) : MATERIEL}.`,
    permetMat: 'Ce coup permet le mat.',
    // `qui` a joué le coup expliqué. La réponse vient de l'autre joueur.
    matAvec: (qui: Sujet, coup: string) => `${maj(v(enFace(qui), 'peux faire', 'fait', 'font'))} mat avec ${coup}.`,
    matForce: (qui: Sujet, coup: string, n: number) => `${maj(v(enFace(qui), 'peux', 'peut', 'peuvent'))} forcer le mat en ${n} coups. Ça commence par ${coup}.`,
    /** La réponse à ce coup, avec ce qu'elle prend ou ce qu'elle fait. */
    reponse(qui: Sujet, coup: string, prise: (Cible & { vientDeJouer: boolean }) | null, faits: Fait[]): string {
      if (qui === 'lui') {
        const suite = prise ? [`prend ${prise.vientDeJouer ? `${le(prise.piece)} qui vient de jouer` : nommer(prise)}`] : faits.slice(0, 2).map(faire);
        return `Ta meilleure réponse est ${coup}${suite.length ? `, qui ${suite.join(' et ')}` : ''}.`;
      }
      const debut = `${maj(v(enFace(qui), 'réponds', 'répond', 'répondent'))} ${coup}`;
      const lie = (f: Fait) => (qui === 'tu' ? faire(f) : faireAuPluriel(f));
      if (prise) return `${debut} et ${qui === 'tu' ? 'prend' : 'prennent'} ${prise.vientDeJouer ? `${le(prise.piece)} qui vient de jouer` : nommer(prise)}.`;
      const [un, deux] = faits;
      if (!un) return `${debut}.`;
      if (un.quoi === 'echec') return deux ? `${debut}, ${lie(un)} et ${lie(deux)}.` : `${debut}, avec échec.`;
      return `${debut} et ${lie(un)}.`;
    },
    laissePasserMat: (qui: Sujet): string => (qui === 'lui' ? 'Ton adversaire laisse passer un mat forcé.' : 'Ce coup laisse passer un mat forcé.'),
    perd: (qui: Sujet) => `Dans la suite, ${v(qui, 'perds', 'perd', 'perdent')} ${MATERIEL}.`,
    aPerdu: (qui: Sujet, quoi: PieceSymbol[], pour: PieceSymbol[]) => `Au bout de la suite, ${v(qui, 'as perdu', 'a perdu', 'ont perdu')} ${enumerer(quoi)}${contre(pour)}.`,
    reprendPasTout: (qui: Sujet) => `${maj(v(qui, 'ne reprends pas tout', 'ne reprend pas tout', 'ne reprennent pas tout'))} ce que ${v(enFace(qui), 'viens', 'vient', 'viennent')} de prendre.`,
    rateGain: (qui: Sujet) => `${maj(v(qui, 'rates', 'rate', 'ratent'))} un gain.`,
    plusDeRoque: (qui: Sujet) => `${maj(v(qui, 'ne peux plus', 'ne peut plus', 'ne peuvent plus'))} roquer.`,
    /** Quand rien ne se perd : ce qui change dans la partie. Null quand on ne sait pas dire mieux. */
    rienPerdu: (auBout: boolean, qui: Sujet, bilan: Bascule | null) =>
      `${qui === 'lui' ? (auBout ? 'Au bout de la suite, tu ne gagnes pas de pièce' : 'Tu ne gagnes pas de pièce tout de suite') : auBout ? "Au bout de la suite, rien n'est perdu" : "Rien n'est perdu tout de suite"}, mais ${bilan ? basculer(bilan, qui) : `la position devient ${changePour(qui)}`}.`,
    moinsBonne: (qui: Sujet) => `La position devient ${changePour(qui)} selon Stockfish.`,
  },

  /** Ce que la recherche de thèmes et de menaces ajoute. `plusTard` : pas tout de suite, au coup suivant. */
  idees: {
    fourchette(coup: string, cibles: Cible[], echec: boolean, plusTard: boolean): string {
      const noms = cibles.map(nommer);
      const quoi = echec ? `donne échec et attaque ${noms[0]} en même temps` : `attaque en même temps ${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`;
      return `${ensuite(coup, plusTard)} ${quoi} : c'est une fourchette.`;
    },
    cestUneFourchette: "C'est une fourchette.",
    echecDecouvert: (coup: string, part: PieceSymbol, derriere: Cible, plusTard: boolean) =>
      `${plusTard ? 'Ensuite, avec' : 'Avec'} ${coup}, ${le(part)} s'écarte et c'est ${nommer(derriere)} qui donne échec : c'est un échec à la découverte.`,
    decouverte: (coup: string, part: PieceSymbol, derriere: Cible, cible: Cible, plusTard: boolean) =>
      `${plusTard ? 'Ensuite, avec' : 'Avec'} ${coup}, ${le(part)} s'écarte et ouvre la ligne ${du(derriere.piece)} en ${derriere.case} vers ${nommer(cible)} : c'est une attaque à la découverte.`,
    defenseur: (coup: string, prise: PieceSymbol, protegee: Cible, plusTard: boolean) =>
      `${ensuite(coup, plusTard)} prend ${le(prise)} qui protégeait ${nommer(protegee)}.`,
    ilProtegeait: (protegee: Cible) => `La pièce prise protégeait ${nommer(protegee)}.`,
    menaceMat: (coup: string, n: number) => (n > 1 ? `menace mat en ${n} coups, avec ${coup}` : `menace de faire mat avec ${coup}`),
    menacePrise: (cible: Cible) => `menace de prendre ${nommer(cible)}`,
    menaceGain: (coup: string, quoi: PieceSymbol[]) => `menace ${coup}, qui gagnerait ${enumerer(quoi)}`,
    adversaireMenace: (qui: Sujet, coup: string, menace: string) =>
      qui === 'lui' ? `Ta meilleure réponse est ${coup}, qui ${menace}.` : `${maj(v(enFace(qui), 'réponds', 'répond', 'répondent'))} ${coup}${qui === 'tu' ? ` et ${menace}` : `. Ce coup ${menace}`}.`,
    bonCoupMenace: (menace: string) => `Ce coup ${menace}.`,
    mauvaisePrise: (memePiece: boolean): string => (memePiece ? "C'était la bonne prise, mais pas avec le bon pion." : "C'était la bonne prise, mais pas avec la bonne pièce."),
    roiSort: (qui: Sujet, coup: string) => `Dans la suite, ${qui === 'tu' ? 'ton roi' : `le roi ${de(qui)}`} joue ${coup} et ${v(qui, 'ne peux plus', 'ne peut plus', 'ne peuvent plus')} roquer.`,
    dameTot: (qui: Sujet) => `${maj(v(qui, 'sors', 'sort', 'sortent'))} la dame alors qu'il reste d'autres pièces à sortir.`,
    pionInutile: (qui: Sujet) => `${maj(v(qui, 'pousses', 'pousse', 'poussent'))} un pion au lieu de sortir une pièce.`,
    pionCentre: (qui: Sujet) => `${maj(v(qui, 'pousses', 'pousse', 'poussent'))} un pion de côté au lieu de jouer au centre.`,
    position: direPosition,
    pieceRejouee: (qui: Sujet, piece: PieceSymbol) => `${maj(v(qui, 'rejoues', 'rejoue', 'rejouent'))} ${le(piece)} déjà sorti au lieu de sortir une autre pièce.`,
  },

  conseils: {
    mats: (n: number, sur: number) => `${pluriel(n, 'erreur')} sur ${sur} permet${n > 1 ? 'tent' : ''} un mat. Avant de jouer, regarde tous les échecs que l'autre peut donner.`,
    prises: (n: number, sur: number) => `${pluriel(n, 'erreur')} sur ${sur} perdent du matériel dès la réponse de l'autre. Avant de jouer, regarde ce qu'il peut prendre.`,
    occasions: (n: number, sur: number) => `${pluriel(n, 'erreur')} sur ${sur} suivent une erreur de l'autre. Après chacun de ses coups, demande-toi ce qu'il vient de changer.`,
  },

  /** Titre, puis deux ou trois phrases. Écrites pour ce site. Les sources sont dans `lib/fiches.ts`. */
  fiches: {
    developpement: ['sortir ses pièces', "Au début, chaque coup compte. Sors tes cavaliers et tes fous d'abord, une pièce à la fois. Rejouer la même pièce ou pousser un pion de côté laisse le temps à l'autre de sortir les siennes."],
    dame: ['la dame sortie trop tôt', "La dame vaut cher, alors elle doit fuir dès qu'une petite pièce l'attaque. L'autre sort ses pièces en la chassant, et toi tu perds des coups. Sors d'abord tes cavaliers et tes fous."],
    centre: ['le centre', "Les cases e4, d4, e5 et d5 sont les plus importantes au début. Un pion au centre prend de la place et ouvre le chemin de tes fous et de ta dame. Une pièce au centre peut aller partout."],
    roque: ['le roque', "Au centre, le roi est facile à attaquer. Le roque le met à l'abri et sort la tour du coin en un seul coup. Dès que le roi bouge, le roque est perdu, alors roque assez tôt."],
    sansDefense: ['les pièces sans défense', "Une pièce que rien ne protège peut se faire prendre gratuitement. Quand tu bouges une pièce, regarde ce qu'elle protégeait. Avant de lâcher ta pièce, vérifie que chacune des tiennes est protégée ou loin du danger."],
    fourchette: ['la fourchette', "Une seule pièce en attaque deux en même temps. L'autre ne peut en sauver qu'une. Le cavalier est le plus dangereux, parce qu'il saute par-dessus les autres. Méfie-toi quand deux de tes pièces sont à un saut de cavalier de la même case."],
    decouverte: ["l'attaque à la découverte", "Une pièce s'écarte et ouvre la ligne d'une autre, placée derrière elle. Les deux peuvent menacer quelque chose en même temps. Regarde toujours ce qu'il y a derrière la pièce que l'autre peut bouger."],
    defenseur: ['prendre le défenseur', "Si une pièce en protège une autre, on peut prendre celle qui protège. L'autre pièce reste alors sans défense. Demande-toi laquelle de tes pièces fait tout le travail."],
    menace: ["ce que l'autre veut faire", "Après chaque coup de l'autre, demande-toi ce qu'il jouerait si tu passais ton tour. S'il gagne quelque chose, règle ça d'abord, ou trouve une menace plus forte."],
    matPermis: ["les échecs de l'autre", "Avant de jouer, regarde tous les échecs que l'autre pourra donner, même ceux qui ont l'air ridicules. Garde une case où ton roi peut s'enfuir."],
    matManque: ['chercher le mat', "Quand le roi de l'autre est à découvert, regarde d'abord tous tes échecs, un par un, puis ses réponses. Il n'en a souvent qu'une ou deux, alors c'est facile à calculer."],
    pionPasse: ['le pion passé', "Aucun pion adverse ne peut plus l'arrêter, ni devant lui, ni sur les colonnes voisines. Fais avancer le tien quand c'est sûr. Bloque celui de l'autre avec une pièce."],
    colonneOuverte: ['la colonne ouverte', "C'est une colonne sans aucun pion. Une tour placée là voit loin et peut entrer dans le camp de l'autre. Quand une colonne s'ouvre, demande-toi qui y mettra une tour en premier."],
    septieme: ["la tour dans le camp de l'autre", "Sur l'avant-dernière rangée, ta tour attaque les pions qui n'ont pas encore bougé et gêne le roi. Cherche une colonne ouverte pour l'y amener."],
    paireDeFous: ['les deux fous', "Ensemble, tes deux fous couvrent les cases blanches et les cases noires. Ne donne pas un fou contre un cavalier sans raison, surtout quand l'autre garde les siens."],
    roi: ['les pions devant ton roi', "Après le roque, les pions devant ton roi le protègent. Un pion ne recule jamais, alors ne les avance que si tu as une bonne raison."],
    temps: ['gagner un coup', "Quand un pion attaque une pièce, elle doit bouger. Pendant ce temps, l'autre avance son plan. Avant de placer une pièce, regarde si un pion peut la chasser."],
    roiActif: ['le roi en finale', "Quand il reste peu de pièces, le roi risque moins de se faire mater. Rapproche-le du centre pour aider tes pions et attaquer ceux de l'autre."],
  } as Record<IdFiche, [string, string]>,
};

function basculer(b: Bascule, qui: Sujet): string {
  const [avais, garde, son] = [v(qui, 'avais', 'avait', 'avaient'), v(qui, 'gardes', 'garde', 'gardent'), possessif(qui)[0]];
  const autre = enFace(qui);
  return {
    grosPerdu: `${qui === 'lui' ? 'le gros avantage de ton adversaire' : `${son} gros avantage`} a presque disparu`,
    egalise: `${avais} l'avantage et la partie est de nouveau égale`,
    renverse: `${avais} l'avantage, et c'est maintenant ${autre === 'tu' ? 'toi qui l\'as' : autre === 'lui' ? 'ton adversaire qui l\'a' : `${camp(autre)} qui l'ont`}`,
    egalPerdu: `la partie était égale et ${v(autre, 'as', 'a', 'ont')} maintenant l'avantage`,
    pire: `${autre === 'tu' ? 'ton avantage' : `l'avantage ${de(autre)}`} est plus grand qu'avant`,
    reste: `${garde} un avantage plus petit qu'avant`,
  }[b];
}

/** Un fait de position. Le coup de l'adversaire ou l'effet du bon coup vient d'être dit juste avant. */
function direPosition(c: Conseil, qui: Sujet): string {
  const [ton, ta] = possessif(qui);
  const autre = enFace(qui);
  switch (c.quoi) {
    case 'pionLaisse': return 'Rien ne défendait ce pion.';
    case 'pionLibre': return 'Rien ne défendait ce pion.';
    case 'chasse': return `Cette pièce doit bouger, et ${v(qui, 'perds', 'perd', 'perdent')} un coup.`;
    case 'chasser': return `${maj(v(autre, 'dois', 'doit', 'doivent'))} bouger cette pièce, et ${v(qui, 'gagnes', 'gagne', 'gagnent')} un coup.`;
    case 'pionPasseAdverse': return `Ce coup donne un pion passé ${a(autre)} en ${c.case} : aucun pion ne peut plus l'arrêter.`;
    case 'pousserPasse': return `Ce coup avance ${ton} pion passé, qu'aucun pion adverse ne peut arrêter.`;
    case 'creerPasse': return `Ce coup ${qui === 'tu' ? 'te' : qui === 'lui' ? 'lui' : 'leur'} donne un pion passé, qu'aucun pion adverse ne peut arrêter.`;
    case 'bloquerPasse': return `Ce coup bloque ${autre === 'tu' ? 'ton pion passé' : `le pion passé ${de(autre)}`} en ${c.case}.`;
    case 'roiDecouvert': return `${maj(v(qui, 'avances', 'avance', 'avancent'))} un pion qui protégeait ${ton} roi.`;
    case 'septieme': return `Ce coup fait entrer ${ta} tour ${autre === 'tu' ? 'dans ton camp' : 'dans le camp adverse'}, sur l'avant-dernière rangée.`;
    case 'colonneOuverte': return `Ce coup place ${ta} tour sur la colonne ${c.colonne}, où il n'y a plus de pion.`;
    case 'retard': return `${maj(v(autre, 'as', 'a', 'ont'))} déjà sorti ${c.lui} cavaliers et fous, et ${seul(qui)} ${c.moi || 'aucun'}.`;
    case 'attaquerCentre': return `Ce coup avance un pion au centre et attaque le pion en ${c.case}.`;
    case 'roiActif': return 'Sans les dames, le roi devient une pièce forte. Ce coup le rapproche du centre.';
    case 'paireDeFous': return `${maj(v(qui, 'échanges', 'échange', 'échangent'))} un fou contre un cavalier. ${maj(v(autre, 'gardes tes', 'garde ses', 'gardent leurs'))} deux fous, et ${seul(qui)} un seul.`;
    case 'meilleureCase': return `En ${c.vers}, ${le(c.piece)} a ${c.m} cases sûres où aller. En ${c.de}, il en a ${c.n || 'zéro'}.`;
    case 'echanger': return `${maj(v(qui, 'as', 'a', 'ont'))} plus de matériel. Échanger des pièces rend la partie plus simple.`;
  }
}

/** Après une erreur de `qui`. Quand c'est l'adversaire, c'est une bonne nouvelle pour la personne. */
const changePour = (qui: Sujet): string => (qui === 'lui' ? 'meilleure pour toi' : qui === 'tu' ? 'moins bonne pour toi' : `moins bonne pour les ${qui === 'white' ? 'Blancs' : 'Noirs'}`);

function chancesDe(qui: Sujet): string {
  if (qui === 'tu') return 'Tes chances de gagner';
  return `Les chances de gagner ${de(qui)}`;
}

export type IdFiche = 'developpement' | 'dame' | 'centre' | 'roque' | 'sansDefense' | 'fourchette' | 'decouverte' | 'defenseur' | 'menace' | 'matPermis' | 'matManque'
  | 'pionPasse' | 'colonneOuverte' | 'septieme' | 'paireDeFous' | 'roi' | 'temps' | 'roiActif';
export type Textes = typeof fr;
