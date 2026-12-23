import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import './styles/jetons.css';
import './styles/site.css';
import { EXEMPLES } from './exemples.ts';
import { analyser, compter, conclure, PROFONDEUR, type Analyse } from './lib/analyse.ts';
import {
  ErreurChessCom,
  lirePartiesDuMois,
  listerMois,
  nettoyerNom,
  texteCadence,
  type Mois,
  type PartieChessCom,
  type PartiesDuMois,
} from './lib/chesscom.ts';
import { garderAnalyse, garderDerniereVue, garderLangue, garderNom, garderRecente, lireAnalyse, lireDerniereVue, lireLangue, lireNom, toutEffacer } from './lib/memoire.ts';
import type { MatRate } from './lib/faits.ts';
import { lireToutes } from './lib/lecteur.ts';
import { chercherMenaces, coupsSansRaison } from './lib/menaces.ts';
import { ouvrirMoteur, type Moteur } from './lib/moteur.ts';
import { assezDePrecedentes, pointsDe, type Classement, type Points } from './lib/points.ts';
import { proposer, type Proposition } from './lib/propositions.ts';
import { lirePeriode, type Filtre, type Genre, type Periode } from './lib/releve.ts';
import { ErreurPgn, estTerminee, finSurEchiquier, lirePgn, lireSuite, type PartieLue } from './lib/partie.ts';
import { APERCU, CODE_SOURCE } from './reglages.ts';
import { ecranAccueil } from './ui/accueil.ts';
import { ecranBilan, type Bilan } from './ui/bilan.ts';
import { choisirLangue, langueActuelle, langueDuNavigateur, T, type Langue } from './textes/index.ts';
import { h } from './ui/dom.ts';
import { cleMois, ecranListe, type ContenuListe, type Suivi } from './ui/liste.ts';
import { ecranHistoire, type Histoire, type PlaceHistoire } from './ui/histoire.ts';
import { ecranRevue, type OptionsRevue, type Place, type Revue } from './ui/revue.ts';
import logoAnglais from './images/logo-en.svg';
import logoFrancais from './images/logo.svg';

const contenu = document.getElementById('contenu')!;

// ---------- mémoire de la visite ----------
let joueur: { nom: string; mois: Mois[] } | null = null;
const moisLus = new Map<string, PartiesDuMois>();
/** Heure du dernier appel à chess.com, par mois. */
const verifies = new Map<string, number>();
/** Parties apparues depuis la dernière visite. Une partie ouverte n'est plus nouvelle. */
const nouvelles = new Set<string>();
/** Rafraîchit la liste affichée. Vide quand l'écran n'est pas la liste du mois le plus récent. */
let actualiserEnDouce: (() => void) | null = null;
const DELAI_AUTO = 60_000;
let revue: Revue | Histoire | null = null;
/** La partie ouverte passe d'« erreur par erreur » à « toute l'analyse » sans se recharger, même avec le bouton Précédent du navigateur. */
let partieOuverte: { adresse: string; montrer: (complete: boolean) => void } | null = null;
/** Le dernier bilan montré. On le garde tel quel, pour y revenir après avoir ouvert une partie. */
let bilan: { nom: string; cle: string; ecran: Bilan; y: number } | null = null;
let moteurs: Moteur[] = [];
/** Redessine l'écran du moment, au même endroit, quand la langue change. */
let redessiner: () => void = () => {};
/** Annule ce que l'écran précédent avait lancé. */
let arret = new AbortController();

// ---------- adresse ----------
interface Lieu {
  joueur?: string;
  mois?: string;
  partie?: string;
  /** Période du bilan. Présent seulement sur la page du bilan. */
  bilan?: string;
  du?: string;
  au?: string;
  parties?: string;
  /** « analyse » : la partie est ouverte sur toute l'analyse. Sinon, elle s'ouvre erreur par erreur. */
  vue?: string;
}
const CLES = ['joueur', 'mois', 'partie', 'bilan', 'du', 'au', 'parties', 'vue'] as const;
const sansVue = (l: Lieu) => JSON.stringify({ ...l, vue: undefined });

function lireAdresse(): Lieu {
  const p = new URLSearchParams(location.search);
  return Object.fromEntries(CLES.map((c) => [c, p.get(c) ?? undefined]));
}

