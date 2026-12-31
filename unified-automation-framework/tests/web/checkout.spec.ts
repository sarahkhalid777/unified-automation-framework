import { toDollars } from '@framework/app/shoplite/price';
import { OrderNumber } from '@framework/app/shoplite/value-objects/order-number';
import { expect, signedInTest as test } from '@framework/fixtures/web.fixtures';

// Before each test, the "orderInCart" fixture puts two random products in the cart (1 of the first, 2 of the second).
// It gives the test:
//   orderInCart.lines          - the products and how many of each
//   orderInCart.shipping       - a random address
//   orderInCart.getSubtotal()  - what the products should cost
//   orderInCart.getTax()       - 8% tax
//   orderInCart.getTotal()     - what the customer should pay

test.describe('Checkout', { tag: ['@web', '@checkout'] }, () => {
  test('WEB-CHK-001 checkout with valid shipping details places the order', { tag: '@smoke' }, async ({
    page,
    checkoutPage,
    confirmationPage,
    shopApi,
    customerAccount,
    orderInCart, 
  }) => {
    await test.step('The checkout page shows both products', async () => {
      await checkoutPage.open();
      await expect(checkoutPage.summaryLines).toHaveCount(orderInCart.lines.length);

      for (const line of orderInCart.lines) {
        // For example: "2 x City Commuter Tote - $49.98"
        const price = toDollars(line.getPrice());
        const text = `${line.quantity} x ${line.product.name} - ${price}`;
        await expect(checkoutPage.summaryLines.filter({ hasText: text })).toHaveCount(1);
      }
    });

    await test.step('The checkout page shows the right amounts', async () => {
      await expect(checkoutPage.subtotal).toHaveText(toDollars(orderInCart.getSubtotal()));
      await expect(checkoutPage.tax).toHaveText(toDollars(orderInCart.getTax()));
      await expect(checkoutPage.total).toHaveText(toDollars(orderInCart.getTotal()));
    });

    await test.step('Fill in the address and place the order', async () => {
      await checkoutPage.fillShipping(orderInCart.shipping);
      await checkoutPage.placeOrder();
    });

    await test.step('The confirmation page opens with a valid order number', async () => {
      await expect(page).toHaveURL(/\/confirmation\?order=/);
      const orderNumber = confirmationPage.orderNumberFromUrl();
      expect(OrderNumber.isValid(orderNumber.value)).toBe(true);
      await expect(confirmationPage.panel).toBeVisible();
    });

    await test.step('The cart is empty on the website and in the API', async () => {
      await expect(confirmationPage.header.cartCount).toHaveText('0');
      const cart = await shopApi.getCart(customerAccount.session);
      expect(cart.items).toEqual([]);
    });
  });

  test('WEB-CHK-002 order confirmation shows the placed order', async (
    { page, checkoutPage, confirmationPage, ordersPage, orderInCart },
    testInfo,
  ) => {
    const total = toDollars(orderInCart.getTotal());

    await test.step('Place the order', async () => {
      await checkoutPage.open();
      await checkoutPage.fillShipping(orderInCart.shipping);
      await checkoutPage.placeOrder();
      await expect(page).toHaveURL(/\/confirmation\?order=/);
    });

    const orderNumber = confirmationPage.orderNumberFromUrl().value;

    await test.step('The confirmation page shows the order number, status and total', async () => {
      await expect(confirmationPage.orderNumber).toHaveText(orderNumber);
      await expect(confirmationPage.status).toHaveText('PLACED');
      await expect(confirmationPage.total).toHaveText(total);
    });

    await test.step('The confirmation page shows both products', async () => {
      await expect(confirmationPage.items).toHaveCount(2);

      for (const line of orderInCart.lines) {
        const price = toDollars(line.getPrice());
        const text = `${line.quantity} x ${line.product.name} - ${price}`;
        await expect(confirmationPage.items.filter({ hasText: text })).toHaveCount(1);
      }
    });

    await test.step('The confirmation page shows the address', async () => {
      const { name, address, city, postcode, country } = orderInCart.shipping;
      const savedPostcode = postcode.toUpperCase(); // the shop saves postcodes in upper case
      await expect(confirmationPage.shipping).toHaveText(`${name}, ${address}, ${city} ${savedPostcode}, ${country}`);
    });

    // SCREENSHOT: attached to the HTML report, also when the test passes.
    await testInfo.attach('order confirmation', { body: await page.screenshot(), contentType: 'image/png' });

    await test.step('The order is in the order history', async () => {
      await ordersPage.open();
      const row = ordersPage.row(orderNumber);
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('PLACED');
      await expect(row).toContainText(total);
    });
  });

  test('WEB-CHK-003 checkout is blocked when shipping details are invalid', async ({
    page,
    checkoutPage,
    shopApi,
    customerAccount,
    orderInCart,
  }) => {
    await checkoutPage.open();
    await expect(checkoutPage.total).toHaveText(toDollars(orderInCart.getTotal()));

    // Use the same address, but with an empty name and a wrong postcode.
    await checkoutPage.fillShipping({ ...orderInCart.shipping, name: '', postcode: '!!' });
    await checkoutPage.placeOrder();

    // The page shows one general error and one error for each wrong field. The city is fine.
    await expect(checkoutPage.error).toHaveText('Request validation failed');
    await expect(checkoutPage.fieldError('name')).toHaveText('Recipient name is required');
    await expect(checkoutPage.fieldError('postcode')).toHaveText('Postcode must be 3-10 letters, digits, spaces or hyphens');
    await expect(checkoutPage.fieldError('city')).toBeEmpty();

    // The customer stays on the checkout page and can try again.
    await expect(checkoutPage.placeOrderButton).toBeEnabled();
    await expect(page).toHaveURL('/checkout');

    // No order was placed: the API still has both products in the cart.
    const cart = await shopApi.getCart(customerAccount.session);
    expect(cart.items).toHaveLength(2);
  });
});
