import { EXEMPLES, type Exemple } from '../exemples.ts';
import { nettoyerNom } from '../lib/chesscom.ts';
import { lireAnalyse, lireNom, lireRecentes, type Recente } from '../lib/memoire.ts';
import { APERCU } from '../reglages.ts';
import { h, pluriel } from './dom.ts';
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

const formatJour = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long' });
const RESULTATS = { gagne: 'Gagnée', perdu: 'Perdue', nulle: 'Nulle' } as const;

function reprise(actions: Actions): HTMLElement | null {
  const recentes = lireRecentes();
  if (!recentes.length) return null;
  return h(
    'section',
    { class: 'exemples reprise', 'aria-labelledby': 'titre-reprise' },
    h('h2', { id: 'titre-reprise' }, 'Tes dernières parties ouvertes'),
    h(
      'ul',
      {},
      ...recentes.map((r) => {
        const compte = lireAnalyse(r.id)?.compte;
        const n = compte ? compte.revoir + compte.erreur + compte.grosse : null;
        const etat = n === null ? 'pas encore analysée' : n ? `${pluriel(n, 'erreur')} à revoir` : 'aucune erreur';
        return h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'ligne-exemple', onclick: () => actions.reprendre(r) },
            h('strong', {}, `Contre ${r.adversaire}`),
            h('span', {}, `${RESULTATS[r.resultat]} le ${formatJour.format(r.fin)}, ${etat}`),
          ),
        );
      }),
    ),
    h('button', { type: 'button', class: 'lien-retour', onclick: () => actions.effacer() }, 'Effacer mon nom et mes analyses de cet appareil'),
  );
}

export function ecranAccueil(actions: Actions, erreurInitiale = '', nomInitial = '', colleOuvert = false): HTMLElement {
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
      h('p', { class: 'chapeau' }, "Le site va chercher tes parties, les analyse sur ton appareil et t'explique ce que chaque erreur a coûté et te montre le bon coup."),
      APERCU &&
        h(
          'p',
          { class: 'avis' },
          'Dans cet aperçu, la recherche par nom est bloquée. Essaie une partie célèbre ou colle un PGN plus bas.',
        ),
      formulaire,
    ),
    reprise(actions),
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
      { class: 'coller', open: colleOuvert },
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
