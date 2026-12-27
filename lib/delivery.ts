import type { Lesson } from './coach';

// Only locally chosen cues may reach the v4 interpreter. Keep them out of
// the coach's prose, prompt history and the compatibility speech model.
type Cue = 'playful' | 'excited' | 'softly' | 'whispering' | 'laughing' | 'chuckling'
  | 'sharp exhale' | 'gasping' | 'pause' | 'applause' | 'crowd cheering';
interface Delivery {
  lead?: Cue;
  point?: Cue;
  payoff?: Cue;
  end?: Cue;
}

function delivery(lesson: Lesson): Delivery {
  const { role, grade, history, tactic } = lesson;
  const line = history?.line ?? [];
  const san = line.at(-1) ?? '';
  const own = role === 'self';
  const rival = role === 'opponent';

  if (lesson.guidance && lesson.guidance.momento !== 'lance') {
    if (lesson.guidance.decisao || lesson.guidance.ritmo === 'defesa') return { lead: 'softly', point: 'pause' };
    if (lesson.guidance.momento === 'pista') return { lead: 'whispering' };
    return { lead: 'playful', point: lesson.guidance.ritmo === 'iniciativa' ? 'excited' : 'pause' };
  }
  if (grade === 'Xeque-mate') {
    if (own) return { lead: 'excited', end: 'applause' };
    return rival ? { lead: 'softly' } : { point: 'excited' };
  }
  if (grade === 'Empate') return { point: 'softly' };
  if (grade === 'Erro grave' || grade === 'Erro') {
    if (rival && grade === 'Erro grave') {
      // Reserve laughter for a major opposing slip, never the learner.
      const queen = /\bdama\b/i.test(lesson.comment) && !history?.recapture && !history?.trade;
      return { lead: queen ? 'laughing' : 'chuckling', point: 'excited' };
    }
    return { lead: grade === 'Erro grave' && own ? 'sharp exhale' : undefined, point: 'softly' };
  }
  if (tactic) return { lead: 'playful', point: 'whispering', payoff: 'excited' };
  if (grade === 'Imprecisão') return { point: 'softly' };
  if (san.includes('=')) return { lead: 'gasping', point: 'excited', end: own ? 'crowd cheering' : undefined };
  if (history?.recapture || history?.trade) return { point: 'playful' };
  if (history?.newOpening) return { lead: 'playful', point: 'pause' };
  if (san.endsWith('+')) return { point: 'excited' };
  if (grade === 'Excelente' && own) return { point: 'excited' };
  if (rival && /ameaça|ataca|na mira/i.test(lesson.comment)) return { point: 'whispering' };

  // Vary ordinary plies without making every quiet move a celebration.
  if (line.length % 4 === 0) return { lead: 'playful' };
  if (line.length % 4 === 2) return { point: 'softly' };
  return {};
}

const files = ['á', 'bê', 'cê', 'dê', 'é', 'efe', 'gê', 'agá'];
const ranks = ['um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito'];
const clean = (text: string) => text.replace(/\[[^\]]*\]|[\[\]<>]/g, '').replace(/\s+/g, ' ').trim();
const cue = (tag?: Cue) => tag ? `[${tag}] ` : '';

function pronounce(text: string) {
  return text.replace(/\b([a-h])([1-8])\b/gi, (_, file: string, rank: string) =>
    files[file.toLowerCase().charCodeAt(0) - 97] + ' ' + ranks[Number(rank) - 1]);
}

export function spokenLesson(name: string, lesson: Lesson, expressive = false) {
  const tags = expressive ? delivery(lesson) : {};
  const address = lesson.role === 'opponent' ? '' : clean(name);
  if (lesson.guidance) {
    const line = clean(lesson.comment);
    const body = address ? address + ', ' + line.replace(/^./, c => c.toLowerCase()) : line;
    const directed = tags.lead && tags.point ? body.replace(/([,!.?])\s+/, '$1 ' + cue(tags.point)) : body;
    return cue(tags.lead ?? tags.point) + pronounce(directed) + (tags.end ? ' [' + tags.end + ']' : '');
  }
  const announcement = clean(lesson.announcement);
  const move = address ? announcement.replace(/^./, c => c.toLowerCase()) : announcement;
  const point = lesson.grade === 'Xeque-mate' ? 'Xeque-mate!' : lesson.grade === 'Empate' ? 'Empate.'
    : clean(lesson.comment).split(/(?<=[.!?])\s+/).find(line => line.split(/\s+/).length <= 11)
      ?? (lesson.grade === 'Sem avaliação' ? '' : lesson.grade + '.');
  const actor = lesson.role === 'self' ? 'Você ' : lesson.role === 'opponent' ? 'Eles ' : '';
  const join = actor && point.startsWith(actor) && move.endsWith('.');
  const first = join ? move.slice(0, -1) + ' e' : move;
  let last = join ? point.slice(actor.length) : point;
  if (tags.payoff) last = last.replace(/,\s+/, ', ' + cue(tags.payoff));
  const text = pronounce(first + (last ? ' ' + cue(tags.point) + last : ''));
  return cue(tags.lead) + (address ? address + ', ' : '') + text + (tags.end ? ' [' + tags.end + ']' : '');
}
