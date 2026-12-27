import type { Lesson } from './coach';
import { loadSettings } from './settings';
import { spokenLesson } from './delivery';
export { spokenLesson } from './delivery';

export const elevenHost = 'https://api.elevenlabs.io';
export const routerHost = 'https://openrouter.ai';
const model = 'openai/gpt-6.2-sol';
// Roger — Laid-Back, Casual, Resonant. The first ID matches the premade
// voice in the reference export. The second is its Voice Library entry.
const roger = 'CwhRBWXzGAHq8TQ4Fs17';
const libraryRoger = 'XAezqB2SuTKEhjCMe7Oy';
const stability = 0.5;
const similarity = 0.75;

const instructions = `Você é um treinador de xadrez brasileiro que acompanha esta partida desde o primeiro lance observado.
Continue a conversa com uma frase de 4 a 9 palavras. Conecte o lance à ideia anterior e explique a consequência mais importante.
Se a abertura ou gambito acabou de ser identificado, cite seu nome em português e a ideia, sem adivinhar uma variante.
Considere recapturas e a troca completa. Não chame uma peça de pendurada só porque pode ser recapturada.
Use o histórico em SAN e os fatos verificados. Avaliação positiva favorece as brancas. A nota é de quem jogou.
Para o aluno use “você”. Para o adversário use “eles”. Se o autor for desconhecido, cite somente a cor.
Cite ameaças já visíveis quando confirmadas. Não invente variantes ou casas nem prescreva o próximo lance.
A voz já vai anunciar quem jogou e a jogada. Evite repetir o anúncio, nomes, notas, números de avaliação e comentários anteriores.
Retorne somente o comentário, sem marcação.`;

function validComment(text: unknown, lesson: Lesson): text is string {
  if (typeof text !== 'string' || text.length < 12 || text.length > 100 ||
      text.split(/\s+/).length > 12 || /[<>\[\]{}*#\n\r]|https?:|\d[.,]\d|[+-]\d/i.test(text)) return false;
  if (lesson.role === 'neutral' && /(?:você|\bseu lance|\bsua peça|\bteu lance)/i.test(text)) return false;
  if (lesson.role === 'opponent' && /(?:você (?:jogou|moveu|levou|errou|fez)|\bseu lance)/i.test(text)) return false;
  if (lesson.history?.recapture || lesson.facts.some(f => /troca/i.test(f)) ||
      !lesson.facts.some(f => f.includes('ganha material na casa'))) {
    if (/pendurad|sem defesa|desprotegid|de graça|entregou/i.test(text)) return false;
  }
  if (/(abertura|gambito|siciliana|italiana|espanhola)/i.test(text) && !lesson.opening) return false;
  const facts = lesson.announcement + ' ' + lesson.facts.join(' ');
  if ((text.match(/\b[a-h][1-8]\b/gi) ?? []).some(s => !facts.includes(s.toLowerCase()))) return false;
  if (/(excelente|ótimo lance|bom lance|parabéns)/i.test(text) && !['Excelente', 'Bom lance', 'Xeque-mate'].includes(lesson.grade)) return false;
  if (/\b(erro|imprecisão|equívoco)\b/i.test(text) && ['Excelente', 'Bom lance'].includes(lesson.grade)) return false;
  if (/\b(mate|xeque)\b/i.test(text) && !/mate|xeque|M\d/i.test(facts + lesson.change)) return false;
  return !/\b(jogue|deveria|recomendo|próximo lance|melhor seria|responda|Stockfish)\b/i.test(text);
}

export function requestFor(lesson: Lesson) {
  const game = lesson.history;
  const prior = game?.recent.flatMap(ply => [
    { role: 'user', content: ply.move },
    { role: 'assistant', content: ply.comment },
  ]) ?? [];
  return {
    model, service_tier: 'priority', reasoning: { effort: 'high' }, max_output_tokens: 1024,
    // OpenRouter Responses is stateless. Feed back the actual conversation
    // and full observed move sequence, with an opaque per-game session ID.
    session_id: game?.thread, store: false, instructions,
    input: [...prior, {
      role: 'user', content: JSON.stringify({
        partida: game?.line.join(' '), abertura: game?.opening, novaAbertura: game?.newOpening,
        recaptura: game?.recapture, troca: game?.trade,
        autor: { self: 'aluno', opponent: 'adversário', neutral: 'desconhecido' }[lesson.role],
        corDoLance: lesson.side, lance: lesson.announcement, classificacao: lesson.grade,
        avaliacaoBrancas: lesson.change, fatos: lesson.facts, observacao: lesson.comment,
      }),
    }],
  };
}

async function wording(lesson: Lesson, key: string, signal: AbortSignal) {
  if (!key || lesson.grade === 'Sem avaliação') return lesson.comment;
  try {
    const response = await fetch(routerHost + '/api/v1/responses', {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(1600)]),
      body: JSON.stringify(requestFor(lesson)),
    });
    if (response.ok) {
      const data = await response.json();
      const text = data.output?.find((item: {type:string}) => item.type === 'message')?.content
        ?.find((part: {type:string}) => part.type === 'output_text')?.text?.trim();
      if (validComment(text, lesson)) return text;
    }
  } catch {
    signal.throwIfAborted();
  }
  return lesson.comment;
}

// Remember only explicit capability rejections for this key. Roger has a
// stable ID, so the first move needs no extra request to list voices.
type Voice = { token: string; id: string; bitrate: 192 | 128; dialogue: boolean };
let cachedVoice: Voice | undefined;
async function voiceFor(key: string) {
  const token = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).join('.');
  if (cachedVoice?.token !== token) cachedVoice = { token, id: roger, bitrate: 192, dialogue: true };
  return cachedVoice;
}

async function synthesize(lesson: Lesson, name: string, key: string, voice: Voice, signal: AbortSignal): Promise<Blob> {
  // Only retry explicit format/model rejections. Never retry ambiguous timeouts,
  // rate limits or server failures, which may already have incurred a charge.
  for (;;) {
    const endpoint = voice.dialogue ? '/v1/text-to-dialogue' : '/v1/text-to-speech/' + voice.id;
    const text = spokenLesson(name, lesson, voice.dialogue);
    const body = voice.dialogue
      ? { inputs: [{ text, voice_id: voice.id }], model_id: 'eleven_v4', language_code: 'pt',
          settings: { stability, similarity } }
      : { text, model_id: 'eleven_multilingual_v2',
          voice_settings: { stability, similarity_boost: similarity } };
    const response = await fetch(elevenHost + endpoint + '?output_format=mp3_44100_' + voice.bitrate, {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
      body: JSON.stringify(body),
    });
    if (response.ok) return response.blob();
    if ([400, 401, 403, 404, 422].includes(response.status)) {
      const reason = await response.text();
      if (voice.id === roger && /voice_not_found|voice.not.found|voice_not_available/i.test(reason)) {
        voice.id = libraryRoger;
        continue;
      }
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
  // A proven refutation needs no model round trip or paraphrase.
  if (!useRouter || lesson.tactic || lesson.grade === 'Xeque-mate') return lesson;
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
  const voice = await voiceFor(key);
  signal.throwIfAborted();
  return synthesize(lesson, useName ? name : '', key, voice, signal);
}

export async function playSpeech(clip: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  const url = URL.createObjectURL(clip);
  const audio = new Audio(url);
  audio.preservesPitch = true;
  audio.playbackRate = 1.25;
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
