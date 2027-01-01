// Run against a local static server. Check external destinations without opening a store.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = new URL(process.argv[2] || 'http://127.0.0.1:8080/');
const store = 'https://sabnockworks.itch.io/';
const games = [
  ['velvet-cruise', 'Released', '/games/velvet-cruise/', '/games/more-projects/velvet-cruise/', store + 'velvet-cruise'],
  ['wizards', 'Released', '/games/war-of-the-wizards/', '/games/war-of-the-wizards/demo/', store + 'war-of-the-wizards'],
  ['emerald-hollows', 'Free to play', '/games/emerald-hollows/', '/games/more-projects/emerald-hollows/'],
  ['international-kumite', 'Public beta', store + 'international-kumite'],
  ['lathmar', 'Closed alpha', 'https://lathmar.de/'],
  ['africa', 'In planning', '/games/routes-of-africa/'],
];

async function checkLayout(page, width) {
  await page.setViewportSize({ width, height: 900 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width,
    page.url() + ' overflows at ' + width);
}

async function checkLinks(container, targets) {
  const links = await container.locator('a').evaluateAll(nodes => nodes.map(a => a.href));
  for (const target of targets) {
    assert.ok(links.includes(new URL(target, base).href), 'Missing link to ' + target);
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    await page.route('**/*', route => new URL(route.request().url()).origin === base.origin
      ? route.continue() : route.fulfill({ status: 204 }));
    await page.goto(base.href);
    const works = page.locator('#works');
    const experiments = page.locator('#works:has(> #africa:last-child) + #experimente');
    const titles = {
      olyra: ['Olyra - Fire & Frost', 'tinctura', 'elixier-sort'],
      'shard-regent': ['Shard Regent', 'kronenbruch'],
      sonarwake: ['Sonarwake', 'depthcharge'],
      'stratos-x': ['Stratos-X', 'iron-void'],
      zevora: ['Zevora', 'arkanoid'],
    };
    const slugs = Object.keys(titles);
    const paths = slugs.map(slug => '/works/experimente/' + slug + '/');
    assert.equal(await experiments.locator('li').count(), paths.length);
    assert.equal(await experiments.locator('img, picture, svg').count(), 0);
    await checkLinks(experiments, paths);
    for (const slug of slugs) {
      assert.equal(await experiments.locator('#' + slug + ' a > span').first().textContent(), titles[slug][0]);
    }
    assert.doesNotMatch(await page.content(), /five games in progress|while (it is )?in development/i);
    await works.locator('img').evaluateAll(images => Promise.all(images.map(image => {
      image.loading = 'eager';
      return image.decode();
    })));
    for (const [id, status, ...links] of games) {
      const card = works.locator('#' + id);
      assert.ok((await card.locator('.works-label').textContent()).startsWith(status), id);
      await checkLinks(card, links);
    }

    for (const width of [320, 390, 580, 581, 768, 1024, 1440]) {
      await checkLayout(page, width);
      await page.locator('.hero a[href="#works"]').click();
      const header = await page.locator('.site-header').boundingBox();
      assert.ok((await works.boundingBox()).y >= header.height - 1, 'Header covers Works at ' + width);
      const rows = works.locator('details');
      assert.equal(await rows.count(), 4);
      for (const row of await rows.all()) {
        await row.locator('summary').press('Enter');
        assert.ok(await row.locator('p').isVisible());
        await row.locator('summary').press('Space');
        assert.ok(!await row.locator('p').isVisible());
      }
    }

    for (const [slug, [name, ...previous]] of Object.entries(titles)) {
      const url = new URL('/works/experimente/' + slug + '/', base).href;
      for (const old of previous) {
        await page.goto(new URL('/works/experimente/' + old + '/', base).href);
        await page.waitForURL(url);
      }
      assert.equal(await page.title(), name);
      const logo = page.getByRole('img', { name, exact: true });
      await logo.evaluate(img => img.decode());
      assert.ok(await logo.isVisible());
      const start = page.locator('#btn-start-play, #btnStart, #btn-play, #btn-start').first();
      for (const [locale, label] of [['de', /spielen|einsatz starten/i], ['en', /play|start mission/i]]) {
        await page.locator('.lang-opt[data-lang="' + locale + '"]:visible').first().click();
        assert.match(await start.innerText(), label);
        await page.reload();
        assert.equal(await page.locator('html').getAttribute('lang'), locale);
        assert.match(await start.innerText(), label);
      }
      for (const width of [320, 861, 1440]) await checkLayout(page, width);
    }
    for (const [, status, path, ...links] of games) {
      if (!path.startsWith('/')) continue;
      await page.goto(new URL(path, base).href);
      assert.ok((await page.locator('main').textContent()).includes(status), path);
      assert.doesNotMatch(await page.content(), /while (it is )?in development/i);
      for (const width of [320, 861, 1440]) await checkLayout(page, width);
      await checkLinks(page, links);
      if (path === '/games/war-of-the-wizards/') await checkLinks(page, [path + 'play/']);
    }
    for (const path of ['/games/more-projects/', '/games/war-of-the-wizards/play/', '/games/war-of-the-wizards/demo/']) {
      await page.goto(new URL(path, base).href);
      assert.doesNotMatch(await page.content(), /while (it is )?in development/i);
      for (const width of [320, 861, 1440]) await checkLayout(page, width);
    }
    assert.deepEqual(errors, []);
    console.log('Works layout, game status, destinations and keyboard navigation passed.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
