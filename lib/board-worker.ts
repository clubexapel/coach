import { del, get, set } from 'idb-keyval';
import { browser } from 'wxt/browser';
import { gameKey } from './game-id';
import { dismissCard, loadGame, pauseContext, pruneGames, remember, rememberSpoken, saveCard } from './games';
import { artwork } from './artwork';
import { boardAction, pathKey } from './board';
import { capture, scanner, silence } from './capture';
import { experience, isCurrent } from './experience';
import { siteFor, type Target } from './site';
import { loadSettings } from './settings';

async function attach(target: Target, pick: boolean) {
  const xpath = await get<string>(pathKey(target.pattern));
  if (!pick && !xpath) return;
  if (!await experience(target) || !await isCurrent(target)) return 'stale';
  const [frame] = await browser.scripting.executeScript({ target: { tabId: target.tabId }, files: ['/board.js'] });
  if (!frame?.documentId) return 'stale';
  return browser.tabs.sendMessage(target.tabId,
    { type: 'xc:attach', pattern: target.pattern, xpath, pick }, { documentId: frame.documentId });
}

export async function restoreBoard(tabId: number, url?: string) {
  const site = siteFor(url);
  if (site) await attach({ ...site, tabId }, false);
}

async function stopWatching(pattern: string) {
  const tabs = await browser.tabs.query({});
  await Promise.allSettled(tabs.map(tab => {
    if (tab.id == null || siteFor(tab.url)?.pattern !== pattern) return;
    silence(tab.id);
    return browser.tabs.sendMessage(tab.id, { type: 'xc:detach' });
  }));
}

export async function forgetBoard(target: Target) {
  await del(pathKey(target.pattern));
  await stopWatching(target.pattern);
  await pruneGames(target.pattern);
}

export async function selectBoard(target: Target) {
  if (!await experience(target)) return 'denied';
  silence(target.tabId);
  return attach(target, true);
}

