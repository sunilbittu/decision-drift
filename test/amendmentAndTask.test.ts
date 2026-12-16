import { describe, expect, it } from 'vitest';
import { draftAdrAmendment } from '../src/drift/amendment';
import { issueContentFromRest } from '../src/jira/parseIssue';
import { buildAdrTaskRequest } from '../src/jira/taskBody';
import { readString } from '../src/services/context';
import { demoDecisions } from '../src/sync/demoAdrs';

describe('ADR amendment draft', () => {
  it('fills a deterministic amendment from the decision and the issue', () => {
    const decision = demoDecisions('2026-04-01T00:00:00.000Z')[0];
    const draft = draftAdrAmendment({
      decision,
      issueKey: 'BILL-101',
      finding: {
        decisionKey: 'ADR-001',
        decisionTitle: decision.title,
        decisionUrl: '',
        severity: 'conflict',
        explanation: 'Conflicts with ADR-001 because the issue mentions "mysql".',
        suggestedAction: 'Create a task.',
        matchedTerms: ['mysql'],
        acknowledgedBy: null,
        acknowledgedAt: null,
      },
    });

    expect(draft.title).toContain('ADR-001');
    expect(draft.markdown).toContain('Related issue: BILL-101');
    expect(draft.markdown).toContain('mysql');
    expect(draft.markdown).toContain('postgresql');
    expect(draft.markdown).toContain('Forge LLM');
    expect(draft.issueKey).toBe('BILL-101');
  });
});

describe('Jira task body', () => {
  it('names the conflicting ADR and issue in the linked task', () => {
    const decision = demoDecisions('2026-04-01T00:00:00.000Z')[0];
    const request = buildAdrTaskRequest({
      issueKey: 'BILL-101',
      decision,
      explanation: 'The issue mentions mysql.',
    });
    expect(request.summary).toContain('ADR-001');
    expect(request.summary).toContain('BILL-101');
    expect(request.fields.project.key).toBe('BILL');
    expect(request.fields.issuetype.name).toBe('Task');
    const description = request.fields.description.content.map((block) => block.content[0]?.text ?? '').join('\n');
    expect(description).toContain('BILL-101');
    expect(description).toContain('ADR-001');
    expect(description).toContain('mysql');
  });

  it('reads a Jira issue description and recent comments from ADF', () => {
    const content = issueContentFromRest('BILL-101', {
      fields: {
        summary: 'Migrate the billing ledger to MySQL',
        description: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Store payouts in MySQL.' }] }],
        },
        comment: {
          comments: [
            { created: '2026-04-01T00:00:00.000Z', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Older note' }] }] } },
            { created: '2026-04-02T00:00:00.000Z', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Latest comment mentions MySQL' }] }] } },
          ],
        },
      },
    });
    expect(content.summary).toContain('MySQL');
    expect(content.description).toContain('payouts in MySQL');
    expect(content.comments[1]).toContain('Latest comment');
  });
});

describe('action inputs', () => {
  it('reads values from the top level or an inputs object', () => {
    expect(readString({ issueKey: 'bill-1' }, 'issueKey')).toBe('bill-1');
    expect(readString({ inputs: { decisionKey: 'ADR-001' } }, 'decisionKey')).toBe('ADR-001');
    expect(readString({}, 'issueKey')).toBeUndefined();
  });
});
