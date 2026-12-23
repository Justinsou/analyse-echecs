// Lecture des parties publiques avec l'API de chess.com, sans compte ni mot de passe.
// Documentation : https://www.chess.com/announcements/view/published-data-api
// Les appels se font un à la fois, comme la documentation le demande.
import { T } from '../textes/index.ts';
import type { Couleur } from './evaluation.ts';
import type { Classement } from './points.ts';

const RACINE = 'https://api.chess.com/pub/player';

export interface PartieChessCom {
  id: string;
  url: string;
  pgn: string;
  /** Date de fin, en millisecondes. */
  fin: number;
  /** Brute, comme « 180+2 ». Voir `texteCadence`. */
  cadence: string;
  typeCadence: string;
  couleur: Couleur;
  resultat: 'gagne' | 'perdu' | 'nulle';
  /** Code de chess.com, comme « checkmated ». */
  raison: string;
  adversaire: { nom: string; classement: number };
  /** Classement du joueur après la partie. */
  classement: number;
  /** Faux pour une partie amicale, qui ne change pas le classement. */
  classee: boolean;
}

export interface Mois {
  annee: string;
  mois: string;
}

export type CodeErreur = 'introuvable' | 'occupe' | 'reseau' | 'serveur';

export class ErreurChessCom extends Error {
  constructor(
    readonly code: CodeErreur,
    readonly statut = '',
  ) {
    super(code);
  }
}

/**
 * Accepte ce que les gens collent vraiment : espaces, majuscules, arobase ou lien de profil.
 * Rend null si ce n'est pas un nom possible.
 */
export function nettoyerNom(saisie: string): string | null {
  let nom = saisie.trim();
  const lien = nom.match(/chess\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:member|stats\/[a-z/]*|games\/archive)\/([^/?#\s]+)/i);
  if (lien) nom = lien[1];
  nom = nom.replace(/^@/, '').toLowerCase();
  return /^[a-z0-9_-]{2,50}$/.test(nom) ? nom : null;
}

type Fetch = typeof fetch;

const attendre = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok, non) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), non(signal.reason)), { once: true });
  });

let file: Promise<unknown> = Promise.resolve();

/** Met les appels à la queue leu leu. */
function aLaFile<T>(tache: () => Promise<T>): Promise<T> {
  const suite = file.then(tache, tache);
  file = suite.catch(() => {});
  return suite;
}

export interface Options {
  signal?: AbortSignal;
  fetch?: Fetch;
  /** Demande à chess.com ce qu'il a de plus récent, sans se fier à la copie du navigateur. */
  frais?: boolean;
  /** Pauses entre les essais, en millisecondes. */
  pauses?: number[];
}

async function lireJson(url: string, options: Options): Promise<{ donnees: unknown; maj: number | null }> {
  const aller = options.fetch ?? fetch;
  const pauses = options.pauses ?? [800, 2500];
  for (let essai = 0; ; essai++) {
    options.signal?.throwIfAborted();
    let erreur: ErreurChessCom;
    try {
      const reponse = await aller(url, { signal: options.signal, cache: options.frais ? 'no-cache' : 'default' });
      if (reponse.ok) return { donnees: await reponse.json(), maj: Date.parse(reponse.headers.get('last-modified') ?? '') || null };
      if (reponse.status === 404 || reponse.status === 410) {
        throw new ErreurChessCom('introuvable');
      }
      erreur =
        reponse.status === 429
          ? new ErreurChessCom('occupe')
          : new ErreurChessCom('serveur', String(reponse.status));
    } catch (e) {
      if (options.signal?.aborted) throw e;
      if (e instanceof ErreurChessCom) throw e;
      erreur = new ErreurChessCom('reseau');
    }
    if (essai >= pauses.length) throw erreur;
    await attendre(pauses[essai], options.signal);
  }
}

/** Mois où le joueur a des parties, du plus récent au plus ancien. */
export async function listerMois(nom: string, options: Options = {}): Promise<Mois[]> {
  const lu = await aLaFile(() => lireJson(`${RACINE}/${encodeURIComponent(nom)}/games/archives`, options));
  const donnees = lu.donnees as { archives?: string[] };
  return (donnees.archives ?? [])
    .map((u) => u.match(/\/(\d{4})\/(\d{2})$/))
    .filter((m) => m !== null)
    .map((m) => ({ annee: m[1], mois: m[2] }))
    .reverse();
}

