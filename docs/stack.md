# XC package choices

Start with the platform. Native XPath and a canvas cover the first capture flow. Spend the dependency budget on interaction quality.

These are recommendations. The settings page uses [idb-keyval](https://github.com/jakearchibald/idb-keyval) for local storage. Saving credentials makes no provider calls.

## XPath → PNG

| Job | First choice | When to use something else |
| --- | --- | --- |
| Locate a page element | [`document.evaluate()`](https://developer.mozilla.org/en-US/docs/Web/API/Document/evaluate) | Use CSS selectors when you control the markup. Long absolute XPaths break when a wrapper moves. |
| Preserve visible pixels | [`tabs.captureVisibleTab()`](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-captureVisibleTab) and [`OffscreenCanvas`](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/convertToBlob) | A screenshot includes anything covering the target and misses everything outside the viewport. |
| Render an entire DOM subtree | [`html-to-image`](https://github.com/bubkoo/html-to-image) via `toBlob()` | Test [`modern-screenshot`](https://github.com/qq15725/modern-screenshot) for repeated renders with a reusable context. Both rebuild the image. Cross-origin assets, fonts and video can break fidelity. |

### Capture flow

1. On a user action, use [`activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) and [`scripting.executeScript()`](https://developer.chrome.com/docs/extensions/reference/api/scripting). Pass the XPath as an argument. The popup’s own document contains the popup.
2. Resolve the element inside the target frame. Return plain coordinates and viewport dimensions. Handle invalid expressions, missing matches and restricted pages separately. Frames need their own targeting and access. XPath stops at shadow boundaries.
3. Hide XC overlays. Require the full target to be visible. Capture PNG in the same window. Abort if the active tab, document or bounds changed during capture.
4. Scale CSS coordinates by `bitmap.width / innerWidth` and `bitmap.height / innerHeight` for a normal desktop viewport. Round the outer edges outward. Check browser zoom and high-DPI displays. Reject unsupported pinch zoom until tested.
5. Crop locally. Discard the full screenshot. Let the user inspect the crop before sending it anywhere.

The two relevant calls run in different contexts.

```ts
// In the page’s isolated world
const node = document.evaluate(
  xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null,
).singleNodeValue;
if (!(node instanceof Element)) throw new Error('XPath did not select an element.');
const bounds = node.getBoundingClientRect().toJSON();
```

```ts
// In the extension, after drawing the crop into an OffscreenCanvas
const png = await canvas.convertToBlob({ type: 'image/png' });
const file = new File([png], 'xapel.png', { type: png.type });
const bytes = await png.arrayBuffer();
```

Use whichever output the consumer needs. An `ArrayBuffer` works in the browser without a Node polyfill. Keep binary work in one context where possible.

## Time and vision

| Need | Choice | Reason |
| --- | --- | --- |
| Dates, zones and intervals | [Luxon](https://github.com/moment/luxon/blob/master/docs/zones.md) | Store instants in UTC. Format in the user’s zone. Use `performance.now()` for elapsed time. Plain `Intl.DateTimeFormat` covers simple display. |
| Image + prompt → text | [OpenRouter TypeScript SDK](https://openrouter.ai/docs/sdks/typescript/overview) on an authenticated backend | One provider integration. Choose a [vision model and endpoint](https://openrouter.ai/blog/tutorials/image-generation-models/) that accept the crop’s input format. An image generator solves a different problem. |
| Multiple providers or a shared streaming API | [AI SDK with OpenRouter](https://ai-sdk.dev/providers/community-providers/openrouter) | Use this route if provider portability matters. Pick one SDK path. |

```sh
# Extension, once timezone logic exists
bun add luxon
bun add -d @types/luxon

# Backend only, choose one
bun add @openrouter/sdk
# Alternative for the AI SDK
bun add ai @openrouter/ai-sdk-provider zod
```

Keep a shared OpenRouter key server-side. Rate-limit requests and cap image size, timeout and spend. Allow cancellation. For user-funded access, evaluate [OpenRouter OAuth PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth). A bundled environment variable is public.

## Interaction design

| Surface | Default | Upgrade trigger |
| --- | --- | --- |
| Menus | Native buttons and a [popover](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API) for a few actions. [`chrome.contextMenus`](https://developer.chrome.com/docs/extensions/reference/api/contextMenus) for browser right-click actions. | Choose [Base UI Menu](https://base-ui.com/react/components/menu) for nested React menus with keyboard navigation. |
| Command palette | [`chrome.commands`](https://developer.chrome.com/docs/extensions/reference/api/commands) for configurable shortcuts. | Evaluate [ninja-keys](https://github.com/ssleptsov/ninja-keys) for vanilla TS. Choose [cmdk](https://github.com/dip/cmdk) if React is already in use. Mount its portal inside the overlay. |
| Pointers and arrows | [Floating UI](https://floating-ui.com/docs/autoUpdate) with `offset`, `flip`, `shift` and [`arrow`](https://floating-ui.com/docs/arrow). Draw longer arrows with SVG. | Use [Driver.js](https://driverjs.com/docs/installation) for a guided sequence with a spotlight. A single hint needs no tour engine. |
| Toasts | One persistent `role="status"` region for short feedback. | Use [Base UI Toast](https://base-ui.com/react/components/toast) if Base UI is installed, or [Sonner](https://sonner.emilkowal.ski/) for a standalone React toast queue. Keep actionable failures visible. |
| Long-running analysis | A [side panel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) can stay open while the user interacts with the page. | Feature-detect it in Brave. Keep an in-page fallback. Closing the popup must never lose a result. |

**First UI dependency** — `bun add @floating-ui/dom` when the first anchored hint ships. Call the cleanup function from `autoUpdate` on dismissal. Mount page UI with [WXT’s Shadow Root helper](https://wxt.dev/guide/essentials/content-scripts.html) to contain CSS. Keep decorative arrows transparent to pointer events.

**If menus get complex** — add [WXT’s React module](https://wxt.dev/guide/essentials/frontend-frameworks.html) and React at that point. Keep React out of the page capture code. Load the palette on demand.

**Acceptance test** — keyboard only, Escape restores focus, reduced motion works, 125% zoom, scroll during an open hint, remove the target, switch tabs mid-capture, cancel a slow response. No stale arrows. No accidental uploads.
