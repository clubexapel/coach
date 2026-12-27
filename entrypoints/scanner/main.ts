import { createRecognizer, flipPlacement } from '@scoriiu/fenshot';
import { browser } from 'wxt/browser';
import { advance, type Position } from '../../lib/moves';
import { turnInfo, lessonFor, type Lesson, type Turn } from '../../lib/coach';
import { compare, prime } from '../../lib/stockfish';
import { finalizeLesson, prepareSpeech, playSpeech } from '../../lib/narration';
import type { History } from '../../lib/games';

const local = (file: string) => new URL('/vision/' + file, location.href).href;
const recognizer = createRecognizer({ modelUrl: local('tiles.onnx'), wasmPaths: local('') });
interface Job {
  tabId: number;
  documentId: string;
  session: string;
  id: string;
  gameKey: string;
  history: History;
  turn: Turn;
  speak: boolean;
  useRouter: boolean;
  role: Lesson['role'];
  useName: boolean;
}
interface Session {
  thread: string;
  lifetime: AbortController;
  pending?: AbortController;
  publishing: Promise<void>;
}
const sessions = new Map<number, Session>();
let playback = Promise.resolve();

function silence(tabId: number) {
  sessions.get(tabId)?.lifetime.abort();
  sessions.delete(tabId);
}

function review(job: Job) {
  const { tabId, documentId, session, turn, id, gameKey, history } = job;
  let state = sessions.get(tabId);
  if (state?.thread !== history.thread) {
    silence(tabId);
    state = { thread: history.thread, lifetime: new AbortController(), publishing: Promise.resolve() };
    sessions.set(tabId, state);
  }

  // Keep every score/card. Don't let an old, still-unsynthesized line queue
  // behind the position now on the board. A clip already playing can finish.
  state.pending?.abort();
  state.pending = new AbortController();
  const { signal } = state.lifetime;
  const current = AbortSignal.any([signal, state.pending.signal]);
  // Only local analysis gates a card. A slow provider must never delay
  // or replace a verdict the player is already reading.
  const localReview = compare(turn.before, turn.after, turn.lan, turn.terminal, turn.capture, !!turn.tactic)
    .catch(() => undefined)
    .then(scores => lessonFor(turn, scores, job.role, history));

  state.publishing = state.publishing.then(async () => {
    const { role, side, title, grade, change, comment, opening, engine } = await localReview;
    if (signal.aborted) return;
    await browser.runtime.sendMessage({
      type: 'xc:coach', tabId, documentId, session, id, gameKey, thread: history.thread,
      card: { role, side, title, grade, change, comment, opening, engine },
    });
  }).catch(() => {});

  if (!job.speak) return;
  const prepared = localReview.then(async local => {
    current.throwIfAborted();
    const spoken = await finalizeLesson(local, current, job.useRouter).catch(() => local);
    current.throwIfAborted();
    const audio = await prepareSpeech(spoken, current, job.useName);
    return { audio, comment: spoken.comment };
  });
  // Attach a rejection handler immediately, even while another clip plays.
  void prepared.catch(() => {});
  playback = playback.then(async () => {
    const { audio, comment } = await prepared;
    if (current.aborted) return;
    await playSpeech(audio, signal);
    if (!signal.aborted) {
      void browser.runtime.sendMessage({ type: 'xc:spoken', gameKey, thread: history.thread, id, comment }).catch(() => {});
    }
  }).catch(error => {
    if (current.aborted) return;
    const text = error instanceof Error && /^(ElevenLabs|Configure seu nome)/.test(error.message)
      ? error.message : 'Falha na narração. Confira a conexão e as permissões de voz.';
    void browser.runtime.sendMessage({ type: 'xc:audio-error', tabId, documentId, session, text }).catch(() => {});
  });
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
