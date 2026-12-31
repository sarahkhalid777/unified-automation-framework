import type { Locator } from '@playwright/test';
import { SESSION_STORAGE_KEYS } from '../../app/shoplite/business-rules';
import { BasePage } from './base.page';

export class LoginPage extends BasePage {
  protected readonly path = '/login';

  readonly email: Locator = this.page.getByTestId('login-email');
  readonly password: Locator = this.page.getByTestId('login-password');
  readonly submit: Locator = this.page.getByTestId('login-submit');
  readonly error: Locator = this.page.getByTestId('login-error');
  readonly notice: Locator = this.page.getByTestId('login-notice');

  async logIn(email: string, password: string): Promise<void> {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }

  // The login token the website keeps in the browser. null means nobody is logged in.
  async savedToken(): Promise<string | null> {
    return this.page.evaluate((key) => localStorage.getItem(key), SESSION_STORAGE_KEYS.token);
  }
}
