import { expect, test } from 'bun:test';
import { Chess } from 'chess.js';
import { lessonFor, turnInfo } from '../lib/coach.ts';
import { coachMove } from '../lib/trainer.ts';
import { parseVariation } from '../lib/stockfish.ts';
import { analyzeLine, offeredCaptures, replay } from '../lib/lines.ts';
import { requestFor, spokenLesson, validComment } from '../lib/narration.ts';

const board = new Chess('4r1k1/3b1ppp/8/8/8/8/1B3PPP/R5K1 b - - 0 1');
const turn = turnInfo(board.move('Ba4'));
const scores = {before:{cp:-7},after:{cp:45},best:false,reply:'f2f3',continuation:['f2f3'],replyDepth:17};
const acceptance = {score:{mate:-1},depth:20,best:'a1a4',pv:['a1a4','e8e1']};
const card = lessonFor(turn,scores,'opponent');
const trained = coachMove(card,turn,scores,acceptance);

test('the apparently free bishop deflects the only back-rank defender', () => {
  expect(offeredCaptures(turn,scores)).toEqual(['a1a4']);
  expect(card.comment).toContain('mate em e1');
  expect(card.facts.join(' ')).not.toContain('ganha material');
  expect(replay(turn.after,acceptance.pv).map(m=>m.san)).toEqual(['Rxa4','Re1#']);
  const plan = trained.guidance.analise;
  expect(plan.tipo).toBe('armadilha');
  expect(plan.motivo).toContain('protege e1');
  expect(plan.motivo).toContain('fuga para o rei em f2');
  expect(plan.fala).toContain('Prefira peão em f3');
  expect(card.comment).not.toContain('f3');
  const prompt = requestFor(trained);
  expect(JSON.parse(prompt.input.at(-1).content).treino.analise.seAceitar[1]).toContain('mate');
  expect(JSON.stringify(prompt)).not.toContain(turn.after);
});

test('a different root, shallow evidence, or no meaningful loss cannot substantiate a trap', () => {
  for (const probe of [{...acceptance,depth:8},{...acceptance,pv:['a1a4','e8d1']},
      {...acceptance,score:{cp:40}}, {...acceptance,best:'h2h4'}]) {
    expect(analyzeLine(card,turn,scores,probe)?.tipo).not.toBe('armadilha');
  }
  expect(offeredCaptures(turn,{...scores,reply:'a1a4'})).toEqual([]);
  expect(analyzeLine({...card,role:'neutral'},turn,scores,acceptance)).toBeUndefined();
});

test('the learner can be Black and face a mirrored bishop trap', () => {
  const move = turnInfo(new Chess('r5k1/1b3ppp/8/8/8/8/3B1PPP/4R1K1 w - - 0 1').move('Ba5'));
  const result = {...scores,reply:'h7h6',continuation:['h7h6']};
  const plan = analyzeLine(lessonFor(move,result,'opponent'),move,result,
    {...acceptance,score:{mate:1},best:'a8a5',pv:['a8a5','e1e8']});
  expect(plan.tipo).toBe('armadilha');
  expect(plan.fala).toContain('mate em e8');
});

test('engine lines are bounded, replayed and truncated at the first illegal move', () => {
  const pv = parseVariation('info depth 20 score cp 97 pv e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4');
  expect(pv).toHaveLength(6);
  expect(parseVariation('info score cp 18 pv c2c4 invalid')).toEqual([]);
  expect(replay(new Chess().fen(),['e2e4','e2e3','e7e5'])).toHaveLength(1);
  expect(replay(new Chess().fen(),pv)).toHaveLength(6);
});

test('the voice retains the consequence and rejects invented squares or inverted tactics', () => {
  expect(validComment('Se sua torre tomar em a4, a torre preta dá mate em e1. Jogue f3 para liberar f2.',trained)).toBe(true);
  for(const bad of ['Pense na segurança do seu rei.', 'Se tomar em a4 há mate em e1. Jogue f3 para liberar a6.',
    'Se tomar a4, há mate em e1. Leve a dama para f3.',
    'Tome em a4 e evite o mate em e1. Depois jogue f3.']) expect(validComment(bad,trained)).toBe(false);
  const voice = spokenLesson('',trained,true);
  expect(voice).toMatch(/\[whispering\].*\[menacing\].*\[excited\]/);
  expect(spokenLesson('',trained,false)).not.toContain('[');
  expect(card.comment).not.toContain('[');
});
