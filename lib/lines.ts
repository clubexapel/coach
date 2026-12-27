import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { Lesson, Turn } from './coach';
import type { Comparison, Evaluation, Score } from './stockfish';
import { scoreLabel } from './score-view';

const names = { p: 'peão', b: 'bispo', n: 'cavalo', r: 'torre', q: 'dama', k: 'rei' };
const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const piece = (p: PieceSymbol) => (p === 'q' || p === 'r' ? 'a ' : 'o ') + names[p];
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface Analysis {
  tipo: 'armadilha' | 'correção' | 'resposta' | 'continuação';
  linha: string[];
  seAceitar?: string[];
  avaliacaoSeAceitar?: string;
  alternativaAnterior?: string;
  motivo: string;
  alvos: string[];
  fala: string;
}

// Never narrate raw UCI. Each move must be legal after its predecessor,
// including castling, promotions, pins, checks and en passant.
export function replay(fen: string, line?: string[]) {
  const board = new Chess(fen);
  const verified: Move[] = [];
  for (const lan of line?.slice(0, 6) ?? []) {
    const move = board.moves({ verbose: true }).find(m => m.lan === lan);
    if (!move) break;
    verified.push(move);
    board.move(move);
  }
  return verified;
}

export function offeredCaptures(turn: Turn, scores?: Comparison) {
  if (!scores?.reply || turn.terminal || turn.tactic) return [];
  const board = new Chess(turn.after);
  const target = board.get(turn.to);
  if (!target || target.type === 'k') return [];
  const captures = board.moves({ verbose: true }).filter(m => m.to === turn.to && m.captured).map(m => m.lan);
  return captures.includes(scores.reply) ? [] : captures;
}

function describe(move: Move) {
  const side = move.color === 'w' ? 'Brancas' : 'Pretas';
  const result = move.san.endsWith('#') ? ', mate' : move.san.endsWith('+') ? ', xeque' : '';
  return side + ' · ' + names[move.piece] + ' de ' + move.from + ' para ' + move.to +
    (move.captured ? ' toma ' + piece(move.captured) : '') + (move.promotion ? ' promove a ' + names[move.promotion] : '') + result;
}

export function candidate(move: Move) {
  if (move.isKingsideCastle()) return 'roque pequeno';
  if (move.isQueensideCastle()) return 'roque grande';
  const origin = /^[KQRBN][a-h1-8](?:x|[a-h])/.test(move.san) || (move.piece === 'p' && move.captured)
    ? ' de ' + move.from : '';
  return names[move.piece] + origin + (move.captured ? ' tomando ' + piece(move.captured) + ' em ' : ' em ') +
    move.to + (move.promotion ? ', promovendo a ' + names[move.promotion] : '');
}

function effect(move: Move) {
  if (move.san.endsWith('#')) return 'dá mate em ' + move.to;
  if (move.captured) return 'toma ' + piece(move.captured) + ' em ' + move.to + (move.san.endsWith('+') ? ' com xeque' : '');
  if (move.san.endsWith('+')) return 'dá xeque em ' + move.to;
  return 'vai para ' + move.to;
}

export function reason(move: Move) {
  const board = new Chess(move.after);
  if (move.san.endsWith('#')) return 'É mate. O rei não tem saída.';
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'O roque tira o rei do centro e ativa a torre.';
  if (move.san.endsWith('+')) return 'O xeque força uma resposta imediata.';
  const targets = board.board().flat().filter(p => p && p.color !== move.color && p.type !== 'p' &&
    board.attackers(p.square, move.color).includes(move.to)).sort((a,b) => value[b!.type] - value[a!.type]);
  const [one,two] = targets;
  if (one && two) return 'O lance ataca ' + piece(one.type) + ' em ' + one.square + ' e ' + piece(two.type) + ' em ' + two.square + '.';
  if (one) return 'Assim, ' + piece(one.type) + ' em ' + one.square + ' fica sob ataque.';
  if (move.captured && !board.moves({ verbose:true }).some(m => m.captured && m.to === move.to)) {
    return 'Não há recaptura imediata em ' + move.to + '.';
  }
  const king = board.board().flat().find(p => p?.color === move.color && p.type === 'k');
  if (move.piece === 'p' && king && board.attackers(move.from, move.color).includes(king.square) &&
      !board.isAttacked(move.from,board.turn())) return 'O avanço abre uma fuga para o rei em ' + move.from + '.';
  return '';
}

