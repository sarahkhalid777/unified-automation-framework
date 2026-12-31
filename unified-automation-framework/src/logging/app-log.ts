import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { redact } from './redact';

/** One line of ShopLite's JSON-lines log. Only the fields the framework relies on are typed. */
export interface AppLogEntry {
  ts: string;
  level: string;
  msg: string;
  correlationId?: string;
  [field: string]: unknown;
}

/**
 * Reads the lines ShopLite appended to its log while one test ran, and keeps those whose
 * request ID starts with the test's trace ID. Only works when the application runs on the
 * same machine and APP_LOG_FILE points at its log; otherwise it reports itself unavailable
 * and the test carries on without application logs.
 */
export class AppLogWindow {
  private constructor(
    private readonly file: string,
    private readonly startOffset: number,
  ) {}

  static open(file: string | undefined): AppLogWindow | undefined {
    if (!file || !existsSync(file)) return undefined;
    return new AppLogWindow(file, statSync(file).size);
  }

  entriesFor(traceId: string): AppLogEntry[] {
    const entries: AppLogEntry[] = [];
    for (const line of this.readAppended().split('\n')) {
      const entry = parseLine(line);
      const belongsToThisTest = entry?.correlationId?.startsWith(traceId);
      if (entry && belongsToThisTest) entries.push(redact(entry));
    }
    return entries;
  }

  // Only the part of the file that was written after open().
  private readAppended(): string {
    const end = statSync(this.file).size;
    // The log was rotated or truncated mid-test: nothing reliable to report.
    if (end <= this.startOffset) return '';
    const buffer = Buffer.alloc(end - this.startOffset);
    const fd = openSync(this.file, 'r');
    try {
      readSync(fd, buffer, 0, buffer.length, this.startOffset);
    } finally {
      closeSync(fd);
    }
    return buffer.toString('utf8');
  }
}

// Returns undefined for anything that is not a log entry, such as an empty or half-written line.
function parseLine(line: string): AppLogEntry | undefined {
  if (!line.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(line);
    const isLogEntry = typeof parsed === 'object' && parsed !== null && 'msg' in parsed;
    return isLogEntry ? (parsed as AppLogEntry) : undefined;
  } catch {
    return undefined;
  }
}
