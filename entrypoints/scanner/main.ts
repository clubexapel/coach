import { createRecognizer, flipPlacement } from '@scoriiu/fenshot';
import { browser } from 'wxt/browser';
import { advance, type Position } from '../../lib/moves';
import { turnInfo, lessonFor, type Lesson, type Turn } from '../../lib/coach';
import { coachMove, coachPause } from '../../lib/trainer';
import { offeredCaptures } from '../../lib/lines';
import { compare, probeCaptures, prime, think, type Evaluation } from '../../lib/stockfish';
import { finalizeLesson, prepareSpeech, playSpeech } from '../../lib/narration';
import type { History } from '../../lib/games';

const local = (file: string) => new URL('/vision/' + file, location.href).href;
const recognizer = createRecognizer({ modelUrl: local('tiles.onnx'), wasmPaths: local('') });
interface Context {
  tabId: number;
  documentId: string;
  session: string;
  id: string;
  gameKey: string;
  history: History;
  useRouter: boolean;
}
interface Job extends Context {
  turn: Turn;
  role: Lesson['role'];
  useName: boolean;
}
interface Pause extends Context {
  fen: string;
  level: 0 | 1 | 2;
}
interface Session {
  thread: string;
  session: string;
  lifetime: AbortController;
  pending?: AbortController;
  speaking?: { move: string; comment: string };
  publishing: Promise<void>;
  sample?: { fen: string; evaluation: Evaluation };
}
const sessions = new Map<number, Session>();
let playback = Promise.resolve();

function silence(tabId: number) {
  sessions.get(tabId)?.lifetime.abort();
  sessions.delete(tabId);
}

function sessionFor({ tabId, session, history }: Context) {
  let state = sessions.get(tabId);
  if (state?.thread !== history.thread || state.session !== session) {
    silence(tabId);
    state = { session, thread: history.thread, lifetime: new AbortController(), publishing: Promise.resolve() };
    sessions.set(tabId, state);
  }
  return state;
}

function speak(job: Job | Pause, state: Session, lesson: (signal: AbortSignal) => Promise<Lesson | undefined>) {
  const { tabId, documentId, session, gameKey, history, id } = job;
  const hint = 'level' in job;
  const fen = hint ? job.fen : job.turn.after;
  state.pending?.abort();
  state.pending = new AbortController();
  const current = AbortSignal.any([state.lifetime.signal, state.pending.signal]);
  const valid = async () => {
    current.throwIfAborted();
    return await browser.runtime.sendMessage({ type: 'xc:current', tabId, documentId, session, fen, hint });
  };
  const prepare = async () => {
    const local = await lesson(current);
    if (!local || !await valid()) return;
    // An overlapping move may arrive before the previous sentence has
    // finished and been committed to the game's conversation.
    if (state.speaking && local.history) {
      const recent = [...local.history.recent];
      if (recent.at(-1)?.move === state.speaking.move) recent.pop();
      local.history = { ...local.history, recent: [...recent, state.speaking].slice(-4) };
    }
    const spoken = await finalizeLesson(local, current, job.useRouter);
    if (!await valid()) return;
    const audio = await prepareSpeech(spoken, current, !hint && job.useName);
    return { audio, comment: spoken.comment };
  };
  // Serialize playback only. A slow network response must never hold the queue.
  void prepare().then(clip => {
    if (!clip || current.aborted) return;
    const play = async () => {
      if (!await valid() || current.aborted) return;
      // New moves supersede queued work, never a sentence already on air.
      const lifetime = state.lifetime.signal;
      state.speaking = { move: history.line.at(-1) ?? '', comment: clip.comment };
      try {
        await playSpeech(clip.audio, lifetime);
      } finally {
        state.speaking = undefined;
      }
      if (!lifetime.aborted) {
        void browser.runtime.sendMessage({ type: 'xc:audio-status', tabId, documentId, session, text: '' }).catch(() => {});
        void browser.runtime.sendMessage({ type: 'xc:spoken', gameKey, thread: history.thread, id, hint,
          comment: clip.comment }).catch(() => {});
      }
    };
    const playing = playback.then(play);
    playback = playing.catch(() => {});
    return playing;
  }).catch(error => {
    if (current.aborted) return;
    const text = error instanceof Error && /^(ElevenLabs|Configure seu nome)/.test(error.message)
      ? error.message : 'Falha na voz. Confira a conexão e as permissões de áudio.';
    void browser.runtime.sendMessage({ type: 'xc:audio-status', tabId, documentId, session, text }).catch(() => {});
  });
}