function ecrireAdresse(lieu: Lieu, remplacer = false): void {
  const p = new URLSearchParams(Object.entries(lieu).filter((e): e is [string, string] => !!e[1]));
  const adresse = `${location.pathname}${p.size ? `?${p}` : ''}`;
  try {
    history[remplacer ? 'replaceState' : 'pushState'](lieu, '', adresse);
  } catch {
    // Certains cadres refusent de changer l'adresse : on garde seulement l'état.
    history[remplacer ? 'replaceState' : 'pushState'](lieu, '');
  }
}

// ---------- écrans ----------
function afficher(element: HTMLElement, titre: string, garderPlace = false): void {
  const premier = !contenu.firstElementChild;
  contenu.replaceChildren(element);
  document.title = titre;
  if (garderPlace) return;
  scrollTo(0, 0);
  // Le bouton pressé vient de disparaître : au clavier et au lecteur d'écran, on repart du titre du nouvel écran.
  const h1 = contenu.querySelector('h1');
  if (premier || !h1) return;
  h1.tabIndex = -1;
  h1.focus({ preventScroll: true });
}

function quitterEcran(): AbortSignal {
  arret.abort();
  arret = new AbortController();
  revue?.detruire();
  revue = null;
  partieOuverte = null;
  // Un calcul en cours continue : au retour, le bilan est prêt.
  if (bilan && document.contains(bilan.ecran.element)) bilan.y = scrollY;
  actualiserEnDouce = null;
  return arret.signal;
}

function fermerMoteurs(): void {
  for (const m of moteurs) m.fermer();
  moteurs = [];
}

function allerAccueil(erreur: (() => string) | null = null, nom = '', coller = false, garderPlace = false): void {
  quitterEcran();
  redessiner = () => {
    const nomEcrit = (document.getElementById('nom') as HTMLInputElement | null)?.value ?? '';
    const pgn = (document.getElementById('pgn') as HTMLTextAreaElement | null)?.value ?? '';
    const ouvert = !!document.querySelector<HTMLDetailsElement>('.coller')?.open;
    allerAccueil(erreur, nomEcrit, ouvert, true);
    (document.getElementById('pgn') as HTMLTextAreaElement).value = pgn;
  };
  afficher(
    ecranAccueil(
      {
        chercher: (n) => {
          ecrireAdresse({ joueur: n });
          void allerJoueur(n);
        },
        reprendre: (r) => {
          ecrireAdresse({ joueur: r.nom, mois: r.mois, partie: r.id });
          void allerJoueur(r.nom, r.mois, r.id);
        },
        effacer: () => {
          toutEffacer();
          allerAccueil();
        },
        ouvrirExemple: (e) => {
          ecrireAdresse({ partie: e.id });
          allerExemple(e.id);
        },
        ouvrirPgn,
      },
      erreur?.() ?? '',
      nom,
      coller,
    ),
    T().titreSite,
    garderPlace,
  );
  if (erreur && !garderPlace) document.getElementById('nom')?.focus({ preventScroll: true });
}

/** Rend un message d'erreur, ou null si la partie s'ouvre. */
function ouvrirPgn(pgn: string): string | null {
  let partie: PartieLue;
  try {
    partie = lirePgn(pgn);
  } catch (e) {
    if (!(e instanceof ErreurPgn)) throw e;
    const t = T().pgn;
    return e.raison === 'variante' ? t.variante(e.detail) : t[e.raison];
  }
  if (!estTerminee(partie)) return T().pgn.sansResultat;
  // Si le nom gardé est dans la partie, on montre ses erreurs à lui et on lui dit « tu ».
  const moi = lireNom();
  const vue = moi && partie.noirs?.toLowerCase() === moi ? 'black' : 'white';
  const cestToi = !!moi && (vue === 'black' || partie.blancs?.toLowerCase() === moi);
  ecrireAdresse({});
  allerRevue(partie, null, () => {
    const noms = nomsDe(partie);
    return {
      noms,
      titre: T().revue.entre(noms.white, noms.black),
      detail: T().revue.collee,
      vue,
      cestToi,
      retour: { texte: T().revue.versAccueil, action: () => retourAccueil() },
    };
  });
  return null;
}

const nomsDe = (p: PartieLue) => ({ white: p.blancs ?? T().blancs, black: p.noirs ?? T().noirs });

