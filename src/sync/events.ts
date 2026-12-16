export function pageIdFromEvent(event: unknown): string | null {
  const id = readPath(event, ['content', 'id'])
    ?? readPath(event, ['page', 'id'])
    ?? readPath(event, ['payload', 'content', 'id'])
    ?? readPath(event, ['contentId']);
  if (typeof id === 'number' && Number.isFinite(id)) return String(Math.trunc(id));
  if (typeof id === 'string' && id.trim()) return id.trim();
  return null;
}

export function spaceKeyFromEvent(event: unknown): string | undefined {
  const key = readPath(event, ['content', 'space', 'key'])
    ?? readPath(event, ['page', 'space', 'key'])
    ?? readPath(event, ['space', 'key']);
  return typeof key === 'string' && key.trim() ? key.trim() : undefined;
}

function readPath(value: unknown, path: string[]): unknown {
  let current: unknown = value;
  for (const segment of path) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}
