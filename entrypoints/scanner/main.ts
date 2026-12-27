import { createRecognizer } from '@scoriiu/fenshot';
import { browser } from 'wxt/browser';
import { advance, type Position } from '../../lib/moves';
import { turnInfo, lessonFor, type Lesson, type Turn } from '../../lib/coach';
import { compare } from '../../lib/stockfish';
import { finalizeLesson, prepareSpeech, playSpeech } from '../../lib/narration';

const local = (file: string) => new URL('/vision/' + file, location.href).href;
const recognizer = createRecognizer({ modelUrl: local('tiles.onnx'), wasmPaths: local('') });
const sessions = new Map<number, AbortController>();
let playback = Promise.resolve();

function silence(tabId: number) {
  sessions.get(tabId)?.abort();
  sessions.delete(tabId);
}

interface Job {
  tabId: number;
  documentId: string;
  session: string;
  turn: Turn;
  speak: boolean;
  useRouter: boolean;
  role: Lesson['role'];
  useName: boolean;
}

// Final comments may arrive out of order. Publish in move order without
// making visual feedback wait for the audio download or playback.
let publishing = Promise.resolve();
const writing = [Promise.resolve(), Promise.resolve()];
const synthesis = [Promise.resolve(), Promise.resolve()];
let slot = 0;

function review(job: Job) {
  const { tabId, documentId, session, turn } = job;
  let controller = sessions.get(tabId);
  if (!controller) sessions.set(tabId, controller = new AbortController());
  const { signal } = controller;
  const id = crypto.randomUUID();
  const channel = slot++ % writing.length;
  const evaluation = compare(turn.before, turn.after, turn.lan, turn.terminal).catch(() => undefined);
  const final = Promise.all([evaluation, writing[channel]]).then(([scores]) => {
    const lesson = lessonFor(turn, scores, job.role);
    if (signal.aborted || !job.speak) return lesson;
    return finalizeLesson(lesson, signal, job.useRouter).catch(() => lesson);
  });
  writing[channel] = final.then(() => {}, () => {});

  publishing = publishing.then(async () => {
    const { role, side, title, grade, change, comment } = await final;
    if (signal.aborted) return;
    await browser.runtime.sendMessage({
      type: 'xc:coach', tabId, documentId, session, id,
      card: { role, side, title, grade, change, comment },
    });
  }).catch(() => {});

  if (!job.speak) return;
  const prepared = synthesis[channel]!.then(async () => {
    const lesson = await final;
    signal.throwIfAborted();
    return prepareSpeech(lesson, signal, job.useName);
  });
  synthesis[channel] = prepared.then(() => {}, () => {});
  playback = playback.then(async () => {
    if (!signal.aborted) await playSpeech(await prepared, signal);
  }).catch(error => {
    if (signal.aborted) return;
    const text = error instanceof Error && /^(ElevenLabs|Configure seu nome)/.test(error.message)
      ? error.message : 'Falha na narração. Confira a conexão e as permissões de voz.';
    void browser.runtime.sendMessage({ type: 'xc:audio-error', tabId, documentId, session, text }).catch(() => {});
  });
}

async function read(png: string, before?: Position) {
  const blob = await (await fetch(png)).blob();
  const image = await createImageBitmap(blob);
  try {
    const scan = await recognizer.recognize(image);
    if (!scan?.reliable || !scan.plausible) return { status: 'uncertain' };
    const result = advance(scan.placement, before);
    if (!result) return { status: 'uncertain' };
    return {
      status: result.reset ? 'reset' : 'ok', position: result.position,
      turn: result.move ? turnInfo(result.move) : undefined,
    };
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
  } else if (message.type === 'read' && message.png?.startsWith('data:image/png;base64,')) {
    void read(message.png, message.before).then(respond, () => respond({ status: 'failed' }));
    return true;
  }
});
