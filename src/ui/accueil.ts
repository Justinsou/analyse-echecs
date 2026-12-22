import { EXEMPLES, type Exemple } from '../exemples.ts';
import { nettoyerNom } from '../lib/chesscom.ts';
import { lireAnalyse, lireNom, lireRecentes, type Recente } from '../lib/memoire.ts';
import { APERCU } from '../reglages.ts';
import { langueActuelle, T } from '../textes/index.ts';
import { h } from './dom.ts';
import photo from '../images/pieces.jpg';

interface Actions {
  chercher(nom: string): void;
  reprendre(r: Recente): void;
  /** Efface tout ce que le site garde sur cet appareil. */
  effacer(): void;
  ouvrirExemple(e: Exemple): void;
  /** Rend un message d'erreur, ou null si la partie s'ouvre. */
  ouvrirPgn(pgn: string): string | null;
}

function reprise(actions: Actions): HTMLElement | null {
  const recentes = lireRecentes();
  if (!recentes.length) return null;
  const t = T();
  return h(
    'section',
    { class: 'exemples reprise', 'aria-labelledby': 'titre-reprise' },
    h('h2', { id: 'titre-reprise' }, t.accueil.recentes),
    h(
      'ul',
      {},
      ...recentes.map((r) => {
        const compte = lireAnalyse(r.id)?.compte;
        const n = compte ? compte.revoir + compte.erreur + compte.grosse : null;
        const etat = n === null ? t.accueil.pasAnalysee : n ? t.accueil.aRevoir(n) : t.accueil.aucuneErreur;
        return h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'ligne-exemple', onclick: () => actions.reprendre(r) },
            h('strong', {}, t.contre(r.adversaire)),
            h('span', {}, t.accueil.recente(t.resultats[r.resultat], t.jour(r.fin), etat)),
          ),
        );
      }),
    ),
    h('button', { type: 'button', class: 'lien-retour', onclick: () => actions.effacer() }, t.accueil.effacer),
  );
}

export function ecranAccueil(actions: Actions, erreurInitiale = '', nomInitial = '', colleOuvert = false): HTMLElement {
  const t = T().accueil;
  const champ = h('input', {
    id: 'nom',
    name: 'nom',
    type: 'text',
    value: nomInitial || lireNom(),
    autocomplete: 'username',
    autocapitalize: 'none',
    spellcheck: false,
    required: true,
    'aria-describedby': 'nom-aide nom-erreur',
  });
  const erreur = h('p', { id: 'nom-erreur', class: 'erreur-champ', role: 'alert' }, erreurInitiale);
  const montrer = (message: string) => {
    erreur.textContent = message;
    if (message) champ.setAttribute('aria-invalid', 'true');
    else champ.removeAttribute('aria-invalid');
  };
  if (erreurInitiale) montrer(erreurInitiale);
  champ.addEventListener('input', () => {
    if (erreur.textContent && nettoyerNom(champ.value)) montrer('');
  });

  const formulaire = h(
    'form',
    {
      class: 'recherche',
      novalidate: true,
      onsubmit: (e: Event) => {
        e.preventDefault();
        const nom = nettoyerNom(champ.value);
        if (!nom) {
          montrer(
            champ.value.trim()
              ? t.nomInvalide
              : t.nomVide,
          );
          champ.focus();
          return;
        }
        actions.chercher(nom);
      },
    },
    h('label', { htmlFor: 'nom' }, t.nom),
    h('div', { class: 'rangee-champ' }, champ, h('button', { type: 'submit', class: 'bouton principal' }, t.voir)),
    erreur,
    h('p', { id: 'nom-aide', class: 'aide' }, t.aideNom),
  );

  const zonePgn = h('textarea', { id: 'pgn', rows: 6, spellcheck: false, 'aria-describedby': 'pgn-erreur' });
  const erreurPgn = h('p', { id: 'pgn-erreur', class: 'erreur-champ', role: 'alert' });
  zonePgn.addEventListener('input', () => (erreurPgn.textContent = ''));

  return h(
    'div',
    { class: 'accueil' },
    h(
      'section',
      { class: 'intro' },
      h('h1', {}, t.titre),
      h('p', { class: 'chapeau' }, t.chapeau),
      APERCU &&
        h(
          'p',
          { class: 'avis' },
          t.apercu,
        ),
      formulaire,
    ),
    reprise(actions),
    h('div', { class: 'photo' }, h('img', { src: photo, alt: '', width: 1225, height: 789 })),
    h(
      'section',
      { class: 'exemples', 'aria-labelledby': 'titre-exemples' },
      h('h2', { id: 'titre-exemples' }, t.exemples),
      h(
        'ul',
        {},
        ...EXEMPLES.map((e) =>
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', class: 'ligne-exemple', onclick: () => actions.ouvrirExemple(e) },
              h('strong', {}, e.titre[langueActuelle()]),
              h('span', {}, e.detail[langueActuelle()]),
            ),
          ),
        ),
      ),
    ),
    h(
      'details',
      { class: 'coller', open: colleOuvert },
      h('summary', {}, t.coller),
      h(
        'form',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            const message = zonePgn.value.trim() ? actions.ouvrirPgn(zonePgn.value) : t.pgnVide;
            erreurPgn.textContent = message ?? '';
          },
        },
        h('label', { htmlFor: 'pgn' }, t.pgn),
        zonePgn,
        erreurPgn,
        h('button', { type: 'submit', class: 'bouton' }, t.analyser),
      ),
    ),
  );
}
