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
  type Mois,
  type PartieChessCom,
  type PartiesDuMois,
} from './lib/chesscom.ts';
import { garderAnalyse, garderNom, garderDerniereVue, garderRecente, lireAnalyse, lireDerniereVue, lireNom, toutEffacer } from './lib/memoire.ts';
import { ouvrirMoteur, type Moteur } from './lib/moteur.ts';
import { ErreurPgn, estTerminee, finSurEchiquier, lirePgn, lireSuite, type PartieLue } from './lib/partie.ts';
import { APERCU, CODE_SOURCE } from './reglages.ts';
import { ecranAccueil } from './ui/accueil.ts';
import { h, partiesDe } from './ui/dom.ts';
import { cleMois, ecranListe, type ContenuListe, type Suivi } from './ui/liste.ts';
import { ecranRevue, type OptionsRevue, type Revue } from './ui/revue.ts';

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
let revue: Revue | null = null;
let moteurs: Moteur[] = [];
/** Annule ce que l'écran précédent avait lancé. */
let arret = new AbortController();

// ---------- adresse ----------
interface Lieu {
  joueur?: string;
  mois?: string;
  partie?: string;
}

function lireAdresse(): Lieu {
  const p = new URLSearchParams(location.search);
  return { joueur: p.get('joueur') ?? undefined, mois: p.get('mois') ?? undefined, partie: p.get('partie') ?? undefined };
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
  actualiserEnDouce = null;
  return arret.signal;
}

function fermerMoteurs(): void {
  for (const m of moteurs) m.fermer();
  moteurs = [];
}

function allerAccueil(erreur = '', nom = '', coller = false): void {
  quitterEcran();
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
        ouvrirPgn: (pgn) => {
          let partie: PartieLue;
          try {
            partie = lirePgn(pgn);
          } catch (e) {
            if (e instanceof ErreurPgn) return e.message;
            throw e;
          }
          if (!estTerminee(partie)) {
            return "Cette partie n'a pas de résultat. Le site analyse seulement les parties terminées. Colle le PGN au complet, avec le résultat à la fin.";
          }
          // Si le nom gardé est dans la partie, on montre ses erreurs à lui et on lui dit « tu ».
          const moi = lireNom();
          const vue = moi && partie.noirs.toLowerCase() === moi ? 'black' : 'white';
          const cestToi = !!moi && (vue === 'black' || partie.blancs.toLowerCase() === moi);
          ecrireAdresse({});
          allerRevue(partie, null, {
            titre: `${partie.blancs} contre ${partie.noirs}`,
            detail: 'Partie collée.',
            vue,
            cestToi,
            retour: { texte: "Retour à l'accueil", action: () => retourAccueil() },
          });
          return null;
        },
      },
      erreur,
      nom,
      coller,
    ),
    "Analyse de parties d'échecs",
  );
  if (erreur) document.getElementById('nom')?.focus({ preventScroll: true });
}

function retourAccueil(): void {
  ecrireAdresse({});
  allerAccueil();
}

function allerExemple(id: string): void {
  const exemple = EXEMPLES.find((e) => e.id === id);
  if (!exemple) return allerAccueil();
  allerRevue(lirePgn(exemple.pgn), exemple.id, {
    titre: exemple.titre,
    detail: `Partie historique donnée en exemple. ${exemple.detail}.`,
    vue: 'black',
    cestToi: false,
    retour: { texte: "Retour à l'accueil", action: () => retourAccueil() },
  });
}

const message = (e: unknown) =>
  e instanceof ErreurChessCom ? e.message : 'Quelque chose a mal tourné. Recharge la page et réessaie.';

async function allerJoueur(nomBrut: string, cle?: string, idPartie?: string): Promise<void> {
  const signal = quitterEcran();
  const lu = nettoyerNom(nomBrut);
  if (!lu) return allerAccueil('Ce nom chess.com ne semble pas valide.', nomBrut);
  const nom: string = lu;
  if (APERCU) {
    return allerAccueil("Cet aperçu ne peut pas appeler chess.com. La recherche marchera sur le vrai site.", nom);
  }

  const dessiner = (mois: Mois[], choisi: Mois | null, c: ContenuListe, garderPlace = false) =>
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
        collerPartie: () => {
          ecrireAdresse({});
          allerAccueil('', nom, true);
          document.getElementById('pgn')?.focus();
        },
      }),
      partiesDe(nom),
      garderPlace,
    );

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
      if (e instanceof ErreurChessCom && e.code === 'introuvable') return allerAccueil(e.message, nom);
      return dessiner([], null, { etat: 'erreur', message: message(e) });
    }
    if (signal.aborted) return;
  }

  const { mois } = joueur;
  if (!mois.length) return allerAccueil(`${nom} n'a encore aucune partie terminée sur chess.com.`, nom);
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

