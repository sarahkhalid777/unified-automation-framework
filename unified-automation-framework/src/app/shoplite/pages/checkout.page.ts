import type { Locator } from '@playwright/test';
import type { ShippingAddress } from '../../../data/builders/shipping-address.builder';
import { BasePage } from './base.page';

export class CheckoutPage extends BasePage {
  protected readonly path = '/checkout';

  readonly summaryLines: Locator = this.page.getByTestId('checkout-line');
  readonly subtotal: Locator = this.page.getByTestId('checkout-subtotal');
  readonly tax: Locator = this.page.getByTestId('checkout-tax');
  readonly total: Locator = this.page.getByTestId('checkout-total');
  readonly placeOrderButton: Locator = this.page.getByTestId('place-order');
  readonly error: Locator = this.page.getByTestId('checkout-error');

  // checkout.js attaches the submit handler only after the cart has loaded. Submitting earlier does a native
  // GET form submit instead (no order, address in the URL), so wait until the total is rendered.
  override async waitUntilReady(): Promise<void> {
    await this.total.filter({ hasText: /\$\d/ }).waitFor();
  }

  // The app renders one validation message per API field, keyed as "shipping.<field>".
  fieldError(name: keyof ShippingAddress): Locator {
    return this.page.locator(`[data-error-for="shipping.${name}"]`);
  }

  async fillShipping(address: ShippingAddress): Promise<void> {
    await this.page.getByTestId('shipping-name').fill(address.name);
    await this.page.getByTestId('shipping-address').fill(address.address);
    await this.page.getByTestId('shipping-city').fill(address.city);
    await this.page.getByTestId('shipping-postcode').fill(address.postcode);
    await this.page.getByTestId('shipping-country').fill(address.country);
  }

  async placeOrder(): Promise<void> {
    await this.placeOrderButton.click();
  }
}