function retourAccueil(): void {
  ecrireAdresse({});
  allerAccueil();
}

function allerExemple(id: string): void {
  const exemple = EXEMPLES.find((e) => e.id === id);
  if (!exemple) return allerAccueil();
  const partie = lirePgn(exemple.pgn);
  allerRevue(partie, exemple.id, () => {
    const l = langueActuelle();
    const noms = nomsDe(partie);
    return {
      noms: l === 'en' && exemple.noirsEn ? { ...noms, black: exemple.noirsEn } : noms,
      titre: exemple.titre[l],
      detail: T().revue.exemple(exemple.detail[l]),
      vue: 'black',
      cestToi: false,
      retour: { texte: T().revue.versAccueil, action: () => retourAccueil() },
    };
  });
}

/** Rend une fonction : si la langue change pendant que l'erreur est à l'écran, l'erreur se traduit aussi. */
const message = (e: unknown) => (): string => {
  const t = T().problemes;
  if (!(e instanceof ErreurChessCom)) return t.inconnu;
  return e.code === 'serveur' ? t.serveur(e.statut) : t[e.code];
};

async function allerJoueur(nomBrut: string, cle?: string, idPartie?: string): Promise<void> {
  const signal = quitterEcran();
  const lu = nettoyerNom(nomBrut);
  if (!lu) return allerAccueil(() => T().problemes.nomInvalide, nomBrut);
  const nom: string = lu;
  if (APERCU) {
    return allerAccueil(() => T().problemes.apercu, nom);
  }

  const dessiner = (mois: Mois[], choisi: Mois | null, c: ContenuListe, garderPlace = false): void => {
    redessiner = () => dessiner(mois, choisi, c.etat === 'pret' ? { ...c, arrivee: false } : c, true);
    afficher(
      ecranListe(nom, mois, choisi, c, {
        changerMois: (m) => {
          ecrireAdresse({ joueur: nom, mois: cleMois(m) });
          void allerJoueur(nom, cleMois(m));
        },
        ouvrir: (p) => {
          ecrireAdresse({ joueur: nom, mois: choisi ? cleMois(choisi) : undefined, partie: p.id });
          allerPartie(nom, choisi, p);
        },
        reessayer: () => void allerJoueur(nom, cle, idPartie),
        actualiser: () => void actualiser(),
        bilan: () => {
          ecrireAdresse(lieuDuBilan(nom, FILTRE));
          allerBilan(nom, FILTRE);
        },
        collerPartie: () => {
          ecrireAdresse({});
          allerAccueil(null, nom, true);
          document.getElementById('pgn')?.focus();
        },
      }),
      T().partiesDe(nom),
      garderPlace,
    );
  };

  let occupe = false;
  /** Redemande la liste à chess.com, sans enlever celle qui est à l'écran. */
  async function actualiser(enDouce = false): Promise<void> {
    if (!joueur || signal.aborted || occupe) return;
    const connus = joueur.mois;
    const montrer = (mois: Mois[], choisi: Mois, suivi: Partial<Suivi>) => {
      const avaitFocus = document.activeElement?.id === 'actualiser';
      const lues = moisLus.get(`${nom}/${cleMois(choisi)}`)!;
      dessiner(mois, choisi, { etat: 'pret', contenu: lues, arrivee: false, suivi: { ...suiviDe(choisi), ...suivi } }, true);
      if (avaitFocus) document.getElementById('actualiser')?.focus();
    };
    const affiche = connus.find((m) => cleMois(m) === cle) ?? connus[0];
    occupe = true;
    if (!enDouce) montrer(connus, affiche, { occupe: true });
    try {
      const mois = await listerMois(nom, { signal, frais: true });
      const recent = mois[0];
      const lues = await lirePartiesDuMois(nom, recent, { signal, frais: true });
      if (signal.aborted) return;
      joueur = { nom, mois };
      const trouvees = retenir(recent, lues);
      occupe = false;
      if (enDouce && !trouvees) return montrer(mois, affiche, {});
      // Une nouvelle partie est toujours dans le mois le plus récent : on y va.
      const cible = trouvees ? recent : affiche;
      if (cleMois(cible) !== cleMois(affiche)) {
        cle = cleMois(cible);
        ecrireAdresse({ joueur: nom, mois: cle });
      }
      montrer(mois, cible, { bilan: { trouvees } });
    } catch (e) {
      occupe = false;
      if (signal.aborted) return;
      if (!enDouce) montrer(connus, affiche, { bilan: { erreur: message(e) } });
    }
  }

  /** Garde un mois lu, et rend le nombre de parties jamais vues sur cet appareil. */
  function retenir(m: Mois, lues: PartiesDuMois): number {
    moisLus.set(`${nom}/${cleMois(m)}`, lues);
    verifies.set(`${nom}/${cleMois(m)}`, Date.now());
    if (!lues.parties.length) return 0;
    const vue = lireDerniereVue(nom);
    const recentes = vue === null ? [] : lues.parties.filter((p) => p.fin > vue);
    for (const p of recentes) nouvelles.add(p.id);
    // Le bilan gardé ne contient pas ces parties.
    if (recentes.length) fermerBilan();
    if (vue === null || lues.parties[0].fin > vue) garderDerniereVue(nom, lues.parties[0].fin);
    return recentes.length;
  }
  const suiviDe = (m: Mois): Suivi => ({ verifie: verifies.get(`${nom}/${cleMois(m)}`) ?? Date.now(), occupe: false, nouvelles, bilan: null });

  if (joueur?.nom !== nom) {
    dessiner([], null, { etat: 'chargement' });
    try {
      const mois = await listerMois(nom, { signal });
      joueur = { nom, mois };
      garderNom(nom);
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof ErreurChessCom && e.code === 'introuvable') return allerAccueil(message(e), nom);
      return dessiner([], null, { etat: 'erreur', message: message(e) });
    }
    if (signal.aborted) return;
  }

  const { mois } = joueur;
  if (!mois.length) return allerAccueil(() => T().problemes.aucunePartie(nom), nom);
  const choisi = mois.find((m) => cleMois(m) === cle) ?? mois[0];
  const cache = `${nom}/${cleMois(choisi)}`;
  const arrivee = !moisLus.has(cache);
  if (arrivee) {
    dessiner(mois, choisi, { etat: 'chargement' });
    try {
      retenir(choisi, await lirePartiesDuMois(nom, choisi, { signal, frais: choisi === mois[0] }));
    } catch (e) {
      if (signal.aborted) return;
      return dessiner(mois, choisi, { etat: 'erreur', message: message(e) });
    }
    if (signal.aborted) return;
  }
  const lues = moisLus.get(cache)!;
  const partie = idPartie ? lues.parties.find((p) => p.id === idPartie) : undefined;
  if (partie) return allerPartie(nom, choisi, partie);
  dessiner(mois, choisi, { etat: 'pret', contenu: lues, arrivee, suivi: suiviDe(choisi) });
  if (choisi !== mois[0]) return;
  // On revient de chess.com ou d'une analyse : la liste se met à jour toute seule, au plus une fois par minute.
  actualiserEnDouce = () => {
    if (Date.now() - (verifies.get(cache) ?? 0) > DELAI_AUTO) void actualiser(true);
  };
  actualiserEnDouce();
}

