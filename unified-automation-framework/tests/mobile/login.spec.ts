import { expect } from '@wdio/globals';
import { DEMO_USERS, MESSAGES } from '../../src/app/mydemoapp/data/demo-users';
import { MyDemoApp } from '../../src/app/mydemoapp/my-demo-app';
import { getMobileConfig } from '../../src/mobile/mobile-config';

// "app" holds the screens of the Android app: catalog, product, cart, login and nav (the menu and cart icon).
describe('Login', () => {
  let app: MyDemoApp;

  // Runs once: connect to the app on the emulator.
  before(() => {
    app = new MyDemoApp(browser, getMobileConfig());
  });

  // Runs before every test: restart the app with no data, then open the login screen.
  beforeEach(async () => {
    await app.freshStart();
    await app.nav.openLogin();
  });

  it('MOB-AUTH-001 a valid user logs in and returns to the catalogue @smoke', async () => {
    const { username, password } = DEMO_USERS.standard;
    await app.login.logIn(username, password);

    // The app goes back to the product list and the user is logged in.
    await app.catalog.waitUntilShown();
    expect(await app.nav.isLoggedIn()).toBe(true);
  });

  it('MOB-AUTH-002 login without a username is rejected', async () => {
    // Leave the username empty.
    await app.login.logIn('', DEMO_USERS.standard.password);

    // An error is shown and the login screen stays open.
    expect(await app.login.usernameErrorText()).toBe(MESSAGES.usernameRequired);
    expect(await app.login.isShown()).toBe(true);
  });

  it('MOB-AUTH-003 a locked-out user cannot log in', async () => {
    const { username, password } = DEMO_USERS.lockedOut;
    await app.login.logIn(username, password);

    // An error is shown, the login screen stays open and the user is not logged in.
    expect(await app.login.passwordErrorText()).toBe(MESSAGES.lockedOut);
    expect(await app.login.isShown()).toBe(true);
    expect(await app.nav.isLoggedIn()).toBe(false);
  });
});
