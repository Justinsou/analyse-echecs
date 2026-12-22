/** Adresse du dépôt public. Obligatoire avant la mise en ligne, à cause de la licence GPL. */
export const CODE_SOURCE = import.meta.env.VITE_CODE_SOURCE ?? '';

/** Vrai dans un aperçu hébergé ailleurs, où la page ne peut pas appeler chess.com. */
export const APERCU = import.meta.env.VITE_APERCU === '1';
