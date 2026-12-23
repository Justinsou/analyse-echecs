// Parcours complet dans un vrai Chromium, avec le vrai moteur.
// chess.com est remplacé par une réponse de test au même format, pour ne pas dépendre du réseau.
// Usage : CHROMIUM=/chemin/vers/chromium npm run test:navigateur [dossier de captures]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

const captures = process.argv[2] ?? 'captures';
mkdirSync(captures, { recursive: true });
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { ADVERSE, ARCHIVES, DECEMBRE, OCTOBRE } = await vite.ssrLoadModule('/tests/fixtures.ts');
await vite.close();
const serveur = await preview({ preview: { port: 4179 }, logLevel: 'error' });
const base = 'http://localhost:4179/';
const nav = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox'] });

const cors = { 'access-control-allow-origin': '*' };
async function nouvelle(options = {}) {
  const contexte = await nav.newContext({ locale: 'fr-CA', viewport: { width: 1280, height: 860 }, ...options });
  const page = await contexte.newPage();
  page.decembre = DECEMBRE;
  page.octobre = { games: [] };
  page.erreurs = [];
  page.on('pageerror', (e) => page.erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/404|ERR_FAILED/.test(m.text()) && page.erreurs.push(m.text()));
  await contexte.route('https://api.chess.com/**', (r) => {
    const u = r.request().url();
    if (u.includes('/inconnu/')) return r.fulfill({ status: 404, headers: cors, json: { code: 0, message: 'not found' } });
    if (u.endsWith('/archives')) return r.fulfill({ headers: cors, json: ARCHIVES });
    if (u.endsWith('/2026/10')) return r.fulfill({ headers: cors, json: page.octobre });
    if (u.endsWith('/2026/12')) return r.fulfill({ headers: cors, json: page.decembre });
    return r.fulfill({ headers: cors, json: { games: [] } });
  });
  return page;
}
const debordement = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Une partie s'ouvre erreur par erreur. Ces parcours vérifient l'autre vue, derrière « Toute l'analyse ». */
const toutVoir = async (page) => {
  await page.locator('.histoire, .revue').first().waitFor();
  if (await page.locator('.histoire').count()) await page.locator('.tout-voir').click();
};
const analyseFinie = async (page) => {
  await toutVoir(page);
  await page.locator('.bilan').waitFor({ state: 'visible', timeout: 45_000 });
};