// ---------- bilan du compte ----------
const FILTRE: Filtre = { periode: 'recentes', du: '', au: '', genre: 'toutes' };
const lieuDuBilan = (nom: string, f: Filtre): Lieu => ({
  joueur: nom,
  bilan: f.periode,
  ...(f.periode === 'dates' && { du: f.du, au: f.au }),
  parties: f.genre === 'toutes' ? undefined : f.genre,
});
/** Une adresse écrite à la main peut contenir n'importe quoi : ce qui n'est pas connu est ignoré. */
function filtreDe(lieu: Lieu): Filtre {
  const jour = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : '');
  return {
    periode: (['recentes', '30', '90', 'dates'] as Periode[]).find((p) => p === lieu.bilan) ?? 'recentes',
    du: jour(lieu.du),
    au: jour(lieu.au),
    genre: (['classees', 'amicales'] as Genre[]).find((g) => g === lieu.parties) ?? 'toutes',
  };
}

function allerBilan(nomBrut: string, filtre: Filtre): void {
  quitterEcran();
  const lu = nettoyerNom(nomBrut);
  if (!lu) return allerAccueil(() => T().problemes.nomInvalide, nomBrut);
  const nom: string = lu;
  if (APERCU) return allerAccueil(() => T().problemes.apercu, nom);
  redessiner = () => {
    const ici = bilan?.ecran.filtre() ?? filtre;
    fermerBilan();
    allerBilan(nom, ici);
  };
  const cleDe = (f: Filtre) => JSON.stringify([langueActuelle(), nom, f]);
  const cle = cleDe(filtre);
  if (bilan?.cle === cle) {
    const { ecran, y } = bilan;
    afficher(ecran.element, T().bilan.titre(nom));
    scrollTo(0, y);
    return;
  }
  fermerBilan();
  const retour = () => {
    ecrireAdresse({ joueur: nom });
    void allerJoueur(nom);
  };
  const ecran = ecranBilan({
    nom,
    filtre,
    lire: async (f, arretBilan, avance) => {
      if (joueur?.nom !== nom) {
        joueur = { nom, mois: await listerMois(nom, { signal: arretBilan }) };
        garderNom(nom);
      }
      const tous = joueur.mois;
      let lues = 0;
      return lirePeriode(tous, f, Date.now(), async (m) => {
        const ou = `${nom}/${cleMois(m)}`;
        let contenu = moisLus.get(ou);
        if (!contenu) {
          contenu = await lirePartiesDuMois(nom, m, { signal: arretBilan, frais: m === tous[0] });
          moisLus.set(ou, contenu);
          verifies.set(ou, Date.now());
        }
        avance((lues += contenu.parties.length));
        return contenu;
      });
    },
    calculer: async (parties, arretBilan, avance) => lireToutes(parties, arretBilan, avance),
    message: (e) => message(e)(),
    changer: (f) => {
      if (bilan) bilan.cle = cleDe(f);
      ecrireAdresse(lieuDuBilan(nom, f), true);
    },
    ouvrir: (p, m, mat) => {
      ecrireAdresse({ joueur: nom, mois: cleMois(m), partie: p.id });
      allerPartie(nom, m, p, mat, true);
    },
    retour,
  });
  bilan = { nom, cle, ecran, y: 0 };
  afficher(ecran.element, T().bilan.titre(nom));
}

