import { expect, test } from 'bun:test';
import { Chess } from 'chess.js';
import { gradeMove, lessonFor, scoreLabel, turnInfo } from '../lib/coach.ts';
import { parseScore } from '../lib/stockfish.ts';

test('UCI scores follow the side to move. The display always follows White.', () => {
  expect(parseScore('info depth 12 score cp 57 nodes 4500', true)).toEqual({ cp: 57 });
  expect(parseScore('info depth 12 score cp 57 nodes 4500', false)).toEqual({ cp: -57 });
  expect(parseScore('info score mate -3', false)).toEqual({ mate: 3 });
  expect(parseScore('info score cp 70 lowerbound', false)).toBeUndefined();
  expect(parseScore('info score cp -120 upperbound', true)).toBeUndefined();
  expect(scoreLabel({ cp: -140 })).toBe('−1,40');
  expect(scoreLabel({ mate: 3 })).toBe('+M3');
});

test('grade losses from the mover’s perspective regardless of board orientation', () => {
  for (const [loss, grade] of [[0,'Excelente'],[30,'Bom lance'],[65,'Imprecisão'],[130,'Erro'],[230,'Erro grave']]) {
    for (const white of [true,false]) {
      const sign = white ? 1 : -1;
      expect(gradeMove({before:{cp:10},after:{cp:10 - sign * loss},best:false},white)).toBe(grade);
    }
  }
  expect(gradeMove({before:{cp:10},after:{mate:-3}},true)).toBe('Erro grave');
  expect(gradeMove({before:{cp:10},after:{mate:-3}},false)).toBe('Excelente');
});

test('the coach identifies a concrete attack on a more valuable piece', () => {
  const game = new Chess();
  for (const move of ['e4','e5','Nf3','Nc6','Bc4','Bc5']) game.move(move);
  const first = turnInfo(game.move('d4'));
  expect(first.facts.join(' ')).toContain('bispo em c5');
  const second = lessonFor(turnInfo(game.move('a5')), {before:{cp:7},after:{cp:659},best:false});
  expect(second.grade).toBe('Erro grave');
  expect(second.comment).toContain('bispo em c5');
  expect(second.comment).toContain('peão em d4');
});

test('a terminal position needs no search for a nonexistent reply', () => {
  const game = new Chess();
  for (const move of ['f3','e5','g4']) game.move(move);
  const turn = turnInfo(game.move('Qh4#'));
  expect(turn.terminal).toEqual({mate:0});
  expect(lessonFor(turn).grade).toBe('Xeque-mate');
  expect(lessonFor(turnInfo(new Chess().move('e4'))).grade).toBe('Sem avaliação');
});

const pawnOffer = 'r3k2r/p4p2/3qp2p/3p4/6p1/4P1P1/PPP1P2P/R2Q1RK1 w kq - 0 20';

test('c4 is tactically protected by the relative pin to the queen', () => {
  for (const rights of ['kq', '-']) {
    const board = new Chess(pawnOffer.replace(' kq ', ' ' + rights + ' '));
    const turn = turnInfo(board.move('c4'));
    expect(board.isAttacked('c4', 'b')).toBe(true);
    expect(board.isAttacked('c4', 'w')).toBe(false);
    const review = lessonFor(turn, { before:{cp:420}, after:{cp:347}, best:false }, 'self');
    expect(review.grade).toBe('Bom lance');
    expect(review.change).toBe('+4,20 → +3,47');
    expect(review.comment).toContain('dama em d6');
    expect(review.facts.join(' ')).not.toMatch(/sem defesa|ganha material/);
    board.move('dxc4');
    expect(board.move('Qxd6').captured).toBe('q');
  }
});

test('do not claim a trap if the queen can be recaptured or another pawn can take safely', () => {
  for (const fen of [pawnOffer.replace('p4p2','pn3p2'), pawnOffer.replace('3p4','1p1p4')]) {
    const turn = turnInfo(new Chess(fen).move('c4'));
    expect(turn.tactic).toBeUndefined();
    expect(turn.facts.join(' ')).toContain('ganha material');
  }
});

test('an absolute pin makes the apparent pawn capture illegal', () => {
  const board = new Chess('4k3/8/8/4p3/8/8/3P4/4R1K1 w - - 0 1');
  const turn = turnInfo(board.move('d4'));
  expect(board.isAttacked('d4','b')).toBe(true);
  expect(board.moves()).not.toContain('exd4');
  expect(turn.facts.join(' ')).not.toMatch(/sem defesa|ganha material/);
});

test('decisive advantage adjustment is symmetric and does not excuse serious losses', () => {
  expect(gradeMove({ before:{cp:-420}, after:{cp:-347}, best:false },false)).toBe('Bom lance');
  expect(gradeMove({ before:{cp:45}, after:{cp:-28}, best:false },true)).toBe('Imprecisão');
  expect(gradeMove({ before:{cp:820}, after:{cp:347}, best:false },true)).toBe('Erro grave');
});

test('WDL is normalized for a black-to-move result and stabilizes shallow winning reads', async () => {
  const {parseOutcome} = await import('../lib/stockfish.ts');
  const before = parseOutcome('info score cp 435 wdl 1000 0 0 depth 18', true);
  const after = parseOutcome('info score cp -296 wdl 0 0 1000 depth 17', false);
  expect(before).toEqual({white:1000,black:0});
  expect(after).toEqual(before);
  const scores = { before:{cp:435}, after:{cp:296}, best:false, outcomeBefore:before, outcomeAfter:after };
  expect(gradeMove(scores,true)).toBe('Bom lance');
  expect(gradeMove({...scores,outcomeAfter:{white:940,black:0}},true)).toBe('Erro');
  expect(gradeMove({...scores,before:{cp:800}},true)).toBe('Erro grave');
  expect(parseOutcome('info wdl 1 2 3', false)).toBeUndefined();
});
