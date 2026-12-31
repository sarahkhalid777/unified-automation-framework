import { expect } from '@wdio/globals';
import { PRODUCTS } from '../../src/app/mydemoapp/data/demo-users';
import { MyDemoApp } from '../../src/app/mydemoapp/my-demo-app';
import { getMobileConfig } from '../../src/mobile/mobile-config';

describe('Catalogue and product details', () => {
  let app: MyDemoApp;

  // Runs once: connect to the app on the emulator.
  before(() => {
    app = new MyDemoApp(browser, getMobileConfig());
  });

  // Runs before every test: restart the app with no data.
  beforeEach(async () => {
    await app.freshStart();
  });

  it('MOB-APP-001 the app launches on the product catalogue with an empty cart @smoke', async () => {
    // The product list is the first screen.
    expect(await app.catalog.isShown()).toBe(true);

    // It shows products, and every product has a name and a price.
    const products = await app.catalog.visibleItems();
    expect(products.length).toBeGreaterThan(0);
    for (const product of products) {
      expect(product.name).not.toBe('');
      expect(product.price.cents).toBeGreaterThan(0);
    }

    // The cart is empty.
    expect(await app.nav.cartCount()).toBe(0);
  });

  it('MOB-PROD-001 a product can be found in the catalogue by name', async () => {
    // The app has no search box, so the test scrolls down until it sees the product.
    const bikeLight = await app.catalog.findProduct(PRODUCTS.bikeLight);

    expect(bikeLight.name).toBe(PRODUCTS.bikeLight);
    expect(bikeLight.price.cents).toBeGreaterThan(0);
  });

  it('MOB-PROD-002 product details show the name and price listed in the catalogue', async () => {
    // Remember the name and price shown in the list, then tap the product.
    const listed = await app.catalog.findProduct(PRODUCTS.backpack);
    await app.catalog.openProduct(PRODUCTS.backpack);

    // The details screen shows the same name and price, with quantity 1.
    const details = await app.product.details();
    expect(details.name).toBe(listed.name);
    expect(details.price.format()).toBe(listed.price.format());
    expect(await app.product.quantityShown()).toBe(1);
  });
});
