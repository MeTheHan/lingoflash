<div align="center">

# LingoFlash

**Instant, zero-break full-page web translation for Chromium browsers.**

Translate any website into your browser's language without waiting for sites to add localization—and without breaking React, Vue, Next.js, or Shadow DOM layouts.

[![Version](https://img.shields.io/badge/version-1.6.1-38bdf8?style=flat-square)](https://github.com/MeTheHan/lingoflash)
[![Manifest V3](https://img.shields.io/badge/manifest-v3-818cf8?style=flat-square)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![TypeScript](https://img.shields.io/badge/typescript-strict-3178c6?style=flat-square)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-2dd4bf?style=flat-square)](./LICENSE)

</div>

---

## Why LingoFlash

Most browser translators either rewrite `innerHTML` (breaking SPA event handlers and hydration), translate slowly one paragraph at a time, or leak memory on infinite-scroll feeds. LingoFlash is built from scratch around three constraints:

1. **Zero DOM Destruction:** Updates existing `Text.nodeValue` nodes in-place and stores originals in `WeakMap` / `WeakRef`. Detached SPA nodes are immediately garbage-collected, and reverting to the original language (`Alt+T`) takes `0ms` with no page reload.
2. **Sub-Second First Paint:** Streams translations over a persistent `chrome.runtime.Port` with adaptive progressive batching (`6` hero blocks → `16` fold blocks → `35` bulk blocks), `6` parallel DOM workers, `8` concurrent HTTP slots, and a 3-tier cache (`L0` content micro-cache → `L1` pre-warmed memory LRU → `L2` IndexedDB with 14-day auto-eviction).
3. **Zero-Downtime Translation:** Defaults to free, zero-API-key **Google Batch** with automatic `429` / `8s` timeout failover to **Microsoft Edge Translator** (native HTML tag handling). Automatically uses **Chrome Built-in On-Device AI** when available, and supports BYOK engines (**DeepL**, **Gemini Flash**, **OpenAI / OpenRouter / local Ollama**).

---

## Architecture Overview

| Layer | Implementation | Purpose |
| :--- | :--- | :--- |
| **DOM Engine** | `IntersectionObserver` (`900px` prefetch) + debounced `MutationObserver` + `WeakRef` tracking | Viewport-first translation, SPA & Shadow DOM support, minimal per-tab RAM |
| **Context Tokenizer** | Inline sibling grouping (`<t0>...</t0>`) + HTML-entity recovery + per-slot fallback | Preserves sentence grammar across `<a>`, `<strong>`, `<span>` without leaking tags |
| **IPC & Cache** | Persistent MV3 `Port`, `0ms` SW settings cache, L0/L1/L2 cache | Eliminates per-batch IPC overhead and repeat network calls |
| **Language Detection** | Offline Chromium CLD3 (`chrome.i18n.detectLanguage`) | Accurate global auto-translate (even on sites with wrong `<html lang>`) & bidirectional `TR ↔ EN` selection translate |
| **UI** | Aura Glassmorphism popup, options, floating pill & GPU-composited left-to-right text reveal | Auto-localized (`en` / `tr`) based on browser locale; respects `prefers-reduced-motion` |

---

## Install Locally

### Requirements
- Node.js 20+
- Chrome, Edge, Brave, Arc, or any Chromium-based browser

### Build from Source

```bash
git clone https://github.com/MeTheHan/lingoflash.git
cd lingoflash
npm install
npm run build
```

### Load in Browser

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select the generated `dist/` folder
4. Open any foreign website and press **`Alt+T`** (or click the LingoFlash toolbar icon)

---

## Features at a Glance

- **Full-Page In-Place Translation (`Alt+T`):** Translates visible text, `document.title`, form attributes (`placeholder`, `title`, `aria-label`, `alt`), and `<select>`/`<option>` dropdowns while protecting `<code>`, `<pre>`, `<kbd>`, `<svg>`, `contenteditable`, `[translate="no"]`, URLs, and numbers.
- **Global & Per-Site Auto-Translate:** Enable auto-translate for all foreign sites or specific domains, with an exclusion list and automatic SPA route-change re-evaluation.
- **Manual Text Translator (Popup):** Switch to the **Text** tab in the popup to type or paste any text with live translation, language swap (`⇄`), auto-flip detection, and 1-click copy—works even on New Tab and `chrome://` pages.
- **Bidirectional Selection Translator:** Highlight any text to get a floating **Lingo: Translate this** button. If the selected text is already in your target language, LingoFlash automatically translates it to your secondary language (toggleable in Options).
- **Privacy-First:** API keys are stored strictly in `chrome.storage.local`. Free engine requests omit browser cookies (`credentials: 'omit'`).

---

## Development

```bash
npm run watch      # Rebuild dist/ on file changes
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm test           # Run Vitest unit tests
```

## Contributing

Issues and pull requests are welcome. If you'd like to add a new UI locale, check [`src/shared/i18n.ts`](./src/shared/i18n.ts) and [`public/_locales/`](./public/_locales/).

## License

[MIT](./LICENSE)
