import { describe, expect, it } from 'vitest';
import { bodyToPlainText } from '../src/drift/adf';

describe('Atlassian document format', () => {
  it('flattens headings, lists, mentions, and code blocks', () => {
    const text = bodyToPlainText({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Status' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Accepted' }, { type: 'hardBreak' }, { type: 'text', text: 'Still current' }] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'MySQL' }] }] },
          ],
        },
        { type: 'mention', attrs: { text: '@Ada Lovelace' } },
        { type: 'codeBlock', content: [{ type: 'text', text: 'key: ADR-009' }] },
        { type: 'status', attrs: { text: 'DECIDED' } },
      ],
    });

    expect(text).toContain('## Status');
    expect(text).toContain('Accepted');
    expect(text).toContain('Still current');
    expect(text).toContain('- MySQL');
    expect(text).toContain('@Ada Lovelace');
    expect(text).toContain('key: ADR-009');
    expect(text).toContain('DECIDED');
  });

  it('parses a stringified ADF document', () => {
    const text = bodyToPlainText(JSON.stringify({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Keep PostgreSQL' }] }],
    }));
    expect(text).toContain('Keep PostgreSQL');
  });

  it('strips Confluence storage HTML', () => {
    const text = bodyToPlainText('<p>Status: Accepted</p><ul><li>MySQL</li><li>MongoDB &amp; friends</li></ul>');
    expect(text).toContain('Status: Accepted');
    expect(text).toContain('- MySQL');
    expect(text).toContain('MongoDB & friends');
  });

  it('returns an empty string for empty descriptions', () => {
    expect(bodyToPlainText(null)).toBe('');
    expect(bodyToPlainText(undefined)).toBe('');
    expect(bodyToPlainText('   ')).toBe('');
    expect(bodyToPlainText({ type: 'doc', content: [] })).toBe('');
  });
});
