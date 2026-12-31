import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as allure from 'allure-js-commons';
import { redactText } from '../logging/redact';

interface LogcatEntry {
  timestamp: number;
  level: string;
  message: string;
}

const MAX_LOGCAT_LINES = 300;

/**
 * Failure evidence for a mobile test: screenshot, the screen's view hierarchy and the
 * device log (logcat) for the test's duration. Attached to Allure and also written to
 * reports/mobile/<test>/ so it survives without the report.
 */
export class MobileEvidence {
  constructor(
    private readonly driver: WebdriverIO.Browser,
    private readonly reportsDir: string,
    private readonly appPackage: string,
  ) {}

  /** Reading logcat drains Appium's buffer, so doing this before a test leaves only that test's lines. */
  async startTest(): Promise<void> {
    await this.readLogcat();
  }

  async captureFailure(testName: string): Promise<void> {
    const folder = path.join(this.reportsDir, testName.replace(/[^\w.-]+/g, '-').slice(0, 80));
    mkdirSync(folder, { recursive: true });

    // Each piece separately: when the device is in a bad state the view hierarchy is often the
    // part that fails, and the screenshot and logcat are exactly what's needed to see why.
    await this.keep(folder, 'screenshot.png', 'image/png', async () => {
      const screenshot = await this.driver.takeScreenshot();
      return Buffer.from(screenshot, 'base64');
    });
    await this.keep(folder, 'logcat.txt', 'text/plain', async () => {
      const entries = await this.readLogcat();
      return this.relevantLines(entries).join('\n');
    });
    await this.keep(folder, 'page-source.xml', 'application/xml', () => this.driver.getPageSource());
  }

  // Saves one piece of evidence. If it can't be captured, saves the reason instead.
  private async keep(folder: string, name: string, contentType: string, capture: () => Promise<Buffer | string>): Promise<void> {
    try {
      const content = await capture();
      if (content.length === 0) return;
      writeFileSync(path.join(folder, name), content);
      await allure.attachment(name, content, contentType);
    } catch (error) {
      const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
      writeFileSync(path.join(folder, `${name}.unavailable.txt`), redactText(reason ?? ''));
    }
  }

  private async readLogcat(): Promise<LogcatEntry[]> {
    try {
      return (await this.driver.getLogs('logcat')) as LogcatEntry[];
    } catch {
      return []; // some devices/drivers don't expose logcat; evidence is best-effort
    }
  }

  // The app's own lines, crashes, and anything at warning level or above. Only the newest lines are kept.
  private relevantLines(entries: LogcatEntry[]): string[] {
    const relevant = entries.filter((entry) => {
      const fromOurApp = entry.message.includes(this.appPackage);
      const isCrash = entry.message.includes('AndroidRuntime');
      const isProblem = ['WARN', 'WARNING', 'SEVERE', 'ERROR'].includes(entry.level);
      return fromOurApp || isCrash || isProblem;
    });

    return relevant.slice(-MAX_LOGCAT_LINES).map((entry) => {
      const time = new Date(entry.timestamp).toISOString();
      return redactText(`${time} ${entry.level} ${entry.message}`);
    });
  }
}
