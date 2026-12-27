import { afterEach, expect, mock, test } from 'bun:test';
import { Chess } from 'chess.js';
import { lessonFor, turnInfo } from '../lib/coach.ts';

let settings;
mock.module('../lib/settings.ts', () => ({ loadSettings: async () => settings }));
const { finalizeLesson, prepareSpeech, playSpeech, spokenLesson } = await import('../lib/narration.ts');

const originalFetch = globalThis.fetch;
const originalAudio = globalThis.Audio;
const lesson = lessonFor(turnInfo(new Chess().move('e4')), {before:{cp:20},after:{cp:15},best:true});
const comment = 'Esse avanço ocupa o centro.';
const signal = new AbortController().signal;
let count = 0;

afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.Audio = originalAudio;
});

function setup(modelOutput, errors = []) {
  const calls = [];
  const cards = [];
  settings = { displayName: 'Dani', openRouterApiKey: 'dummy-router', elevenLabsApiKey: 'test-' + count++ };
  globalThis.fetch = async (url, init) => {
    const body = init.body && JSON.parse(init.body);
    calls.push({ url, body });
    if (url.includes('openrouter.ai')) return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: modelOutput }] }] });
    if (url.includes('/text-to-')) return errors.shift() ?? new Response('fake-local-audio');
    throw new Error('Unexpected URL');
  };
  globalThis.Audio = class {
    async play() { expect(this.playbackRate).toBe(1.25); expect(this.preservesPitch).toBe(true); this.onended(); }
    pause() {}
  };
  const run = async (router = true) => {
    const final = await finalizeLesson(lesson, signal, router);
    cards.push(final);
    const clip = await prepareSpeech(final, signal, true);
    await playSpeech(clip, signal);
  };
  return { calls, run, cards };
}

test('GPT gets verified facts and scores. Only the speech provider gets the name.', async () => {
  const { calls, run, cards } = setup(comment);
  await run();
  const prompt = calls.find(c => c.url.includes('openrouter.ai')).body;
  expect(prompt.model).toBe('openai/gpt-6.2-sol');
  expect(prompt.reasoning.effort).toBe('high');
  expect(prompt.service_tier).toBe('priority');
  expect(prompt.store).toBe(false);
  expect(calls[0].url).toEndWith('/responses');
  expect(JSON.stringify(prompt)).not.toContain('Dani');
  const info = JSON.parse(prompt.input.at(-1).content);
  expect(info.avaliacaoBrancas).toBe(lesson.change);
  expect(info.classificacao).toBe(lesson.grade);
  expect(info.fatos).toEqual(lesson.facts);
  expect(cards[0].comment).toBe(comment);
  const speech = calls.find(c => c.url.includes('text-to-dialogue'));
  expect(speech.url).toContain('mp3_44100_192');
  expect(speech.body.model_id).toBe('eleven_v4');
  expect(speech.body.inputs[0].voice_id).toBe('CwhRBWXzGAHq8TQ4Fs17');
  expect(speech.body.settings).toEqual({stability:0.5, similarity:0.75});
  expect(calls).toHaveLength(2);
  expect(speech.body.language_code).toBe('pt');
  expect(speech.body.inputs[0].text).toBe('[playful] Dani, as brancas jogaram peão em é quatro. ' + comment);
});

test('retain local commentary on invented moves, conflicting grades, or no OpenRouter access', async () => {
  for (const output of ['Jogue a dama em h5.', 'Foi um erro grave no centro.', null]) {
    const { calls, run, cards } = setup(output);
    await run(!!output);
    expect(calls.some(c => c.url.includes('openrouter.ai'))).toBe(!!output);
    expect(calls.at(-1).body.inputs[0].text).toEndWith('A peça agora pressiona dê cinco no centro.');
    expect(cards).toEqual([lesson]);
  }
});

test('negotiate bitrate and compatible voice endpoint after explicit rejections', async () => {
  const {calls, run} = setup(comment, [
    new Response('output_format_not_allowed', {status:403}),
    new Response('model_not_available', {status:400}),
  ]);
  await run();
  expect(calls.at(-1).url).toContain('/text-to-speech/CwhRBWXzGAHq8TQ4Fs17?output_format=mp3_44100_128');
  expect(calls[1].body.inputs[0].text).toContain('[playful]');
  expect(calls[2].body.inputs[0].text).toBe(calls[1].body.inputs[0].text);
  expect(calls.at(-1).body.text).not.toMatch(/[\[\]]/);
  expect(calls.at(-1).body.voice_settings).toEqual({stability:0.5, similarity_boost:0.75});
  expect(calls.at(-1).body.model_id).toBe('eleven_multilingual_v2');
  expect(calls.at(-1).body.text).toEndWith(comment);
});

test('do not retry ambiguous provider errors', async () => {
  const {calls, run} = setup(comment, [new Response('model error', {status:503})]);
  await expect(run()).rejects.toThrow('ElevenLabs (503)');
  expect(calls.filter(c => c.url.includes('text-to-'))).toHaveLength(1);
});

