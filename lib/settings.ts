import { get, set } from 'idb-keyval';

export interface Settings {
  displayName: string;
  gender: 'Masculino' | 'Feminino' | '';
  openRouterApiKey: string;
  elevenLabsApiKey: string;
}

interface StoredSettings {
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

const record = 'settings-v1';

export async function loadSettings(): Promise<Settings | undefined> {
  const saved = await get<StoredSettings>(record);
  if (!saved) return;

  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: saved.iv }, saved.key, saved.ciphertext,
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

export async function saveSettings(settings: Settings) {
  // Store key and ciphertext atomically. This protects against plaintext exposure,
  // but code running in the extension origin can still decrypt the record.
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(settings)),
  );
  await set(record, { key, iv, ciphertext } satisfies StoredSettings);
}
