// Bind only the original menu labels. The games render live values via pick().
function gameLanguage(game, labels, menus) {
  const key = game + '_language';
  let code = navigator.language.toLowerCase().startsWith('en') ? 'en' : 'de';
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'en' || saved === 'de') code = saved;
  } catch { /* Storage can be disabled. Keep the selection for this session. */ }

  const bindings = [];
  function bind(value, set) {
    const de = value.trim();
    if (Object.hasOwn(labels, de)) {
      bindings.push(() => set(code === 'en' ? value.replace(de, labels[de]) : value));
    }
  }
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    bind(node.data, value => { node.data = value; });
  }
  for (const attr of ['title', 'aria-label']) {
    for (const el of document.querySelectorAll('[' + attr + ']')) {
      bind(el.getAttribute(attr), value => el.setAttribute(attr, value));
    }
  }

  const language = {
    get en() { return code === 'en'; },
    pick: (de, en) => code === 'en' ? en : de,
    refresh: () => {}
  };
  function render() {
    document.documentElement.lang = code;
    for (const update of bindings) update();
    for (const button of document.querySelectorAll('.lang-opt')) {
      const current = button.dataset.lang === code;
      button.classList.toggle('active', current);
      button.setAttribute('aria-pressed', String(current));
    }
  }
  for (const selector of menus) {
    const target = document.querySelector(selector);
    const group = document.createElement('div');
    group.className = 'lang-switch';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Sprache / Language');
    for (const id of ['de', 'en']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lang-opt';
      button.dataset.lang = button.lang = id;
      button.textContent = id.toUpperCase();
      button.setAttribute('aria-label', id === 'en' ? 'English' : 'Deutsch');
      button.addEventListener('keydown', event => event.stopPropagation());
      button.addEventListener('click', () => {
        code = id;
        try { localStorage.setItem(key, code); } catch { /* Session only. */ }
        render();
        language.refresh();
      });
      group.append(button);
    }
    target.after(group);
  }
  render();
  return language;
}
