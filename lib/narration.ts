import type { Lesson } from './coach';
import { loadSettings } from './settings';

export const elevenHost = 'https://api.elevenlabs.io';
export const routerHost = 'https://openrouter.ai';
const model = 'openai/gpt-6.2-sol';
const fallbackVoice = 'SAz9YHcvj6GT2YYXdXww';

const instructions = `Você é um treinador de xadrez brasileiro conversando com um aluno.
Comente o último lance em uma frase curta e natural de até 20 palavras. Explique uma consequência concreta do lance e por que a avaliação faz sentido.
Use apenas os fatos fornecidos. A pontuação positiva favorece as brancas. Use a perspectiva informada. Quando o lance é do aluno, fale diretamente com ele. Quando é do adversário, não atribua o lance ao aluno. Se a cor do aluno for desconhecida, fale apenas das brancas e pretas.
Fale do lance já feito. Não indique próximos lances, variantes ou coordenadas novas. Evite elogio vazio, frases feitas, números de avaliação e jargão.
Não use nomes. A narração já identifica o jogador, o lance e a classificação. Retorne só o comentário, sem repetir esses dados, sem marcação nem aspas.`;

function validComment(text: unknown, lesson: Lesson): text is string {
  if (typeof text !== 'string' || text.length < 12 || text.length > 148 ||
      text.split(/\s+/).length > 24 || /[<>\[\]{}*#\n\r]|https?:|\d[.,]\d|[+-]\d/i.test(text)) return false;
  if (lesson.role === 'neutral' && /(?:você|\bseu lance|\bsua peça|\bteu lance)/i.test(text)) return false;
  if (lesson.role === 'opponent' && /(?:você (?:jogou|moveu|levou|errou|fez)|\bseu lance)/i.test(text)) return false;
  const facts = lesson.announcement + ' ' + lesson.facts.join(' ');
  if ((text.match(/\b[a-h][1-8]\b/gi) ?? []).some(s => !facts.includes(s.toLowerCase()))) return false;
  if (/(excelente|ótimo lance|bom lance|parabéns)/i.test(text) && !['Excelente', 'Bom lance', 'Xeque-mate'].includes(lesson.grade)) return false;
  if (/\b(erro|imprecisão|equívoco)\b/i.test(text) && ['Excelente', 'Bom lance'].includes(lesson.grade)) return false;
  if (/\b(mate|xeque)\b/i.test(text) && !/mate|xeque|M\d/i.test(facts + lesson.change)) return false;
  return !/\b(jogue|deveria|recomendo|próximo lance|melhor seria|responda|Stockfish)\b/i.test(text);
}

async function wording(lesson: Lesson, key: string, signal: AbortSignal) {
  if (!key || lesson.grade === 'Sem avaliação') return lesson.comment;
  try {
    const response = await fetch(routerHost + '/api/v1/chat/completions', {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(5500)]),
      body: JSON.stringify({
        model, reasoning: { effort: 'medium', exclude: true }, max_tokens: 768,
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: JSON.stringify({
            autor: { self: 'aluno', opponent: 'adversário', neutral: 'desconhecido' }[lesson.role],
            corDoLance: lesson.side, lance: lesson.announcement, classificacao: lesson.grade,
            avaliacaoBrancas: lesson.change, fatos: lesson.facts, observacao: lesson.comment,
          }) },
        ],
      }),
    });
    if (response.ok) {
      const text = (await response.json()).choices?.[0]?.message?.content?.trim();
      if (validComment(text, lesson)) return text;
    }
  } catch {
    signal.throwIfAborted();
  }
  return lesson.comment;
}

// Prefer a Brazilian Portuguese voice from the user's library. Restricted
// TTS-only keys can still use a multilingual preset without voices_read.
type Voice = { token: string; id: string; bitrate: 192 | 128; dialogue: boolean };
let cachedVoice: Voice | undefined;
async function voiceFor(key: string, signal: AbortSignal) {
  const token = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).join('.');
  if (cachedVoice?.token === token) return cachedVoice;
  let id = fallbackVoice;
  try {
    const response = await fetch(elevenHost + '/v2/voices?page_size=100', {
      headers: { 'xi-api-key': key }, redirect: 'error', credentials: 'omit',
      signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
    });
    if (response.ok) {
      const voices: { voice_id: string; labels?: Record<string, string> }[] = (await response.json()).voices;
      const usable = voices.filter(v => /^[a-zA-Z0-9_-]+$/.test(v.voice_id));
      const brazilian = usable.filter(v => /brazil|brasil|pt[-_]br/i.test(
        [v.labels?.accent, v.labels?.language, v.labels?.locale].join(' ')));
      const coach = brazilian.find(v => /convers|educat|professor|coach|friendly|warm/i.test(
        [v.labels?.use_case, v.labels?.descriptive, v.labels?.description].join(' ')));
      id = coach?.voice_id ?? brazilian[0]?.voice_id ?? usable.find(v => v.labels?.language === 'pt')?.voice_id ?? id;
    }
  } catch {
    signal.throwIfAborted();
  }
  cachedVoice = { token, id, bitrate: 192, dialogue: true };
  return cachedVoice;
}

