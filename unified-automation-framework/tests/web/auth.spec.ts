import { MESSAGES } from '@framework/app/shoplite/business-rules';
import { uniqueEmail, validPassword } from '@framework/data/builders/customer.builder';
import { expect, signedInTest, test } from '@framework/fixtures/web.fixtures';

// The names in the curly brackets of each test are FIXTURES. Playwright creates them before the test:
//   page            - a new, clean browser tab
//   loginPage       - page object with the fields and buttons of the login page
//   customerAccount - a new customer created through the API, deleted again after the test

test.describe('Authentication', { tag: ['@web', '@auth'] }, () => {
  // HOOK: every test in this group starts on the login page.
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.open();
  });

  // TAG: "npm run test:smoke" runs only the tests tagged @smoke.
  test('WEB-AUTH-001 registered customer logs in with valid credentials', { tag: '@smoke' }, async ({
    page,
    loginPage,
    customerAccount,
  }) => {
    const { email, password, firstName } = customerAccount.credentials;

    // STEP: each step is shown by name in the HTML report.
    await test.step('Log in with the correct email and password', async () => {
      await loginPage.logIn(email, password);
    });

    await test.step('The home page opens and greets the customer by first name', async () => {
      await expect(page).toHaveURL('/');
      await expect(loginPage.header.greeting).toHaveText(`Hi, ${firstName}`);
      await expect(loginPage.header.logoutButton).toBeVisible();
      await expect(loginPage.header.loginLink).toBeHidden();
    });
  });

  test('WEB-AUTH-002 login is rejected for a wrong password', async ({ page, loginPage, customerAccount }) => {
    const { email, password } = customerAccount.credentials;

    // Correct email, but the password has one extra letter.
    await loginPage.logIn(email, `${password}x`);

    // An error is shown and the customer stays on the login page.
    await expect(loginPage.error).toHaveText(MESSAGES.invalidCredentials);
    await expect(page).toHaveURL('/login');
    await expect(loginPage.header.greeting).toBeHidden();

    // The browser has not saved a login token.
    expect(await loginPage.savedToken()).toBeNull();
  });

  test('WEB-AUTH-003 login is rejected for an unregistered email', async ({ page, loginPage }) => {
    // Nobody has registered with this email.
    await loginPage.logIn(uniqueEmail('unregistered'), validPassword());

    // Same message as for a wrong password, so nobody can find out which emails are registered.
    await expect(loginPage.error).toHaveText(MESSAGES.invalidCredentials);
    await expect(page).toHaveURL('/login');
    expect(await loginPage.savedToken()).toBeNull();
  });
});

// signedInTest opens the browser with a new customer already logged in.
signedInTest.describe('Logout', { tag: ['@web', '@auth'] }, () => {
  signedInTest('WEB-AUTH-004 logged-in customer logs out and loses access to the cart', async ({
    page,
    productsPage,
    loginPage,
    customerAccount,
  }) => {
    await test.step('The customer is logged in', async () => {
      await productsPage.open();
      await expect(productsPage.header.greeting).toHaveText(`Hi, ${customerAccount.credentials.firstName}`);
    });

    await test.step('Log out', async () => {
      await productsPage.header.logOut();
      await expect(page).toHaveURL(/\/login\?loggedOut/);
      await expect(loginPage.notice).toHaveText(MESSAGES.loggedOut);
      await expect(loginPage.header.loginLink).toBeVisible();
      expect(await loginPage.savedToken()).toBeNull();
    });

    await test.step('The cart now sends the customer to the login page', async () => {
      await page.goto('/cart');
      // The address remembers the cart page. "/" can be written as "%2F" in a web address.
      await expect(page).toHaveURL(/\/login\?returnTo=(\/|%2F)cart$/);
    });
  });
});
