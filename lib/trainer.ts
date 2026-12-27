import { Chess, type Move } from 'chess.js';
import { scoreLabel, type Lesson, type Turn } from './coach';
import type { History } from './games';
import type { Comparison, Evaluation, Score } from './stockfish';

type Tempo = 'calma' | 'iniciativa' | 'defesa' | 'desenvolvimento' | 'técnica';
type Moment = 'lance' | 'pista' | 'plano';
export interface Guidance {
  momento: Moment;
  fase: string;
  ritmo: Tempo;
  saldoMaterial?: number;
  emXeque: boolean;
  opcao?: string;
  ideia: string;
  decisao?: 'empate' | 'abandono';
}

const names = { p: 'peão', b: 'bispo', n: 'cavalo', r: 'torre', q: 'dama', k: 'rei' };
const values = { p: 1, b: 3, n: 3, r: 5, q: 9, k: 0 };

function candidate(move: Move) {
  if (move.isKingsideCastle()) return 'roque pequeno';
  if (move.isQueensideCastle()) return 'roque grande';
  const promotion = move.promotion ? ', promovendo a ' + names[move.promotion] : '';
  const origin = /^[KQRBN][a-h1-8](?:x|[a-h])/.test(move.san) ? ' de ' + move.from : '';
  const takes = move.captured ? ' tomando ' + article(move.captured) + ' em ' : ' em ';
  return names[move.piece] + origin + takes + move.to + promotion;
}

function article(piece: Move['piece']) {
  return (piece === 'q' || piece === 'r' ? 'a ' : 'o ') + names[piece];
}

function recapture(move: Move) {
  return new Chess(move.after).moves({ verbose: true }).some(m => m.to === move.to && m.captured);
}

function practical(move: Move) {
  if (move.isKingsideCastle() || move.isQueensideCastle()) return 'Considere o ' + candidate(move) + ' para proteger o rei.';
  const after = new Chess(move.after);
  if (after.isCheckmate()) return 'Calcule ' + candidate(move) + '. Veja como o rei fica sem saída.';
  if (after.inCheck()) return 'Considere ' + candidate(move) + ' com xeque. Como eles vão responder?';
  if (move.captured) {
    const idea = recapture(move) ? 'Calcule a recaptura.' : 'Não há recaptura imediata nessa casa.';
    return 'Considere ' + candidate(move) + '. ' + idea;
  }
  return 'Calcule ' + candidate(move) + '. Qual seria a resposta mais forte deles?';
}

function relative(score: Score, sign: number) {
  return sign * ('cp' in score ? score.cp : Math.sign(score.mate) * 10000);
}

function situation(board: Chess, sign: number, score?: Score) {
  const pieces = board.board().flat();
  let material = 0, heavy = 0;
  for (const p of pieces) {
    if (!p) continue;
    material += values[p.type] * (p.color === 'w' ? 1 : -1);
    if (p.type !== 'p') heavy += values[p.type];
  }
  const phase = heavy <= 22 ? 'final' : heavy >= 52 && board.moveNumber() <= 12 ? 'abertura' : 'meio-jogo';
  const cp = score ? relative(score, sign) : 0;
  const tempo: Tempo = (board.inCheck() && sign === (board.turn() === 'w' ? 1 : -1)) || cp <= -140 ? 'defesa' : cp >= 140 ? 'iniciativa'
    : phase === 'abertura' ? 'desenvolvimento' : phase === 'final' ? 'técnica' : 'calma';
  return { fase: phase, ritmo: tempo, emXeque: board.inCheck(), saldoMaterial: sign ? sign * material : undefined };
}

function principle(guide: ReturnType<typeof situation>, reply?: Move) {
  if (guide.emXeque) return 'Resolva o xeque antes de pensar no contra-ataque.';
  if (reply?.san.endsWith('#')) return 'Procure um xeque que elimine todas as fugas.';
  if (reply?.isKingsideCastle() || reply?.isQueensideCastle()) return 'Proteja o rei e coloque a torre em jogo.';
  if (reply?.captured) return recapture(reply) ? 'Depois da recaptura, quem fica melhor?'
    : 'Qual peça deles você consegue tomar sem recaptura imediata?';
  if (reply && (Number(reply.to[1]) - Number(reply.from[1])) * (reply.color === 'w' ? 1 : -1) < 0) {
    return 'Considere recuar para reorganizar as peças.';
  }
  switch (guide.ritmo) {
    case 'defesa': return 'Respire. Identifique a ameaça antes de reagir.';
    case 'iniciativa': return 'Aproveite a vantagem. Procure lances que forcem uma resposta.';
    case 'desenvolvimento': return 'Desenvolva as peças pensando no controle do centro.';
    case 'técnica': return 'No final, compare a atividade dos dois reis.';
    case 'calma': return 'Sem pressa. Qual peça sua participa menos do jogo?';
  }
}

