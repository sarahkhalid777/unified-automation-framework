# Demo Guide

How to show the POC from start to finish: API, web, then mobile. Allow about 15 minutes.

To prepare and learn the project first, read [demo-walkthrough.md](demo-walkthrough.md).

## Before the demo

Open three terminals.

**Terminal 1: the shop (leave it running)**

```bash
cd D:\Automation-poc\sample-app
npm run start:local
```

Check that http://localhost:3000 opens in a browser.

**Terminal 2: the Android emulator (leave it running)**

```bash
cd D:\Automation-poc\unified-automation-framework
npm run emulator
```

Wait until the phone's home screen is visible. Do this 5 minutes early, because the first start is slow.

**Terminal 3: the tests**

```bash
cd D:\Automation-poc\unified-automation-framework
npm run test:smoke
```

If this passes, everything is ready. Keep the computer awake and plugged in.

## Part 1: API

```bash
npm run test:api
```

Open `tests/api/products.spec.ts` and show:

- **Fixtures:** `api` and `shopApi` are given to the test by Playwright.
- **Custom matchers:** `toHaveStatus` and `toMatchSchema`.
- **Data-driven test:** `API-PRODUCT-003` is written once and runs four times.

## Part 2: Web

```bash
npm run demo:web
```

A Chromium window opens and the tests run slowly, one at a time (about one minute). To change the speed, edit `PAUSE` in `playwright.demo.config.ts`. To step through a test and see the page at each action, use Playwright's UI mode instead:

```bash
npm run demo:ui
```

| Feature | Where to show it |
|---|---|
| Page objects | `src/app/shoplite/pages/login.page.ts` |
| `beforeEach` hook and tags | `tests/web/auth.spec.ts` |
| Test steps | WEB-AUTH-004 in `tests/web/auth.spec.ts` |
| Soft assertions | WEB-PROD-003 in `tests/web/products.spec.ts` |
| Network mocking | WEB-PROD-004 in `tests/web/products.spec.ts` |
| Starting already logged in | `signedInTest` in `tests/web/cart.spec.ts` |
| Comparing the website with the API | WEB-PROD-001 in `tests/web/products.spec.ts` |
| Preparing data through the API | WEB-CART-002 in `tests/web/cart.spec.ts` |
| Custom fixture | `orderInCart` in `tests/web/checkout.spec.ts` |
| Screenshot in the report | WEB-CHK-002 in `tests/web/checkout.spec.ts` |

Then open the report, click WEB-CHK-002, and show the steps and the screenshot:

```bash
npm run report:html
```

The report shows the last Playwright run. Press Ctrl+C to close it.

To show all three browsers: `npm run test:web`.

## Part 3: Mobile

Put the emulator window where everyone can see it, then run the cart tests:

```bash
npm run demo:mobile-checkout
```

Open `tests/mobile/checkout.spec.ts` while it runs. The test logs in, adds one backpack to the cart and checks out (about one minute). For the two cart tests, use `npm run demo:mobile`. All mobile tests: `npm run test:mobile` (3 to 4 minutes).

## Part 4: One report for everything

```bash
npm run report:allure
npm run report:allure:open
```

This combines the last Playwright run with the last mobile run.

## If something goes wrong

| Problem | Fix |
|---|---|
| "Application under test is not healthy" | The shop isn't running. Start terminal 1 |
| Mobile tests cannot find a device | Wait for the phone's home screen, then run again |
| Mobile taps are very slow (about 10 seconds each) | Restart the phone: `..\.tools\android-sdk\platform-tools\adb.exe reboot`, then wait for the home screen |
| Every mobile test fails at the start | Close the emulator and run `npm run emulator` again |
| One test fails | Run only that test: `npm run test:id -- WEB-CART-002` |
