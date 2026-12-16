import api, { route } from '@forge/api';
import { bodyToPlainText } from '../drift/adf';
import { normalizePageId, normalizeSpaceKey } from '../util/ids';
import { asRecord, readJson } from '../util/response';
import type { ConfluenceClient, ConfluencePage, ConfluenceSearchResult } from './page';

const PAGE_LIMIT = 25;
const MAX_PAGES = 2;

export const confluenceClient: ConfluenceClient = {
  async getPage(pageId, hint) {
    const id = normalizePageId(pageId);
    if (!id) return null;
    const [pageResponse, labelResponse] = await Promise.all([
      api.asApp().requestConfluence(
        route`/wiki/api/v2/pages/${id}?body-format=atlas_doc_format`,
        { headers: { Accept: 'application/json' } },
      ),
      api.asApp().requestConfluence(
        route`/wiki/api/v2/pages/${id}/labels?limit=50`,
        { headers: { Accept: 'application/json' } },
      ),
    ]);
    if (pageResponse.status === 404) {
      await pageResponse.text();
      await labelResponse.text();
      return null;
    }
    const page = asRecord(await readJson(pageResponse));
    if (!page) return null;
    const labels = labelResponse.ok ? labelsFromV2(await readJson(labelResponse)) : [];
    if (!labelResponse.ok) await labelResponse.text();
    const spaceKey = hint?.spaceKey || await spaceKeyFor(page.spaceId);
    return pageFromV2(page, labels, spaceKey);
  },

  async searchLabeledPages(spaceKey) {
    const key = normalizeSpaceKey(spaceKey);
    if (!key) return { pages: [], truncated: false, errors: ['Enter a valid Confluence space key.'] };
    const pages: ConfluencePage[] = [];
    const errors: string[] = [];
    let start = 0;
    let truncated = false;
    const cql = `type=page AND space="${key}" AND label in ("adr","decision")`;
    for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber += 1) {
      const response = await api.asApp().requestConfluence(
        route`/wiki/rest/api/content/search?cql=${cql}&limit=${PAGE_LIMIT}&start=${start}&expand=body.atlas_doc_format,metadata.labels,space,version`,
        { headers: { Accept: 'application/json' } },
      );
      const body = asRecord(await readJson(response));
      const results = Array.isArray(body?.results) ? body.results : [];
      const base = linkValue(asRecord(body?._links), 'base');
      for (const result of results) {
        try {
          const mapped = pageFromSearch(result, base, key);
          if (mapped) pages.push(mapped.plainText ? mapped : await fillBody(mapped));
        } catch (error) {
          const id = asRecord(result)?.id;
          errors.push(`Could not read page ${typeof id === 'string' ? id : ''}: ${error instanceof Error ? error.message : 'unknown error'}`);
        }
      }
      if (results.length < PAGE_LIMIT) break;
      start += PAGE_LIMIT;
      if (pageNumber === MAX_PAGES - 1) truncated = true;
    }
    return { pages, truncated, errors } satisfies ConfluenceSearchResult;
  },
};

async function fillBody(page: ConfluencePage): Promise<ConfluencePage> {
  const full = await confluenceClient.getPage(page.id, { spaceKey: page.spaceKey });
  return full ?? page;
}

function pageFromV2(page: Record<string, unknown>, labels: string[], spaceKey: string): ConfluencePage {
  const version = asRecord(page.version);
  const links = asRecord(page._links);
  const base = linkValue(links, 'base');
  const webui = linkValue(links, 'webui');
  const body = asRecord(page.body);
  const adf = asRecord(body?.atlas_doc_format);
  return {
    id: String(page.id ?? ''),
    title: typeof page.title === 'string' ? page.title : '',
    spaceKey,
    pageUrl: base && webui ? `${base}${webui}` : webui,
    ownerAccountId: stringValue(version?.authorId) || stringValue(page.authorId),
    updatedAt: stringValue(version?.createdAt) || new Date().toISOString(),
    labels,
    plainText: bodyToPlainText(adf?.value ?? ''),
    contentStatus: stringValue(page.status) || 'current',
  };
}

function pageFromSearch(result: unknown, base: string, fallbackSpace: string): ConfluencePage | null {
  const page = asRecord(result);
  if (!page) return null;
  const space = asRecord(page.space);
  const version = asRecord(page.version);
  const author = asRecord(version?.by);
  const links = asRecord(page._links);
  const webui = linkValue(links, 'webui');
  const body = asRecord(page.body);
  const adf = asRecord(body?.atlas_doc_format);
  const metadata = asRecord(page.metadata);
  const labelContainer = asRecord(metadata?.labels);
  const labels = Array.isArray(labelContainer?.results)
    ? labelContainer.results
      .map((label) => stringValue(asRecord(label)?.name))
      .filter(Boolean)
    : ['adr'];
  return {
    id: String(page.id ?? ''),
    title: typeof page.title === 'string' ? page.title : '',
    spaceKey: stringValue(space?.key) || fallbackSpace,
    pageUrl: base && webui ? `${base}${webui}` : webui,
    ownerAccountId: stringValue(author?.accountId),
    updatedAt: stringValue(version?.when) || new Date().toISOString(),
    labels,
    plainText: bodyToPlainText(adf?.value ?? ''),
    contentStatus: 'current',
  };
}

function labelsFromV2(body: unknown): string[] {
  const record = asRecord(body);
  const results = Array.isArray(record?.results) ? record.results : [];
  return results
    .map((label) => stringValue(asRecord(label)?.name))
    .filter(Boolean);
}

async function spaceKeyFor(spaceId: unknown): Promise<string> {
  const id = typeof spaceId === 'string' || typeof spaceId === 'number' ? String(spaceId) : '';
  if (!/^\d+$/.test(id)) return 'UNKNOWN';
  try {
    const response = await api.asApp().requestConfluence(
      route`/wiki/api/v2/spaces/${id}`,
      { headers: { Accept: 'application/json' } },
    );
    if (!response.ok) {
      await response.text();
      return 'UNKNOWN';
    }
    const body = asRecord(await readJson(response));
    return stringValue(body?.key) || 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}

function linkValue(record: Record<string, unknown> | null, key: string): string {
  const value = record?.[key];
  return typeof value === 'string' ? value : '';
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
