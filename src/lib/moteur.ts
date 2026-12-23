// Pilote Stockfish avec le protocole UCI. Le moteur roule dans un Web Worker, sur l'appareil du visiteur.
import type { Couleur, Evaluation } from './evaluation.ts';

/** Ce qu'il faut pour parler au moteur. Un Worker du navigateur convient tel quel. */
export interface Canal {
  envoyer(commande: string): void;
  ecouter(surLigne: (ligne: string) => void, surErreur: (e: Error) => void): void;
  fermer(): void;
}

export interface Reponse {
  evaluation: Evaluation;
  /** Meilleure suite, en notation UCI. Le premier coup est le meilleur coup. */
  suite: string[];
  profondeur: number;
}

/** Lit une ligne « info » et la ramène au point de vue des Blancs. */
export function lireInfo(ligne: string, trait: Couleur): Reponse | null {
  if (!ligne.startsWith('info ') || / (lowerbound|upperbound) /.test(ligne)) return null;
  const score = ligne.match(/ score (cp|mate) (-?\d+)/);
  const suite = ligne.match(/ pv (.+)$/);
  const profondeur = ligne.match(/ depth (\d+)/);
  if (!score || !suite || !profondeur) return null;
  const valeur = Number(score[2]) * (trait === 'white' ? 1 : -1);
  return {
    evaluation: { type: score[1] === 'cp' ? 'cp' : 'mat', valeur: valeur || 0 },
    suite: suite[1].trim().split(/\s+/),
    profondeur: Number(profondeur[1]),
  };
}

export class Moteur {
  #canal: Canal;
  #pret: Promise<void>;
  #surLigne: (ligne: string) => void = () => {};
  #surErreur: (e: Error) => void = () => {};

  constructor(canal: Canal) {
    this.#canal = canal;
    canal.ecouter(
      (l) => this.#surLigne(l),
      (e) => this.#surErreur(e),
    );
    this.#pret = this.#attendre('uci', (l) => l === 'uciok')
      .then(() => {
        canal.envoyer('setoption name Hash value 32');
        return this.#attendre('isready', (l) => l === 'readyok');
      });
    this.#pret.catch(() => {});
  }

  #attendre(commande: string, fini: (ligne: string) => boolean): Promise<void> {
    return new Promise((ok, non) => {
      this.#surErreur = non;
      this.#surLigne = (l) => {
        if (fini(l)) ok();
      };
      this.#canal.envoyer(commande);
    });
  }

  get pret(): Promise<void> {
    return this.#pret;
  }

  #file: Promise<unknown> = Promise.resolve();

  /** Évalue la position obtenue en jouant `coups` à partir de `fenDepart`. Les demandes passent une à la fois. */
  evaluer(fenDepart: string, coups: string[], trait: Couleur, profondeur: number): Promise<Reponse> {
    const tache = this.#file.then(() => this.#evaluer(fenDepart, coups, trait, profondeur));
    this.#file = tache.catch(() => {});
    return tache;
  }

  /**
   * Les `combien` meilleurs coups de la position, du meilleur au moins bon.
   * Avec `limite`, en millisecondes, le moteur s'arrête à ce moment même si la profondeur n'est pas atteinte.
   */
  comparer(fen: string, trait: Couleur, profondeur: number, combien: number, limite?: number): Promise<Reponse[]> {
    const tache = this.#file.then(() => this.#comparer(fen, trait, profondeur, combien, limite));
    this.#file = tache.catch(() => {});
    return tache;
  }

  async #comparer(fen: string, trait: Couleur, profondeur: number, combien: number, limite?: number): Promise<Reponse[]> {
    await this.#pret;
    const lignes: Reponse[] = [];
    this.#canal.envoyer('ucinewgame');
    this.#canal.envoyer(`setoption name MultiPV value ${combien}`);
    try {
      await this.#attendre('isready', (l) => l === 'readyok');
      this.#canal.envoyer(`position fen ${fen}`);
      await this.#attendre(`go depth ${profondeur}${limite ? ` movetime ${limite}` : ''}`, (l) => {
        const r = lireInfo(l, trait);
        if (r) lignes[Number(l.match(/ multipv (\d+)/)?.[1] ?? 1) - 1] = r;
        return l.startsWith('bestmove');
      });
    } finally {
      this.#canal.envoyer('setoption name MultiPV value 1');
    }
    return lignes.filter(Boolean);
  }

  async #evaluer(fenDepart: string, coups: string[], trait: Couleur, profondeur: number): Promise<Reponse> {
    await this.#pret;
    const position = `position fen ${fenDepart}${coups.length ? ` moves ${coups.join(' ')}` : ''}`;
    let derniere: Reponse | null = null;
    // On vide la mémoire du moteur entre deux positions. Sans ça, le résultat dépend de l'ordre des calculs,
    // et la même partie n'a pas toujours les mêmes erreurs d'une fois à l'autre.
    this.#canal.envoyer('ucinewgame');
    await this.#attendre('isready', (l) => l === 'readyok');
    this.#canal.envoyer(position);
    await this.#attendre(`go depth ${profondeur}`, (l) => {
      derniere = lireInfo(l, trait) ?? derniere;
      return l.startsWith('bestmove');
    });
    if (!derniere) throw new Error('Le moteur a répondu sans évaluation.');
    return derniere;
  }

  fermer(): void {
    this.#canal.fermer();
  }
}

declare global {
  interface Window {
    /** Rempli seulement dans la version en un seul fichier : le moteur est alors dans la page elle-même. */
    MOTEUR_INTEGRE?: { js: string; wasm: string };
  }
}

let adresse: string | null = null;

function adresseDuMoteur(): string {
  if (adresse) return adresse;
  const integre = window.MOTEUR_INTEGRE;
  if (integre) {
    // Une page ouverte par double-clic ne peut pas donner un second fichier au Worker.
    // Le Worker reçoit donc le moteur compilé dans son propre code, à la place d'un téléchargement.
    const amorce =
      `const octets=Uint8Array.from(atob("${integre.wasm}"),(c)=>c.charCodeAt(0));` +
      'self.fetch=async()=>new Response(octets,{headers:{"content-type":"application/wasm"}});\n';
    adresse = URL.createObjectURL(new Blob([amorce, atob(integre.js)], { type: 'text/javascript' }));
  } else {
    adresse = new URL('moteur/stockfish-19-lite-single.js', document.baseURI).href;
  }
  return adresse;
}

export function ouvrirMoteur(): Moteur {
  const worker = new Worker(adresseDuMoteur());
  return new Moteur({
    envoyer: (c) => worker.postMessage(c),
    ecouter: (surLigne, surErreur) => {
      worker.onmessage = (e) => surLigne(String(e.data));
      worker.onerror = (e) => surErreur(new Error(e.message || "Le moteur d'analyse n'a pas démarré."));
    },
    fermer: () => worker.terminate(),
  });
}
