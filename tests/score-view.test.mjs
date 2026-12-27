import { expect, test } from 'bun:test';
import { scoreView } from '../lib/score-view.ts';

const card = { side: 'Pretas', role: 'self', change: '−8,43 → −8,37',
  scores: { before: {cp:-843}, after:{cp:-837} } };

test('the card shows only the evaluation after the move, from the learner’s side', () => {
  expect(scoreView(card)).toEqual({label:'Pretas',author:'Você',score:'+8,37'});
  expect(scoreView({...card,role:'opponent',side:'Brancas'})).toEqual({
    label:'Pretas',author:'Eles',score:'+8,37'});
  expect(scoreView(card,'white')).toEqual({label:'Brancas',author:'Eles',score:'−8,37'});
  expect(scoreView({...card,role:'neutral'})).toEqual({label:'Brancas',author:'Pretas',score:'−8,37'});
});

test('each saved move has an independent score, even across a change of sign', () => {
  const history = [-508, -821, -837, 42].map(cp => ({...card,scores:{before:{cp:0},after:{cp}}}));
  expect(history.map(item => scoreView(item).score)).toEqual(['+5,08','+8,21','+8,37','−0,42']);
});

test('forced mates, checkmate and level positions use a single value', () => {
  const view = (after,side='black') => scoreView({...card,scores:{before:{cp:15},after}},side).score;
  expect(view({mate:-3})).toBe('+M3');
  expect(view({mate:5})).toBe('−M5');
  expect(view({mate:0})).toBe('+Mate');
  expect(view({mate:0},'white')).toBe('−Mate');
  expect(view({cp:0})).toBe('0,00');
});

test('older saved comparisons display only their final value without mutating history', () => {
  const old = {...card,scores:undefined,change:'+M2 → −2,13'};
  expect(scoreView(old).score).toBe('+2,13');
  expect(scoreView(old,'white').score).toBe('−2,13');
  expect(scoreView({...old,change:'0,00 → +M3'}).score).toBe('−M3');
  expect(scoreView({...old,change:''}).score).toBe('');
});