function fermerBilan(): void {
  bilan?.ecran.detruire();
  bilan = null;
}

/** `duBilan` : la partie a été ouverte à partir du bilan, et on y revient. */
function allerPartie(nom: string, mois: Mois | null, p: PartieChessCom, mat?: MatRate, duBilan = false): void {
  nouvelles.delete(p.id);
  const retour = () => duBilan && bilan ? {
    texte: T().revue.versBilan,
    action: () => {
      const f = bilan!.ecran.filtre();
      ecrireAdresse(lieuDuBilan(nom, f));
      allerBilan(nom, f);
    },
  } : ({
    texte: T().revue.versListe,
    action: () => {
      const cle = mois ? cleMois(mois) : undefined;
      ecrireAdresse({ joueur: nom, mois: cle });
      void allerJoueur(nom, cle);
    },
  });
  let partie: PartieLue;
  try {
    partie = lirePgn(p.pgn);
  } catch (e) {
    quitterEcran();
    redessiner = () => allerPartie(nom, mois, p, mat, duBilan);
    return afficher(
      h(
        'div',
        { class: 'vide' },
        h('p', { role: 'alert' }, e instanceof ErreurPgn ? T().problemes.sansCoup : message(e)()),
        h('button', { type: 'button', class: 'bouton', onclick: retour().action }, retour().texte),
      ),
      T().problemes.illisible,
    );
  }
  if (mois) garderRecente({ nom, mois: cleMois(mois), id: p.id, adversaire: p.adversaire.nom, resultat: p.resultat, fin: p.fin });
  allerRevue(partie, p.id, () => ({
    noms: nomsDe(partie),
    titre: T().contre(p.adversaire.nom),
    detail: T().revue.detail(p.resultat, p.couleur, T().raisons[p.raison] ?? '', texteCadence(p.cadence)),
    lien: p.url,
    vue: p.couleur,
    cestToi: true,
    mat,
    defaite: p.resultat === 'perdu' ? { raison: p.raison, type: p.typeCadence } : undefined,
    retour: retour(),
  }), p.resultat === 'perdu' && p.classee && mois ? (signal) => chercherPoints(nom, mois, p, signal) : undefined);
}

