import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Perspective } from './player';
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
  if (loss <= 55) return 'Bom lance';
  if (loss <= 110) return 'Imprecisão';
  return loss <= 220 ? 'Erro' : 'Erro grave';
}

function observations(move: Move, board: Chess) {
  const facts: string[] = [];
  const piece = pieceNames[move.piece].toLowerCase();
  const other = move.color === 'w' ? 'b' : 'w';
  if (move.san.endsWith('#')) return ['O rei ficou sem saída e o xeque não pode ser bloqueado.'];
  if (board.isStalemate()) return ['O rei ficou sem lance legal e fora de xeque.'];
  if (board.isInsufficientMaterial()) return ['Já não há material suficiente para dar mate.'];
  if (move.isKingsideCastle() || move.isQueensideCastle()) facts.push('O roque tirou o rei do centro e trouxe a torre para o jogo.');
  if (board.inCheck()) facts.push('O lance deu xeque e forçou uma resposta ao ataque.');
  if (move.promotion) facts.push('O peão se transformou em ' + pieceNames[move.promotion].toLowerCase() + '.');
  if (move.piece !== 'k' && board.isAttacked(move.to, other) && !board.isAttacked(move.to, move.color)) {
    facts.push('A peça ficou sob ataque e sem defesa direta.');
  }
  // Report attacks that exist on the board, never speculative continuations.
  const pieces = board.board().flat().filter(p => p && p.type !== 'k');
  const targets = pieces.filter(p => p && p.color === other &&
    board.attackers(p.square, move.color).includes(move.to));
  const valuable = targets.find(p => p && value[p.type] > value[move.promotion ?? move.piece]);
  if (valuable) facts.push('A peça ataca ' + withArticle(valuable.type) + ' em ' + valuable.square + '.');
  const exposed = pieces.filter(p => p && p.color === move.color && p.type !== 'p')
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
  const action = castle ? 'fez o ' + castle.toLowerCase() :
    (move.captured
      ? `capturou ${withArticle(move.captured)} em ${move.to} com ${withArticle(move.piece)} de ${move.from}`
      : `levou ${withArticle(move.piece)} de ${move.from} para ${move.to}`) +
    (move.isEnPassant() ? ' en passant' : '') +
    (move.promotion ? ', com promoção a ' + pieceNames[move.promotion].toLowerCase() : '');
  const personal = action + (move.san.endsWith('+') ? '. Xeque!' : '.');
  const terminal: Score | undefined = board.isCheckmate() ? { mate: 0 } : board.isDraw() ? { cp: 0 } : undefined;
  return { before: move.before, after: move.after, lan: move.lan, side, title, announcement, personal,
    facts: observations(move, board), terminal } as const;
}

export type Turn = ReturnType<typeof turnInfo>;

export function lessonFor(turn: Turn, scores?: Comparison, role: Perspective = 'neutral'): Lesson {
  const { side, title, facts, terminal } = turn;
  const announcement = role === 'self' ? 'Você ' + turn.personal
    : role === 'opponent' ? 'Seu adversário ' + turn.personal : turn.announcement;
  const grade = terminal ? ('mate' in terminal ? 'Xeque-mate' : 'Empate')
    : scores ? gradeMove(scores, side === 'Brancas') : 'Sem avaliação';
  const change = scores ? scoreLabel(scores.before) + ' → ' + scoreLabel(scores.after) : '';
  let comment = facts.find(f => !f.includes('ficou na mira') && !f.includes('sem defesa')) ?? facts[0]!;
  if (scores && !terminal) {
    const sign = side === 'Brancas' ? 1 : -1;
    if ('mate' in scores.after) {
      comment = scores.after.mate * sign > 0 ? 'Há um mate forçado a favor das ' + side.toLowerCase() + '.'
        : 'O adversário tem um mate forçado.';
    } else if ('mate' in scores.before && scores.before.mate * sign > 0) {
      comment = 'A sequência de mate deixou de ser forçada.';
    } else if (['Erro grave','Erro','Imprecisão'].includes(grade)) {
      comment = facts.find(f => f.includes('ficou na mira')) ?? facts.find(f => f.includes('sem defesa')) ?? 'A posição piorou. Que ameaça do adversário passou despercebida?';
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
  return { role, side, title, announcement, facts, grade, change, comment };
}