const files = ['á', 'bê', 'cê', 'dê', 'é', 'efe', 'gê', 'agá'];
const ranks = ['um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito'];

export function spokenLesson(name: string, lesson: Lesson) {
  const address = lesson.role === 'opponent' ? '' : name.replace(/[\[\]<>]/g, '').trim();
  const move = address ? lesson.announcement.replace(/^./, c => c.toLowerCase()) : lesson.announcement;
  const verdict = {
    'Excelente': ' Excelente!', 'Bom lance': ' Bom lance.', 'Imprecisão': ' Foi uma imprecisão.',
    'Erro': ' Esse lance foi um erro.', 'Erro grave': ' Aqui houve um erro grave.',
    'Xeque-mate': ' Xeque-mate!', 'Empate': ' A partida terminou empatada.', 'Sem avaliação': '',
  }[lesson.grade];
  const text = (move + verdict + ' ' + lesson.comment)
    .replace(/\b([a-h])([1-8])\b/gi, (_, file: string, rank: string) =>
      files[file.toLowerCase().charCodeAt(0) - 97] + ' ' + ranks[Number(rank) - 1]);
  return address ? address + ', ' + text : text;
}

async function synthesize(text: string, key: string, voice: Voice, signal: AbortSignal): Promise<Blob> {
  // Only retry explicit format/model rejections. Never retry ambiguous timeouts,
  // rate limits or server failures, which may already have incurred a charge.
  for (;;) {
    const endpoint = voice.dialogue ? '/v1/text-to-dialogue' : '/v1/text-to-speech/' + voice.id;
    const body = voice.dialogue
      ? { inputs: [{ text, voice_id: voice.id }], model_id: 'eleven_v4', language_code: 'pt' }
      : { text, model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.42, similarity_boost: 0.78, style: 0.15, use_speaker_boost: true } };
    const response = await fetch(elevenHost + endpoint + '?output_format=mp3_44100_' + voice.bitrate, {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
      body: JSON.stringify(body),
    });
    if (response.ok) return response.blob();
    if ([400, 401, 403, 404, 422].includes(response.status)) {
      const reason = await response.text();
      if (voice.bitrate === 192 && /192|bitrate|output.format|audio.quality/i.test(reason)) {
        voice.bitrate = 128;
        continue;
      }
      if (voice.dialogue && /model|eleven_v4|dialogue|missing_permissions|unsupported.voice/i.test(reason)) {
        voice.dialogue = false;
        continue;
      }
    }
    throw new Error('ElevenLabs (' + response.status + '). Confira a chave, a voz e os créditos.');
  }
}

// Finalize the words once. Speech synthesis and rendering share the result.
export async function finalizeLesson(lesson: Lesson, signal: AbortSignal, useRouter: boolean) {
  if (!useRouter) return lesson;
  const settings = await loadSettings();
  if (!settings?.openRouterApiKey || !settings.displayName.trim() || !settings.elevenLabsApiKey) return lesson;
  const comment = await wording(lesson, settings.openRouterApiKey, signal);
  return { ...lesson, comment };
}

export async function prepareSpeech(lesson: Lesson, signal: AbortSignal, useName: boolean) {
  const settings = await loadSettings();
  const name = settings?.displayName.trim();
  const key = settings?.elevenLabsApiKey;
  if (!name || !key) throw new Error('Configure seu nome e a chave da ElevenLabs para ouvir os lances.');
  const voice = await voiceFor(key, signal);
  signal.throwIfAborted();
  return synthesize(spokenLesson(useName ? name : '', lesson), key, voice, signal);
}

export async function playSpeech(clip: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  const url = URL.createObjectURL(clip);
  const audio = new Audio(url);
  const limit = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
  let cancel: () => void = () => {};
  try {
    limit.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error('Não foi possível reproduzir o áudio.'));
      cancel = () => reject(limit.reason);
      limit.addEventListener('abort', cancel, { once: true });
      audio.play().catch(reject);
    });
  } finally {
    limit.removeEventListener('abort', cancel);
    audio.pause();
    URL.revokeObjectURL(url);
  }
}
