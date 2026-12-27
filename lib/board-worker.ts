import { del, get, set } from 'idb-keyval';
import { browser } from 'wxt/browser';
import { artwork } from './artwork';
import { boardAction, pathKey } from './board';
import { capture, scanner, silence } from './capture';
import { experience, isCurrent, narrating, setNarration } from './experience';
import { siteFor, type Target } from './site';
import { elevenHost, routerHost } from './narration';

const eleven = elevenHost + '/*';
const router = routerHost + '/*';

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
}

// Called by the toolbar only. Keep the request in the same click gesture.
function requestTools(voice: boolean, useRouter: boolean) {
  return browser.permissions.request({
    permissions: ['offscreen'], origins: voice ? (useRouter ? [eleven, router] : [eleven]) : [],
  });
}

export async function toggleNarration(target: Target, value: boolean, useRouter: boolean) {
  if (value && !await requestTools(true, useRouter)) return 'denied';
  if (!await isCurrent(target)) return 'stale';
  await setNarration(target, value);
  if (!value) silence();
  return 'updated';
}

export async function selectBoard(target: Target, voice: boolean, useRouter: boolean) {
  if (!await requestTools(voice, useRouter)) return 'denied';
  if (!await isCurrent(target)) return 'stale';
  // Persist the actual switch state, including when keys are missing.
  await setNarration(target, voice);
  return attach(target, true);
}

export function installBoardWorker() {
  browser.tabs.onActivated.addListener(({ tabId }) => {
    silence();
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
    if (sender.url === browser.runtime.getURL('/scanner.html') && !sender.tab &&
        ['xc:audio-error', 'xc:coach'].includes(message?.type)) {
      const { tabId, documentId, session, id, card, text } = message;
      if (!Number.isInteger(tabId) || typeof documentId !== 'string') return;
      const payload = message.type === 'xc:coach' ? { type: 'xc:coach', session, id, card }
        : { type: 'xc:feedback', session, text };
      void browser.tabs.sendMessage(tabId, payload, { documentId }).catch(() => {});
      return;
    }
    const tab = sender.tab;
    const site = siteFor(sender.url);
    if (message?.type !== boardAction || sender.frameId !== 0 || !sender.documentId ||
      !site || tab?.id == null || site.pattern !== siteFor(tab.url)?.pattern) return;
    const target = { ...site, tabId: tab.id };
    const documentId = sender.documentId;
    const handle = async () => {
      const active = await experience(target);
      if (!active) return { status: 'stop' };
      if (!await isCurrent(target)) return { status: 'paused' };
      if (message.action === 'brand') return artwork();
      const key = pathKey(site.pattern);
      if (message.action === 'save') {
        if (typeof message.xpath !== 'string' || !message.xpath.startsWith('/') || message.xpath.length > 2048) return;
        await set(key, message.xpath);
        silence(target.tabId);
        return { status: 'saved' };
      }
      if (message.action !== 'scan' || await get(key) !== message.xpath) return { status: 'stop' };
      const image = await capture(target.tabId, tab.windowId, documentId, message.revision);
      if (!image.png) return { status: image.status };
      const result = await scanner({ type: 'read', png: image.png, before: message.before });
      if (!result?.position) return result;
      if (!await isCurrent(target) || await get(key) !== message.xpath) return { status: 'paused' };
      if (result.turn) {
        const enabled = await experience(target);
        if (!enabled) return { status: 'stop' };
        const voice = narrating(active) && narrating(enabled);
        const speak = voice && await browser.permissions.contains({ origins: [eleven], permissions: ['offscreen'] });
        const useRouter = speak && await browser.permissions.contains({ origins: [router] });
        const player = await browser.tabs.sendMessage(target.tabId, {
          type: 'xc:perspective', session: message.session, speak,
          mover: result.turn.side === 'Brancas' ? 'white' : 'black', lan: result.turn.lan,
        }, { documentId });
        if (!player) return { status: 'paused' };
        await scanner({
          type: 'review', turn: result.turn, tabId: target.tabId, documentId,
          session: message.session, speak, useRouter, role: player.role, useName: player.useName,
        });
        if (voice && !speak) result.warning = 'Autorize a narração no popup do XC.';
      }
      return { status: result.status, position: result.position, warning: result.warning };
    };
    void handle().then(respond, () => respond({ status: 'failed' }));
    return true;
  });
}
