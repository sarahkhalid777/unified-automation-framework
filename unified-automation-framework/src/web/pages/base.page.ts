import type { Page } from '@playwright/test';
import { SiteHeader } from './site-header';

export abstract class BasePage {
  readonly header: SiteHeader;
  protected abstract readonly path: string;

  constructor(readonly page: Page) {
    this.header = new SiteHeader(page);
  }

  // Opens the page and waits until its content has loaded.
  async open(): Promise<void> {
    await this.page.goto(this.path);
    await this.waitUntilReady();
  }

  // ShopLite pages render from API calls made after the load event. Interacting before they finish
  // either hits missing event handlers or aborts requests mid-flight, so pages that load data override this.
  async waitUntilReady(): Promise<void> {}
}
