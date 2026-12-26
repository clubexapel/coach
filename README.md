# Xapel Coach · XC

[![Chrome and Brave](https://img.shields.io/badge/Chrome_%2B_Brave-MV3-ff5225?labelColor=1c1916)](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
[![Bun](https://img.shields.io/badge/Bun-1.5.0-fcf6e8?labelColor=1c1916)](https://bun.sh/)
[![WXT](https://img.shields.io/badge/WXT-TypeScript-fcf6e8?labelColor=1c1916)](https://wxt.dev/)
[![Required permissions](https://img.shields.io/badge/Required_permissions-0-ff5225?labelColor=1c1916)](wxt.config.ts)

<img src="docs/popup.png" alt="Xapel Coach popup with the Clube Xapel knight and installed version" width="384">

Local settings. Zero site access by default. Zero tracking.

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

## Optional access

Assign the popup shortcut in `chrome://extensions/shortcuts` or `brave://extensions/shortcuts`. XC leaves [the shortcut](https://developer.chrome.com/docs/extensions/reference/api/commands) unbound.

The [manifest](wxt.config.ts) declares what future features can request. Opening XC and saving settings request nothing.

| Feature | Access |
| --- | --- |
| Read a board or draw on the current page | Opt in to [`activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) and [`scripting`](https://developer.chrome.com/docs/extensions/reference/api/scripting). Invoke XC on the target tab for temporary access. |
| Remember an approved site | [Request](https://developer.chrome.com/docs/extensions/reference/api/permissions) only the selected HTTP or HTTPS host. The wildcard declarations grant nothing by themselves. |
| Play sound | Start playback after a click. Request [`offscreen`](https://developer.chrome.com/docs/extensions/reference/api/offscreen) only if playback must continue after the popup closes. |
| Use the microphone | Request [`getUserMedia({ audio: true })`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) from a visible extension page after the user opts in. Stop every track when done. |
| Run local WebAssembly | [`wasm-unsafe-eval`](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy) allows WASM in extension pages and workers. Remote scripts and JavaScript eval stay blocked. Stockfish is installed locally and excluded from the ZIP. |

## Develop

Run `bun run dev`. Load **`dist/chrome-mv3-dev/`** once. Disable the other copy so you click the right knight.

**Ctrl+C** stops hot reload and builds an offline copy in the same folder. Click **Reload** on the extensions page when switching modes so the browser picks up the new manifest. If the server crashed, run `bun run build` and reload. Keep the folder registered to preserve the extension ID and local settings.

Edit [style.css](entrypoints/popup/style.css) to see hot reload. If the popup closes, reopen it. After a manifest change, use **Reload** on the extensions page.

WXT adds `tabs`, `scripting`, localhost access and a reload worker in development. **Ship the production build.**

| Command | Result |
| --- | --- |
| `bun run check` | Generate WXT types and run strict TypeScript checks |
| `bun run build` | Build for production and refresh the offline dev folder when hot reload is stopped |
| `bun run zip` | Rebuild and write a versioned ZIP under `dist/` |
| `bun audit` | Check the dependency tree for known vulnerabilities |

## Next features

[Package research](docs/stack.md) covers XPath, PNG capture, Luxon, OpenRouter, menus, command palettes, arrows and toasts. Install a dependency when a feature needs it.

[AGENTS.md](AGENTS.md) covers project rules and release checks.

## Branding

[Clube Xapel](https://xapel.com.br/) supplied the [wordmark](https://xapel.com.br/assets/clube-xapel.svg), [mascot](https://xapel.com.br/assets/cavalo.webp), [knight icon](https://xapel.com.br/assets/icon.png), underline and [palette](https://xapel.com.br/site.css). All extension assets ship locally. Font licenses ship with [Fraunces](public/brand/fraunces-OFL.txt) and [DM Sans](public/brand/dmsans-OFL.txt).
