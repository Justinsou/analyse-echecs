import { texteCadence, type Mois, type PartieChessCom, type PartiesDuMois } from '../lib/chesscom.ts';
import type { Niveau } from '../lib/evaluation.ts';
import { lireAnalyse } from '../lib/memoire.ts';
import { pointsDe, type Classement } from '../lib/points.ts';
import { T } from '../textes/index.ts';
import { h, svg } from './dom.ts';
import { marqueNiveau } from './marque.ts';

const PAR_PAGE = 40;

export const cleMois = (m: Mois) => `${m.annee}-${m.mois}`;
const texteMois = (m: Mois) => T().mois(new Date(Number(m.annee), Number(m.mois) - 1, 1));

const memeJour = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
/** « 16 h 12 », ou « 21 décembre à 16 h 12 » si ce n'est pas aujourd'hui. */
const quand = (t: number) => (memeJour(t, Date.now()) ? T().heure(t) : T().moment(t));

function etatAnalyse(partie: PartieChessCom): HTMLElement {
  const gardee = lireAnalyse(partie.id);
  if (!gardee) return h('span', { class: 'etat a-faire' }, T().liste.analyser);
  const { revoir, erreur, grosse } = gardee.compte;
  const total = revoir + erreur + grosse;
  if (!total) return h('span', { class: 'etat' }, T().liste.aucuneErreur);
  const pire: Niveau = grosse ? 'grosse' : erreur ? 'erreur' : 'revoir';
  return h('span', { class: 'etat comptes' }, marqueNiveau(pire), T().erreurs(total));
}

function ligne(partie: PartieChessCom, classements: Classement[], rang: number, nouvelle: boolean, ouvrir: (p: PartieChessCom) => void): HTMLElement {
  return h(
    'li',
    { style: `--rang:${rang}` },
    h(
      'button',
      { type: 'button', class: `ligne-partie ${nouvelle ? 'nouvelle' : ''}`, onclick: () => ouvrir(partie) },
      h('span', { class: `resultat ${partie.resultat}` }, T().resultats[partie.resultat]),
      h(
        'span',
        { class: 'qui' },
        h('strong', {}, partie.adversaire.nom, ' ', h('span', { class: 'classement' }, `(${partie.adversaire.classement})`), nouvelle ? h('span', { class: 'marque-nouvelle' }, T().liste.nouvelle) : null),
        h(
          'span',
          { class: 'detail' },
          [T().liste.avec[partie.couleur], texteCadence(partie.cadence), T().raisons[partie.raison]]
            .filter(Boolean)
            .join(', '),
        ),
        partie.classee && h('span', { class: 'detail' }, T().liste.classement(partie.classement, pointsDe(partie, classements)?.avant ?? null)),
      ),
      h('span', { class: 'quand' }, T().moment(partie.fin)),
      etatAnalyse(partie),
    ),
  );
}

export type ContenuListe =
  | { etat: 'chargement' }
  | { etat: 'erreur'; message: () => string }
  /** `arrivee` : ces parties viennent d'être lues, elles arrivent une à une. */
  | { etat: 'pret'; contenu: PartiesDuMois; arrivee: boolean; suivi: Suivi };

export interface Suivi {
  /** Dernière fois qu'on a demandé la liste à chess.com. */
  verifie: number;
  occupe: boolean;
  /** Parties apparues depuis la dernière visite ou depuis le dernier appui sur Actualiser. */
  nouvelles: Set<string>;
  /** Résultat du dernier appui sur Actualiser. */
  bilan: { trouvees: number } | { erreur: () => string } | null;
}

interface Actions {
  changerMois(m: Mois): void;
  ouvrir(p: PartieChessCom): void;
  reessayer(): void;
  actualiser(): void;
  bilan(): void;
  collerPartie(): void;
}

export function ecranListe(nom: string, mois: Mois[], choisi: Mois | null, contenu: ContenuListe, actions: Actions): HTMLElement {
  const t = T().liste;
  const index = choisi ? mois.findIndex((m) => cleMois(m) === cleMois(choisi)) : -1;
  // Un joueur de longue date a plus de cent mois. Les années aident à s'y retrouver.
  const parAnnee = [...new Set(mois.map((m) => m.annee))].map((annee) =>
    h(
      'optgroup',
      { label: annee },
      ...mois.flatMap((m, i) => (m.annee === annee ? [h('option', { value: cleMois(m), selected: i === index }, texteMois(m))] : [])),
    ),
  );
  const choix = h(
    'select',
    {
      id: 'mois',
      'aria-label': t.mois,
      onchange: (e: Event) => actions.changerMois(mois[(e.target as HTMLSelectElement).selectedIndex]),
    },
    ...parAnnee,
  );

  return h(
    'div',
    { class: 'liste' },
    h(
      'div',
      { class: 'tete-liste' },
      h('div', { class: 'titre-liste' }, h('h1', {}, T().partiesDe(nom)), contenu.etat === 'pret' && boutonActualiser(contenu.suivi, actions)),
      mois.length > 0 &&
        h(
          'div',
          { class: 'choix-mois' },
          h('label', { htmlFor: 'mois' }, t.mois),
          choix,
          h('button', { type: 'button', class: 'bouton', disabled: index >= mois.length - 1, onclick: () => actions.changerMois(mois[index + 1]) }, t.precedent),
          h('button', { type: 'button', class: 'bouton', disabled: index <= 0, onclick: () => actions.changerMois(mois[index - 1]) }, t.suivant),
        ),
    ),
    corps(contenu, actions),
  );
}

