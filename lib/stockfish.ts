// All public scores use White's perspective, including Black's moves.
export type Score = { cp: number } | { mate: number };
interface Outcome { white: number; black: number }
export type Evaluation = { pv?: string[]; score: Score; best: string; depth: number; outcome?: Outcome };
export interface Comparison {
  before: Score;
  after: Score;
  best: boolean;
  reply?: string;
  continuation?: string[];
  alternative?: string[];
  replyDepth?: number;
  outcomeBefore?: Outcome;
  outcomeAfter?: Outcome;
  engine?: string;
  depth?: number;
}

export function parseVariation(line: string) {
  const moves = line.split(' pv ')[1]?.trim().split(/\s+/).slice(0, 6) ?? [];
  return moves.every(m => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) ? moves : [];
}

export function parseScore(line: string, whiteToMove: boolean): Score | undefined {
  if (/\b(?:lowerbound|upperbound)\b/.test(line)) return;
  const match = /\bscore (cp|mate) (-?\d+)\b/.exec(line);
  if (!match) return;
  const n = Number(match[2]) * (whiteToMove ? 1 : -1);
  return match[1] === 'cp' ? { cp: n } : { mate: n };
}

// Stockfish reports W/D/L per thousand for the side to move.
export function parseOutcome(line: string, whiteToMove: boolean): Outcome | undefined {
  const match = /\bwdl (\d+) (\d+) (\d+)\b/.exec(line);
  if (!match) return;
  const [wins, draws, losses] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (wins + draws + losses !== 1000) return;
  return whiteToMove ? { white: wins, black: losses } : { white: losses, black: wins };
}

let engine: Worker | undefined;
let last: { fen: string; value: Evaluation } | undefined;
let queue = Promise.resolve();
let lite = false;
let threads = 1;
let generation = 0;
let interrupt: (() => void) | undefined;
const liveMs = 260;
const idleMs = 1200;
const verifyMs = 320;

function wait(worker: Worker, send: string[], read: (line: string) => boolean, limit: number) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => finish(false), limit);
    function finish(ok: boolean) {
      clearTimeout(timer);
      worker.onmessage = worker.onerror = null;
      if (ok) resolve();
      else reject(new Error('Stockfish did not complete the search'));
    }
    worker.onmessage = event => {
      for (const line of String(event.data).split('\n')) {
        if (read(line.trim())) { finish(true); break; }
      }
    };
    worker.onerror = () => finish(false);
    for (const command of send) worker.postMessage(command);
  });
}

function reset() {
  engine?.terminate();
  engine = last = undefined;
}

async function boot() {
  if (engine) return;
  lite ||= !globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined';
  threads = lite ? 1 : Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  const file = lite ? 'stockfish-19-lite-single.js' : 'stockfish-19.js';
  engine = new Worker(new URL('/engine/' + file, location.href).href);
  await wait(engine, ['uci'], line => line === 'uciok', 12000);
  await wait(engine, [
    ...lite ? [] : ['setoption name Threads value ' + threads],
    'setoption name Hash value ' + (lite ? 32 : 128),
    'setoption name UCI_LimitStrength value false',
    'setoption name UCI_ShowWDL value true',
    'setoption name Skill Level value 20',
    'isready',
  ], line => line === 'readyok', 6000);
}

