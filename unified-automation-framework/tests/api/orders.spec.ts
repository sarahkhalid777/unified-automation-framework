import { Schema } from '@framework/app/shoplite/api/schemas';
import { pickProducts } from '@framework/app/shoplite/catalogue';
import { OrderNumber } from '@framework/app/shoplite/value-objects/order-number';
import { aCustomer } from '@framework/data/builders/customer.builder';
import { aShippingAddress } from '@framework/data/builders/shipping-address.builder';
import { expect, test } from '@framework/fixtures/api.fixtures';

// CUSTOM FIXTURE: orderInCart (see src/fixtures/api.fixtures.ts) picks two random products from the API,
// puts them in the customer's cart (1 of the first, 2 of the second) and returns the planned order:
// its lines, a random delivery address, and the subtotal, tax and total the shop should charge.

test.describe('Orders API', { tag: ['@api', '@orders'] }, () => {
  test('API-ORDER-001 create an order from the cart', { tag: '@smoke' }, async ({ api, shopApi, customerAccount, orderInCart }) => {
    const { session } = customerAccount;
    const { shipping, lines } = orderInCart;

    // Remember the cart and the stock from before the order.
    const cartBefore = await shopApi.getCart(session);
    const stockBefore: number[] = [];
    for (const line of lines) {
      const product = await shopApi.getProduct(line.product.id);
      stockBefore.push(product.stock);
    }

    // POST /orders. On purpose: a postcode in lower case and extra spaces around the city.
    const response = await api.as(session).orders.place({ ...shipping, postcode: 'sw1a 1aa', city: `  ${shipping.city}  ` });
    const order = response.body;

    await test.step('The order is created', () => {
      expect(response).toHaveStatus(201);
      expect(response).toMatchSchema(Schema.order);
      expect(response.header('location')).toBe(`/api/orders/${order.orderNumber}`);
      expect(order).toMatchObject({ customerId: session.customer.id, status: 'PLACED', currency: 'USD' });
    });

    await test.step('The server cleaned up the address', () => {
      expect(order.shipping).toEqual({ ...shipping, postcode: 'SW1A 1AA' });
    });

    await test.step('The order number contains the date of the order', () => {
      const orderDate = order.createdAt.slice(0, 10); // for example 2026-12-30
      expect(OrderNumber.parse(order.orderNumber).placedOn).toBe(orderDate);
    });

    await test.step('The order has the planned products, quantities and prices', () => {
      expect(order.items).toHaveLength(lines.length);
      for (const line of lines) {
        const item = order.items.find((orderItem) => orderItem.productId === line.product.id);
        expect(item).toMatchObject({
          name: line.product.name,
          quantity: line.quantity,
          unitPriceCents: line.product.priceCents,
          lineTotalCents: line.getPrice(),
        });
      }
    });

    await test.step('The subtotal, 8% tax and total are correct', () => {
      expect(order.subtotalCents).toBe(orderInCart.getSubtotal());
      expect(order.taxCents).toBe(orderInCart.getTax());
      expect(order.totalCents).toBe(orderInCart.getTotal());
    });

    await test.step('The customer has a new, empty cart', async () => {
      const cartAfter = await shopApi.getCart(session);
      expect(cartAfter.id).not.toBe(cartBefore.id);
      expect(cartAfter.items).toEqual([]);
    });

    await test.step('The stock went down by at least the ordered quantity', async () => {
      // "At least", because other tests can order the same product at the same time.
      for (const [index, line] of lines.entries()) {
        const product = await shopApi.getProduct(line.product.id);
        expect(product.stock).toBeLessThanOrEqual(stockBefore[index]! - line.quantity);
      }
    });
  });

  test('API-ORDER-002 retrieve an order and the order history', async ({ api, shopApi, customerAccount, orderInCart }) => {
    const { session } = customerAccount;
    const placed = await shopApi.placeOrder(session, orderInCart.shipping);

    // GET /orders/{orderNumber} returns the same order.
    const order = await api.as(session).orders.get(placed.orderNumber);
    expect(order).toHaveStatus(200);
    expect(order).toMatchSchema(Schema.order);
    expect(order.body).toEqual(placed);

    // GET /orders returns the order history: exactly this one order.
    const history = await api.as(session).orders.list();
    expect(history).toHaveStatus(200);
    expect(history).toMatchSchema(Schema.orderList);
    expect(history.body).toEqual({
      total: 1,
      items: [
        {
          orderNumber: placed.orderNumber,
          status: 'PLACED',
          totalCents: placed.totalCents,
          createdAt: placed.createdAt,
        },
      ],
    });
  });

  test('API-ORDER-003 invalid order submissions are rejected', async ({ api, shopApi, customerAccount }) => {
    const { session } = customerAccount;
    const ordersApi = api.as(session).orders;
    const address = aShippingAddress().build();

    await test.step('The cart is empty', async () => {
      const response = await ordersApi.place(address);
      expect(response).toHaveStatus(422);
      expect(response).toMatchSchema(Schema.error);
      expect(response.error.code).toBe('EMPTY_CART');
    });

    // Put two products in the cart for the next checks.
    const products = await pickProducts(shopApi, 2);
    for (const product of products) {
      await shopApi.addToCart(session, product.id, 1);
    }

    await test.step('Every address field is wrong, and every one is reported', async () => {
      const response = await ordersApi.place({ name: ' ', address: '', city: '', postcode: '#', country: '' });
      expect(response).toHaveStatus(400);
      expect(response).toMatchSchema(Schema.error);
      expect(response.error.code).toBe('VALIDATION_ERROR');

      const wrongFields = response.error.details?.map((detail) => detail.field).sort();
      expect(wrongFields).toEqual([
        'shipping.address',
        'shipping.city',
        'shipping.country',
        'shipping.name',
        'shipping.postcode',
      ]);
    });

    await test.step('Not logged in', async () => {
      const response = await api.orders.place(address);
      expect(response).toHaveStatus(401);
      expect(response.error.code).toBe('UNAUTHORIZED');
    });

    await test.step('No order was placed and both products are still in the cart', async () => {
      const history = await ordersApi.list();
      expect(history.body.total).toBe(0);
      const cart = await shopApi.getCart(session);
      expect(cart.items).toHaveLength(2);
    });
  });

  test("API-ORDER-004 a customer cannot read another customer's order", async ({
    api,
    shopApi,
    cleanup,
    customerAccount,
    orderInCart,
  }) => {
    // The first customer places an order.
    const order = await shopApi.placeOrder(customerAccount.session, orderInCart.shipping);

    // A second customer logs in. cleanup deletes this customer after the test.
    const other = aCustomer().build();
    await shopApi.registerCustomer(other);
    const otherSession = await shopApi.logIn(other.email, other.password);
    cleanup.add('delete second customer', () => shopApi.deleteCustomer(otherSession));

    // The second customer asks for the first customer's order.
    const response = await api.as(otherSession).orders.get(order.orderNumber);

    // 404 and not 403, so nobody can find out that the order exists.
    expect(response).toHaveStatus(404);
    expect(response.error.code).toBe('NOT_FOUND');
  });
});