function inferior(best: Score, offer: Score, sign: number) {
  if ('mate' in offer) return offer.mate * sign < 0 && !('mate' in best && best.mate * sign < 0);
  if ('mate' in best) return best.mate * sign > 0 && offer.cp * sign < 150;
  return (best.cp - offer.cp) * sign >= 100 && offer.cp * sign < 250;
}

function trap(turn: Turn, scores: Comparison, best: Move, probe: Evaluation): Analysis | undefined {
  if (probe.depth < 12 || (scores.replyDepth ?? 0) < 12 ||
      !inferior(scores.after, probe.score, best.color === 'w' ? 1 : -1)) return;
  const line = replay(turn.after, probe.pv);
  const [take, punish] = line;
  if (!take?.captured || take.lan !== probe.best || take.to !== turn.to || !punish) return;
  const original = new Chess(turn.after);
  const defended = original.attackers(punish.to, take.color).includes(take.from);
  const why = defended ? upper(piece(take.piece)) + ' de ' + take.from + ' protege ' + punish.to + '.'
    : reason(punish);
  const consequence = piece(punish.piece) + ' deles ' + effect(punish);
  const lineEnd = line.some(m => m.san.endsWith('#'));
  const losing = 'mate' in probe.score && !punish.san.endsWith('#') ? ' e há mate forçado' : '';
  const warning = 'Se ' + piece(take.piece) + ' tomar ' + piece(take.captured) + ' em ' + take.to + ', ' + consequence + losing + '.';
  const bestReason = reason(best);
  const alternative = 'Prefira ' + candidate(best) + (bestReason.startsWith('O avanço abre')
    ? ' para abrir uma fuga em ' + best.from : '') + '.';
  return {
    tipo:'armadilha', alvos:[take.to, punish.to, best.to], linha:[describe(best)], seAceitar:line.map(describe),
    avaliacaoSeAceitar:scoreLabel(probe.score),
    motivo: [why, warning, bestReason].filter(Boolean).join(' '),
    fala: [defended ? why : '', warning, !defended && !lineEnd ? why : '', alternative].filter(Boolean).join(' '),
  };
}

export function continuation(reply: Move, third: Move) {
  return 'Se ' + piece(reply.piece) + ' deles ' + (reply.captured ? 'tomar em ' : 'for para ') + reply.to +
    ', ' + piece(third.piece) + ' ' + effect(third) + '.';
}

export function analyzeLine(lesson: Lesson, turn: Turn, scores?: Comparison, probe?: Evaluation): Analysis | undefined {
  if (!scores?.reply || lesson.role === 'neutral' || turn.terminal) return;
  const line = replay(turn.after, scores.continuation ?? [scores.reply]);
  const [first, reply, third] = line;
  if (!first || first.lan !== scores.reply) return;
  const rival = lesson.role === 'opponent';
  if (rival && probe) {
    const risk = trap(turn, scores, first, probe);
    if (risk) return risk;
  }
  const correction = !rival && ['Erro grave','Erro','Imprecisão'].includes(lesson.grade);
  const prior = correction ? replay(turn.before, scores.alternative)[0] : undefined;
  const why = reason(first);
  const tactic = first.san.endsWith('#') || first.captured || first.san.endsWith('+');
  const follow = reply && third ? continuation(reply, third) : '';
  let speech: string;
  if (rival) {
    const plan = first.isKingsideCastle() || first.isQueensideCastle() ? 'Faça o ' + candidate(first)
      : 'Agora, ' + piece(first.piece) + ' ' + effect(first) + (first.promotion ? ', promovendo a ' + names[first.promotion] : '');
    speech = plan + '. ' + (why || follow);
  } else {
    const refutation = upper(piece(first.piece)) + ' deles pode ' +
      (first.captured ? 'tomar ' + piece(first.captured) + ' em ' : 'ir para ') + first.to +
      (first.san.endsWith('#') ? ' e dar mate' : first.san.endsWith('+') ? ' com xeque' : '');
    const response = reply ? 'Se isso acontecer, ' + piece(reply.piece) + ' ' + effect(reply) + '.' : '';
    speech = (prior && prior.lan !== turn.lan ? 'Era melhor ' + candidate(prior) + '. ' : '') +
      refutation + '. ' + (response || why);
  }
  if (!tactic && !why && !reply && !prior) return;
  return {
    tipo: rival ? 'resposta' : correction ? 'correção' : 'continuação',
    alvos:[first.to, ...(!rival && reply ? [reply.to] : [])],
    linha: line.map(describe), alternativaAnterior: prior && describe(prior),
    motivo: why || lesson.comment, fala: speech.trim(),
  };
}
