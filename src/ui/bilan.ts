// Le bilan du compte : des faits comptés sur une période, et les parties derrière chaque chiffre.
import type { Mois, PartieChessCom } from '../lib/chesscom.ts';
import type { FaitsDePartie, Longueur, MatRate } from '../lib/faits.ts';
import { ASSEZ, relever, releverMats, releverTemps, type Filtre, type Genre, type Lecture, type Ouverture, type Periode, type ParResultat } from '../lib/releve.ts';
import { T } from '../textes/index.ts';
import { h } from './dom.ts';

const PAR_PAGE = 8;
const OUVERTURES_MONTREES = 8;

export interface OptionsBilan {
  nom: string;
  filtre: Filtre;
  /** Lit les parties sur chess.com. `avance` reçoit le nombre de parties lues. */
  lire(f: Filtre, signal: AbortSignal, avance: (n: number) => void): Promise<Lecture>;
  /** Cherche les mats et lit la dernière position de chaque partie. */
  calculer(parties: PartieChessCom[], signal: AbortSignal, avance: (n: number) => void): Promise<Map<string, FaitsDePartie | null>>;
  message(e: unknown): string;
  changer(f: Filtre): void;
  ouvrir(p: PartieChessCom, mois: Mois, mat?: MatRate): void;
  retour(): void;
}

export interface Bilan {
  element: HTMLElement;
  filtre(): Filtre;
  detruire(): void;
}

interface Ligne {
  partie: PartieChessCom;
  detail?: string;
  mat?: MatRate;
}

const RESULTATS = ['gagne', 'nulle', 'perdu'] as const;
/** « 2026-12-01 », dans le fuseau de l'appareil. */
const dateDe = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nombre = (p: ParResultat) => RESULTATS.map((r) => p[r].length) as [number, number, number];

