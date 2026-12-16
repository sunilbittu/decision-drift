import { bodyToPlainText } from '../drift/adf';
import type { IssueContent } from '../types';

interface CommentNode {
  body?: unknown;
  created?: string;
}

export function issueContentFromRest(issueKey: string, body: unknown): IssueContent {
  const record = asRecord(body);
  const fields = asRecord(record?.fields);
  const commentField = asRecord(fields?.comment);
  const comments = Array.isArray(commentField?.comments) ? commentField.comments as CommentNode[] : [];
  const ordered = [...comments].sort((left, right) => (left.created ?? '').localeCompare(right.created ?? ''));
  const recent = ordered.slice(-8);
  return {
    issueKey,
    summary: typeof fields?.summary === 'string' ? fields.summary : '',
    description: bodyToPlainText(fields?.description).slice(0, 12000),
    comments: recent.map((comment) => bodyToPlainText(comment.body)).filter(Boolean).slice(0, 8),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}
