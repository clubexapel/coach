import { expect, test } from 'bun:test';
import { Chess } from 'chess.js';
import { lessonFor, turnInfo } from '../lib/coach.ts';
import { finalizeLesson, requestFor, speechRequest, spokenLesson, validComment, voiceFallback } from '../lib/narration.ts';

const lesson = lessonFor(turnInfo(new Chess().move('e4')), {before:{cp:20},after:{cp:15},best:true});
const signal = new AbortController().signal;
const roger = {id:'CwhRBWXzGAHq8TQ4Fs17',bitrate:192,dialogue:true};

test('GPT gets verified facts and scores. Only the speech provider gets the name.', () => {
  const prompt = requestFor(lesson);
  expect(prompt.model).toBe('openai/gpt-6.2-sol');
  expect(prompt.reasoning.effort).toBe('high');
  expect(prompt.service_tier).toBe('priority');
  expect(prompt.store).toBe(false);
  expect(JSON.stringify(prompt)).not.toContain('Dani');
  const info = JSON.parse(prompt.input.at(-1).content);
  expect(info.avaliacaoBrancas).toBe(lesson.change);
  expect(info.classificacao).toBe(lesson.grade);
  expect(info.fatos).toEqual(lesson.facts);
  const speech = speechRequest(lesson,'Dani');
  expect(speech.url).toContain('/text-to-dialogue?output_format=mp3_44100_192');
  expect(speech.body.model_id).toBe('eleven_v4');
  expect(speech.body.inputs[0].voice_id).toBe(roger.id);
  expect(speech.body.settings).toEqual({stability:0.5, similarity:0.75});
  expect(speech.body.language_code).toBe('pt');
  expect(speech.body.inputs[0].text).toStartWith('[playful] Dani, ');
});

test('reject invented moves and conflicting grades and retain local text without a router', async () => {
  for (const output of ['Jogue a dama em h5.', 'Foi um erro grave no centro.', null]) {
    expect(validComment(output,lesson)).toBe(false);
  }
  expect(await finalizeLesson(lesson,signal,false)).toBe(lesson);
});

test('compatible format and model preserve voice and remove tags only for the legacy endpoint', () => {
  const lower = voiceFallback(roger,'output_format_not_allowed');
  expect(lower.bitrate).toBe(128);
  expect(speechRequest(lesson,'',lower).body.inputs[0].text).toContain('[playful]');
  const old = voiceFallback(lower,'model_not_available');
  const request = speechRequest(lesson,'',old);
  expect(request.url).toContain('/text-to-speech/'+roger.id+'?output_format=mp3_44100_128');
  expect(request.body.text).not.toMatch(/[\[\]]/);
  expect(request.body.voice_settings).toEqual({stability:0.5, similarity_boost:0.75});
  expect(request.body.model_id).toBe('eleven_multilingual_v2');
  expect(voiceFallback(old,'model_not_available')).toBeUndefined();
});

test('do not switch voices on ambiguous errors', () => {
  expect(voiceFallback(roger,'unknown')).toBeUndefined();
  expect(voiceFallback(roger,'insufficient_quota')).toBeUndefined();
});

test('the only alternate voice is Roger from the voice library', () => {
  const alternative = voiceFallback(roger,'voice_not_found');
  expect(alternative.id).toBe('XAezqB2SuTKEhjCMe7Oy');
  expect(voiceFallback(alternative,'voice_not_found')).toBeUndefined();
});

test('the trainer can reliably identify its addressee', () => {
  const opponent = {...lesson,role:'opponent'};
  expect(JSON.parse(requestFor(opponent).input.at(-1).content).autor).toBe('adversário');
  expect(validComment('Você jogou no centro.',opponent)).toBe(false);
  expect(spokenLesson('Dani',lessonFor(turnInfo(new Chess().move('e4')),undefined,'self'))).toStartWith('Dani, você');
});

test('a verified tactical refutation goes directly to speech with expressive delivery', async () => {
  const board = new Chess('r3k2r/p4p2/3qp2p/3p4/6p1/4P1P1/PPP1P2P/R2Q1RK1 w kq - 0 1');
  const review = lessonFor(turnInfo(board.move('c4')), {before:{cp:420},after:{cp:347},best:false}, 'self');
  expect(await finalizeLesson(review,signal,true)).toBe(review);
  const text = spokenLesson('',review,true);
  expect(text).toStartWith('[playful] Você');
  expect(text).toContain('[whispering] Se o peão');
  expect(text).toContain('tomar, [excited] a dama em dê seis cai.');
});

test('Roger changes tone at the payoff, leaving the displayed lesson unchanged', () => {
  const mistake = { ...lesson, role:'opponent', grade:'Erro grave',
    announcement:'Eles jogaram a4.', comment:'Eles entregaram a dama.' };
  const before = structuredClone(mistake);
  expect(spokenLesson('',mistake,true)).toBe('[laughing] Eles jogaram á quatro e [excited] entregaram a dama.');
  expect(mistake).toEqual(before);
  expect(spokenLesson('',mistake)).not.toContain('[');
});

test('the learner gets a calm correction even for a major blunder', () => {
  const mistake = {...lesson, role:'self', grade:'Erro grave', announcement:'Você jogou a4.', comment:'Sua dama ficou sob ataque.'};
  const text = spokenLesson('Dani',mistake,true);
  expect(text).toContain('[softly] Sua dama');
  expect(text).not.toMatch(/laughing|chuckling|applause/);
});

test('only a player delivering mate gets the applause outro', () => {
  const board = new Chess();
  for (const san of ['f3','e5','g4']) board.move(san);
  const turn = turnInfo(board.move('Qh4#'));
  const win = spokenLesson('',lessonFor(turn,undefined,'self'),true);
  const loss = spokenLesson('',lessonFor(turn,undefined,'opponent'),true);
  expect(win).toEndWith('Xeque-mate! [applause]');
  expect(loss).not.toContain('[applause]');
  expect(loss).toStartWith('[softly]');
});

test('names and generated words cannot supply stage directions', () => {
  expect(validComment('[angry] Repita a jogada.',lesson)).toBe(false);
  expect(spokenLesson('[dog barking] Dani',lesson,true)).toStartWith('[playful] Dani, ');
});
