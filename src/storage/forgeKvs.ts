import { kvs, WhereConditions } from '@forge/kvs';
import { createDecisionStore } from './decisionStore';
import type { KeyValueStore } from './keyValue';

const PAGE_SIZE = 50;
const MAX_PAGES = 20;

/**
 * Forge app storage.
 *
 * `@forge/api` 8 no longer exports `storage`. The supported key-value store
 * is `@forge/kvs` (`kvs.get`, `kvs.set`, `kvs.query`). Jira and Confluence
 * REST calls still go through `@forge/api`.
 */
export const forgeKeyValue: KeyValueStore = {
  get: (key) => kvs.get(key),
  set: (key, value) => kvs.set(key, value),
  delete: (key) => kvs.delete(key),
  async queryByPrefix(prefix) {
    const items: Array<{ key: string; value: unknown }> = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(PAGE_SIZE);
      if (cursor) query = query.cursor(cursor);
      const result = await query.getMany<unknown>();
      for (const row of result.results) {
        items.push({ key: row.key, value: row.value });
      }
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
    return items;
  },
};

export const decisionStore = createDecisionStore(forgeKeyValue);
