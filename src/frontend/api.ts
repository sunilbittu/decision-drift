import { invoke } from '@forge/bridge';

export async function callResolver<T extends { ok: boolean }>(
  functionKey: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  const response: unknown = await invoke(functionKey, payload ?? {});
  return unwrap<T>(response);
}

function unwrap<T extends { ok: boolean }>(response: unknown): T {
  if (response && typeof response === 'object' && 'body' in response) {
    const body = (response as { body?: unknown }).body;
    if (body && typeof body === 'object' && 'ok' in body) return body as T;
  }
  return response as T;
}
