import { TAX_RATE } from '@framework/app/shoplite/business-rules';
import { pickProducts } from '@framework/app/shoplite/catalogue';
import { aProduct } from '@framework/data/builders/product.builder';
import { aShippingAddress } from '@framework/data/builders/shipping-address.builder';
import { Money } from '@framework/data/value-objects/money';
import { expect, test } from '@framework/fixtures/api.fixtures';

test.describe('Order data in PostgreSQL', { tag: ['@database', '@orders'] }, () => {
  test('DB-ORDER-001 an order placed through the API is stored completely and consistently', { tag: '@smoke' }, async ({
    db,
    shopApi,
    customerAccount,
  }) => {
    const { session } = customerAccount;

    // Put two random products in the cart through the API.
    const products = await pickProducts(shopApi, 2);
    await shopApi.addToCart(session, products[0]!.id, 2);
    const cart = await shopApi.addToCart(session, products[1]!.id, 1);

    // Remember the stock of every product in the cart.
    const stockBefore: number[] = [];
    for (const item of cart.items) {
      const product = await db.products.findById(item.productId);
      stockBefore.push(product!.stock);
    }

    // Place the order through the API, then read it from the database.
    const shipping = aShippingAddress().build();
    const order = await shopApi.placeOrder(session, shipping);
    const row = await db.orders.findByNumber(order.orderNumber);
    const items = await db.orders.itemsOf(row!.id);

    await test.step('Order row matches the API response', () => {
      expect(row).toMatchObject({
        id: order.id,
        customerId: session.customer.id,
        status: 'PLACED',
        subtotalCents: order.subtotalCents,
        taxCents: order.taxCents,
        totalCents: order.totalCents,
        shippingName: shipping.name,
        shippingAddress: shipping.address,
        shippingCity: shipping.city,
        shippingPostcode: shipping.postcode.toUpperCase(),
        shippingCountry: shipping.country,
      });
      expect(row!.createdAt.toISOString()).toBe(order.createdAt);
    });

    await test.step('Stored amounts add up', () => {
      let subtotal = Money.zero();
      for (const item of items) {
        expect(item.lineTotalCents).toBe(item.unitPriceCents * item.quantity);
        subtotal = subtotal.plus(Money.ofCents(item.lineTotalCents));
      }
      expect(row!.subtotalCents).toBe(subtotal.cents);
      expect(row!.taxCents).toBe(subtotal.percent(TAX_RATE).cents);
      expect(row!.totalCents).toBe(row!.subtotalCents + row!.taxCents);
    });

    await test.step('Order lines copy the cart, including product names at the time of sale', () => {
      expect(items).toHaveLength(cart.items.length);
      for (const cartItem of cart.items) {
        expect(items).toContainEqual({
          productId: cartItem.productId,
          productName: cartItem.name,
          quantity: cartItem.quantity,
          unitPriceCents: cartItem.unitPriceCents,
          lineTotalCents: cartItem.lineTotalCents,
        });
      }
    });

    await test.step('The cart is marked checked out and stock is reduced', async () => {
      const carts = await db.carts.cartsOf(session.customer.id);
      const orderedCart = carts.find((savedCart) => savedCart.id === cart.id);
      expect(orderedCart?.status).toBe('CHECKED_OUT');

      // The stock can be even lower, because other tests may buy the same product at the same time.
      for (const [index, item] of cart.items.entries()) {
        const product = await db.products.findById(item.productId);
        expect(product!.stock).toBeLessThanOrEqual(stockBefore[index]! - item.quantity);
      }
    });
  });

  test('DB-ORDER-002 a checkout that fails on stock leaves no partial data behind', async ({
    db,
    api,
    shopApi,
    cleanup,
    customerAccount,
  }) => {
    const { session } = customerAccount;
    // Test-only products, so no other worker changes their stock and it can be compared exactly.
    const plentiful = await db.products.insert(aProduct().withStock(10).build());
    const scarce = await db.products.insert(aProduct().withStock(5).build());
    for (const product of [plentiful, scarce]) {
      cleanup.add(`delete test product ${product.sku}`, () => db.products.deleteTestProduct(product.id));
    }

    await shopApi.addToCart(session, plentiful.id, 1);
    const cart = await shopApi.addToCart(session, scarce.id, 3);

    // Someone else buys the scarce product between "add to cart" and "checkout" - simulated directly in SQL.
    await db.products.setTestProductStock(scarce.id, 1);

    const response = await api.as(session).orders.place(aShippingAddress().build());
    expect(response).toHaveStatus(409);
    expect(response.error.code).toBe('INSUFFICIENT_STOCK');

    // The checkout transaction must roll back as a whole.
    // No order was saved.
    const customerId = session.customer.id;
    const orders = await db.client.query('SELECT id FROM orders WHERE customer_id = $1', [customerId]);
    expect(orders).toEqual([]);

    // The cart is still open, with both products in it.
    const carts = await db.carts.cartsOf(customerId);
    expect(carts).toEqual([{ id: cart.id, customerId, status: 'OPEN' }]);
    const cartItems = await db.carts.itemsOf(cart.id);
    expect(cartItems).toHaveLength(2);

    // The stock did not change.
    const scarceRow = await db.products.findById(scarce.id);
    expect(scarceRow!.stock).toBe(1);
    // A partial checkout would already have taken stock from the product that was available.
    const plentifulRow = await db.products.findById(plentiful.id);
    expect(plentifulRow!.stock).toBe(10);
  });
});
