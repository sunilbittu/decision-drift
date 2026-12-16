import type { DecisionStore } from '../storage/decisionStore';
import { decisionFromPage, hasDecisionLabel } from './parseAdr';
import type { ConfluenceClient } from './page';

export interface IndexResult {
  action: 'upserted' | 'removed' | 'skipped';
  key?: string;
  reason?: string;
}

export interface SyncResult {
  spaceKey: string;
  indexed: number;
  removed: number;
  truncated: boolean;
  errors: string[];
}

export async function indexConfluencePage(
  store: DecisionStore,
  client: ConfluenceClient,
  pageId: string,
  hint?: { spaceKey?: string },
): Promise<IndexResult> {
  const page = await client.getPage(pageId, hint);
  if (!page) {
    await store.delete(pageId);
    return { action: 'removed', reason: 'Page was not found.' };
  }
  if (page.contentStatus && page.contentStatus !== 'current') {
    return { action: 'skipped', reason: `Page status is ${page.contentStatus}.` };
  }
  if (!hasDecisionLabel(page.labels)) {
    await store.delete(page.id);
    return { action: 'removed', reason: 'Page has no adr or decision label.' };
  }
  const record = decisionFromPage(page);
  if (!record) return { action: 'skipped', reason: 'Page could not be parsed.' };
  await store.upsert(record);
  return { action: 'upserted', key: record.key };
}

export async function syncSpace(
  store: DecisionStore,
  client: ConfluenceClient,
  spaceKey: string,
): Promise<SyncResult> {
  const search = await client.searchLabeledPages(spaceKey);
  const seen = new Set<string>();
  let indexed = 0;
  for (const page of search.pages) {
    if (page.contentStatus && page.contentStatus !== 'current') continue;
    const record = decisionFromPage({
      ...page,
      labels: page.labels.length > 0 ? page.labels : ['adr'],
      spaceKey: page.spaceKey || spaceKey,
    });
    if (!record) continue;
    await store.upsert(record);
    seen.add(record.id);
    indexed += 1;
  }

  let removed = 0;
  for (const existing of await store.list()) {
    if (existing.source === 'demo') continue;
    if (existing.spaceKey !== spaceKey) continue;
    if (seen.has(existing.id)) continue;
    await store.delete(existing.id);
    removed += 1;
  }

  return {
    spaceKey,
    indexed,
    removed,
    truncated: search.truncated,
    errors: search.errors,
  };
}
