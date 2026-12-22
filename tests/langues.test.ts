import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from '../src/textes/en.ts';
import { fr } from '../src/textes/fr.ts';
import { choisirLangue, langueDuNavigateur, T } from '../src/textes/index.ts';

afterEach(() => choisirLangue('fr'));
type Arbre = Record<string, unknown>;
const cles = (o: Arbre, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? cles(v as Arbre, `${p}${k}.`) : [p + k]));

describe('langues', () => {
  it('la première langue connue du navigateur gagne, sinon le français', () => {
    expect(langueDuNavigateur(['en-CA', 'fr-CA'])).toBe('en');
    expect(langueDuNavigateur(['es', 'fr'])).toBe('fr');
    expect(langueDuNavigateur(['de-DE'])).toBe('fr');
    expect(langueDuNavigateur([])).toBe('fr');
  });
  it('les deux langues ont exactement les mêmes textes', () => {
    expect(cles(en as unknown as Arbre).sort()).toEqual(cles(fr as unknown as Arbre).sort());
  });
  it('aucun texte français ne reste dans la version anglaise', () => {
    const textes = [...readFileSync('src/textes/en.ts', 'utf8').matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
    const suspects = textes.filter((t) => /[àâçéèêëîïôûù«»]|\b(le|la|les|une|des|ton|ta|tes|coup|partie|avec|dans|pour)\b/i.test(t) && !/^\.|^(tu|Français)$/.test(t));
    expect(suspects).toEqual([]);
  });
  it('la notation suit la langue', () => {
    expect(T().notation('Nxf7+')).toBe('Cxf7+');
    choisirLangue('en');
    expect(T().notation('Nxf7+')).toBe('Nxf7+');
  });
});
