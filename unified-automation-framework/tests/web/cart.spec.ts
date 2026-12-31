import { pickProduct, pickProducts } from '@framework/app/shoplite/catalogue';
import { toDollars } from '@framework/app/shoplite/price';
import { expect, signedInTest as test } from '@framework/fixtures/web.fixtures';

// signedInTest is our own version of Playwright's "test": the browser opens with a new customer
// already logged in, so these tests can skip the login page.
//
// pickProduct gets a random product from the API. Its price is used to work out the expected totals.

test.describe('Shopping cart', { tag: ['@web', '@cart'] }, () => {
  test('WEB-CART-001 add a product to the cart from its detail page', { tag: '@smoke' }, async ({
    productPage,
    cartPage,
    shopApi,
    customerAccount,
  }) => {
    const product = await pickProduct(shopApi);
    const unitPrice = toDollars(product.priceCents);
    const totalPrice = toDollars(product.priceCents * 2);

    await test.step('Open the product and add 2 to the cart', async () => {
      await productPage.openProduct(product.id);
      await productPage.addToCart(2);
      await expect(productPage.message).toHaveText('Added 2 to cart.');

      // The small number next to the cart link in the header.
      await expect(productPage.header.cartCount).toHaveText('2');
    });

    await test.step('The cart page shows the product with the correct prices', async () => {
      await cartPage.open();
      const row = cartPage.row(product.name);

      await expect(cartPage.rows).toHaveCount(1);
      await expect(row.quantity).toHaveValue('2');
      await expect(row.unitPrice).toHaveText(unitPrice);
      await expect(row.lineTotal).toHaveText(totalPrice);
      await expect(cartPage.subtotal).toHaveText(totalPrice);
    });

    await test.step('The API returns the same cart', async () => {
      const cart = await shopApi.getCart(customerAccount.session);
      expect(cart.items).toHaveLength(1);
      expect(cart.items[0]).toMatchObject({ productId: product.id, quantity: 2 });
    });
  });

  test('WEB-CART-002 update the quantity of a cart item', async ({ cartPage, shopApi, customerAccount }) => {
    // Put 1 product in the cart through the API. This is faster than clicking through the website.
    const product = await pickProduct(shopApi);
    await shopApi.addToCart(customerAccount.session, product.id, 1);

    // Open the cart and change the quantity from 1 to 3.
    await cartPage.open();
    const row = cartPage.row(product.name);
    await expect(row.quantity).toHaveValue('1');
    await row.changeQuantity(3);

    // The quantity and the prices are updated.
    const totalPrice = toDollars(product.priceCents * 3);
    await expect(cartPage.message).toHaveText(`Updated ${product.name}.`);
    await expect(row.quantity).toHaveValue('3');
    await expect(row.lineTotal).toHaveText(totalPrice);
    await expect(cartPage.subtotal).toHaveText(totalPrice);
    await expect(cartPage.header.cartCount).toHaveText('3');
  });

  test('WEB-CART-003 remove products until the cart is empty', async ({ cartPage, shopApi, customerAccount }) => {
    // Put two different products in the cart through the API.
    // The "!" tells TypeScript that the product is always there.
    const products = await pickProducts(shopApi, 2);
    const first = products[0]!;
    const second = products[1]!;
    await shopApi.addToCart(customerAccount.session, first.id, 1);
    await shopApi.addToCart(customerAccount.session, second.id, 1);

    await cartPage.open();
    await expect(cartPage.rows).toHaveCount(2);

    await test.step('Remove the first product: only the second is left', async () => {
      await cartPage.row(first.name).remove();
      await expect(cartPage.message).toHaveText(`Removed ${first.name}.`);
      await expect(cartPage.rows).toHaveCount(1);
      await expect(cartPage.row(second.name).root).toBeVisible();
      await expect(cartPage.subtotal).toHaveText(toDollars(second.priceCents));
      await expect(cartPage.header.cartCount).toHaveText('1');
    });

    await test.step('Remove the second product: the cart is empty', async () => {
      await cartPage.row(second.name).remove();
      await expect(cartPage.emptyState).toBeVisible();
      await expect(cartPage.rows).toHaveCount(0);
      await expect(cartPage.header.cartCount).toHaveText('0');
    });
  });
});
