import type { Side, Perspective } from './player';
import type { Score } from './stockfish';

// Keep engine data and historical cards canonical. Only the view changes sides.
export function scoreLabel(score: Score, side: Side = 'white') {
  const sign = side === 'white' ? 1 : -1;
  if ('mate' in score) return score.mate === 0 ? 'Mate' : (score.mate * sign > 0 ? '+M' : '−M') + Math.abs(score.mate);
  const cp = score.cp * sign;
  return (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(2).replace('.', ',');
}

type ScoredMove = {
  side: 'Brancas' | 'Pretas';
  role: Perspective;
  change: string;
  scores?: { before: Score; after: Score };
};

export function scoreView(card: ScoredMove, current?: Side) {
  const mover = card.side === 'Brancas' ? 'white' : 'black';
  const viewer = current ?? (card.role === 'neutral' ? undefined : card.role === 'self' ? mover
    : mover === 'white' ? 'black' : 'white');
  const label = viewer === 'black' ? 'Pretas' : 'Brancas';
  const author = !viewer ? card.side : viewer === mover ? 'Você' : 'Eles';
  // Older saved cards only have the formatted White comparison.
  const after = card.scores?.after;
  let score: string;
  if (after) {
    score = 'mate' in after && after.mate === 0
      ? (mover === (viewer ?? 'white') ? '+Mate' : '−Mate')
      : scoreLabel(after, viewer);
  } else {
    const last = card.change.split('→').at(-1)!.trim();
    score = viewer === 'black' ? last.replace(/^[+−-]/, sign => sign === '+' ? '−' : '+') : last;
  }
  return { label, author, score };
}
