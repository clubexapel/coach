// Scores use White's perspective everywhere outside the UCI adapter.
export type Score = { cp: number } | { mate: number };
type Evaluation = { score: Score; best: string };
export interface Comparison {
  before: Score;
  after: Score;
  best: boolean;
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

async function evaluate(fen: string): Promise<Evaluation> {
  if (last?.fen === fen) return last.value;
  if (!engine) {
    engine = new Worker(new URL('/engine/stockfish-19-lite-single.js', location.href).href);
    await wait(engine, ['uci'], line => line === 'uciok', 6000);
    await wait(engine, ['setoption name Hash value 16', 'isready'], line => line === 'readyok', 3000);
  }
  let score: Score | undefined;
  let best = '';
  const white = fen.split(' ')[1] === 'w';
  await wait(engine, ['position fen ' + fen, 'go depth 13 movetime 420'], line => {
    if (line.startsWith('info ')) score = parseScore(line, white) ?? score;
    if (!line.startsWith('bestmove ')) return false;
    best = line.split(' ')[1] ?? '';
    return true;
  }, 4000);
  if (!score) throw new Error('No engine score');
  const value = { score, best };
  last = { fen, value };
  return value;
}

// One search at a time. A move's resulting position is usually the next start.
export function compare(before: string, after: string, lan: string, terminal?: Score) {
  const result = queue.then(async () => {
    const initial = await evaluate(before);
    const final = terminal ?? (await evaluate(after)).score;
    return { before: initial.score, after: final, best: initial.best === lan };
  });
  queue = result.then(() => {}, () => {
    engine?.terminate();
    engine = last = undefined;
  });
  return result;
}
