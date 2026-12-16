import { describe, expect, it } from 'vitest';
import { bodyToPlainText } from '../src/drift/adf';
import { decisionFromPage } from '../src/sync/parseAdr';
import type { ConfluencePage } from '../src/sync/page';

const PAGE: ConfluencePage = {
  id: '100',
  title: 'ADR-014 PostgreSQL for the billing ledger',
  spaceKey: 'ENG',
  pageUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/100/ADR-014',
  ownerAccountId: 'acct-14',
  updatedAt: '2026-04-01T00:00:00.000Z',
  labels: ['adr'],
  plainText: '',
};

describe('ADR extraction', () => {
  it('reads status, constraints, prohibited terms, and required terms from headings', () => {
    const record = decisionFromPage({
      ...PAGE,
      plainText: [
        '## Status',
        'Accepted',
        '## Decision',
        'Use PostgreSQL 15 for the billing ledger so invoice writes are transactional.',
        '## Constraints',
        '- Ledger writes must be transactional',
        '- Money values use numeric, never floating point',
        '## Rejected alternatives',
        '- MySQL',
        '- MongoDB',
        '## Required',
        '- PostgreSQL',
        '- transaction',
      ].join('\n'),
    });

    expect(record).toMatchObject({
      id: '100',
      key: 'ADR-014',
      status: 'active',
      spaceKey: 'ENG',
      ownerAccountId: 'acct-14',
      source: 'confluence',
    });
    expect(record?.summary).toContain('PostgreSQL 15');
    expect(record?.constraints).toEqual([
      'Ledger writes must be transactional',
      'Money values use numeric, never floating point',
    ]);
    expect(record?.prohibitedTerms).toEqual(['MySQL', 'MongoDB']);
    expect(record?.requiredTerms).toEqual(['PostgreSQL', 'transaction']);
  });

  it('lets a decision-meta block override the prose', () => {
    const record = decisionFromPage({
      ...PAGE,
      title: 'Billing storage',
      plainText: [
        '```',
        'key: ADR-021',
        'status: superseded',
        'summary: Replaced by the ledger ADR.',
        'prohibited: dynamodb | firestore',
        'required: postgresql',
        'constraint: Reads can be eventually consistent',
        '```',
        '## Rejected alternatives',
        '- MySQL',
      ].join('\n'),
    });

    expect(record).toMatchObject({
      key: 'ADR-021',
      status: 'superseded',
      summary: 'Replaced by the ledger ADR.',
      prohibitedTerms: ['dynamodb', 'firestore'],
      requiredTerms: ['postgresql'],
      constraints: ['Reads can be eventually consistent'],
    });
  });

  it('maps proposed pages to deprecated so they do not raise conflicts', () => {
    const record = decisionFromPage({
      ...PAGE,
      plainText: 'Status: Proposed\n\n## Decision\nTry a new cache.',
    });
    expect(record?.status).toBe('deprecated');
  });

  it('extracts a do-not-use line into prohibited terms', () => {
    const record = decisionFromPage({
      ...PAGE,
      plainText: 'Status: Accepted\n\n## Decision\nDo not use MySQL for the ledger.',
    });
    expect(record?.prohibitedTerms).toContain('MySQL');
  });

  it('ignores pages that are not labeled adr or decision', () => {
    expect(decisionFromPage({ ...PAGE, labels: ['meeting-notes'], plainText: 'Status: Accepted' })).toBeNull();
  });

  it('parses an ADF page body into a decision', () => {
    const plainText = bodyToPlainText({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Status' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Superseded' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Decision' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'The cache moved off Redis.' }] },
      ],
    });
    const record = decisionFromPage({ ...PAGE, labels: ['decision'], plainText });
    expect(record?.status).toBe('superseded');
    expect(record?.summary).toContain('cache moved off Redis');
  });
});

describe('ADR titles', () => {
  it.each([
    ['ADR-101: Redis for the session cache', 'Redis for the session cache'],
    ['ADR-014 - PostgreSQL for the billing ledger', 'PostgreSQL for the billing ledger'],
    ['Redis for the session cache', 'Redis for the session cache'],
    ['ADR-101', 'ADR-101'],
  ])('does not repeat the key in "%s"', (pageTitle, expected) => {
    expect(decisionFromPage({ ...PAGE, title: pageTitle, plainText: '## Decision\nUse it.' })?.title).toBe(expected);
  });
});
