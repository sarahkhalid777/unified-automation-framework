import { expect, test } from '@framework/fixtures/web.fixtures';

// FOR DEMOS ONLY. Run it with: npm run demo:login
// It shows which customer was created, logs in slowly, and keeps the browser open.

test('Show the customer and log in', async ({ page, loginPage, customerAccount, api }) => {
  // 1. The fixture has already created this customer through the API. Print the email and password.
  const { email, password, firstName } = customerAccount.credentials;
  console.log('\n--- CUSTOMER CREATED FOR THIS TEST ---');
  console.log('Email:     ', email);
  console.log('Password:  ', password);
  console.log('First name:', firstName);

  // 2. Ask the API for the same customer. The API never returns the password.
  const response = await api.as(customerAccount.session).auth.me();
  console.log('\n--- WHAT THE API SAYS ---');
  console.log(response.body);

  // 3. Log in on the website with that email and password.
  await loginPage.open();
  await loginPage.logIn(email, password);

  // 4. The API and the website must show the same customer.
  expect(response.body.email).toBe(email);
  expect(response.body.firstName).toBe(firstName);
  await expect(loginPage.header.greeting).toHaveText(`Hi, ${response.body.firstName}`);
  console.log('\nThe website and the API show the same customer.');

  // 5. Keep the browser open. Click "Resume" in the small Playwright window to finish.
  console.log('The browser stays open. Click Resume in the Playwright Inspector window to finish.\n');
  await page.pause();
});
