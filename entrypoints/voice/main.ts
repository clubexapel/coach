import { browser } from 'wxt/browser';
import { loadSettings } from '../../lib/settings';
import { access, coachAccess, isCurrent } from '../../lib/experience';
import { siteFor } from '../../lib/site';
import { start } from '../../lib/start';

const voice = document.querySelector<HTMLButtonElement>('#voice')!;
const closeButton = document.querySelector<HTMLButtonElement>('#cancel')!;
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
  closeButton.textContent = 'Fechar';
  closeButton.disabled = false;
}

closeButton.onclick = cancel;

async function init() {
  const params = new URLSearchParams(location.hash.slice(1));
  const tabId = Number(params.get('tab'));
  const site = siteFor(params.get('site') ?? '');
  if (!site || !Number.isInteger(tabId) || tabId <= 0) return unavailable();
  const target = { ...site, tabId };
  if (!await isCurrent(target) || !await browser.permissions.contains(access(site))) return unavailable();

  document.querySelector('#host')!.textContent = site.host;
  const settings = await loadSettings();
  voice.disabled = false;
  if (!settings?.displayName.trim() || !settings.elevenLabsApiKey) {
    info.textContent = 'Salve seu nome e a chave da ElevenLabs. Depois, volte ao site e inicie o treino.';
    voice.textContent = 'Configurar experiência';
    voice.onclick = () => void browser.runtime.openOptionsPage().then(cancel);
    return;
  }
  const router = !!settings.openRouterApiKey;
  info.textContent = 'Use só onde a análise é permitida. A ElevenLabs recebe as falas' +
    (router ? ' e o OpenRouter recebe lances e avaliações' : '') +
    '. Há cobrança por uso, inclusive nas pausas.';
  voice.onclick = async () => {
    if (starting) return;
    starting = voice.disabled = closeButton.disabled = true;
    try {
      const allowed = await browser.permissions.request(coachAccess(router));
      if (!allowed) throw new Error();
      await start(target, router);
      window.close();
    } catch {
      status.textContent = 'Confira as permissões e volte à aba do jogo para tentar novamente.';
      starting = voice.disabled = closeButton.disabled = false;
    }
  };
}

void init().catch(unavailable);