/** Nombre de mois lus en plus, au maximum, pour retrouver la partie classée précédente de la même cadence. */
const MOIS_AVANT = 3;

/** Classement avant et après la partie, ou null si chess.com ne permet pas de l'établir. */
async function chercherPoints(nom: string, mois: Mois, p: PartieChessCom, signal: AbortSignal): Promise<Points | null> {
  const tous = joueur?.nom === nom ? joueur.mois : [];
  const ici = tous.findIndex((m) => cleMois(m) === cleMois(mois));
  const connus: Classement[] = [];
  for (const m of ici < 0 ? [mois] : tous.slice(ici, ici + 1 + MOIS_AVANT)) {
    const cle = `${nom}/${cleMois(m)}`;
    let lues = moisLus.get(cle);
    if (!lues) moisLus.set(cle, (lues = await lirePartiesDuMois(nom, m, { signal })));
    connus.push(...lues.classements);
    if (assezDePrecedentes(p, connus)) break;
  }
  return pointsDe(p, connus);
}

type Presentation = Omit<OptionsRevue, 'partie' | 'reessayer' | 'evaluer' | 'proposer' | 'place' | 'versHistoire'>;
/** Au-delà de ce délai, en millisecondes, on dit que le moteur ne répond pas au lieu de faire attendre sans fin. */
const DELAI_MOTEUR = 45_000;

