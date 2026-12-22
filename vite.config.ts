import { defineConfig } from 'vite';

// Pour la version en un seul fichier, les polices et les images entrent dans la page.
const unSeulFichier = process.env.UN_SEUL_FICHIER === '1';

export default defineConfig({
  // Chemins relatifs : le site marche à la racine d'un domaine ou dans un sous-dossier.
  base: './',
  build: { target: 'es2022', ...(unSeulFichier && { assetsInlineLimit: 500_000 }) },
});
