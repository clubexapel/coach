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
