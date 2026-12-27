import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Perspective } from './player';
import type { History } from './games';
import type { Comparison, Score } from './stockfish';

export type Grade = 'Excelente' | 'Bom lance' | 'Imprecisão' | 'Erro' | 'Erro grave' | 'Xeque-mate' | 'Empate' | 'Sem avaliação';
export interface Lesson {
  role: Perspective;
  side: 'Brancas' | 'Pretas';
  title: string;
  announcement: string;
  facts: string[];
  grade: Grade;
  change: string;
  comment: string;
  history?: History;
  opening?: string;
  engine?: string;
  tactic?: string;
}

const pieceNames: Record<PieceSymbol, string> = {
  p: 'Peão', n: 'Cavalo', b: 'Bispo', r: 'Torre', q: 'Dama', k: 'Rei',
};
function withArticle(piece: PieceSymbol) {
  return (piece === 'q' || piece === 'r' ? 'a ' : 'o ') + pieceNames[piece].toLowerCase();
}
const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const center: Square[] = ['d4', 'd5', 'e4', 'e5'];

export function scoreLabel(score: Score) {
  if ('mate' in score) return score.mate === 0 ? 'Mate' : (score.mate > 0 ? '+M' : '−M') + Math.abs(score.mate);
  return (score.cp > 0 ? '+' : score.cp < 0 ? '−' : '') + (Math.abs(score.cp) / 100).toFixed(2).replace('.', ',');
}

export function gradeMove(result: Comparison, white: boolean): Grade {
  if (result.best) return 'Excelente';
  const sign = white ? 1 : -1;
  const { before, after } = result;
  if ('mate' in after && after.mate * sign > 0) return 'Excelente';
  if ('mate' in before && before.mate * sign < 0) return 'Bom lance';
  if ('mate' in after) return 'Erro grave';
  if ('mate' in before) return after.cp * sign >= 300 ? 'Imprecisão' : 'Erro grave';
  const loss = (before.cp - after.cp) * sign;
  if (loss <= 20) return 'Excelente';
  // A modest concession that preserves a decisive advantage is different
  // from giving up the same amount in a level position. Keep raw scores.
  const retained = after.cp * sign;
  const side = white ? 'white' : 'black';
  const dominant = result.outcomeBefore && result.outcomeAfter
    ? result.outcomeBefore[side] >= 980 && result.outcomeAfter[side] >= 980 &&
      result.outcomeBefore[side] - result.outcomeAfter[side] <= 10
    : retained >= 300 && retained >= before.cp * sign * 0.75;
  if (loss <= 55 || (dominant && loss <= 150)) return 'Bom lance';
  if (loss <= 110) return 'Imprecisão';
  return loss <= 220 ? 'Erro' : 'Erro grave';
}

// Static exchange on the capture square. Only legal recaptures count:
// pinned pieces and kings moving into check cannot take part.
function exchangeGain(position: Chess, square: Square, depth = 0): number {
  if (depth >= 8) return 0;
  const captures = position.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  let best = 0;
  for (const candidate of captures) {
    const gain = value[candidate.captured!] + (candidate.promotion ? value[candidate.promotion] - 1 : 0);
    best = Math.max(best, gain - exchangeGain(new Chess(candidate.after), square, depth + 1));
  }
  return best;
}

export function exchange(move: Move, board: Chess) {
  if (!move.captured || !board.moves({verbose:true}).some(m=>m.to === move.to && m.captured)) return;
  const net = value[move.captured] + (move.promotion ? value[move.promotion] - 1 : 0) - exchangeGain(board, move.to);
  if (net === 0) return 'Troca de material equivalente.';
  if (net > 0) return 'A sequência de trocas favorece quem capturou.';
  return 'Há uma concessão de material na sequência de trocas.';
}

// Attack maps include pinned pieces and ignore what moving the attacker
// uncovers. Test every legal capture before calling a quiet move loose.
export function captureRisk(move: Move, board: Chess) {
  const other = board.turn();
  if (move.captured || move.piece === 'k') return;
  const enPassant = board.fen().split(' ')[3] !== '-';
  if (!board.isAttacked(move.to, other) && !enPassant) return;
  const replies = board.moves({ verbose: true }).filter(m =>
    m.captured && (m.to === move.to || (m.isEnPassant() && m.to[0] === move.to[0])));
  if (!replies.length) return;
  const offered = value[move.promotion ?? move.piece];
  let tactic: string | undefined;
  for (const capture of replies) {
    const taken = new Chess(capture.after);
    const cost = offered + (capture.promotion ? value[capture.promotion] - 1 : 0);
    // A countercapture on a different square can refute the apparent win.
    const counter = taken.moves({ verbose: true }).filter(m =>
      m.captured && m.to !== capture.to && value[m.captured] > cost &&
      !board.attackers(m.to, move.color).includes(m.from))
      .sort((a, b) => value[b.captured!] - value[a.captured!])
      .find(m => value[m.captured!] - exchangeGain(new Chess(m.after), m.to) > cost);
    if (counter) {
      tactic ??= 'Se ' + withArticle(capture.piece) + ' de ' + capture.from +
        ' tomar, ' + withArticle(counter.captured!) + ' em ' + counter.to + ' cai.';
    } else if (exchangeGain(taken, capture.to) < cost) {
      // One safe taker suffices. A different, losing capture is no defense.
      return { loose: true };
    }
  }
  return tactic ? { loose: false, tactic } : undefined;
}

