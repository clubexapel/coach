# Xapel Coach · XC

[![Chrome and Brave](https://img.shields.io/badge/Chrome_%2B_Brave-MV3-ff5225?labelColor=1c1916)](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world)
[![Bun](https://img.shields.io/badge/Bun-1.5.0-fcf6e8?labelColor=1c1916)](https://bun.sh/)
[![WXT](https://img.shields.io/badge/WXT-TypeScript-fcf6e8?labelColor=1c1916)](https://wxt.dev/)
[![Site access](https://img.shields.io/badge/Site_access-opt--in-ff5225?labelColor=1c1916)](wxt.config.ts)

<img src="docs/popup.png" alt="Xapel Coach popup with the Clube Xapel knight and installed version" width="384">

One card per move. A Brazilian Portuguese voice coach follows the game and helps when you pause.

**Use XC for training, review or play that permits engine assistance.** [Lichess fair play](https://lichess.org/page/fair-play) prohibits engine analysis during human games.

## Start playing

1. Open **Configurar experiência**. Save a name and ElevenLabs key. Add OpenRouter for personalized coaching.
2. Open a training board. Click the knight, check the hostname and select **Iniciar neste site**.
3. Allow access to that site. Review the paid services and select **Iniciar treino**. Canceling leaves coaching off.
4. Click **Voltar ao jogo** or press Escape. The **ON** badge marks enabled sites.

<img src="docs/voice.png" alt="Voice training confirmation and paid service disclosure" width="318">
<img src="docs/welcome.png" alt="Xapel Coach welcome dialog with Voltar ao jogo" width="318">

The welcome appears once every seven days per browser profile. Starting again sooner shows a brief confirmation. Use **Encerrar neste site** to stop and revoke the site grant. If you close setup before finishing, **Remover acesso ao site** lets you revoke access from the popup.

Voice is part of every session. XC requests audio playback and never opens the microphone. Earlier activations require fresh confirmation before paid coaching can start. Your saved settings and board selection stay local.

## Follow a board

Click **Selecionar tabuleiro** in XC. Hover over the whole board. Use ↑ and ↓ to switch between nested squares. Click or press Enter to confirm. Escape cancels.

<img src="docs/board.png" alt="XC board selection and player color controls" width="384">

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

<img src="docs/coach.png" alt="Two Stockfish cards to the left of the chessboard in Brave" width="800">

[Stockfish.js 19 Full](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2) runs in a local worker at skill 20, with up to eight threads and 128 MB of hash. XC budgets 260 ms for a live search and up to 320 ms for a same-root verification. It uses up to 1.2 seconds between moves to refine the next baseline. New moves interrupt idle work. There is no depth ceiling. A single-threaded Lite build is the compatibility fallback. These remain time-limited evaluations.

XC checks legal captures, recaptures and newly opened lines to more valuable pieces. A geometric attack alone cannot establish a material loss. For example, a pawn can be tactically safe if capturing it uncovers a queen. The grade still comes from Stockfish. A tactical idea can be sound even when another move scores higher.

- Each card shows **one score**, the evaluation immediately after that move, from your side. Positive favors you. Negative favors your opponent. M means a forced mate at the searched depth. Later searches leave earlier cards alone. Until your side is known, the footer uses White’s perspective. Choosing a color updates the visible scores immediately.
- XC grades the player who moved. The engine’s top choice or a loss of up to 20 centipawns earns **Excelente**. Up to 55 earns **Bom lance**, up to 110 **Imprecisão**, up to 220 **Erro**. A larger loss earns **Erro grave**. Mate and draw use separate rules. A concession up to 150 centipawns can still earn **Bom lance** when the mover’s Stockfish win estimate stays at or above 980 per thousand and falls by at most 10 per thousand. Without WDL data, XC requires a retained lead of at least three pawns and 75% of the prior advantage.
- The last four move cards stay on the left until dismissed or displaced by newer moves. When space is tight, the stack switches to a compact, scrollable layout above or below the board. Cards survive a page reload. Click **×** to close one or press Escape while its close button has focus. Animations respect reduced motion.
- Each confirmed move creates one local card. Piece icons have accessible names. The card shows the player, move, grade, opening when known, tactical fact and score. Neither the language model nor further engine searches can rewrite a published card.
- The engine files are unmodified. See [Stockfish source and build information](public/licenses/stockfish-source.txt) and the GPLv3 license in the ZIP. Review distribution obligations before publishing.

### Voice coach

Roger explains a principle, corrects a mistake or describes a possible opposing plan. XC runs this separately from the cards. A move cancels outdated requests and clips waiting to play. A sentence already playing finishes, even if you move again. Stopping training or changing games silences the session. Playback runs at 1.25× with pitch preserved.

XC replays up to six moves of the Stockfish principal variation with chess.js. For an opponent’s offer the engine declines, it can spend another 320 ms comparing the best legal capture on the same position. This extra search runs separately from the card. The coach distinguishes a missed alternative from a reply you can play now.

For example, a bishop on a4 looks free. If the rook on a1 takes it, a black rook can give mate on e1. In the test position, advancing the f-pawn to f3 instead gives the king a flight square on f2.

Stockfish keeps refining the position in short, interruptible searches. With the board visible, a confirmed position and your color known, XC can speak twice during your turn.

- After about **14 seconds**, expect a question or a hint. Think through the tactic first.
- After about **36 seconds**, XC checks a Stockfish candidate against the legal moves. A capture gets a recapture check. This line goes directly to Roger. The timing excludes search and speech latency.
- Two deep searches must agree before XC mentions a possible draw in a balanced endgame or resignation in a severely losing position. It never plays a move, offers a draw or resigns for you.

Speech uses provider credits. XC limits extra prompts to two per confirmed ply, including across reloads. Further analysis on the same position stays local. Use **Encerrar neste site** to stop.

- [GPT-6.2 Sol](https://openrouter.ai/openai/gpt-6.2-sol) requests high reasoning and the priority tier. Priority may cost more and actual routing depends on availability. XC uses the [OpenRouter Responses API](https://openrouter.ai/docs/api_reference/responses/overview), which is stateless. Each request carries a random game session ID, the observed SAN line, up to four recent comments, opening, player perspective, current evaluation and verified continuations when available. No server-side OpenAI conversation is created. XC uses local wording if OpenRouter is absent, rejects the request, returns invalid text or takes longer than 3.2 seconds for a simple move, 4.4 seconds for a calculated line or 5 seconds for a hint. The next request can include the sentence still playing.
- [ElevenLabs](https://elevenlabs.io/docs/api-reference/text-to-dialogue/convert) receives the spoken line. XC uses **Roger — Laid-Back, Casual, Resonant**, Eleven v4, Portuguese, 50% stability, 75% similarity and MP3 at 44.1 kHz / 192 kbps. It uses your name at most once per board session and spells out squares for speech.
- [Audio tags](https://elevenlabs.io/docs/overview/capabilities/text-to-dialogue) mark changes in delivery. An opponent’s blunder can get a chuckle. A trap can shift from a whisper to a warning and then an emphatic alternative. Roger can slow down for a correction and mark an opening with a bell. Delivering mate earns applause. Plain moves get fewer cues so the coach stays quick.
- Only [the speech renderer](lib/delivery.ts) can insert tags. Cards, prior comments and model prompts stay clean. If the API explicitly rejects the requested format or model, XC can use 128 kbps or untagged Multilingual v2. A missing premade Roger can fall back to the matching Voice Library entry.
- No FEN, XPath, screenshot or site URL goes to either service.

## Configure

Click the knight, then **Configurar experiência**. XC opens its settings in a browser tab.

![Xapel Coach profile and API key settings](docs/settings.png)

Set a name or nickname, choose **Masculino** or **Feminino**, and enter your OpenRouter and ElevenLabs API keys. Click **Salvar alterações**. Starting requires a name and ElevenLabs key. Gender and OpenRouter are optional. Clear a key and save to remove it.

XC encrypts these four values in the extension’s local IndexedDB. No sync or analytics. Saving settings makes no API calls. The encryption key lives in the same browser profile. Anyone who controls that profile can still read the settings.

Development and production have separate extension IDs. Store local integration credentials in the ignored `.env` only. Keep `.env.example` blank. The extension reads settings from the profile and never loads test credentials.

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
| Coach by voice | **Iniciar treino** requests `offscreen`, access to `api.elevenlabs.io` and, if configured, `openrouter.ai`. |
| Run local WebAssembly | [`wasm-unsafe-eval`](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy) allows WASM in extension pages and workers. Remote scripts and JavaScript eval stay blocked. The full engine uses cross-origin isolation. The ZIP also includes the Lite fallback. |

## Develop

Run `bun run dev`. Load **`dist/chrome-mv3-dev/`** once. Disable the other copy so you click the right knight.

**Ctrl+C** stops hot reload and builds an offline copy in the same folder. Click **Reload** on the extensions page when switching modes so the browser picks up the new manifest. If the server crashed, run `bun run build` and reload. Keep the folder registered to preserve the extension ID and local settings.

Edit [style.css](entrypoints/popup/style.css) to see hot reload. If the popup closes, reopen it. After a manifest change, use **Reload** on the extensions page.

WXT adds `tabs`, `scripting`, localhost access and a reload worker in development. **Ship the production build.**

| Command | Result |
| --- | --- |
| `bun test` | Check host matching, welcome timing, crops, move detection, player perspective, scoring and narration |
| `bun run test:live` | Billable OpenRouter and ElevenLabs check on a synthetic opening with `OPENROUTER_API_KEY` and `ELEVENLABS_API_KEY` from `.env`. Allows 20 seconds for model diagnostics. |
| `bun run check` | Generate WXT types and run strict TypeScript checks |
| `bun run build` | Build for production and refresh the offline dev folder when hot reload is stopped |
| `bun run zip` | Rebuild and write a versioned ZIP under `dist/` |
| `bun audit` | Check the dependency tree for known vulnerabilities |

## Next features

[Package research](docs/stack.md) covers XPath, PNG capture, Luxon, OpenRouter, menus, command palettes, arrows and toasts. Install a dependency when a feature needs it.

[AGENTS.md](AGENTS.md) covers project rules and release checks.

## Branding

[Clube Xapel](https://xapel.com.br/) supplied the [wordmark](https://xapel.com.br/assets/clube-xapel.svg), [mascot](https://xapel.com.br/assets/cavalo.webp), [knight icon](https://xapel.com.br/assets/icon.png), underline and [palette](https://xapel.com.br/site.css). All extension assets ship locally. Font licenses ship with [Fraunces](public/brand/fraunces-OFL.txt) and [DM Sans](public/brand/dmsans-OFL.txt).
