import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { access, isCurrent, reconcile, updateBadge } from '../lib/experience';
import { installBoardWorker, selectBoard, forgetBoard, toggleNarration, restoreBoard } from '../lib/board-worker';
import { siteFor, type Target } from '../lib/site';

async function chooseVoice(target: Target) {
  const parent = await browser.windows.get((await browser.tabs.get(target.tabId)).windowId);
  const width = 424;
  const height = 540;
  const params = new URLSearchParams({ tab: String(target.tabId), site: target.pattern });
  await browser.windows.create({
    type: 'popup',
    url: browser.runtime.getURL('/voice.html') + '#' + params,
    focused: true,
    width, height,
    left: (parent.left ?? 0) + Math.round(((parent.width ?? width) - width) / 2),
    top: (parent.top ?? 0) + Math.round(((parent.height ?? height) - height) / 2),
  });
}

async function requestSite(target: Target) {
  // Chrome closes the toolbar popup while prompting. Keep the rest of the
  // flow in this worker and request access within the forwarded click gesture.
  if (!await browser.permissions.request(access(target))) return 'denied';
  if (!await isCurrent(target)) return 'stale';
  await chooseVoice(target);
  return 'opened';
}

export default defineBackground(() => {
  installBoardWorker();
  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL('/popup.html')
      || !['xc:start', 'xc:pick', 'xc:forget', 'xc:speak', 'xc:resume'].includes(message?.type)) return;
    const target = message.target;
    const site = typeof target?.pattern === 'string' && siteFor(target.pattern);
    if (!site || site.pattern !== target.pattern || !Number.isInteger(target.tabId)) return;
    const selected = { ...site, tabId: target.tabId };
    const actions = {
      'xc:start': () => requestSite(selected),
      'xc:pick': () => selectBoard(selected, message.voice === true, message.router === true),
      'xc:speak': () => toggleNarration(selected, message.voice === true, message.router === true),
      'xc:forget': () => forgetBoard(selected),
      'xc:resume': () => restoreBoard(selected.tabId, selected.pattern),
    };
    const task = actions[message.type as keyof typeof actions]();
    void task.then(respond, () => respond('error'));
    return true;
  });
  void browser.action.setBadgeBackgroundColor({ color: '#ff5225' });
  browser.permissions.onRemoved.addListener(() => void reconcile());
  browser.runtime.onInstalled.addListener(() => void reconcile());
  browser.runtime.onStartup.addListener(() => void reconcile());
  browser.tabs.onUpdated.addListener((id, change, tab) => {
    if (change.status === 'complete' || change.url) {
      // The user may close the tab before the badge update finishes.
      void updateBadge(id, tab.url).catch(() => {});
    }
  });
});