function observations(move: Move, board: Chess, risk: ReturnType<typeof captureRisk>) {
  const facts: string[] = [];
  const piece = pieceNames[move.piece].toLowerCase();
  const other = move.color === 'w' ? 'b' : 'w';
  if (move.san.endsWith('#')) return ['O rei ficou sem saída e o xeque não pode ser bloqueado.'];
  if (board.isStalemate()) return ['O rei ficou sem lance legal e fora de xeque.'];
  if (board.isInsufficientMaterial()) return ['Já não há material suficiente para dar mate.'];
  if (move.isKingsideCastle() || move.isQueensideCastle()) facts.push('O roque tirou o rei do centro e trouxe a torre para o jogo.');
  if (board.inCheck()) facts.push('O lance deu xeque e forçou uma resposta ao ataque.');
  if (move.promotion) facts.push('O peão se transformou em ' + pieceNames[move.promotion].toLowerCase() + '.');
  const trade = exchange(move, board);
  if (trade) facts.push(trade);
  if (risk?.tactic) facts.push(risk.tactic);
  if (risk?.loose && !board.isAttacked(move.to, move.color)) {
    facts.push('A captura ganha material na casa de destino.');
  }
  // Report attacks that exist on the board, never speculative continuations.
  const pieces = board.board().flat().filter(p => p && p.type !== 'k');
  const targets = pieces.filter(p => p && p.color === other &&
    board.attackers(p.square, move.color).includes(move.to));
  const valuable = targets.find(p => p && value[p.type] > value[move.promotion ?? move.piece]);
  const threat = valuable ? withArticle(valuable.type) + ' em ' + valuable.square : undefined;
  if (threat) facts.push('A peça ataca ' + threat + '.');
  const before = new Chess(move.before);
  const exposed = pieces.filter(p => p && p.color === move.color && p.type !== 'p' &&
      !(p.square === move.to && (move.captured || risk?.tactic)) && (p.square === move.to ||
        !before.isAttacked(p.square, other) || before.attackers(p.square, other).some(from =>
          before.get(from)?.type === 'p' && board.get(from)?.type === 'p')))
    .sort((a, b) => value[b!.type] - value[a!.type])
    .find(p => p && board.attackers(p.square, other).some(sq => value[board.get(sq)!.type] < value[p.type]));
  if (exposed) {
    const attacker = board.attackers(exposed.square, other).find(sq => value[board.get(sq)!.type] < value[exposed.type]);
    if (attacker) {
      const target = withArticle(exposed.type);
      const subject = target[0]!.toUpperCase() + target.slice(1);
      facts.push(subject + ' em ' + exposed.square + ' ficou na mira d' + withArticle(board.get(attacker)!.type) + ' em ' + attacker + '.');
    }
  }
  const controls = center.filter(sq => board.attackers(sq, move.color).includes(move.to));
  if (controls.length) facts.push('A peça agora pressiona ' + controls.join(' e ') + ' no centro.');
  if (center.includes(move.to)) facts.push('O lance ocupa o centro do tabuleiro.');
  if (['b','n'].includes(move.piece) && move.from[1] === (move.color === 'w' ? '1' : '8')) {
    facts.push('O ' + piece + ' saiu da fileira inicial e entrou em jogo.');
  }
  if (move.captured) facts.push('A captura retirou ' + withArticle(move.captured) + ' do adversário.');
  if (!facts.length) facts.push('A peça mudou de ' + move.from + ' para ' + move.to + '.');
  return facts;
}

export function turnInfo(move: Move) {
  const board = new Chess(move.after);
  const castle = move.isKingsideCastle() ? 'Roque pequeno' : move.isQueensideCastle() ? 'Roque grande' : '';
  const piece = pieceNames[move.piece];
  const side = move.color === 'w' ? 'Brancas' : 'Pretas';
  const title = castle || `${piece} ${move.from} ${move.captured ? '×' : '→'} ${move.to}` +
    (move.promotion ? ' = ' + pieceNames[move.promotion] : '');
  const feminine = move.piece === 'q' || move.piece === 'r';
  const color = (move.color === 'w' ? 'branc' : 'pret') + (feminine ? 'a' : 'o');
  const announcement = castle ? `${castle} das ${side.toLowerCase()}.` :
    `${piece} ${color} de ${move.from} ` +
    (move.captured ? `captura ${withArticle(move.captured)} em ${move.to}` : `para ${move.to}`) +
    (move.isEnPassant() ? ' en passant' : '') +
    (move.promotion ? ', com promoção a ' + pieceNames[move.promotion].toLowerCase() : '') +
    (move.san.endsWith('+') ? '. Xeque!' : '.');
  const risk = captureRisk(move, board);
  const terminal: Score | undefined = board.isCheckmate() ? { mate: 0 } : board.isDraw() ? { cp: 0 } : undefined;
  return { san: move.san, piece, capture: !!move.captured, capturedPiece: move.captured ? pieceNames[move.captured].toLowerCase() : undefined, to: move.to, castle, before: move.before, after: move.after, lan: move.lan, side, title, announcement,
    facts: observations(move, board, risk), tactic: risk?.tactic, terminal } as const;
}

