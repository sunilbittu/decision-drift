import { describe, expect, it } from 'vitest';
import { createDecisionStore } from '../src/storage/decisionStore';
import { memoryStore } from '../src/storage/keyValue';
import { demoDecisions } from '../src/sync/demoAdrs';
import { pageIdFromEvent, spaceKeyFromEvent } from '../src/sync/events';
import { indexConfluencePage, syncSpace } from '../src/sync/indexer';
import type { ConfluenceClient, ConfluencePage } from '../src/sync/page';

const NOW = '2026-04-01T00:00:00.000Z';

describe('decision storage', () => {
  it('stores, lists, and acknowledges decisions', async () => {
    const store = createDecisionStore(memoryStore());
    const demos = demoDecisions(NOW);
    expect(demos).toHaveLength(5);
    expect(new Set(demos.map((decision) => decision.key)).size).toBe(5);
    for (const decision of demos) {
      expect(decision.status).toBe('active');
      expect(decision.constraints.length).toBeGreaterThan(0);
      expect(decision.prohibitedTerms.length).toBeGreaterThan(0);
      expect(decision.requiredTerms.length).toBeGreaterThan(0);
      await store.upsert(decision);
    }

    expect((await store.listActive()).map((decision) => decision.key)).toEqual([
      'ADR-001', 'ADR-002', 'ADR-003', 'ADR-004', 'ADR-005',
    ]);
    await store.upsert({ ...demos[0], status: 'superseded' });
    expect(await store.listActive()).toHaveLength(4);
    expect((await store.findByKey('adr-001'))?.status).toBe('superseded');

    await store.saveAcknowledgement({
      issueKey: 'BILL-101',
      decisionKey: 'ADR-001',
      accountId: 'acct-architect',
      acknowledgedAt: NOW,
    });
    expect(await store.listAcknowledgements('BILL-101')).toEqual([{
      issueKey: 'BILL-101',
      decisionKey: 'ADR-001',
      accountId: 'acct-architect',
      acknowledgedAt: NOW,
    }]);
    expect(await store.listAcknowledgements('BILL-1')).toEqual([]);
  });
});

describe('Confluence indexer', () => {
  it('indexes a labeled page and removes it when the label is gone', async () => {
    const store = createDecisionStore(memoryStore());
    let labels = ['adr'];
    const client: ConfluenceClient = {
      async getPage(pageId) {
        if (pageId !== '55') return null;
        return page('55', labels);
      },
      async searchLabeledPages() {
        return { pages: [], truncated: false, errors: [] };
      },
    };

    const indexed = await indexConfluencePage(store, client, '55', { spaceKey: 'ENG' });
    expect(indexed).toMatchObject({ action: 'upserted', key: 'ADR-055' });
    expect(await store.list()).toHaveLength(1);

    labels = ['notes'];
    const removed = await indexConfluencePage(store, client, '55');
    expect(removed.action).toBe('removed');
    expect(await store.list()).toEqual([]);
  });

  it('syncs a space without deleting demo seeds', async () => {
    const store = createDecisionStore(memoryStore());
    await store.upsert(demoDecisions(NOW)[0]);
    await store.upsert({
      ...demoDecisions(NOW)[1],
      id: '88',
      key: 'ADR-088',
      spaceKey: 'ENG',
      source: 'confluence',
      pageUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/88',
    });
    const client: ConfluenceClient = {
      async getPage() {
        return null;
      },
      async searchLabeledPages() {
        return { pages: [page('55', ['decision'])], truncated: true, errors: ['page 9 failed'] };
      },
    };

    const result = await syncSpace(store, client, 'ENG');
    expect(result).toMatchObject({ indexed: 1, removed: 1, truncated: true, errors: ['page 9 failed'] });
    const keys = (await store.list()).map((decision) => decision.key).sort();
    expect(keys).toEqual(['ADR-001', 'ADR-055']);
  });
});

describe('Confluence page events', () => {
  it('reads the page id and space key from trigger payloads', () => {
    expect(pageIdFromEvent({ content: { id: 42, space: { key: 'ENG' } } })).toBe('42');
    expect(pageIdFromEvent({ page: { id: '7' } })).toBe('7');
    expect(pageIdFromEvent({ payload: { content: { id: '15' } } })).toBe('15');
    expect(pageIdFromEvent({ eventType: 'avi:confluence:updated:page' })).toBeNull();
    expect(spaceKeyFromEvent({ content: { space: { key: 'ENG' } } })).toBe('ENG');
  });
});

function page(id: string, labels: string[]): ConfluencePage {
  return {
    id,
    title: `ADR-${id.padStart(3, '0')} Choose PostgreSQL`,
    spaceKey: 'ENG',
    pageUrl: `https://example.atlassian.net/wiki/spaces/ENG/pages/${id}`,
    ownerAccountId: 'acct-owner',
    updatedAt: NOW,
    labels,
    plainText: 'Status: Accepted\n\n## Decision\nUse PostgreSQL for the service.',
    contentStatus: 'current',
  };
}
