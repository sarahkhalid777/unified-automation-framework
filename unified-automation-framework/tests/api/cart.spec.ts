import type { ApiResponse } from '@framework/api/api-response';
import { Schema } from '@framework/app/shoplite/api/schemas';
import { pickProducts } from '@framework/app/shoplite/catalogue';
import { nonExistentProductId } from '@framework/app/shoplite/ids';
import type { Cart } from '@framework/app/shoplite/model';
import { expect, test } from '@framework/fixtures/api.fixtures';

// Adds up the cart again and checks that the server calculated the same totals.
function expectCorrectTotals(cart: Cart) {
  let itemCount = 0;
  let subtotal = 0;
  for (const item of cart.items) {
    expect(item.lineTotalCents).toBe(item.unitPriceCents * item.quantity);
    itemCount += item.quantity;
    subtotal += item.lineTotalCents;
  }
  expect(cart.itemCount).toBe(itemCount);
  expect(cart.subtotalCents).toBe(subtotal);
}

// Checks a request that must fail: status code, shape of the error, and error code.
function expectError(response: ApiResponse, status: number, code: string) {
  expect(response).toHaveStatus(status);
  expect(response).toMatchSchema(Schema.error);
  expect(response.error.code).toBe(code);
}

test.describe('Cart API', { tag: ['@api', '@cart'] }, () => {
  test('API-CART-001 create a cart', { tag: '@smoke' }, async ({ api, customerAccount }) => {
    // api.as(session) sends the requests as this logged-in customer.
    const { session } = customerAccount;
    const cartApi = api.as(session).cart;

    // POST /cart creates a new, empty cart.
    const created = await cartApi.create();
    expect(created).toHaveStatus(201);
    expect(created).toMatchSchema(Schema.cart);
    expect(created.body).toMatchObject({
      customerId: session.customer.id,
      status: 'OPEN',
      items: [],
      itemCount: 0,
      subtotalCents: 0,
    });

    // A customer has only one open cart, so creating again returns the same one.
    const again = await cartApi.create();
    expect(again).toHaveStatus(200);
    expect(again.body.id).toBe(created.body.id);

    // GET /cart returns it too.
    const current = await cartApi.get();
    expect(current.body.id).toBe(created.body.id);
  });

  test('API-CART-002 add, update and remove cart items', async ({ api, shopApi, customerAccount }) => {
    const cartApi = api.as(customerAccount.session).cart;

    // Pick two random products. The "!" tells TypeScript that they are always there.
    const products = await pickProducts(shopApi, 2);
    const first = products[0]!;
    const second = products[1]!;

    await test.step('Add 2 of the first product', async () => {
      const response = await cartApi.addItem({ productId: first.id, quantity: 2 });
      expect(response).toHaveStatus(201);
      expect(response).toMatchSchema(Schema.cart);
      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0]).toMatchObject({
        productId: first.id,
        sku: first.sku,
        quantity: 2,
        unitPriceCents: first.priceCents,
      });
      expectCorrectTotals(response.body);
    });

    await test.step('Add 1 more of the first product: the quantity goes up to 3', async () => {
      const response = await cartApi.addItem({ productId: first.id, quantity: 1 });
      const item = response.body.items.find((line) => line.productId === first.id);
      expect(item?.quantity).toBe(3);
    });

    await test.step('Add the second product without a quantity: 1 is added', async () => {
      const response = await cartApi.addItem({ productId: second.id });
      expect(response).toHaveStatus(201);
      const item = response.body.items.find((line) => line.productId === second.id);
      expect(item?.quantity).toBe(1);
      expect(response.body.itemCount).toBe(4);
      expectCorrectTotals(response.body);
    });

    await test.step('Change the quantity of the first product to 1', async () => {
      const response = await cartApi.updateItem(first.id, 1);
      expect(response).toHaveStatus(200);
      const item = response.body.items.find((line) => line.productId === first.id);
      expect(item?.quantity).toBe(1);
      expectCorrectTotals(response.body);
    });

    await test.step('Remove the second product: only the first is left', async () => {
      const response = await cartApi.removeItem(second.id);
      expect(response).toHaveStatus(200);
      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0]?.productId).toBe(first.id);
      expectCorrectTotals(response.body);
    });

    await test.step('Clear the cart', async () => {
      const response = await cartApi.clear();
      expect(response).toHaveStatus(200);
      expect(response.body).toMatchObject({ items: [], itemCount: 0, subtotalCents: 0 });
    });
  });

  test('API-CART-003 invalid cart operations are rejected', async ({ api, shopApi, customerAccount }) => {
    const cartApi = api.as(customerAccount.session).cart;
    const { items: catalogue } = await shopApi.listProducts();
    const product = catalogue.find((item) => item.stock >= 1)!;

    await test.step('Quantity 0 is not allowed', async () => {
      const response = await cartApi.addItem({ productId: product.id, quantity: 0 });
      expectError(response, 400, 'VALIDATION_ERROR');
    });

    await test.step('Quantity 100 is not allowed, the maximum is 99', async () => {
      const response = await cartApi.addItem({ productId: product.id, quantity: 100 });
      expectError(response, 400, 'VALIDATION_ERROR');
    });

    await test.step('The product does not exist', async () => {
      const response = await cartApi.addItem({ productId: nonExistentProductId, quantity: 1 });
      expectError(response, 404, 'NOT_FOUND');
    });

    await test.step('The product is not in the cart, so it cannot be updated', async () => {
      const response = await cartApi.updateItem(product.id, 2);
      expectError(response, 404, 'NOT_FOUND');
    });

    await test.step('Not logged in', async () => {
      const response = await api.cart.get();
      expectError(response, 401, 'UNAUTHORIZED');
    });

    // Needs a product with less than 99 in stock, because 99 is the most one request can ask for.
    const lowStock = catalogue.find((item) => item.stock < 99);
    if (lowStock) {
      await test.step('More than the shop has in stock', async () => {
        const response = await cartApi.addItem({ productId: lowStock.id, quantity: lowStock.stock + 1 });
        expectError(response, 409, 'INSUFFICIENT_STOCK');
      });
    }

    await test.step('The cart is still empty', async () => {
      const response = await cartApi.get();
      expect(response.body.items).toEqual([]);
    });
  });
});