export function installBoardWorker() {
  browser.tabs.onActivated.addListener(({ tabId }) => {
    void browser.tabs.get(tabId).then(tab => restoreBoard(tabId, tab.url)).catch(() => {});
  });
  browser.tabs.onRemoved.addListener(tabId => silence(tabId));
  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status === 'loading') silence(tabId);
    if (change.status === 'complete' && tab.active) void restoreBoard(tabId, tab.url).catch(() => {});
  });
  browser.permissions.onRemoved.addListener(() => silence());

  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id) return;
    if (sender.url === browser.runtime.getURL('/scanner.html') && !sender.tab && message?.type === 'xc:current') {
      const { tabId, documentId, session, fen, hint } = message;
      void browser.tabs.sendMessage(tabId, { type: 'xc:current', session, fen, hint }, { documentId })
        .then(respond, () => respond(false));
      return true;
    }
    if (sender.url === browser.runtime.getURL('/scanner.html') && !sender.tab && message?.type === 'xc:spoken') {
      void rememberSpoken(message.gameKey, message.thread, message.id, message.comment, message.hint)
        .then(() => respond(true), () => respond(false));
      return true;
    }
    if (sender.url === browser.runtime.getURL('/scanner.html') && !sender.tab &&
        ['xc:audio-status', 'xc:coach'].includes(message?.type)) {
      const { tabId, documentId, session, id, card, text } = message;
      if (!Number.isInteger(tabId) || typeof documentId !== 'string') return;
      const payload = message.type === 'xc:coach' ? { type: 'xc:coach', session, id, card }
        : { type: 'xc:feedback', session, text };
      const deliver = async () => {
        if (message.type === 'xc:coach' && !await saveCard(message.gameKey, message.thread, id, card)) return;
        await browser.tabs.sendMessage(tabId, payload, { documentId });
      };
      void deliver().then(() => respond(true), () => respond(false));
      return true;
    }
    const tab = sender.tab;
    const site = siteFor(sender.url);
    if (message?.type !== boardAction || sender.frameId !== 0 || !sender.documentId ||
      !site || tab?.id == null || site.pattern !== siteFor(tab.url)?.pattern) return;
    const target = { ...site, tabId: tab.id };
    const documentId = sender.documentId;
    const handle = async () => {
      if (message.action === 'quiet') { silence(target.tabId); return; }
      const active = await experience(target);
      if (!active) return { status: 'stop' };
      if (message.action === 'brand') return artwork();
      const key = pathKey(site.pattern);
      const game = await gameKey(site.pattern, tab.url!);
      if (message.action === 'history') {
        if (message.xpath !== await get(key)) return;
        void pruneGames().catch(() => {});
        return loadGame(game);
      }
      if (message.action === 'dismiss') {
        await dismissCard(game, message.id);
        return true;
      }
      if (message.action === 'save') {
        if (!await isCurrent(target)) return { status: 'paused' };
        if (typeof message.xpath !== 'string' || !message.xpath.startsWith('/') || message.xpath.length > 2048) return;
        await set(key, message.xpath);
        silence(target.tabId);
        return { status: 'saved' };
      }
      if (await get(key) !== message.xpath) return { status: 'stop' };
      const settings = await loadSettings();
      if (!settings?.displayName.trim() || !settings.elevenLabsApiKey) {
        silence(target.tabId);
        return { status: 'stop' };
      }
      if (message.action === 'think') {
        const { session, fen, thread, level } = message;
        if (![0, 1, 2].includes(level) || typeof fen !== 'string') return;
        const source = await pauseContext(game, fen, thread, level);
        if (!source) return;
        return scanner({ type: 'think', session, fen, level, documentId, tabId: target.tabId,
          gameKey: game, useRouter: active.router, ...source });
      }
      if (message.action !== 'scan') return;
      // Browser tab state is authoritative. Some hosts keep the document
      // visible for a moment after the active tab has changed.
      const background = message.background ?? (!tab.active
        ? await browser.tabs.sendMessage(target.tabId, { type: 'xc:local-frame', revision: message.revision }, { documentId })
        : undefined);
      let result;
      if (background) {
        const { placement, png } = background;
        const valid = typeof placement === 'string' && /^(?:[prnbqkPRNBQK1-8]{1,8}\/){7}[prnbqkPRNBQK1-8]{1,8}$/.test(placement);
        if (!valid && !(typeof png === 'string' && png.startsWith('data:image/png;base64,') && png.length < 6000000)) return;
        result = await scanner({ type: 'read', placement: valid ? placement : undefined, png: valid ? undefined : png, before: message.before });
      } else {
        if (!tab.active) return { status: 'paused' };
        const image = await capture(target.tabId, tab.windowId, documentId, message.revision);
        if (!image.png) return { status: image.status };
        result = await scanner({ type: 'read', png: image.png, before: message.before });
      }
      if (!result?.position) return result;
      const current = await browser.tabs.get(target.tabId);
      if (!current.url || current.pendingUrl || siteFor(current.url)?.pattern !== site.pattern ||
          await gameKey(site.pattern, current.url) !== game || await get(key) !== message.xpath) return { status: 'paused' };
      if (!result.turn && result.position.fen === message.before?.fen) return result;
      if (result.status === 'reset') silence(target.tabId);
      const saved = await remember(game, result.position, result.turn, message.moves);
      if (result.turn && saved.context) {
        const enabled = await experience(target);
        if (!enabled) return { status: 'stop' };
        const player = await browser.tabs.sendMessage(target.tabId, {
          type: 'xc:perspective', session: message.session,
          mover: result.turn.side === 'Brancas' ? 'white' : 'black', lan: result.turn.lan,
        }, { documentId });
        if (!player) return { status: 'paused' };
        await scanner({
          type: 'review', gameKey: game, history: saved.context, id: saved.id, turn: result.turn, tabId: target.tabId, documentId,
          session: message.session, useRouter: enabled.router, role: player.role, useName: player.useName,
        });
      }
      return { status: result.status, position: saved.game.position, thread: saved.game.thread };
    };
    void handle().then(respond, () => respond({ status: 'failed' }));
    return true;
  });
}
