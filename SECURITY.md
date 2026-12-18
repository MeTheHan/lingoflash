# Security Policy

## Supported Versions

Only the latest minor/patch release on `main` receives active security fixes.

| Version | Supported |
| :--- | :--- |
| `1.6.x` | Yes |
| `< 1.6.0` | No |

## Security Architecture Notes

- **Local-only secrets:** Optional BYOK API keys (DeepL, Gemini, OpenAI) are stored strictly in `chrome.storage.local` and are never synced to third-party servers or logged.
- **No `innerHTML` injection:** The DOM engine mutates `Text.nodeValue` and whitelisted element attributes in-place, preventing XSS injection from translated responses.
- **Cookieless free requests:** Free engine requests (`Google Batch`, `Microsoft Edge`) use `credentials: 'omit'` so browser session cookies are never attached.
- **Shadow DOM isolation:** In-page UI (`StatusPill`, `SelectionTranslator`) renders inside closed Shadow DOM roots.

## Reporting a Vulnerability

If you discover a security vulnerability, **please do not open a public GitHub issue**.

1. Use GitHub's **Security → Report a vulnerability** (Private Vulnerability Reporting) on [`MeTheHan/lingoflash`](https://github.com/MeTheHan/lingoflash/security), or contact the maintainer privately via GitHub.
2. Include a clear description, affected version, reproduction steps, and (if possible) a minimal proof of concept.
3. You can expect an initial acknowledgment within **48 hours** and a coordinated fix timeline once confirmed.
