import { expect, test } from 'bun:test';
import { siteFor, welcomeDue } from '../lib/site.ts';

test('scope a grant to the exact scheme and host without page details', () => {
  expect(siteFor('https://Play.Example.org:8443/game?private=123#board')).toEqual({
    host: 'play.example.org',
    pattern: 'https://play.example.org/*',
  });
  expect(siteFor('http://localhost:3000/').pattern).toBe('http://localhost/*');
  expect(siteFor('https://münchen.example/').pattern).toBe('https://xn--mnchen-3ya.example/*');
});

test('exclude protected pages and wildcard hosts', () => {
  for (const url of [
    undefined, 'about:blank', 'data:text/html,hello', 'chrome://extensions/',
    'brave://settings/', 'file:///tmp/example', 'https://*.example.org/',
    'chrome-extension://example/popup.html', 'https://chromewebstore.google.com/',
    'https://chrome.google.com/webstore/item', '<all_urls>',
  ]) expect(siteFor(url)).toBeUndefined();
});

test('the welcome returns after seven full days, including at the exact boundary', () => {
  const last = Date.UTC(2026, 0, 1);
  const due = Date.UTC(2026, 0, 8);
  expect(welcomeDue(undefined, last)).toBe(true);
  expect(welcomeDue(last, last)).toBe(false);
  expect(welcomeDue(last, due - 1)).toBe(false);
  expect(welcomeDue(last, due)).toBe(true);
  expect(welcomeDue(last, due + 1)).toBe(true);
});
