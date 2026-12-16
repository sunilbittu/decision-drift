const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const SPACE_KEY = /^[A-Z][A-Z0-9_]{0,63}$/;
const PERSONAL_SPACE = /^~[A-Za-z0-9_-]{1,63}$/;
const DECISION_KEY = /^[A-Z][A-Z0-9]*-\d{1,6}$/;
const PAGE_ID = /^\d{1,20}$/;

export function normalizeIssueKey(value: string): string | null {
  const key = value.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? key : null;
}

export function normalizeSpaceKey(value: string): string | null {
  const trimmed = value.trim();
  if (PERSONAL_SPACE.test(trimmed)) return trimmed;
  const key = trimmed.toUpperCase();
  return SPACE_KEY.test(key) ? key : null;
}

export function normalizeDecisionKey(value: string): string | null {
  const key = value.trim().toUpperCase();
  return DECISION_KEY.test(key) ? key : null;
}

export function normalizePageId(value: string): string | null {
  const id = value.trim();
  return PAGE_ID.test(id) ? id : null;
}

export function projectKeyFromIssue(issueKey: string): string {
  return issueKey.split('-')[0] ?? issueKey;
}

export function sanitizeStoragePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 160);
}
