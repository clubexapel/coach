import { pieceLabel } from './pieces';
import { scoreView } from './score-view';
import type { Side } from './player';
import css from '../assets/coach.css?raw';
import { browser } from 'wxt/browser';
import type { Lesson } from './coach';
import type { artwork } from './artwork';
import { boardAction } from './board';

export type Card = Pick<Lesson, 'role' | 'side' | 'title' | 'grade' | 'change' | 'scores' | 'comment' | 'engine' | 'opening'>;

export function createToasts(signal: AbortSignal, element: () => Element | null) {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const style = new CSSStyleSheet();
  style.replaceSync(css);
  root.adoptedStyleSheets = [style];
  const stack = document.createElement('aside');
  stack.lang = 'pt-BR';
  stack.dir = 'ltr';
  stack.setAttribute('aria-live', 'polite');
  stack.setAttribute('aria-label', 'Xapel Coach');
  root.append(stack);

  const fonts: FontFace[] = [];
  let mascot: ImageBitmap | undefined;
  let restore = 0;
  let overlap = false;
  const cards = new Map<string, HTMLElement>();
  const views = new WeakMap<HTMLElement, (side?: Side) => void>();
  let viewer: Side | undefined;
  function setSide(side?: Side) {
    if (viewer === side) return;
    viewer = side;
    for (const node of cards.values()) views.get(node)?.(viewer);
    layout();
  }
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const maxCards = 4;
  const previous = () => new Map([...cards.values()].filter(node => !node.hidden)
    .map(node => [node, node.getBoundingClientRect()]));


  async function loadBrand() {
    const art: Awaited<ReturnType<typeof artwork>> = await browser.runtime.sendMessage({
      type: boardAction, action: 'brand',
    });
    if (!art?.mascot || signal.aborted) return;
    const bytes = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0));
    fonts.push(
      new FontFace('XCCoachHeading', bytes(art.heading), { weight: '700' }),
      new FontFace('XCCoachText', bytes(art.text)),
      new FontFace('XCCoachText', bytes(art.bold), { weight: '700' }),
    );
    fonts.forEach(font => document.fonts.add(font));
    const image = await createImageBitmap(new Blob([bytes(art.mascot)], { type: 'image/webp' }));
    if (signal.aborted) image.close();
    else mascot = image;
  }

  function reflow(before: ReturnType<typeof previous>) {
    layout();
    if (!motion.matches) return;
    for (const node of cards.values()) {
      if (node.hidden || node.hasAttribute('inert')) continue;
      const old = before.get(node);
      node.getAnimations().forEach(a => a.cancel());
      const now = node.getBoundingClientRect();
      if (old) {
        const distance = old.top - now.top;
        if (Math.abs(distance) > 1) node.animate([
          { transform: `translateY(${distance}px)` }, { transform: 'none' },
        ], { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' });
      } else {
        node.animate([
          { opacity: 0, transform: 'translateY(-20px) scale(.93)' },
          { opacity: 1, transform: 'translateY(2px) scale(1.01)', offset: 0.72 },
          { opacity: 1, transform: 'none' },
        ], { duration: 370, easing: 'cubic-bezier(.22,.75,.3,1)' });
      }
    }
  }

  async function dismiss(id: string) {
    const node = cards.get(id);
    if (!node || node.inert) return;
    const focused = node.querySelector('button')?.matches(':focus-visible');
    node.inert = true;
    void browser.runtime.sendMessage({ type: boardAction, action: 'dismiss', id }).catch(() => {});
    if (motion.matches) {
      await node.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-22px) scale(.96)' }],
        { duration: 165, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
    }
    if (!cards.has(id)) return;
    const before = previous();
    cards.delete(id);
    node.remove();
    if (cards.size) reflow(before);
    else host.remove();
    if (focused) stack.querySelector<HTMLButtonElement>('article:not([hidden]) button')?.focus({ preventScroll: true });
  }

  function layout() {
    if (!cards.size || signal.aborted) return;
    if (!host.isConnected) document.documentElement.append(host);
    const rect = element()?.getBoundingClientRect();
    if (!rect || !rect.width || rect.bottom <= 0 || rect.top >= innerHeight) {
      stack.style.top = '16px';
      return;
    }
    const beside = rect.left > 290;
    const width = Math.min(324, rect.left - 36);
    const space = Math.max(rect.top, innerHeight - rect.bottom);
    stack.classList.toggle('compact', !beside);
    stack.classList.toggle('tight', !beside && space < 105);
    stack.style.width = beside ? width + 'px' : '';
    // Keep all four cards mounted, even when the rail needs to scroll.
    const available = beside ? innerHeight - 32 : Math.max(62, space - 12);
    stack.style.maxHeight = available + 'px';
    stack.classList.toggle('scrollable', stack.scrollHeight > stack.clientHeight + 1);
    const gap = Math.max(4, Math.min(12, space - stack.offsetHeight - 6));
    const y = beside ? Math.min(Math.max(16, rect.top), Math.max(16, innerHeight - stack.offsetHeight - 16))
      : rect.top >= innerHeight - rect.bottom ? gap : innerHeight - stack.offsetHeight - gap - 4;
    stack.style.top = Math.max(4, y) + 'px';
    const box = stack.getBoundingClientRect();
    overlap = box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
  }

  function show(id: string, card: Card) {
    if (signal.aborted || cards.has(id)) return;
    const before = previous();
    if (cards.size >= maxCards) {
      const oldest = cards.keys().next().value!;
      cards.get(oldest)?.remove();
      cards.delete(oldest);
    }
    const node = document.createElement('article');
    node.setAttribute('aria-atomic', 'true');
    if (card.side === 'Pretas') node.classList.add('black');
    if (['Excelente', 'Bom lance', 'Xeque-mate'].includes(card.grade)) node.classList.add('good');
    if (card.grade === 'Imprecisão') node.classList.add('warning');
    if (card.grade.startsWith('Erro')) node.classList.add('bad');
    function label(tag: string, value: string) {
      const el = document.createElement(tag);
      el.textContent = value;
      return el;
    }
    const head = document.createElement('header');
    const author = label('span', '');
    head.append(author, label('b', card.grade));
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Fechar comentário: ' + card.title);
    close.addEventListener('click', e => {
      e.stopPropagation();
      void dismiss(id);
    });
    node.append(close);
    node.append(head, pieceLabel('h3', card.title.startsWith('Roque') ? 'Rei ' + card.title : card.title));
    if (card.opening) node.append(label('div', card.opening));
    node.append(pieceLabel('p', card.comment));
    if (mascot) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 144;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.getContext('2d')?.drawImage(mascot, 0, 0, 144, 144);
      node.append(canvas);
    }
    const footer = document.createElement('footer');
    const source = label('small', '');
    const score = label('strong', '');
    if (card.scores || card.change) {
      footer.append(source, score);
      node.append(footer);
    }
    function render(side?: Side) {
      const view = scoreView(card, side);
      author.textContent = view.author;
      if (view.author !== card.side) author.append(label('em', card.side));
      const depth = card.engine?.split(' · ').at(-1);
      source.textContent = 'SF19' + (depth ? ' · ' + depth : '') + ' · ' + view.label;
      score.textContent = view.score;
      footer.title = (card.engine ?? 'Stockfish') + ' · Avaliação para as ' + view.label.toLowerCase();
      score.setAttribute('aria-label', footer.title + ' ' + view.score);
    }
    views.set(node, render);
    render(viewer);
    if (!host.isConnected) document.documentElement.append(host);
    stack.prepend(node);
    stack.scrollTop = 0;
    cards.set(id, node);
    reflow(before);
  }

  // On small screens a compact toast can overlap the board. Keep it out
  // of captureVisibleTab until the worker acknowledges the screenshot.
  function hideForCapture() {
    if (!cards.size) return;
    layout();
    if (!overlap) return;
    stack.style.visibility = 'hidden';
    clearTimeout(restore);
    restore = window.setTimeout(reveal, 1000);
  }
  function reveal() {
    clearTimeout(restore);
    stack.style.visibility = '';
  }

  const ready = loadBrand().catch(() => {});
  const repair = new MutationObserver(() => { if (cards.size && !host.isConnected) layout(); });
  repair.observe(document.documentElement, { childList: true });
  window.addEventListener('resize', layout, { signal });
  window.addEventListener('scroll', layout, { signal, capture: true });
  function clear() {
    cards.clear();
    stack.replaceChildren();
    host.remove();
  }
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !root.activeElement) return;
    const visible = [...cards].reverse().filter(([, node]) => !node.hidden && !node.inert);
    const target = visible.find(([, node]) => node.contains(root.activeElement)) ?? visible[0];
    if (target) void dismiss(target[0]);
  }, { signal });
  document.addEventListener('visibilitychange', layout, { signal });
  void document.fonts.ready.then(layout);
  signal.addEventListener('abort', () => {
    repair.disconnect();
    clear();
    clearTimeout(restore);
    mascot?.close();
    fonts.forEach(font => document.fonts.delete(font));
  }, { once: true });
  return { show, setSide, ready, clear, layout, hideForCapture, reveal, owns: (target: EventTarget | null) => target === host };
}
