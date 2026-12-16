import { describe, expect, it } from 'vitest';
import { analyzeDrift, applyAcknowledgements } from '../src/drift/analyze';
import { demoDecisions } from '../src/sync/demoAdrs';
import type { DecisionRecord, IssueContent } from '../src/types';

const NOW = '2026-04-01T00:00:00.000Z';
const DECISIONS = demoDecisions(NOW);

const CONFLICT_ISSUE = issue(
  'BILL-101',
  'Migrate the billing ledger to MySQL',
  'We will store invoices and payouts in MySQL to cut cost.',
);
const WARNING_ISSUE = issue(
  'BILL-102',
  'Store billing invoices in a document database',
  'Implement a new invoice store for the billing ledger. A document database is more flexible than a relational schema.',
);
const ALIGNED_ISSUE = issue(
  'BILL-103',
  'Keep billing ledger writes on PostgreSQL',
  'Invoice and payout writes stay in PostgreSQL and run inside a single transaction.',
);

describe('drift analysis', () => {
  it('flags a hard conflict when an active ADR prohibits a term', () => {
    const report = analyzeDrift({ issue: CONFLICT_ISSUE, decisions: DECISIONS, now: NOW });
    expect(report.overallStatus).toBe('conflict');
    expect(report.summary).toContain('ADR-001');
    const finding = report.findings.find((item) => item.decisionKey === 'ADR-001');
    expect(finding?.severity).toBe('conflict');
    expect(finding?.explanation.toLowerCase()).toContain('mysql');
    expect(finding?.decisionUrl).toBe('');
    expect(finding?.suggestedAction).toContain('ADR-001');
    expect(report.checkedAt).toBe(NOW);
    expect(report.activeDecisionCount).toBe(5);
  });

  it('warns when related work omits the required terms', () => {
    const report = analyzeDrift({ issue: WARNING_ISSUE, decisions: DECISIONS, now: NOW });
    expect(report.overallStatus).toBe('warning');
    const finding = report.findings.find((item) => item.decisionKey === 'ADR-001');
    expect(finding?.severity).toBe('warning');
    expect(finding?.explanation).toContain('postgresql');
    expect(finding?.explanation).toContain('transaction');
    expect(report.findings.some((item) => item.severity === 'conflict')).toBe(false);
  });

  it('marks a ticket aligned when it satisfies the billing ADR', () => {
    const report = analyzeDrift({ issue: ALIGNED_ISSUE, decisions: DECISIONS, now: NOW });
    expect(report.overallStatus).toBe('aligned');
    const finding = report.findings.find((item) => item.decisionKey === 'ADR-001');
    expect(finding?.severity).toBe('aligned');
    expect(finding?.explanation.toLowerCase()).toContain('postgresql');
  });

  it('treats Postgres as PostgreSQL', () => {
    const report = analyzeDrift({
      issue: issue(
        'BILL-104',
        'Keep billing ledger writes on Postgres',
        'Invoice and payout writes stay on Postgres and run inside a transaction.',
      ),
      decisions: DECISIONS,
      now: NOW,
    });
    expect(report.findings.find((item) => item.decisionKey === 'ADR-001')?.severity).toBe('aligned');
  });

  it('does not treat a negated prohibited term as a conflict', () => {
    const report = analyzeDrift({
      issue: issue(
        'BILL-105',
        'Billing ledger stays put',
        'We will not use MySQL. The billing ledger stays on PostgreSQL in a transaction.',
      ),
      decisions: DECISIONS,
      now: NOW,
    });
    expect(report.findings.find((item) => item.decisionKey === 'ADR-001')?.severity).toBe('aligned');
    expect(report.overallStatus).toBe('aligned');
  });

  it('warns when the prohibited term is avoided but the required terms are missing', () => {
    const report = analyzeDrift({
      issue: issue(
        'BILL-106',
        'Replace the billing ledger store',
        'Do not use MySQL for the billing ledger. Store invoices in a document database.',
      ),
      decisions: DECISIONS,
      now: NOW,
    });
    expect(report.findings.find((item) => item.decisionKey === 'ADR-001')?.severity).toBe('warning');
  });

  it('ignores superseded and deprecated ADRs', () => {
    const retired: DecisionRecord = {
      ...DECISIONS[0],
      id: 'old-adr',
      key: 'ADR-001',
      status: 'superseded',
    };
    const rejected: DecisionRecord = {
      ...DECISIONS[0],
      id: 'rejected-adr',
      key: 'ADR-099',
      status: 'deprecated',
      prohibitedTerms: ['mysql'],
    };
    const report = analyzeDrift({
      issue: CONFLICT_ISSUE,
      decisions: [retired, rejected],
      now: NOW,
    });
    expect(report.findings).toEqual([]);
    expect(report.overallStatus).toBe('unchecked');
    expect(report.activeDecisionCount).toBe(0);
    expect(report.summary).toContain('No active decisions');
  });

  it('still flags the active ADR when a superseded ADR repeats the same prohibition', () => {
    const retired: DecisionRecord = { ...DECISIONS[0], id: 'old', key: 'ADR-050', status: 'superseded' };
    const report = analyzeDrift({
      issue: CONFLICT_ISSUE,
      decisions: [retired, ...DECISIONS],
      now: NOW,
    });
    expect(report.findings.filter((item) => item.severity === 'conflict').map((item) => item.decisionKey)).toEqual(['ADR-001']);
  });

  it('leaves an unrelated ticket aligned with no findings', () => {
    const report = analyzeDrift({
      issue: issue('TEAM-9', 'Update the sprint board filter', 'Change the board quick filters for the planning view.'),
      decisions: DECISIONS,
      now: NOW,
    });
    expect(report.overallStatus).toBe('aligned');
    expect(report.findings).toEqual([]);
  });

  it('does not warn on a passing mention of billing', () => {
    const report = analyzeDrift({
      issue: issue('BILL-8', 'Add a billing tooltip', 'Explain the invoice total on hover.'),
      decisions: DECISIONS,
      now: NOW,
    });
    expect(report.findings.find((item) => item.decisionKey === 'ADR-001')).toBeUndefined();
  });

  it('flags PII, OAuth, and TypeScript conflicts', () => {
    expect(statusFor(issue('PAY-1', 'Checkout logs', 'Log the customer email address when checkout fails.'), 'ADR-005')).toBe('conflict');
    expect(statusFor(issue('API-2', 'Public API auth', 'The public API will accept basic auth from the first clients.'), 'ADR-002')).toBe('conflict');
    expect(statusFor(issue('SVC-3', 'Service types', 'Disable strict checks with @ts-ignore in the typescript service.'), 'ADR-004')).toBe('conflict');
  });

  it('records an override without hiding the finding', () => {
    const report = analyzeDrift({ issue: CONFLICT_ISSUE, decisions: DECISIONS, now: NOW });
    const acknowledged = applyAcknowledgements(report, [{
      issueKey: 'BILL-101',
      decisionKey: 'ADR-001',
      accountId: 'acct-architect',
      acknowledgedAt: '2026-04-02T12:00:00.000Z',
    }]);
    expect(acknowledged.overallStatus).toBe('aligned');
    expect(acknowledged.acknowledgedBy).toBe('acct-architect');
    expect(acknowledged.findings[0]).toMatchObject({
      decisionKey: 'ADR-001',
      severity: 'conflict',
      acknowledgedBy: 'acct-architect',
      acknowledgedAt: '2026-04-02T12:00:00.000Z',
    });
    expect(acknowledged.summary).toContain('acknowledged override');
  });

  it('keeps an open warning after a different conflict is acknowledged', () => {
    const report = analyzeDrift({
      issue: issue(
        'BILL-107',
        'Store billing invoices and log the email',
        'Store billing invoices in a document database and log the customer email address.',
      ),
      decisions: DECISIONS,
      now: NOW,
    });
    expect(report.overallStatus).toBe('conflict');
    const acknowledged = applyAcknowledgements(report, [{
      issueKey: 'BILL-107',
      decisionKey: 'ADR-005',
      accountId: 'acct-architect',
      acknowledgedAt: '2026-04-02T12:00:00.000Z',
    }]);
    expect(acknowledged.findings.find((item) => item.decisionKey === 'ADR-005')?.acknowledgedBy).toBe('acct-architect');
    expect(acknowledged.findings.find((item) => item.decisionKey === 'ADR-001')?.severity).toBe('warning');
    expect(acknowledged.overallStatus).toBe('warning');
  });

  it('ignores an acknowledgement for a different issue', () => {
    const report = analyzeDrift({ issue: CONFLICT_ISSUE, decisions: DECISIONS, now: NOW });
    const acknowledged = applyAcknowledgements(report, [{
      issueKey: 'BILL-999',
      decisionKey: 'ADR-001',
      accountId: 'acct-architect',
      acknowledgedAt: '2026-04-02T12:00:00.000Z',
    }]);
    expect(acknowledged.overallStatus).toBe('conflict');
    expect(acknowledged.acknowledgedBy).toBeNull();
  });
});

