import type { DecisionRecord, DecisionStatus } from '../types';
import type { ConfluencePage } from './page';

const DECISION_LABELS = new Set(['adr', 'adrs', 'decision', 'decisions']);

const ACTIVE = new Set(['active', 'accepted', 'approved', 'adopted']);
const SUPERSEDED = new Set(['superseded', 'replaced', 'retired']);
const DEPRECATED = new Set(['deprecated', 'rejected', 'obsolete', 'withdrawn', 'draft', 'proposed']);

const SECTION_NAMES: Record<string, 'status' | 'decision' | 'context' | 'constraints' | 'prohibited' | 'required'> = {
  status: 'status',
  decision: 'decision',
  context: 'context',
  constraints: 'constraints',
  constraint: 'constraints',
  consequences: 'constraints',
  compliance: 'constraints',
  prohibited: 'prohibited',
  'prohibited terms': 'prohibited',
  'rejected alternatives': 'prohibited',
  'rejected options': 'prohibited',
  'out of scope': 'prohibited',
  required: 'required',
  'required terms': 'required',
  'must use': 'required',
  requirements: 'required',
};

interface MetaBlock {
  key?: string;
  status?: string;
  summary?: string;
  prohibited: string[];
  required: string[];
  constraints: string[];
  hasProhibited: boolean;
  hasRequired: boolean;
  hasConstraints: boolean;
}

export function hasDecisionLabel(labels: string[]): boolean {
  return labels.some((label) => DECISION_LABELS.has(label.trim().toLowerCase()));
}

