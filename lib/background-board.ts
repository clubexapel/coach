// captureVisibleTab cannot capture an inactive tab. In the background,
// use only the selected element. Never switch tabs or capture another site.
const types: Record<string,string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };

export function backgroundFrame(board: Element): { placement?: string; png?: string } | undefined {
  const root = board.shadowRoot ?? board;
  const pieces = root.querySelectorAll('piece, .piece, [data-piece][data-square]');
  const rect = board.getBoundingClientRect();
  if (!pieces.length) {
    const canvas = board instanceof HTMLCanvasElement ? board : root.querySelector('canvas');
    if (!canvas?.width || !canvas.height || canvas.width > 4096 || canvas.height > 4096) return;
    try {
      const crop = document.createElement('canvas');
      crop.width = crop.height = Math.min(960, canvas.width);
      crop.getContext('2d')!.drawImage(canvas, 0, 0, crop.width, crop.height);
      const png = crop.toDataURL('image/png');
      if (png.length < 6000000) return { png };
    } catch { /* Cross-origin canvases require a visible tab. */ }
    return;
  }
  const squares = Array<string>(64).fill('1');
  for (const piece of pieces) {
    if (piece.matches('.ghost, .fading')) continue;
    if (piece.matches('.dragging, .anim, .animating')) return;
    const classes = [...piece.classList];
    const code = piece.getAttribute('data-piece') ?? classes.find(t => /^[wb][pnbrqk]$/.test(t));
    let kind = code && /^[wb][pnbrqk]$/.test(code) ? code[1] : types[classes.find(t => t in types) ?? ''];
    const color = code?.[0] ?? (classes.includes('white') ? 'w' : classes.includes('black') ? 'b' : '');
    if (!kind || !color) return;
    if (color === 'w') kind = kind.toUpperCase();
    const key = piece.getAttribute('data-square') ?? classes.find(t=> /^square-[1-8][1-8]$/.test(t))?.slice(-2);
    let file: number;
    let rank: number;
    if (key && /^[a-h1-8][1-8]$/.test(key)) {
      file = 'abcdefgh'.includes(key[0]!) ? 'abcdefgh'.indexOf(key[0]!) : Number(key[0])-1;
      rank = 8 - Number(key[1]);
    } else {
      if (!rect.width || !rect.height) return;
      const r = piece.getBoundingClientRect();
      if (!r.width || !r.height) return;
      file = Math.floor(8 * (r.left + r.width/2 - rect.left) / rect.width);
      rank = Math.floor(8 * (r.top + r.height/2 - rect.top) / rect.height);
      if (board.closest('.orientation-black, .flipped, [data-orientation="black"]')) {
        file = 7 - file;
        rank = 7 - rank;
      }
    }
    const index = rank*8 + file;
    if (file < 0 || file > 7 || rank < 0 || rank > 7 || squares[index] !== '1') return;
    squares[index] = kind;
  }
  const placement = squares.join('').match(/.{8}/g)!.join('/').replace(/1+/g, m => String(m.length));
  if ((placement.match(/k/g) ?? []).length !== 1 || (placement.match(/K/g) ?? []).length !== 1) return;
  return { placement };
}

// Read only bounded chess notation from a move list next to this board.
// The worker replays it and rejects it unless the resulting board matches.
export function visibleMoves(board: Element) {
  const scope = board.closest('.round__app, .board-layout, [data-game-id], main') ?? document;
  const nodes = scope.querySelectorAll('dv2x aux8, .moves move, .move-list [data-san], .move-list .node, wc-move-list .node, [data-ply][data-san]');
  const line: string[] = [];
  for (const node of nodes) {
    const token = (node.getAttribute('data-san') ?? node.textContent ?? '').trim().replace(/[?!]+$/,'');
    if (!/^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?$/.test(token)) break;
    line.push(token);
    if (line.length >= 400) break;
  }
  return line;
}
