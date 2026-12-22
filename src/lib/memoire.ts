// Garde les analyses et le dernier nom dans le navigateur du visiteur. Rien ne sort de l'appareil.
import { PROFONDEUR, type Position } from './analyse.ts';
import type { Evaluation, Niveau } from './evaluation.ts';
import type { Menace, MenacesDuCoup } from './menaces.ts';
import type { Conseil } from './position.ts';

const PREFIXE = 'analyse:2:';
const NOM = 'dernier-nom';

export interface AnalyseGardee {
  positions: Position[];
  /** Erreurs du joueur, pour la liste des parties. */
  compte: Record<Niveau, number>;
  /** Absent dans les analyses faites avant la recherche de menaces. */
  menaces?: Record<number, MenacesDuCoup>;
}

interface Compacte {
  /** Date de la dernière lecture ou écriture. */
  t: number;
  d: number;
  p: [string, string][];
  c: [number, number, number];
  /** Menaces : demi-coup, contre, pour, fait de position. Une menace s'écrit « 3 e2e4 e7e5 », et « 0 » veut dire que ce n'est pas un mat. */
  m2?: [number, string, string, (Conseil | null)?][];
}

const ecrireMenace = (m: Menace | null) => (m ? [m.mat ?? 0, ...m.suite].join(' ') : '');
function lireMenace(s: string): Menace | null {
  const [mat, ...suite] = s.split(' ');
  return suite.length ? { mat: Number(mat) || null, suite } : null;
}

const ecrireEval = (e: Evaluation) =>
  e.type === 'cp' ? `c${e.valeur}` : e.type === 'mat' ? `m${e.valeur}` : e.gagnant === 'white' ? 'w' : 'b';

function lireEval(s: string): Evaluation {
  if (s === 'w') return { type: 'mate', gagnant: 'white' };
  if (s === 'b') return { type: 'mate', gagnant: 'black' };
  return { type: s[0] === 'c' ? 'cp' : 'mat', valeur: Number(s.slice(1)) };
}

function coffre(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // navigation privée ou stockage bloqué
  }
}

export function lireAnalyse(id: string): AnalyseGardee | null {
  try {
    const brut = coffre()?.getItem(PREFIXE + id);
    if (!brut) return null;
    const v = JSON.parse(brut) as Compacte;
    if (v.d < PROFONDEUR) return null;
    return {
      positions: v.p.map(([e, s]) => ({ evaluation: lireEval(e), suite: s ? s.split(' ') : [] })),
      compte: { revoir: v.c[0], erreur: v.c[1], grosse: v.c[2] },
      menaces: v.m2 && Object.fromEntries(v.m2.map(([n, c, p, fait]) => [n, { contre: lireMenace(c), pour: lireMenace(p), fait: fait ?? null }])),
    };
  } catch {
    return null;
  }
}

export function garderAnalyse(id: string, a: AnalyseGardee): void {
  const c = coffre();
  if (!c) return;
  const valeur: Compacte = {
    t: Date.now(),
    d: PROFONDEUR,
    p: a.positions.map((p) => [ecrireEval(p.evaluation), p.suite.join(' ')]),
    c: [a.compte.revoir, a.compte.erreur, a.compte.grosse],
    m2: a.menaces && Object.entries(a.menaces).map(([n, x]) => [Number(n), ecrireMenace(x.contre), ecrireMenace(x.pour), x.fait ?? undefined]),
  };
  const texte = JSON.stringify(valeur);
  for (let essai = 0; essai < 4; essai++) {
    try {
      c.setItem(PREFIXE + id, texte);
      return;
    } catch {
      if (!libererPlace(c)) return;
    }
  }
}

/** Enlève le quart le plus ancien des analyses gardées. */
function libererPlace(c: Storage): boolean {
  const cles = Object.keys(c).filter((k) => k.startsWith(PREFIXE));
  if (!cles.length) return false;
  const age = (k: string) => Number(c.getItem(k)?.match(/"t":(\d+)/)?.[1] ?? 0);
  cles.sort((a, b) => age(a) - age(b));
  for (const k of cles.slice(0, Math.ceil(cles.length / 4))) c.removeItem(k);
  return true;
}

export function lireNom(): string {
  try {
    return coffre()?.getItem(NOM) ?? '';
  } catch {
    return '';
  }
}

export function garderNom(nom: string): void {
  try {
    coffre()?.setItem(NOM, nom);
  } catch {
    /* tant pis : le nom sera à retaper */
  }
}

const RECENTES = 'recentes';
const NOMBRE_RECENTES = 3;

/** Une partie ouverte depuis la liste, pour y revenir plus tard. */
export interface Recente {
  nom: string;
  mois: string;
  id: string;
  adversaire: string;
  resultat: 'gagne' | 'perdu' | 'nulle';
  fin: number;
}

export function lireRecentes(): Recente[] {
  try {
    const v = JSON.parse(coffre()?.getItem(RECENTES) ?? '[]') as Recente[];
    return Array.isArray(v) ? v.filter((r) => r?.nom && r.mois && r.id && r.adversaire).slice(0, NOMBRE_RECENTES) : [];
  } catch {
    return [];
  }
}

export function garderRecente(r: Recente): void {
  try {
    coffre()?.setItem(RECENTES, JSON.stringify([r, ...lireRecentes().filter((x) => x.id !== r.id)].slice(0, NOMBRE_RECENTES)));
  } catch {
    /* tant pis : la partie reste dans la liste du mois */
  }
}

const VU = 'vu:';

/** Fin de la partie la plus récente déjà montrée pour ce joueur. Sert à marquer les nouvelles. */
export function lireDerniereVue(nom: string): number | null {
  try {
    return Number(coffre()?.getItem(VU + nom)) || null;
  } catch {
    return null;
  }
}

export function garderDerniereVue(nom: string, fin: number): void {
  try {
    coffre()?.setItem(VU + nom, String(fin));
  } catch {
    /* tant pis : la prochaine visite ne marquera pas les nouvelles */
  }
}

const LANGUE = 'langue';

export function lireLangue(): string | null {
  try {
    return coffre()?.getItem(LANGUE) ?? null;
  } catch {
    return null;
  }
}

export function garderLangue(l: string): void {
  try {
    coffre()?.setItem(LANGUE, l);
  } catch {
    /* tant pis : le site suivra la langue du navigateur */
  }
}

/** Efface de cet appareil le nom, les parties récentes et les analyses. */
export function toutEffacer(): void {
  const c = coffre();
  if (!c) return;
  for (const k of Object.keys(c)) if (k === NOM || k === RECENTES || k.startsWith(PREFIXE) || k.startsWith(VU)) c.removeItem(k);
}
