import { expect } from '@wdio/globals';
import { DEMO_ADDRESS, DEMO_CARD, DEMO_USERS, PRODUCTS } from '../../src/app/mydemoapp/data/demo-users';
import { MyDemoApp } from '../../src/app/mydemoapp/my-demo-app';
import { getMobileConfig } from '../../src/mobile/mobile-config';
import { mobileStep } from '../../src/mobile/mobile-step';

describe('Checkout', () => {
  let app: MyDemoApp;

  // Runs once: connect to the app on the emulator, then start it with no data.
  before(async () => {
    app = new MyDemoApp(browser, getMobileConfig());
    await app.freshStart();
  });

  it('MOB-CHK-001 a customer logs in, adds a product and checks out', async () => {
    // Each step appears in the Allure report with a picture of the phone.
    await mobileStep('Log in', async () => {
      const { username, password } = DEMO_USERS.standard;
      await app.nav.openLogin();
      await app.login.logIn(username, password);
      await app.catalog.waitUntilShown();
    });

    await mobileStep('Add one backpack to the cart', async () => {
      await app.catalog.openProduct(PRODUCTS.backpack);
      await app.product.addToCart(1);
      await app.nav.waitForCartCount(1); // the cart icon must show 1
    });

    await mobileStep('Open the cart and go to checkout', async () => {
      await app.nav.openCart();
      await app.cart.proceedToCheckout();
    });

    await mobileStep('Enter the address', async () => {
      await app.checkout.fillAddress(DEMO_ADDRESS);
    });

    await mobileStep('Enter the card details', async () => {
      await app.checkout.fillPayment(DEMO_CARD);
    });

    await mobileStep('Place the order', async () => {
      await app.checkout.placeOrder();
      // The app confirms the order.
      expect(await app.checkout.completeText()).toBe('Checkout Complete');
    });
  });
});
