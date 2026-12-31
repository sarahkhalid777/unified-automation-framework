import { faker } from '@faker-js/faker';
import { TEST_PRODUCT_SKU_PREFIX } from '../../data/builders/product.builder';
import type { Product } from './model';
import type { ShopLiteApi } from './shoplite-api';

// Tests use random products from the API instead of fixed names, so they still work when the catalogue changes.

// Returns ONE random product.
// Example: const product = await pickProduct(shopApi);
export async function pickProduct(api: ShopLiteApi, minStock = 10): Promise<Product> {
  const products = await pickProducts(api, 1, minStock);
  return products[0]!; // "!" tells TypeScript that the product is always there
}

// Returns SEVERAL different random products. Each has at least "minStock" pieces in stock (10 if not given).
// Example: const products = await pickProducts(shopApi, 2);
export async function pickProducts(api: ShopLiteApi, count: number, minStock = 10): Promise<Product[]> {
  // 1. Get all products from the API.
  const catalogue = await api.listProducts();

  // 2. Keep only the products we can use.
  const available = catalogue.items.filter((product) => {
    const hasStock = product.stock >= minStock;
    const madeByAnotherTest = product.sku.startsWith(TEST_PRODUCT_SKU_PREFIX); // can disappear at any time
    return hasStock && !madeByAnotherTest;
  });

  // 3. Stop with a clear message if there are not enough.
  if (available.length < count) {
    throw new Error(
      `Need ${count} product(s) with at least ${minStock} in stock, but found ${available.length}. Run "npm run db:seed" in sample-app.`,
    );
  }

  // 4. Choose randomly.
  return faker.helpers.arrayElements(available, count);
}
