import { isAxiosError } from 'axios';

/** Extracts a human-readable message from an Axios / API error response. */
export function getApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (isAxiosError(error)) {
    const data = error.response?.data as
      | { message?: unknown; error?: unknown; details?: unknown }
      | undefined;

    const details = formatDetails(data?.details);
    if (details) {
      return details;
    }

    return asText(data?.message) ?? asText(data?.error) ?? fallback;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}

/** Returns a non-empty trimmed string, or undefined for anything else. */
function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * Server `details` is usually a string[] (Joi validation), but may be a single
 * string or something else entirely. Only string content is shown.
 */
function formatDetails(details: unknown): string | undefined {
  if (Array.isArray(details)) {
    const parts = details.map(asText).filter((part): part is string => part !== undefined);
    return parts.length ? parts.join('. ') : undefined;
  }
  return asText(details);
}