function issue(issueKey: string, summary: string, description: string): IssueContent {
  return { issueKey, summary, description, comments: [] };
}

function statusFor(content: IssueContent, decisionKey: string) {
  const report = analyzeDrift({ issue: content, decisions: DECISIONS, now: NOW });
  return report.findings.find((item) => item.decisionKey === decisionKey)?.severity;
}

describe('moving away from a prohibited technology', () => {
  const statusFor = (summary: string, description = '') =>
    analyzeDrift({ issue: issue('BILL-200', summary, description), decisions: DECISIONS, now: NOW }).overallStatus;

  it.each([
    'Migrate off MongoDB for the billing ledger to PostgreSQL',
    'Migrate the billing ledger from MongoDB to PostgreSQL',
    'Move the billing ledger off of MongoDB onto PostgreSQL',
    'Move billing ledger writes away from MongoDB to PostgreSQL',
    'Replace MongoDB with PostgreSQL for the billing ledger',
    'Remove the legacy MongoDB store, billing ledger writes use PostgreSQL',
    'Stop using MongoDB; keep the billing ledger in PostgreSQL',
  ])('does not flag "%s"', (summary) => {
    expect(statusFor(summary)).toBe('aligned');
  });

  it.each([
    'Migrate the billing ledger from PostgreSQL to MongoDB',
    'Replace PostgreSQL with MongoDB for the billing ledger',
    'Move off MongoDB 4, then use MongoDB Atlas for the billing ledger',
    'Read invoices from MongoDB in the billing ledger',
  ])('still flags "%s"', (summary) => {
    expect(statusFor(summary)).toBe('conflict');
  });
});

describe('when no active decision is indexed', () => {
  it('reports the issue as unchecked, not aligned', () => {
    const report = analyzeDrift({ issue: CONFLICT_ISSUE, decisions: [], now: NOW });
    expect(report.overallStatus).toBe('unchecked');
    expect(report.summary).toContain('was not compared');
  });
});
