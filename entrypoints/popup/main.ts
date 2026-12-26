import { browser } from 'wxt/browser';
import { currentTarget, experience, stop } from '../../lib/experience';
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