interface JoueurBrut {
  username: string;
  rating: number;
  result: string;
}

interface PartieBrute {
  url: string;
  uuid?: string;
  pgn?: string;
  end_time: number;
  time_control: string;
  time_class: string;
  rules: string;
  rated?: boolean;
  white: JoueurBrut;
  black: JoueurBrut;
}

const NULLES = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

const joueursDe = (brute: PartieBrute, nom: string): { couleur: Couleur; moi: JoueurBrut; autre: JoueurBrut } =>
  brute.white.username.toLowerCase() === nom.toLowerCase() ? { couleur: 'white', moi: brute.white, autre: brute.black } : { couleur: 'black', moi: brute.black, autre: brute.white };
const resultatDe = ({ result }: JoueurBrut) => (result === 'win' ? 'gagne' : NULLES.has(result) ? 'nulle' : 'perdu');
const SCORES = { gagne: 1, nulle: 0.5, perdu: 0 };
const idDe = (brute: PartieBrute) => brute.uuid ?? brute.url;

export function convertirPartie(brute: PartieBrute, nom: string): PartieChessCom | null {
  // Les variantes (chess960, bughouse, etc.) ont d'autres règles : le site ne les analyse pas.
  if (brute.rules !== 'chess' || !brute.pgn) return null;
  const { couleur, moi, autre } = joueursDe(brute, nom);
  const resultat = resultatDe(moi);
  const code = resultat === 'gagne' ? autre.result : moi.result;
  return {
    id: idDe(brute),
    url: brute.url,
    pgn: brute.pgn,
    fin: brute.end_time * 1000,
    cadence: brute.time_control,
    typeCadence: brute.time_class,
    couleur,
    resultat,
    raison: code,
    adversaire: { nom: autre.username, classement: autre.rating },
    classement: moi.rating,
    classee: brute.rated === true,
  };
}

/** « 600 » devient « 10 min », « 180+2 » devient « 3 min + 2 s », « 1/86400 » devient « 1 jour par coup ». */
export function texteCadence(brut: string): string {
  const jours = brut.match(/^1\/(\d+)$/);
  if (jours) {
    const n = Math.round(Number(jours[1]) / 86400);
    return T().cadence.jours(n);
  }
  const direct = brut.match(/^(\d+)(?:\+(\d+))?$/);
  if (!direct) return brut;
  const s = Number(direct[1]);
  const { minutes, secondes } = T().cadence;
  const base = s < 60 ? secondes(s) : minutes(s / 60);
  return direct[2] ? `${base} + ${secondes(Number(direct[2]))}` : base;
}

export interface PartiesDuMois {
  parties: PartieChessCom[];
  /** Nombre de parties laissées de côté parce que ce sont des variantes. */
  variantes: number;
  /** Moment où chess.com a mis cette liste à jour, s'il le dit. */
  maj: number | null;
  /** Classement après chaque partie classée, même celles que le site ne sait pas analyser. Les variantes ont leur propre classement. */
  classements: Classement[];
}

/** Parties d'un mois, de la plus récente à la plus ancienne. */
export async function lirePartiesDuMois(nom: string, mois: Mois, options: Options = {}): Promise<PartiesDuMois> {
  const lu = await aLaFile(() => lireJson(`${RACINE}/${encodeURIComponent(nom)}/games/${mois.annee}/${mois.mois}`, options));
  const donnees = lu.donnees as { games?: PartieBrute[] };
  const brutes = donnees.games ?? [];
  const parties = brutes.map((b) => convertirPartie(b, nom)).filter((p) => p !== null);
  parties.sort((a, b) => b.fin - a.fin);
  const classements = brutes
    .filter((b) => b.rules === 'chess' && b.rated === true)
    .map((b) => {
      const { moi, autre } = joueursDe(b, nom);
      return { id: idDe(b), fin: b.end_time * 1000, type: b.time_class, apres: moi.rating, score: SCORES[resultatDe(moi)], rival: autre.rating };
    });
  return { parties, variantes: brutes.length - parties.length, maj: lu.maj, classements };
}
