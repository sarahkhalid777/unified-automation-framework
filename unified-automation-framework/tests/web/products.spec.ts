import { faker } from '@faker-js/faker';
import { pickProduct } from '@framework/app/shoplite/catalogue';
import { toDollars } from '@framework/app/shoplite/price';
import { expect, test } from '@framework/fixtures/web.fixtures';

// These tests compare the WEBSITE with the API: shopApi gets the expected data, the page must show the same.

test.describe('Product catalogue', { tag: ['@web', '@catalogue'] }, () => {
  test('WEB-PROD-001 search returns the matching products', { tag: '@smoke' }, async ({ page, productsPage, shopApi }) => {
    // Pick a random product from the API (0 = it may be out of stock). Example: "City Commuter Tote".
    const product = await pickProduct(shopApi, 0);

    // Search for the first word of its name: "City".
    // Written in lower case ("city") to check that the search ignores capital letters.
    const words = product.name.split(' ');
    const term = words[0]!.toLowerCase();

    // Run the same search in the API. This is the expected result.
    const expected = await shopApi.listProducts(term);
    const expectedNames = expected.items.map((item) => item.name);

    // The page says "1 result" but "2 results".
    const resultWord = expected.total === 1 ? 'result' : 'results';

    // Search on the website.
    await productsPage.open();
    await productsPage.search(term);

    // The website shows the same number of products and the same names as the API.
    await expect(productsPage.resultSummary).toHaveText(`${expected.total} ${resultWord} for "${term}"`);
    await expect(productsPage.productNames).toHaveText(expectedNames);
    await expect(productsPage.productCard(product.name)).toBeVisible();

    // The search word is also in the address bar.
    await expect(page).toHaveURL(`/?search=${term}`);
  });

  test('WEB-PROD-002 search with no matches shows an empty result', async ({ productsPage }) => {
    // Random letters at the end, so no product can ever match.
    const term = `no-such-product-${faker.string.alphanumeric(8)}`;

    await productsPage.open();
    await productsPage.search(term);

    // The page says "0 results" and lists no products.
    await expect(productsPage.resultSummary).toHaveText(`0 results for "${term}"`);
    await expect(productsPage.productCards).toHaveCount(0);
  });

  test('WEB-PROD-003 product details match the catalogue data', async ({ page, productsPage, productPage, shopApi }) => {
    // Pick a random product from the API (0 = it may be out of stock). Its data is the expected result.
    const product = await pickProduct(shopApi, 0);
    const price = toDollars(product.priceCents);

    await test.step('The product list shows the same price as the API', async () => {
      await productsPage.open();
      await expect(productsPage.productCard(product.name).getByTestId('product-price')).toHaveText(price);
    });

    await test.step('The product page shows the same details as the API', async () => {
      await productsPage.openProduct(product.name);
      await expect(page).toHaveURL(`/product?id=${product.id}`);

      // SOFT ASSERTIONS: if one of these fails, the test still checks the others and reports every failure.
      await expect.soft(productPage.name).toHaveText(product.name);
      await expect.soft(productPage.sku).toHaveText(product.sku);
      await expect.soft(productPage.category).toHaveText(product.category);
      await expect.soft(productPage.description).toHaveText(product.description);
      await expect.soft(productPage.price).toHaveText(price);
      await expect.soft(page).toHaveTitle(`${product.name} | ShopLite`);
    });

    await test.step('The stock matches the API', async () => {
      await expect(productPage.stock).toHaveText(/^\d+$/);
      const shownStock = Number(await productPage.stock.textContent());

      // Other tests can buy this product at the same time, so the stock can go down during the test.
      // The number shown must be between the stock now and the stock at the start.
      const productNow = await shopApi.getProduct(product.id);
      expect(shownStock).toBeLessThanOrEqual(product.stock);
      expect(shownStock).toBeGreaterThanOrEqual(productNow.stock);
    });
  });

  test('WEB-PROD-004 the page shows the products the API returns (mocked)', async ({ page, productsPage }) => {
    // NETWORK MOCKING: Playwright answers the products request itself, the real API is not called.
    // This lets us test the website with any data we like.
    await page.route('**/api/products', async (route) => {
      const fakeProduct = { id: 1, sku: 'FAKE-001', name: 'Fake Demo Product', category: 'Demo', priceCents: 1000 };
      await route.fulfill({ json: { items: [fakeProduct], total: 1 } });
    });

    await productsPage.open();

    // The page shows only our fake product.
    await expect(productsPage.productCards).toHaveCount(1);
    await expect(productsPage.productCard('Fake Demo Product')).toContainText('$10.00');
  });
});
