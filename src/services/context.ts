export function readString(payload: unknown, key: string): string | undefined {
  const direct = stringField(asRecord(payload), key);
  if (direct) return direct;
  const fromInputs = stringField(nested(payload, 'inputs'), key);
  if (fromInputs) return fromInputs;
  return stringField(nested(payload, 'payload'), key);
}

export function accountIdFrom(context: unknown): string {
  const record = asRecord(context);
  if (!record) return 'unknown';
  if (typeof record.accountId === 'string' && record.accountId.trim()) return record.accountId.trim();
  const principal = asRecord(record.principal);
  if (typeof principal?.accountId === 'string' && principal.accountId.trim()) return principal.accountId.trim();
  return 'unknown';
}

export function issueKeyFromContext(context: unknown): string | undefined {
  const extension = asRecord(asRecord(context)?.extension);
  const issue = asRecord(extension?.issue);
  return typeof issue?.key === 'string' && issue.key.trim() ? issue.key.trim() : undefined;
}

function nested(value: unknown, key: string): Record<string, unknown> | null {
  return asRecord(asRecord(value)?.[key]);
}

function stringField(record: Record<string, unknown> | null, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}