export function coachMove(local: Lesson, turn: Turn, scores?: Comparison): Lesson {
  if (turn.terminal || turn.tactic) return local;
  const board = new Chess(turn.after);
  const rival = local.role === 'opponent';
  const sign = local.role === 'neutral' ? 0 : (rival ? 1 : -1) * (board.turn() === 'w' ? 1 : -1);
  const position = situation(board, sign, scores?.after);
  const reply = rival && scores?.reply ? board.moves({ verbose: true }).find(m => m.lan === scores.reply) : undefined;
  const error = ['Erro grave', 'Erro', 'Imprecisão'].includes(local.grade);
  const attack = turn.facts.find(f => f.startsWith('A peça ataca'));
  let idea = local.comment;
  if (local.role === 'neutral') idea = local.announcement + ' ' + local.comment;
  else if (rival && position.emXeque) idea = 'Eles deram xeque. Compare as defesas antes de responder.';
  else if (!rival && error) idea = 'Respire. ' + (local.comment.includes('na mira') ? local.comment : 'Revise a ameaça que esse lance permitiu.');
  else if (attack) idea = attack.replace('A peça ataca', rival ? 'Eles pressionam' : 'Você pressiona');
  else if (local.history?.recapture || /troca/i.test(idea)) idea = 'Na troca, compare a atividade das peças que sobraram.';
  else if (rival && error && reply?.captured) idea = 'Eles deram uma chance. Calcule ' + candidate(reply) + '.';
  else if (turn.castle) idea = 'O roque protege o rei e ativa a torre.';
  else if (/centro/.test(idea)) idea = rival ? 'Eles disputam o centro. Confira quais casas ficaram sob pressão.' : 'Controlar o centro dá mais caminhos às suas peças.';
  else if (/fileira inicial/.test(idea)) idea = rival ? 'Eles desenvolvem uma peça e podem acelerar o ataque.' : 'Bom desenvolvimento. Evite mover a mesma peça sem necessidade.';
  else if (rival) idea = principle(position, reply);
  else if (position.emXeque) idea = 'Seu xeque ganha tempo para coordenar as peças.';
  else if (idea.startsWith('A peça mudou')) idea = 'Agora observe como eles podem responder.';
  const guidance: Guidance = { ...position, momento: 'lance', ideia: idea, opcao: reply && candidate(reply) };
  return { ...local, guidance, comment: idea };
}

// Endgame decisions require agreement between two deep searches on the
// same position. Neither a single swing nor the opponent's turn qualifies.
function decision(guide: ReturnType<typeof situation>, sign: number, samples: Evaluation[]) {
  if (samples.length < 2 || guide.emXeque || samples.some(s => s.depth < 16 || !s.outcome)) return;
  if (guide.fase === 'final' && samples.every(s => 'cp' in s.score && Math.abs(s.score.cp) <= 20 &&
      s.outcome!.white + s.outcome!.black <= 30)) return 'empate';
  if ((guide.saldoMaterial ?? 0) <= -7 && samples.every(s => relative(s.score, sign) <= -1000 &&
      (sign === 1 ? s.outcome!.black : s.outcome!.white) >= 990)) return 'abandono';
}

export function coachPause(fen: string, history: History, level: 1 | 2, current: Evaluation, previous?: Evaluation): Lesson | undefined {
  const board = new Chess(fen);
  if (board.isGameOver()) return;
  const reply = board.moves({ verbose: true }).find(m => m.lan === current.best);
  if (!reply) return;
  const sign = board.turn() === 'w' ? 1 : -1;
  const position = situation(board, sign, current.score);
  const choice = level === 2 && previous ? decision(position, sign, [previous, current]) : undefined;
  const option = candidate(reply);
  const idea = choice === 'empate' ? 'O final segue equilibrado. Vale considerar uma proposta de empate.'
    : choice === 'abandono' ? 'A desvantagem é decisiva. Se preferir, considere abandonar e revisar a partida.'
    : level === 1 ? principle(position, reply)
    : practical(reply);
  return {
    role: 'opponent', side: sign === 1 ? 'Pretas' : 'Brancas', title: '', announcement: '',
    grade: 'Sem avaliação', change: scoreLabel(current.score), history, opening: history.opening?.short,
    facts: reply.captured ? ['Existe uma captura legal de ' + names[reply.captured] + ' em ' + reply.to + '.',
      recapture(reply) ? 'Há recaptura legal.' : 'Não há recaptura imediata nessa casa.'] : [],
    comment: idea, guidance: { ...position, momento: level === 1 ? 'pista' : 'plano',
      ideia: idea, opcao: level === 2 && !choice ? option : undefined, decisao: choice },
  };
}
