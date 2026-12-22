import { describe, expect, it, vi } from 'vitest';
import { convertirPartie, ErreurChessCom, lirePartiesDuMois, listerMois, nettoyerNom, texteCadence } from '../src/lib/chesscom.ts';
import { ARCHIVES, DECEMBRE } from './fixtures.ts';

const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status });
const pauses = [0, 0];

it.each([
  ['  Joueur-Test ', 'joueur-test'],
  ['@Joueur_1', 'joueur_1'],
  ['https://www.chess.com/member/Joueur-Test', 'joueur-test'],
  ['https://www.chess.com/fr/member/Joueur-Test?x=1', 'joueur-test'],
  ['', null],
  ['deux mots', null],
  ['../games', null],
])('nettoie le nom « %s »', (saisie, attendu) => expect(nettoyerNom(saisie)).toBe(attendu));

it.each([
  ['600', '10 min'],
  ['180+2', '3 min + 2 s'],
  ['30', '30 s'],
  ['1/86400', '1 jour par coup'],
  ['1/259200', '3 jours par coup'],
])('écrit la cadence %s', (brut, attendu) => expect(texteCadence(brut)).toBe(attendu));

describe('appels', () => {
  it('liste les mois du plus récent au plus ancien', async () => {
    const f = vi.fn(async () => reponse(ARCHIVES));
    expect(await listerMois('joueur-test', { fetch: f })).toEqual([
      { annee: '2026', mois: '12' },
      { annee: '2026', mois: '10' },
    ]);
  });
  it('lit un mois, met la partie récente en premier et écarte les variantes', async () => {
    const r = await lirePartiesDuMois('joueur-test', { annee: '2026', mois: '12' }, { fetch: async () => reponse(DECEMBRE) });
    expect(r.variantes).toBe(1);
    expect(r.parties.map((p) => [p.id, p.couleur, p.resultat, p.raison, p.adversaire.nom])).toEqual([
      ['test-2', 'white', 'gagne', 'checkmated', 'Adversaire_B'],
      ['test-1', 'black', 'perdu', 'checkmated', 'Adversaire_A'],
    ]);
  });
  it("actualiser contourne la copie du navigateur et lit l'heure de la liste", async () => {
    const f = vi.fn(async (_u: unknown, _o?: RequestInit) => new Response(JSON.stringify(DECEMBRE), { headers: { 'last-modified': 'Tue, 22 Dec 2026 21:00:00 GMT' } }));
    const r = await lirePartiesDuMois('joueur-test', { annee: '2026', mois: '12' }, { fetch: f as typeof fetch, frais: true });
    expect(f.mock.calls[0][1]?.cache).toBe('no-cache');
    expect(r.maj).toBe(Date.UTC(2026, 11, 22, 21));
  });
  it('ne réessaie pas un nom introuvable', async () => {
    const f = vi.fn(async () => reponse({ message: 'User not found.' }, 404));
    await expect(listerMois('x9', { fetch: f, pauses })).rejects.toMatchObject({ code: 'introuvable' });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('réessaie après une panne de réseau ou un 429', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(reponse({}, 429)).mockResolvedValueOnce(reponse(ARCHIVES));
    expect(await listerMois('joueur-test', { fetch: f, pauses })).toHaveLength(2);
  });
  it('abandonne avec un message clair', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(listerMois('joueur-test', { fetch: f, pauses })).rejects.toBeInstanceOf(ErreurChessCom);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('fait les appels un à la fois', async () => {
    let enCours = 0;
    let max = 0;
    const f = async () => {
      max = Math.max(max, ++enCours);
      await new Promise((r) => setTimeout(r, 5));
      enCours--;
      return reponse(ARCHIVES);
    };
    await Promise.all([1, 2, 3].map(() => listerMois('joueur-test', { fetch: f })));
    expect(max).toBe(1);
  });
});

it('reconnaît une nulle', () => {
  const b = structuredClone(DECEMBRE.games[0]);
  b.white.result = b.black.result = 'repetition';
  expect(convertirPartie(b, 'joueur-test')).toMatchObject({ resultat: 'nulle', raison: 'repetition' });
});
