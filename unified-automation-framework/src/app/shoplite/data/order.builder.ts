import type { ShippingAddress } from '../../../data/builders/shipping-address.builder';
import { TAX_RATE } from '../business-rules';
import type { Product } from '../model';

// Works out what an order SHOULD cost. The tests compare it with what the shop shows.
// All prices are in cents: 5999 means $59.99.

// One line of the order: a product and how many of it.
export class OrderLine {
  product: Product;
  quantity: number;

  constructor(product: Product, quantity: number) {
    this.product = product;
    this.quantity = quantity;
  }

  getPrice() {
    return this.product.priceCents * this.quantity;
  }
}

// A basket holds products.
export class Basket {
  lines: OrderLine[] = [];

  addProduct(product: Product, quantity: number) {
    for (const line of this.lines) {
      if (line.product.id === product.id) {
        throw new Error('This product is already in the basket');
      }
    }
    this.lines.push(new OrderLine(product, quantity));
  }

  getSubtotal() {
    if (this.lines.length === 0) {
      throw new Error('Add at least one product');
    }

    let subtotal = 0;
    for (const line of this.lines) {
      subtotal = subtotal + line.getPrice();
    }
    return subtotal;
  }
}

// INHERITANCE: an order is a basket, plus an address and tax.
// It gets lines, addProduct() and getSubtotal() from Basket.
export class Order extends Basket {
  shipping: ShippingAddress;

  constructor(shipping: ShippingAddress) {
    super(); // first create the Basket part
    this.shipping = shipping;
  }

  getTax() {
    return Math.round(this.getSubtotal() * TAX_RATE); // 8%, rounded to a whole cent
  }

  getTotal() {
    return this.getSubtotal() + this.getTax();
  }
}