function allerRevue(partie: PartieLue, id: string | null, presenter: () => Presentation, lirePoints?: (signal: AbortSignal) => Promise<Points | null>): void {
  const signal = quitterEcran();
  let faite: Analyse | null = null;
  let echec = false;
  let points: Points | null = null;
  const proposees = new Map<number, Promise<Proposition[]>>();
  const pretes = new Map<number, Proposition[]>();
  function proposerPour(n: number, dejaFait: true): Proposition[] | null;
  function proposerPour(n: number): Promise<Proposition[]>;
  function proposerPour(n: number, dejaFait?: true): Proposition[] | null | Promise<Proposition[]> {
    if (dejaFait) return pretes.get(n) ?? null;
    const enCours = proposees.get(n);
    if (enCours) return enCours;
    if (!moteurs.length) moteurs = [ouvrirMoteur()];
    const fen = n > 1 ? partie.coups[n - 2].fen : partie.fenDepart;
    const calcul = proposer(moteurs[0], fen, partie.coups[n - 1].couleur, faite!.positions[n - 1]);
    proposees.set(n, calcul);
    calcul.then((p) => pretes.set(n, p), () => proposees.delete(n));
    return calcul;
  }

  /** Évalue la position après ces coups. Un moteur arrêté ou muet est remplacé au prochain essai. */
  const evaluer: OptionsRevue['evaluer'] = async (coups, trait) => {
    const fin = finSurEchiquier(lireSuite(partie.fenDepart, coups).at(-1)!.fen);
    if (fin === 'mat') return { evaluation: { type: 'mate', gagnant: trait === 'white' ? 'black' : 'white' }, suite: [] };
    if (fin === 'nulle') return { evaluation: { type: 'cp', valeur: 0 }, suite: [] };
    if (!moteurs.length) moteurs = [ouvrirMoteur()];
    const moteur = moteurs[0];
    let minuterie = 0;
    try {
      return await Promise.race([
        moteur.evaluer(partie.fenDepart, coups, trait, PROFONDEUR),
        new Promise<never>((_, non) => (minuterie = window.setTimeout(() => non(new Error('Le moteur ne répond pas.')), DELAI_MOTEUR))),
      ]);
    } catch (e) {
      if (moteurs[0] === moteur) {
        fermerMoteurs();
        proposees.clear();
      }
      throw e;
    } finally {
      clearTimeout(minuterie);
    }
  };

  // La partie s'ouvre erreur par erreur. Un mat raté, ouvert à partir du bilan, garde son exercice.
  let complete = !!presenter().mat || lireAdresse().vue === 'analyse';
  let placeRevue: Place | undefined;
  let placeHistoire: PlaceHistoire | undefined;
  const reessayer = () => allerRevue(partie, id, presenter, lirePoints);
  const basculer = (vers: boolean) => {
    ecrireAdresse({ ...lieuPartie, vue: vers ? 'analyse' : undefined });
    montrer(vers);
  };
  const montrer = (vers: boolean): void => {
    if (vers === complete) return;
    ranger();
    complete = vers;
    remonter();
    scrollTo(0, 0);
    contenu.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  };
  const ranger = (): void => {
    if ('montrerCarte' in ecran) placeRevue = ecran.place();
    else placeHistoire = ecran.place();
    ecran.detruire();
  };
  const remonter = (): void => {
    ecran = monter();
    if (points && 'montrerPoints' in ecran) ecran.montrerPoints(points);
    if (faite) ecran.terminer(faite);
    else if (echec) ecran.echouer(T().problemes.moteur);
  };
  const monter = (): Revue | Histoire => {
    const presentation = presenter();
    const deja = !!(placeRevue || placeHistoire);
    const communes = { partie, ...presentation, reessayer, evaluer };
    const ouverte = complete ? ecranRevue({ ...communes, place: placeRevue, proposer: proposerPour, versHistoire: () => basculer(false) }) : ecranHistoire({ ...communes, place: placeHistoire, toutVoir: () => basculer(true) });
    revue = ouverte;
    afficher(ouverte.element, presentation.titre, deja);
    if (presentation.mat && !deja && 'montrerCarte' in ouverte) ouverte.montrerCarte();
    for (const h1 of contenu.querySelectorAll('h1')) h1.tabIndex = -1;
    return ouverte;
  };
  const { vue: _, ...lieuPartie } = lireAdresse();
  let ecran = monter();
  partieOuverte = { adresse: sansVue(lieuPartie), montrer };
  redessiner = () => {
    const y = scrollY;
    ranger();
    remonter();
    scrollTo(0, y);
  };

  // Sans réponse de chess.com, les points ne s'affichent pas : le reste de la page n'en dépend pas.
  lirePoints?.(signal).then(
    (p) => {
      if (signal.aborted || !p) return;
      points = p;
      if ('montrerPoints' in ecran) ecran.montrerPoints(p);
    },
    () => {},
  );

  const { vue } = presenter();
  const garder = (a: Analyse) => {
    if (id) garderAnalyse(id, { positions: a.positions, compte: compter(a, partie, vue), menaces: a.menaces });
  };
  /** Les menaces demandent quelques calculs de plus. Ils se font pendant que la personne lit déjà le bilan. */
  const chercherLesMenaces = async (a: Analyse): Promise<void> => {
    const coups = coupsSansRaison(partie, a);
    if (coups.length) {
      // D'abord les erreurs de la personne, dans l'ordre où elle va les lire.
      coups.sort((x, y) => Number(partie.coups[x - 1].couleur !== vue) - Number(partie.coups[y - 1].couleur !== vue) || x - y);
      signal.addEventListener('abort', fermerMoteurs, { once: true });
      if (!moteurs.length) moteurs = Array.from({ length: Math.min(nombreDeMoteurs(), coups.length) }, ouvrirMoteur);
      a = { ...a, menaces: await chercherMenaces(partie, a, coups, moteurs, signal) };
      signal.removeEventListener('abort', fermerMoteurs);
    } else a = { ...a, menaces: {} };
    faite = a;
    garder(a);
    ecran.preciser(a);
  };
  // Sans menaces, l'explication générale reste : rien à dire à la personne.
  const continuer = (a: Analyse) =>
    void chercherLesMenaces(a).catch(() => {
      if (signal.aborted) return;
      fermerMoteurs();
      proposees.clear();
    });

  const gardee = id ? lireAnalyse(id) : null;
  if (gardee && gardee.positions.length === partie.coups.length + 1) {
    faite = { ...conclure(partie, gardee.positions), menaces: gardee.menaces };
    ecran.terminer(faite);
    if (!gardee.menaces) continuer(faite);
    return;
  }

  // Une recherche en cours ne s'arrête pas toute seule : on repart avec des moteurs neufs.
  signal.addEventListener('abort', fermerMoteurs, { once: true });
  if (!moteurs.length) moteurs = Array.from({ length: nombreDeMoteurs() }, ouvrirMoteur);

  analyser(partie, moteurs, { signal, avance: (faites, total) => ecran.avancer(faites, total) }).then(
    (analyse: Analyse) => {
      if (signal.aborted) return;
      signal.removeEventListener('abort', fermerMoteurs);
      faite = analyse;
      garder(analyse);
      ecran.terminer(analyse, true);
      continuer(analyse);
    },
    () => {
      if (signal.aborted) return;
      fermerMoteurs();
      echec = true;
      ecran.echouer(T().problemes.moteur);
    },
  );
}