function review(job: Job) {
  const { tabId, documentId, session, turn, id, gameKey, history } = job;
  const state = sessionFor(job);
  state.sample = undefined;
  const local = compare(turn.before, turn.after, turn.lan, turn.terminal, turn.capture, !!turn.tactic)
    .catch(() => undefined)
    .then(scores => ({ scores, lesson: lessonFor(turn, scores, job.role, history) }));

  // Publish exactly one immutable local verdict per confirmed move, in order.
  // The audio branch can be superseded without losing this card.
  state.publishing = state.publishing.then(async () => {
    const { lesson } = await local;
    if (state.lifetime.signal.aborted) return;
    const { role, side, title, grade, change, scores, comment, opening, engine } = lesson;
    await browser.runtime.sendMessage({
      type: 'xc:coach', tabId, documentId, session, id, gameKey, thread: history.thread,
      card: { role, side, title, grade, change, scores, comment, opening, engine },
    });
  }).catch(() => {});
  speak(job, state, async signal => {
    const { scores, lesson } = await local;
    signal.throwIfAborted();
    const captures = job.role === 'opponent' ? offeredCaptures(turn, scores) : [];
    const probe = captures.length ? await probeCaptures(turn.after, captures, signal).catch(() => undefined) : undefined;
    signal.throwIfAborted();
    return coachMove(lesson, turn, scores, probe);
  });
}

function reconsider(job: Pause) {
  const state = sessionFor(job);
  const { fen, level } = job;
  const search = think(fen).then(evaluation => {
    if (!evaluation || state.lifetime.signal.aborted) return;
    const prior = state.sample?.fen === fen ? state.sample.evaluation : undefined;
    state.sample = { fen, evaluation };
    if (level) return coachPause(fen, job.history, level, evaluation, prior);
  }).catch(() => undefined);
  if (level) speak(job, state, () => search);
}

function recognize(placement: string, before?: Position) {
  const result = advance(placement, before);
  if (!result) return { status: 'uncertain' };
  if (!before || result.reset) prime(result.position.fen);
  return {
    status: result.reset ? 'reset' : 'ok', position: result.position,
    turn: result.move ? turnInfo(result.move) : undefined,
  };
}

async function read(png: string, before?: Position) {
  const blob = await (await fetch(png)).blob();
  const image = await createImageBitmap(blob);
  try {
    const scan = await recognizer.recognize(image);
    if (!scan?.reliable || !scan.plausible) return { status: 'uncertain' };
    return recognize(scan.placement, before);
  } finally {
    image.close();
  }
}

browser.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== browser.runtime.id || sender.tab || message?.to !== 'xc-scanner') return;
  if (message.type === 'silence') {
    if (message.tabId == null) sessions.forEach((_, id) => silence(id));
    else silence(message.tabId);
    respond(true);
  } else if (message.type === 'think') {
    reconsider(message);
    respond(true);
  } else if (message.type === 'review') {
    review(message);
    respond(true);
  } else if (message.type === 'read' && message.placement) {
    // DOM squares are canonical even with Black on the bottom.
    respond(recognize(message.before?.flipped ? flipPlacement(message.placement) : message.placement, message.before));
  } else if (message.type === 'read' && message.png?.startsWith('data:image/png;base64,')) {
    void read(message.png, message.before).then(respond, () => respond({ status: 'failed' }));
    return true;
  }
});
