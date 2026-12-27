import { expect, test } from 'bun:test';
import { Chess } from 'chess.js';
import { lessonFor, turnInfo } from '../lib/coach.ts';
import { coachMove, coachPause } from '../lib/trainer.ts';
import { requestFor, validComment, spokenLesson, finalizeLesson } from '../lib/narration.ts';

const history = {thread:crypto.randomUUID(), recent:[], line:['d4','a5']};
const position = 'r1bqk1nr/1ppp1ppp/2n5/p1b1p3/2BPP3/5N2/PPP2PPP/RNBQK2R w KQkq - 0 5';
const winning = { best:'d4c5', score:{cp:720}, depth:21, outcome:{white:1000,black:0} };
const signal = new AbortController().signal;

test('a spoken principle is independent of the confirmed card and excludes private data', () => {
  const turn = turnInfo(new Chess().move('e4'));
  const local = lessonFor(turn, undefined, 'self', {...history,line:['e4']});
  const original = structuredClone(local);
  const trainer = coachMove(local,turn);
  expect(local).toEqual(original);
  expect(trainer.comment).not.toBe(local.comment);
  expect(trainer.guidance.ritmo).toBe('desenvolvimento');
  const prompt = requestFor(trainer);
  expect(prompt.session_id).toBe(history.thread);
  expect(JSON.stringify(prompt)).not.toContain(turn.after);
  expect(spokenLesson('Dani',trainer,true)).not.toContain('jogou peão');
});

test('the first hint invites calculation, the second names the verified move and checks recaptures', async () => {
  const hint = coachPause(position,history,1,winning);
  expect(hint.guidance.ritmo).toBe('iniciativa');
  expect(hint.guidance.opcao).toBeUndefined();
  expect(validComment('Como eles podem responder à captura?',hint)).toBe(true);
  expect(validComment('Que tal jogar o peão em c5?',hint)).toBe(false);
  expect(validComment('Se eles retomarem, quem fica melhor?',hint)).toBe(false);
  const plan = coachPause(position,history,2,winning,winning);
  expect(plan.comment).toContain('peão de d4 tomando o bispo em c5');
  expect(plan.comment).toContain('Não há recaptura');
  expect(await finalizeLesson(plan,signal,true)).toBe(plan);
  const speech = spokenLesson('',plan,true);
  expect(speech).toContain('cê cinco');
  expect(speech).toContain('[excited]');
  expect(speech).not.toContain('Eles jogaram');
});

test('a reply must be legal in the actual position', () => {
  expect(coachPause(position,history,2,{...winning,best:'d2d4'})).toBeUndefined();
  const board = new Chess();
  for(const san of ['f3','e5','g4','Qh4#']) board.move(san);
  expect(coachPause(board.fen(),history,1,winning)).toBeUndefined();
});

test('Black receives advice from Black’s perspective, including a useful retreat', () => {
  const board = new Chess();
  for(const san of ['e4','e5','Nf3','Nc6','Bb5']) board.move(san);
  const guide = coachPause(board.fen(),history,1,{...winning,best:'c6b8'});
  expect(guide.guidance.ritmo).toBe('defesa');
  expect(guide.comment).toContain('recuar');
  expect(guide.side).toBe('Brancas');
});

test('reserve a draw suggestion for a stable, level endgame', () => {
  const fen = '7k/8/7p/8/8/P7/8/K7 w - - 0 60';
  const equal = {best:'a1b1',score:{cp:2},outcome:{white:1,black:2},depth:24};
  expect(coachPause(fen,history,2,equal,equal).guidance.decisao).toBe('empate');
  expect(coachPause(fen,history,1,equal,equal).guidance.decisao).toBeUndefined();
  expect(coachPause(fen,history,2,equal,winning).guidance.decisao).toBeUndefined();
  expect(coachPause(new Chess().fen(),history,2,{...equal,best:'e2e4'},equal).guidance.decisao).toBeUndefined();
});

test('resignation needs severe material loss and sustained deep losing scores', () => {
  const fen = '7k/8/2q5/8/8/8/8/K7 w - - 0 60';
  const lost = {best:'a1b1',score:{cp:-1450},outcome:{white:0,black:1000},depth:22};
  expect(coachPause(fen,history,2,lost,lost).guidance.decisao).toBe('abandono');
  for(const prior of [undefined,winning,{...lost,depth:11},{...lost,outcome:{white:10,black:900}}]) {
    expect(coachPause(fen,history,2,lost,prior).guidance.decisao).toBeUndefined();
  }
  expect(coachPause(position,history,2,{...lost,best:'d4c5'},lost).guidance.decisao).toBeUndefined();
});

test('reject unsupported tactical, emotional and outcome claims', () => {
  const turn = turnInfo(new Chess().move('e4'));
  const lesson = coachMove(lessonFor(turn,undefined,'self'),turn);
  for(const text of ['Você pode abandonar agora.', 'Proponha um empate.', '[angry] Que lance horrível!',
    'Jogue dama em h5.', 'Você entregou uma peça.', 'Você já tem mate.']) {
    expect(validComment(text,lesson)).toBe(false);
  }
});

test('the longer pause explains a concrete continuation rather than asking a generic question', () => {
  const fen = new Chess().fen();
  const plan = coachPause(fen,history,2,{...winning,best:'e2e4',pv:['e2e4','e7e5','g1f3']});
  expect(plan.comment).toContain('peão em e4');
  expect(plan.comment).toContain('Se o peão deles for para e5, o cavalo vai para f3.');
});
