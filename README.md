# Xapel Coach · XC

[![Chrome and Brave](https://img.shields.io/badge/Chrome_%2B_Brave-MV3-ff5225?labelColor=1c1916)](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
[![Bun](https://img.shields.io/badge/Bun-1.5.0-fcf6e8?labelColor=1c1916)](https://bun.sh/)
[![WXT](https://img.shields.io/badge/WXT-TypeScript-fcf6e8?labelColor=1c1916)](https://wxt.dev/)
[![Site access](https://img.shields.io/badge/Site_access-opt--in-ff5225?labelColor=1c1916)](wxt.config.ts)

<img src="docs/popup.png" alt="Xapel Coach popup with the Clube Xapel knight and installed version" width="384">

Local recognition and engine analysis. Optional Brazilian Portuguese commentary.

**Use XC for training, review or play that permits engine assistance.** [Lichess fair play](https://lichess.org/page/fair-play) prohibits engine analysis during human games.

## Start playing

1. Open the game’s website. Click the knight, check the hostname and select **Iniciar neste site**.
2. Allow XC to read and change that site. Denying access cancels setup.
3. Choose **Ativar modo de voz** or **Continuar sem voz**. If the microphone is blocked, retry or continue without it.
4. Click **Voltar ao jogo** or press Escape. The **ON** badge stays visible on enabled sites, including after a reload.

<img src="docs/voice.png" alt="Optional microphone and audio setup" width="318">
<img src="docs/welcome.png" alt="Xapel Coach welcome dialog with Voltar ao jogo" width="318">

The welcome appears once every seven days per browser profile. Starting again sooner shows a brief confirmation. Use **Encerrar neste site** to stop and revoke the site grant. If you close setup before finishing, **Remover acesso ao site** lets you revoke access from the popup.

XC remembers enabled sites, their voice preferences and the last welcome time in local IndexedDB. Voice setup tests playback availability and immediately releases the microphone. XC announces completed moves. It does not recommend moves or record the microphone.

## Follow a board

Click **Selecionar tabuleiro** in XC. Hover over the whole board. Use ↑ and ↓ to switch between nested squares. Click or press Enter to confirm. Escape cancels.

<img src="docs/board.png" alt="XC board selection and narration controls" width="384">

XC saves the XPath for this site. Open **Dados do tabuleiro** to inspect the XPath and current FEN, or choose **Esquecer tabuleiro** to stop monitoring. **Trocar tabuleiro** replaces the selection. Ending the experience clears the selection too.

Keep the 2D board fully visible for screenshots. XC pauses during pointer holds and drags. In a new tab or after a browser restart, click the toolbar icon again to restore temporary screenshot access.

Switching tabs or using another app keeps speech playing. Chrome can only screenshot the active tab. In background tabs XC can still recognize supported piece layouts and readable board canvases. On opaque boards, cross-origin frames or frozen tabs it waits for a usable frame. It never switches tabs to get one.

### How moves are recognized

1. Observe the selected element. Check for replacements and canvas repaints. Wait for the board to settle.
2. Capture the visible tab as PNG, check the tab and geometry again and crop in the extension worker. Discard the full frame. No image is saved to disk or sent to an API.
3. Run [Fenshot](https://github.com/scoriiu/fenshot) and its bundled ONNX model locally. Ignore unreliable scans. The first reliable position is silent.
4. Match the next placement to legal moves with [chess.js](https://github.com/jhlywa/chess.js). Duplicate positions and board flips stay silent. A jump across several moves starts a new baseline.

### Your color

**Cor automática** uses a site-provided player color or a matching player seat. Otherwise, XC compares your clicks or drag with a confirmed move. Flipping the board alone never assigns a color. If the side is unknown, XC uses neutral wording. Local account identifiers stay in the tab.

To correct the color, open the popup and pick **Jogo de brancas** or **Jogo de pretas**. The choice applies to this board session. Switch back to automatic detection whenever you want.

A screenshot cannot prove the side to move, castling history or previous en passant rights. XC infers orientation and initial rights, tries both sides on the first transition, then tracks the turn and move counters. Fast sequences, overlays, unusual piece sets and boards inside frames can cost a read.

### Game memory

XC groups moves by game identifier, using the local URL path or a recognized game ID parameter. It ignores the private Lichess player token. The raw URL stays out of storage and provider requests. A new game ID gets its own thread, as does a reset to the initial position after play.

XC records the observed move line, position, coach comments and latest four cards in local IndexedDB. It prunes records older than seven days and limits history to 40 games when opening a board. **Esquecer tabuleiro** removes this site's game history. If a supported move list is present, XC only imports legal notation that reproduces the selected position.

The [Lichess opening book](https://github.com/lichess-org/chess-openings) maps 3,864 positions to opening names, including gambits and transpositions. It runs locally. A position outside the book keeps the last known opening.

### Coach feedback

<img src="docs/coach.png" alt="Two Xapel Coach toasts in Brave with Stockfish grades and example commentary" width="354">

[Stockfish.js 19 Full](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2) runs in a local worker at skill 20, with up to eight threads and 128 MB of hash. XC budgets 260 ms for a live search and up to 320 ms for a same-root verification. It uses up to 1.2 seconds between moves to refine the next baseline. New moves interrupt idle work. There is no depth ceiling. A single-threaded Lite build is the compatibility fallback. These remain time-limited evaluations.

XC checks legal captures, recaptures and newly opened lines to more valuable pieces. A geometric attack alone cannot establish a material loss. For example, a pawn can be tactically safe if capturing it uncovers a queen. The grade still comes from Stockfish. A tactical idea can be sound even when another move scores higher.

- The score is **always from White’s perspective**. Positive favors White. A move from +0.07 to +6.59 is bad for Black. M means a forced mate at the searched depth.
- XC grades the player who moved. The engine’s top choice or a loss of up to 20 centipawns earns **Excelente**. Up to 55 earns **Bom lance**, up to 110 **Imprecisão**, up to 220 **Erro**. A larger loss earns **Erro grave**. Mate and draw use separate rules. A concession up to 150 centipawns can still earn **Bom lance** when the mover’s Stockfish win estimate stays at or above 980 per thousand and falls by at most 10 per thousand. Without WDL data, XC requires a retained lead of at least three pawns and 75% of the prior advantage.
- The last four move cards stay until dismissed or displaced by newer moves. The stack scrolls on narrow screens. Cards survive a page reload. Click **×** to close one or press Escape while its close button has focus. Animations respect reduced motion.
- Each card appears once in move order as soon as local analysis completes. GPT can phrase the spoken explanation differently. A verified tactical refutation goes directly to speech. Slow provider responses never block or rewrite the card. Muted mode stays local. The screenshot uses test commentary with real local engine scores.
- The engine files are unmodified. See [Stockfish source and build information](public/licenses/stockfish-source.txt) and the GPLv3 license in the ZIP. Review distribution obligations before publishing.

### Spoken moves

Playback runs at 1.25× with pitch preserved. A new move supersedes obsolete speech that has not started. The current line can finish. Each move still receives a visual review.

Save your preferred name and ElevenLabs key. Turn on **Narrar lances**. The switch works independently of microphone access. Speech uses your provider credits. Turn it off to keep scanning silently.

- [GPT-6.2 Sol](https://openrouter.ai/openai/gpt-6.2-sol) requests high reasoning and the priority tier. Priority may cost more and actual routing depends on availability. XC uses the [OpenRouter Responses API](https://openrouter.ai/docs/api_reference/responses/overview), which is stateless. Each request carries a random game session ID, the observed SAN line, the three latest coaching exchanges, opening, player perspective and current evaluation. No server-side OpenAI conversation is created. A 1.6-second model timeout or an invalid reply falls back to local coaching. The next request includes the previous spoken comment when playback completed.
- [ElevenLabs](https://elevenlabs.io/docs/api-reference/text-to-dialogue/convert) receives the spoken line. XC uses **Roger — Laid-Back, Casual, Resonant**, Eleven v4, Portuguese, 50% stability, 75% similarity and MP3 at 44.1 kHz / 192 kbps. It uses your name at most once per board session and spells out squares for speech.
- [Audio tags](https://elevenlabs.io/docs/overview/capabilities/text-to-dialogue) mark changes in delivery. An opponent’s blunder can get a chuckle. A tactical reveal can start quietly and land with emphasis. Delivering mate earns applause. Plain moves get fewer cues so the coach stays quick.
- Only [the speech renderer](lib/delivery.ts) can insert tags. Cards, prior comments and model prompts stay clean. If the API explicitly rejects the requested format or model, XC can use 128 kbps or untagged Multilingual v2. A missing premade Roger can fall back to the matching Voice Library entry.
- No FEN, XPath, screenshot or site URL goes to either service. Muted analysis uses neither service.

## Configure

Click the knight, then **Configurar experiência**. XC opens its settings in a browser tab.

![Xapel Coach profile and API key settings](docs/settings.png)

Set a name or nickname, choose **Masculino** or **Feminino**, and enter your OpenRouter and ElevenLabs API keys. Click **Salvar alterações**. All fields are optional. Clear a key and save to remove it.

XC encrypts these four values in the extension’s local IndexedDB. No sync or analytics. Saving settings makes no API calls. The encryption key lives in the same browser profile. Anyone who controls that profile can still read the settings.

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
| Read the selected board | [`captureVisibleTab`](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-captureVisibleTab) uses temporary toolbar access. The [offscreen document](https://developer.chrome.com/docs/extensions/reference/api/offscreen) runs local image recognition and plays speech. |
| Speak moves | Request access to `api.elevenlabs.io` and, if configured, `openrouter.ai` only on opt-in. |
| Use the microphone | Request [`getUserMedia({ audio: true })`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) from a visible extension page after the user opts in. Stop every track when done. |
| Run local WebAssembly | [`wasm-unsafe-eval`](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy) allows WASM in extension pages and workers. Remote scripts and JavaScript eval stay blocked. The full engine uses cross-origin isolation. The ZIP also includes the Lite fallback. |

## Develop

Run `bun run dev`. Load **`dist/chrome-mv3-dev/`** once. Disable the other copy so you click the right knight.

**Ctrl+C** stops hot reload and builds an offline copy in the same folder. Click **Reload** on the extensions page when switching modes so the browser picks up the new manifest. If the server crashed, run `bun run build` and reload. Keep the folder registered to preserve the extension ID and local settings.

Edit [style.css](entrypoints/popup/style.css) to see hot reload. If the popup closes, reopen it. After a manifest change, use **Reload** on the extensions page.

WXT adds `tabs`, `scripting`, localhost access and a reload worker in development. **Ship the production build.**

| Command | Result |
| --- | --- |
| `bun test` | Check host matching, welcome timing, crops, move detection, player perspective, scoring and narration |
| `bun run check` | Generate WXT types and run strict TypeScript checks |
| `bun run build` | Build for production and refresh the offline dev folder when hot reload is stopped |
| `bun run zip` | Rebuild and write a versioned ZIP under `dist/` |
| `bun audit` | Check the dependency tree for known vulnerabilities |

## Next features

[Package research](docs/stack.md) covers XPath, PNG capture, Luxon, OpenRouter, menus, command palettes, arrows and toasts. Install a dependency when a feature needs it.

[AGENTS.md](AGENTS.md) covers project rules and release checks.

## Branding

[Clube Xapel](https://xapel.com.br/) supplied the [wordmark](https://xapel.com.br/assets/clube-xapel.svg), [mascot](https://xapel.com.br/assets/cavalo.webp), [knight icon](https://xapel.com.br/assets/icon.png), underline and [palette](https://xapel.com.br/site.css). All extension assets ship locally. Font licenses ship with [Fraunces](public/brand/fraunces-OFL.txt) and [DM Sans](public/brand/dmsans-OFL.txt).
