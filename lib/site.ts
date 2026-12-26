export interface Site {
  host: string;
  pattern: string;
}

export interface Target extends Site {
  tabId: number;
}

export function siteFor(url?: string): Site | undefined {
  if (!url || !URL.canParse(url)) return;
  const { protocol, hostname, pathname } = new URL(url);
  if (protocol !== 'https:' && protocol !== 'http:') return;
  if (!hostname || hostname.includes('*') || hostname === 'chromewebstore.google.com'
    || (hostname === 'chrome.google.com' && pathname.startsWith('/webstore'))) return;
  return { host: hostname, pattern: `${protocol}//${hostname}/*` };
}

export const welcomeInterval = 7 * 24 * 60 * 60 * 1000;

export function welcomeDue(last: unknown, now = Date.now()) {
  return typeof last !== 'number' || !Number.isFinite(last) || last > now || now - last >= welcomeInterval;
}
