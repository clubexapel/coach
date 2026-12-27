import { flipPlacement, placementToFen, resolveOrientation } from '@scoriiu/fenshot';
import { Chess, validateFen, type Move } from 'chess.js';

export type Position = { fen: string; flipped: boolean; initial: boolean };
export type Reading = { position: Position; move?: Move; reset?: boolean };

function baseline(raw: string): Position | undefined {
  const { placement, orientation } = resolveOrientation(raw);
  const fen = placementToFen(placement, 'w');
  if (!validateFen(fen).ok) return;
  return { fen, flipped: orientation === 'black', initial: true };
}

// Pixels do not encode the side to move. Try both on the first transition,
// then preserve the engine's turn, castling rights and en passant history.
export function advance(raw: string, before?: Position): Reading | undefined {
  if (!before) {
    const position = baseline(raw);
    return position && { position };
  }
  const board = before.fen.split(' ')[0];
  const next = before.flipped ? flipPlacement(raw) : raw;
  if (board === next) return { position: before };
  if (board === flipPlacement(next)) return { position: { ...before, flipped: !before.flipped } };

  const candidates = before.initial ? [before.fen, before.fen.replace(' w ', ' b ')] : [before.fen];
  for (const fen of candidates) {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    const move = legal.find(m => m.after.startsWith(next + ' '));
    if (move) return { move, position: { fen: move.after, flipped: before.flipped, initial: false } };
  }

  // A jump, undo, new game or lost frame is not a move we can announce.
  const position = baseline(raw);
  return position && { position, reset: true };
}
