export type Side = 'white' | 'black';
export type Perspective = 'self' | 'opponent' | 'neutral';

export function parseSide(value?: string | null): Side | undefined {
  switch (value?.toLowerCase().trim()) {
    case 'white': case 'w': case 'brancas': return 'white';
    case 'black': case 'b': case 'pretas': return 'black';
  }
}

export function perspective(side: Side | undefined, mover: Side): Perspective {
  return !side ? 'neutral' : side === mover ? 'self' : 'opponent';
}

function markedSide(node?: Element | null) {
  return parseSide(node?.getAttribute('data-color')) ??
    parseSide(node?.getAttribute('data-player-color')) ??
    parseSide(node?.className?.toString().match(/(?:^|\s)(?:rclock-|clock-)?(white|black)(?:\s|$)/)?.[1]);
}

// Orientation alone identifies the bottom of the board, not the player.
// Resolve a seat only when the site also identifies it as the user's.
export function siteSide(board: Element, flipped?: boolean): Side | undefined {
  const root = board.closest('.round__app, [data-game-id], .board-layout, main') ?? document;
  const tag = board.closest('[data-my-color], [data-player-color], [data-user-color]');
  const explicit = parseSide(tag?.getAttribute('data-my-color')) ??
    parseSide(tag?.getAttribute('data-player-color')) ?? parseSide(tag?.getAttribute('data-user-color'));
  if (explicit) return explicit;
  const self = root.querySelector('[data-is-self="true"], [data-is-me="true"], [data-player="self"]');
  const direct = markedSide(self);
  if (direct) return direct;

  // Match Lichess player links locally. No account name leaves the tab.
  const account = document.body.dataset.user ?? document.querySelector('#user_tag')?.textContent?.trim();
  for (const seat of ['bottom', 'top']) {
    const user = root.querySelector(`.ruser-${seat}, #player-${seat}, .player-${seat}`);
    if (!user) continue;
    const profile = user.querySelector('a[href*="/@/"]')?.getAttribute('href')?.split('/@/')[1]?.split(/[/?#]/)[0];
    if (!(self && user.contains(self)) && !(account && profile?.toLowerCase() === account.toLowerCase())) continue;

    const color = markedSide(user) ?? markedSide(root.querySelector(`.rclock-${seat}`)) ??
      markedSide(user.querySelector('.clock-white, .clock-black, [data-color]'));
    if (color) return color;
    const orientation = board.closest('.orientation-white, .orientation-black, [data-orientation]');
    const bottom = parseSide(orientation?.getAttribute('data-orientation')) ??
      (orientation?.classList.contains('orientation-black') ? 'black'
        : orientation?.classList.contains('orientation-white') ? 'white'
        : flipped === undefined ? undefined : flipped ? 'black' : 'white');
    if (bottom) return seat === 'bottom' ? bottom : bottom === 'white' ? 'black' : 'white';
  }
}

export function squareAt(x: number, y: number, flipped: boolean) {
  if (!(x >= 0 && x < 1 && y >= 0 && y < 1)) return;
  const col = Math.floor(x * 8);
  const row = Math.floor(y * 8);
  return 'abcdefgh'[flipped ? 7 - col : col]! + (flipped ? row + 1 : 8 - row);
}

// Only confirmed moves can turn a board gesture into evidence. Clicking
// around, selecting a piece and watching a replay are insufficient.
export class PlayerTracker {
  manual?: Side;
  private inferred?: Side;
  private both = false;
  private clicks: { square: string; at: number }[] = [];
  private named = false;

  touch(square: string | undefined, time: number) {
    if (!square) return;
    if (this.clicks.at(-1)?.square !== square) {
      this.clicks.push({ square, at: time });
      this.clicks = this.clicks.slice(-2);
    }
  }

  resetPosition() {
    // A scan gap or undo can require a new baseline. Neither starts a
    // new coaching session or warrants greeting the player again.
    this.inferred = undefined;
    this.both = false;
    this.clicks = [];
  }

  current(site?: Side) {
    return this.manual ?? site ?? (this.both ? undefined : this.inferred);
  }

  confirm(mover: Side, move: string, site: Side | undefined, speak: boolean, time: number) {
    const [start, end] = this.clicks;
    if (start && end && time - end.at < 8000 && time - start.at < 30000 &&
        start.square + end.square === move.slice(0, 4)) {
      if (this.inferred && this.inferred !== mover) this.both = true;
      this.inferred = mover;
    }
    this.clicks = [];
    const role = perspective(this.current(site), mover);
    const useName = speak && !this.named && role !== 'opponent';
    if (useName) this.named = true;
    return { role, useName };
  }
}
