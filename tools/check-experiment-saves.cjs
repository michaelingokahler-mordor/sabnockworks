// Run with Node and Playwright against the local site or a published base URL.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const out = 'output/playwright/resume';
fs.mkdirSync(out, { recursive: true });
const base = process.argv[2] || 'http://127.0.0.1:18743';
const games = {
  zevora: ['#btn-play', '#btn-pause', '#btn-action'],
  sonarwake: ['#btnStart', '#btnPause', '#btnDropCenter'],
  'stratos-x': ['#btn-start', '#btn-pause'],
  'shard-regent': ['#btn-start-play', '#btn-menu', '#btn-hint'],
};
async function check(browser, slug) {
  const [start, pause, action] = games[slug];
  const wide = slug === 'stratos-x',
    puzzle = slug === 'shard-regent';
  const key = slug + '_resume_v1';
  const ctx = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: wide ? { width: 568, height: 320 } : { width: 375, height: 667 },
    locale: 'de-DE',
  });
  const errors = [];
  try {
    let p;
    const read = () => p.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    async function open() {
      p = await ctx.newPage();
      p.setDefaultTimeout(6500);
      p.on('pageerror', (err) => {
        errors.push(err.message);
        console.error(slug, err.message);
      });
      p.on('console', (m) => {
        if (m.type() === 'error') console.error(slug, m.text().slice(0, 200));
      });
      await p.goto(
        base.startsWith('file:') || base.endsWith('/resume')
          ? base + '/' + slug + '.html'
          : base + '/works/experimente/' + slug + '/',
      );
      await p.waitForSelector('body:not([inert]) #save-file', { state: 'attached' });
    }
    await open();
    await p.tap(start);
    await p.waitForTimeout(1450);
    if (action) await p.tap(action);
    if (puzzle) {
      await p.tap('#btn-tip-exec');
      await p.waitForTimeout(500);
    }
    await p.tap(pause);
    await p.tap('.save-actions:visible [data-lang=en]');
    const saved = await read();
    assert(saved.run);
    if (puzzle) assert(saved.run.score > 0);
    await p.waitForTimeout(150);
    await p.close();
    await open();
    const resume = p.locator('#continue-game');
    await resume.waitFor();
    assert.match(await resume.innerText(), /continue/i);
    await p.screenshot({ path: out + '/' + slug + '.png' });
    await resume.tap();
    const now = await read();
    assert(now.run);
    if (puzzle) {
      assert.equal(now.run.score, saved.run.score);
      assert.equal(now.run.movesLeft, saved.run.movesLeft);
      const board = (r) => r.grid.flat().map((c) => [c.color, c.special, c.obstacle, c.ice]);
      assert.deepEqual(board(now.run), board(saved.run));
    } else if (wide) assert(now.run.worldX >= saved.run.worldX && saved.run.worldX > 0);
    else if (slug === 'zevora') assert(now.run.time >= saved.run.time && saved.run.time > 0);
    else assert(now.run.game.time >= saved.run.game.time && saved.run.game.time > 0);
    await p.waitForTimeout(250);
    await p.reload();
    await resume.waitFor();
    await p.evaluate((key) => localStorage.removeItem(key), key);
    await p.reload();
    await resume.waitFor();
    await p.evaluate(() => {
      Object.defineProperty(navigator, 'canShare', { value: () => false });
    });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('.export-save:visible')]);
    const buffer = fs.readFileSync(await dl.path());
    assert.equal(JSON.parse(buffer).game, slug);
    const upload = (buffer) =>
      p.setInputFiles('#save-file', { name: 'backup.json', mimeType: 'application/json', buffer });
    const dialogs = [];
    p.on('dialog', async (d) => {
      dialogs.push(d.type());
      await d.accept();
    });
    await upload(Buffer.from(JSON.stringify({ ...saved, game: 'wrong' })));
    await p.waitForFunction(() => document.querySelector('#save-file').value === '');
    await p.waitForTimeout(150);
    assert.deepEqual(dialogs, ['alert']);
    await p.tap('.save-actions:visible [data-lang=de]');
    await Promise.all([p.waitForEvent('load'), upload(buffer)]);
    await resume.waitFor();
    assert.match(await resume.innerText(), /continue/i);
    assert.deepEqual(dialogs, ['alert', 'confirm']);
    await p.addInitScript(() => {
      for (const name of ['indexedDB', 'localStorage'])
        Object.defineProperty(window, name, {
          get() {
            throw Error('Storage disabled');
          },
        });
    });
    await p.reload();
    await p.waitForSelector('body:not([inert]) #save-file', { state: 'attached' });
    await p.tap(start);
    await p.waitForSelector('#save-warning');
    await p.tap('#save-warning');
    await p.tap(pause);
    assert(await p.locator('.export-save:visible').isVisible());
    assert.deepEqual(errors, []);
    console.log('PASS', browser.browserType().name(), slug);
  } finally {
    await ctx.close();
  }
}
(async () => {
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch(
      engine === chromium && process.env.CHROMIUM_PATH
        ? { executablePath: process.env.CHROMIUM_PATH }
        : {},
    );
    try {
      await Promise.all(
        Object.keys(games).map((slug) =>
          check(browser, slug).catch((e) => {
            console.error(slug, e);
            process.exitCode = 1;
          }),
        ),
      );
    } finally {
      await browser.close();
    }
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
