const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const url = new URL('works/experimente/olyra/', process.argv[2] || 'http://127.0.0.1:18743/').href;
const wk = process.argv[3] === 'webkit';
const opts = { locale: 'de-DE', viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true };
const key = 'elixier_sort_save_v2';
const moves = [
  [0, 2],
  [1, 2],
  [1, 3],
  [1, 2],
  [0, 1],
  [0, 3],
  [4, 2],
  [3, 4],
  [1, 3],
];
(async () => {
  const b = wk
    ? await webkit.launch()
    : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    let c = await b.newContext(opts),
      p;
    const errors = [];
    const tap = (id) => p.locator('#' + id).tap();
    async function open() {
      if (p) await p.close();
      p = await c.newPage();
      p.setDefaultTimeout(7500);
      p.on('pageerror', (e) => {
        errors.push(e.message);
        console.error(e.message);
      });
      await p.goto(url);
      await p.locator('.app-shell:not([inert])').waitFor();
    }
    const title = async (n) =>
      assert.match(await p.locator('#btn-start-play').innerText(), new RegExp('LEVEL ' + n + '$', 'i'));
    const move = async ([a, d]) => {
      for (const i of [a, d]) await p.locator('.flask-slot').nth(i).tap();
    };
    const count = async (n) =>
      assert.match(await p.locator('#label-moves').innerText(), new RegExp(': ' + n + ' /'));
    const play = async () => {
      await tap('btn-start-play');
      await p.waitForTimeout(330);
    };
    await open();
    await play();
    await move(moves[0]);
    await open();
    await title(1);
    await play();
    await count(1);
    await tap('btn-add-flask');
    await open();
    await play();
    assert.equal(await p.locator('.flask-slot').count(), 6);
    await tap('btn-undo');
    await open();
    await play();
    await count(1);
    assert.equal(await p.locator('.flask-slot').count(), 5);
    console.log('mid-pour, bonus, undo OK');
    for (const pair of moves.slice(1)) {
      await move(pair);
      await p.waitForTimeout(510);
    }
    await p.locator('#btn-next-level').waitFor();
    await open();
    await title(2);
    assert.match(await p.locator('#start-progress-pill').innerText(), /3/);
    await p.evaluate(() => localStorage.clear());
    await open();
    await title(2);
    console.log('victory, mirror OK');
    await tap('btn-start-levels');
    await p.waitForTimeout(350);
    if (process.env.OLYRA_SCREEN) await p.screenshot({ path: process.env.OLYRA_SCREEN });
    await p.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false }));
    console.log('export');
    const [dl] = await Promise.all([p.waitForEvent('download'), tap('export-save')]);
    console.log('download');
    const file = await fs.readFile(await dl.path());
    assert.equal(JSON.parse(file).save.currentLevel, 2);
    console.log('import');
    c = await b.newContext(opts);
    await open();
    await tap('btn-start-levels');
    p.once('dialog', (d) => d.accept());
    await p
      .locator('#save-file')
      .setInputFiles({ name: 'olyra.json', mimeType: 'application/json', buffer: file });
    await p.locator('#modal-levels.open').waitFor({ state: 'hidden' });
    await open();
    await title(2);
    await tap('btn-start-levels');
    const broken = JSON.parse(file);
    broken.save.actions = [[99, 0]];
    const rejected = p.waitForEvent('dialog');
    p.once('dialog', (d) => d.accept());
    await p
      .locator('#save-file')
      .setInputFiles({
        name: 'invalid.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(broken)),
      });
    assert.equal((await rejected).type(), 'alert');
    await open();
    await title(2);
    await tap('btn-start-levels');
    await tap('btn-reset-progress');
    await tap('btn-confirm-yes');
    await open();
    assert.match(await p.locator('#btn-start-play').innerText(), /spielen/i);
    console.log('backup transfer, reset OK');
    c = await b.newContext(opts);
    await open();
    await p.evaluate(
      (k) =>
        localStorage.setItem(
          k,
          JSON.stringify({
            currentLevel: 1,
            highestUnlocked: 7,
            bestMoves: { 1: 9 },
            bestStars: { 1: 3 },
          }),
        ),
      key,
    );
    await open();
    await title(7);
    await play();
    await tap('btn-add-flask');
    await open();
    await title(7);
    assert(await p.locator('#btn-add-flask').isDisabled());
    console.log('legacy progress OK');
    c = await b.newContext(opts);
    await c.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw Error('disabled');
        },
      }),
    );
    await open();
    await play();
    await move(moves[0]);
    await p.waitForTimeout(700);
    await open();
    await title(1);
    await play();
    await count(1);
    console.log('IndexedDB only OK');
    c = await b.newContext(opts);
    await c.addInitScript(() => {
      for (const k of ['localStorage', 'indexedDB'])
        Object.defineProperty(window, k, {
          get() {
            throw Error('disabled');
          },
        });
    });
    await open();
    await play();
    await move(moves[0]);
    await p.locator('#save-warning').waitFor();
    assert.deepEqual(errors, []);
    console.log('no storage warning OK', wk ? 'webkit' : 'chrome');

    // Play across three shelves. Playwright's locator.tap() auto-scrolls even
    // through overflow:hidden, so verify hit targets before tapping coordinates.
    c = await b.newContext(opts);
    await c.addInitScript((k) => {
      localStorage.setItem(k, JSON.stringify({ currentLevel: 46, highestUnlocked: 46 }));
    }, key);
    await open();
    await play();
    assert.equal(await p.locator('.flask-row').count(), 3);
    const stage = p.locator('#stage');
    const hit = async (index) => p.locator('.flask-slot').nth(index).evaluate((slot) => {
      const r = slot.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (!slot.contains(document.elementFromPoint(x, y))) throw Error('Flask out of reach');
      return { x, y };
    });
    await hit(0);
    await hit(10);
    await p.setViewportSize({ width: 667, height: 375 });
    await p.waitForFunction(() => document.getElementById('stage').clientHeight < 300);
    assert(await stage.evaluate((s) =>
      ['auto', 'scroll'].includes(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight
    ));
    await tap('btn-add-flask');
    await hit(11);
    await stage.evaluate((s) => { s.scrollTop = 0; });
    const first = await hit(0);
    await p.touchscreen.tap(first.x, first.y);
    await p.locator('.flask.selected').waitFor();
    await stage.evaluate((s) => { s.scrollTop = s.scrollHeight; });
    assert.equal(await p.locator('.flask.selected').count(), 1);
    const last = await hit(11);
    await p.touchscreen.tap(last.x, last.y);
    await p.waitForFunction(() => !document.getElementById('btn-undo').disabled &&
      document.getElementById('label-moves').textContent.includes(': 1 /'));
    await hit(11);
    await tap('btn-restart');
    await hit(0);
    assert.deepEqual(errors, []);
    console.log('three shelves, landscape, bonus and cross-shelf pour OK');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
