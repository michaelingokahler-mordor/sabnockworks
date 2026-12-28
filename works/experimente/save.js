// Shared by the four standalone experiments. Each game owns its save format.
function mobileSave(game, lang, adapter) {
  const key = game + '_resume_v1';
  const { pick } = lang;
  let database, ready = false, importing = false, pending = null, revision = 0;
  let requested = false, warned = false;
  const start = document.querySelector(adapter.start);
  const resume = document.createElement('button');
  resume.id = 'continue-game';
  resume.type = 'button';
  resume.className = start.className;
  resume.hidden = true;
  start.before(resume);
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.id = 'save-file';
  const warning = document.createElement('button');
  warning.id = 'save-warning';
  warning.hidden = true;
  warning.onclick = () => { warning.hidden = true; };
  document.body.append(file, warning);
  const controls = [];
  for (const selector of adapter.menus) {
    const group = document.querySelector(selector);
    const row = document.createElement('div');
    row.className = 'save-actions';
    group.before(row);
    const backup = document.createElement('button');
    const load = document.createElement('button');
    backup.type = load.type = 'button';
    backup.className = 'export-save';
    load.className = 'import-save';
    backup.onclick = exportFile;
    load.onclick = () => file.click();
    row.append(backup, group, load);
    controls.push({ backup, load });
  }
  function labels() {
    resume.hidden = !pending;
    if (pending) resume.textContent = pick('Weiter', 'Continue') + ' · ' + adapter.describe(pending);
    for (const { backup, load } of controls) {
      backup.textContent = pick('Sichern', 'Back up');
      load.textContent = pick('Laden', 'Load');
    }
    warning.textContent = pick('Speichern fehlgeschlagen. Bitte den Stand als Datei sichern. Zum Schließen tippen.',
      'Unable to save. Back up your game to a file. Tap to dismiss.');
  }
  function readMirror() {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('Sabnock-' + game, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('saves');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        database = open.result;
        database.onversionchange = () => { database.close(); database = null; };
        const read = database.transaction('saves').objectStore('saves').get('current');
        read.onerror = () => reject(read.error);
        read.onsuccess = () => resolve(read.result);
      };
    });
  }

  // Write synchronously first. iOS may suspend the page before a transaction finishes.
  function write(data) {
    revision = Math.max(Date.now(), revision + 1);
    const raw = JSON.stringify({ ...data, revision });
    let local = false;
    try { localStorage.setItem(key, raw); local = true; } catch { /* use mirror */ }
    if (!database) return Promise.resolve(local);
    return new Promise(resolve => {
      try {
        const tx = database.transaction('saves', 'readwrite');
        tx.oncomplete = () => resolve(true);
        tx.onabort = () => resolve(local);
        tx.objectStore('saves').put(raw, 'current');
      } catch { resolve(local); }
    });
  }

  function capture() {
    return {
      game, version: 1, revision, lang: lang.en ? 'en' : 'de',
      profile: adapter.profile(), run: adapter.atTitle() ? pending : adapter.snapshot()
    };
  }
  function checkpoint() {
    if (!ready || importing) return;
    if (!adapter.atTitle() && pending) { pending = null; labels(); }
    write(capture()).then(ok => {
      if (ok || !warned) warning.hidden = ok;
      warned = !ok;
    });
  }
  function permission() {
    if (requested) return;
    requested = true;
    navigator.storage?.persist?.().catch(() => {});
  }

  function parse(raw) {
    const data = JSON.parse(raw, (name, value) => {
      if (['__proto__', 'constructor', 'prototype'].includes(name) ||
          (typeof value === 'number' && !Number.isFinite(value))) throw Error('Invalid field');
      return value;
    });
    if (data.game !== game || data.version !== 1 || !Number.isSafeInteger(data.revision) ||
        !['en', 'de'].includes(data.lang) || !adapter.valid(data.profile, data.run)) {
      throw Error('Invalid save');
    }
    return data;
  }

  async function exportFile() {
    const data = capture();
    const backup = new File([JSON.stringify(data)], game + '-save.json', { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [backup] })) {
        await navigator.share({ files: [backup] });
        return;
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(backup);
    a.download = backup.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  file.onchange = async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    let data;
    try {
      if (selected.size > 2000000) throw Error();
      data = parse(await selected.text());
    } catch {
      alert(pick('Keine gültige Sicherung für ', 'Invalid backup for ') + document.title + '.');
      return;
    }
    const detail = data.run ? ' (' + adapter.describe(data.run) + ')' : '';
    if (!confirm(document.title + detail + pick(': Aktuellen Stand durch diese Sicherung ersetzen?',
      ': Replace your current save with this backup?'))) return;
    importing = true;
    if (await write(data)) location.reload();
    else { importing = false; warning.hidden = false; }
  };

  function background() {
    if (!ready || importing || adapter.atTitle()) return;
    adapter.suspend();
    checkpoint();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) background(); });
  window.addEventListener('pagehide', background);
  window.addEventListener('keydown', event => {
    if (!ready) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  resume.onclick = () => {
    if (!pending) return;
    permission();
    adapter.resume(pending);
    checkpoint();
  };
  start.addEventListener('click', event => {
    if (pending && !confirm(pick('Neue Partie starten und den aktuellen Spielstand ersetzen?',
      'Start a new game and replace the current run?'))) {
      event.stopImmediatePropagation();
      return;
    }
    permission();
  }, true);
  document.addEventListener('click', event => {
    if (event.target.closest('.lang-opt')) { labels(); checkpoint(); }
  });
  async function boot() {
    document.body.inert = true;
    const records = [];
    function consider(raw) {
      if (!raw) return;
      try { records.push(parse(raw)); } catch { /* try the other copy */ }
    }
    try { consider(localStorage.getItem(key)); } catch { /* unavailable */ }
    try {
      consider(await Promise.race([readMirror(), new Promise(resolve => setTimeout(resolve, 2000))]));
    } catch { /* storage disabled */ }
    // The games build their demo boards and compute viewport sizes on load.
    if (document.readyState !== 'complete') {
      await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
    }
    const best = records.sort((a, b) => b.revision - a.revision)[0];
    if (best) {
      revision = best.revision;
      pending = best.run;
      adapter.apply(best.profile);
      if (best.lang !== document.documentElement.lang) {
        document.querySelector('.lang-opt[data-lang="' + best.lang + '"]').click();
      }
    }
    labels();
    ready = true;
    document.body.inert = false;
    if (best && (records.length < 2 || records[1].revision !== revision)) checkpoint();
    if (adapter.running) setInterval(() => {
      if (!document.hidden && adapter.running()) checkpoint();
    }, 1000);
  }
  boot().catch(error => {
    console.error(error);
    labels();
    warning.hidden = false;
    document.body.inert = false;
  });
  return { checkpoint, permission };
}

function saveNumbers(obj, keys) {
  return obj && keys.every(k => Number.isFinite(obj[k]));
}

function savePositions(objects) {
  return Array.isArray(objects) && objects.length <= 2048 &&
    objects.every(item => saveNumbers(item, ['x', 'y']));
}

function saveGrid(grid, rows, cols, valid) {
  return Array.isArray(grid) && grid.length === rows && grid.every(row =>
    Array.isArray(row) && row.length === cols && row.every(valid));
}

function saveScalars(obj, template, skip = []) {
  return obj && !Array.isArray(obj) && Object.entries(template).every(([key, value]) =>
    skip.includes(key) || typeof value === 'object' || typeof obj[key] === typeof value);
}