function boutonActualiser(suivi: Suivi, actions: Actions): HTMLElement {
  const fleche = svg('svg', { viewBox: '0 0 20 20', class: 'fleche-ronde', 'aria-hidden': 'true' }, svg('path', { d: 'M16.5 10a6.5 6.5 0 1 1-2-4.7' }), svg('path', { d: 'M16.8 2.6v3.6h-3.6' }));
  return h(
    'button',
    { type: 'button', id: 'actualiser', class: `bouton principal actualiser ${suivi.occupe ? 'occupe' : ''}`, 'aria-disabled': String(suivi.occupe), onclick: () => !suivi.occupe && actions.actualiser() },
    fleche,
    suivi.occupe ? T().liste.verification : T().liste.actualiser,
  );
}

function nouvellesDe(suivi: Suivi, maj: number | null, actions: Actions): HTMLElement {
  const { bilan } = suivi;
  const t = T().liste;
  const etat = h('div', { class: 'etat-liste', role: 'status' });
  if (suivi.occupe) etat.append(h('p', { class: 'aide' }, t.demande));
  else if (bilan && 'erreur' in bilan) etat.append(h('p', { class: 'erreur-champ' }, bilan.erreur()));
  else if (bilan?.trouvees) etat.append(h('p', { class: 'bon' }, t.trouvees(bilan.trouvees)));
  else if (bilan) {
    etat.append(
      h('p', {}, t.rien(quand(suivi.verifie), maj ? quand(maj) : null)),
      h('p', { class: 'aide' }, t.attends[0], h('button', { type: 'button', class: 'lien-texte', onclick: () => actions.collerPartie() }, t.attends[1]), t.attends[2]),
    );
  } else etat.append(h('p', { class: 'aide' }, t.verifie(quand(suivi.verifie))));
  return etat;
}

const versLeBilan = (actions: Actions) =>
  h('button', { type: 'button', class: 'vers-bilan', onclick: () => actions.bilan() }, h('strong', {}, T().bilan.ouvrir), h('span', { class: 'detail' }, T().bilan.ouvrirAide));

function corps(contenu: ContenuListe, actions: Actions): HTMLElement {
  const t = T().liste;
  if (contenu.etat === 'chargement') {
    return h(
      'div',
      { class: 'squelettes', role: 'status' },
      h('span', { class: 'cache' }, t.chargement),
      ...Array.from({ length: 6 }, () => h('div', { class: 'squelette' })),
    );
  }
  if (contenu.etat === 'erreur') {
    return h(
      'div',
      { class: 'vide', role: 'alert' },
      h('p', {}, contenu.message()),
      h('button', { type: 'button', class: 'bouton principal', onclick: () => actions.reessayer() }, t.reessayer),
    );
  }

  const { parties, variantes, classements } = contenu.contenu;
  const note = variantes
    ? h('p', { class: 'aide' }, t.variantes(variantes))
    : null;
  if (!parties.length) {
    return h('div', { class: 'vide' }, nouvellesDe(contenu.suivi, contenu.contenu.maj, actions), versLeBilan(actions), h('p', {}, t.vide), note);
  }

  const ul = h('ul', { class: `parties ${contenu.arrivee ? 'arrivee' : ''}` });
  const plus = h('button', { type: 'button', class: 'bouton' });
  let montrees = 0;
  const ajouter = () => {
    ul.append(...parties.slice(montrees, montrees + PAR_PAGE).map((p, i) => ligne(p, classements, i, contenu.suivi.nouvelles.has(p.id), actions.ouvrir)));
    montrees = Math.min(parties.length, montrees + PAR_PAGE);
    plus.hidden = montrees >= parties.length;
    plus.textContent = t.plus(parties.length - montrees);
  };
  plus.addEventListener('click', () => {
    ul.classList.remove('arrivee');
    ajouter();
  });
  ajouter();
  return h(
    'div',
    {},
    nouvellesDe(contenu.suivi, contenu.contenu.maj, actions),
    versLeBilan(actions),
    h('p', { class: 'aide' }, t.compte(parties.length)),
    ul,
    plus,
    note,
  );
}
