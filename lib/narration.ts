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

const instructions = `Você é o treinador pessoal de xadrez do aluno. Fale em português brasileiro natural, com 6 a 15 palavras.
Dê UMA ideia útil em voz alta. Não leia o cartão, nem repita nota, lance, nome ou fala anterior.
Continue o raciocínio do histórico. Avaliação positiva favorece brancas. Saldo material é do aluno.
No lance do aluno, use "você", ensine a causa ou o princípio e corrija erros com calma.
No lance adversário use "eles", explique a intenção provável como hipótese baseada em fatos, sem ler mentes.
Autor desconhecido: mencione só a cor. Não confunda recaptura com peça perdida. Cite aberturas apenas se identificadas.
Em "pista", o aluno está pensando. Faça uma pergunta concreta, sem revelar lance nem repetir a explicação anterior.
Sem variantes. Não sugira um lance concreto. O motor local cuida disso.
Ajuste o tom ao ritmo. Com iniciativa, encoraje precisão e agressividade. Sob pressão, ajude a respirar e reorganizar.
Não invente peças, casas, ameaças ou jogadas. Nunca sugira empate ou abandono. Retorne só a fala, sem marcação.`;

export function validComment(text: unknown, lesson: Lesson): text is string {
  if (typeof text !== 'string' || text.length < 12 || text.length > 132 ||
      text.split(/\s+/).length > 17 || /[<>\[\]{}*#\n\r]|https?:|\d[.,]\d|[+-]\d/i.test(text)) return false;
  if (lesson.role === 'neutral' && /(?:você|\bseu lance|\bsua peça|\bteu lance)/i.test(text)) return false;
  if (lesson.role === 'opponent' && /(?:você (?:jogou|moveu|levou|errou|fez)|\bseu lance)/i.test(text)) return false;
  if (lesson.history?.recapture || lesson.facts.some(f => /troca/i.test(f)) ||
      !lesson.facts.some(f => f.includes('ganha material na casa'))) {
    if (/pendurad|sem defesa|desprotegid|de graça|entregou/i.test(text)) return false;
  }
  if (/(abertura|gambito|siciliana|italiana|espanhola)/i.test(text) && !lesson.opening) return false;
  if (lesson.facts.some(f => f.startsWith('Não há recaptura')) && /retom|recaptur|troca/i.test(text)) return false;
  const guide = lesson.guidance;
  const facts = [lesson.announcement, ...lesson.facts, guide?.opcao, guide?.ideia].join(' ');
  if (/abandon|desist|rend[aie]|empate|empatad|entregue a partida|jogue a toalha|resign/i.test(text)) return false;
  if (guide?.momento === 'pista' && /\b[a-h][1-8]\b/i.test(text)) return false;
  if (guide?.momento === 'pista' && !text.endsWith('?')) return false;
  if (guide && /\b(jogue|mova|avance|recue|capture|responda|experimente|tente)\b/i.test(text)) return false;
  if (lesson.history?.recent.some(p => p.comment === text)) return false;
  if (/(?:\b(?:jogue|mova|avance|recue|capture|responda|experimente|considere|tente|calcule)\b)[^.!?]*\b[a-h][1-8]\b/i.test(text) &&
      (!guide?.opcao || !text.toLowerCase().includes(guide.opcao))) return false;
  if ((text.match(/\b[a-h][1-8]\b/gi) ?? []).some(s => !facts.includes(s.toLowerCase()))) return false;
  if (/(excelente|ótimo lance|bom lance|parabéns)/i.test(text) && !['Excelente', 'Bom lance', 'Xeque-mate'].includes(lesson.grade)) return false;
  if (/\b(erro|imprecisão|equívoco)\b/i.test(text) && ['Excelente', 'Bom lance'].includes(lesson.grade)) return false;
  if (/\b(mate|xeque)\b/i.test(text) && !/mate|xeque|M\d/i.test(facts + lesson.change)) return false;
  return !/\b(deveria|melhor seria|Stockfish)\b/i.test(text);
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
        treino: lesson.guidance,
        autor: { self: 'aluno', opponent: 'adversário', neutral: 'desconhecido' }[lesson.role],
        corDoLance: lesson.side, lance: lesson.announcement, classificacao: lesson.grade,
        avaliacaoBrancas: lesson.change, fatos: lesson.facts, observacao: lesson.comment,
      }),
    }],
  };
}

