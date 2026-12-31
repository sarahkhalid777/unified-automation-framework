import { Schema } from '@framework/app/shoplite/api/schemas';
import { pickProduct } from '@framework/app/shoplite/catalogue';
import type { Product } from '@framework/app/shoplite/model';
import { expect, test } from '@framework/fixtures/api.fixtures';

// Fixtures used by the API tests:
//   api     - sends requests and returns the full response (status, headers and body)
//   shopApi - shortcuts that prepare test data
//
// CUSTOM MATCHERS, written for this framework:
//   toHaveStatus(200)              - checks the HTTP status code
//   toMatchSchema(Schema.product)  - checks that the body has the right fields and types

// The IDs of the products in a fixed order, so two lists can be compared.
const sortedIds = (products: Product[]) => products.map((product) => product.id).sort();

test.describe('Products API', { tag: ['@api', '@catalogue'] }, () => {
  test('API-PRODUCT-001 list, search and filter products', { tag: '@smoke' }, async ({ api }) => {
    // GET /products returns the whole catalogue.
    const all = await api.products.list();
    const catalogue = all.body.items;
    const first = catalogue[0]!;

    await test.step('The catalogue is complete and has no duplicates', () => {
      expect(all).toHaveStatus(200);
      expect(all).toMatchSchema(Schema.productList);
      expect(catalogue.length).toBeGreaterThan(0);
      expect(all.body.total).toBe(catalogue.length);
      const uniqueIds = new Set(sortedIds(catalogue));
      expect(uniqueIds.size).toBe(catalogue.length);
    });

    await test.step('Search looks in name, description and SKU, and ignores upper and lower case', async () => {
      const word = first.name.split(' ')[0]!;

      // Expected result: search the full catalogue ourselves.
      const expected = catalogue.filter((product) => {
        const text = `${product.name}\n${product.description}\n${product.sku}`.toLowerCase();
        return text.includes(word.toLowerCase());
      });

      // The API must find the same products.
      const response = await api.products.list({ search: word.toUpperCase() });
      expect(response).toHaveStatus(200);
      expect(sortedIds(response.body.items)).toEqual(sortedIds(expected));
      expect(response.body.total).toBe(expected.length);
    });

    await test.step('The category filter returns only that category', async () => {
      const category = catalogue[catalogue.length - 1]!.category;
      const expected = catalogue.filter((product) => product.category === category);

      const response = await api.products.list({ category });
      expect(response).toHaveStatus(200);
      expect(sortedIds(response.body.items)).toEqual(sortedIds(expected));
    });

    await test.step('A search with no matches returns an empty list, not an error', async () => {
      const response = await api.products.list({ search: 'zz-no-such-product-zz' });
      expect(response).toHaveStatus(200);
      expect(response.body).toEqual({ items: [], total: 0 });
    });
  });

  test('API-PRODUCT-002 retrieve a product by id', async ({ api, shopApi }) => {
    // Pick a random product from the list (0 = it may be out of stock).
    const listed = await pickProduct(shopApi, 0);

    // GET /products/{id}
    const response = await api.products.get(listed.id);
    expect(response).toHaveStatus(200);
    expect(response).toMatchSchema(Schema.product);

    // Every field is the same as in the list. The stock may differ, because other tests place orders.
    expect(response.body).toEqual({ ...listed, stock: expect.any(Number) });
  });

  // DATA-DRIVEN TEST: the loop creates one test for each row.
  const invalidIds = [
    { id: 'abc', status: 400, code: 'VALIDATION_ERROR' },
    { id: '0', status: 400, code: 'VALIDATION_ERROR' },
    { id: '-5', status: 400, code: 'VALIDATION_ERROR' },
    { id: '999999999', status: 404, code: 'NOT_FOUND' },
  ];

  for (const { id, status, code } of invalidIds) {
    test(`API-PRODUCT-003 product lookup is rejected for id "${id}"`, async ({ api }) => {
      const response = await api.products.get(id);

      expect(response).toHaveStatus(status);
      expect(response).toMatchSchema(Schema.error);
      expect(response.error.code).toBe(code);
    });
  }
});
