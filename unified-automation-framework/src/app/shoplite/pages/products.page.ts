import type { Locator } from '@playwright/test';
import { BasePage } from './base.page';

export class ProductsPage extends BasePage {
  protected readonly path = '/';

  readonly searchInput: Locator = this.page.getByTestId('search-input');
  readonly searchButton: Locator = this.page.getByTestId('search-button');
  readonly resultSummary: Locator = this.page.getByTestId('result-summary');
  readonly productCards: Locator = this.page.getByTestId('product-card');
  readonly productNames: Locator = this.productCards.getByTestId('product-link');

  // The products are loaded when the summary shows a number, for example "12 products".
  override async waitUntilReady(): Promise<void> {
    await this.resultSummary.filter({ hasText: /\d/ }).waitFor();
  }

  async search(term: string): Promise<void> {
    await this.searchInput.fill(term);
    await this.searchButton.click();
  }

  // The card of one product, found by its name.
  productCard(name: string): Locator {
    const link = this.page.getByRole('link', { name, exact: true });
    return this.productCards.filter({ has: link });
  }

  async openProduct(name: string): Promise<void> {
    await this.productCard(name).getByTestId('product-link').click();
  }
}
