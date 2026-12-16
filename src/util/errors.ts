export interface ApiErrorBody {
  errorMessages?: string[];
  errors?: Record<string, string>;
  message?: string;
}

export function formatApiError(status: number, body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return `Request failed (${status}).`;
  try {
    const parsed = JSON.parse(trimmed) as ApiErrorBody;
    const parts = [
      ...(parsed.errorMessages ?? []),
      ...Object.values(parsed.errors ?? {}),
    ].filter((part) => part.trim().length > 0);
    if (parts.length > 0) return parts.join(' ');
    if (parsed.message) return parsed.message;
  } catch {
    // The body is plain text.
  }
  return trimmed.slice(0, 300);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Unexpected error';
}
