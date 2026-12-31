import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { redactText } from '../logging/redact';
import { parseTestTitle } from './test-metadata';

export interface RunSummaryOptions {
  /** Where each run gets its own folder. */
  runsDir: string;
  /** How many run folders to keep; older ones are removed. */
  keep: number;
  /** Raw results folders that belong to a single run and must start empty (Allure appends otherwise). */
  resetDirs?: string[];
}

interface TestRecord {
  id: string | undefined;
  title: string;
  project: string;
  location: string;
  outcome: ReturnType<TestCase['outcome']>;
  status: TestResult['status'];
  attempts: number;
  durationMs: number;
  traceId: string | undefined;
  error: string | undefined;
  evidence: string[];
}

/**
 * Writes reports/runs/<timestamp>/summary.json after every run and copies the evidence of
 * failed and flaky tests next to it. Playwright clears its output folder at the start of the
 * next run, so without this a failure that doesn't reproduce leaves nothing behind.
 */
export default class RunSummaryReporter implements Reporter {
  private readonly options: RunSummaryOptions;
  private readonly startedAt = new Date();
  private readonly results = new Map<TestCase, TestResult[]>();
  private rootDir = process.cwd();
  private planned = 0;

  constructor(options: Partial<RunSummaryOptions> = {}) {
    this.options = { runsDir: 'reports/runs', keep: 20, ...options };
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.rootDir = config.configFile ? path.dirname(config.configFile) : process.cwd();
    this.planned = suite.allTests().length;
    for (const dir of this.options.resetDirs ?? []) rmSync(this.resolve(dir), { recursive: true, force: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    // A retried test ends more than once, so keep a list of attempts per test.
    const earlierAttempts = this.results.get(test) ?? [];
    this.results.set(test, [...earlierAttempts, result]);
  }

  onEnd(result: FullResult): void {
    // `--list`, or a filter that matched nothing: not a run, and it would push real runs out of the kept history.
    if (this.results.size === 0) return;

    // 1. Make a folder for this run, named after its start time.
    const runId = this.startedAt.toISOString().replace(/[:.]/g, '-');
    const runDir = path.join(this.resolve(this.options.runsDir), runId);
    mkdirSync(runDir, { recursive: true });

    // 2. Collect the facts about every test.
    const tests: TestRecord[] = [];
    for (const [test, attempts] of this.results) {
      tests.push(this.record(test, attempts, runDir));
    }

    // 3. Write the summary.
    const countOf = (outcome: TestRecord['outcome']) => tests.filter((test) => test.outcome === outcome).length;
    const problems = tests
      .filter((test) => isProblem(test.outcome))
      .map((test) => `${test.id ?? test.title} [${test.project}] ${test.outcome}`);
    const summary = {
      runId,
      startedAt: this.startedAt.toISOString(),
      durationMs: Math.round(result.duration),
      status: result.status,
      totals: {
        tests: tests.length,
        passed: countOf('expected'),
        failed: countOf('unexpected'),
        flaky: countOf('flaky'),
        skipped: countOf('skipped'),
        // Tests that never started, usually because a setup project they depend on failed.
        notRun: Math.max(0, this.planned - tests.length),
      },
      problems,
      tests,
    };
    const summaryFile = path.join(runDir, 'summary.json');
    writeFileSync(summaryFile, JSON.stringify(summary, null, 2));

    // 4. Remove the oldest runs and say where the summary is.
    this.removeOldRuns();
    const toLookAt = problems.length > 0 ? ` - ${problems.length} to look at` : '';
    console.log(`\nRun summary: ${path.relative(process.cwd(), summaryFile)}${toLookAt}`);
  }

  private record(test: TestCase, attempts: TestResult[], runDir: string): TestRecord {
    const id = parseTestTitle(test.title)?.id;
    const outcome = test.outcome();
    const lastAttempt = attempts[attempts.length - 1]!;

    let durationMs = 0;
    for (const attempt of attempts) durationMs += attempt.duration;

    const file = withForwardSlashes(path.relative(this.rootDir, test.location.file));
    const allErrors = attempts.flatMap((attempt) => attempt.errors);

    // Annotations added while the test runs are on the result, not the test case.
    const annotations = [...lastAttempt.annotations, ...test.annotations];
    const traceId = annotations.find((annotation) => annotation.type === 'trace-id')?.description;

    return {
      id,
      title: test.title,
      project: test.parent.project()?.name ?? '',
      location: `${file}:${test.location.line}`,
      outcome,
      status: lastAttempt.status,
      attempts: attempts.length,
      durationMs,
      traceId,
      error: firstLines(allErrors[0]?.message),
      evidence: isProblem(outcome) ? this.keepEvidence(test, attempts, runDir, id) : [],
    };
  }

  // Copies screenshots, videos, traces and JSON attachments of every attempt that didn't pass.
  private keepEvidence(test: TestCase, attempts: TestResult[], runDir: string, id: string | undefined): string[] {
    const project = test.parent.project()?.name ?? 'project';
    const testDir = path.join(runDir, 'evidence', `${id ?? slug(test.title)}-${project}`);
    const kept: string[] = [];

    for (const attempt of attempts) {
      if (attempt.status === 'passed' || attempt.status === 'skipped') continue;

      const attemptDir = path.join(testDir, `attempt-${attempt.retry + 1}`);
      for (const [index, attachment] of attempt.attachments.entries()) {
        // allure-js-commons passes its labels to the reporter as hidden attachments; not evidence.
        if (attachment.contentType.startsWith('application/vnd.allure')) continue;

        const target = path.join(attemptDir, `${index}-${path.basename(attachment.path ?? attachment.name)}`);
        const saved = saveAttachment(attachment, target);
        if (saved) kept.push(withForwardSlashes(path.relative(runDir, target)));
      }
    }
    return kept;
  }

  private removeOldRuns(): void {
    const runsDir = this.resolve(this.options.runsDir);
    const folders = readdirSync(runsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());

    // The names are dates and times, so sorting them puts the oldest first.
    const runs = folders.map((folder) => folder.name).sort();
    const tooMany = Math.max(0, runs.length - this.options.keep);
    for (const oldRun of runs.slice(0, tooMany)) {
      rmSync(path.join(runsDir, oldRun), { recursive: true, force: true });
    }
  }

  private resolve(dir: string): string {
    return path.resolve(this.rootDir, dir);
  }
}

function isProblem(outcome: TestRecord['outcome']): boolean {
  return outcome === 'unexpected' || outcome === 'flaky';
}

// An attachment is either a file on disk or data in memory. Returns false if there is nothing to save.
function saveAttachment(attachment: TestResult['attachments'][number], target: string): boolean {
  if (attachment.path && existsSync(attachment.path)) {
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(attachment.path, target);
    return true;
  }
  if (attachment.body) {
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, attachment.body);
    return true;
  }
  return false;
}

// The first three lines of an error message, without passwords or tokens.
function firstLines(message: string | undefined): string | undefined {
  if (message === undefined) return undefined;
  return redactText(message).split('\n').slice(0, 3).join('\n');
}

function withForwardSlashes(file: string): string {
  return file.replaceAll('\\', '/');
}

// "Adds a product!" -> "adds-a-product-", for folder names.
function slug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
}
