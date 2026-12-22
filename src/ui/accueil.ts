import { EXEMPLES, type Exemple } from '../exemples.ts';
import { nettoyerNom } from '../lib/chesscom.ts';
import { lireNom } from '../lib/memoire.ts';
import { APERCU } from '../reglages.ts';
import { h } from './dom.ts';
import photo from '../images/pieces.jpg';

interface Actions {
  chercher(nom: string): void;
  ouvrirExemple(e: Exemple): void;
  /** Rend un message d'erreur, ou null si la partie s'ouvre. */
  ouvrirPgn(pgn: string): string | null;
}

export function ecranAccueil(actions: Actions, erreurInitiale = '', nomInitial = ''): HTMLElement {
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
              ? 'Un nom chess.com contient seulement des lettres, des chiffres, des tirets et des barres de soulignement.'
              : 'Entre ton nom chess.com pour continuer.',
          );
          champ.focus();
          return;
        }
        actions.chercher(nom);
      },
    },
    h('label', { htmlFor: 'nom' }, 'Ton nom chess.com'),
    h('div', { class: 'rangee-champ' }, champ, h('button', { type: 'submit', class: 'bouton principal' }, 'Voir mes parties')),
    erreur,
    h('p', { id: 'nom-aide', class: 'aide' }, 'Ton nom seulement. Aucun mot de passe, aucun compte à créer.'),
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
      h('h1', {}, 'Vois tes erreurs, partie par partie'),
      h('p', { class: 'chapeau' }, "Le site va chercher tes parties, les analyse sur ton appareil et te montre le coup qu'il fallait jouer."),
      APERCU &&
        h(
          'p',
          { class: 'avis' },
          'Dans cet aperçu, la recherche par nom est bloquée. Essaie une partie célèbre ou colle un PGN plus bas.',
        ),
      formulaire,
    ),
    h('div', { class: 'photo' }, h('img', { src: photo, alt: '', width: 1225, height: 789 })),
    h(
      'section',
      { class: 'exemples', 'aria-labelledby': 'titre-exemples' },
      h('h2', { id: 'titre-exemples' }, 'Essayer avec une partie célèbre'),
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
              h('strong', {}, e.titre),
              h('span', {}, e.detail),
            ),
          ),
        ),
      ),
    ),
    h(
      'details',
      { class: 'coller' },
      h('summary', {}, 'Coller une partie jouée ailleurs'),
      h(
        'form',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            const message = zonePgn.value.trim() ? actions.ouvrirPgn(zonePgn.value) : 'Colle une partie pour continuer.';
            erreurPgn.textContent = message ?? '';
          },
        },
        h('label', { htmlFor: 'pgn' }, 'Partie en format PGN'),
        zonePgn,
        erreurPgn,
        h('button', { type: 'submit', class: 'bouton' }, 'Analyser cette partie'),
      ),
    ),
  );
}
