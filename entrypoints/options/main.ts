import { loadSettings, saveSettings, type Settings } from '../../lib/settings';
import { showVersion } from '../../lib/version';

showVersion();

const form = document.querySelector('form')!;
const fields = form.querySelector<HTMLFieldSetElement>('#settings')!;
const displayName = form.querySelector<HTMLInputElement>('#display-name')!;
const gender = form.elements.namedItem('gender') as RadioNodeList;
const openRouter = form.querySelector<HTMLInputElement>('#openrouter')!;
const elevenLabs = form.querySelector<HTMLInputElement>('#elevenlabs')!;
const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
const error = form.querySelector('[role="alert"]')!;
const status = document.querySelector('[role="status"]')!;
let toastTimer: number;
let revision = 0;

function readFields(): Settings {
  const selected = gender.value;
  return {
    displayName: displayName.value.trim(),
    gender: selected === 'Masculino' || selected === 'Feminino' ? selected : '',
    openRouterApiKey: openRouter.value.trim(),
    elevenLabsApiKey: elevenLabs.value.trim(),
  };
}

function reveal(input: HTMLInputElement, visible: boolean) {
  input.type = visible ? 'text' : 'password';
  input.nextElementSibling!.setAttribute('aria-pressed', String(visible));
}

function maskKeys() {
  reveal(openRouter, false);
  reveal(elevenLabs, false);
}

for (const input of [openRouter, elevenLabs]) {
  input.nextElementSibling!.addEventListener('click', () => {
    reveal(input, input.type === 'password');
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) maskKeys();
});

function clearFeedback() {
  window.clearTimeout(toastTimer);
  status.textContent = '';
  error.textContent = '';
}

form.addEventListener('input', () => {
  revision++;
  clearFeedback();
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (fields.disabled || submit.disabled) return;
  clearFeedback();
  maskKeys();
  const submittedRevision = revision;
  const settings = readFields();
  submit.disabled = true;
  try {
    await saveSettings(settings);
    if (submittedRevision !== revision) return;
    displayName.value = settings.displayName;
    openRouter.value = settings.openRouterApiKey;
    elevenLabs.value = settings.elevenLabsApiKey;
    status.textContent = 'Alterações salvas.';
    toastTimer = window.setTimeout(clearFeedback, 3000);
  } catch {
    error.textContent = 'Não foi possível salvar neste navegador. Tente novamente.';
  } finally {
    submit.disabled = false;
  }
});

async function init() {
  try {
    const settings = await loadSettings();
    if (settings) {
      displayName.value = settings.displayName;
      gender.value = settings.gender;
      openRouter.value = settings.openRouterApiKey;
      elevenLabs.value = settings.elevenLabsApiKey;
    }
    fields.disabled = false;
  } catch {
    error.textContent = 'Não foi possível ler os dados locais. Recarregue a página.';
  }
}

void init();