async function evaluate(fen: string, forced?: string, idle = false): Promise<Evaluation> {
  if (!idle && !forced && last?.fen === fen) return last.value;
  await boot();
  let score: Score | undefined;
  let outcome: Outcome | undefined;
  let best = '';
  let variation: string[] = [];
  let depth = 0;
  const white = fen.split(' ')[1] === 'w';
  const ms = forced ? verifyMs : idle ? idleMs : liveMs;
  const search = 'go movetime ' + ms + (forced ? ' searchmoves ' + forced : '');
  const worker = engine!;
  // Give idle time to the full engine, but yield as soon as a move arrives.
  let requested = false;
  let stopped = false;
  const stop = () => {
    requested = true;
    // Do not mistake an early stop before the first score for a WASM crash.
    if (stopped || !score || depth < 10) return;
    stopped = true;
    worker.postMessage('stop');
  };
  if (idle) interrupt = stop;
  await wait(worker, ['position fen ' + fen, search], line => {
    if (line.startsWith('info ')) {
      const exact = parseScore(line, white);
      if (exact) {
        score = exact;
        variation = parseVariation(line);
        outcome = parseOutcome(line, white);
        depth = Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0);
        if (requested) stop();
      }
    }
    if (!line.startsWith('bestmove ')) return false;
    best = line.split(' ')[1] ?? '';
    return true;
  }, 5000).finally(() => { if (interrupt === stop) interrupt = undefined; });
  if (idle && stopped && last?.fen === fen && depth < last.value.depth) return last.value;
  if (!score || (forced && !forced.split(' ').includes(best))) throw new Error('No engine score');
  // A final bestmove can change during the last incomplete iteration.
  // Never attach a different principal variation to it.
  const pv = variation[0] === best ? variation : [best];
  const value = { score, best, depth, outcome, pv };
  if (!forced) last = { fen, value };
  return value;
}

async function run<T>(task: () => Promise<T>) {
  const result = queue.then(task).catch(async error => {
    reset();
    if (lite) throw error;
    lite = true;
    return task();
  });
  queue = result.then(() => {}, reset);
  return result;
}

// Background searches yield immediately to confirmed moves. Reuse the
// transposition table without letting a stale search queue behind a move.
export function think(fen: string) {
  const ticket = generation;
  return run(async () => {
    if (ticket !== generation) return;
    const evaluation = await evaluate(fen, undefined, true);
    if (ticket === generation) return evaluation;
  });
}

function refine(fen: string, ticket: number) {
  if (ticket !== generation) return;
  void run(async () => {
    if (ticket !== generation) return;
    await boot();
    if (ticket === generation) await evaluate(fen, undefined, true);
  }).catch(() => {});
}

// Compare the strongest legal acceptance of an apparent offer to the
// unrestricted search on the same root. Keep this off the card path.
export function probeCaptures(fen: string, captures: string[], signal: AbortSignal) {
  const ticket = generation;
  return run(async () => {
    if (signal.aborted || ticket !== generation || !captures.length) return;
    const result = await evaluate(fen, captures.join(' '), true);
    if (!signal.aborted && ticket === generation) return result;
  });
}

export function prime(fen: string) {
  interrupt?.();
  refine(fen, ++generation);
}

export function compare(before: string, after: string, lan: string, terminal?: Score, capture = false, tactic = false) {
  const ticket = ++generation;
  interrupt?.();
  return run(async (): Promise<Comparison> => {
    const initial = await evaluate(before);
    const best = initial.best === lan;
    // When we already proved an off-square refutation, analyze the actual
    // move from the original root once instead of running two live searches.
    const next = terminal || (tactic && !best) ? undefined : await evaluate(after);
    let final = terminal ? undefined : next ?? await evaluate(before, lan);
    if (capture && ticket === generation && final && !best && 'cp' in initial.score && 'cp' in final.score) {
      const score = final.score;
      const loss = (initial.score.cp - score.cp) * (before.split(' ')[1] === 'w' ? 1 : -1);
      if (loss > 55) final = await evaluate(before, lan);
    }
    return {
      before: initial.score, after: terminal ?? final!.score, best, reply: next?.best,
      continuation: next?.pv, alternative: initial.pv, replyDepth: next?.depth,
      outcomeBefore: initial.outcome, outcomeAfter: final?.outcome,
      engine: lite ? 'Lite' : 'Full · ' + threads + 'T',
      depth: Math.min(initial.depth, final?.depth ?? initial.depth),
    };
  }).then(result => {
    if (!terminal) setTimeout(() => refine(after, ticket), 120);
    return result;
  });
}
