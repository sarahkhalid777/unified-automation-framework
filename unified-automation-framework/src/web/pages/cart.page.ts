import type { Locator, Page } from '@playwright/test';
import { BasePage } from './base.page';

export class CartRow {
  readonly name: Locator;
  readonly unitPrice: Locator;
  readonly quantity: Locator;
  readonly lineTotal: Locator;
  private readonly updateButton: Locator;
  private readonly removeButton: Locator;

  constructor(readonly root: Locator) {
    this.name = root.getByTestId('cart-item-name');
    this.unitPrice = root.getByTestId('cart-item-unit-price');
    this.quantity = root.getByTestId('cart-item-quantity');
    this.lineTotal = root.getByTestId('cart-item-line-total');
    this.updateButton = root.getByTestId('cart-item-update');
    this.removeButton = root.getByTestId('cart-item-remove');
  }

  async changeQuantity(quantity: number): Promise<void> {
    await this.quantity.fill(String(quantity));
    await this.updateButton.click();
  }

  async remove(): Promise<void> {
    await this.removeButton.click();
  }
}

export class CartPage extends BasePage {
  protected readonly path = '/cart';

  readonly rows: Locator;
  readonly subtotal: Locator;
  readonly message: Locator;
  readonly emptyState: Locator;
  readonly proceedToCheckout: Locator;

  constructor(page: Page) {
    super(page);
    this.rows = page.getByTestId('cart-item');
    this.subtotal = page.getByTestId('cart-subtotal');
    this.message = page.getByTestId('cart-message');
    this.emptyState = page.getByTestId('cart-empty');
    this.proceedToCheckout = page.getByTestId('proceed-to-checkout');
  }

  // The page shows either the products or the "cart is empty" message. Wait for whichever appears.
  override async waitUntilReady(): Promise<void> {
    const products = this.page.getByTestId('cart-content');
    const productsOrEmpty = products.or(this.emptyState);
    await productsOrEmpty.filter({ visible: true }).first().waitFor();
  }

  // The cart row of one product, found by its name.
  row(productName: string): CartRow {
    const name = this.page.getByTestId('cart-item-name').getByText(productName, { exact: true });
    return new CartRow(this.rows.filter({ has: name }));
  }
}
