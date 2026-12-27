import { expect, test } from 'bun:test';
import { Chess } from 'chess.js';
import { flipPlacement } from '@scoriiu/fenshot';
import { turnInfo, lessonFor } from '../lib/coach.ts';
import { advance } from '../lib/moves.ts';

const board = game => game.fen().split(' ')[0];

test('baseline, duplicate frames and board flips are silent', () => {
  const game = new Chess();
  const first = advance(board(game));
  expect(first.move).toBeUndefined();
  expect(advance(board(game), first.position).move).toBeUndefined();
  const rotated = advance(flipPlacement(board(game)), first.position);
  expect(rotated.move).toBeUndefined();
  game.move('e4');
  expect(advance(flipPlacement(board(game)), rotated.position).move.san).toBe('e4');
});

test('recognize a game first seen with black to move and ignore jumps', () => {
  const game = new Chess();
  game.move('e4');
  const first = advance(board(game));
  game.move('c5');
  const next = advance(board(game), first.position);
  expect(next.move.san).toBe('c5');
  game.move('Nf3');
  game.move('d6');
  expect(advance(board(game), next.position).reset).toBe(true);
});

for (const [moves, word] of [
  [['e4','a6','e5','d5','exd6'], 'en passant'],
  [['e4','e5','Nf3','Nc6','Bc4','Nf6','O-O'], 'roque pequeno'],
  [['f3','e5','g4','Qh4#'], 'Xeque-mate'],
]) test('recognize ' + word, () => {
  const game = new Chess();
  let reading = advance(board(game));
  for (const san of moves) {
    game.move(san);
    reading = advance(board(game), reading.position);
    expect(reading.move.san).toBe(san);
    expect(reading.position.fen).toBe(game.fen());
  }
  const info = turnInfo(reading.move);
  expect((info.announcement + ' ' + lessonFor(info).grade).toLowerCase()).toContain(word.toLowerCase());
});

test('announces promotion', () => {
  const game = new Chess('8/1P6/5k2/8/8/8/6K1/8 w - - 0 1');
  const first = advance(board(game));
  game.move('b8=Q');
  expect(turnInfo(advance(board(game), first.position).move).announcement).toContain('promoção a dama');
});
