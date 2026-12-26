import { get, set } from 'idb-keyval';
import { browser } from 'wxt/browser';
import css from '../assets/welcome.css?raw';
import { access, enable, isCurrent, welcomeKey } from './experience';
import { welcomeDue, type Target } from './site';

async function localAsset(file: string) {
  const response = await fetch('/brand/' + file);
  if (!response.ok) throw new Error('Missing XC asset');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let data = '';
  for (const byte of bytes) data += String.fromCharCode(byte);
  return btoa(data);
}

async function artwork() {
  const [mascot, heading, text, bold] = await Promise.all([
    localAsset('cavalo.webp'), localAsset('Fraunces_700Bold.woff'),
    localAsset('DMSans_400Regular.woff'), localAsset('DMSans_700Bold.woff'),
  ]);
  return { mascot, heading, text, bold };
}

// Executed in the isolated world. No extension pages, keys or profile data
// are exposed to the host. Binary assets work even on sites blocking data: URLs.
async function notify(pattern: string, styles: string, art: Awaited<ReturnType<typeof artwork>> | null) {
  if (location.protocol + '//' + location.hostname + '/*' !== pattern) return false;
  const host = document.createElement('div');
  host.lang = 'pt-BR';
  host.dir = 'ltr';
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  root.adoptedStyleSheets = [sheet];

  if (!art) {
    const toast = document.createElement('output');
    toast.textContent = 'Xapel Coach ativo';
    root.append(toast);
    document.documentElement.append(host);
    setTimeout(() => host.remove(), 2500);
    return true;
  }

  const bytes = (data: string) => Uint8Array.from(atob(data), char => char.charCodeAt(0));
  const fonts = [
    new FontFace('XCHeading', bytes(art.heading), { weight: '700' }),
    new FontFace('XCText', bytes(art.text)),
    new FontFace('XCText', bytes(art.bold), { weight: '700' }),
  ];
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'title');
  dialog.setAttribute('aria-describedby', 'message');
  const label = document.createElement('small');
  label.textContent = 'Xapel Coach ativo';
  const illustration = document.createElement('canvas');
  illustration.setAttribute('aria-hidden', 'true');
  const bitmap = await createImageBitmap(new Blob([bytes(art.mascot)], { type: 'image/webp' }));
  illustration.width = bitmap.width;
  illustration.height = bitmap.height;
  illustration.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const title = document.createElement('h2');
  title.id = 'title';
  title.textContent = 'É a sua vez';
  const message = document.createElement('p');
  message.id = 'message';
  message.textContent = 'Obrigado por usar o Xapel Coach. Agora você pode aprender enquanto joga, lance a lance.';
  const dismiss = document.createElement('button');
  dismiss.className = 'dismiss';
  dismiss.textContent = 'Voltar ao jogo';
  dismiss.autofocus = true;
  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', 'Fechar');
  close.textContent = '×';
  dismiss.onclick = close.onclick = () => dialog.close();
  dialog.append(label, illustration, title, message, dismiss, close);
  root.append(dialog);

  const cleanup = () => {
    host.remove();
    fonts.forEach(font => document.fonts.delete(font));
  };
  dialog.addEventListener('close', cleanup, { once: true });
  try {
    fonts.forEach(font => document.fonts.add(font));
    document.documentElement.append(host);
    dialog.showModal();
    if (!dialog.getClientRects().length) {
      cleanup();
      return false;
    }
    return true;
  } catch {
    cleanup();
    return false;
  }
}

export async function start(target: Target, voice: boolean) {
  // The same profile may start multiple sites at once.
  await navigator.locks.request('xc-start', async () => {
    const show = welcomeDue(await get(welcomeKey));
    const art = show ? await artwork() : null;
    if (!await isCurrent(target) || !await browser.permissions.contains(access(target))) {
      throw new Error('Site changed or access revoked');
    }
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: target.tabId },
      func: notify,
      args: [target.pattern, css, art],
    });
    if (!injection?.result) throw new Error('Unable to start on this site');
    await enable(target, voice);
    if (show) await set(welcomeKey, Date.now());
  });
}