export async function wording(lesson: Lesson, key: string, signal: AbortSignal, timeout = lesson.guidance?.momento === 'lance' ? 3200 : 5000) {
  const response = await fetch(routerHost + '/api/v1/responses', {
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    body: JSON.stringify(requestFor(lesson)),
  });
  if (!response.ok) throw new Error('OpenRouter (' + response.status + ')');
  const data = await response.json();
  const text = data.output?.find((item: {type:string}) => item.type === 'message')?.content
    ?.find((part: {type:string}) => part.type === 'output_text')?.text?.trim();
  if (!validComment(text, lesson)) throw new Error('Invalid coaching text');
  return text;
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

export function speechRequest(lesson: Lesson, name: string, voice: Omit<Voice, 'token'> = { id: roger, bitrate: 192, dialogue: true }) {
  const endpoint = voice.dialogue ? '/v1/text-to-dialogue' : '/v1/text-to-speech/' + voice.id;
  const text = spokenLesson(name, lesson, voice.dialogue);
  const body = voice.dialogue
    ? { inputs: [{ text, voice_id: voice.id }], model_id: 'eleven_v4', language_code: 'pt',
        settings: { stability, similarity } }
    : { text, model_id: 'eleven_multilingual_v2',
        voice_settings: { stability, similarity_boost: similarity } };
  return { url: elevenHost + endpoint + '?output_format=mp3_44100_' + voice.bitrate, body };
}

export function voiceFallback(voice: Omit<Voice, 'token'>, reason: string) {
  if (voice.id === roger && /voice_not_found|voice.not.found|voice_not_available/i.test(reason)) {
    return { ...voice, id: libraryRoger };
  }
  if (voice.bitrate === 192 && /192|bitrate|output.format|audio.quality/i.test(reason)) {
    return { ...voice, bitrate: 128 as const };
  }
  if (voice.dialogue && /model|eleven_v4|dialogue|missing_permissions|unsupported.voice/i.test(reason)) {
    return { ...voice, dialogue: false };
  }
}

export async function synthesize(lesson: Lesson, name: string, key: string, signal: AbortSignal): Promise<Blob> {
  const voice = await voiceFor(key);
  signal.throwIfAborted();
  // Only retry explicit format/model rejections. Never retry ambiguous timeouts,
  // rate limits or server failures, which may already have incurred a charge.
  for (;;) {
    const { url, body } = speechRequest(lesson, name, voice);
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
      body: JSON.stringify(body),
    });
    if (response.ok) return response.blob();
    if ([400, 401, 403, 404, 422].includes(response.status)) {
      const fallback = voiceFallback(voice, await response.text());
      if (fallback) {
        Object.assign(voice, fallback);
        continue;
      }
    }
    throw new Error('ElevenLabs (' + response.status + '). Confira a chave, a voz e os créditos.');
  }
}

// Only the trainer may rewrite its own words. Cards never reach this path.
export async function finalizeLesson(lesson: Lesson, signal: AbortSignal, useRouter: boolean) {
  // A proven refutation needs no model round trip or paraphrase.
  if (!useRouter || lesson.tactic || lesson.guidance?.momento === 'plano' ||
      lesson.grade === 'Xeque-mate' || lesson.grade === 'Empate') return lesson;
  const settings = await loadSettings();
  if (!settings?.openRouterApiKey || !settings.displayName.trim() || !settings.elevenLabsApiKey) return lesson;
  try {
    const comment = await wording(lesson, settings.openRouterApiKey, signal);
    return { ...lesson, comment };
  } catch {
    signal.throwIfAborted();
    return lesson;
  }
}

export async function prepareSpeech(lesson: Lesson, signal: AbortSignal, useName: boolean) {
  const settings = await loadSettings();
  const name = settings?.displayName.trim();
  const key = settings?.elevenLabsApiKey;
  if (!name || !key) throw new Error('Configure seu nome e a chave da ElevenLabs para ouvir os lances.');
  return synthesize(lesson, useName ? name : '', key, signal);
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
