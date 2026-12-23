// Lit les faits de beaucoup de parties dans des Workers, pour que la page réponde pendant ce temps.
import type { PartieChessCom } from './chesscom.ts';
import type { FaitsDePartie } from './faits.ts';
import Ouvrier from './faits.worker.ts?worker&inline';

/** Gardés pendant la visite. Null : la partie ne se lit pas au complet, elle ne compte dans aucun total. */
const lus = new Map<string, FaitsDePartie | null>();

/** Lit les parties, la plus récente en premier. `avance` reçoit le nombre de parties déjà lues. Rejette si le calcul ne peut pas se faire. */
export function lireToutes(parties: PartieChessCom[], signal: AbortSignal, avance: (lues: number) => void): Promise<Map<string, FaitsDePartie | null>> {
  const reste = parties.filter((p) => !lus.has(p.id));
  let faites = parties.length - reste.length;
  return new Promise((ok, non) => {
    const ouvriers: Worker[] = [];
    const finir = (suite: () => void) => {
      for (const o of ouvriers) o.terminate();
      suite();
    };
    signal.throwIfAborted();
    signal.addEventListener('abort', () => finir(() => non(signal.reason)), { once: true });
    if (!reste.length) return ok(lus);
    // Au plus la moitié des cœurs, et jamais plus de trois.
    const combien = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2), reste.length));
    for (let i = 0; i < combien; i++) {
      const ouvrier = new Ouvrier();
      ouvriers.push(ouvrier);
      let encours = reste.shift()!;
      const donner = () => ouvrier.postMessage({ pgn: encours.pgn, couleur: encours.couleur });
      ouvrier.onmessage = ({ data }: MessageEvent<FaitsDePartie | null>) => {
        lus.set(encours.id, data);
        avance(++faites);
        if (faites === parties.length) return finir(() => ok(lus));
        const suivante = reste.shift();
        if (!suivante) return;
        encours = suivante;
        donner();
      };
      ouvrier.onerror = (e) => finir(() => non(new Error(e.message)));
      donner();
    }
  });
}
