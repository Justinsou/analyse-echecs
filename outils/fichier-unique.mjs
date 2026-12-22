// Fabrique une version du site qui tient dans un seul fichier HTML, moteur compris.
// On l'ouvre avec un double-clic, sans rien installer. Usage : npm run fichier-unique
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
const lire = (nom, codage = 'utf8') => readFileSync(new URL(nom, dist), codage);
const fichiers = readdirSync(new URL('assets/', dist));
const js = lire(`assets/${fichiers.find((f) => f.endsWith('.js'))}`);
const css = lire(`assets/${fichiers.find((f) => f.endsWith('.css'))}`);
const moteur = {
  js: lire('moteur/stockfish-19-lite-single.js', 'base64'),
  wasm: lire('moteur/stockfish-19-lite-single.wasm', 'base64'),
};

const proteger = (code) => code.replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const icone = `data:image/svg+xml;base64,${lire('favicon.svg', 'base64')}`;
const page = lire('index.html')
  .replace('./favicon.svg', icone)
  .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
  .replace(/\s*<script type="module"[^>]*><\/script>/, '')
  .replace(/\s*<link rel="stylesheet"[^>]*>/, '')
  .replace('</head>', () => `<style>${css}</style></head>`)
  .replace(
    '</body>',
    () => `<script>window.MOTEUR_INTEGRE=${JSON.stringify(moteur)}</script><script type="module">${proteger(js)}</script></body>`,
  );
const sortie = process.argv[2] ?? new URL('analyse-echecs.html', dist);
writeFileSync(sortie, page);
console.log(`${(page.length / 1e6).toFixed(1)} Mo`);
