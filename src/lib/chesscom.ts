// Lecture des parties publiques avec l'API de chess.com, sans compte ni mot de passe.
// Documentation : https://www.chess.com/announcements/view/published-data-api
// Les appels se font un à la fois, comme la documentation le demande.
import type { Couleur } from './evaluation.ts';

const RACINE = 'https://api.chess.com/pub/player';

export interface PartieChessCom {
  id: string;
  url: string;
  pgn: string;
  /** Date de fin, en millisecondes. */
  fin: number;
  cadence: string;
  typeCadence: string;
  couleur: Couleur;
  resultat: 'gagne' | 'perdu' | 'nulle';
  raison: string;
  adversaire: { nom: string; classement: number };
  classement: number;
}

export interface Mois {
  annee: string;
  mois: string;
}

export type CodeErreur = 'introuvable' | 'occupe' | 'reseau' | 'serveur';

export class ErreurChessCom extends Error {
  constructor(
    readonly code: CodeErreur,
    message: string,
  ) {
    super(message);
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
        throw new ErreurChessCom('introuvable', "chess.com ne trouve pas ce nom. Vérifie l'orthographe.");
      }
      erreur =
        reponse.status === 429
          ? new ErreurChessCom('occupe', 'chess.com reçoit trop de demandes. Réessaie dans une minute.')
          : new ErreurChessCom('serveur', `chess.com a répondu avec une erreur (${reponse.status}). Réessaie plus tard.`);
    } catch (e) {
      if (options.signal?.aborted) throw e;
      if (e instanceof ErreurChessCom) throw e;
      erreur = new ErreurChessCom('reseau', 'Impossible de joindre chess.com. Vérifie ta connexion et réessaie.');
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
  white: JoueurBrut;
  black: JoueurBrut;
}

const NULLES = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

const RAISONS: Record<string, string> = {
  checkmated: 'par mat',
  resigned: 'par abandon',
  timeout: 'au temps',
  abandoned: 'partie quittée',
  agreed: "d'un commun accord",
  repetition: 'par répétition',
  stalemate: 'par pat',
  insufficient: 'matériel insuffisant',
  '50move': 'règle des 50 coups',
  timevsinsufficient: 'temps contre matériel insuffisant',
};

export function convertirPartie(brute: PartieBrute, nom: string): PartieChessCom | null {
  // Les variantes (chess960, bughouse, etc.) ont d'autres règles : le site ne les analyse pas.
  if (brute.rules !== 'chess' || !brute.pgn) return null;
  const couleur: Couleur = brute.white.username.toLowerCase() === nom.toLowerCase() ? 'white' : 'black';
  const moi = brute[couleur];
  const autre = brute[couleur === 'white' ? 'black' : 'white'];
  const resultat = moi.result === 'win' ? 'gagne' : NULLES.has(moi.result) ? 'nulle' : 'perdu';
  const code = resultat === 'gagne' ? autre.result : moi.result;
  return {
    id: brute.uuid ?? brute.url,
    url: brute.url,
    pgn: brute.pgn,
    fin: brute.end_time * 1000,
    cadence: texteCadence(brute.time_control),
    typeCadence: brute.time_class,
    couleur,
    resultat,
    raison: RAISONS[code] ?? '',
    adversaire: { nom: autre.username, classement: autre.rating },
    classement: moi.rating,
  };
}

/** « 600 » devient « 10 min », « 180+2 » devient « 3 min + 2 s », « 1/86400 » devient « 1 jour par coup ». */
export function texteCadence(brut: string): string {
  const jours = brut.match(/^1\/(\d+)$/);
  if (jours) {
    const n = Math.round(Number(jours[1]) / 86400);
    return `${n} jour${n > 1 ? 's' : ''} par coup`;
  }
  const direct = brut.match(/^(\d+)(?:\+(\d+))?$/);
  if (!direct) return brut;
  const s = Number(direct[1]);
  const base = s < 60 ? `${s} s` : `${String(s / 60).replace('.', ',')} min`;
  return direct[2] ? `${base} + ${direct[2]} s` : base;
}

export interface PartiesDuMois {
  parties: PartieChessCom[];
  /** Nombre de parties laissées de côté parce que ce sont des variantes. */
  variantes: number;
  /** Moment où chess.com a mis cette liste à jour, s'il le dit. */
  maj: number | null;
}

/** Parties d'un mois, de la plus récente à la plus ancienne. */
export async function lirePartiesDuMois(nom: string, mois: Mois, options: Options = {}): Promise<PartiesDuMois> {
  const lu = await aLaFile(() => lireJson(`${RACINE}/${encodeURIComponent(nom)}/games/${mois.annee}/${mois.mois}`, options));
  const donnees = lu.donnees as { games?: PartieBrute[] };
  const brutes = donnees.games ?? [];
  const parties = brutes.map((b) => convertirPartie(b, nom)).filter((p) => p !== null);
  parties.sort((a, b) => b.fin - a.fin);
  return { parties, variantes: brutes.length - parties.length, maj: lu.maj };
}
