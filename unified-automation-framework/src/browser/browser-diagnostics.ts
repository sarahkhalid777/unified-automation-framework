import type { BrowserContext, ConsoleMessage, Request, Response } from '@playwright/test';
import { redact } from '../logging/redact';

export type BrowserEventKind = 'console-error' | 'page-error' | 'request-failed' | 'http-error';

export interface BrowserEvent {
  kind: BrowserEventKind;
  timestamp: string;
  message: string;
  url?: string;
  method?: string;
  status?: number;
  responseBody?: unknown;
}

const MAX_BODY_CHARS = 2_000;

// Collects what went wrong inside the browser during a test, for failure analysis.
// Listens at context level so pop-ups and new tabs are covered too.
export class BrowserDiagnostics {
  private readonly events: BrowserEvent[] = [];
  private readonly pending = new Set<Promise<void>>();

  constructor(context: BrowserContext) {
    context.on('console', (message) => this.onConsole(message));
    context.on('weberror', (error) => this.record({ kind: 'page-error', message: error.error().message }));
    context.on('requestfailed', (request) => this.onRequestFailed(request));
    context.on('response', (response) => this.onResponse(response));
  }

  /** Waits for response bodies still being read, then returns everything recorded. */
  async collect(): Promise<readonly BrowserEvent[]> {
    await Promise.allSettled([...this.pending]);
    return [...this.events];
  }

  async pageErrors(): Promise<BrowserEvent[]> {
    const events = await this.collect();
    return events.filter((event) => event.kind === 'page-error');
  }

  private onConsole(message: ConsoleMessage): void {
    if (message.type() !== 'error') return;
    const { url } = message.location();
    this.record({ kind: 'console-error', message: message.text(), url: url || undefined });
  }

  private onRequestFailed(request: Request): void {
    this.record({
      kind: 'request-failed',
      method: request.method(),
      url: request.url(),
      message: request.failure()?.errorText ?? 'unknown network failure',
    });
  }

  private onResponse(response: Response): void {
    if (response.status() < 400) return;

    // Reading the body takes a moment. Remember the unfinished work so collect() can wait for it.
    const task = this.recordHttpError(response);
    this.pending.add(task);
    void task.finally(() => this.pending.delete(task));
  }

  private async recordHttpError(response: Response): Promise<void> {
    const method = response.request().method();
    this.record({
      kind: 'http-error',
      method,
      url: response.url(),
      status: response.status(),
      message: `${method} ${response.url()} -> ${response.status()}`,
      responseBody: await readBody(response),
    });
  }

  // Passwords and tokens are removed before anything is kept (redact).
  private record(event: Omit<BrowserEvent, 'timestamp'>): void {
    const safeEvent = redact({
      ...event,
      timestamp: new Date().toISOString(),
      url: event.url ? stripQuery(event.url) : undefined,
    });
    this.events.push(safeEvent);
  }
}

// undefined when the browser no longer has the body, for example after the page was closed.
async function readBody(response: Response): Promise<unknown> {
  try {
    return parseBody(await response.text());
  } catch {
    return undefined;
  }
}

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text.slice(0, MAX_BODY_CHARS);
  }
}

// Query strings can carry tokens or personal data; the path is enough to diagnose a failure.
function stripQuery(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.search ? `${parsed.origin}${parsed.pathname}?<query removed>` : url;
  } catch {
    return url;
  }
}

export function summarise(events: readonly BrowserEvent[]): string {
  if (events.length === 0) return 'No browser errors recorded.';
  return events.map((event) => `[${event.kind}] ${event.message}`).join('\n');
}
