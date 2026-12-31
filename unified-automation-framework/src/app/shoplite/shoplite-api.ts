import { bodyOf } from '../../api/api-response';
import type { CustomerData } from '../../data/builders/customer.builder';
import type { ShippingAddress } from '../../data/builders/shipping-address.builder';
import type { ShopLiteEndpoints } from './api/shoplite-endpoints';
import type { ProductId } from './ids';
import type { AuthSession, Cart, Customer, Order, Product, ProductList } from './model';

// Shortcuts that prepare data for a test through the API, because the API is faster than the website.
//
// Every function does the same two things:
//   1. send the request
//   2. check the status code with bodyOf() and return the response body
//
// "session" is the logged-in customer. It holds the token the API asks for.
export class ShopLiteApi {
  constructor(private readonly endpoints: ShopLiteEndpoints) {}

  // ---- Customers ----

  async registerCustomer(customer: CustomerData): Promise<Customer> {
    const response = await this.endpoints.customers.register(customer);
    return bodyOf(response, 201);
  }

  async logIn(email: string, password: string): Promise<AuthSession> {
    const response = await this.endpoints.auth.login({ email, password });
    return bodyOf(response, 200);
  }

  // Also deletes the customer's carts and orders. 404 is fine: the customer is already gone.
  async deleteCustomer(session: AuthSession): Promise<void> {
    const response = await this.endpoints.as(session).customers.delete(session.customer.id);
    bodyOf(response, 204, 404);
  }

  // ---- Products ----

  async listProducts(search?: string): Promise<ProductList> {
    const response = await this.endpoints.products.list({ search });
    return bodyOf(response, 200);
  }

  async getProduct(id: ProductId): Promise<Product> {
    const response = await this.endpoints.products.get(id);
    return bodyOf(response, 200);
  }

  // ---- Cart ----

  async getCart(session: AuthSession): Promise<Cart> {
    const response = await this.endpoints.as(session).cart.get();
    return bodyOf(response, 200);
  }

  async addToCart(session: AuthSession, productId: ProductId, quantity: number): Promise<Cart> {
    const response = await this.endpoints.as(session).cart.addItem({ productId, quantity });
    return bodyOf(response, 201);
  }

  // ---- Orders ----

  async placeOrder(session: AuthSession, shipping: ShippingAddress): Promise<Order> {
    const response = await this.endpoints.as(session).orders.place(shipping);
    return bodyOf(response, 201);
  }
}
