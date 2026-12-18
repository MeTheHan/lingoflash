# Contributing to LingoFlash

Thank you for your interest in contributing to **LingoFlash**! Whether you're fixing a DOM edge case, adding a new UI locale, or improving translation speed, your contributions are welcome.

## Development Setup

```bash
git clone https://github.com/MeTheHan/lingoflash.git
cd lingoflash
npm install
npm run build
```

Load the generated `dist/` folder via `chrome://extensions` → **Developer mode** → **Load unpacked**.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run watch` | Rebuild `dist/` automatically on file changes |
| `npm run typecheck` | Strict TypeScript type-check (`tsc --noEmit`) |
| `npm test` | Run the Vitest unit test suite |
| `npm run build` | Production build (ESM + IIFE content bundle) |
| `npm run icons` | Regenerate PNG icons in `public/icons/` |

## Project Structure

- `src/content/` — Viewport-first DOM engine, inline context tokenizer, filters, Shadow DOM UI, Aura reveal FX
- `src/engines/` — Translation engines (`google`, `microsoft`, `chrome-ai`, `deepl`, `llm`), 3-tier cache, failover manager
- `src/background/` — MV3 Service Worker, persistent `Port` streaming tunnel, CLD3 language detector
- `src/popup/` & `src/options/` — Aura Glassmorphism popup (Page + Manual Text tabs) and Options page
- `src/shared/` — Typed settings, storage helpers, language catalog, and `i18n.ts`
- `tests/` — Vitest unit tests (`happy-dom`)

## Adding a New UI Locale

1. Add the locale dictionary to `MESSAGES` in `src/shared/i18n.ts` and update `detectUILocale()`.
2. Add `public/_locales/<locale>/messages.json` for Chrome manifest localization.
3. Add a test case in `tests/i18n.test.ts`.

## Pull Request Checklist

- [ ] `npm run typecheck` passes with 0 errors
- [ ] `npm test` passes (add tests for new behavior or bug fixes)
- [ ] `npm run build` completes cleanly
- [ ] No API keys, tokens, or `.zip` build artifacts are committed
- [ ] DOM changes never introduce memory leaks (prefer `WeakMap` / `WeakRef` / `WeakSet`) or break React/Vue hydration