test('missing name or TTS key makes no network calls', async () => {
  for (const key of ['displayName', 'elevenLabsApiKey']) {
    const {calls, run} = setup('');
    settings[key] = '';
    await expect(run()).rejects.toThrow('Configure');
    expect(calls).toHaveLength(0);
  }
});

test('personalize the move and reference the name only on request', () => {
  const game = new Chess();
  const white = lessonFor(turnInfo(game.move('e4')), undefined, 'self');
  const black = lessonFor(turnInfo(game.move('e5')), undefined, 'opponent');
  expect(spokenLesson('Dani', white)).toStartWith('Dani, você jogou peão');
  expect(spokenLesson('', white)).toStartWith('Você jogou peão');
  expect(spokenLesson('Dani', black)).toStartWith('Eles jogaram peão');
});

test('use the detected role when writing a single final card, without identifying the account', async () => {
  const { calls } = setup(comment);
  const final = await finalizeLesson({ ...lesson, role: 'opponent' }, signal, true);
  expect(final.comment).toBe(comment);
  expect(final.role).toBe('opponent');
  expect(JSON.parse(calls[0].body.input.at(-1).content).autor).toBe('adversário');
  expect(JSON.stringify(calls[0].body)).not.toContain('Dani');
});

test('a verified tactical refutation goes directly to speech without an AI rewrite', async () => {
  const { calls } = setup('Seu peão ficou pendurado e sem defesa.');
  const board = new Chess('r3k2r/p4p2/3qp2p/3p4/6p1/4P1P1/PPP1P2P/R2Q1RK1 w kq - 0 1');
  const review = lessonFor(turnInfo(board.move('c4')), {before:{cp:420},after:{cp:347},best:false}, 'self');
  const spoken = await finalizeLesson(review, signal, true);
  expect(spoken.comment).toContain('dama em d6');
  expect(calls).toHaveLength(0);
  expect(spokenLesson('',spoken)).toContain('dama em dê seis');
});

test('Roger changes tone at the payoff, leaving the displayed lesson unchanged', async () => {
  const { calls } = setup('');
  const mistake = { ...lesson, role: 'opponent', grade: 'Erro grave',
    announcement: 'Eles jogaram a4.', comment: 'Eles entregaram a dama.' };
  const before = structuredClone(mistake);
  await prepareSpeech(mistake, signal, false);
  expect(calls).toHaveLength(1);
  expect(calls[0].body.inputs[0].text).toBe('[laughing] Eles jogaram á quatro e [excited] entregaram a dama.');
  expect(mistake).toEqual(before);
  expect(spokenLesson('',mistake)).not.toContain('[');
});

test('the learner gets a calm correction even for a major blunder', async () => {
  const { calls } = setup('');
  const mistake = { ...lesson, role: 'self', grade: 'Erro grave',
    announcement: 'Você jogou a4.', comment: 'Sua dama ficou sob ataque.' };
  await prepareSpeech(mistake,signal,true);
  const text = calls[0].body.inputs[0].text;
  expect(text).toContain('[softly] Sua dama');
  expect(text).not.toMatch(/laughing|chuckling|applause/);
});

test('a tactical reveal changes delivery inside its explanation', async () => {
  const { calls } = setup('');
  const board = new Chess('r3k2r/p4p2/3qp2p/3p4/6p1/4P1P1/PPP1P2P/R2Q1RK1 w kq - 0 1');
  const review = lessonFor(turnInfo(board.move('c4')), {before:{cp:420},after:{cp:347},best:false}, 'self');
  await prepareSpeech(review,signal,false);
  const text = calls[0].body.inputs[0].text;
  expect(text).toStartWith('[playful] Você');
  expect(text).toContain('[whispering] Se o peão');
  expect(text).toContain('tomar, [excited] a dama em dê seis cai.');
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

test('names and generated words cannot supply their own stage directions', async () => {
  const {calls,run,cards} = setup('[angry] Repita a jogada.');
  settings.displayName = '[dog barking] Dani';
  await run();
  expect(cards[0].comment).toBe(lesson.comment);
  expect(calls.at(-1).body.inputs[0].text).toStartWith('[playful] Dani, ');
  expect(calls.at(-1).body.inputs[0].text).not.toMatch(/dog barking|angry/);
});

test('an unavailable premade Roger switches only to the matched Roger library voice', async () => {
  const {calls,run} = setup(comment,[new Response('voice_not_found',{status:404})]);
  await run(false);
  expect(calls.map(c=>c.body.inputs[0].voice_id)).toEqual(['CwhRBWXzGAHq8TQ4Fs17','XAezqB2SuTKEhjCMe7Oy']);
  expect(calls[0].body.inputs[0].text).toBe(calls[1].body.inputs[0].text);
  expect(calls[1].body.model_id).toBe('eleven_v4');
});
