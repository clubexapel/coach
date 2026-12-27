import { del, get, keys, set } from 'idb-keyval';
import { browser } from 'wxt/browser';
import { siteFor, type Site, type Target } from './site';

const prefix = 'enabled:';
export const welcomeKey = 'welcome-shown-at';
// A legacy voice toggle is not consent for a continuously speaking coach.
export type Experience = { mode: 'coach'; router: boolean };

export function coachAccess(router: boolean) {
  const origins = ['https://api.elevenlabs.io/*'];
  if (router) origins.push('https://openrouter.ai/*');
  return { permissions: ['offscreen' as const], origins };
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
  if (saved?.mode === 'coach' && await browser.permissions.contains(access(site)) &&
      await browser.permissions.contains(coachAccess(saved.router))) return saved;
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

export async function enable(site: Site, router: boolean) {
  if (!await browser.permissions.contains(coachAccess(router))) throw new Error('Missing coach access');
  await set(prefix + site.pattern, { mode: 'coach', router } satisfies Experience);
  await refreshBadges();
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
    const site = siteFor(pattern);
    if (!site || !await experience(site)) await del(key);
  }
  await refreshBadges();
}
