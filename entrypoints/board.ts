import { browser } from 'wxt/browser';
import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { boardAction, validRegion, type Region } from '../lib/board';
import type { Position } from '../lib/moves';
import { locate, overlay, pick } from '../lib/picker';
import { createToasts } from '../lib/toasts';
import { parseSide, PlayerTracker, siteSide, squareAt } from '../lib/player';
import { backgroundFrame, visibleMoves } from '../lib/background-board';
import { gameRoute } from '../lib/game-id';
import { siteFor } from '../lib/site';

export default defineUnlistedScript(() => {
  const scope = globalThis as typeof globalThis & { xcWatcher?: boolean };
  if (scope.xcWatcher) return;
  scope.xcWatcher = true;
  let controller: AbortController | undefined;
  let toasts: ReturnType<typeof createToasts> | undefined;
  let session = '';
  let player = new PlayerTracker();
  const seat = () => board ? siteSide(board, position?.flipped) : undefined;
  let xpath = '';
  let board: Element | null = null;
  let position: Position | undefined;
  let status = '';
  let voiceError = '';
  let revision = 0;
  let confirmed = -1;
  let route = '';
  const myTurn = () => !!position && !position.initial &&
    player.current(seat()) === (position.fen.split(' ')[1] === 'w' ? 'white' : 'black');
  const quiet = () => {
    if (session && browser.runtime?.id) void browser.runtime.sendMessage({ type: boardAction, action: 'quiet' }).catch(() => {});
  };
  let picking = false;
  let held = false;
  let dragging = false;
  let notification: HTMLElement | undefined;

  function inform(text: string) {
    status = text;
    notification?.remove();
    const { host, note } = overlay();
    notification = host;
    note.textContent = text;
    if (board && board.getBoundingClientRect().top < 90) {
      note.style.top = 'auto';
      note.style.bottom = '14px';
    }
    setTimeout(() => host.remove(), 3400);
  }

  function cleanup() {
    quiet();
    controller?.abort();
    controller = undefined;
    toasts = undefined;
    session = '';
    revision++;
    picking = dragging = held = false;
    notification?.remove();
    board = null;
    voiceError = status = xpath = '';
    position = undefined;
    player = new PlayerTracker();
  }

  function measure(): Region | undefined {
    if (!board?.isConnected || held || dragging || document.hidden || picking ||
        (visualViewport && visualViewport.scale !== 1)) return;
    const { left, top, width, height } = board.getBoundingClientRect();
    const rect = { left, top, width, height, viewWidth: innerWidth, viewHeight: innerHeight };
    if (!validRegion(rect)) return;
    const center = document.elementFromPoint(left + width / 2, top + height / 2);
    if (center && !board.contains(center) && !center.contains(board)) return;
    return rect;
  }

  function monitor(path: string, fresh = false) {
    cleanup();
    if (!path) return;
    xpath = path;
    controller = new AbortController();
    const { signal } = controller;
    session = crypto.getRandomValues(new Uint32Array(4)).join('-');
    toasts = createToasts(signal, () => board);
    route = gameRoute(location.href);
    let since = 0;
    let nextSearch = 0;
    let hints = 0;
    let lastHint = 0;
    function think() {
      if (busy || held || dragging || picking || !position || position.initial || !thread ||
          confirmed !== revision || !board?.isConnected || document.hidden || !measure()) return;
      const now = performance.now();
      if (now < nextSearch) return;
      const elapsed = now - since;
      const ready = myTurn() && (!hints || now - lastHint >= 20000);
      const level = !ready ? 0
        : hints === 0 && elapsed >= 14000 ? 1
        : hints === 1 && elapsed >= 36000 ? 2 : 0;
      if (level) { hints = level; lastHint = now; }
      nextSearch = now + (elapsed < 14000 ? 8000 : elapsed < 36000 ? 11000 : 28000);
      void browser.runtime.sendMessage({ type: boardAction, action: 'think', session, xpath, thread, fen: position.fen, level })
        .then(result => { if (!signal.aborted && result?.status === 'stop') cleanup(); }).catch(() => {});
    }
    let thread = '';
    const restored = browser.runtime.sendMessage({ type: boardAction, action: 'history', xpath })
      .then(async saved => {
        if (!saved || signal.aborted) return;
        position = saved.position;
        thread = saved.thread;
        await toasts?.ready;
        if (!signal.aborted) toasts?.setSide(player.current(seat()));
        if (!signal.aborted) for (const item of saved.cards) toasts?.show(item.id, item.card);
      }).catch(() => {});
    let timer = 0;
    let busy = false;
    let retry = false;
    let lastAttempt = 0;
    let uncertain = 0;
    let needsPolling = false;
    let previousSample = '';
    // A canvas can repaint without a DOM mutation. Compare a small local
    // sample before paying for a viewport capture on every idle tick.
    const sample = document.createElement('canvas');
    sample.width = sample.height = 64;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    function repainted(element: Element) {
      const canvas = element instanceof HTMLCanvasElement ? element : element.querySelector('canvas');
      if (!ctx || !canvas || !canvas.width || !canvas.height) return true;
      try {
        ctx.clearRect(0, 0, 64, 64);
        ctx.drawImage(canvas, 0, 0, 64, 64);
        const signature = sample.toDataURL();
        const different = signature !== previousSample;
        previousSample = signature;
        return different;
      } catch {
        // Tainted canvases can still be read via the browser's screenshot API.
        return true;
      }
    }
    const pointers = new Set<number>();

    function schedule(wait = 100) {
      if (signal.aborted) return;
      window.clearTimeout(timer);
      if (!held && !dragging) timer = window.setTimeout(scan, Math.max(wait, lastAttempt + 525 - performance.now()));
    }
    function changed() {
      revision++;
      schedule();
    }
    async function scan() {
      await restored;
      if (signal.aborted || !board || held || dragging || picking) return;
      if (gameRoute(location.href) !== route) return monitor(path);
      const background = document.hidden ? backgroundFrame(board) : undefined;
      if (!background && !measure()) {
        status = 'Aguardando o tabuleiro inteiro na aba ativa.';
        return;
      }
      if (busy) { retry = true; return; }
      notification?.remove();
      busy = true;
      if (!background) toasts?.hideForCapture();
      lastAttempt = performance.now();
      const version = revision;
      try {
        const result = await browser.runtime.sendMessage({
          type: boardAction, action: 'scan', session, xpath, background, moves: !position ? visibleMoves(board) : undefined, revision: version, before: position,
        });
        if (signal.aborted) return;
        if (result?.position) {
          const first = !position;
          if (thread && result.thread && result.thread !== thread) {
            toasts?.clear();
            player = new PlayerTracker();
          }
          if (result.thread) thread = result.thread;
          if (result.status === 'reset') player.resetPosition();
          if (!since || position?.fen !== result.position.fen) {
            since = performance.now();
            nextSearch = since + 6000;
            hints = 0;
          }
          confirmed = version;
          position = result.position;
          uncertain = 0;
          status = 'Acompanhando o tabuleiro.';
          if (first && fresh) inform('Tabuleiro salvo. Acompanhando os lances.');
        } else if (result?.status === 'retry') schedule(320);
        else if (result?.status === 'stop') cleanup();
        else if (result?.status === 'access') {
          status = 'Clique no ícone do XC para retomar a captura.';
        } else if (result?.status === 'uncertain') {
          uncertain++;
          status = 'Leitura incerta. Mostre o tabuleiro inteiro ou selecione de novo.';
          if (uncertain === 1) schedule(480);
          if (uncertain === 2 && !position) inform(status);
        } else if (result?.status === 'failed') {
          status = 'Não foi possível ler o tabuleiro. Selecione de novo.';
          if (!position && fresh && uncertain++ === 0) inform(status);
        }
      } catch {
        if (!browser.runtime?.id) cleanup();
        else status = 'Falha na captura. Reabra o XC para tentar novamente.';
      } finally {
        if (!signal.aborted) toasts?.reveal();
        busy = false;
        if (retry || revision !== version) { retry = false; schedule(); }
      }
    }

    const observer = new MutationObserver(changed);
    function bind() {
      if (!browser.runtime?.id) { cleanup(); return; }
      if (gameRoute(location.href) !== route) return monitor(path);
      const el = locate(path);
      if (el === board && board) {
        if (needsPolling && !held && !dragging && !busy && (document.hidden || measure()) && repainted(board)) schedule(0);
        else think();
        return;
      }
      observer.disconnect();
      board = el;
      toasts?.layout();
      if (!board) { status = 'Aguardando o tabuleiro salvo.'; return; }
      previousSample = '';
      needsPolling = board.matches('canvas,iframe') || !!board.shadowRoot || !!board.querySelector('canvas');
      observer.observe(board, { childList: true, subtree: true, attributes: true, characterData: true });
      changed();
    }
    const opts = { signal, capture: true };
    function boardTouch(e: PointerEvent) {
      if (!e.isTrusted || !e.isPrimary || e.button !== 0 || !board || !position) return;
      const rect = board.getBoundingClientRect();
      const square = squareAt((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, position.flipped);
      player.touch(square, performance.now());
    }
    window.addEventListener('pointerdown', e => {
      if (toasts?.owns(e.target)) return;
      boardTouch(e);
      pointers.add(e.pointerId);
      held = true;
      changed();
    }, opts);
    const release = (e: PointerEvent) => {
      if (toasts?.owns(e.target) && !pointers.has(e.pointerId)) return;
      if (e.type === 'pointerup') boardTouch(e);
      pointers.delete(e.pointerId);
      held = pointers.size > 0;
      changed();
    };
    window.addEventListener('pointerup', release, opts);
    window.addEventListener('pointercancel', release, opts);
    window.addEventListener('pointermove', e => {
      if (toasts?.owns(e.target) && !pointers.size) return;
      if (e.pointerType === 'mouse' && !!e.buttons !== held) {
        pointers.clear(); held = !!e.buttons; changed();
      }
    }, opts);
    window.addEventListener('dragstart', () => { dragging = true; changed(); }, opts);
    window.addEventListener('dragend', () => { pointers.clear(); dragging = held = false; changed(); }, opts);
    window.addEventListener('load', e => {
      if (e.target instanceof Element && board?.contains(e.target)) changed();
    }, opts);
    for (const event of ['scroll', 'resize', 'visibilitychange', 'focus', 'pageshow']) {
      window.addEventListener(event, changed, opts);
    }
    window.addEventListener('blur', e => {
      if (e.target !== window) return;
      pointers.clear(); dragging = held = false; changed();
    }, opts);
    const interval = window.setInterval(bind, 550);
    signal.addEventListener('abort', () => {
      observer.disconnect();
      window.clearInterval(interval);
      window.clearTimeout(timer);
    }, { once: true });
    bind();
  }

  function choose(previous: string) {
    cleanup();
    controller = new AbortController();
    const { signal } = controller;
    picking = true;
    const timer = window.setInterval(() => {
      if (!browser.runtime?.id) cleanup();
    }, 1000);
    signal.addEventListener('abort', () => window.clearInterval(timer), { once: true });
    pick(signal, async path => {
      quiet();
    controller?.abort();
      if (!path) return monitor(previous);
      const result = await browser.runtime.sendMessage({ type: boardAction, action: 'save', xpath: path }).catch(() => null);
      if (result?.status === 'saved') monitor(path, true);
      else { monitor(previous); inform('Falha ao salvar. Selecione o tabuleiro novamente.'); }
    });
  }

  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id) return;
    switch (message?.type) {
      case 'xc:attach':
        if (siteFor(location.href)?.pattern !== message.pattern) return;
        if (message.pick) choose(message.xpath ?? '');
        else if (!picking && xpath !== message.xpath) monitor(message.xpath);
        respond('attached');
        break;
      case 'xc:local-frame':
        respond(board && !held && !dragging && message.revision === revision ? backgroundFrame(board) ?? null : null);
        break;
      case 'xc:captured':
        toasts?.reveal();
        break;
      case 'xc:measure':
        respond(message.revision === revision ? measure() ?? null : null);
        break;
      case 'xc:current':
        respond(!!board?.isConnected && session === message.session && position?.fen === message.fen &&
          gameRoute(location.href) === route && !picking && !held && !dragging &&
          (!message.hint || (confirmed === revision && myTurn() && !!measure())));
        break;
      case 'xc:perspective':
        if (board && session === message.session) {
          const perspective = player.confirm(message.mover, message.lan, seat(), performance.now());
          toasts?.setSide(player.current(seat()));
          respond(perspective);
        }
        break;
      case 'xc:side':
        quiet();
        if (message.side === 'auto' || parseSide(message.side)) player.manual = parseSide(message.side);
        toasts?.setSide(player.current(seat()));
        respond({ manual: player.manual, side: player.current(seat()) });
        break;
      case 'xc:status':
        respond({ status: voiceError || status, fen: position?.fen, manual: player.manual, side: player.current(seat()) });
        break;
      case 'xc:detach':
        cleanup();
        respond(true);
        break;
      case 'xc:coach':
        if (board && session === message.session) {
          toasts?.show(message.id, message.card);
        }
        break;
      case 'xc:feedback':
        if (board && session === message.session) voiceError = message.text;
        break;
    }
  });
});
