import { resolve } from 'node:path';
import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'dist',
  manifestVersion: 3,
  manifest: ({ command }) => ({
    name: 'Xapel Coach',
    short_name: 'XC',
    homepage_url: 'https://xapel.com.br/',
    cross_origin_opener_policy: { value: 'same-origin' },
    cross_origin_embedder_policy: { value: 'require-corp' },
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
  // Fenshot loads the local runtime pair explicitly. Avoid bundling WASM twice.
  vite: () => ({
    optimizeDeps: { entries: ['entrypoints/**/index.html'] },
    resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
  }),
  hooks: {
    'build:publicAssets'(wxt, files) {
      const assets = {
        'engine/stockfish-19.js': 'stockfish/bin/stockfish-19.js',
        'engine/stockfish-19.wasm': 'stockfish/bin/stockfish-19.wasm',
        'engine/stockfish-19-lite-single.js': 'stockfish/bin/stockfish-19-lite-single.js',
        'engine/stockfish-19-lite-single.wasm': 'stockfish/bin/stockfish-19-lite-single.wasm',
        'licenses/stockfish.txt': 'stockfish/Copying.txt',
        'vision/tiles.onnx': '@scoriiu/fenshot/model/chess-tiles-v2.onnx',
        'vision/ort-wasm-simd-threaded.mjs': 'onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
        'vision/ort-wasm-simd-threaded.wasm': 'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
        'licenses/fenshot.txt': '@scoriiu/fenshot/LICENSE',
        'licenses/chess.txt': 'chess.js/LICENSE',
      };
      for (const [relativeDest, src] of Object.entries(assets)) {
        files.push({ relativeDest, absoluteSrc: resolve(wxt.config.root, 'node_modules', src) });
      }
    },
  },
  // Load unpacked in the Chrome or Brave profile you already use.
  webExt: { disabled: true },
});
