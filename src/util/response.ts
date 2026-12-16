import { formatApiError } from './errors';

export interface ReadableResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}

export async function readJson(response: ReadableResponse): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) throw new Error(formatApiError(response.status, text));
  if (!text.trim()) return null;
  return JSON.parse(text) as unknown;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}
