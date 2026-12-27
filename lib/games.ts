import { Chess } from 'chess.js';
import { delMany, entries, get, update } from 'idb-keyval';
import type { Position } from './moves';
import type { Turn } from './coach';
import type { Card } from './toasts';
import { opening, type Opening } from './openings';

export interface History {
  thread: string;
  line: string[];
  recent: { move: string; comment: string }[];
  opening?: Opening;
  newOpening?: boolean;
  recapture?: boolean;
  trade?: string;
}

interface Ply {
  id: string;
  san: string;
  fen: string;
  to: string;
  capture: boolean;
  capturedPiece?: string;
  comment?: string;
  spoken?: string;
  hints?: string[];
  level?: number;
  terminal?: boolean;
  opening?: Opening;
}
export interface Game {
  thread: string;
  position?: Position;
  start?: string;
  moves: Ply[];
  cards: { id: string; card: Card }[];
  updated: number;
}
const initial = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const placement = (fen?: string) => fen?.split(' ')[0];
const fresh = (): Game => ({ thread: crypto.randomUUID(), moves: [], cards: [], updated: Date.now() });

function recent(game: Game) {
  return game.moves.flatMap(p => {
    const comment = p.spoken ?? p.comment;
    return [...(comment ? [comment] : []), ...(p.hints ?? [])].map(text => ({ move: p.san, comment: text }));
  }).slice(-4);
}

// Claim one paid prompt per threshold and ply, even across reloads or
// multiple windows following the same game. Unconfirmed baselines stay quiet.
export async function pauseContext(key: string, fen: string, thread: string, level: 0 | 1 | 2) {
  let result: { id: string; history: History } | undefined;
  await update<Game | null>(key, game => {
    const ply = game?.moves.at(-1);
    if (!game || !ply || ply.terminal || game.thread !== thread || game.position?.fen !== fen || ply.fen !== fen) return game ?? null;
    if (level && (ply.level ?? 0) >= level) return game;
    if (level) ply.level = level;
    result = { id: ply.id, history: { thread, opening: ply.opening, line: game.moves.map(p => p.san), recent: recent(game) } };
    return game;
  });
  return result;
}

export function record(game: Game, position: Position, turn?: Turn, known?: Opening) {
  const previous = game.moves.at(-1);
  if (turn && previous?.fen === turn.after && previous.san === turn.san) return { game };
  if (!turn && game.position && placement(position.fen) !== placement(game.position.fen)) {
    if (placement(position.fen) === initial) game = fresh();
    else {
      const at = game.moves.findLastIndex(p => placement(p.fen) === placement(position.fen));
      // A rewind keeps only the relevant line. Never invent skipped moves.
      if (at >= 0) {
        game.moves.length = at + 1;
        game.cards = game.cards.filter(c => game.moves.some(p => p.id === c.id));
        position = { ...position, fen: game.moves[at]!.fen, initial: false };
      } else {
        game.moves = [];
        game.start = undefined;
      }
    }
  }
  game.position = position;
  game.updated = Date.now();
  game.start ??= turn?.before ?? position.fen;
  if (!turn) return { game };
  const id = crypto.randomUUID();
  const recapture = !!(previous?.capture && turn.capture && previous.to === turn.to);
  const current = known ?? previous?.opening;
  const ply: Ply = { id, san: turn.san, fen: turn.after, to: turn.to, capture: turn.capture, capturedPiece: turn.capturedPiece, opening: current, terminal: !!turn.terminal };
  game.moves.push(ply);
  const context: History = {
    thread: game.thread,
    line: game.moves.map(p => p.san),
    recent: recent(game),
    opening: current,
    newOpening: !!known && known.short !== previous?.opening?.short && game.moves.length > 1,
    recapture,
    trade: recapture && previous?.capturedPiece && turn.capturedPiece
      ? 'Troca de ' + previous.capturedPiece + ' por ' + turn.capturedPiece + '.' : undefined,
  };
  return { game, id, context };
}

export function verifiedLine(tokens: unknown, fen: string) {
  if (!Array.isArray(tokens) || tokens.length > 400 || placement(fen) === initial) return [];
  const board = new Chess();
  let match = 0;
  const line: Ply[] = [];
  for (const token of tokens) {
    if (typeof token !== 'string' || token.length > 10) break;
    try {
      const move = board.move(token, { strict: true });
      line.push({ id: crypto.randomUUID(), san: move.san, fen: move.after, to: move.to, capture: !!move.captured });
      if (placement(move.after) === placement(fen)) match = line.length;
    } catch { break; }
  }
  return line.slice(0, match);
}

export async function remember(key: string, position: Position, turn?: Turn, tokens?: string[]) {
  const known = turn ? await opening(turn.after).catch(() => undefined) : undefined;
  const seed = !turn && tokens?.length ? verifiedLine(tokens, position.fen) : [];
  if (seed.length) {
    let name: Opening | undefined;
    for (const ply of seed.slice(0, 40)) {
      name = await opening(ply.fen).catch(() => undefined) ?? name;
      ply.opening = name;
    }
    seed.at(-1)!.opening = name;
  }
  let result!: ReturnType<typeof record>;
  await update<Game>(key, stored => {
    result = record(stored ?? fresh(), position, turn, known);
    if (seed.length && !result.game.moves.length) {
      result.game.moves = seed;
      result.game.position = { ...position, fen: seed.at(-1)!.fen, initial: false };
    }
    return result.game;
  });
  return result;
}

export async function loadGame(key: string) {
  const game = await get<Game>(key);
  if (!game) return;
  return { position: game.position, cards: game.cards, thread: game.thread };
}

export async function saveCard(key: string, thread: string, id: string, card: Card) {
  let saved = false;
  await update<Game | null>(key, game => {
    if (!game || game.thread !== thread) return game ?? null;
    const ply = game.moves.find(p => p.id === id);
    if (!ply || ply.comment) return game;
    ply.comment = card.comment;
    game.cards = [...game.cards, { id, card }].slice(-4);
    saved = true;
    return game;
  });
  return saved;
}

export function rememberSpoken(key: string, thread: string, id: string, comment: string, hint = false) {
  return update<Game | null>(key, game => {
    if (game?.thread === thread) {
      const ply = game.moves.find(p => p.id === id);
      if (ply && hint) ply.hints = [...(ply.hints ?? []), comment].slice(-2);
      else if (ply) ply.spoken = comment;
    }
    return game ?? null;
  });
}

export function dismissCard(key: string, id: string) {
  return update<Game | null>(key, game => {
    if (game) game.cards = game.cards.filter(c => c.id !== id);
    return game ?? null;
  });
}

export async function pruneGames(removeSite?: string) {
  const records = (await entries<string, Game>()).filter(([key]) => typeof key === 'string' && key.startsWith('game:'));
  records.sort((a,b) => (b[1]?.updated ?? 0) - (a[1]?.updated ?? 0));
  const stale = records.filter(([key, game], i) => !game || i >= 40 || Date.now() - game.updated > 7 * 86400000 ||
    (removeSite && key.startsWith('game:' + removeSite + ':')));
  if (stale.length) await delMany(stale.map(([key]) => key));
}
