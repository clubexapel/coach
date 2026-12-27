// Only used locally. Strip fragments, orientation, tracking parameters and
// the private four-character player token in a Lichess round URL.
export function gameRoute(raw: string): string {
  const url = new URL(raw);
  const path = url.pathname.replace(/\/+$/, '');
  if (url.hostname === 'lichess.org' || url.hostname.endsWith('.lichess.org')) {
    const match = /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black|analysis|w|b))*$/.exec(path);
    if (match) return 'round/' + match[1];
  }
  const chess = /\/(?:game|analysis\/game)\/(?:live|daily)\/(\d+)/.exec(path);
  if (chess) return 'game/' + chess[1];
  for (const key of ['gameId', 'game_id', 'game', 'id']) {
    const id = url.searchParams.get(key);
    if (id && /^[a-zA-Z0-9_-]{1,96}$/.test(id)) return path + '?' + key + '=' + id;
  }
  return path.replace(/\/(?:white|black)$/, '') || '/';
}

export async function gameKey(pattern: string, raw: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(gameRoute(raw)));
  return 'game:' + pattern + ':' + [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2,'0')).join('');
}
