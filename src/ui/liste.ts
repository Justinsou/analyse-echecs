import type { Mois, PartieChessCom, PartiesDuMois } from '../lib/chesscom.ts';
import type { Niveau } from '../lib/evaluation.ts';
import { lireAnalyse } from '../lib/memoire.ts';
import { h, partiesDe, pluriel } from './dom.ts';
import { marqueNiveau } from './marque.ts';

const PAR_PAGE = 40;
const formatMois = new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric' });
const formatJour = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export const cleMois = (m: Mois) => `${m.annee}-${m.mois}`;
const texteMois = (m: Mois) => formatMois.format(new Date(Number(m.annee), Number(m.mois) - 1, 1));

const RESULTATS = { gagne: 'Gagnée', perdu: 'Perdue', nulle: 'Nulle' } as const;

function etatAnalyse(partie: PartieChessCom): HTMLElement {
  const gardee = lireAnalyse(partie.id);
  if (!gardee) return h('span', { class: 'etat a-faire' }, 'Analyser');
  const { revoir, erreur, grosse } = gardee.compte;
  const total = revoir + erreur + grosse;
  if (!total) return h('span', { class: 'etat' }, 'Aucune erreur');
  const pire: Niveau = grosse ? 'grosse' : erreur ? 'erreur' : 'revoir';
  return h('span', { class: 'etat comptes' }, marqueNiveau(pire), pluriel(total, 'erreur'));
}

function ligne(partie: PartieChessCom, rang: number, ouvrir: (p: PartieChessCom) => void): HTMLElement {
  return h(
    'li',
    { style: `--rang:${rang}` },
    h(
      'button',
      { type: 'button', class: 'ligne-partie', onclick: () => ouvrir(partie) },
      h('span', { class: `resultat ${partie.resultat}` }, RESULTATS[partie.resultat]),
      h(
        'span',
        { class: 'qui' },
        h('strong', {}, partie.adversaire.nom, ' ', h('span', { class: 'classement' }, `(${partie.adversaire.classement})`)),
        h(
          'span',
          { class: 'detail' },
          [partie.couleur === 'white' ? 'Avec les Blancs' : 'Avec les Noirs', partie.cadence, partie.raison]
            .filter(Boolean)
            .join(', '),
        ),
      ),
      h('span', { class: 'quand' }, formatJour.format(partie.fin)),
      etatAnalyse(partie),
    ),
  );
}

export type ContenuListe =
  | { etat: 'chargement' }
  | { etat: 'erreur'; message: string }
  /** `arrivee` : ces parties viennent d'être lues, elles arrivent une à une. */
  | { etat: 'pret'; contenu: PartiesDuMois; arrivee: boolean };

interface Actions {
  changerMois(m: Mois): void;
  ouvrir(p: PartieChessCom): void;
  reessayer(): void;
}

export function ecranListe(nom: string, mois: Mois[], choisi: Mois | null, contenu: ContenuListe, actions: Actions): HTMLElement {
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
      'aria-label': 'Mois',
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
      h('h1', {}, partiesDe(nom)),
      mois.length > 0 &&
        h(
          'div',
          { class: 'choix-mois' },
          h('label', { htmlFor: 'mois' }, 'Mois'),
          choix,
          h('button', { type: 'button', class: 'bouton', disabled: index >= mois.length - 1, onclick: () => actions.changerMois(mois[index + 1]) }, 'Mois précédent'),
          h('button', { type: 'button', class: 'bouton', disabled: index <= 0, onclick: () => actions.changerMois(mois[index - 1]) }, 'Mois suivant'),
        ),
    ),
    corps(contenu, actions),
  );
}

function corps(contenu: ContenuListe, actions: Actions): HTMLElement {
  if (contenu.etat === 'chargement') {
    return h(
      'div',
      { class: 'squelettes', role: 'status' },
      h('span', { class: 'cache' }, 'Chargement des parties'),
      ...Array.from({ length: 6 }, () => h('div', { class: 'squelette' })),
    );
  }
  if (contenu.etat === 'erreur') {
    return h(
      'div',
      { class: 'vide', role: 'alert' },
      h('p', {}, contenu.message),
      h('button', { type: 'button', class: 'bouton principal', onclick: () => actions.reessayer() }, 'Réessayer'),
    );
  }

  const { parties, variantes } = contenu.contenu;
  const note = variantes
    ? h('p', { class: 'aide' }, `${pluriel(variantes, 'partie')} de variante (Chess960 et autres) ${variantes > 1 ? 'ne sont pas affichées' : "n'est pas affichée"}.`)
    : null;
  if (!parties.length) {
    return h('div', { class: 'vide' }, h('p', {}, 'Aucune partie à analyser ce mois-ci. Choisis un autre mois.'), note);
  }

  const ul = h('ul', { class: `parties ${contenu.arrivee ? 'arrivee' : ''}` });
  const plus = h('button', { type: 'button', class: 'bouton' });
  let montrees = 0;
  const ajouter = () => {
    ul.append(...parties.slice(montrees, montrees + PAR_PAGE).map((p, i) => ligne(p, i, actions.ouvrir)));
    montrees = Math.min(parties.length, montrees + PAR_PAGE);
    plus.hidden = montrees >= parties.length;
    plus.textContent = `Afficher plus de parties (${parties.length - montrees} de plus)`;
  };
  plus.addEventListener('click', () => {
    ul.classList.remove('arrivee');
    ajouter();
  });
  ajouter();
  return h(
    'div',
    {},
    h('p', { class: 'aide' }, `${pluriel(parties.length, 'partie')}. Choisis celle que tu veux comprendre. Une partie toute récente peut prendre jusqu'à 24 heures à apparaître.`),
    ul,
    plus,
    note,
  );
}
