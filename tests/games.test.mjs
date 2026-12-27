import { test, expect } from 'bun:test';
import { Chess } from 'chess.js';
import book from '../public/openings/eco.json';
import { gameKey, gameRoute } from '../lib/game-id.ts';
import { record, verifiedLine } from '../lib/games.ts';
import { lookupOpening } from '../lib/openings.ts';
import { turnInfo, lessonFor } from '../lib/coach.ts';
import { requestFor, spokenLesson } from '../lib/narration.ts';

function simulate(line) {
  const chess = new Chess();
  let game = { thread: crypto.randomUUID(), moves: [], cards: [], updated: 0 };
  let result;
  for (const san of line) {
    const turn = turnInfo(chess.move(san));
    const position = {fen: turn.after, flipped: false, initial: false};
    const recognized = record(game,position,turn,lookupOpening(book,turn.after));
    game = recognized.game;
    result = { game, turn, history: recognized.context, position };
  }
  return result;
}

test('ignore perspective, private seat tokens and tracking parameters; isolate game IDs',async()=>{
  const first = 'https://lichess.org/game/abcd1234xyzw/black#4';
  expect(gameRoute(first)).toBe(gameRoute('https://lichess.org/abcd1234/white?utm_campaign=abc'));
  const key = await gameKey('https://lichess.org/*',first);
  expect(key).not.toContain('abcd1234');
  expect(key).not.toContain('xyzw');
  expect(key).not.toEqual(await gameKey('https://lichess.org/*','https://lichess.org/game/AbCd0000'));
  expect(gameRoute('https://example.com/game?gameId=one')).not.toBe(gameRoute('https://example.com/game?gameId=two'));
});

test('an exchange is assessed with legal recaptures and the previous ply',()=>{
  const spanish=['e4','e5','Nf3','Nc6','Bb5','a6','Bxc6'];
  const first=simulate(spanish);
  expect(first.turn.facts).toContain('Troca de material equivalente.');
  expect(first.turn.facts.join(' ')).not.toContain('sem defesa');
  expect(first.history.opening.short).toBe('Abertura Espanhola');
  const second=simulate([...spanish,'dxc6']);
  const lesson=lessonFor(second.turn,{before:{cp:5},after:{cp:3},best:true},'opponent',second.history);
  expect(second.history.recapture).toBe(true);
  expect(lesson.announcement).toBe('Eles retomaram em c6.');
  expect(lesson.comment).toBe('Troca de cavalo por bispo.');
  expect(lesson.grade).toBe('Excelente');
});

test('legal queen trade does not label the queen as hanging',()=>{
  const {turn}=simulate(['e4','d6','d4','e5','dxe5','dxe5','Qxd8+']);
  expect(turn.facts).toContain('Troca de material equivalente.');
  expect(turn.facts.join(' ')).not.toContain('sem defesa');
});

test('the opening follows the board and the thread carries prior moves and commentary only',()=>{
  const {game,turn,history}=simulate(['d4','d5','c4']);
  expect(history.opening.short).toBe('Gambito da Dama');
  expect(history.newOpening).toBe(true);
  const prior = 'As pretas também disputam o centro.';
  history.recent=[{move:'d5',comment:prior}];
  const lesson=lessonFor(turn,{before:{cp:10},after:{cp:12},best:true},'self',history);
  const req=requestFor(lesson);
  expect(req.session_id).toBe(game.thread);
  expect(req.input[1].content).toBe(prior);
  expect(JSON.parse(req.input.at(-1).content).partida).toBe('d4 d5 c4');
  expect(JSON.stringify(req)).not.toContain(turn.before);
  expect(spokenLesson('',lesson)).toStartWith('Você respondeu com peão em cê quatro.');
  expect(lookupOpening(book, simulate(['e4','c5']).turn.after).short).toBe('Defesa Siciliana');
});

test('new game in the same URL creates a fresh thread and clears old cards',()=>{
  const {game}=simulate(['e4','e5']);
  const before=game.thread;
  game.cards.push({id:'old'});
  const {game:next}=record(game,{fen:new Chess().fen(),initial:true,flipped:false});
  expect(next.thread).not.toBe(before);
  expect(next.moves).toHaveLength(0);
  expect(next.cards).toHaveLength(0);
});

test('only recover mid-game history if the legal line matches the selected board',()=>{
  const line=['e4','e5','Nf3','Nc6','Bc4','Bc5'];
  const {turn}=simulate(line);
  expect(verifiedLine(line,turn.after).map(m=>m.san)).toEqual(line);
  expect(verifiedLine(['e4','c5'],turn.after)).toEqual([]);
  expect(verifiedLine(['e4','injected text'],turn.after)).toEqual([]);
});
