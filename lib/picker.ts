// Resolve only a single element in the current document. No page scripts.
export function locate(xpath: string) {
  try {
    const node = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE).singleNodeValue;
    return node instanceof Element ? node : null;
  } catch {
    return null;
  }
}

export function pathFor(element: Element) {
  let path = '';
  for (let el: Element | null = element; el; el = el.parentElement) {
    if (el.id && /^[\w:.-]{1,96}$/.test(el.id)) {
      const anchored = `//*[@id="${el.id}"]${path}`;
      if (locate(anchored) === element) return anchored;
    }
    const tag = el.localName;
    const name = /^[a-z][a-z0-9-]*$/.test(tag) && el.namespaceURI === 'http://www.w3.org/1999/xhtml'
      ? tag : '*';
    let index = 1;
    for (let prev = el.previousElementSibling; prev; prev = prev.previousElementSibling) {
      if (name === '*' || prev.localName === tag) index++;
    }
    path = `/${name}[${index}]${path}`;
  }
  return path;
}

export function overlay() {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const styles = new CSSStyleSheet();
  styles.replaceSync(`
    :host { all: initial !important; }
    div { position:fixed; box-sizing:border-box; z-index:2147483647; pointer-events:none; }
    .surface { inset:0; pointer-events:auto; cursor:crosshair; touch-action:none; }
    .ring { outline:4px solid #ff5225; box-shadow:0 0 0 6px #1c1916,0 0 0 200vmax #1c191685; border-radius:6px; }
    .note { background:#fcf6e8; color:#1c1916; border:2px solid; padding:11px 18px; border-radius:22px;
      top:14px; left:50%; transform:translateX(-50%); max-width:92vw; width:max-content; text-align:center;
      font:700 15px/1.45 system-ui,sans-serif; box-shadow:3px 3px #1c1916; }
    .note:before { content:'✦  XC   '; white-space:pre; color:#b7350e; }
  `);
  root.adoptedStyleSheets = [styles];
  const note = document.createElement('div');
  note.className = 'note';
  note.setAttribute('role', 'status');
  root.append(note);
  document.documentElement.append(host);
  return { root, host, note };
}

export function pick(signal: AbortSignal, done: (path?: string) => void) {
  const { root, host, note } = overlay();
  const ring = document.createElement('div');
  ring.className = 'ring';
  ring.hidden = true;
  const surface = document.createElement('div');
  surface.className = 'surface';
  root.prepend(surface, ring);
  signal.addEventListener('abort', () => host.remove(), { once: true });
  note.textContent = 'Aponte para o tabuleiro e clique. Esc para cancelar.';
  let selected: Element | undefined;
  let x = innerWidth / 2;
  let y = innerHeight / 2;
  let level = 0;

  function highlight() {
    const candidates = new Set<Element>();
    for (const node of document.elementsFromPoint(x, y)) {
      if (node === host) continue;
      for (let el: Element | null = node; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const r = el.getBoundingClientRect();
        if (r.width >= 120 && r.height >= 120 && Math.abs(r.width / r.height - 1) <= 0.22) candidates.add(el);
      }
    }
    const list = Array.from(candidates);
    level = Math.min(Math.max(level, 0), Math.max(0, list.length - 1));
    selected = list[level];
    ring.hidden = !selected;
    if (!selected) {
      note.textContent = 'Aponte para o tabuleiro inteiro. Esc para cancelar.';
      return;
    }
    const rect = selected.getBoundingClientRect();
    Object.assign(ring.style, { left: rect.left + 'px', top: rect.top + 'px',
      width: rect.width + 'px', height: rect.height + 'px' });
    note.textContent = 'Clique para selecionar' + (list.length > 1 ? ' · ↑ ↓ ajustar' : '') + ' · Esc cancelar';
    note.style.top = rect.top < 80 ? 'auto' : '14px';
    note.style.bottom = rect.top < 80 ? '14px' : 'auto';
  }

  const options = { capture: true, signal };
  surface.addEventListener('pointermove', event => {
    x = event.clientX; y = event.clientY; level = 0;
    highlight();
  }, options);
  surface.addEventListener('click', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.isTrusted) return;
    x = event.clientX; y = event.clientY;
    highlight();
    if (selected) done(pathFor(selected));
  }, options);
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || !['Escape', 'Enter', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === 'Escape') done();
    else if (event.key === 'Enter' && selected) done(pathFor(selected));
    else {
      level += event.key === 'ArrowUp' ? 1 : -1;
      highlight();
    }
  }, options);
  window.addEventListener('scroll', highlight, options);
  window.addEventListener('resize', highlight, options);
  highlight();
}
