import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { access, isCurrent, reconcile, updateBadge } from '../lib/experience';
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
  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL('/popup.html')
      || message?.type !== 'xc:start') return;
    const target = message.target;
    const site = typeof target?.pattern === 'string' && siteFor(target.pattern);
    if (!site || site.pattern !== target.pattern || !Number.isInteger(target.tabId)) return;
    void requestSite({ ...site, tabId: target.tabId }).then(respond, () => respond('error'));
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