function allerPartie(nom: string, mois: Mois | null, p: PartieChessCom): void {
  nouvelles.delete(p.id);
  const retour = {
    texte: 'Retour à la liste',
    action: () => {
      const cle = mois ? cleMois(mois) : undefined;
      ecrireAdresse({ joueur: nom, mois: cle });
      void allerJoueur(nom, cle);
    },
  };
  let partie: PartieLue;
  try {
    partie = lirePgn(p.pgn);
  } catch (e) {
    quitterEcran();
    return afficher(
      h(
        'div',
        { class: 'vide' },
        h('p', { role: 'alert' }, e instanceof ErreurPgn ? 'Cette partie ne contient aucun coup à analyser.' : message(e)),
        h('button', { type: 'button', class: 'bouton', onclick: retour.action }, retour.texte),
      ),
      'Partie illisible',
    );
  }
  const resultat = { gagne: 'Tu as gagné', perdu: 'Tu as perdu', nulle: 'Partie nulle' }[p.resultat];
  const camp = p.couleur === 'white' ? 'avec les Blancs' : 'avec les Noirs';
  if (mois) garderRecente({ nom, mois: cleMois(mois), id: p.id, adversaire: p.adversaire.nom, resultat: p.resultat, fin: p.fin });
  allerRevue(partie, p.id, {
    titre: `Contre ${p.adversaire.nom}`,
    detail: `${[resultat, camp, p.raison].filter(Boolean).join(' ')}. ${p.cadence}.`,
    lien: p.url,
    vue: p.couleur,
    cestToi: true,
    retour,
  });
}

type Presentation = Omit<OptionsRevue, 'partie' | 'reessayer' | 'evaluer'>;

function allerRevue(partie: PartieLue, id: string | null, presentation: Presentation): void {
  const signal = quitterEcran();
  const ecran = ecranRevue({
    partie,
    ...presentation,
    reessayer: () => allerRevue(partie, id, presentation),
    evaluer: async (coups, trait) => {
      const fin = finSurEchiquier(lireSuite(partie.fenDepart, coups).at(-1)!.fen);
      if (fin === 'mat') return { type: 'mate', gagnant: trait === 'white' ? 'black' : 'white' };
      if (fin === 'nulle') return { type: 'cp', valeur: 0 };
      if (!moteurs.length) moteurs = [ouvrirMoteur()];
      return (await moteurs[0].evaluer(partie.fenDepart, coups, trait, PROFONDEUR)).evaluation;
    },
  });
  revue = ecran;
  afficher(ecran.element, presentation.titre);

  const gardee = id ? lireAnalyse(id) : null;
  if (gardee && gardee.positions.length === partie.coups.length + 1) {
    ecran.terminer(conclure(partie, gardee.positions));
    return;
  }

  // Une recherche en cours ne s'arrête pas toute seule : on repart avec des moteurs neufs.
  signal.addEventListener('abort', fermerMoteurs, { once: true });
  if (!moteurs.length) moteurs = Array.from({ length: nombreDeMoteurs() }, ouvrirMoteur);

  analyser(partie, moteurs, { signal, avance: ecran.avancer }).then(
    (analyse: Analyse) => {
      if (signal.aborted) return;
      signal.removeEventListener('abort', fermerMoteurs);
      if (id) garderAnalyse(id, { positions: analyse.positions, compte: compter(analyse, partie, presentation.vue) });
      ecran.terminer(analyse, true);
    },
    () => {
      if (signal.aborted) return;
      fermerMoteurs();
      ecran.echouer("L'analyse s'est arrêtée. Le moteur n'a pas pu continuer sur cet appareil.");
    },
  );
}

/** Garde de la place pour le reste : au plus la moitié des cœurs, et jamais plus de trois moteurs. */
function nombreDeMoteurs(): number {
  return Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
}

// ---------- départ ----------
function suivreAdresse(): void {
  const lieu = lireAdresse();
  if (lieu.joueur) void allerJoueur(lieu.joueur, lieu.mois, lieu.partie);
  else if (lieu.partie) allerExemple(lieu.partie);
  else allerAccueil();
}

document.getElementById('marque')!.addEventListener('click', retourAccueil);
if (CODE_SOURCE) document.getElementById('code-source')!.append(h('a', { href: CODE_SOURCE }, 'Code source'), '.');
addEventListener('popstate', suivreAdresse);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') actualiserEnDouce?.();
});
suivreAdresse();
