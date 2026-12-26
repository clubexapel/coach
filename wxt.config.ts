import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'dist',
  manifestVersion: 3,
  manifest: {
    name: 'Xapel Coach',
    short_name: 'XC',
    homepage_url: 'https://xapel.com.br/',
  },
  // Load unpacked in the Chrome or Brave profile you already use.
  webExt: { disabled: true },
});
