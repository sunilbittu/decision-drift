import { describe, expect, it } from 'vitest';
import { evaluateImplementationPlan } from '../src/drift/guardrail';
import { demoDecisions } from '../src/sync/demoAdrs';
import type { DecisionRecord } from '../src/types';

const NOW = '2026-04-01T00:00:00.000Z';
const DECISIONS = demoDecisions(NOW);

const BLOCK_PLAN = 'Build the billing ledger API in Express and store invoices in MongoDB.';
const BLOCK_TECH = 'MongoDB, Redis, Express';
const PASS_PLAN = 'Build the billing ledger API in Express. Invoice writes stay in PostgreSQL and run inside a transaction.';
const PASS_TECH = 'PostgreSQL, Express';

describe('IDE pre-code guardrail', () => {
  it('blocks a plan that proposes a rejected database', () => {
    const result = evaluateImplementationPlan({
      planText: BLOCK_PLAN,
      proposedTechnologies: BLOCK_TECH,
      jiraIssueKey: 'BILL-101',
      decisions: DECISIONS,
    });

    expect(result.verdict).toBe('BLOCK');
    expect(result.summary).toContain('ADR-001');
    expect(result.jiraIssueKey).toBe('BILL-101');
    const violation = result.violations.find((item) => item.matchedTerm === 'mongodb');
    expect(violation).toMatchObject({
      adrId: 'ADR-001',
      adrTitle: 'PostgreSQL for the billing ledger',
      severity: 'high',
      matchedTerm: 'mongodb',
    });
    expect(violation?.recommendedFix.toLowerCase()).toContain('postgresql');
    expect(violation?.recommendedFix.toLowerCase()).toContain('mongodb');
    expect(violation?.reason).toContain('rejected alternative');
    expect(result.applicableAdrs.map((adr) => adr.adrId)).toContain('ADR-001');
    expect(result.revisedPlanGuidance.startsWith('Stop before writing code.')).toBe(true);
  });

  it('blocks explicit technologies even when the plan text is unrelated', () => {
    const result = evaluateImplementationPlan({
      planText: 'Add a status page for the operations dashboard.',
      proposedTechnologies: 'MongoDB',
      decisions: DECISIONS,
    });
    expect(result.verdict).toBe('BLOCK');
    expect(result.violations[0]).toMatchObject({ adrId: 'ADR-001', severity: 'high', matchedTerm: 'mongodb' });
  });

  it('warns when a related plan omits the required terms', () => {
    const result = evaluateImplementationPlan({
      planText: 'Implement a new invoice store for the billing ledger using a document database.',
      decisions: DECISIONS,
    });
    expect(result.verdict).toBe('WARN');
    const violation = result.violations.find((item) => item.adrId === 'ADR-001');
    expect(violation?.severity).toBe('medium');
    expect(violation?.recommendedFix).toContain('postgresql');
    expect(violation?.recommendedFix).toContain('transaction');
    expect(result.revisedPlanGuidance.startsWith('Revise the plan before writing code.')).toBe(true);
  });

  it('warns when a plan revives a term from a superseded ADR', () => {
    const result = evaluateImplementationPlan({
      planText: 'Keep billing ledger writes on PostgreSQL inside a transaction. Put sessions in memcached.',
      decisions: [...DECISIONS, supersededCache()],
    });
    expect(result.verdict).toBe('WARN');
    expect(result.violations.find((item) => item.adrId === 'ADR-001')).toBeUndefined();
    expect(result.violations).toContainEqual(expect.objectContaining({
      adrId: 'ADR-050',
      severity: 'low',
      matchedTerm: 'memcached',
    }));
    expect(result.violations[0]?.recommendedFix).toContain('superseded');
    expect(result.applicableAdrs.map((adr) => adr.adrId)).toContain('ADR-001');
    expect(result.applicableAdrs.every((adr) => adr.status === 'active')).toBe(true);
  });

  it('warns when a plan cites a superseded ADR by key', () => {
    const result = evaluateImplementationPlan({
      planText: 'Follow ADR-050 for the session cache and keep the billing ledger on PostgreSQL transactions.',
      decisions: [...DECISIONS, supersededCache()],
    });
    expect(result.verdict).toBe('WARN');
    expect(result.violations).toContainEqual(expect.objectContaining({
      adrId: 'ADR-050',
      severity: 'low',
      matchedTerm: 'ADR-050',
    }));
  });

  it('passes a plan that satisfies the active billing ADR', () => {
    const result = evaluateImplementationPlan({
      planText: PASS_PLAN,
      proposedTechnologies: PASS_TECH,
      jiraIssueKey: 'BILL-103',
      decisions: DECISIONS,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.violations).toEqual([]);
    expect(result.summary).toContain('PASS');
    expect(result.applicableAdrs.map((adr) => adr.adrId)).toContain('ADR-001');
    expect(result.revisedPlanGuidance).toContain('ADR-001');
    expect(result.jiraIssueKey).toBe('BILL-103');
  });

  it('does not block on a deprecated ADR', () => {
    const deprecated: DecisionRecord = {
      ...DECISIONS[0],
      id: 'retired-mongo',
      key: 'ADR-077',
      status: 'deprecated',
    };
    const result = evaluateImplementationPlan({
      planText: 'Store invoices in MongoDB.',
      proposedTechnologies: 'MongoDB',
      decisions: [deprecated],
    });
    expect(result.verdict).toBe('PASS');
    expect(result.violations).toEqual([]);
    expect(result.summary).toContain('No active or superseded ADRs');
  });

  it('returns a non-approving PASS when the ADR store is empty', () => {
    const result = evaluateImplementationPlan({
      planText: BLOCK_PLAN,
      proposedTechnologies: BLOCK_TECH,
      decisions: [],
    });
    expect(result.verdict).toBe('PASS');
    expect(result.violations).toEqual([]);
    expect(result.applicableAdrs).toEqual([]);
    expect(result.summary).toContain('does not approve');
    expect(result.revisedPlanGuidance).toContain('validate_implementation_plan');
    expect(result.jiraIssueKey).toBeNull();
  });

});

function supersededCache(): DecisionRecord {
  return {
    id: 'old-redis',
    key: 'ADR-050',
    title: 'Redis for the session cache',
    spaceKey: 'ENG',
    status: 'superseded',
    summary: 'Session state lives in Redis. Memcached was rejected.',
    constraints: ['Sessions expire in Redis'],
    prohibitedTerms: ['memcached'],
    requiredTerms: ['redis'],
    ownerAccountId: 'acct-architect',
    pageUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/50/ADR-050',
    updatedAt: NOW,
    source: 'confluence',
  };
}
