# Xapel Coach · XC

XC is a Manifest V3 extension for Chrome and Brave. Production requires only `activeTab` to identify the host and capture the visible tab after board selection. See [access](README.md#access).

## Work here

- Use Bun. Run `bun install --frozen-lockfile` on a fresh checkout. Commit `bun.lock` with dependency changes.
- Edit [entrypoints/](entrypoints/), [lib/](lib/), [assets/](assets/), [public/](public/) and [wxt.config.ts](wxt.config.ts). WXT regenerates `.wxt/` and `dist/`.
- Set the version in `package.json` once. The popup reads the installed manifest.
- Keep TypeScript strict. Prefer the browser API when it handles the job. [Package research](docs/stack.md) lists options for future features.
- The `domutils` override keeps WXT’s HTML parser off vulnerable 3.x releases. Remove it when the upstream dependency tree passes `bun audit` without it.

## Protect the tab

- Document each new permission and its user-visible purpose. Prefer a user gesture and temporary `activeTab` access. Keep host access narrow.
- Request optional permissions inside the relevant user action. Handle denial and revocation. Never pass wildcard hosts to `permissions.request`. Opening the popup or saving preferences must never activate a microphone or request site access.
- Treat page content, messages and model output as untrusted. Validate the sender, target tab and payload. Never execute returned code.
- Keep user settings in [lib/settings.ts](lib/settings.ts). The four fields stay in the extension’s local IndexedDB. Never log keys, sync them, inject them into pages or send them to validate a save.
- Keep shared keys on a server. Every byte in the extension can be inspected.
- Capture only on request. Crop locally, discard the full frame and show the exact crop before upload. Keep page contents and screenshots out of logs. Never upload a board image. Show cards only for confirmed moves. Keep voice coaching independent. Only suggest legal Stockfish candidates during training. Limit paid pause hints to two per turn.
- Run `bun run test:live` with authorized provider credentials from ignored `.env` for integration checks. Use synthetic positions. Keep `.env.example` empty of secrets. Never log headers or key values.

## Keep the UI sharp

- Use paper `#fcf6e8`, ink `#1c1916` and orange `#ff5225`. Fraunces for headings. DM Sans for controls. Bundle assets locally with their licenses.
- Support keyboard navigation, visible focus and reduced motion. Escape closes overlays and returns focus. Clean up listeners, observers and injected UI on teardown.
- Keep copy short. Name the failure and give one useful next step.

## Verify before handoff

1. Run `bun test`, `bun run check` and `bun run build`. Run `bun audit` after dependency changes.
2. Inspect `dist/chrome-mv3/manifest.json` for unexpected permissions, localhost access or development scripts.
3. Load that folder in Chrome and Brave. Open the actual toolbar popup and click **Configurar experiência**. Verify the styled button opens a working form in a new tab. On a disposable HTTP(S) site, test **Iniciar neste site** with a fresh origin grant. Check training confirmation, cancellation, missing settings, welcome dismissal, repeat activation and stop. Verify voice plays without a microphone and idle guidance adds no cards. Check keyboard focus, assets, version and console. Use disposable keys to verify save, restart, edit and removal. Refresh the README screenshots with empty fields when the UI changes.
4. For hot reload, use `bun run dev` with `dist/chrome-mv3-dev/`. For distribution, use `bun run zip`. Stop the server with Ctrl+C and retest the toolbar in the same dev folder with localhost offline. The dev folder must still work.
