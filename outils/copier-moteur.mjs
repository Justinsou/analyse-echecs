// Copie Stockfish (version lite, un seul fil) du paquet npm vers public/moteur.
import { copyFileSync, mkdirSync } from 'node:fs';

const source = new URL('../node_modules/stockfish/', import.meta.url);
const cible = new URL('../public/moteur/', import.meta.url);
mkdirSync(cible, { recursive: true });
for (const nom of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  copyFileSync(new URL(`bin/${nom}`, source), new URL(nom, cible));
}
copyFileSync(new URL('Copying.txt', source), new URL('LICENCE-stockfish.txt', cible));
