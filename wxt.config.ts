import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'dist',
  manifestVersion: 3,
  manifest: ({ command }) => ({
    name: 'Xapel Coach',
    short_name: 'XC',
    homepage_url: 'https://xapel.com.br/',
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
    // The toolbar gesture exposes the current URL without a permanent tabs grant.
    permissions: ['activeTab'],
    // WXT already requires scripting while serving hot reload.
    optional_permissions: command === 'serve'
      ? ['offscreen']
      : ['scripting', 'offscreen'],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    // Users can bind the toolbar action in the browser's shortcut settings.
    commands: { _execute_action: {} },
  }),
  // Load unpacked in the Chrome or Brave profile you already use.
  webExt: { disabled: true },
});
