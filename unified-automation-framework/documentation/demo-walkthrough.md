# Demo Preparation

Use this to learn the project before the demo. Open it in VS Code and press `Ctrl+Shift+V` to see it nicely formatted. The file links then open the real files.

On the demo day, follow the short script in [demo-guide.md](demo-guide.md).

**Contents**

1. [The project in one minute](#1-the-project-in-one-minute)
2. [Folder tour](#2-folder-tour)
3. [The layers](#3-the-layers)
4. [Page Object Model](#4-page-object-model)
5. [Fixtures](#5-fixtures)
6. [Other patterns](#6-other-patterns)
7. [The tests](#7-the-tests)
8. [Running tests in the terminal](#8-running-tests-in-the-terminal)
9. [Stop and debug](#9-stop-and-debug)
10. [Reports](#10-reports)
11. [Changing and adding things](#11-changing-and-adding-things)
12. [Questions and answers](#12-questions-and-answers)
13. [Practice checklist](#13-practice-checklist)

---

## 1. The project in one minute

> "This is one automation project, in TypeScript, that tests a shop's website, API and database, and also an Android app."

| App we test | What it is |
|---|---|
| **ShopLite** | A small sample shop on this computer: website, API and database |
| **My Demo App** | A sample Android shopping app from Sauce Labs |

They are two separate apps. The Android app is not connected to ShopLite.

| Tool | Job |
|---|---|
| Playwright | Web and API tests |
| WebdriverIO + Appium | Android tests |
| PostgreSQL (`pg`) | Reading the shop's database |
| Faker | Random names, emails and addresses |
| Allure | One report for everything |
| GitHub Actions | Set up to run the tests on GitHub |

---

## 2. Folder tour

### The top level

```
Automation-poc/
  sample-app/                    the shop we test
  unified-automation-framework/  our tests
  .github/workflows/             runs the tests on GitHub
```

### Inside `unified-automation-framework`

```
tests/            WHAT we check
src/              HOW we do it (helpers used by the tests)
documentation/    guides and the test plan
scripts/          small helper scripts
reports/          created when tests run
```

**Say:** "Tests are in `tests`. Everything they reuse is in `src`."

### `tests/`

| Folder | What it checks | Needs a browser? |
|---|---|---|
| `tests/web` | The website | Yes |
| `tests/api` | The server directly | No |
| `tests/database` | That data is saved correctly | No |
| `tests/integration` | Website, API and database agree | Yes |
| `tests/mobile` | The Android app | No, an emulator |
| `tests/framework` | Our own helper code | No |
| `tests/setup` | Runs first: is the shop on? Is the data ready? | No |
| `tests/demo` | The login demo (`npm run demo:login`) | Yes |

### `src/`

| Folder | What is inside |
|---|---|
| `src/web/pages` | The page objects: one class for each page of our website |
| `src/app/shoplite` | The rest of our shop: API addresses, database queries, business rules |
| `src/app/mydemoapp` | Everything about the Android app: its screens |
| `src/fixtures` | Prepares things for the tests and cleans up |
| `src/api` | Sends requests to any API |
| `src/database` | Connects to PostgreSQL |
| `src/mobile` | Taps, types and scrolls on Android |
| `src/browser` | Collects browser errors for the report |
| `src/data` | Creates test data |
| `src/config` | Reads the settings from `.env` |
| `src/logging`, `src/reporting` | Logs and reports |
| `src/core` | Small helpers: cleanup, waiting, errors |

**Say:** "`src/web` and `src/app` know our apps. The other folders are general, so they could be used for another project."

### Important single files

| File | Purpose |
|---|---|
| [package.json](../package.json) | All the `npm run ...` shortcuts |
| [playwright.config.ts](../playwright.config.ts) | Browsers, folders, timeouts and reports |
| [wdio.conf.ts](../wdio.conf.ts) | The same for mobile |
| `.env` (in the main `Automation-poc` folder) | All settings for the shop and the tests, in one place. It is not in Git because it holds passwords |
| [.env.example](../../.env.example) | An example of `.env` without passwords |

---

## 3. The layers

Each layer uses only the one below it:

```
1. Tests            tests/web/checkout.spec.ts
        |
2. Fixtures         src/fixtures/              prepare and clean up
        |
3. App helpers      src/web/pages/             page objects
                    src/app/shoplite/          shopApi, database queries
        |
4. General tools    src/api, src/database, src/mobile
        |
5. The app          website, API, database, Android app
```

**Why?** If a button changes, we fix one page file. The tests stay the same.

**Follow one example, "create a customer":**

1. The test asks for the `customerAccount` fixture.
2. The fixture calls `shopApi.registerCustomer(...)` in [shoplite-api.ts](../src/app/shoplite/shoplite-api.ts).
3. That calls `customers.register(...)` in [shoplite-endpoints.ts](../src/app/shoplite/api/shoplite-endpoints.ts).
4. That calls `client.post(...)` in [api-client.ts](../src/api/api-client.ts), which sends the request.

**`shopApi` or `api`?**

- `shopApi` **prepares data**. It gives back the result and stops if something is wrong.
- `api` **tests the API**. It gives back the full response, so we can check the status, also for errors.

---

## 4. Page Object Model

**One class for each page of the website.** The class knows where the buttons and boxes are. The test only says what to do.

Open [login.page.ts](../src/web/pages/login.page.ts):

```ts
export class LoginPage extends BasePage {
  protected readonly path = '/login';                                   // the address

  readonly email = this.page.getByTestId('login-email');                // where things are
  readonly password = this.page.getByTestId('login-password');

  async logIn(email: string, password: string) {                        // what you can do
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }
}
```

| Part | Meaning |
|---|---|
| `extends BasePage` | Inheritance. Every page gets `open()` and the header from [base.page.ts](../src/web/pages/base.page.ts) |
| `getByTestId('login-email')` | Finds the element with `data-testid="login-email"` in the HTML |
| `logIn(...)` | One action made of small steps |

**All our pages**, in `src/web/pages`:

| File | Page |
|---|---|
| [login.page.ts](../src/web/pages/login.page.ts) | Login |
| [products.page.ts](../src/web/pages/products.page.ts) | Product list and search |
| [product-detail.page.ts](../src/web/pages/product-detail.page.ts) | One product |
| [cart.page.ts](../src/web/pages/cart.page.ts) | Cart |
| [checkout.page.ts](../src/web/pages/checkout.page.ts) | Checkout |
| [confirmation.page.ts](../src/web/pages/confirmation.page.ts) | Order placed |
| [orders.page.ts](../src/web/pages/orders.page.ts) | Order history |
| [site-header.ts](../src/web/pages/site-header.ts) | The top bar, shared by all pages |

**Mobile uses the same idea**, with one class for each screen, in `src/app/mydemoapp/screens`. Start with [login.screen.ts](../src/app/mydemoapp/screens/login.screen.ts).

**Rule we follow:** pages contain places and actions. The checks (`expect`) are in the tests.

---

## 5. Fixtures

**A fixture prepares something before a test and cleans it up after the test.** A test gets it by writing its name in the brackets:

```ts
test('my test', async ({ checkoutPage, orderInCart }) => { ... });
```

### What a fixture looks like

```ts
customerAccount: async ({ shopApi, cleanup }, use) => {
  // before the test: create a customer and log in
  await use({ credentials, session });   // the test runs here
  // after the test: the cleanup fixture deletes the customer
}
```

### The three fixture files

Each file adds to the one before it:

```
base.fixtures.ts   ->   api.fixtures.ts   ->   web.fixtures.ts
```

| File | Adds | Used by |
|---|---|---|
| [base.fixtures.ts](../src/fixtures/base.fixtures.ts) | Test ID and labels for the reports | Everything below |
| [api.fixtures.ts](../src/fixtures/api.fixtures.ts) | API, database and customer fixtures | API and database tests |
| [web.fixtures.ts](../src/fixtures/web.fixtures.ts) | Page objects and `signedInTest` | Web and integration tests |

### The fixtures you will be asked about

| Fixture | Gives the test |
|---|---|
| `page` | A clean browser tab. Built into Playwright |
| `loginPage`, `cartPage`, ... | The page objects |
| `api` | Sends requests and returns the full response |
| `shopApi` | Shortcuts that prepare data |
| `db` | Reads the database |
| `customerAccount` | A new, logged-in customer, deleted after the test |
| `orderInCart` | Two random products in that customer's cart |
| `cleanup` | A to-do list of things to delete after the test |

### `test` and `signedInTest`

- `test` starts with nobody logged in.
- `signedInTest` starts with a new customer already logged in, so the login form is skipped.

In the cart and checkout files, `signedInTest as test` only gives it a shorter name.

### Why we use them

1. Setup code is written once.
2. Tests are short.
3. Cleanup runs even when a test fails.
4. Every test has its own customer, so tests can run at the same time.

---

## 6. Other patterns

You don't need to show all of these. Know the first three.

| Pattern | Simple meaning | File |
|---|---|---|
| **Inheritance** | `Order` is a `Basket` plus an address and tax | [order.builder.ts](../src/app/shoplite/data/order.builder.ts) |
| **Builder** | Creates test data: `aCustomer().withPhone('...').build()` | [customer.builder.ts](../src/data/builders/customer.builder.ts) |
| **Dependency injection** | Tests are given what they need. This is what fixtures do | [api.fixtures.ts](../src/fixtures/api.fixtures.ts) |
| **Flow** | Joins several pages into one action, such as "check out" | [shopper.flow.ts](../src/app/shoplite/flows/shopper.flow.ts) |
| **Factory** | One place that creates API clients | [api-client.factory.ts](../src/api/api-client.factory.ts) |
| **Strategy** | Different settings for this computer and for GitHub | [environment-strategies.ts](../src/config/environment-strategies.ts) |
| **Singleton** | One shared database connection for each worker | [shared-database.ts](../src/database/shared-database.ts) |
| **Value object** | `Money` works in whole cents, so there are no rounding mistakes | [money.ts](../src/data/value-objects/money.ts) |

More detail: [design-patterns.md](framework-guide/design-patterns.md).

---

## 7. The tests

### Web: `tests/web`

| File | What it checks | Good to show |
|---|---|---|
| [auth.spec.ts](../tests/web/auth.spec.ts) | Login and logout | `beforeEach`, tags, steps |
| [products.spec.ts](../tests/web/products.spec.ts) | Search and product details, compared with the API | Soft assertions, a mocked API |
| [cart.spec.ts](../tests/web/cart.spec.ts) | Add, change and remove products | Data prepared through the API |
| [checkout.spec.ts](../tests/web/checkout.spec.ts) | Placing an order, and wrong details | `orderInCart`, a screenshot in the report |

### API: `tests/api`

Products, customers, cart and orders. The tests check the status code (`toHaveStatus`), the shape of the response (`toMatchSchema`) and the data. Start with [products.spec.ts](../tests/api/products.spec.ts).

`API-PRODUCT-003` is **data-driven**: it is written once and runs with four wrong IDs.

### Database: `tests/database`

Do something through the API, then read the database and compare. Show DB-CUSTOMER-001 in [customers.db.spec.ts](../tests/database/customers.db.spec.ts). It also checks that the password is scrambled.

### Integration: `tests/integration`

The biggest test is INT-E2E-001 in [purchase-journey.spec.ts](../tests/integration/purchase-journey.spec.ts). It creates a customer through the API, buys on the website, then checks that the website, API and database show the same order.

### Mobile: `tests/mobile`

Login, catalogue and cart. Start with [cart.spec.ts](../tests/mobile/cart.spec.ts). The app is reset before every test.

### How many tests?

| Group | Tests |
|---|---|
| Web | 42 (14 tests in 3 browsers) |
| API | 25 |
| Database | 11 |
| Integration | 5 |
| Framework | 27 |
| Setup | 2 |
| **Playwright total** | **112** |
| **Mobile** | **9** |

---

## 8. Running tests in the terminal

Open a terminal with **Terminal > New Terminal**. Always go to this folder first:

```
cd D:\Automation-poc\unified-automation-framework
```

The shop must be running in another terminal:

```
cd D:\Automation-poc\sample-app
npm run start:local
```

### Run a group

| Command | Runs |
|---|---|
| `npm run test:smoke` | The most important tests, without mobile |
| `npm run test:api` | API |
| `npm run test:chromium` | Web in Chromium, without a window |
| `npm run demo:web` | Web in Chromium, with a window, slowly |
| `npm run test:web` | Web in all three browsers |
| `npm run test:database` | Database |
| `npm run test:integration` | Integration |
| `npm test` | All Playwright tests |
| `npm run demo:mobile-checkout` | One mobile test: log in, add a product, check out |
| `npm run test:mobile` | All mobile tests. Start `npm run emulator` first |

### Run only one test

| I want | Command |
|---|---|
| One test by its ID | `npm run test:id -- API-PRODUCT-002` |
| One web test in one browser | `npm run test:id -- WEB-AUTH-001 --project=chromium` |
| The same, and see the browser | `npm run test:id -- WEB-AUTH-001 --project=chromium --headed` |
| One file | `npx playwright test tests/web/auth.spec.ts --project=chromium` |
| One test by line number | `npx playwright test tests/web/auth.spec.ts:17 --project=chromium` |
| Only the tests that failed last time | `npx playwright test --last-failed` |
| One mobile file | `npx wdio run wdio.conf.ts --spec tests/mobile/login.spec.ts` |
| One mobile test | `npx wdio run wdio.conf.ts --spec tests/mobile/cart.spec.ts --mochaOpts.grep MOB-CART-001` |

One test shows **3 passed**, because the two setup checks run first.

A web test without `--project=chromium` runs in all three browsers.

**Important:** never run two Playwright commands at the same time. They share the `reports` folder, and one deletes the other's files, so a good test can fail.

Press `Ctrl+C` to stop a run.

---

## 9. Stop and debug

If someone says "stop there and show me", use one of these. Practise the first one.

### Way 1: go step by step (the easiest)

```
npm run test:id -- WEB-AUTH-001 --project=chromium --debug
```

Two windows open: the browser and the **Playwright Inspector**.

| Button | Does |
|---|---|
| Step over | Runs the next line and stops again |
| Resume | Runs to the end |

The setup checks run first. If the Inspector stops in one of them, click Resume.

### Way 2: stop at one exact line

Add this line in the test where you want to stop:

```ts
await page.pause();
```

Then run it with a window:

```
npm run test:id -- WEB-AUTH-001 --project=chromium --headed
```

The browser stays open at that line. Click **Resume** to continue. **Remove the line afterwards.**

### Way 3: UI mode, to go back and forward

```
npm run demo:ui
```

Choose a test on the left and click the play button. Then click any step to see what the page looked like at that moment. If the list is empty, check the project filter at the top.

### Way 4: a breakpoint in VS Code, to see the values

1. Click to the left of a line number. A red dot appears.
2. Press `Ctrl+Shift+P` and choose **Debug: JavaScript Debug Terminal**.
3. In that terminal, run:
   ```
   npx playwright test tests/web/auth.spec.ts:17 --project=chromium --headed --timeout=0
   ```
4. The test stops at the red dot. Hold the mouse over a name, such as `email`, to see its value.
5. Press `F10` for the next line, or `F5` to continue.

### Way 5: print a value

```ts
console.log('Email:', email);
```

### When a test fails

1. Read the red message. `Expected` is what we wanted, `Received` is what we got.
2. Run `npm run report:html` and click the failed test.
3. Look at the screenshot and video, or open the **trace**, a recording of every step.

---

## 10. Reports

| Command | Shows |
|---|---|
| `npm run report:html` | The last Playwright run |
| `npm run report:allure`, then `npm run report:allure:open` | The last Playwright run and the last mobile run together |

Press `Ctrl+C` in the terminal to close a report.

---

## 11. Changing and adding things

This is how the project is maintained.

| What changed | Where to fix it |
|---|---|
| A button or box on the website | Its file in `src/web/pages` |
| A screen in the Android app | Its file in `src/app/mydemoapp/screens` |
| An API address | [shoplite-endpoints.ts](../src/app/shoplite/api/shoplite-endpoints.ts) |
| The fields in an API response | The JSON files in `src/app/shoplite/api/schemas` |
| A database table | [shoplite-database.ts](../src/app/shoplite/database/shoplite-database.ts) |
| The tax rate or a message | [business-rules.ts](../src/app/shoplite/business-rules.ts) |
| A web address or a timeout | `.env` |

### Add a page

1. Create the class in `src/web/pages`, with `extends BasePage`.
2. Add it to [web.fixtures.ts](../src/fixtures/web.fixtures.ts) in two places: the `WebFixtures` list and next to `loginPage`.
3. Use its name in a test.

### Add a test

1. Write it in the right `tests` folder, with a new ID such as `WEB-CART-004`.
2. Describe it in [test-cases.md](test-plan/test-cases.md).
3. Run `npm run verify`. It checks the types, the code style and the test IDs.

---

## 12. Questions and answers

| Question | Answer |
|---|---|
| Why Playwright? | Web and API in one tool, three browsers, and it waits for the page by itself |
| Why not Playwright for mobile? | It does not test native Android apps, so we use Appium |
| Are the products hardcoded? | In web and API tests, no. They are picked at random from the API. The mobile tests use fixed products from the demo app |
| Where do customers come from? | Each test creates its own and deletes it |
| Can tests run at the same time? | Yes, except mobile, because there is one emulator |
| Where are the passwords? | In `.env`, which is not in Git. Customer passwords are random |
| What if a test fails? | The report has a screenshot, a video, a trace and the logs |
| Do you use `sleep`? | No fixed waiting in the web tests. Playwright waits until things are ready |
| Does it run on GitHub? | It is set up in `.github/workflows/tests.yml`. Check the Actions tab before the demo |
| Does it test iPhone? | Not yet, only Android |

If you don't know: "Good question, I'll check and get back to you."

---

## 13. Practice checklist

- [ ] Explain the project in one minute without reading
- [ ] Open `tests` and `src` and explain the difference
- [ ] Open `login.page.ts` and explain Page Object Model
- [ ] Open `api.fixtures.ts` and explain `customerAccount`
- [ ] Explain `checkout.spec.ts` step by step
- [ ] Run one test by its ID
- [ ] Stop a test with `--debug` and go step by step
- [ ] Open the report and find the screenshot in WEB-CHK-002
- [ ] Run the mobile demo with the emulator
- [ ] Do the whole demo once with a timer
