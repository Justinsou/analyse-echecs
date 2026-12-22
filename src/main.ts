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
import { garderAnalyse, garderNom, garderRecente, lireAnalyse, toutEffacer } from './lib/memoire.ts';
import { ouvrirMoteur, type Moteur } from './lib/moteur.ts';
import { ErreurPgn, finSurEchiquier, lirePgn, lireSuite, type PartieLue } from './lib/partie.ts';
import { APERCU, CODE_SOURCE } from './reglages.ts';
import { ecranAccueil } from './ui/accueil.ts';
import { h, partiesDe } from './ui/dom.ts';
import { cleMois, ecranListe, type ContenuListe } from './ui/liste.ts';
import { ecranRevue, type OptionsRevue, type Revue } from './ui/revue.ts';

const contenu = document.getElementById('contenu')!;

// ---------- mémoire de la visite ----------
let joueur: { nom: string; mois: Mois[] } | null = null;
const moisLus = new Map<string, PartiesDuMois>();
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
function afficher(element: HTMLElement, titre: string): void {
  contenu.replaceChildren(element);
  document.title = titre;
  scrollTo(0, 0);
}

function quitterEcran(): AbortSignal {
  arret.abort();
  arret = new AbortController();
  revue?.detruire();
  revue = null;
  return arret.signal;
}

function fermerMoteurs(): void {
  for (const m of moteurs) m.fermer();
  moteurs = [];
}

function allerAccueil(erreur = '', nom = ''): void {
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
          ecrireAdresse({});
          allerRevue(partie, null, {
            titre: `${partie.blancs} contre ${partie.noirs}`,
            detail: 'Partie collée.',
            vue: 'white',
            cestToi: false,
            retour: { texte: "Retour à l'accueil", action: () => retourAccueil() },
          });
          return null;
        },
      },
      erreur,
      nom,
    ),
    "Analyse de parties d'échecs",
  );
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
  const nom = nettoyerNom(nomBrut);
  if (!nom) return allerAccueil('Ce nom chess.com ne semble pas valide.', nomBrut);
  if (APERCU) {
    return allerAccueil("Cet aperçu ne peut pas appeler chess.com. La recherche marchera sur le vrai site.", nom);
  }

  const dessiner = (mois: Mois[], choisi: Mois | null, c: ContenuListe) =>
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
      }),
      partiesDe(nom),
    );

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
      moisLus.set(cache, await lirePartiesDuMois(nom, choisi, { signal }));
    } catch (e) {
      if (signal.aborted) return;
      return dessiner(mois, choisi, { etat: 'erreur', message: message(e) });
    }
    if (signal.aborted) return;
  }
  const lues = moisLus.get(cache)!;
  const partie = idPartie ? lues.parties.find((p) => p.id === idPartie) : undefined;
  if (partie) return allerPartie(nom, choisi, partie);
  dessiner(mois, choisi, { etat: 'pret', contenu: lues, arrivee });
}

function allerPartie(nom: string, mois: Mois | null, p: PartieChessCom): void {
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
suivreAdresse();
