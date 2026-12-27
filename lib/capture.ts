import { browser } from 'wxt/browser';
import { crop, validRegion, type Region } from './board';

let opening: Promise<void> | undefined;
let lastShot = 0;

async function createScanner() {
  const url = browser.runtime.getURL('/scanner.html');
  if ((await browser.runtime.getContexts({ documentUrls: [url] })).length) return;
  await browser.offscreen.createDocument({
    url,
    reasons: [browser.offscreen.Reason.BLOBS, browser.offscreen.Reason.WORKERS, browser.offscreen.Reason.AUDIO_PLAYBACK],
    justification: 'Reconhecer o tabuleiro, avaliar lances localmente com o Stockfish e reproduzir as orientações do treinador.',
  });
}

export async function scanner(action: object) {
  opening ??= createScanner().finally(() => { opening = undefined; });
  await opening;
  return browser.runtime.sendMessage({ to: 'xc-scanner', ...action });
}

export function silence(tabId?: number) {
  void browser.runtime.sendMessage({ to: 'xc-scanner', type: 'silence', tabId }).catch(() => {});
}

async function croppedPng(dataUrl: string, region: Region) {
  const full = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const { left, top, width, height } = crop(region, full.width, full.height);
  const ratio = Math.min(1, 1024 / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.round(width * ratio), Math.round(height * ratio));
  try {
    canvas.getContext('2d')!.drawImage(full, left, top, width, height, 0, 0, canvas.width, canvas.height);
  } finally {
    full.close();
  }
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const reader = new FileReader();
  return new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function capture(tabId: number, windowId: number, documentId: string, revision: number) {
  const measure = async (): Promise<Region | undefined> => {
    const [active] = await browser.tabs.query({ active: true, windowId });
    if (active?.id !== tabId || active.pendingUrl) return;
    return browser.tabs.sendMessage(tabId, { type: 'xc:measure', revision }, { documentId });
  };
  const rect = await measure();
  if (!rect || !validRegion(rect)) return { status: 'retry' };
  // Chromium limits captureVisibleTab to two screenshots per second.
  if (Date.now() - lastShot < 520) return { status: 'retry' };
  lastShot = Date.now();
  let frame: string;
  try {
    frame = await browser.tabs.captureVisibleTab(windowId, { format: 'png' });
  } catch (error) {
    if (String(error).includes('MAX_CAPTURE')) return { status: 'retry' };
    return { status: 'access' };
  } finally {
    // Don't leave overlays hidden during image recognition or engine analysis.
    void browser.tabs.sendMessage(tabId, { type: 'xc:captured', revision }, { documentId }).catch(() => {});
  }
  if (JSON.stringify(rect) !== JSON.stringify(await measure())) return { status: 'retry' };
  return { status: 'ok', png: await croppedPng(frame, rect) };
}
