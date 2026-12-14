/* Injected into the page Playwright is driving. Records clicks and typing. */
(() => {
  if (window.__studioHooked) return;
  window.__studioHooked = true;

  function clean(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function shortName(value) {
    const text = clean(value);
    if (!text || text.length > 80) return '';
    return text;
  }

  function nameOf(el) {
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = shortName(labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
      if (text) return text;
    }
    const aria = shortName(el.getAttribute('aria-label'));
    if (aria) return aria;
    if (el.labels && el.labels.length) {
      const text = shortName(el.labels[0].textContent || '');
      if (text) return text;
    }
    const tag = el.tagName.toLowerCase();
    if (tag === 'img') {
      const alt = shortName(el.getAttribute('alt') || el.getAttribute('title'));
      if (alt) return alt;
    }
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return '';
    return shortName(el.textContent || '');
  }

  function implicitRole(el) {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const explicit = el.getAttribute('role');
    if (explicit) return explicit;
    if (tag === 'a' && el.hasAttribute('href')) return 'link';
    if (tag === 'button' || (tag === 'input' && ['submit', 'button', 'reset', 'image'].includes(type))) return 'button';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'select') return 'combobox';
    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') return 'heading';
    if (tag === 'img') return 'img';
    if (tag === 'input') {
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (['text', 'email', 'search', 'tel', 'url', 'password', 'number', ''].includes(type)) return 'textbox';
    }
    return '';
  }

  function item(partial) {
    return {
      method: partial.method,
      strategy: partial.strategy,
      score: partial.score,
      role: partial.role || '',
      name: partial.name || '',
      testId: partial.testId || '',
      selector: partial.selector || '',
    };
  }

  function cssPath(el) {
    if (el.id && el.id.length < 48) return `#${CSS.escape(el.id)}`;
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent || parent === document.body || parent === document.documentElement) return tag;
    const siblings = [...parent.children].filter((child) => child.tagName === el.tagName);
    const index = siblings.indexOf(el) + 1;
    return `${cssPath(parent)} > ${tag}:nth-of-type(${index})`;
  }

  function locatorsFor(el) {
    const list = [];
    const seen = new Set();
    const add = (entry) => {
      const key = [entry.method, entry.role, entry.name, entry.testId, entry.selector].join('|');
      if (seen.has(key)) return;
      seen.add(key);
      list.push(entry);
    };

    const testId = el.getAttribute('data-testid') || el.getAttribute('data-test') || el.getAttribute('data-cy');
    if (testId) add(item({ method: 'getByTestId', strategy: 'testid', score: 100, testId }));

    const role = implicitRole(el);
    const name = nameOf(el);
    if (role && name) add(item({ method: 'getByRole', strategy: 'role', score: 93, role, name }));

    if (el.labels && el.labels.length) {
      const label = shortName(el.labels[0].textContent || '');
      if (label) add(item({ method: 'getByLabel', strategy: 'label', score: 90, name: label }));
    } else if (el.getAttribute('aria-label')) {
      const label = shortName(el.getAttribute('aria-label'));
      if (label) add(item({ method: 'getByLabel', strategy: 'label', score: 88, name: label }));
    }

    const placeholder = shortName(el.getAttribute('placeholder'));
    if (placeholder) add(item({ method: 'getByPlaceholder', strategy: 'placeholder', score: 76, name: placeholder }));

    if (name && ['button', 'a', 'label', 'h1', 'h2', 'h3', 'h4'].includes(el.tagName.toLowerCase())) {
      add(item({ method: 'getByText', strategy: 'text', score: 62, name }));
    }

    if (el.id && el.id.length < 48 && !/^\d/.test(el.id)) {
      add(item({ method: 'locator', strategy: 'id', score: 54, selector: `#${CSS.escape(el.id)}` }));
    }

    const nameAttr = el.getAttribute('name');
    if (nameAttr && nameAttr.length < 48) {
      add(item({ method: 'locator', strategy: 'name', score: 46, selector: `[name="${CSS.escape(nameAttr)}"]` }));
    }

    if (!list.length) {
      add(item({ method: 'locator', strategy: 'css', score: 15, selector: cssPath(el) }));
    }

    list.sort((a, b) => b.score - a.score);
    return list.slice(0, 6);
  }

  function actionable(el) {
    let node = el;
    while (node && node !== document.body && node !== document.documentElement) {
      if (node.nodeType !== 1) {
        node = node.parentElement;
        continue;
      }
      if (node.id === '__studio-box') return null;
      const tag = node.tagName.toLowerCase();
      if (['button', 'a', 'input', 'textarea', 'select', 'label', 'summary'].includes(tag)) return node;
      if (node.getAttribute('role') || node.getAttribute('data-testid') || node.getAttribute('data-test')) return node;
      node = node.parentElement;
    }
    return el && el.nodeType === 1 ? el : null;
  }

  function describe(el, extra) {
    const locators = locatorsFor(el);
    return {
      ...extra,
      best: locators[0] || null,
      alternatives: locators,
      text: nameOf(el) || clean(el.textContent || el.value || '').slice(0, 120),
      tag: el.tagName.toLowerCase(),
    };
  }

  function emit(data) {
    if (window.__studioMute || !data) return;
    try {
      if (typeof window.__studioRecord === 'function') window.__studioRecord(data);
    } catch { /* the recorder must not break the page */ }
  }

  let box;
  function highlight(el) {
    if (!el || !el.getBoundingClientRect) return;
    if (!box) {
      box = document.createElement('div');
      box.id = '__studio-box';
      box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #00d4aa;background:rgba(0,212,170,.12);border-radius:4px;box-sizing:border-box;';
      const label = document.createElement('div');
      label.id = '__studio-box-label';
      label.style.cssText = 'position:absolute;top:-22px;left:-2px;max-width:320px;overflow:hidden;white-space:nowrap;background:#00d4aa;color:#04221c;font:600 11px/18px Segoe UI,sans-serif;padding:0 6px;border-radius:4px 4px 0 0;';
      box.appendChild(label);
      document.documentElement.appendChild(box);
    }
    const rect = el.getBoundingClientRect();
    box.style.display = 'block';
    box.style.top = `${rect.top}px`;
    box.style.left = `${rect.left}px`;
    box.style.width = `${Math.max(rect.width, 2)}px`;
    box.style.height = `${Math.max(rect.height, 2)}px`;
    const locators = locatorsFor(el);
    const label = box.querySelector('#__studio-box-label');
    if (label) label.textContent = locators[0] ? `${locators[0].strategy} · ${locators[0].score}` : el.tagName.toLowerCase();
  }

  window.__studioActionable = actionable;
  window.__studioDescribe = (el) => (el ? describe(el) : null);
  window.__studioHighlight = highlight;

  function isTextField(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'textarea') return true;
    if (tag !== 'input') return false;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['text', 'email', 'search', 'tel', 'url', 'password', 'number', ''].includes(type);
  }

  document.addEventListener('click', (event) => {
    const target = actionable(event.target);
    if (!target) return;
    emit(describe(target, { type: 'click' }));
  }, true);

  document.addEventListener('input', (event) => {
    const target = event.target;
    if (!isTextField(target)) return;
    emit(describe(target, { type: 'fill', value: target.value }));
  }, true);

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (!target || !target.tagName) return;
    const tag = target.tagName.toLowerCase();
    const type = (target.getAttribute('type') || '').toLowerCase();
    if (tag === 'select') emit(describe(target, { type: 'select', value: target.value }));
    else if (tag === 'input' && (type === 'checkbox' || type === 'radio')) {
      emit(describe(target, { type: target.checked ? 'check' : 'uncheck' }));
    }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!['Enter', 'Tab', 'Escape'].includes(event.key)) return;
    const target = document.activeElement;
    if (target && isTextField(target)) emit(describe(target, { type: 'press', key: event.key }));
    else emit({ type: 'press', key: event.key, best: null, alternatives: [], text: '', tag: '' });
  }, true);

  document.addEventListener('mousemove', (event) => {
    const target = actionable(event.target);
    if (target) highlight(target);
  }, true);
})();
