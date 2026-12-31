import { expect } from '@wdio/globals';
import { PRODUCTS } from '../../src/app/mydemoapp/data/demo-users';
import { MyDemoApp } from '../../src/app/mydemoapp/my-demo-app';
import { getMobileConfig } from '../../src/mobile/mobile-config';

describe('Cart', () => {
  let app: MyDemoApp;

  // Runs once: connect to the app on the emulator.
  before(() => {
    app = new MyDemoApp(browser, getMobileConfig());
  });

  // Runs before every test: restart the app with an empty cart.
  beforeEach(async () => {
    await app.freshStart();
  });

  it('MOB-CART-001 adding a product updates the cart badge with the quantity @smoke', async () => {
    // Open the backpack and add 2 to the cart.
    await app.catalog.openProduct(PRODUCTS.backpack);
    await app.product.addToCart(2);

    // The cart icon shows the number 2.
    await app.nav.waitForCartCount(2);
  });

  it('MOB-CART-002 the cart lists each product with its quantity and the correct total', async () => {
    // Open the backpack, remember its price and add 2 to the cart.
    await app.catalog.openProduct(PRODUCTS.backpack);
    const backpack = await app.product.details();
    await app.product.addToCart(2);
    await app.nav.waitForCartCount(2);

    // Go back to the list and do the same with 1 orange backpack.
    await app.nav.openCatalog();
    await app.catalog.openProduct(PRODUCTS.backpackOrange);
    const orange = await app.product.details();
    await app.product.addToCart(1);
    await app.nav.waitForCartCount(3);

    // The cart shows both products with the same prices as before.
    await app.nav.openCart();
    const backpackLine = await app.cart.line(backpack.name);
    expect(backpackLine.quantity).toBe(2);
    expect(backpackLine.unitPrice.format()).toBe(backpack.price.format());

    const orangeLine = await app.cart.line(orange.name);
    expect(orangeLine.quantity).toBe(1);
    expect(orangeLine.unitPrice.format()).toBe(orange.price.format());

    // Work out the total ourselves and compare it with the total in the app.
    const expectedTotal = backpack.price.times(2).plus(orange.price);
    const summary = await app.cart.summary();
    expect(summary.items).toBe(3);
    expect(summary.total.format()).toBe(expectedTotal.format());
  });
});
