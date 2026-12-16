const SYNONYMS: Record<string, readonly string[]> = {
  postgresql: ['postgresql', 'postgres'],
  postgres: ['postgres', 'postgresql'],
  'oauth 2.0': ['oauth 2.0', 'oauth 2', 'oauth2'],
  'oauth 2': ['oauth 2', 'oauth 2.0', 'oauth2'],
  oauth2: ['oauth2', 'oauth 2.0', 'oauth 2'],
  idempotent: ['idempotent', 'idempotency'],
  idempotency: ['idempotency', 'idempotent'],
  javascript: ['javascript', 'java script'],
  'basic auth': ['basic auth', 'basic authentication'],
  'structured log': ['structured log', 'structured logs'],
  transaction: ['transaction'],
};

const STOPWORDS = new Set([
  'that', 'this', 'with', 'from', 'your', 'their', 'they', 'them', 'than', 'then',
  'also', 'only', 'more', 'most', 'such', 'when', 'where', 'which', 'while', 'each',
  'other', 'about', 'after', 'before', 'under', 'over', 'into', 'onto', 'across',
  'between', 'within', 'without', 'using', 'used', 'single', 'keep', 'stay', 'stays',
  'inside', 'based', 'make', 'makes', 'must', 'required', 'never', 'have', 'will',
  'been', 'being', 'were', 'was', 'are', 'for', 'the', 'and', 'but', 'not', 'you',
  'our', 'its', 'can', 'may', 'should', 'would', 'could', 'shall', 'decision',
  'accepted', 'active', 'status', 'context', 'consequences', 'constraints',
  'constraint', 'writes', 'write', 'store', 'stores', 'stored', 'values', 'value',
  'newer', 'point', 'data', 'does', 'via', 'per', 'all', 'any', 'new', 'one', 'two',
  'run', 'runs', 'code', 'mode', 'work', 'item', 'issue', 'page',
]);

export const CHANGE_INTENT =
  /\b(use|using|uses|switch|switching|migrate|migrating|migration|implement|implementing|store|stores|storing|adopt|introduce|replace|replacing|build|log|logs|logging|deploy|ship|expose|publish|authenticate|send|sending|rewrite|disable|accept|call|calling)\b/i;

/**
 * Text ending right before a term that is being removed or left behind:
 * "replace X", "stop using X", "away from X", "migrate ... from X", "move off X".
 */
const REMOVAL = /(?:\b(?:replac(?:e|es|ing)|remov(?:e|es|ing)|drop(?:s|ping)?|retir(?:e|es|ing)|decommission(?:s|ing)?|delet(?:e|es|ing)|stop(?:s|ping)? using|get(?:ting)? rid of|away from)|\b(?:migrat|mov|switch|transition|port|convert)\w*\b[^,;:]*?\b(?:from|off(?: of)?))\s+(?:(?:the|our|a|an|legacy|old|existing|current)\s+)*$/i;

export interface TermMatch {
  term: string;
  surface: string;
  negated: boolean;
}

export function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function domainTokens(value: string): Set<string> {
  const tokens = normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token));
  return new Set(tokens);
}

export function matchTerm(haystack: string, term: string): TermMatch | null {
  const normalizedTerm = term.trim().toLowerCase();
  if (!normalizedTerm) return null;
  const candidates = Array.from(new Set([normalizedTerm, ...(SYNONYMS[normalizedTerm] ?? [])]));
  let negated: TermMatch | null = null;
  for (const candidate of candidates) {
    // Every mention counts: "move off MongoDB, then use MongoDB Atlas" still adopts it.
    for (const found of haystack.matchAll(new RegExp(patternFor(candidate), 'gi'))) {
      const match: TermMatch = {
        term: normalizedTerm,
        surface: found[0],
        negated: isNegated(haystack, found.index, found[0].length),
      };
      if (!match.negated) return match;
      negated ??= match;
    }
  }
  return negated;
}

function patternFor(term: string): RegExp {
  const tokens = term.split(/\s+/).filter(Boolean);
  const parts = tokens.map((token, index) => {
    const escaped = escapeRegExp(token);
    const isLast = index === tokens.length - 1;
    if (isLast && token.length >= 5 && /^[a-z0-9]+$/i.test(token)) {
      return `${escaped}\\w*`;
    }
    return escaped;
  });
  const first = tokens[0] ?? '';
  const last = tokens[tokens.length - 1] ?? '';
  const start = /^[a-z0-9]/i.test(first) ? '\\b' : '';
  const lastStemmed = last.length >= 5 && /^[a-z0-9]+$/i.test(last);
  const end = !lastStemmed && /[a-z0-9]/i.test(last.slice(-1)) ? '\\b' : '';
  return new RegExp(`${start}${parts.join('\\s+')}${end}`, 'i');
}

function isNegated(text: string, index: number, length: number): boolean {
  const before = clauseBefore(text, index);
  if (/\b(not|never|without|avoid(?:ing)?|don't|dont|won't|wont|cannot|can't|cant|except|excluding)\b/i.test(before)) {
    return true;
  }
  if (REMOVAL.test(before)) return true;
  if (/\bno\s+$/i.test(before) || /\binstead\s+of\s+$/i.test(before)) return true;
  const after = text.slice(index + length, index + length + 48).split(/[.!?\n]/)[0] ?? '';
  if (/^\s*(is\s+)?not\b/i.test(after)) return true;
  return /\b(not allowed|not permitted|prohibited|forbidden|banned)\b/i.test(after);
}

function clauseBefore(text: string, index: number): string {
  const slice = text.slice(Math.max(0, index - 80), index);
  const boundary = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('!'), slice.lastIndexOf('?'), slice.lastIndexOf('\n'));
  return boundary >= 0 ? slice.slice(boundary + 1) : slice;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
