# Xapel Coach · XC

[![Chrome and Brave](https://img.shields.io/badge/Chrome_%2B_Brave-MV3-ff5225?labelColor=1c1916)](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
[![Bun](https://img.shields.io/badge/Bun-1.5.0-fcf6e8?labelColor=1c1916)](https://bun.sh/)
[![WXT](https://img.shields.io/badge/WXT-TypeScript-fcf6e8?labelColor=1c1916)](https://wxt.dev/)
[![Site access](https://img.shields.io/badge/Site_access-opt--in-ff5225?labelColor=1c1916)](wxt.config.ts)

<img src="docs/popup.png" alt="Xapel Coach popup with the Clube Xapel knight and installed version" width="384">

Local settings. Site-by-site activation. Zero tracking.

## Start playing

1. Open the game’s website. Click the knight, check the hostname and select **Iniciar neste site**.
2. Allow XC to read and change that site. Denying access cancels setup.
3. Choose **Ativar modo de voz** or **Continuar sem voz**. If the microphone is blocked, retry or continue without it.
4. Click **Voltar ao jogo** or press Escape. The **ON** badge stays visible on enabled sites, including after a reload.

<img src="docs/voice.png" alt="Optional microphone and audio setup" width="318">
<img src="docs/welcome.png" alt="Xapel Coach welcome dialog with Voltar ao jogo" width="318">

The welcome appears once every seven days per browser profile. Starting again sooner shows a brief confirmation. Use **Encerrar neste site** to stop and revoke the site grant. If you close setup before finishing, **Remover acesso ao site** lets you revoke access from the popup.

XC remembers enabled sites, their voice preferences and the last welcome time in local IndexedDB. Voice setup tests playback availability and immediately releases the microphone. XC does not record audio, analyze games or send requests to a coach service yet.

## Configure

Click the knight, then **Configurar experiência**. XC opens its settings in a browser tab.

![Xapel Coach profile and API key settings](docs/settings.png)

Set a name or nickname, choose **Masculino** or **Feminino**, and enter your OpenRouter and ElevenLabs API keys. Click **Salvar alterações**. All fields are optional. Clear a key and save to remove it.

XC encrypts these four values in the extension’s local IndexedDB. No sync, analytics or API calls. The encryption key lives in the same browser profile. Anyone who controls that profile can still read the settings.

Development and production use separate extension IDs. Use dummy keys in development.

## Load it

1. Run `bun install --frozen-lockfile` and `bun run build` from the project root.
2. Open `chrome://extensions` or `brave://extensions`. Enable **Developer mode**.
3. Click **Load unpacked** and select **`dist/chrome-mv3/`**. The folder must contain `manifest.json`.
4. Pin **Xapel Coach**. Click it. The version should match [package.json](package.json).

## Access

Assign the popup shortcut in `chrome://extensions/shortcuts` or `brave://extensions/shortcuts`. XC leaves [the shortcut](https://developer.chrome.com/docs/extensions/reference/api/commands) unbound.

The [manifest](wxt.config.ts) requires only `activeTab` in production. XC has no persistent site access by default.

| Feature | Access |
| --- | --- |
| Identify the current site | Opening the toolbar popup gives XC temporary [`activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) access to identify the host. |
| Show the welcome | The Start button requests [`scripting`](https://developer.chrome.com/docs/extensions/reference/api/scripting) and access to the current scheme and host. The prompt runs in the worker because the browser may close the popup during approval. |
| Remember an approved site | [Request](https://developer.chrome.com/docs/extensions/reference/api/permissions) only the selected HTTP or HTTPS host. The wildcard declarations grant nothing by themselves. |
| Play sound | Voice opt-in checks Web Audio and requests [`offscreen`](https://developer.chrome.com/docs/extensions/reference/api/offscreen) for playback outside the popup. |
| Use the microphone | Request [`getUserMedia({ audio: true })`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) from a visible extension page after the user opts in. Stop every track when done. |
| Run local WebAssembly | [`wasm-unsafe-eval`](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy) allows WASM in extension pages and workers. Remote scripts and JavaScript eval stay blocked. Stockfish is installed locally and excluded from the ZIP. |

## Develop

Run `bun run dev`. Load **`dist/chrome-mv3-dev/`** once. Disable the other copy so you click the right knight.

**Ctrl+C** stops hot reload and builds an offline copy in the same folder. Click **Reload** on the extensions page when switching modes so the browser picks up the new manifest. If the server crashed, run `bun run build` and reload. Keep the folder registered to preserve the extension ID and local settings.

Edit [style.css](entrypoints/popup/style.css) to see hot reload. If the popup closes, reopen it. After a manifest change, use **Reload** on the extensions page.

WXT adds `tabs`, `scripting`, localhost access and a reload worker in development. **Ship the production build.**

| Command | Result |
| --- | --- |
| `bun test` | Check host matching and the seven-day welcome boundary |
| `bun run check` | Generate WXT types and run strict TypeScript checks |
| `bun run build` | Build for production and refresh the offline dev folder when hot reload is stopped |
| `bun run zip` | Rebuild and write a versioned ZIP under `dist/` |
| `bun audit` | Check the dependency tree for known vulnerabilities |

## Next features

[Package research](docs/stack.md) covers XPath, PNG capture, Luxon, OpenRouter, menus, command palettes, arrows and toasts. Install a dependency when a feature needs it.

[AGENTS.md](AGENTS.md) covers project rules and release checks.

## Branding

[Clube Xapel](https://xapel.com.br/) supplied the [wordmark](https://xapel.com.br/assets/clube-xapel.svg), [mascot](https://xapel.com.br/assets/cavalo.webp), [knight icon](https://xapel.com.br/assets/icon.png), underline and [palette](https://xapel.com.br/site.css). All extension assets ship locally. Font licenses ship with [Fraunces](public/brand/fraunces-OFL.txt) and [DM Sans](public/brand/dmsans-OFL.txt).
