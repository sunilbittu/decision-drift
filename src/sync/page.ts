export interface ConfluencePage {
  id: string;
  title: string;
  spaceKey: string;
  pageUrl: string;
  ownerAccountId: string;
  updatedAt: string;
  labels: string[];
  plainText: string;
  contentStatus?: string;
}

export interface ConfluenceSearchResult {
  pages: ConfluencePage[];
  truncated: boolean;
  errors: string[];
}

export interface ConfluenceClient {
  getPage(pageId: string, hint?: { spaceKey?: string }): Promise<ConfluencePage | null>;
  searchLabeledPages(spaceKey: string): Promise<ConfluenceSearchResult>;
}