/** Garde de la place pour le reste : au plus la moitié des cœurs, et jamais plus de trois moteurs. */
function nombreDeMoteurs(): number {
  return Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
}

// ---------- langue ----------
/** Tout ce qui entoure l'écran : titre de la page, logo, choix de langue et pied de page. */
function habiller(): void {
  const t = T();
  const l = langueActuelle();
  const autre: Langue = l === 'fr' ? 'en' : 'fr';
  document.documentElement.lang = t.code;
  document.querySelector('meta[name="description"]')?.setAttribute('content', t.description);
  document.querySelector('.saut')!.textContent = t.allerAuContenu;
  const logo = document.querySelector<HTMLImageElement>('#marque img')!;
  logo.src = l === 'fr' ? logoFrancais : logoAnglais;
  logo.width = l === 'fr' ? 213 : 180;
  logo.alt = t.logo;
  // Le nom de l'autre langue, écrit dans cette langue. Aussi dans le pied, parce que l'en-tête se cache pendant une partie au téléphone.
  for (const b of document.querySelectorAll<HTMLButtonElement>('.langue')) {
    b.textContent = t.autreLangue;
    b.lang = autre;
    b.onclick = () => {
      choisirLangue(autre);
      garderLangue(autre);
      habiller();
      redessiner();
    };
  }
  const lien = (texte: string, href: string) => h('a', { href }, texte);
  const p = t.pied;
  document.getElementById('source')!.textContent = p.source;
  document.getElementById('voir-credits')!.textContent = p.credits;
  document.getElementById('credits')!.replaceChildren(
    p.analyse,
    lien('Stockfish.js', 'https://github.com/nmrugg/stockfish.js'),
    p.plateau,
    lien('Chessground', 'https://github.com/lichess-org/chessground'),
    p.mats,
    lien('chessops', 'https://github.com/niklasf/chessops'),
    p.themes,
    lien('Lichess', 'https://github.com/ornicar/lichess-puzzler'),
    p.photo,
    lien('Randy Fath', 'https://unsplash.com/photos/beige-wooden-chess-pieces-dELtyCFlNG0'),
    p.licence,
    ...(CODE_SOURCE ? [' ', lien(p.code, CODE_SOURCE), '.'] : []),
  );
}

// ---------- départ ----------
function suivreAdresse(): void {
  const lieu = lireAdresse();
  if (partieOuverte?.adresse === sansVue(lieu) && revue && ('montrerCarte' in revue) !== (lieu.vue === 'analyse')) return partieOuverte.montrer(lieu.vue === 'analyse');
  if (lieu.joueur && lieu.bilan) allerBilan(lieu.joueur, filtreDe(lieu));
  else if (lieu.joueur) void allerJoueur(lieu.joueur, lieu.mois, lieu.partie);
  else if (lieu.partie) allerExemple(lieu.partie);
  else allerAccueil();
}

document.getElementById('marque')!.addEventListener('click', retourAccueil);
document.getElementById('voir-credits')!.addEventListener('click', (e) => {
  const credits = document.getElementById('credits')!;
  credits.hidden = !credits.hidden;
  (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!credits.hidden));
  // Tout en bas de la page, le texte s'ouvrirait hors de l'écran.
  if (!credits.hidden) credits.scrollIntoView({ block: 'nearest' });
});
addEventListener('popstate', suivreAdresse);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') actualiserEnDouce?.();
});
// Un lien avec ?lang=en ou ?lang=fr ouvre le site dans cette langue. Sinon : le dernier choix, puis la langue du navigateur.
const demandee = [new URLSearchParams(location.search).get('lang'), lireLangue()].find((l) => l === 'fr' || l === 'en') as Langue | undefined;
if (demandee) garderLangue(demandee);
choisirLangue(demandee ?? langueDuNavigateur(navigator.languages));
habiller();
suivreAdresse();
