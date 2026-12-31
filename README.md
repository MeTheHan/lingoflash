<div align="center">

<img src="./assets/header.svg" alt="LingoFlash — Instant, Zero-Break Full-Page Web Translator" width="100%" />

<br />

<a href="https://github.com/MeTheHan/lingoflash/releases/latest">
  <img src="https://img.shields.io/badge/Download_Latest_Extension-v1.7.0-38bdf8?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download Latest Extension" />
</a>

<br /><br />

[![GitHub Stars](https://img.shields.io/github/stars/MeTheHan/lingoflash?style=flat-square&logo=github&color=818cf8)](https://github.com/MeTheHan/lingoflash/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/MeTheHan/lingoflash?style=flat-square&logo=github&color=38bdf8)](https://github.com/MeTheHan/lingoflash/network/members)
[![License: MIT](https://img.shields.io/github/license/MeTheHan/lingoflash?style=flat-square&color=2dd4bf)](./LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-0ea5e9?style=flat-square&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7_Strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)

<p>
  <a href="#see-it-in-action">See It In Action</a> &nbsp;·&nbsp;
  <a href="#why-lingoflash">Why LingoFlash</a> &nbsp;·&nbsp;
  <a href="#features">Features</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#faq">FAQ</a>
</p>

</div>

---

<div align="center">
  <a href="https://github.com/MeTheHan/lingoflash/releases/latest">
    <img src="./assets/hero-banner.jpg" alt="LingoFlash Aura Glassmorphism Product Showcase" width="100%" />
  </a>
</div>

---

## See It In Action

<div align="center">
  <img src="./assets/demo.gif" alt="LingoFlash live full-page and manual translation workflow" width="840" />
</div>

> Press **`Alt+T`** on any webpage to sweep translations into view in-place without touching `<code>` blocks or React/Vue state—or switch to the popup's **Text** tab for live manual translation on any tab, including `chrome://newtab`.

---

## Why LingoFlash?

Reading the web in your own language shouldn't depend on whether a website chose to localize. Existing translators either mutate `innerHTML` (breaking SPA buttons and hydration), leak per-tab memory on infinite-scroll feeds, throttle on rate limits, or require paid API keys out of the box.

| Capability | LingoFlash | Chrome Built-in Translate | Typical LLM / OSS Extensions |
| :--- | :---: | :---: | :---: |
| **Zero-Break React / Vue / Next.js DOM (`Text.nodeValue`)** | **Yes** | Partial (wraps `<font>`) | Often breaks hydration |
| **0ms Lossless Restore (No Reload)** | **Yes (`WeakMap`)** | Reloads or leaves tags | Often requires reload |
| **Memory-Safe on Infinite Scroll (`WeakRef` / `WeakSet`)** | **Yes** | Yes | Often leaks detached nodes |
| **Automatic Dual-Free Failover (`429` / `8s` Timeout)** | **Google ↔ Microsoft** | Single provider | Usually fails on `429` |
| **Works Free with Zero API Key + Optional BYOK** | **6 Engines** | Google only | Usually BYOK-only |
| **Offline CLD3 Auto-Detect (Ignores Wrong `<html lang>`)** | **Yes** | Yes | Rarely |
| **Manual Text Translator + Bidirectional Selection** | **Built-in** | No | Separate extension |

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Sub-Second Parallel Pipeline</h3>
      Streams batches over a persistent MV3 <code>chrome.runtime.Port</code> with <b>top-to-bottom visual sorting</b> (<code>rect.top</code>), popup <b>TLS/HTTP2 pre-warming</b>, <b>Turbo Hedged Racing</b> (races backup free engine if primary stalls &gt;850ms), adaptive progressive sizing (<b>6</b> → <b>16</b> → <b>35</b>), and a 3-tier cache.
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ Zero-Break &amp; Memory-Safe DOM</h3>
      Updates existing <code>Text.nodeValue</code> nodes in-place instead of rewriting <code>innerHTML</code>. Tracks translated nodes with <code>WeakRef</code>/<code>WeakSet</code>, preserves inline <code>&lt;a&gt;</code>/<code>&lt;strong&gt;</code> context with HTML-entity recovery, and skips <code>&lt;code&gt;</code>, <code>&lt;pre&gt;</code>, <code>&lt;svg&gt;</code>, URLs, and numbers.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔄 6 Engines + Smart Glossary (5 Domain Packs)</h3>
      Free <b>Google Batch</b> + <b>Microsoft Edge</b> failover, <b>Chrome Built-in AI</b>, and BYOK (<b>DeepL</b>, <b>Gemini</b>, <b>OpenAI / Ollama</b>). Built-in <b>Smart Glossary</b> shields technical/brand terms or enforces custom <code>source =&gt; target</code> mappings across all 6 engines with 5 curated domain packs + DeepL CSV/JSON import &amp; export.
    </td>
    <td width="50%" valign="top">
      <h3>✨ Aura Glass UI, Manual &amp; Selection Modes</h3>
      Obsidian Aura Glassmorphism popup with <b>Page | Text</b> tabs (live manual translator with <code>⇄</code> swap), bidirectional selection translator (<i>"Lingo: Translate this"</i>), offline CLD3 auto-translate with SPA route detection, toggleable left-to-right Aura reveal animation, and automatic browser locale UI (<code>en</code> / <code>tr</code>).
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart TD
    A["Webpage / SPA / Open Shadow DOM"] --> B["IntersectionObserver (900px Prefetch) + Debounced MutationObserver"]
    B --> C["Filter & Context Tokenizer (Inline &lt;t0&gt; Grouping, Code Skip)"]
    C --> D{"L0 Content Micro-Cache (0ms Zero-IPC)"}
    D -- "Hit" --> J["In-Place Text.nodeValue Update + One-Shot Aura Reveal"]
    D -- "Miss (6 Parallel Workers)" --> E["Persistent MV3 chrome.runtime.Port"]
    E --> F["Service Worker (0ms Cached Settings + In-Flight Dedup)"]
    F --> G{"L1 Memory LRU (10k) & L2 IndexedDB (25k / 14d TTL)"}
    G -- "Hit" --> J
    G -- "Miss (8 Concurrent Slots)" --> H{"Engine Router & Failover"}
    H --> H1["Chrome Built-in AI (On-Device)"]
    H --> H2["Google Batch (8s Timeout)"]
    H2 -- "429 / Error Cooldown" --> H3["Microsoft Edge (HTML Mode)"]
    H --> H4["BYOK: DeepL / Gemini / OpenAI / Ollama"]
    H1 & H2 & H3 & H4 --> I["Write-Through L1/L2 Cache"]
    I --> J
```

---

<details>
<summary><strong>Deep Dive: DOM Safety, Memory &amp; Security</strong></summary>

<br />

- **No `innerHTML` mutations:** Only `Text.nodeValue` and safe attributes (`placeholder`, `title`, `aria-label`, `alt`, button `value`) are updated—preventing XSS and preserving React/Vue/Next.js fiber trees.
- **Zero detached-DOM leaks:** Translated `Text` nodes, attribute elements, and ShadowRoots are held via `WeakRef` / `WeakSet` with automatic pruning (`PRUNE_THRESHOLD = 400`), so navigated-away SPA views are immediately freed by GC.
- **Zero leaked inline tags:** If a plain-text engine drops or corrupts `<t0>...</t0>` placeholders, `parseTaggedTranslation()` recovers HTML-escaped entities (`&lt;t0&gt;`) first and falls back cleanly to per-slot translation so raw tags never reach the screen.
- **Privacy & local-only secrets:** Free requests use `credentials: 'omit'` (never sending Google/Microsoft cookies). Optional BYOK keys live strictly in `chrome.storage.local`.

</details>

<details>
<summary><strong>Supported Engines &amp; Keyboard Shortcuts</strong></summary>

<br />

| Engine | API Key | Inline Tag Mode | Notes |
| :--- | :---: | :---: | :--- |
| **Google Batch** (`google`) | Free / None | Tolerant `<t0>` + entity recovery | Default; packs up to 35 segments/request (`credentials: 'omit'`) |
| **Microsoft Edge** (`microsoft`) | Free / None | Native `textType=html` | Selectable directly & automatic `429` / `8s` failover for Google |
| **Chrome Built-in AI** (`chrome-ai`) | Free / None | On-device local | Auto-prioritized when language pair is `'available'` in Chrome 138+ |
| **DeepL API** (`deepl`) | BYOK (Free/Pro) | Native `tag_handling: 'xml'` | Auto-routes `:fx` keys to `api-free.deepl.com` |
| **Gemini Flash** (`gemini`) | BYOK | Strict JSON batch | Context-aware translation (`gemini-2.0-flash` default) |
| **OpenAI / Ollama** (`openai`) | BYOK / Local | Strict JSON batch | Works with OpenAI, OpenRouter, Groq, or `http://localhost:11434/v1` |

**Shortcuts:**
- `Alt+T` — Toggle full-page translation / instant `0ms` restore to original.
- `Ctrl+Enter` / `Cmd+Enter` — Trigger immediate translation in the popup **Text** tab.
- `Esc` — Dismiss the floating selection translation card.

</details>

<details id="faq">
<summary><strong>Frequently Asked Questions (FAQ)</strong></summary>

<br />

**Does LingoFlash require an API key?**  
No. Out of the box it uses free Google Batch with automatic Microsoft Edge failover (and Chrome Built-in AI on supported browsers). DeepL, Gemini, and OpenAI/Ollama are completely optional.

**Why did my browser show English (or Turkish) UI automatically?**  
LingoFlash detects your browser locale (`chrome.i18n.getUILanguage()`) to automatically set both the UI language (`en` / `tr`) and your default target translation language.

**Can I turn off the selection button or the left-to-right sweep animation?**  
Yes. Both *"Show 'Lingo: Translate this' button when text is selected"* and *"Play smooth left-to-right Aura reveal animation"* can be toggled independently in **Settings → General Settings**.

**Why doesn't auto-translate trigger on a Turkish site that has `<html lang="en">`?**  
LingoFlash uses Chromium's offline CLD3 neural language detector (`chrome.i18n.detectLanguage`) on actual visible page text instead of blindly trusting `<html lang>`.

</details>

---

## Quick Start

### Option A: Install Prebuilt ZIP (Fastest)

1. Download the latest `lingoflash-v1.7.0.zip` from [**Releases**](https://github.com/MeTheHan/lingoflash/releases/latest) and extract it.
2. Open `chrome://extensions` in Chrome, Edge, Brave, or Arc.
3. Enable **Developer mode** (top right), click **Load unpacked**, and select the extracted folder.
4. Visit any webpage and press **`Alt+T`**—or click the toolbar icon to use the **Text** translator.

### Option B: Build from Source

```bash
git clone https://github.com/MeTheHan/lingoflash.git
cd lingoflash
npm install
npm run build
```

Then load the generated `dist/` folder via `chrome://extensions` → **Load unpacked**.

---

## Local Development

```bash
npm run watch      # Rebuild dist/ automatically on file changes
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm test           # Run Vitest unit test suite (happy-dom)
npm run icons      # Regenerate PNG extension icons in public/icons/
```

Contributions are welcome—see [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md).

---

## Star History

<div align="center">
  <a href="https://star-history.com/#MeTheHan/lingoflash&Date">
    <img src="https://api.star-history.com/svg?repos=MeTheHan/lingoflash&type=Date&theme=dark" alt="Star History Chart" width="100%" />
  </a>
</div>

---

<div align="center">
  <p>If LingoFlash makes the web easier to read, consider giving the repo a star ⭐</p>
  <p>Released under the <a href="./LICENSE">MIT License</a>.</p>
</div>
