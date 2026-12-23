import type { Couleur } from './evaluation.ts';
import { lireFaits } from './faits.ts';

onmessage = ({ data }: MessageEvent<{ pgn: string; couleur: Couleur }>) => postMessage(lireFaits(data.pgn, data.couleur));
