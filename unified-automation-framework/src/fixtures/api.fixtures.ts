import { expect as baseExpect } from '@playwright/test';
import { ApiClientFactory } from '../api/api-client.factory';
import { ApiResponse } from '../api/api-response';
import { SchemaValidator } from '../api/schema-validator';
import { SHOPLITE_SCHEMAS } from '../app/shoplite/api/schemas';
import { ShopLiteEndpoints } from '../app/shoplite/api/shoplite-endpoints';
import { ShopLiteDatabase } from '../app/shoplite/database/shoplite-database';
import { pickProducts } from '../app/shoplite/catalogue';
import { Order } from '../app/shoplite/data/order.builder';
import type { AuthSession } from '../app/shoplite/model';
import { ShopLiteApi } from '../app/shoplite/shoplite-api';
import { getConfig } from '../config/framework-config';
import { CleanupRegistry } from '../core/cleanup';
import { aCustomer, type CustomerData } from '../data/builders/customer.builder';
import { aShippingAddress } from '../data/builders/shipping-address.builder';
import { closeSharedDatabase, getSharedDatabase } from '../database/shared-database';
import { createLogger } from '../logging/logger';
import { test as base } from './base.fixtures';

const log = createLogger('fixtures');
const schemas = new SchemaValidator(SHOPLITE_SCHEMAS);

export interface CustomerAccount {
  credentials: CustomerData;
  session: AuthSession;
}

export interface ApiFixtures {
  apiClientFactory: ApiClientFactory;
  /** Anonymous ShopLite endpoints returning raw responses. Use `api.as(session)` to call as a customer. */
  api: ShopLiteEndpoints;
  /** Convenience calls for arranging state; they throw on an unexpected status. */
  shopApi: ShopLiteApi;
  /** Register clean-up for data a test creates; it runs after the test even if the test fails. */
  cleanup: CleanupRegistry;
  /** A new customer for this test only, deleted afterwards. */
  customerAccount: CustomerAccount;
  /** Two random products already in that customer's cart, with the amounts the shop should charge. */
  orderInCart: Order;
}

export interface DatabaseWorkerFixtures {
  /** ShopLite repositories over the worker's shared connection pool. */
  db: ShopLiteDatabase;
}

// How a fixture works:
//   1. everything before "await use(...)" runs before the test
//   2. use(...) hands the value to the test and waits until the test is finished
//   3. everything after it runs after the test, for cleaning up
export const test = base.extend<ApiFixtures, DatabaseWorkerFixtures>({
  // Worker-scoped: the pool is opened on first use in a worker and closed when the worker ends.
  // Tests that never touch the database never connect, so they don't need DB credentials.
  db: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await use(new ShopLiteDatabase(getSharedDatabase()));
      await closeSharedDatabase();
    },
    { scope: 'worker' },
  ],

  apiClientFactory: async ({ playwright, traceId }, use, testInfo) => {
    const factory = new ApiClientFactory(playwright, getConfig().api, traceId);
    await use(factory);

    // If the test failed, add all its API requests and responses to the report.
    const exchanges = factory.recordedExchanges();
    const testFailed = testInfo.status !== testInfo.expectedStatus;
    if (testFailed && exchanges.length > 0) {
      await testInfo.attach('api-exchanges.json', { body: JSON.stringify(exchanges, null, 2), contentType: 'application/json' });
    }
    await factory.dispose();
  },

  api: async ({ apiClientFactory }, use) => {
    const client = await apiClientFactory.create();
    await use(new ShopLiteEndpoints(client));
  },

  shopApi: async ({ api }, use) => {
    await use(new ShopLiteApi(api));
  },

  // Depends on shopApi so it is torn down first, while the API connection is still open.
  cleanup: async ({ shopApi: _shopApi }, use, testInfo) => {
    const registry = new CleanupRegistry();
    await use(registry);
    const failed = await registry.runAll(log);
    if (failed.length > 0) testInfo.annotations.push({ type: 'cleanup-failed', description: failed.join('; ') });
  },

  customerAccount: async ({ shopApi, cleanup }, use) => {
    // Register a new customer, log in, and make sure the customer is deleted after the test.
    const credentials = aCustomer().build();
    const customer = await shopApi.registerCustomer(credentials);
    const session = await shopApi.logIn(credentials.email, credentials.password);
    cleanup.add(`delete customer ${customer.id}`, () => shopApi.deleteCustomer(session));
    await use({ credentials, session });
  },

  // Built on two other fixtures: Playwright creates the customer first, then this fills the cart.
  orderInCart: async ({ shopApi, customerAccount }, use) => {
    // 1. Create an order with a random address.
    const address = aShippingAddress().build();
    const order = new Order(address);

    // 2. Add two random products: 1 of the first and 2 of the second.
    const products = await pickProducts(shopApi, 2);
    order.addProduct(products[0]!, 1);
    order.addProduct(products[1]!, 2);

    // 3. Put the same products in the customer's cart in the shop.
    for (const line of order.lines) {
      await shopApi.addToCart(customerAccount.session, line.product.id, line.quantity);
    }

    // 4. Give the order to the test.
    await use(order);
  },
});

// CUSTOM MATCHERS: our own expect(...) checks. Each returns "pass" (true or false) and the message shown on failure.
export const expect = baseExpect.extend({
  // expect(response).toHaveStatus(200)
  toHaveStatus(response: ApiResponse, expected: number) {
    const title = this.utils.matcherHint('toHaveStatus', undefined, undefined, { isNot: this.isNot });
    const not = this.isNot ? 'not ' : ''; // for expect(response).not.toHaveStatus(500)

    return {
      name: 'toHaveStatus',
      pass: response.status === expected,
      expected,
      actual: response.status,
      message: () =>
        [
          title,
          '',
          `Expected status: ${not}${expected}`,
          `Received: ${response.toString()}`,
          `Body: ${JSON.stringify(response.body, null, 2)}`,
        ].join('\n'),
    };
  },

  // expect(response).toMatchSchema(Schema.product). Also accepts a plain body instead of a response.
  toMatchSchema(received: unknown, schemaId: string) {
    const body: unknown = received instanceof ApiResponse ? received.body : received;
    const result = schemas.validate(schemaId, body);

    return {
      name: 'toMatchSchema',
      pass: result.valid,
      message: () => {
        if (this.isNot) return `Expected body not to match ${schemaId}`;
        const problems = result.errors.join('\n  ');
        return `Body does not match ${schemaId}:\n  ${problems}\n\nBody: ${JSON.stringify(body, null, 2)}`;
      },
    };
  },
});
