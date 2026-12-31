import type { MobileActions } from '../../../mobile/mobile-actions';
import { by } from '../../../mobile/locators';

/** The checkout: address, then payment, then review, then "Checkout Complete". */
export class CheckoutScreen {
  // Address
  private readonly fullName;
  private readonly address;
  private readonly city;
  private readonly zipCode;
  private readonly country;
  private readonly toPaymentButton;
  // Payment
  private readonly cardName;
  private readonly cardNumber;
  private readonly expirationDate;
  private readonly securityCode;
  private readonly reviewOrderButton;
  // Review and confirmation
  private readonly placeOrderButton;
  private readonly completeTitle;

  constructor(
    private readonly ui: MobileActions,
    appPackage: string,
  ) {
    this.fullName = by.resourceId(appPackage, 'fullNameET');
    this.address = by.resourceId(appPackage, 'address1ET');
    this.city = by.resourceId(appPackage, 'cityET');
    this.zipCode = by.resourceId(appPackage, 'zipET');
    this.country = by.resourceId(appPackage, 'countryET');
    this.toPaymentButton = by.accessibilityId('Saves user info for checkout');

    this.cardName = by.resourceId(appPackage, 'nameET');
    this.cardNumber = by.resourceId(appPackage, 'cardNumberET');
    this.expirationDate = by.resourceId(appPackage, 'expirationDateET');
    this.securityCode = by.resourceId(appPackage, 'securityCodeET');
    this.reviewOrderButton = by.accessibilityId('Saves payment info and launches screen to review checkout data');

    this.placeOrderButton = by.accessibilityId('Completes the process of checkout');
    this.completeTitle = by.resourceId(appPackage, 'completeTV');
  }

  /** Types the delivery address and goes to the payment screen. */
  async fillAddress(address: { fullName: string; street: string; city: string; zipCode: string; country: string }): Promise<void> {
    await this.ui.type(this.fullName, address.fullName);
    await this.ui.type(this.address, address.street);
    await this.ui.type(this.city, address.city);
    await this.ui.type(this.zipCode, address.zipCode);
    await this.ui.type(this.country, address.country);
    await this.ui.hideKeyboard();
    await this.ui.tap(this.toPaymentButton);
  }

  /** Types the card details and goes to the review screen. */
  async fillPayment(card: { name: string; number: string; expirationDate: string; securityCode: string }): Promise<void> {
    await this.ui.type(this.cardName, card.name);
    await this.ui.type(this.cardNumber, card.number, { sensitive: true });
    await this.ui.type(this.expirationDate, card.expirationDate);
    await this.ui.type(this.securityCode, card.securityCode, { sensitive: true });
    await this.ui.hideKeyboard();
    await this.ui.tap(this.reviewOrderButton);
  }

  async placeOrder(): Promise<void> {
    await this.ui.tap(this.placeOrderButton);
  }

  /** The title on the last screen: "Checkout Complete". */
  async completeText(): Promise<string> {
    return this.ui.textOf(this.completeTitle);
  }
}
