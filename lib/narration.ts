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

const instructions = `Você é o treinador de xadrez do aluno. Português brasileiro falado. Seja incisivo, preciso e breve.
Dê um plano para vencer, com uma causa concreta. Evite conselhos genéricos. Não leia a nota nem repita a última fala.
Avaliação positiva favorece brancas. Saldo material é do aluno. Quem acabou de jogar é o autor. A linha começa com a OUTRA cor.
Se houver treino.analise, explique a linha calculada em duas frases curtas, idealmente 16 a 22 palavras. Inclua as casas de alvos.
Use a ação da fala de referência. Explique POR QUE funciona: defensor que sai, linha aberta, ameaça ou troca concreta.
Em resposta, indique o primeiro lance para o aluno. Em continuação, diga o que eles podem fazer e como responder se acontecer.
Em correção, mostre como eles podem punir o erro e como resistir. Uma alternativa anterior só cabia antes.
Em armadilha, explique por que NÃO tomar, a punição de seAceitar e o lance melhor da linha principal. Não confunda as linhas.
Não trate possibilidades como certezas. Use só as peças, casas e lances verificados. Não invente uma intenção, vantagem, mate ou ganho.
Sem análise, use até 15 palavras. Para autor desconhecido, mencione só a cor. Não confunda recaptura com perda de peça.
Em "pista", faça uma pergunta específica, sem revelar a jogada. Se citar uma abertura, use só a identificada.
Com iniciativa, explore a fraqueza. Sob pressão, seja firme e calmo. Não sugira abandono ou empate.
Sem notação SAN, nomes, aspas, tags ou números de avaliação. Retorne só a fala.`;

export function validComment(text: unknown, lesson: Lesson): text is string {
  const analysis = lesson.guidance?.analise;
  if (typeof text !== 'string' || text.length < 12 || text.length > (analysis ? 215 : 132) ||
      text.split(/\s+/).length > (analysis ? 34 : 17) || /[<>\[\]{}*#\n\r]|https?:|\d[.,]\d|[+-]\d/i.test(text)) return false;
  if (lesson.role === 'neutral' && /(?:você|\bseu lance|\bsua peça|\bteu lance)/i.test(text)) return false;
  if (lesson.role === 'opponent' && /(?:você (?:jogou|moveu|levou|errou|fez)|\bseu lance)/i.test(text)) return false;
  if (analysis?.tipo !== 'armadilha' && (lesson.history?.recapture || lesson.facts.some(f => /troca/i.test(f)) ||
      !lesson.facts.some(f => f.includes('ganha material na casa')))) {
    if (/pendurad|sem defesa|desprotegid|de graça|entregou/i.test(text)) return false;
  }
  if (/(abertura|gambito|siciliana|italiana|espanhola)/i.test(text) && !lesson.opening) return false;
  if (lesson.facts.some(f => f.startsWith('Não há recaptura')) && /retom|recaptur|troca/i.test(text)) return false;
  const guide = lesson.guidance;
  const facts = [lesson.announcement, ...lesson.facts, guide?.opcao, guide?.ideia, analysis?.motivo,
    ...(analysis?.linha ?? []), ...(analysis?.seAceitar ?? []), analysis?.alternativaAnterior].join(' ');
  if (analysis) {
    const words = text.toLowerCase();
    const squares: string[] = words.match(/\b[a-h][1-8]\b/g) ?? [];
    if (!analysis.alvos.every(s => squares.includes(s)) || /\b[KQRBN][a-h]?[1-8]?x?[a-h][1-8]\b/.test(text)) return false;
    // Allow the reason behind a verified line, never a new destination
    // introduced by the model or a different move taken from the history.
    for (const match of words.matchAll(/\b(?:jogue|leve|mova|avance|recue) (?:o |a )?(peão|bispo|cavalo|torre|dama|rei) (?:de [a-h][1-8] )?(?:para|a|em|pra) ([a-h][1-8])\b/g)) {
      const [, piece, square] = match;
      const own = analysis.tipo === 'resposta' || analysis.tipo === 'armadilha' ? 0 : 1;
      const allowed = analysis.linha.filter((_, i) => i % 2 === own);
      if (!allowed.some(step => step.includes('· ' + piece + ' de ') && step.includes('para ' + square))) return false;
    }
    if (analysis.tipo === 'armadilha') {
      if (!/(se |não |evite |recuse )/.test(words) || !/(mate|xeque|perde|ganha|ameaça|abre|ataca|cai|leva|permite|expõe|deixa|entra)/.test(words)) return false;
      if (analysis.fala.includes('mate') && !words.includes('mate')) return false;
      if (/(aceite|capture|pegue|tome|coma)\b/.test(words.replace(/não (tome|pegue|capture|aceite|coma)/g, ''))) return false;
    }
    if (analysis.tipo === 'continuação' && !/(?:se |caso |pode|talvez|possível)/.test(words)) return false;
    if (/(?:sacrifício|sacrificar|sacrificaram)/.test(words) && analysis.tipo !== 'armadilha') return false;
  }
  if (/abandon|desist|rend[aie]|empate|empatad|entregue a partida|jogue a toalha|resign/i.test(text)) return false;
  if (guide?.momento === 'pista' && /\b[a-h][1-8]\b/i.test(text)) return false;
  if (guide?.momento === 'pista' && !text.endsWith('?')) return false;
  if (guide && !analysis && /\b(jogue|mova|avance|recue|capture|responda|experimente|tente)\b/i.test(text)) return false;
  if (lesson.history?.recent.some(p => p.comment === text)) return false;
  if (!analysis && /(?:\b(?:jogue|mova|avance|recue|capture|responda|experimente|considere|tente|calcule)\b)[^.!?]*\b[a-h][1-8]\b/i.test(text) &&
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
        corAluno: lesson.role === 'neutral' ? undefined : lesson.role === 'self' ? lesson.side
          : lesson.side === 'Brancas' ? 'Pretas' : 'Brancas',
        autor: { self: 'aluno', opponent: 'adversário', neutral: 'desconhecido' }[lesson.role],
        corDoLance: lesson.side, lance: lesson.announcement, classificacao: lesson.grade,
        avaliacaoBrancas: lesson.change, fatos: lesson.facts, observacao: lesson.comment,
      }),
    }],
  };
}

export async function wording(lesson: Lesson, key: string, signal: AbortSignal, timeout = lesson.guidance?.analise ? 4400 : lesson.guidance?.momento === 'lance' ? 3200 : 5000) {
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
  // Time out a stalled media element, not a long but healthy sentence.
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let cancel: () => void = () => {};
  try {
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error('Não foi possível reproduzir o áudio.'));
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      const progress = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => reject(new Error('Audio stalled')), 20000);
      };
      audio.ontimeupdate = progress;
      progress();
      audio.play().catch(reject);
    });
  } finally {
    clearTimeout(watchdog);
    audio.ontimeupdate = null;
    signal.removeEventListener('abort', cancel);
    audio.pause();
    URL.revokeObjectURL(url);
  }
}