export function ecranBilan(options: OptionsBilan): Bilan {
  const t = T().bilan;
  let filtre = options.filtre;
  let arret = new AbortController();
  let moisDe = new Map<string, Mois>();
  /** Dates de la plus vieille et de la plus récente partie du bilan affiché. */
  let portee: { du: number; au: number } | null = null;

  // ---------- choix ----------
  const choisir = <K extends string>(id: string, texte: string, valeurs: Record<K, string>, ordre: K[], valeur: K, action: (v: K) => void) =>
    h(
      'div',
      { class: 'champ' },
      h('label', { htmlFor: id }, texte),
      h('select', { id, onchange: (e: Event) => action((e.target as HTMLSelectElement).value as K) }, ...ordre.map((k) => h('option', { value: k, selected: k === valeur }, valeurs[k]))),
    );
  const date = (id: string, cle: 'du' | 'au') =>
    h('input', { type: 'date', id, value: filtre[cle], 'aria-describedby': 'erreur-dates', onchange: (e: Event) => changer({ [cle]: (e.target as HTMLInputElement).value }) });
  const [champDu, champAu] = [date('du', 'du'), date('au', 'au')];
  const champ = (texte: string, entree: HTMLInputElement) => h('div', { class: 'champ' }, h('label', { htmlFor: entree.id }, texte), entree);
  const dates = h('div', { class: 'dates' }, champ(t.du, champDu), champ(t.au, champAu));
  const erreurDates = h('p', { class: 'erreur-champ', id: 'erreur-dates', role: 'alert' });
  const choix = h(
    'div',
    { class: 'choix-bilan' },
    choisir<Periode>('periode', t.periode, t.periodes, ['recentes', '30', '90', 'dates'], filtre.periode, (periode) => changer({ periode })),
    dates,
    choisir<Genre>('genre', t.genre, t.genres, ['toutes', 'classees', 'amicales'], filtre.genre, (genre) => changer({ genre })),
  );
  function changer(f: Partial<Filtre>): void {
    // Les dates partent de celles qui sont déjà à l'écran.
    if (f.periode === 'dates' && !filtre.du && !filtre.au && portee) f = { ...f, du: dateDe(portee.du), au: dateDe(portee.au) };
    filtre = { ...filtre, ...f };
    for (const [champ, cle] of [[champDu, 'du'], [champAu, 'au']] as const) if (champ.value !== filtre[cle]) champ.value = filtre[cle];
    dates.hidden = filtre.periode !== 'dates';
    const inverse = filtre.periode === 'dates' && !!filtre.du && !!filtre.au && filtre.au < filtre.du;
    erreurDates.textContent = inverse ? t.datesInversees : '';
    if (inverse) return;
    options.changer(filtre);
    void charger();
  }

  // ---------- pièces de la page ----------
  const etat = h('div', { class: 'etat-bilan', role: 'status' });
  const corps = h('div', { class: 'cartes-bilan' });
  const element = h(
    'div',
    { class: 'page-bilan' },
    h('button', { type: 'button', class: 'lien-retour', onclick: () => options.retour() }, t.retour),
    h('h1', {}, t.titre(options.nom)),
    choix,
    erreurDates,
    etat,
    corps,
  );

  /** Les parties derrière un chiffre. Elles se dessinent seulement quand on ouvre la ligne. */
  function listeDe(lignes: Ligne[]): Node[] {
    const ul = h('ul', { class: 'parties-bilan' });
    const plus = h('button', { type: 'button', class: 'bouton' });
    let montrees = 0;
    const ajouter = () => {
      const suite = lignes.slice(montrees, montrees + PAR_PAGE).map(({ partie: p, detail, mat }) =>
        h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'partie-bilan', onclick: () => options.ouvrir(p, moisDe.get(p.id)!, mat) },
            h('strong', {}, T().contre(p.adversaire.nom)),
            h('span', { class: 'detail' }, [T().jour(p.fin), T().resultats[p.resultat], detail].filter(Boolean).join(', ')),
          ),
        ),
      );
      ul.append(...suite);
      montrees += suite.length;
      plus.hidden = montrees >= lignes.length;
      plus.textContent = t.plus(lignes.length - montrees);
      return suite;
    };
    // Le bouton descend ou disparaît : au clavier, on reste sur la première partie ajoutée.
    plus.addEventListener('click', () => ajouter()[0]?.querySelector('button')?.focus());
    ajouter();
    return [ul, plus];
  }

  /** Une ligne avec son chiffre, qui s'ouvre sur ses parties. Sans partie derrière, elle ne s'ouvre pas. */
  function rangee(nom: string, valeur: string, lignes: Ligne[], dessous?: Node): HTMLElement {
    const contenu = [h('span', { class: 'nom-rangee' }, nom), h('span', { class: 'valeur-rangee' }, valeur), ...(dessous ? [dessous] : [])];
    if (!lignes.length) return h('div', { class: 'rangee sans-partie' }, ...contenu);
    const bloc = h('details', { class: 'rangee' }, h('summary', {}, ...contenu)) as HTMLDetailsElement;
    bloc.addEventListener('toggle', () => bloc.open && bloc.childElementCount === 1 && bloc.append(...listeDe(lignes)));
    return bloc;
  }
  const simples = (parties: PartieChessCom[]): Ligne[] => parties.map((partie) => ({ partie }));

  /** Parts gagnées, nulles et perdues. Les mêmes nombres sont écrits à côté. */
  const barre = (p: ParResultat) => h('span', { class: 'barre-issues', 'aria-hidden': 'true' }, ...RESULTATS.filter((r) => p[r].length).map((r) => h('span', { class: r, style: `flex-grow:${p[r].length}` })));

  const carte = (titre: string, classe: string, ...enfants: (Node | null)[]) => h('section', { class: `carte-bilan ${classe}` }, h('h2', {}, titre), ...enfants);
  const aide = (texte: string) => h('p', { class: 'aide' }, texte);

  // ---------- sections ----------
  function resultats(par: ParResultat, total: number): HTMLElement {
    const part = (n: number) => (total >= ASSEZ ? ` (${T().pour100((n / total) * 100)})` : '');
    return carte(t.resultats, '', barre(par), ...RESULTATS.map((r) => rangee(t.issues[r], `${par[r].length}${part(par[r].length)}`, simples(par[r]))));
  }

  function fins(r: ReturnType<typeof relever>): HTMLElement {
    const groupe = (issue: 'gagne' | 'perdu' | 'nulle') =>
      r.fins[issue].length ? [h('h3', {}, t.quand[issue]), ...r.fins[issue].map(([code, parties]) => rangee(t.facons[issue][code] ?? t.autreFin, String(parties.length), simples(parties)))] : [];
    return carte(t.fins, '', ...groupe('gagne'), ...groupe('perdu'), ...groupe('nulle'));
  }

  function ouvertures(r: ReturnType<typeof relever>): HTMLElement {
    const ligne = (o: Ouverture) => {
      const [g, n, p] = nombre(o.par);
      return rangee(o.nom === null ? t.sansNom : t.ouverture(o.nom), String(o.parties.length), simples(o.parties), h('span', { class: 'issues-ouverture' }, barre(o.par), h('span', { class: 'detail' }, t.compte(g, n, p))));
    };
    const cote = (c: 'white' | 'black') => {
      const toutes = r.ouvertures[c];
      const assez = toutes.filter((o) => o.parties.length >= ASSEZ);
      const petites = toutes.filter((o) => o.parties.length < ASSEZ);
      const montrees = Math.max(OUVERTURES_MONTREES - assez.length, 3);
      const cachees = petites.slice(montrees);
      const bloc = h('div', { class: 'cote-ouvertures' }, h('h3', {}, t.avec[c]), toutes.length ? null : aide(t.aucuneCouleur), ...assez.map(ligne));
      if (petites.length) bloc.append(h('p', { class: 'aide seuil' }, t.moins), ...petites.slice(0, montrees).map(ligne));
      if (cachees.length) {
        const bouton = h('button', { type: 'button', class: 'bouton' }, cachees.length > 1 ? t.toutesOuvertures(cachees.length) : t.uneOuverture);
        bouton.addEventListener('click', () => {
          const suite = cachees.map(ligne);
          bouton.replaceWith(...suite);
          suite[0].querySelector('summary')?.focus();
        });
        bloc.append(bouton);
      }
      return bloc;
    };
    return carte(t.ouvertures, 'large', aide(t.aideOuvertures), h('div', { class: 'deux-cotes' }, cote('white'), cote('black')));
  }

  function mats(parties: PartieChessCom[], faits: Map<string, FaitsDePartie | null>): Node[] {
    const m = releverMats(parties, faits);
    const ligne = (en: Longueur) => {
      const [rates, sur] = [m.rates[en - 1], m.occasions[en - 1]];
      const valeur = !sur ? t.sansOccasion : rates.length ? t.rates(rates.length, sur) : t.toutJoue(sur);
      return rangee(en === 1 ? t.enUn : t.enDeux, valeur, rates.map(({ partie, ...mat }) => ({ partie, mat, detail: t.mat(mat.en, mat.coup) })));
    };
    const manquantes = parties.length - m.lues;
    return [ligne(1), ligne(2), aide(t.aideMats), ...(manquantes ? [aide(t.illisibles(manquantes))] : [])];
  }

  function temps(l: Lecture, faits: Map<string, FaitsDePartie | null> | null): Node[] {
    const x = releverTemps(l.parties, l.classements, faits);
    if (!x.parties.length) return [h('p', {}, t.aucuneAuTemps)];
    const lignes = (parties: PartieChessCom[]): Ligne[] => parties.map((partie) => ({ partie, detail: x.points.has(partie.id) ? t.points(x.points.get(partie.id)!) : undefined }));
    return [
      rangee(t.auTemps, String(x.parties.length), lignes(x.parties)),
      ...(x.enAvance ? [rangee(t.enAvance, String(x.enAvance.length), lignes(x.enAvance))] : []),
      h('p', {}, x.points.size ? t.pointsEnTout(x.total, x.points.size, x.parties.length) : t.pointsInconnus),
      ...(x.enAvance ? [aide(t.aideAvance)] : []),
      ...(x.illisibles ? [aide(t.illisibles(x.illisibles))] : []),
    ];
  }

  // ---------- chargement ----------
  async function charger(): Promise<void> {
    arret.abort();
    arret = new AbortController();
    const { signal } = arret;
    const progres = h('p', { class: 'aide' }, t.lecture(0));
    etat.replaceChildren(progres);
    corps.setAttribute('aria-busy', 'true');
    corps.classList.add('en-attente');
    let l: Lecture;
    try {
      l = await options.lire(filtre, signal, (n) => (progres.textContent = t.lecture(n)));
    } catch (e) {
      if (signal.aborted) return;
      corps.replaceChildren();
      return void etat.replaceChildren(h('p', { class: 'erreur-champ' }, options.message(e)), h('button', { type: 'button', class: 'bouton principal', onclick: () => void charger() }, T().liste.reessayer));
    } finally {
      if (!signal.aborted) {
        corps.removeAttribute('aria-busy');
        corps.classList.remove('en-attente');
      }
    }
    if (signal.aborted) return;
    moisDe = l.mois;
    const { parties } = l;
    if (!parties.length) {
      corps.replaceChildren();
      return void etat.replaceChildren(h('p', {}, t.vide), ...(l.moisLimites ? [aide(t.moisLimites)] : []));
    }
    etat.replaceChildren(
      h('p', { class: 'portee' }, t.portee(parties.length, parties.at(-1)!.fin, parties[0].fin)),
      ...(parties.length < ASSEZ ? [h('p', {}, t.peu(parties.length))] : []),
      aide([t.mode, l.variantes && t.sansVariantes, l.coupee && t.coupee, l.moisLimites && t.moisLimites].filter(Boolean).join(' ')),
    );
    portee = { du: parties.at(-1)!.fin, au: parties[0].fin };
    const r = relever(parties);
    const calcul = h('div', { class: 'contenu-carte' });
    const compteur = h('p', { class: 'aide' }, t.calcul(0, parties.length));
    const jauge = h('progress', { max: parties.length, value: 0, 'aria-label': t.mats });
    calcul.append(compteur, jauge);
    const contenuTemps = h('div', { class: 'contenu-carte' }, ...temps(l, null));
    // Deux colonnes séparées : une ligne qui s'ouvre d'un côté ne fait pas de trou de l'autre.
    corps.replaceChildren(
      h('div', { class: 'colonne-bilan' }, resultats(r.par, parties.length), fins(r)),
      h('div', { class: 'colonne-bilan' }, carte(t.mats, '', calcul), carte(t.temps, '', contenuTemps)),
      ouvertures(r),
    );
    try {
      const faits = await options.calculer(parties, signal, (n) => {
        jauge.value = n;
        if (n % 10 === 0) compteur.textContent = t.calcul(n, parties.length);
      });
      if (signal.aborted) return;
      calcul.replaceChildren(...mats(parties, faits));
      const ouvert = !!contenuTemps.querySelector('details[open]');
      contenuTemps.replaceChildren(...temps(l, faits));
      if (ouvert) contenuTemps.querySelector('details')!.open = true;
    } catch {
      if (!signal.aborted) calcul.replaceChildren(h('p', { role: 'alert' }, t.calculRate));
    }
  }

  dates.hidden = filtre.periode !== 'dates';
  void charger();
  return { element, filtre: () => filtre, detruire: () => arret.abort() };
}
