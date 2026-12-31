export const REDACTED = '[REDACTED]';

// Matched after lower-casing and stripping separators: access_token, accessToken and Access-Token all hit "token".
const SENSITIVE_KEY_FRAGMENTS = ['password', 'passwd', 'secret', 'token', 'authorization', 'cookie', 'apikey', 'credential'];

export function isSensitiveKey(key: string): boolean {
  const normalised = key.toLowerCase().replace(/[^a-z]/g, '');
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) => normalised.includes(fragment));
}

const SENSITIVE_TEXT_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, `$1${REDACTED}`],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, REDACTED], // bare JWT
  [/(postgres(?:ql)?:\/\/[^:/\s]+:)[^@\s]+@/gi, `$1${REDACTED}@`], // password in a connection string
];

// Playwright error messages carry terminal colour codes; they make log files unreadable.
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPES = /\u001b\[[0-9;]*m/g;

// Removes secrets from a piece of text.
export function redactText(text: string): string {
  let result = text.replace(ANSI_ESCAPES, '');
  for (const [pattern, replacement] of SENSITIVE_TEXT_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

// Deep copy with sensitive fields masked. Never mutates the input.
export function redact<T>(value: T): T {
  return redactValue(value, new WeakSet()) as T;
}

// "seen" remembers the objects already visited, so an object that contains itself doesn't loop forever.
function redactValue(value: unknown, seen: WeakSet<object>): unknown {
  // Simple values: text is cleaned, numbers, booleans, null and undefined stay as they are.
  if (typeof value === 'string') return redactText(value);
  if (value === null || typeof value !== 'object') return value;

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  // Special objects.
  if (Array.isArray(value)) return value.map((item) => redactValue(item, seen));
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return { name: value.name, message: redactText(value.message) };

  // Ordinary objects: go through the fields one by one.
  const copy: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    const hasValue = field !== null && field !== undefined;
    copy[key] = isSensitiveKey(key) && hasValue ? REDACTED : redactValue(field, seen);
  }
  return copy;
}
