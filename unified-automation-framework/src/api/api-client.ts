import type { APIRequestContext, APIResponse } from '@playwright/test';
import type { Logger } from '../logging/logger';
import { redact } from '../logging/redact';
import { ApiResponse } from './api-response';
import { noAuth, type AuthStrategy } from './auth';

export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  params?: Record<string, string | number | boolean>;
  data?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

/** One request/response pair, already redacted, kept for failure analysis. */
export interface ApiExchange {
  timestamp: string;
  correlationId: string;
  method: HttpMethod;
  path: string;
  status: number | 'NETWORK_ERROR';
  durationMs: number;
  requestBody?: unknown;
  responseBody?: unknown;
  error?: string;
}

export interface ApiClientSettings {
  correlationHeader: string;
  /** Every request ID starts with this, so all of one test's calls share a searchable prefix. */
  correlationPrefix: string;
  timeoutMs: number;
  logger: Logger;
  onExchange?: (exchange: ApiExchange) => void;
}

// Repeating these has the same effect as sending them once (RFC 9110), so a retry can't duplicate data.
const IDEMPOTENT: ReadonlySet<HttpMethod> = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);
const MAX_LOGGED_BODY_CHARS = 4_000;

/**
 * Thin wrapper over Playwright's APIRequestContext. It never asserts on status codes:
 * tests decide what a correct response is, which keeps negative testing straightforward.
 * The request context's baseURL must end with "/" so paths resolve beneath it.
 */
export class ApiClient {
  private static sequence = 0;

  constructor(
    private readonly request: APIRequestContext,
    private readonly settings: ApiClientSettings,
    private readonly auth: AuthStrategy = noAuth,
  ) {}

  /** Same connection and settings, different credentials. */
  withAuth(auth: AuthStrategy): ApiClient {
    return new ApiClient(this.request, this.settings, auth);
  }

  get<T>(path: string, options?: RequestOptions) {
    return this.send<T>('GET', path, options);
  }

  post<T>(path: string, data?: unknown, options?: RequestOptions) {
    return this.send<T>('POST', path, { ...options, data });
  }

  put<T>(path: string, data?: unknown, options?: RequestOptions) {
    return this.send<T>('PUT', path, { ...options, data });
  }

  patch<T>(path: string, data?: unknown, options?: RequestOptions) {
    return this.send<T>('PATCH', path, { ...options, data });
  }

  delete<T = undefined>(path: string, options?: RequestOptions) {
    return this.send<T>('DELETE', path, options);
  }

  // Every request goes through here: send it, read the answer, and record both for the failure report.
  async send<T>(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const relativePath = path.replace(/^\/+/, ''); // "/cart" -> "cart"
    const correlationId = this.nextCorrelationId();
    const started = Date.now();

    // 1. Send the request.
    let rawResponse: APIResponse;
    try {
      rawResponse = await this.fetchWithRetry(method, relativePath, correlationId, options);
    } catch (error) {
      // No answer at all, for example because the server is down.
      this.record({
        timestamp: new Date(started).toISOString(),
        correlationId,
        method,
        path: relativePath,
        status: 'NETWORK_ERROR',
        durationMs: Date.now() - started,
        requestBody: shorten(options.data),
        error: error instanceof Error ? error.message : undefined,
      });
      throw error;
    }

    // 2. Read the answer.
    const status = rawResponse.status();
    const body = (await readBody(rawResponse, method)) as T;
    const durationMs = Date.now() - started;

    // 3. Record it and return it.
    this.record({
      timestamp: new Date(started).toISOString(),
      correlationId,
      method,
      path: relativePath,
      status,
      durationMs,
      requestBody: shorten(options.data),
      responseBody: shorten(body),
    });
    return new ApiResponse<T>(method, relativePath, status, rawResponse.headers(), body, durationMs, correlationId);
  }

  // Every request gets its own ID, so it can be found in the application's log.
  private nextCorrelationId(): string {
    ApiClient.sequence += 1;
    return `${this.settings.correlationPrefix}.${ApiClient.sequence}`;
  }

  private fetch(method: HttpMethod, path: string, correlationId: string, options: RequestOptions): Promise<APIResponse> {
    return this.request.fetch(path, {
      method,
      headers: {
        Accept: 'application/json',
        [this.settings.correlationHeader]: correlationId,
        ...this.auth.headers(),
        ...options.headers,
      },
      params: options.params,
      data: options.data,
      timeout: options.timeoutMs ?? this.settings.timeoutMs,
    });
  }

  // The server can close an idle connection just as a request goes out (Node does so after 5 seconds).
  // Try once more, but only when sending the request twice does no harm.
  private async fetchWithRetry(method: HttpMethod, path: string, correlationId: string, options: RequestOptions) {
    try {
      return await this.fetch(method, path, correlationId, options);
    } catch (error) {
      const connectionClosed = error instanceof Error && /ECONNRESET|socket hang up/i.test(error.message);
      const safeToRepeat = IDEMPOTENT.has(method);
      if (!connectionClosed || !safeToRepeat) throw error;

      this.settings.logger.warn(`${method} ${path} connection reset, retrying once`);
      return this.fetch(method, path, correlationId, options);
    }
  }

  // Passwords and tokens are removed first (redact).
  private record(exchange: ApiExchange): void {
    const safeExchange = redact(exchange);
    this.settings.logger.debug(`${safeExchange.method} ${safeExchange.path} -> ${safeExchange.status}`, {
      durationMs: safeExchange.durationMs,
      correlationId: safeExchange.correlationId,
    });
    this.settings.onExchange?.(safeExchange);
  }
}

// Returns the body as an object when it is JSON, as text when it is not, and undefined when it is empty.
async function readBody(response: APIResponse, method: HttpMethod): Promise<unknown> {
  if (method === 'HEAD' || response.status() === 204) return undefined;

  const text = await response.text();
  if (text === '') return undefined;

  const contentType = response.headers()['content-type'] ?? '';
  if (!contentType.includes('json')) return text;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

// Long bodies are cut off so the report stays readable.
function shorten(value: unknown): unknown {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text === undefined || text.length <= MAX_LOGGED_BODY_CHARS) return value;
  return `${text.slice(0, MAX_LOGGED_BODY_CHARS)}… (${text.length} chars)`;
}
