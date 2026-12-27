import { del, get, keys, set } from 'idb-keyval';
import { browser } from 'wxt/browser';
import { siteFor, type Site, type Target } from './site';

const prefix = 'enabled:';
export const welcomeKey = 'welcome-shown-at';
export type Experience = { voice: boolean; narration?: boolean };

export function narrating(site?: Experience) {
  return site?.narration ?? site?.voice ?? false;
}

export function access(site: Site) {
  return { permissions: ['scripting' as const], origins: [site.pattern] };
}

export async function currentTarget(): Promise<Target | undefined> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const site = siteFor(tab?.url);
  if (!site || tab?.id == null) return;
  return { ...site, tabId: tab.id };
}

export async function isCurrent(target: Target) {
  const tab = await browser.tabs.get(target.tabId);
  return tab.active && !tab.pendingUrl && siteFor(tab.url)?.pattern === target.pattern;
}

export async function experience(site: Site): Promise<Experience | undefined> {
  const saved = await get<Experience>(prefix + site.pattern);
  if (saved && await browser.permissions.contains(access(site))) return saved;
}

export async function updateBadge(tabId: number, url?: string) {
  const site = siteFor(url);
  const enabled = site && await experience(site);
  await browser.action.setBadgeText({ tabId, text: enabled ? 'ON' : '' });
}

async function refreshBadges() {
  const tabs = await browser.tabs.query({});
  await Promise.allSettled(tabs.map(tab => {
    if (tab.id != null) return updateBadge(tab.id, tab.url);
  }));
}

export async function enable(site: Site, voice: boolean) {
  await set(prefix + site.pattern, { voice });
  await refreshBadges();
}

export async function setNarration(site: Site, narration: boolean) {
  const current = await experience(site);
  if (!current) throw new Error('Site inactive');
  await set(prefix + site.pattern, { ...current, narration });
}

export async function stop(site: Site) {
  await del(prefix + site.pattern);
  await refreshBadges();
  await browser.permissions.remove({ origins: [site.pattern] });
}

// The browser can revoke site access independently of XC.
export async function reconcile() {
  for (const key of await keys()) {
    if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
    const pattern = key.slice(prefix.length);
    if (!await browser.permissions.contains({ permissions: ['scripting'], origins: [pattern] })) {
      await del(key);
    } else if (!await browser.permissions.contains({ permissions: ['offscreen'] })) {
      await set(key, { voice: false });
    }
  }
  await refreshBadges();
}
