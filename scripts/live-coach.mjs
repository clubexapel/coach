// Explicit, billable integration check. Never bundled into XC.
import { Chess } from 'chess.js';
import { lessonFor, turnInfo } from '../lib/coach.ts';
import { coachMove } from '../lib/trainer.ts';
import { synthesize, wording, spokenLesson } from '../lib/narration.ts';

const { OPENROUTER_API_KEY: router, ELEVENLABS_API_KEY: eleven } = process.env;
if (!router || !eleven) throw new Error('Set both provider keys in .env');
const board = new Chess();
const turn = turnInfo(board.move('e4'));
const history = { thread: crypto.randomUUID(), line: ['e4'], recent: [] };
const lesson = coachMove(lessonFor(turn, undefined, 'self', history), turn);
const { signal } = new AbortController();
let provider = 'OpenRouter';
try {
  const start = performance.now();
  const comment = await wording(lesson, router, signal, 20000);
  const spoken = { ...lesson, comment };
  const elapsed = performance.now();
  console.log(provider, Math.round(elapsed - start), 'ms', spokenLesson('', spoken, true));
  provider = 'ElevenLabs';
  const audio = await synthesize(spoken, '', eleven, signal);
  if (!audio.type.startsWith('audio/') || audio.size < 1024) throw new Error();
  console.log(provider, Math.round(performance.now() - elapsed), 'ms', audio.type, audio.size, 'bytes');
} catch (error) {
  const reason = /^(?:ElevenLabs|OpenRouter) \(\d+\)|^Invalid coaching text/.exec(error.message)?.[0] ?? error.name;
  console.error(provider, reason);
  process.exitCode = 1;
}