async function ouvrirPgn(page, pgn) {
  await page.goto(base);
  await page.locator('.coller summary').first().click();
  await page.locator('#pgn').fill(pgn);
  await page.locator('.coller form button[type=submit]').click();
}
/** Joue au doigt ou à la souris, sur le plateau affiché. */
async function jouerSur(page, de, vers) {
  const b = await page.locator('cg-board').boundingBox();
  const noir = await page.locator('.cg-wrap').first().evaluate((e) => e.classList.contains('orientation-black'));
  const doigt = await page.evaluate(() => navigator.maxTouchPoints > 0);
  for (const c of [de, vers]) {
    const [x, y] = [c.charCodeAt(0) - 96.5, 8.5 - Number(c[1])];
    const [px, py] = [b.x + (b.width * (noir ? 8 - x : x)) / 8, b.y + (b.height * (noir ? 8 - y : y)) / 8];
    await (doigt ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
  }
  await page.waitForTimeout(150);
}

const essais = {
  async 'ordinateur : du nom à la première erreur'() {
    const page = await nouvelle();
    page.octobre = OCTOBRE;
    await page.goto(base);
    await page.screenshot({ path: `${captures}/accueil.png` });
    await page.getByRole('button', { name: 'Voir mes parties' }).click();
    await page.getByText('Entre ton nom chess.com pour continuer.').waitFor();
    await page.getByLabel('Ton nom chess.com').fill('inconnu');
    await page.keyboard.press('Enter');
    await page.getByText('chess.com ne trouve pas ce nom').waitFor();
    assert.equal(await page.getByLabel('Ton nom chess.com').inputValue(), 'inconnu');
    await page.screenshot({ path: `${captures}/accueil-erreur.png` });

    await page.getByLabel('Ton nom chess.com').fill(' https://www.chess.com/member/Joueur-Test ');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Parties de joueur-test' }).waitFor();
    await page.locator('.ligne-partie').first().waitFor();
    assert.equal(await page.locator('.ligne-partie').count(), 2);
    await page.screenshot({ path: `${captures}/liste.png` });

    // Actualiser : d'abord rien de neuf, puis une partie finie entre-temps.
    await page.getByRole('button', { name: 'Actualiser' }).click();
    await page.getByText(/^Rien de nouveau à/).waitFor();
    await page.screenshot({ path: `${captures}/liste-rien.png` });
    const neuve = { ...DECEMBRE.games[0], uuid: 'test-4', end_time: 1764900000, white: { ...DECEMBRE.games[0].white, username: 'Adversaire_N' } };
    page.decembre = { games: [...DECEMBRE.games, neuve] };
    await page.getByRole('button', { name: 'Actualiser' }).click();
    await page.getByText('Ta nouvelle partie est en haut de la liste.').waitFor();
    assert.match(await page.locator('.ligne-partie').first().innerText(), /Adversaire_N[^]*Nouvelle/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'actualiser', 'le focus reste sur le bouton');
    await page.screenshot({ path: `${captures}/liste-nouvelle.png` });

    await page.getByRole('button', { name: /Adversaire_A/ }).click();
    await toutVoir(page);
    await page.keyboard.press('ArrowRight');
    await page.getByRole('heading', { name: '1. e4', exact: true }).waitFor();
    await page.screenshot({ path: `${captures}/revue-en-cours.png` });
    const debut = Date.now();
    await analyseFinie(page);
    console.log(`  analyse de 34 positions : ${((Date.now() - debut) / 1000).toFixed(1)} s`);
    await page.keyboard.press('End');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.jeton').isVisible(), true, 'chaque coup a sa note sur le plateau');
    assert.equal(await page.locator('.coups .coup').count(), await page.locator('.coups .coup .niveau').count());
    await page.screenshot({ path: `${captures}/revue-note.png` });
    await page.keyboard.press('Home');
    await page.getByRole('heading', { name: 'À retenir de cette partie' }).waitFor();
    // Les vrais points perdus viennent du mois d'avant, et le bouton mène au coup.
    await page.getByText('Ton classement chess.com en rapide passe de 798 à 790 avec cette défaite.').waitFor();
    // Dans cette partie, l'avantage part petit à petit : le site le dit au lieu de choisir un coup.
    await page.getByText("Stockfish ne montre pas de coup qui fait clairement basculer cette partie à lui seul.").waitFor();
    await page.screenshot({ path: `${captures}/revue-bilan.png` });
    await page.getByRole('button', { name: 'Première erreur' }).click();
    await page.locator('.carte-coup .bon').waitFor();
    assert.ok(await page.locator('.cg-shapes line, .cg-shapes g').count(), 'la flèche du meilleur coup est là');
    const carte = await page.locator('.carte-coup').innerText();
    assert.match(carte, /Tes chances de gagner passent de \d+\s% à \d+\s%/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${captures}/revue.png` });
    await page.getByRole('button', { name: 'Voir pourquoi' }).click();
    await page.getByRole('heading', { name: /^Après / }).waitFor();
    await page.getByRole('button', { name: 'Revenir à la partie' }).click();
    // Les bons coups possibles : au moins un, et le toucher montre sa suite sur le plateau.
    const propositions = page.locator('.ligne-proposition');
    await propositions.first().waitFor({ timeout: 20000 });
    assert.ok((await propositions.count()) <= 3);
    await propositions.last().click();
    await page.getByRole('button', { name: 'Revenir à la partie' }).click();
    await propositions.first().waitFor({ timeout: 1000 }); // déjà calculé
    await page.getByRole('button', { name: 'Voir le bon coup' }).click();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${captures}/revue-suite.png` });
    await page.getByRole('button', { name: 'Revenir à la partie' }).click();
    await page.getByRole('button', { name: 'Ses erreurs' }).click();
    assert.equal(await page.locator('.cg-wrap').evaluate((e) => e.classList.contains('orientation-white')), true);

    // L'entraînement se fait au complet au clavier.
    await page.getByRole('button', { name: 'Mes erreurs' }).click();
    await page.getByRole('button', { name: 'Début', exact: true }).click();
    await page.getByRole('button', { name: "M'entraîner" }).focus();
    await page.keyboard.press('Enter');
    await page.getByText('Écrire le coup au clavier').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Rh8');
    await page.keyboard.press('Enter');
    await page.getByText('Ce coup ne se joue pas dans cette position.', { exact: true }).waitFor();
    const joue = (await page.locator('.carte-coup').innerText()).match(/le coup était (\S+)\. Trouve/)[1];
    await page.getByLabel('Ton coup').fill(joue);
    await page.keyboard.press('Enter');
    await page.getByText("C'est le coup joué dans la partie. Cherche autre chose.", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'coup-ecrit', 'le focus reste dans le champ');
    await page.screenshot({ path: `${captures}/entrainement-clavier.png` });
    await page.getByRole('button', { name: 'Voir la réponse' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.carte-coup', { hasText: 'Le coup de Stockfish est' }).waitFor();
    await page.getByRole('button', { name: 'Arrêter' }).focus();
    await page.keyboard.press('Enter');

    await page.goBack(); // de toute l'analyse à l'histoire, puis à la liste
    await page.locator('.histoire').waitFor();
    await page.goBack();
    await page.locator('.comptes, .etat:text("Aucune erreur")').first().waitFor();
    await page.screenshot({ path: `${captures}/liste-apres.png` });
    await page.reload();
    await page.getByRole('button', { name: /Adversaire_A/ }).click();
    await page.locator('.histoire .etapes').waitFor({ state: 'attached', timeout: 1500 });
    await toutVoir(page);
    await page.locator('.bilan').waitFor({ timeout: 1500 }); // relu de la mémoire, sans recalcul
    await page.reload();
    await page.getByRole('heading', { name: 'Contre Adversaire_A' }).waitFor(); // l'adresse suffit
    await page.goto(base); // on revient plus tard : la partie est encore là
    await page.getByRole('button', { name: /Contre Adversaire_A/ }).click();
    await toutVoir(page);
    await page.locator('.bilan').waitFor({ timeout: 3000 });
    await page.goto(base);
    await page.getByRole('button', { name: /Effacer mon nom/ }).click();
    assert.equal(await page.getByLabel('Ton nom chess.com').inputValue(), '');
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    assert.equal(await debordement(page), 0);
    assert.deepEqual(page.erreurs, []);
  },
  async 'téléphone : le coup qui a coûté les points'() {
    const page = await nouvelle({ viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    page.octobre = OCTOBRE;
    await page.goto(`${base}?joueur=joueur-test&mois=2026-10&partie=test-01`);
    await analyseFinie(page);
    await page.getByRole('heading', { name: "Le coup qui t'a coûté tes points" }).waitFor();
    assert.equal(await page.locator('.points-perdus').innerText(), '9 points perdus');
    await page.getByText('Ton classement chess.com en blitz passe de 799 à 790 avec cette défaite.').waitFor();
    await page.screenshot({ path: `${captures}/mobile-points.png`, fullPage: true });
    assert.equal(await debordement(page), 0);
    const quel = await page.locator('.tournant strong').innerText();
    // Changer de langue garde les points, sans redemander chess.com.
    await page.getByRole('button', { name: 'English' }).first().tap();
    await page.getByRole('heading', { name: 'The move that cost you your points' }).waitFor();
    await page.getByText('Your chess.com blitz rating goes from 799 to 790 with this loss.').waitFor();
    await page.getByRole('button', { name: 'Français' }).first().tap();
    await page.getByRole('button', { name: 'Voir ce coup' }).tap();
    assert.equal(await page.locator('.carte-coup h2').innerText(), quel);
    // La liste montre le classement après chaque partie classée.
    await page.goto(`${base}?joueur=joueur-test&mois=2026-10`);
    await page.getByText('Ton classement : 790, 9 points de moins').waitFor();
    assert.deepEqual(page.erreurs, []);
  },
  async 'téléphone : exemple, PGN collé et mois vide'() {
    const page = await nouvelle({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await page.goto(base);
    await page.screenshot({ path: `${captures}/mobile-accueil.png` });
    assert.equal(await debordement(page), 0);
    await page.getByRole('button', { name: /L'Immortelle/ }).tap();
    await page.getByRole('heading', { name: 'Recherche des erreurs' }).waitFor();
    await page.getByRole('button', { name: "Retour à l'accueil" }).tap(); // on quitte pendant le calcul
    await page.getByRole('button', { name: /Toujours jeune/ }).tap();
    await analyseFinie(page);
    await page.getByRole('button', { name: 'Première erreur' }).tap();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${captures}/mobile-revue.png` });
    // Le plateau, le bon coup et les commandes tiennent ensemble à l'écran.
    for (const quoi of ['.cadre-plateau', '.carte-coup .bon', '.commandes-bas']) {
      const r = await page.locator(quoi).boundingBox();
      assert.ok(r.y >= 0 && r.y + r.height <= 740.5, `${quoi} est visible au complet`);
    }
    await page.screenshot({ path: `${captures}/mobile-revue-longue.png`, fullPage: true });
    // Du bas de la page, Avancer ramène la note du coup à l'écran.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.locator('.commandes-bas').getByRole('button', { name: 'Avancer' }).tap();
    const titre = await page.locator('.carte-coup h2').boundingBox();
    const plateau = await page.locator('.cadre-plateau').boundingBox();
    assert.ok(titre.y >= plateau.y + plateau.height && titre.y < 740 - 80, 'la note du coup est visible après Avancer');
    // Le curseur du graphique au bout de la partie ne doit pas élargir la page.
    await page.locator('.cadre-graphique').press('End');
    assert.equal(await page.locator('.cadre-graphique').getAttribute('aria-valuenow'), await page.locator('.cadre-graphique').getAttribute('aria-valuemax'));
    assert.equal(await debordement(page), 0);
    // Un coup touché dans la liste montre son texte, et la liste reste à la bonne place.
    const touche = page.locator('.coups .coup').nth(24);
    await touche.scrollIntoViewIfNeeded();
    await touche.tap();
    const apres = await page.locator('.carte-coup h2').boundingBox();
    const cadre = await page.locator('.cadre-plateau').boundingBox();
    assert.ok(apres.y >= cadre.y + cadre.height && apres.y < 740 - 80, 'le texte du coup choisi est visible');
    const [ligne, liste] = [await touche.boundingBox(), await page.locator('.coups').boundingBox()];
    assert.ok(ligne.y >= liste.y - 1 && ligne.y + ligne.height <= liste.y + liste.height + 1, 'le coup choisi reste visible dans la liste');
    assert.equal(await debordement(page), 0);

    await page.getByRole('button', { name: "Retour à l'accueil" }).tap();
    await page.getByText('Coller une partie jouée ailleurs').tap();
    await page.getByLabel('Partie en format PGN').fill('pas une partie');
    await page.getByRole('button', { name: 'Analyser cette partie' }).tap();
    await page.getByText("Ce texte n'est pas une partie lisible").waitFor();
    await page.getByLabel('Partie en format PGN').fill('1. e4 e5 2. Nf3 *');
    await page.getByRole('button', { name: 'Analyser cette partie' }).tap();
    await page.getByText("Cette partie n'a pas de résultat").waitFor(); // jamais d'aide pendant une partie
    await page.getByLabel('Partie en format PGN').fill('1. f3 e5 2. g4 Qh4#');
    await page.getByRole('button', { name: 'Analyser cette partie' }).tap();
    await analyseFinie(page);
    await page.getByRole('button', { name: "M'entraîner sur ces erreurs" }).tap();
    const jouer = async (de, vers) => {
      const b = await page.locator('cg-board').boundingBox();
      for (const c of [de, vers]) {
        await page.touchscreen.tap(b.x + (b.width * (c.charCodeAt(0) - 96.5)) / 8, b.y + (b.height * (8.5 - Number(c[1]))) / 8);
      }
    };
    await jouer('f2', 'f3');
    await page.getByRole('heading', { name: 'Pas f3' }).waitFor();
    await page.getByRole('button', { name: 'Voir la réponse' }).tap();
    const solution = await page.locator('.carte-coup .bon').innerText();
    await page.getByRole('button', { name: 'Arrêter' }).tap();
    await page.locator('.carte-coup').getByText(`Il fallait jouer ${solution}`).waitFor();

    await page.goto(`${base}?joueur=joueur-test`);
    await page.getByRole('button', { name: 'Mois précédent' }).tap();
    await page.getByText('Aucune partie à analyser ce mois-ci').waitFor();
    await page.getByRole('button', { name: 'Mois suivant' }).tap();
    await page.locator('.ligne-partie').first().waitFor();
    await page.screenshot({ path: `${captures}/mobile-liste.png` });
    assert.equal(await debordement(page), 0);
    assert.deepEqual(page.erreurs, []);
  },
  async 'anglais : choix de langue, revue, fiche et entraînement'() {
    const FRANCAIS = /[éèêàçù«»]|\b(le|les|une|des|ton|tes|coups?|partie|avec|dans|pour|erreurs?)\b/i;
    const page = await nouvelle({ locale: 'en-CA' });
    // Tout ce qui se lit, à l'œil ou au lecteur d'écran, sauf le bouton qui mène au français.
    const lire = () =>
      page.evaluate(() => {
        const b = document.body.cloneNode(true);
        b.querySelectorAll('.langue, script, style, [hidden]').forEach((e) => e.remove());
        const attributs = [...b.querySelectorAll('*')].flatMap((e) => ['aria-label', 'title', 'alt', 'placeholder'].map((a) => e.getAttribute(a)).filter(Boolean));
        return [document.title, ...attributs, ...(b.textContent ?? '').split(/(?<=[.!?:])\s|\n/)].map((t) => t.trim()).filter(Boolean);
      });
    const sansFrancais = async (ou) => assert.deepEqual((await lire()).filter((t) => FRANCAIS.test(t)), [], ou);

    await page.goto(base);
    assert.equal(await page.evaluate(() => document.documentElement.lang.slice(0, 2)), 'en', 'la première visite suit le navigateur');
    await sansFrancais('accueil');
    await page.screenshot({ path: `${captures}/en-accueil.png` });
    // Changer de langue garde ce qui est écrit, et le choix reste au prochain passage.
    await page.locator('#nom').fill('joueur-test');
    await page.locator('.langue').first().click();
    await page.getByRole('button', { name: 'Voir mes parties' }).waitFor();
    assert.equal(await page.locator('#nom').inputValue(), 'joueur-test');
    await page.reload();
    await page.getByRole('button', { name: 'Voir mes parties' }).waitFor();
    await page.goto(`${base}?lang=en`);
    assert.equal(await page.evaluate(() => document.documentElement.lang.slice(0, 2)), 'en', "un lien peut choisir l'anglais");
    await page.goto(base);
    assert.equal(await page.evaluate(() => document.documentElement.lang.slice(0, 2)), 'en');

    await page.locator('#nom').fill('inconnu');
    await page.keyboard.press('Enter');
    await page.getByText("chess.com can't find").waitFor();
    await sansFrancais("nom introuvable");
    await page.locator('#nom').fill('joueur-test');
    await page.keyboard.press('Enter');
    await page.locator('.ligne-partie').first().waitFor();
    assert.deepEqual((await lire()).filter((t) => FRANCAIS.test(t)), [], 'liste');
    await page.screenshot({ path: `${captures}/en-liste.png` });
    await page.getByRole('button', { name: /Adversaire_A/ }).click();
    // Aller-retour pendant le calcul : l'analyse continue.
    await page.locator('.langue').first().click();
    await page.locator('.langue').first().click();
    await analyseFinie(page);
    await sansFrancais('bilan');
    await page.screenshot({ path: `${captures}/en-bilan.png` });
    await page.keyboard.press('Home');
    const total = await page.locator('.coups .coup').count();
    let fiches = 0;
    for (let i = 0; i < total; i++) {
      await page.keyboard.press('ArrowRight');
      await sansFrancais(`coup ${i + 1}`);
      const fiche = page.locator('.fiche');
      if (await fiche.count()) {
        fiches++;
        for (const a of await fiche.locator('a').all()) assert.match(await a.getAttribute('href'), /^https:\/\/(lichess\.org\/training\/|en\.wiki)/);
      }
    }
    assert.ok(fiches > 0, 'au moins une erreur a sa fiche');
    // La position ne bouge pas quand on change de langue.
    const titre = await page.locator('.carte-coup h2').innerText();
    await page.locator('.langue').first().click();
    assert.notEqual(await page.locator('.carte-coup h2').count(), 0);
    await page.locator('.langue').first().click();
    assert.equal(await page.locator('.carte-coup h2').innerText(), titre);

    // Une partie collée, avec ses messages d'erreur, puis l'entraînement.
    await page.goto(base);
    await page.locator('details summary').first().click();
    await page.locator('textarea').fill('not a game');
    await page.locator('textarea').press('Tab');
    await page.keyboard.press('Enter');
    await page.getByText(/readable game/).waitFor();
    await sansFrancais('partie illisible');
    await page.locator('textarea').fill('1. f3 e5 2. g4 Qh4#');
    await page.locator('textarea').press('Tab');
    await page.keyboard.press('Enter');
    await analyseFinie(page);
    await sansFrancais('partie collée');
    await page.getByRole('button', { name: /Practi[cs]e/ }).first().click();
    await sansFrancais('entraînement');
    await page.screenshot({ path: `${captures}/en-entrainement.png` });
    assert.equal(await debordement(page), 0);
    assert.deepEqual(page.erreurs, []);
  },
  async "entraînement : la réponse se voit toujours, peu importe où la page était rendue"() {
    // 4. d3 rate Dxf7 mat. On joue au doigt ou à la souris, après avoir fait défiler la page.
    const partie = {
      ...DECEMBRE.games[0], uuid: 'test-pratique', end_time: 1764700000,
      pgn: '\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 Nxh5 0-1',
      white: { ...DECEMBRE.games[0].white, username: 'Joueur-Test', result: 'resigned' }, black: { ...DECEMBRE.games[0].black, username: 'Adversaire_P', result: 'win' },
    };
    const essayer = async (options, ecrans, langue) => {
      const page = await nouvelle({ ...options, locale: `${langue}-CA` });
      page.decembre = { games: [partie] };
      await page.goto(`${base}?joueur=joueur-test&mois=2026-12&partie=test-pratique`);
      await analyseFinie(page);
      const jouer = async (...coup) => {
        for (const c of coup) {
          const b = await page.locator('cg-board').boundingBox();
          const x = b.x + ((c.charCodeAt(0) - 96.5) * b.width) / 8;
          const y = b.y + ((8.5 - Number(c[1])) * b.height) / 8;
          await (options.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        }
      };
      const seVoit = (texte) =>
        page.waitForFunction((texte) => {
          const titre = document.querySelector('.carte-coup h2');
          const lignes = [titre, ...document.querySelectorAll('.carte-coup > p')].flatMap((e) => {
            const r = document.createRange();
            r.selectNodeContents(e);
            return [...r.getClientRects()].filter((q) => q.width > 1);
          });
          // Rien par-dessus : ni le plateau, ni les commandes, ni le bord de l'écran.
          return new RegExp(texte).test(titre.innerText) && lignes.every((q) => document.elementFromPoint(q.left + 2, q.top + 1)?.closest('.carte-coup') && document.elementFromPoint(q.left + 2, q.bottom - 1)?.closest('.carte-coup'));
        }, texte, { timeout: 8000 });
      const [non, oui, reponse] = langue === 'fr' ? ['^Pas ', '^Oui, Dxf7', '^La réponse'] : ['^Not ', '^Yes, Qxf7', '[Aa]nswer'];
      for (const [width, height] of ecrans) {
        await page.setViewportSize({ width, height });
        for (const y of [0, 120, 400]) {
          await page.keyboard.press('Home');
          await page.locator('.carte-coup > .actions button').last().evaluate((b) => b.click());
          for (const [coup, titre] of [[['d2', 'd3'], non], [['h5', 'f7'], oui]]) {
            await page.evaluate((y) => scrollTo(0, y), y);
            // Le plateau peut défiler avec la page. S'il n'est pas au complet à l'écran, on demande la réponse.
            const b = await page.locator('cg-board').boundingBox();
            const bas = (await page.locator('.commandes-bas').boundingBox())?.y ?? height;
            if (b.y >= 0 && b.y + b.height <= bas) {
              await jouer(...coup);
              await seVoit(titre);
            } else {
              await page.locator('.carte-coup > .actions button').first().evaluate((e) => e.click());
              await seVoit(reponse);
              break;
            }
          }
        }
      }
      assert.deepEqual(page.erreurs, []);
      await page.context().close();
    };
    const tel = { hasTouch: true, isMobile: true };
    await Promise.all([
      essayer(tel, [[390, 664], [320, 568]], 'fr'),
      essayer(tel, [[375, 553], [664, 390]], 'en'),
      essayer({}, [[1280, 800], [844, 390]], 'fr'),
    ]);
  },
  async "entraînement : Avancer, Reculer et les flèches ne remettent jamais l'erreur jouée"() {
    // 4. Cxe5 perd une pièce. Le bon coup est Cxd4, et le petit roque est bon aussi.
    const partie = {
      ...DECEMBRE.games[0], uuid: 'test-boutons', end_time: 1764700000,
      pgn: '\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1',
      white: { ...DECEMBRE.games[0].white, username: 'Joueur-Test', result: 'checkmated' }, black: { ...DECEMBRE.games[0].black, username: 'Adversaire_Q', result: 'win' },
    };
    const parcourir = async (options, langue) => {
      const page = await nouvelle({ ...options, locale: `${langue}-CA` });
      page.decembre = { games: [partie] };
      await page.goto(`${base}?joueur=joueur-test&mois=2026-12&partie=test-boutons`);
      await analyseFinie(page);
      const t = langue === 'fr'
        ? { avancer: 'Avancer', reculer: 'Reculer', suivante: 'Erreur suivante', tour: "C'est à toi de jouer", non: 'Pas Cxe5', oui: 'Oui, Cxd4', aussi: 'Oui, O-O est bon aussi', avec: 'Avec Cxd4', avecRoque: 'Avec O-O', avant: '3. Fc4', reponse: 'La réponse' }
        : { avancer: 'Next', reculer: 'Back', suivante: 'Next mistake', tour: "It's your turn", non: 'Not Nxe5', oui: 'Yes, Nxd4', aussi: 'Yes, O-O is good too', avec: 'With Nxd4', avecRoque: 'With O-O', avant: '3. Bc4', reponse: 'The answer' };
      const titre = page.locator('.carte-coup h2');
      const attendreTitre = (texte) => titre.filter({ hasText: new RegExp(`^${texte.replace('.', '\\.')}$`) }).waitFor({ timeout: 8000 });
      const visible = (nom) => page.getByRole('button', { name: nom, exact: true }).filter({ visible: true }).first();
      const presser = (nom) => (options.hasTouch ? visible(nom).tap() : visible(nom).click());
      const jouer = async (...coup) => {
        for (const c of coup) {
          const b = await page.locator('cg-board').boundingBox();
          const x = b.x + ((c.charCodeAt(0) - 96.5) * b.width) / 8;
          const y = b.y + ((8.5 - Number(c[1])) * b.height) / 8;
          await (options.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        }
      };
      const entrer = async () => {
        await page.keyboard.press('Home');
        await page.locator('.carte-coup > .actions button').last().evaluate((b) => b.click());
        await attendreTitre(t.tour);
      };
      // Une fois aux boutons, une fois aux flèches du clavier.
      for (const [avancer, reculer] of [[() => presser(t.avancer), () => presser(t.reculer)], [() => page.keyboard.press('ArrowRight'), () => page.keyboard.press('ArrowLeft')]]) {
        await entrer();
        assert.ok(await visible(t.avancer).isDisabled(), 'avant la réponse, « Avancer » ne donne rien');
        await page.keyboard.press('ArrowRight');
        await attendreTitre(t.tour);
        await jouer('f3', 'e5');
        await attendreTitre(t.non);
        assert.ok(await visible(t.avancer).isDisabled());
        await reculer();
        await attendreTitre(t.avant);
        await avancer();
        await attendreTitre(t.non);
        await jouer('f3', 'd4');
        await attendreTitre(t.oui);
        await avancer();
        await attendreTitre(t.avec);
        await avancer();
        assert.equal(await page.locator('.suite .ici').innerText(), 'O-O ');
        await reculer();
        await reculer();
        await attendreTitre(t.oui);
        await reculer();
        await attendreTitre(t.tour);
        await jouer('e1', 'g1');
        await attendreTitre(t.aussi);
        await avancer();
        await attendreTitre(t.avecRoque);
        await reculer();
        await attendreTitre(t.aussi);
        await entrer();
        await page.locator('.carte-coup > .actions button').first().click();
        await attendreTitre(t.reponse);
        await avancer();
        await attendreTitre(t.avec);
        // « Erreur suivante » reste dans l'exercice, même à partir de la suite.
        const rang = await page.locator('.carte-coup').innerText();
        await presser(t.suivante);
        await attendreTitre(t.tour);
        assert.match(await page.locator('.carte-coup').innerText(), /2 (sur|of) 3/);
        assert.doesNotMatch(rang, /2 (sur|of) 3/);
      }
      assert.deepEqual(page.erreurs, []);
      await page.context().close();
    };
    await Promise.all([parcourir({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 664 } }, 'fr'), parcourir({ viewport: { width: 1280, height: 800 } }, 'en')]);
  },
  async 'bilan du compte : chiffres, dates, mat raté et retour'() {
    const page = await nouvelle({ viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true });
    page.octobre = OCTOBRE;
    // Une partie amicale où le mat en 1 a été raté, puis perdue au temps.
    const ratee = {
      ...DECEMBRE.games[0], uuid: 'test-mat', rated: false, end_time: 1764700000,
      pgn: '[ECOUrl "https://www.chess.com/openings/Bishops-Opening-2...Nc6"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 Nxh5 0-1',
      white: { ...DECEMBRE.games[0].white, username: 'Joueur-Test', result: 'timeout' }, black: { ...DECEMBRE.games[0].black, username: 'Adversaire_M', result: 'win' },
    };
    page.decembre = { games: [...DECEMBRE.games, ratee] };
    await page.goto(`${base}?joueur=joueur-test`);
    await page.getByRole('button', { name: /Voir mon bilan/ }).click();
    await page.getByRole('heading', { name: 'Bilan de joueur-test' }).waitFor();
    await page.getByText(/^4 parties finies, du /).waitFor();
    await page.getByText(/ce n'est pas assez pour conclure/).first().waitFor();
    const ligne = (nom) => page.locator('.rangee', { has: page.locator('.nom-rangee', { hasText: nom }) }).first();
    await page.getByText(/raté sur|ratés sur/).first().waitFor();
    assert.match(await ligne('Gagnées').innerText(), /Gagnées\s+1$/);
    assert.match(await ligne('Perdues').innerText(), /Perdues\s+3$/);
    assert.match(await ligne("Tu n'as plus de temps").innerText(), /1$/);
    assert.match(await ligne('Défaites au temps').innerText(), /1$/);
    assert.match(await ligne('Ouverture du fou').innerText(), /0 gagnée, 0 nulle, 1 perdue/);
    assert.equal(await debordement(page), 0);
    await page.screenshot({ path: `${captures}/bilan-telephone.png`, fullPage: true });

    // Seulement les parties classées : la partie amicale sort, et l'adresse garde le choix.
    await page.getByLabel('Parties', { exact: true }).selectOption('classees');
    await page.getByText(/^3 parties finies/).waitFor();
    assert.match(page.url(), /bilan=recentes&parties=classees/);
    await page.getByLabel('Parties', { exact: true }).selectOption('toutes');
    // Des dates au choix, puis des dates à l'envers.
    await page.getByLabel('Période').selectOption('dates');
    assert.equal(await page.getByLabel('Du', { exact: true }).inputValue(), '2025-10-20', 'les dates partent de celles du bilan');
    // Les parties de test sont dans un mois de 2026, avec des dates de 2025 : on ouvre jusqu'à la fin de 2026.
    await page.getByLabel('Au', { exact: true }).fill('2026-12-31');
    await page.getByLabel('Du', { exact: true }).fill('2025-12-01');
    await page.getByText(/^3 parties finies/).waitFor();
    await page.getByLabel('Au', { exact: true }).fill('2025-11-01');
    await page.getByText('La date de fin est avant la date de début.').waitFor();
    await page.getByLabel('Au', { exact: true }).fill('2026-12-31');

    // Le mat raté se cherche sur le plateau ou au clavier, sans attendre Stockfish.
    await page.getByText(/1 raté sur/).first().waitFor();
    await ligne('Mats en 1').locator('summary').click();
    await page.getByRole('button', { name: /Adversaire_M.*mat en 1, coup 4/ }).click();
    await page.getByRole('heading', { name: 'Il y avait un mat en 1' }).waitFor();
    await page.getByText('Écrire le coup au clavier').click();
    await page.locator('#coup-ecrit').fill('Cf3');
    await page.keyboard.press('Enter');
    await page.getByText('Ce coup ne fait pas mat. Essaie encore.', { exact: true }).waitFor();
    await page.locator('#coup-ecrit').fill('Dxf7');
    await page.keyboard.press('Enter');
    await page.getByText('Dxf7# fait mat.', { exact: true }).waitFor();
    await page.screenshot({ path: `${captures}/bilan-mat.png` });
    await page.getByRole('button', { name: 'Retour au bilan' }).click();
    await page.getByRole('button', { name: /Adversaire_M.*mat en 1, coup 4/ }).waitFor();
    assert.match(page.url(), /bilan=dates&du=2025-12-01&au=2026-12-31/);

    // La même page en anglais, à partir de son adresse.
    await page.getByRole('button', { name: 'English' }).first().click();
    await page.getByRole('heading', { name: 'Summary for joueur-test' }).waitFor();
    await page.getByText(/1 missed out of/).first().waitFor();
    assert.doesNotMatch(await page.locator('.page-bilan').innerText(), /[éèêàç]|partie|coup /);
    assert.deepEqual(page.erreurs, []);
  },
  async 'conseils et flèches : toujours à la personne, jamais à son adversaire'() {
    /** Flèches affichées : couleur du trait et case de départ. Pièces transparentes : la case. */
    const dessins = (page) =>
      page.evaluate(() => {
        const r = document.querySelector('cg-board').getBoundingClientRect();
        const noir = document.querySelector('.cg-wrap').classList.contains('orientation-black');
        const nom = (x, y) => {
          const [c, l] = [Math.floor(((x - r.left) / r.width) * 8), Math.floor(((y - r.top) / r.height) * 8)];
          return 'abcdefgh'[noir ? 7 - c : c] + (noir ? l + 1 : 8 - l);
        };
        const fleches = [...document.querySelectorAll('.cg-shapes line')].map((e) => {
          const p = new DOMPoint(e.x1.baseVal.value, e.y1.baseVal.value).matrixTransform(e.getScreenCTM());
          return `${/meilleur/.test(e.getAttribute('marker-end')) ? 'vert' : 'rouge'} ${nom(p.x, p.y)}`;
        });
        const pieces = [...document.querySelectorAll('cg-auto-pieces piece')].map((e) => {
          const b = e.getBoundingClientRect();
          return `transparent ${nom(b.left + b.width / 2, b.top + b.height / 2)}`;
        });
        return [...fleches, ...pieces];
      });
    const ouvrir = async (pgn, langue, suivi) => {
      const page = await nouvelle({ locale: `${langue}-CA`, reducedMotion: 'reduce' });
      if (suivi) await page.addInitScript(() => localStorage.setItem('dernier-nom', 'joueur-test'));
      await page.goto(base);
      await page.locator('.coller summary').first().click();
      await page.locator('#pgn').fill(pgn);
      await page.locator('.coller form button[type=submit]').click();
      await analyseFinie(page);
      await page.locator('.coup').first().click();
      return page;
    };
    const carte = (page) => page.locator('.carte-coup').innerText();

    // La personne a les Blancs, les Noirs viennent de se tromper.
    const blancs = await ouvrir(ADVERSE.pgn('Nc7'), 'fr', true);
    assert.match(await carte(blancs), /C'est une erreur de ton adversaire[^]*Ta meilleure réponse est Cc7[^]*C'est ce que tu as joué/);
    assert.doesNotMatch(await carte(blancs), /Il fallait jouer|Bons coups possibles|Ton adversaire répond/);
    assert.deepEqual(await dessins(blancs), ['vert e8'], 'une seule flèche, sa réponse à elle');
    assert.match(await blancs.locator('.graphique [role=slider]').getAttribute('aria-valuetext'), /ton adversaire/);
    await blancs.getByRole('button', { name: 'Voir ta réponse' }).click();
    assert.match((await dessins(blancs))[0], /^rouge/, "la suite montre sa réponse, puis le coup de l'autre en rouge");
    await blancs.getByRole('button', { name: 'Revenir à la partie' }).click();
    await blancs.getByText('Ce que ton adversaire pouvait jouer de mieux').click();
    await blancs.getByText('ses chances de gagner, pas les tiennes').waitFor();
    // Son propre coup : on lui parle à elle.
    await blancs.locator('.coup').nth(1).click();
    assert.doesNotMatch(await carte(blancs), /ton adversaire/i);
    // « Ses erreurs » : pas de conseil, et l'entraînement dit pour qui on joue.
    await blancs.getByRole('button', { name: 'Ses erreurs' }).click();
    await blancs.keyboard.press('Home');
    assert.match(await carte(blancs), /Les erreurs de ton adversaire/);
    assert.doesNotMatch(await carte(blancs), /Conseil/);
    assert.match(await blancs.locator('.graphique figcaption').innerText(), /de ton adversaire/);
    await blancs.getByRole('button', { name: "M'entraîner sur ces erreurs" }).click();
    assert.match(await carte(blancs), /Joue à la place de ton adversaire/);

    // Les mêmes positions, couleurs échangées et en anglais.
    const noirs = await ouvrir(ADVERSE.miroir, 'en', true);
    assert.match(await carte(noirs), /This is your opponent's mistake[^]*Your best reply is Nc2/);
    assert.deepEqual(await dessins(noirs), ['vert e1']);

    // Personne de suivi : les deux camps ont leur nom. Le fou n'est plus en c8, alors aucune flèche n'en part.
    const personne = await ouvrir(ADVERSE.pgn('Nc7'), 'fr', false);
    assert.match(await carte(personne), /Il fallait jouer Ff\d[^]*Les Blancs répondent Cc7/);
    assert.doesNotMatch(await carte(personne), /adversaire|\btu\b|\bta\b/i);
    const [rouge, transparent] = await dessins(personne);
    assert.equal(rouge, 'rouge e8');
    assert.match(transparent, /^transparent f\d$/);
    for (const p of [blancs, noirs, personne]) assert.deepEqual(p.erreurs, []);
  },
  async "histoire : une erreur à la fois, l'exercice dedans, la relève, puis la fin"() {
    const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
    const parcourir = async (options, langue) => {
      const fr = langue === 'fr';
      const page = await nouvelle({ locale: `${langue}-CA`, ...options });
      await page.addInitScript(() => localStorage.setItem('dernier-nom', 'joueur-test'));
      await ouvrirPgn(page, `[White "Joueur-Test"]\n[Black "Adversaire_H"]\n[Result "0-1"]\n\n${PGN}`);
      const titre = () => page.locator('.dit h2').innerText();
      const principal = page.locator('.dit .principal');
      const second = page.locator('.dit .actions-h .bouton').nth(1);
      await principal.waitFor({ timeout: 45_000 });
      const total = await page.locator('.etapes li').count();
      assert.ok(total >= 1 && total <= 6);
      assert.match(await titre(), fr ? /^Coup 4, / : /^Move 4, /);
      assert.equal(await page.locator('h1').innerText(), total > 1 ? (fr ? `Tes ${total} grosses erreurs` : `Your ${total} big mistakes`) : fr ? 'Ta grosse erreur' : 'Your big mistake');

      // L'erreur jouée est refusée. Ni les flèches du clavier ni le défilement ne font sortir de l'exercice.
      await principal.click();
      assert.match(await titre(), fr ? /c'est à toi/ : /your turn/);
      await page.evaluate(() => scrollTo(0, 300));
      await page.evaluate(() => scrollTo(0, 0));
      await jouerSur(page, 'f3', 'e5');
      assert.equal(await titre(), fr ? 'Pas Cxe5' : 'Not Nxe5');
      for (const touche of ['ArrowRight', 'ArrowLeft', 'End']) await page.keyboard.press(touche);
      assert.equal(await titre(), fr ? 'Pas Cxe5' : 'Not Nxe5');
      await principal.click();

      // Le bon coup : la réponse se voit au complet, avec le plateau, et l'erreur ne revient jamais.
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await page.evaluate(() => document.querySelector('.cadre-plateau').scrollIntoView({ block: 'end' }));
      await jouerSur(page, 'f3', 'd4');
      assert.equal(await titre(), fr ? 'Oui, Cxd4' : 'Yes, Nxd4');
      await page.waitForTimeout(1300);
      const [verdict, plateau] = [await page.locator('.dit h2').boundingBox(), await page.locator('.cadre-plateau').boundingBox()];
      const haut = page.viewportSize().height;
      assert.ok(plateau.y >= 0 && verdict.y >= 0 && verdict.y + verdict.height <= haut, 'la réponse et le plateau se voient ensemble');
      for (const touche of ['ArrowRight', 'ArrowLeft']) await page.keyboard.press(touche);
      assert.equal(await titre(), fr ? 'Oui, Cxd4' : 'Yes, Nxd4');
      assert.match(await page.locator('.dit').innerText(), fr ? /L'autre répond exd4/ : /Your opponent replies exd4/);

      // La relève : un indice, le meilleur coup, la réponse de Stockfish, puis on annule.
      await second.click();
      const releve = page.locator('.releve h2');
      assert.equal(await releve.innerText(), fr ? "Tu joues, l'autre répond" : 'You play, they reply');
      await page.locator('.releve .principal').click();
      await page.getByText(fr ? "C'est la pièce à jouer." : "That's the piece to play.").first().waitFor({ timeout: 30_000 });
      await page.locator('.releve .principal').click();
      await page.getByText(fr ? /^Le meilleur coup : / : /^The best move: /).first().waitFor();
      await page.locator('.releve .principal').click();
      await page.locator('.releve h2', { hasText: fr ? /^L'autre joue .* À toi$/ : /^They play .* Your turn$/ }).waitFor({ timeout: 30_000 });
      // La langue change sans perdre la partie en cours.
      const coups = (await page.locator('.ligne-releve').innerText()).split(' : ').at(-1).split(': ').at(-1).split(' ').length;
      assert.equal(coups, 2);
      await page.evaluate(() => document.querySelector('.langue').click());
      await page.locator('.releve h2', { hasText: fr ? /^They play / : /^L'autre joue / }).waitFor();
      await page.evaluate(() => document.querySelector('.langue').click());
      await page.locator('.releve .petites .bouton').first().click();
      assert.equal(await releve.innerText(), fr ? "Tu joues, l'autre répond" : 'You play, they reply');
      await page.locator('.retour-partie').click();
      assert.equal(await titre(), fr ? 'Oui, Cxd4' : 'Yes, Nxd4');

      // La fin compte le coup trouvé et propose les autres.
      for (let k = 0; k < total; k++) await (k ? second : principal).click();
      assert.match(await page.locator('.dit').innerText(), fr ? /Tu as trouvé (le|1) bon coup/ : /You found (the|1) right move/);
      if (total > 1) {
        await principal.click();
        assert.equal(await page.locator('h1').innerText(), fr ? `Coup manqué 1 sur ${total - 1}` : `Missed move 1 of ${total - 1}`);
      }
      // Tout le reste est derrière un bouton, et on en revient au même endroit, aussi avec le bouton Précédent.
      const avant = await titre();
      await page.locator('.tout-voir').click();
      await page.locator('.revue .bilan').waitFor();
      assert.equal(await page.locator('.revue .coups .coup').count(), 14);
      await page.locator('.vers-histoire').click();
      assert.equal(await titre(), avant);
      await page.goBack();
      await page.locator('.revue').waitFor();
      await page.goBack();
      assert.equal(await titre(), avant);
      assert.equal(await debordement(page), 0);
      assert.deepEqual(page.erreurs, []);
    };
    await Promise.all([parcourir({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 664 } }, 'fr'), parcourir({ viewport: { width: 1280, height: 800 } }, 'en')]);
  },
  async 'histoire : aucune erreur, mat au bout de la relève, promotion et moteur en panne'() {
    const page = await nouvelle({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    await page.addInitScript(() => localStorage.setItem('dernier-nom', 'joueur-test'));
    const partie = (coups, resultat, noirs = false) => `[White "${noirs ? 'Adversaire_H' : 'Joueur-Test'}"]\n[Black "${noirs ? 'Joueur-Test' : 'Adversaire_H'}"]\n[Result "${resultat}"]\n\n${coups} ${resultat}`;
    // Une partie d'un seul coup, sans erreur, et nulle.
    await ouvrirPgn(page, partie('1. e4', '1/2-1/2'));
    await page.getByRole('heading', { name: 'Aucune erreur' }).waitFor({ timeout: 45_000 });
    await page.getByText('Aucune erreur à revoir sur 1 coup.', { exact: true }).waitFor();
    // La même, du côté des Noirs, qui n'ont pas encore joué.
    await ouvrirPgn(page, partie('1. e4', '1-0', true));
    await page.getByRole('heading', { name: 'Aucune erreur' }).waitFor({ timeout: 45_000 });

    // Un mat en 1 raté : après le mat, il n'y a plus de partie à continuer.
    await ouvrirPgn(page, partie('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. d3 Nxh5', '0-1'));
    await page.getByRole('heading', { name: 'Coup 4, tu rates un mat en 1' }).waitFor({ timeout: 45_000 });
    await page.locator('.dit .principal').tap();
    await jouerSur(page, 'h5', 'f7');
    await page.getByRole('heading', { name: 'Oui, Dxf7#' }).waitFor();
    assert.equal(await page.locator('.dit .actions-h .bouton').count(), 1);

    // La relève jusqu'au mat, avec une promotion en chemin.
    await ouvrirPgn(page, `[White "Joueur-Test"]\n[Black "Adversaire_H"]\n[Result "1/2-1/2"]\n[SetUp "1"]\n[FEN "7k/P7/6K1/8/8/8/8/8 w - - 0 1"]\n\n1. a8=B Kg8 1/2-1/2`);
    const titre = page.locator('.histoire h2');
    await titre.filter({ hasText: /^Coup 1, / }).waitFor({ timeout: 45_000 });
    await page.locator('.dit .principal').tap();
    await jouerSur(page, 'a7', 'a8');
    await page.getByRole('group', { name: 'Ton pion devient' }).waitFor();
    await page.getByRole('button', { name: 'Fou' }).tap();
    await page.getByRole('heading', { name: 'Pas a8=F' }).waitFor({ timeout: 30_000 });
    await page.locator('.dit .principal').tap();
    await jouerSur(page, 'a7', 'a8');
    await page.getByRole('button', { name: 'Dame' }).tap();
    await page.getByRole('heading', { name: 'Oui, a8=D#' }).waitFor({ timeout: 30_000 });

    await ouvrirPgn(page, `[White "Adversaire_H"]\n[Black "Joueur-Test"]\n[Result "1/2-1/2"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/4k3/7q/K6R b - - 0 1"]\n\n1... Qh7 2. Rxh7 Kd3 1/2-1/2`);
    await titre.filter({ hasText: /^Coup 1, / }).waitFor({ timeout: 45_000 });
    await page.locator('.dit .principal').tap();
    await jouerSur(page, 'h2', 'h1');
    await page.locator('.dit .actions-h .bouton').nth(1).tap();
    for (let k = 0; k < 25; k++) {
      const texte = await titre.innerText();
      if (/mat/.test(texte)) break;
      const b = page.locator('.releve .principal');
      await b.filter({ hasText: /indice/ }).and(page.locator('[aria-disabled=false]')).tap({ timeout: 30_000 });
      await b.filter({ hasText: 'Voir le meilleur coup' }).tap({ timeout: 30_000 });
      await b.tap();
      await page.locator('.releve h2', { hasText: /À toi$|mat/ }).waitFor({ timeout: 30_000 });
    }
    assert.equal(await titre.innerText(), 'Échec et mat, tu gagnes');
    await page.getByRole('button', { name: "Recommencer d'ici" }).tap();
    assert.equal(await titre.innerText(), "Tu joues, l'autre répond");
    await page.locator('.retour-partie').tap();

    // Le moteur ne démarre plus : le site le dit, et ne montre aucun coup.
    await page.context().route('**/moteur/**', (r) => r.abort());
    await ouvrirPgn(page, partie('1. f3 e5 2. g4 Qh4#', '0-1'));
    await page.getByRole('heading', { name: "L'analyse s'est arrêtée" }).waitFor({ timeout: 45_000 });
    await page.context().unroute('**/moteur/**');
    await page.getByRole('button', { name: "Relancer l'analyse" }).tap();
    await page.getByRole('heading', { name: 'Coup 2, tu laisses un mat en 1' }).waitFor({ timeout: 45_000 });
    assert.equal(await debordement(page), 0);
    assert.deepEqual(page.erreurs, []);
  },
};

if (process.env.FICHIER) {
  essais['fichier unique ouvert par double-clic'] = async () => {
    const page = await nouvelle();
    await page.goto(pathToFileURL(process.env.FICHIER).href);
    await page.getByLabel('Ton nom chess.com').fill('joueur-test');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /Adversaire_A/ }).click();
    await analyseFinie(page);
    await page.getByRole('button', { name: 'Première erreur' }).click();
    await page.screenshot({ path: `${captures}/fichier-unique.png` });
    await page.goBack();
    await page.locator('.histoire').waitFor();
    await page.goBack();
    await page.locator('.comptes').first().waitFor();
    assert.deepEqual(page.erreurs, []);
  };
}

const seulement = process.env.SEULEMENT;
if (seulement) for (const nom of Object.keys(essais)) if (!nom.includes(seulement)) delete essais[nom];

let echecs = 0;
const lancer = (liste) =>
  Promise.all(
    liste.map(async ([nom, essai]) => {
      try {
        await essai();
        console.log(`réussi : ${nom}`);
      } catch (e) {
        echecs++;
        console.error(`ÉCHEC : ${nom}\n`, e);
      }
    }),
  );
// En deux temps : chaque parcours fait tourner le moteur, et trop à la fois dépasse les délais.
const tous = Object.entries(essais).filter(([nom]) => nom.includes(process.env.SEULEMENT ?? ''));
await lancer(tous.slice(0, 4));
await lancer(tous.slice(4));
await nav.close();
await serveur.close();
process.exit(echecs ? 1 : 0);
