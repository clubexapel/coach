import type { Lesson } from './coach';

// Only locally chosen cues may reach the v4 interpreter. Keep them out of
// the coach's prose, prompt history and the compatibility speech model.
type Cue = 'playful' | 'excited' | 'softly' | 'whispering' | 'laughing' | 'chuckling'
  | 'slowly' | 'menacing' | 'drum roll' | 'heartbeat' | 'bell ringing'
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

  const guide = lesson.guidance;
  const analysis = guide?.analise;
  // Stage the choice and its consequence separately. Avoid laughing at
  // a learner's mistake or treating a poisoned piece as a free gift.
  if (analysis?.tipo === 'armadilha') {
    return { lead: 'whispering', point: 'menacing', payoff: 'excited' };
  }
  if (analysis?.tipo === 'correção') {
    return { lead: grade === 'Erro grave' ? 'sharp exhale' : 'softly', point: 'slowly', payoff: 'softly' };
  }
  if (guide && guide.momento !== 'lance') {
    if (guide.decisao) return { lead: 'softly', point: 'pause' };
    if (guide.momento === 'pista') return guide.ritmo === 'defesa'
      ? { lead: 'slowly', point: 'softly' } : { lead: 'whispering', point: 'playful' };
    if (/mate|sem saída/.test(lesson.comment)) return { lead: 'drum roll', point: 'excited' };
    if (guide.ritmo === 'defesa') return { lead: 'softly', point: 'slowly' };
    return { lead: 'playful', point: guide.ritmo === 'iniciativa' ? 'excited' : 'pause' };
  }
  if (grade === 'Xeque-mate') {
    if (own) return { lead: 'excited', end: 'applause' };
    return rival ? { lead: 'softly' } : { point: 'excited' };
  }
  if (grade === 'Empate') return { lead: 'softly', point: 'pause' };
  if (analysis?.tipo === 'resposta' && analysis.linha[0]?.endsWith(', mate')) {
    return { lead: 'heartbeat', point: 'excited' };
  }
  if (grade === 'Erro grave' || grade === 'Erro') {
    if (rival && grade === 'Erro grave') {
      // Reserve laughter for a major opposing slip, never the learner.
      const queen = /\bdama\b/i.test(lesson.comment) && !history?.recapture && !history?.trade;
      return { lead: queen ? 'laughing' : 'chuckling', point: 'excited' };
    }
    return { lead: grade === 'Erro grave' && own ? 'sharp exhale' : undefined, point: 'softly' };
  }
  if (tactic) return { lead: 'playful', point: 'whispering', payoff: 'excited' };
  if (grade === 'Imprecisão') return { lead: 'softly', point: 'slowly' };
  if (san.includes('=')) return { lead: 'gasping', point: 'excited', end: own ? 'crowd cheering' : undefined };
  if (san.endsWith('+')) return rival ? { lead: 'gasping', point: 'softly' } : { lead: 'excited', point: 'playful' };
  if (history?.recapture || history?.trade) return { lead: 'playful', point: 'slowly' };
  if (history?.newOpening) return { lead: 'bell ringing', point: 'playful' };
  if (grade === 'Excelente' && own) return { lead: 'excited', point: 'playful' };
  if (guide?.ritmo === 'defesa') return { lead: 'softly', point: 'slowly' };
  if (rival && /ameaça|ataca|na mira|xeque/i.test(lesson.comment)) return { lead: 'whispering', point: 'excited' };
  if (guide?.ritmo === 'iniciativa') return { lead: 'playful', point: 'excited' };

  const styles: Delivery[] = [
    { lead: 'playful', point: 'pause' }, { lead: 'softly', point: 'playful' },
    { lead: 'slowly', point: 'excited' }, { lead: 'playful', point: 'softly' },
  ];
  return styles[line.length % styles.length]!;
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
    // Direct the actual clauses, never the comma after the player's name.
    // A second boundary can carry the payoff of a three-part tactic.
    const phrase = address ? line.replace(/^./, c => c.toLowerCase()) : line;
    const breaks = [...phrase.matchAll(/(?<=[.!?;,])\s+|\s+(?=mas |porque |então |assim |para |se |com xeque|e (?:ganha|ameaça|ataca|toma|dá) )/gi)]
      .filter(m => m.index >= 7 && phrase.length - m.index >= 6);
    const sentences = breaks.filter(m => /[.!?;]/.test(phrase[m.index - 1]!));
    const points = sentences.length >= 2 || (!tags.payoff && sentences.length) ? sentences : breaks;
    const first = points[0]?.index;
    const last = points.at(-1)?.index;
    let directed = phrase;
    if (tags.payoff && last !== undefined && first !== undefined && last - first >= 7) {
      directed = directed.slice(0, last) + ' ' + cue(tags.payoff) + directed.slice(last + 1);
    }
    if (tags.point && first !== undefined) {
      directed = directed.slice(0, first) + ' ' + cue(tags.point) + directed.slice(first + 1);
    }
    return cue(tags.lead ?? tags.point) + (address ? address + ', ' : '') +
      pronounce(directed) + (tags.end ? ' [' + tags.end + ']' : '');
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
