// All public scores use White's perspective, including Black's moves.
export type Score = { cp: number } | { mate: number };
type Evaluation = { score: Score; best: string; depth: number };
export interface Comparison {
  before: Score;
  after: Score;
  best: boolean;
  engine?: string;
  depth?: number;
}

export function parseScore(line: string, whiteToMove: boolean): Score | undefined {
  if (/\b(?:lowerbound|upperbound)\b/.test(line)) return;
  const match = /\bscore (cp|mate) (-?\d+)\b/.exec(line);
  if (!match) return;
  const n = Number(match[2]) * (whiteToMove ? 1 : -1);
  return match[1] === 'cp' ? { cp: n } : { mate: n };
}

let engine: Worker | undefined;
let last: { fen: string; value: Evaluation } | undefined;
let queue = Promise.resolve();
let lite = false;
let threads = 1;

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
    'setoption name Skill Level value 20',
    'isready',
  ], line => line === 'readyok', 6000);
}

async function evaluate(fen: string, forced?: string): Promise<Evaluation> {
  if (!forced && last?.fen === fen) return last.value;
  await boot();
  let score: Score | undefined;
  let best = '';
  let depth = 0;
  const white = fen.split(' ')[1] === 'w';
  // No depth ceiling. Also check dubious exchanges from the same root.
  const search = forced ? 'go movetime 1000 searchmoves ' + forced : 'go movetime 800';
  await wait(engine!, ['position fen ' + fen, search], line => {
    if (line.startsWith('info ')) {
      const exact = parseScore(line, white);
      if (exact) {
        score = exact;
        depth = Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0);
      }
    }
    if (!line.startsWith('bestmove ')) return false;
    best = line.split(' ')[1] ?? '';
    return true;
  }, 5000);
  if (!score || (forced && best !== forced)) throw new Error('No engine score');
  const value = { score, best, depth };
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

// Analyze the starting position while the player is thinking.
export function prime(fen: string) {
  void run(() => evaluate(fen)).catch(() => {});
}

export function compare(before: string, after: string, lan: string, terminal?: Score, capture = false) {
  return run(async (): Promise<Comparison> => {
    const initial = await evaluate(before);
    const final = terminal ? undefined : await evaluate(after);
    let score = terminal ?? final!.score;
    const best = initial.best === lan;
    if (capture && !terminal && !best && 'cp' in initial.score && 'cp' in score) {
      const loss = (initial.score.cp - score.cp) * (before.split(' ')[1] === 'w' ? 1 : -1);
      if (loss > 55) {
        const verification = await evaluate(before, lan);
        score = verification.score;
      }
    }
    return {
      before: initial.score, after: score, best,
      engine: lite ? 'Lite' : 'Full · ' + threads + 'T',
      depth: Math.min(initial.depth, final?.depth ?? initial.depth),
    };
  });
}
