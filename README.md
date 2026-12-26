# Xapel Coach · XC

[![Chrome and Brave](https://img.shields.io/badge/Chrome_%2B_Brave-MV3-ff5225?labelColor=1c1916)](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
[![Bun](https://img.shields.io/badge/Bun-1.5.0-fcf6e8?labelColor=1c1916)](https://bun.sh/)
[![WXT](https://img.shields.io/badge/WXT-TypeScript-fcf6e8?labelColor=1c1916)](https://wxt.dev/)
[![Production permissions](https://img.shields.io/badge/Production_permissions-0-ff5225?labelColor=1c1916)](wxt.config.ts)

<img src="docs/popup.png" alt="Xapel Coach popup with the Clube Xapel knight and installed version" width="384">

Local settings. Zero page access. Zero tracking.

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
