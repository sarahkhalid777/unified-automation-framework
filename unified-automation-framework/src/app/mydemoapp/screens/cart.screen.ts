import { Money } from '../../../data/value-objects/money';
import type { MobileActions } from '../../../mobile/mobile-actions';
import { by, type Selector } from '../../../mobile/locators';

export interface CartLine {
  name: string;
  unitPrice: Money;
  quantity: number;
}

const MAX_SCROLLS = 3;

export class CartScreen {
  private readonly heading;
  private readonly prices;
  private readonly quantities;
  private readonly itemCount;
  private readonly total;
  private readonly checkoutButton;

  constructor(
    private readonly ui: MobileActions,
    appPackage: string,
  ) {
    this.heading = by.text('My Cart');
    this.prices = by.resourceId(appPackage, 'priceTV');
    this.quantities = by.resourceId(appPackage, 'noTV');
    this.itemCount = by.resourceId(appPackage, 'itemsTV');
    this.total = by.resourceId(appPackage, 'totalPriceTV');
    this.checkoutButton = by.accessibilityId('Confirms products for checkout');
  }

  async waitUntilShown(): Promise<void> {
    await this.ui.waitForDisplayed(this.heading);
  }

  /**
   * The cart line for one product. A row is image, then name and price, then the quantity
   * stepper underneath, so on a phone-sized screen a row's quantity is often off-screen.
   * The line is read as "the first price and quantity below this product's name", scrolling
   * until the quantity is visible.
   */
  async line(name: string): Promise<CartLine> {
    await this.waitUntilShown();
    for (let scrolls = 0; scrolls <= MAX_SCROLLS; scrolls++) {
      // 1. Find the product name and its position on the screen.
      const title = await this.ui.scrollTo(name);
      const position = await title.getLocation();

      // 2. Read the first price and the first quantity below it.
      const price = await this.firstBelow(this.prices, position.y);
      const quantity = await this.firstBelow(this.quantities, position.y);
      if (price && quantity) return { name, unitPrice: Money.parse(price), quantity: Number(quantity) };

      // 3. One of them is off-screen: scroll a little and try again.
      await this.ui.scrollDown(0.3);
    }
    throw new Error(`Could not read the cart line for "${name}"`);
  }

  /** The footer: "3 Items" and "$ 89.97". */
  async summary(): Promise<{ items: number; total: Money }> {
    const itemsText = await this.ui.textOf(this.itemCount);
    const totalText = await this.ui.textOf(this.total);
    return { items: Number.parseInt(itemsText, 10), total: Money.parse(totalText) };
  }

  async proceedToCheckout(): Promise<void> {
    await this.ui.tap(this.checkoutButton);
  }

  private async firstBelow(selector: Selector, y: number): Promise<string | undefined> {
    const items = await this.ui.visibleWithPosition(selector); // sorted from top to bottom
    const firstBelow = items.find((item) => item.y > y);
    return firstBelow?.element.getText();
  }
}
