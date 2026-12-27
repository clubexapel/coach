import { get } from 'idb-keyval';
import { pathKey } from '../../lib/board';
import { loadSettings } from '../../lib/settings';
import { browser } from 'wxt/browser';
import { currentTarget, experience, narrating, stop } from '../../lib/experience';
import { showVersion } from '../../lib/version';

showVersion();

const activate = document.querySelector<HTMLButtonElement>('#activate')!;
const end = document.querySelector<HTMLButtonElement>('#stop')!;
const message = document.querySelector('[role="alert"]')!;

function unavailable() {
  end.hidden = true;
  activate.disabled = true;
  message.textContent = 'Abra um site em uma aba comum para iniciar o Xapel Coach.';
}

async function init() {
  const target = await currentTarget();
  if (!target) return unavailable();
  const active = await experience(target);
  document.querySelector('#host')!.textContent = target.host;
  document.querySelector('#site')!.removeAttribute('hidden');
  document.querySelector('#state')!.textContent = active ? (active.voice ? 'Ativo com voz' : 'Ativo') : '';
  activate.hidden = !!active;
  const panel = document.querySelector<HTMLElement>('#board')!;
  panel.hidden = !active;
  document.body.classList.toggle('enabled', !!active);
  if (active) {
    const saved = await get<string>(pathKey(target.pattern));
    const pick = document.querySelector<HTMLButtonElement>('#pick')!;
    const settings = await loadSettings().catch(() => undefined);
    const configured = !!settings?.displayName && !!settings.elevenLabsApiKey;
    const ready = narrating(active) && configured;
    const narrator = document.querySelector<HTMLInputElement>('#narrate')!;
    narrator.checked = ready;
    narrator.disabled = !configured;
    narrator.onchange = async () => {
      narrator.disabled = true;
      const result = await browser.runtime.sendMessage({
        type: 'xc:speak', target, voice: narrator.checked, router: !!settings?.openRouterApiKey,
      }).catch(() => 'error');
      message.textContent = result === 'updated' ? '' : 'Confira as permissões de áudio.';
      await init();
    };
    const readBoard = () => browser.tabs.sendMessage(target.tabId, { type: 'xc:status' }).catch(() => null);
    let reading = saved && await readBoard();
    if (saved && !reading) {
      await browser.runtime.sendMessage({ type: 'xc:resume', target }).catch(() => {});
      reading = await readBoard();
    }
    const player = document.querySelector<HTMLSelectElement>('#player')!;
    player.hidden = !reading;
    function syncPlayer(info: { side?: string; manual?: string }) {
      const auto = player.options[0]!;
      auto.textContent = !info.manual && info.side
        ? 'Auto · ' + (info.side === 'white' ? 'Brancas' : 'Pretas') : 'Cor automática';
      player.value = info.manual ?? 'auto';
    }
    if (reading) syncPlayer(reading);
    player.onchange = async () => {
      const result = await browser.tabs.sendMessage(target.tabId, { type: 'xc:side', side: player.value })
        .catch(() => null);
      if (result) syncPlayer(result);
      else {
        syncPlayer(reading);
        message.textContent = 'Reabra o XC na aba do jogo para definir a cor.';
      }
    };
    document.querySelector('#board-info')!.textContent = [
      reading?.status || (saved ? 'Procurando o tabuleiro salvo.' : 'A imagem é processada neste dispositivo.'),
      configured ? 'Voz paga. A ElevenLabs recebe a narração.' +
        (settings?.openRouterApiKey ? ' OpenRouter recebe histórico e avaliações em prioridade paga.' : '')
        : 'Para ouvir os lances, configure seu nome e a chave da ElevenLabs.',
    ].join(' ');
    document.querySelector('details')!.hidden = !saved;
    document.querySelector<HTMLInputElement>('#xpath')!.value = saved ?? '';
    document.querySelector<HTMLInputElement>('#fen')!.value = reading?.fen ?? '';
    pick.querySelector('span')!.textContent = saved ? 'Trocar tabuleiro' : 'Selecionar tabuleiro';
    pick.onclick = async () => {
      pick.disabled = true;
      const result = await browser.runtime.sendMessage({
        type: 'xc:pick', target, voice: ready, router: ready && !!settings?.openRouterApiKey,
      }).catch(() => 'error');
      if (result === 'attached') window.close();
      else message.textContent = result === 'denied' ? 'Permissão recusada.' : 'Recarregue a página e tente novamente.';
      pick.disabled = false;
    };
    document.querySelector<HTMLButtonElement>('#forget')!.onclick = async () => {
      const result = await browser.runtime.sendMessage({ type: 'xc:forget', target });
      if (result === 'error') message.textContent = 'Falha ao remover o tabuleiro.';
      else window.close();
    };
  }
  activate.disabled = false;
  // Closing the voice window leaves a granted but inactive site.
  const grants = await browser.permissions.getAll();
  end.hidden = !active && !grants.origins?.includes(target.pattern);
  end.textContent = active ? 'Encerrar neste site' : 'Remover acesso ao site';

  activate.onclick = async () => {
    activate.disabled = true;
    message.textContent = '';
    try {
      const result = await browser.runtime.sendMessage({ type: 'xc:start', target });
      if (result === 'denied') {
        message.textContent = 'Acesso recusado. Permita ler e alterar este site para iniciar.';
      } else if (result === 'opened') {
        window.close();
      } else if (result === 'stale') {
        message.textContent = 'A aba mudou. Reabra o Xapel Coach no site desejado.';
        activate.hidden = true;
      } else {
        throw new Error('Could not open voice setup');
      }
    } catch {
      message.textContent = 'Não foi possível iniciar. Reabra o Xapel Coach na aba do jogo.';
    } finally {
      activate.disabled = false;
    }
  };

  end.onclick = async () => {
    end.disabled = true;
    try {
      if (active) await browser.runtime.sendMessage({ type: 'xc:forget', target });
      await stop(target);
      message.textContent = active ? 'Experiência encerrada.' : 'Acesso removido.';
      await init();
    } catch {
      message.textContent = 'Confira o acesso ao site nas permissões da extensão.';
    } finally {
      end.disabled = false;
    }
  };
}

void init().catch(unavailable);
