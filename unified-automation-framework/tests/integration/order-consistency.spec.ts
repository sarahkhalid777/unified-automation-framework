import { Schema } from '@framework/app/shoplite/api/schemas';
import { pickProducts } from '@framework/app/shoplite/catalogue';
import type { Product } from '@framework/app/shoplite/model';
import { snapshotFromApi, snapshotFromConfirmationPage, snapshotFromDatabase } from '@framework/app/shoplite/order-snapshot';
import type { ShopperFlow } from '@framework/app/shoplite/flows/shopper.flow';
import type { OrderNumber } from '@framework/app/shoplite/value-objects/order-number';
import type { ProductDetailPage } from '@framework/app/shoplite/pages/product-detail.page';
import { aShippingAddress } from '@framework/data/builders/shipping-address.builder';
import { expect, signedInTest as test } from '@framework/fixtures/web.fixtures';

// Two products bought through the UI: quantities 1 and 2.
async function buyThroughUi(shopper: ShopperFlow, productPage: ProductDetailPage, products: Product[]): Promise<OrderNumber> {
  let quantity = 1;
  for (const product of products) {
    await productPage.openProduct(product.id);
    await shopper.addOpenProductToCart(quantity);
    quantity += 1;
  }
  return shopper.checkOut(aShippingAddress().build());
}

// A "snapshot" is the order in one simple form: number, status, lines, total and address.
// The website, API and database each give a snapshot, so they can be compared with one toEqual.

test.describe('Orders placed in the UI, checked in other layers', { tag: ['@integration', '@orders'] }, () => {
  test('INT-ORDER-001 an order placed through the UI is reported identically by the API', async ({
    api,
    shopApi,
    shopper,
    productPage,
    confirmationPage,
    customerAccount,
  }) => {
    const { session } = customerAccount;

    // Buy two random products on the website.
    const products = await pickProducts(shopApi, 2);
    const orderNumber = await buyThroughUi(shopper, productPage, products);
    const fromUi = await snapshotFromConfirmationPage(confirmationPage);

    // The API returns the same order as the website shows.
    const response = await api.as(session).orders.get(orderNumber);
    expect(response).toHaveStatus(200);
    expect(response).toMatchSchema(Schema.order);
    expect(snapshotFromApi(response.body)).toEqual(fromUi);

    // It is the only order in the history.
    const history = await api.as(session).orders.list();
    const orderNumbers = history.body.items.map((order) => order.orderNumber);
    expect(orderNumbers).toEqual([orderNumber.value]);

    // The cart is empty.
    const cart = await api.as(session).cart.get();
    expect(cart.body.items).toEqual([]);
  });

  test('INT-ORDER-002 an order placed through the UI is stored correctly in the database', async ({
    db,
    shopApi,
    shopper,
    productPage,
    confirmationPage,
    customerAccount,
  }) => {
    // Pick two random products and remember their stock.
    const products = await pickProducts(shopApi, 2);
    const stockBefore: number[] = [];
    for (const product of products) {
      const row = await db.products.findById(product.id);
      stockBefore.push(row!.stock);
    }

    const orderNumber = await buyThroughUi(shopper, productPage, products);
    const fromUi = await snapshotFromConfirmationPage(confirmationPage);

    // The database holds the same order as the website shows.
    const customerId = customerAccount.session.customer.id;
    const row = await db.orders.findByNumber(orderNumber);
    expect(row?.customerId).toBe(customerId);
    const items = await db.orders.itemsOf(row!.id);
    expect(snapshotFromDatabase(row!, items)).toEqual(fromUi);

    // The purchased cart is closed. The confirmation page's header asks for the cart count,
    // which makes the app open a fresh cart - that one must be empty.
    const carts = await db.carts.cartsOf(customerId);
    const closedCarts = carts.filter((cart) => cart.status === 'CHECKED_OUT');
    const openCarts = carts.filter((cart) => cart.status === 'OPEN');
    expect(closedCarts).toHaveLength(1);
    for (const cart of openCarts) {
      const cartItems = await db.carts.itemsOf(cart.id);
      expect(cartItems).toEqual([]);
    }

    // The stock went down by at least the quantity we bought: 1 of the first product, 2 of the second.
    // "At least", because other tests may buy the same product at the same time.
    for (const [index, product] of products.entries()) {
      const quantity = index + 1;
      const productRow = await db.products.findById(product.id);
      expect(productRow!.stock).toBeLessThanOrEqual(stockBefore[index]! - quantity);
    }
  });
});