export type Turn = ReturnType<typeof turnInfo>;

export function lessonFor(turn: Turn, scores?: Comparison, role: Perspective = 'neutral', history?: History): Lesson {
  const { side, title, facts, terminal, tactic } = turn;
  const who = role === 'self' ? 'Você' : role === 'opponent' ? 'Eles' : 'As ' + side.toLowerCase();
  const verb = (single: string, plural: string) => role === 'self' ? single : plural;
  const piece = turn.piece.toLowerCase();
  const action = turn.castle ? verb('fez', 'fizeram') + ' o ' + turn.castle.toLowerCase()
    : history?.recapture ? verb('retomou', 'retomaram') + ' em ' + turn.to
    : turn.capture ? verb('capturou', 'capturaram') + ' em ' + turn.to + ' com ' + piece
    : role === 'self' && (history?.line.length ?? 0) > 1 ? 'respondeu com ' + piece + ' em ' + turn.to
    : verb('jogou', 'jogaram') + ' ' + piece + ' em ' + turn.to;
  const announcement = who + ' ' + action + (turn.san.includes('=') ? ', promoção a ' + turn.title.split(' = ')[1] : '') + '.';
  const grade = terminal ? ('mate' in terminal ? 'Xeque-mate' : 'Empate')
    : scores ? gradeMove(scores, side === 'Brancas') : 'Sem avaliação';
  const change = scores ? scoreLabel(scores.before) + ' → ' + scoreLabel(scores.after) : '';
  let comment = facts.find(f => !f.includes('ficou na mira') && !f.includes('ganha material na casa')) ?? facts[0]!;
  if (scores && !terminal) {
    const sign = side === 'Brancas' ? 1 : -1;
    if ('mate' in scores.after) {
      comment = scores.after.mate * sign > 0 ? 'Há um mate forçado a favor das ' + side.toLowerCase() + '.'
        : 'O adversário tem um mate forçado.';
    } else if ('mate' in scores.before && scores.before.mate * sign > 0) {
      comment = 'A sequência de mate deixou de ser forçada.';
    } else if (['Erro grave','Erro','Imprecisão'].includes(grade)) {
      comment = facts.find(f => f.includes('ficou na mira')) ?? facts.find(f => f.includes('ganha material na casa')) ?? 'A posição piorou. Que ameaça do adversário passou despercebida?';
    } else if (comment.startsWith('A peça mudou')) {
      comment = 'Observe como mudou o alcance da peça nessa casa.';
    }
  }
  if (role === 'self') {
    comment = comment.replace(/^A peça /, 'Sua peça ').replace(/^O lance /, 'Seu lance ');
  } else if (role === 'opponent') {
    comment = comment.replace(/^A peça /, 'A peça adversária ').replace(/^O lance /, 'O lance do adversário ');
    if (comment === 'O adversário tem um mate forçado.') comment = 'Agora há um mate forçado a seu favor.';
    if (comment.startsWith('A posição piorou.')) comment = 'A posição do adversário piorou. O que mudou para você?';
  }
  const trade = facts.find(f => /troca/i.test(f));
  const attack = facts.find(f => f.startsWith('A peça ataca '));
  if (!terminal && (!scores || 'cp' in scores.after)) {
    if (tactic) comment = tactic;
    else if (history?.recapture) comment = history.trade ?? 'A recaptura dá sequência à troca.';
    else if (trade) comment = trade;
    else if (attack && !['Erro grave','Erro'].includes(grade)) {
      comment = attack.replace('A peça ataca ', role === 'self' ? 'Você ameaça ' : role === 'opponent' ? 'Eles ameaçam ' : 'A peça ataca ');
    }
    if (!tactic && history?.newOpening && !trade && !history.recapture) comment = history.opening!.short + '. ' + comment;
  }
  // Keep historical opening information in the thread, not on a late-game
  // tactical card where it would look like the name of the current move.
  const opening = !tactic && history && history.line.length <= 24 ? history.opening?.short : undefined;
  const engine = scores?.engine && scores.depth ? scores.engine + ' · d' + scores.depth : scores?.engine;
  return { role, side, title, announcement, facts, grade, change, comment, tactic, history, opening, engine };
}
