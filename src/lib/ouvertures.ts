// Nom de l'ouverture d'une partie, tiré de l'adresse que chess.com met dans son PGN.

/** Ouvertures dont le nom ne finit pas par un des mots de `FIN`, ou dont chess.com met la variante devant. */
const CONTIENT = ['Sicilian Defense', 'Kings Indian Defense', 'London System'];
const FIN = /^(.*?\b(?:Defense|Opening|Game|Gambit|Attack|System)\b(?: (?:Accepted|Declined))?)/;

/** « Sicilian Defense » pour « …/openings/Sicilian-Defense-Old-Sicilian-3.d4 ». Null si chess.com n'en donne pas. */
export function ouvertureDe(pgn: string): string | null {
  const adresse = pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/)?.[1];
  if (!adresse) return null;
  // Les coups suivent le nom : « -3.d4 » ou « ...3.d4 ».
  const nom = decodeURIComponent(adresse).split(/[-.]+\d+\./)[0].replace(/-/g, ' ').trim();
  if (!nom || nom === 'Undefined') return null;
  return CONTIENT.find((c) => nom.includes(c)) ?? nom.match(FIN)?.[1] ?? nom;
}
