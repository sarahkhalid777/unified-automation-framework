import { pickProducts } from '@framework/app/shoplite/catalogue';
import { expectDatabaseError } from '@framework/database/database-error';
import { expect, test } from '@framework/fixtures/api.fixtures';

test.describe('Cart data in PostgreSQL', { tag: ['@database', '@cart'] }, () => {
  test('DB-CART-001 cart contents from the API are persisted with a price snapshot', { tag: '@smoke' }, async ({
    db,
    shopApi,
    customerAccount,
  }) => {
    const { session } = customerAccount;

    // Put two random products in the cart through the API.
    const products = await pickProducts(shopApi, 2);
    const first = products[0]!;
    const second = products[1]!;
    await shopApi.addToCart(session, first.id, 2);
    const cart = await shopApi.addToCart(session, second.id, 1);

    // The database has one open cart for this customer.
    const carts = await db.carts.cartsOf(session.customer.id);
    expect(carts).toEqual([{ id: cart.id, customerId: session.customer.id, status: 'OPEN' }]);

    // It holds exactly the two products, with their quantity and price.
    const items = await db.carts.itemsOf(cart.id);
    expect(items).toHaveLength(2);
    expect(items).toContainEqual({ productId: first.id, quantity: 2, unitPriceCents: first.priceCents });
    expect(items).toContainEqual({ productId: second.id, quantity: 1, unitPriceCents: second.priceCents });

    // What the API reported matches what was stored.
    for (const item of cart.items) {
      expect(items).toContainEqual({ productId: item.productId, quantity: item.quantity, unitPriceCents: item.unitPriceCents });
    }
  });

  test('DB-CART-002 the database allows only one open cart per customer', async ({ db, api, customerAccount }) => {
    const { session } = customerAccount;
    const customerId = session.customer.id;

    // The customer gets a cart through the API.
    const created = await api.as(session).cart.create();
    expect(created).toHaveStatus(201);

    // Try to add a second open cart directly in the database.
    const insertSecondCart = db.client.withRollback((tx) =>
      tx.execute(`INSERT INTO carts (customer_id, status) VALUES ($1, 'OPEN')`, [customerId]),
    );

    // The database refuses. 23505 is PostgreSQL's code for "already exists".
    const error = await expectDatabaseError(insertSecondCart, 'a second open cart');
    expect(error.code).toBe('23505');
    expect(error.constraint).toBe('carts_one_open_per_customer');

    // There is still only one cart.
    const carts = await db.carts.cartsOf(customerId);
    expect(carts).toHaveLength(1);
  });
});