export function decisionFromPage(page: ConfluencePage): DecisionRecord | null {
  if (!hasDecisionLabel(page.labels)) return null;
  const text = page.plainText;
  const meta = parseMeta(text);
  const sections = parseSections(text);
  const status = mapStatus(meta?.status ?? statusFromText(text, sections) ?? 'accepted');
  const title = page.title.trim() || 'Untitled decision';
  const key = normalizeKey(meta?.key ?? keyFromTitle(title, page.id));
  const prohibited = meta?.hasProhibited
    ? meta.prohibited
    : unique(cleanTerms([
      ...bullets(sections.prohibited),
      ...phrases(text, /\b(?:do not|don't|dont|never)\s+(?:use|store|log|allow|send|accept|introduce)\s+([^.\n;]{2,80})/gi),
    ]));
  const required = meta?.hasRequired
    ? meta.required
    : unique(cleanTerms([
      ...bullets(sections.required),
      ...phrases(text, /\bmust\s+(?:use|store|log|send|keep|stay on)\s+([^.\n;]{2,80})/gi),
    ]));
  const constraints = (meta?.hasConstraints
    ? meta.constraints
    : bullets(sections.constraints).map((line) => line.trim()).filter(Boolean)
  ).slice(0, 12).map((line) => line.slice(0, 240));
  const summary = (meta?.summary
    ?? firstParagraph(sections.decision)
    ?? firstParagraph(sections.context)
    ?? firstParagraph(text)
    ?? title
  ).slice(0, 600);

  return {
    id: page.id,
    key,
    // The key is shown beside the title, so drop it from the front of the title.
    title: title.replace(/^(?:ADR|DEC|DECISION)[-\s]?\d{1,6}\s*[:\-–—]?\s+/i, ''),
    spaceKey: page.spaceKey || 'UNKNOWN',
    status,
    summary,
    constraints,
    prohibitedTerms: prohibited.slice(0, 20),
    requiredTerms: required.slice(0, 20),
    ownerAccountId: page.ownerAccountId || '',
    pageUrl: page.pageUrl,
    updatedAt: page.updatedAt,
    source: 'confluence',
  };
}

function mapStatus(value: string): DecisionStatus {
  const word = value.trim().toLowerCase().replace(/[.]+$/g, '');
  if (SUPERSEDED.has(word)) return 'superseded';
  if (DEPRECATED.has(word)) return 'deprecated';
  if (ACTIVE.has(word)) return 'active';
  if (word.startsWith('superseded') || word.startsWith('replaced')) return 'superseded';
  if (word.startsWith('deprecated') || word.startsWith('rejected')) return 'deprecated';
  return 'active';
}

function statusFromText(text: string, sections: ReturnType<typeof parseSections>): string | null {
  const inline = text.match(/^\s*status\s*:\s*([A-Za-z][A-Za-z -]{1,40})/im);
  if (inline?.[1]) return inline[1].trim();
  const section = sections.status.split('\n').map((line) => line.trim()).find((line) => line && !line.startsWith('-'));
  return section ?? null;
}

function keyFromTitle(title: string, pageId: string): string {
  const match = title.match(/\b(ADR|DEC|DECISION)[-\s]?(\d{1,6})\b/i);
  if (!match?.[1] || !match[2]) return `PAGE-${pageId}`;
  const prefix = match[1].toUpperCase() === 'DECISION' ? 'ADR' : match[1].toUpperCase();
  return `${prefix}-${match[2]}`;
}

function normalizeKey(value: string): string {
  const match = value.trim().match(/^(ADR|DEC|DECISION|PAGE)[-\s]?(\d{1,20})$/i);
  if (!match?.[1] || !match[2]) return value.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 40);
  const prefix = match[1].toUpperCase() === 'DECISION' ? 'ADR' : match[1].toUpperCase();
  return `${prefix}-${match[2]}`;
}

function parseSections(text: string): Record<'status' | 'decision' | 'context' | 'constraints' | 'prohibited' | 'required', string> {
  const sections = {
    status: '',
    decision: '',
    context: '',
    constraints: '',
    prohibited: '',
    required: '',
  };
  let current: keyof typeof sections | null = null;
  const buffer: string[] = [];
  const flush = () => {
    if (!current) return;
    sections[current] = `${sections[current]}\n${buffer.join('\n')}`.trim();
    buffer.length = 0;
  };
  for (const line of text.split('\n')) {
    const heading = line.match(/^##\s+(.+)$/);
    if (heading?.[1]) {
      flush();
      const name = heading[1].trim().toLowerCase().replace(/[:.]+$/g, '');
      current = SECTION_NAMES[name] ?? null;
      continue;
    }
    if (current) buffer.push(line);
  }
  flush();
  return sections;
}

function parseMeta(text: string): MetaBlock | null {
  const fences = text.matchAll(/```[^\n]*\n([\s\S]*?)```/g);
  for (const fence of fences) {
    const body = fence[1] ?? '';
    if (!/^\s*(key|status|prohibited|required|constraint|summary)\s*:/im.test(body)) continue;
    const meta: MetaBlock = {
      prohibited: [],
      required: [],
      constraints: [],
      hasProhibited: false,
      hasRequired: false,
      hasConstraints: false,
    };
    for (const rawLine of body.split('\n')) {
      const line = rawLine.trim();
      const split = line.match(/^([A-Za-z][A-Za-z -]*):\s*(.*)$/);
      if (!split?.[1]) continue;
      const name = split[1].toLowerCase();
      const value = split[2]?.trim() ?? '';
      if (name === 'key' && value) meta.key = value;
      if (name === 'status' && value) meta.status = value;
      if (name === 'summary' && value) meta.summary = value;
      if (name === 'prohibited') {
        meta.hasProhibited = true;
        meta.prohibited.push(...splitList(value));
      }
      if (name === 'required') {
        meta.hasRequired = true;
        meta.required.push(...splitList(value));
      }
      if (name === 'constraint' && value) {
        meta.hasConstraints = true;
        meta.constraints.push(value);
      }
    }
    meta.prohibited = unique(cleanTerms(meta.prohibited));
    meta.required = unique(cleanTerms(meta.required));
    return meta;
  }
  return null;
}

function bullets(section: string): string[] {
  return section
    .split('\n')
    .map((line) => line.match(/^\s*[-*•]\s+(.+)$/)?.[1]?.trim() ?? '')
    .filter(Boolean);
}

function phrases(text: string, pattern: RegExp): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(pattern)) {
    if (match[1]) found.push(match[1]);
  }
  return found;
}

function splitList(value: string): string[] {
  return value.split(/\s*[|,]\s*/).map((part) => part.trim()).filter(Boolean);
}

function cleanTerms(values: string[]): string[] {
  return values
    .map(cleanTerm)
    .filter((term) => term.length >= 2 && term.length <= 60);
}

function cleanTerm(value: string): string {
  const withoutDash = value.split(/\s+[—–-]\s+/)[0] ?? value;
  const withoutClause = withoutDash.split(/\s+(?:for|in|when|because|so)\s+/i)[0] ?? withoutDash;
  return withoutClause.replace(/^["'`]+|["'`]+$/g, '').replace(/[.,;:]+$/g, '').trim();
}

function firstParagraph(text: string): string | null {
  const paragraph = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('```') && !/^status\s*:/i.test(line));
  return paragraph ?? null;
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}
