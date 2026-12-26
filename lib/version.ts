import { browser } from 'wxt/browser';

export function showVersion() {
  const { short_name, version } = browser.runtime.getManifest();
  document.querySelector('.version')!.textContent = `${short_name} v${version}`;
}
