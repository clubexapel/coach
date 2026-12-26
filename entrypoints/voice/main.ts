import { browser } from 'wxt/browser';
import { access, isCurrent } from '../../lib/experience';
import { siteFor, type Target } from '../../lib/site';
import { start } from '../../lib/start';

const voice = document.querySelector<HTMLButtonElement>('#voice')!;
const skip = document.querySelector<HTMLButtonElement>('#skip')!;
const info = document.querySelector('#info')!;
const status = document.querySelector('[role="status"]')!;
let starting = false;

function cancel() {
  if (!starting) window.close();
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') cancel();
});

function unavailable() {
  starting = false;
  voice.hidden = true;
  info.textContent = 'Não foi possível iniciar neste site. Volte à aba do jogo e abra o Xapel Coach de novo.';
  status.textContent = '';
  skip.textContent = 'Fechar';
  skip.disabled = false;
  skip.onclick = cancel;
}

async function finish(target: Target, withVoice: boolean) {
  if (starting) return;
  starting = true;
  voice.disabled = skip.disabled = true;
  status.textContent = 'Iniciando…';
  try {
    await start(target, withVoice);
    window.close();
  } catch {
    unavailable();
  }
}

async function allowVoice(target: Target) {
  voice.disabled = true;
  status.textContent = 'Aguardando permissão para usar o microfone…';
  let audio: AudioContext | undefined;
  try {
    // Playback is unlocked by a gesture, not a microphone or host grant.
    audio = new AudioContext();
    const playback = audio.resume();
    const [allowed] = await Promise.all([
      browser.permissions.request({ permissions: ['offscreen'] }),
      playback,
    ]);
    if (!allowed || audio.state !== 'running') throw new Error('Audio unavailable');
    if (starting) return;
    // Check the input once. No stream, recording or transcript survives setup.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    stream.getTracks().forEach(track => track.stop());
  } catch {
    if (!starting) {
      status.textContent = 'Microfone ou áudio indisponível. Confira as permissões ou continue sem voz.';
      voice.textContent = 'Tentar novamente';
      voice.disabled = false;
    }
    return;
  } finally {
    await audio?.close().catch(() => {});
  }
  await finish(target, true);
}

async function init() {
  const params = new URLSearchParams(location.hash.slice(1));
  const tabId = Number(params.get('tab'));
  const site = siteFor(params.get('site') ?? '');
  if (!site || !Number.isInteger(tabId) || tabId <= 0) return unavailable();
  const target = { ...site, tabId };
  if (!await isCurrent(target) || !await browser.permissions.contains(access(site))) return unavailable();

  document.querySelector('#host')!.textContent = site.host;
  voice.disabled = skip.disabled = false;
  voice.onclick = () => void allowVoice(target);
  skip.onclick = () => void finish(target, false);
}

void init().catch(unavailable);
