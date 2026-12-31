import { fastHash } from './hash';

export interface GlossaryRule {
  source: string;
  /** Empty string or undefined means Do-Not-Translate (keep original verbatim). */
  target?: string;
  caseSensitive?: boolean;
}

export type GlossaryPackId = 'software-dev' | 'ai-ml' | 'cybersec' | 'finance-saas' | 'gaming-hw';

export interface GlossaryPack {
  id: GlossaryPackId;
  nameEn: string;
  nameTr: string;
  descriptionEn: string;
  descriptionTr: string;
  terms: string[];
}

export const BUILTIN_GLOSSARY_PACKS: GlossaryPack[] = [
  {
    id: 'software-dev',
    nameEn: 'Software & DevOps',
    nameTr: 'Yazılım & DevOps',
    descriptionEn: 'Git, React, API, Docker, Pull Request, Commit, CI/CD, TypeScript…',
    descriptionTr: 'Git, React, API, Docker, Pull Request, Commit, CI/CD, TypeScript…',
    terms: [
      'Pull Request', 'Merge Request', 'Code Review', 'Open Source', 'Full-Stack',
      'Docker Compose', 'Visual Studio Code', 'VS Code', 'GitHub Actions', 'CI/CD',
      'GitHub', 'GitLab', 'Bitbucket', 'TypeScript', 'JavaScript', 'WebAssembly',
      'PostgreSQL', 'MongoDB', 'Kubernetes', 'Microservices', 'Serverless',
      'Cloudflare', 'WebSocket', 'Middleware', 'Repository', 'Framework',
      'Frontend', 'Backend', 'DevOps', 'Docker', 'Vercel', 'Netlify',
      'Next.js', 'Node.js', 'React', 'Vue', 'Svelte', 'Astro', 'Vite',
      'GraphQL', 'OAuth', 'Webhook', 'Endpoint', 'Payload', 'Commit',
      'Branch', 'Merge', 'Deploy', 'Regex', 'Redis', 'NoSQL', 'JSON',
      'YAML', 'REST', 'API', 'SDK', 'CLI', 'IDE', 'JWT', 'SQL', 'Git',
    ],
  },
  {
    id: 'ai-ml',
    nameEn: 'AI, ML & LLMs',
    nameTr: 'Yapay Zeka & LLM',
    descriptionEn: 'LLM, Prompt, RAG, Fine-tuning, Embedding, Transformer, Agentic, Ollama…',
    descriptionTr: 'LLM, Prompt, RAG, Fine-tuning, Embedding, Transformer, Agentic, Ollama…',
    terms: [
      'Machine Learning', 'Deep Learning', 'Context Window', 'Fine-tuning',
      'Hugging Face', 'Zero-Shot', 'Few-Shot', 'API Key', 'Transformer',
      'Quantization', 'Hallucination', 'Multimodal', 'TensorFlow', 'Embedding',
      'Benchmark', 'Inference', 'Diffusion', 'DeepSeek', 'OpenAI', 'Gemini',
      'Claude', 'Ollama', 'PyTorch', 'Agentic', 'Prompt', 'Token',
      'CUDA', 'LoRA', 'LLM', 'RAG', 'MCP', 'GPU',
    ],
  },
  {
    id: 'cybersec',
    nameEn: 'Cybersecurity & Networking',
    nameTr: 'Siber Güvenlik & Ağ',
    descriptionEn: 'Zero-Day, Phishing, Firewall, SSH, TLS, DDoS, XSS, CORS, CVE…',
    descriptionTr: 'Zero-Day, Phishing, Firewall, SSH, TLS, DDoS, XSS, CORS, CVE…',
    terms: [
      'SQL Injection', 'Zero-Day', 'Ransomware', 'Encryption', 'Phishing',
      'Firewall', 'Pentest', 'Sandbox', 'HTTPS', 'DDoS', 'CORS', 'CSRF',
      'SIEM', 'CVSS', 'SSH', 'TLS', 'SSL', 'VPN', 'DNS', 'CDN', 'XSS',
      'CSP', 'SOC', 'CVE',
    ],
  },
  {
    id: 'finance-saas',
    nameEn: 'SaaS, Finance & Web3',
    nameTr: 'SaaS, Finans & Web3',
    descriptionEn: 'SaaS, ARR, MRR, Churn, KPI, ROI, MVP, Blockchain, DeFi, Smart Contract…',
    descriptionTr: 'SaaS, ARR, MRR, Churn, KPI, ROI, MVP, Blockchain, DeFi, Smart Contract…',
    terms: [
      'Smart Contract', 'Seed Round', 'Series A', 'Blockchain', 'Freemium',
      'Liquidity', 'Staking', 'Churn', 'DeFi', 'Web3', 'SaaS', 'ARR',
      'MRR', 'ROI', 'KPI', 'B2B', 'B2C', 'MVP', 'PMF', 'IPO', 'ETF', 'NFT',
    ],
  },
  {
    id: 'gaming-hw',
    nameEn: 'Gaming & Hardware',
    nameTr: 'Oyun & Donanım',
    descriptionEn: 'Ray Tracing, DLSS, FSR, FPS, VRAM, OLED, NVMe, Speedrun, DLC, NPC…',
    descriptionTr: 'Ray Tracing, DLSS, FSR, FPS, VRAM, OLED, NVMe, Speedrun, DLC, NPC…',
    terms: [
      'Ray Tracing', 'Patch Notes', 'Overclock', 'Speedrun', 'Latency',
      'DLSS', 'OLED', 'VRAM', 'NVMe', 'Co-op', 'Ping', 'Buff', 'Nerf',
      'Meta', 'FPS', 'FSR', 'HDR', 'CPU', 'GPU', 'SSD', 'DLC', 'NPC',
      'PvP', 'PvE',
    ],
  },
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses user-entered glossary lines:
 * - `React` -> Do-Not-Translate (case-insensitive)
 * - `!Next` -> Do-Not-Translate (case-sensitive exact match)
 * - `Dashboard => Kontrol Paneli` -> Custom mapping
 * - `Prompt -> İstem` or `Prompt = İstem` -> Custom mapping
 * - Lines starting with `#` or `//` are ignored comments.
 */
export function parseGlossaryText(raw: string): GlossaryRule[] {
  const rules: GlossaryRule[] = [];
  const seen = new Set<string>();

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

    let caseSensitive = false;
    let body = trimmed;
    if (body.startsWith('!')) {
      caseSensitive = true;
      body = body.slice(1).trim();
    }

    const sepMatch = body.match(/^(.*?)\s*(?:=>|->|=|\t)\s*(.+)$/);
    let source: string;
    let target: string | undefined;

    if (sepMatch) {
      source = sepMatch[1].trim();
      target = sepMatch[2].trim();
    } else {
      source = body;
      target = undefined;
    }

    if (!source || source.length > 100) continue;
    const dedupKey = caseSensitive ? `CS:${source}` : `CI:${source.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    rules.push({ source, target: target || undefined, caseSensitive });
  }

  return rules;
}

/**
 * Imports glossary rules from JSON array or CSV/TSV (DeepL-compatible 1-col or 2-col format).
 */
export function importGlossaryFile(content: string): GlossaryRule[] {
  const trimmed = content.trim();
  if (!trimmed) return [];

  // JSON format: [{ source, target?, caseSensitive? }] or string[]
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : (parsed as { rules?: unknown; glossary?: unknown })?.rules ??
          (parsed as { glossary?: unknown })?.glossary;
      if (Array.isArray(arr)) {
        const out: GlossaryRule[] = [];
        for (const item of arr) {
          if (typeof item === 'string' && item.trim()) {
            out.push({ source: item.trim() });
          } else if (item && typeof item === 'object' && typeof (item as GlossaryRule).source === 'string') {
            const r = item as GlossaryRule;
            const src = r.source.trim();
            if (src) {
              out.push({
                source: src,
                target: typeof r.target === 'string' && r.target.trim() ? r.target.trim() : undefined,
                caseSensitive: Boolean(r.caseSensitive),
              });
            }
          }
        }
        return out;
      }
    } catch {
      // Fall through to CSV/text parser
    }
  }

  // CSV / TSV / Plain text parser
  const rules: GlossaryRule[] = [];
  const lines = trimmed.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    // Skip standard CSV header row
    if (i === 0 && /^"?(source|term|original)"?\s*[,;\t]/i.test(line)) continue;

    // Split CSV respecting quotes
    if (line.includes(',') && !line.includes('=>') && !line.includes('->')) {
      const cols = line
        .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
        .map((c) => c.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
      if (cols[0]) {
        rules.push({ source: cols[0], target: cols[1] || undefined });
      }
    } else {
      rules.push(...parseGlossaryText(line));
    }
  }
  return rules;
}

export function serializeGlossaryToText(rules: GlossaryRule[]): string {
  return rules
    .map((r) => {
      const prefix = r.caseSensitive ? '!' : '';
      return r.target ? `${prefix}${r.source} => ${r.target}` : `${prefix}${r.source}`;
    })
    .join('\n');
}

export function serializeGlossaryToCsv(rules: GlossaryRule[]): string {
  const esc = (v: string) => (/[,"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = ['source,target'];
  for (const r of rules) {
    rows.push(`${esc(r.source)},${esc(r.target ?? '')}`);
  }
  return rows.join('\n');
}

/**
 * Merges custom user rules (highest priority) with enabled built-in domain packs.
 * Sorted longest-source-first so multi-word phrases always match before sub-words.
 */
export function resolveActiveGlossary(
  enabledPacks: GlossaryPackId[],
  customRules: GlossaryRule[],
): GlossaryRule[] {
  const merged: GlossaryRule[] = [];
  const seen = new Set<string>();

  // Custom rules take precedence over built-in packs
  for (const r of customRules) {
    const src = r.source.trim();
    if (!src) continue;
    const key = r.caseSensitive ? `CS:${src}` : `CI:${src.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ ...r, source: src });
  }

  for (const packId of enabledPacks) {
    const pack = BUILTIN_GLOSSARY_PACKS.find((p) => p.id === packId);
    if (!pack) continue;
    for (const term of pack.terms) {
      const key = `CI:${term.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({ source: term, caseSensitive: false });
    }
  }

  // Longest terms first to prevent partial overrides (e.g. "Pull Request" before "Request")
  merged.sort((a, b) => b.source.length - a.source.length);
  return merged;
}

export function computeGlossarySignature(rules: GlossaryRule[]): string {
  if (rules.length === 0) return '0';
  const raw = rules.map((r) => `${r.caseSensitive ? '1' : '0'}:${r.source}=${r.target ?? ''}`).join('|');
  return fastHash(raw);
}

export interface CompiledGlossary {
  signature: string;
  rules: GlossaryRule[];
  ciRegex: RegExp | null;
  csRegex: RegExp | null;
  ciMap: Map<string, GlossaryRule>;
  csMap: Map<string, GlossaryRule>;
}

function buildBoundaryPattern(terms: string[]): string {
  // Unicode letter/number negative lookbehind/lookahead so "API" never matches inside "capital"
  const body = terms.map(escapeRegex).join('|');
  return `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`;
}

export function compileGlossary(rules: GlossaryRule[]): CompiledGlossary {
  const signature = computeGlossarySignature(rules);
  const ciMap = new Map<string, GlossaryRule>();
  const csMap = new Map<string, GlossaryRule>();
  const ciTerms: string[] = [];
  const csTerms: string[] = [];

  for (const r of rules) {
    if (r.caseSensitive) {
      csMap.set(r.source, r);
      csTerms.push(r.source);
    } else {
      ciMap.set(r.source.toLowerCase(), r);
      ciTerms.push(r.source);
    }
  }

  return {
    signature,
    rules,
    ciRegex: ciTerms.length > 0 ? new RegExp(buildBoundaryPattern(ciTerms), 'giu') : null,
    csRegex: csTerms.length > 0 ? new RegExp(buildBoundaryPattern(csTerms), 'gu') : null,
    ciMap,
    csMap,
  };
}

export interface ShieldedBatch {
  shieldedTexts: string[];
  /** Per-text token replacement maps (index -> replacement value) */
  tokenMaps: Array<string[] | null>;
}

/**
 * Replaces glossary terms with engine-invariant consonant-digit tokens (`QGL0X`, `QGL1X`...)
 * while carefully skipping inline `<t0>...</t0>` tags themselves.
 */
export function shieldBatchWithGlossary(texts: string[], compiled: CompiledGlossary): ShieldedBatch {
  if (compiled.rules.length === 0) {
    return { shieldedTexts: texts, tokenMaps: texts.map(() => null) };
  }

  const shieldedTexts: string[] = new Array(texts.length);
  const tokenMaps: Array<string[] | null> = new Array(texts.length);

  for (let i = 0; i < texts.length; i++) {
    const input = texts[i];
    const replacements: string[] = [];

    // Split around inline <t0> / </t0> tags so glossary regex never corrupts inline tags
    const parts = input.split(/(<\/?t\d+>)/gi);
    for (let p = 0; p < parts.length; p++) {
      if (p % 2 === 1) continue; // Tag token itself
      let seg = parts[p];
      if (!seg) continue;

      if (compiled.csRegex) {
        seg = seg.replace(compiled.csRegex, (matched) => {
          const rule = compiled.csMap.get(matched);
          const idx = replacements.length;
          replacements.push(rule?.target ?? matched);
          return `QGL${idx}X`;
        });
      }

      if (compiled.ciRegex) {
        seg = seg.replace(compiled.ciRegex, (matched) => {
          // Do not double-replace our own token
          if (/^QGL\d+X$/i.test(matched)) return matched;
          const rule = compiled.ciMap.get(matched.toLowerCase());
          const idx = replacements.length;
          replacements.push(rule?.target ?? matched);
          return `QGL${idx}X`;
        });
      }

      parts[p] = seg;
    }

    if (replacements.length > 0) {
      shieldedTexts[i] = parts.join('');
      tokenMaps[i] = replacements;
    } else {
      shieldedTexts[i] = input;
      tokenMaps[i] = null;
    }
  }

  return { shieldedTexts, tokenMaps };
}

/**
 * Restores `QGL0X` tokens back to exact glossary terms (case- & spacing-tolerant).
 */
export function restoreGlossaryTokens(translatedTexts: string[], tokenMaps: Array<string[] | null>): string[] {
  return translatedTexts.map((text, i) => {
    const map = tokenMaps[i];
    if (!map || map.length === 0) return text;
    return text.replace(/QGL\s*(\d+)\s*X/gi, (full, idxStr: string) => {
      const idx = Number.parseInt(idxStr, 10);
      return idx >= 0 && idx < map.length ? map[idx] : full;
    });
  });
}
