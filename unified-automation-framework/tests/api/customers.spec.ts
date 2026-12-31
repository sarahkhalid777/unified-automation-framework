import type { ApiResponse } from '@framework/api/api-response';
import { Schema } from '@framework/app/shoplite/api/schemas';
import { aCustomer, uniqueEmail } from '@framework/data/builders/customer.builder';
import { expect, test } from '@framework/fixtures/api.fixtures';

// aCustomer().build() makes a customer with a random name, a unique email and a valid password.
// The customerAccount fixture goes further: that customer is already registered and logged in.

// Checks a request that must fail: status code and error code.
function expectError(response: ApiResponse, status: number, code: string) {
  expect(response).toHaveStatus(status);
  expect(response.error.code).toBe(code);
}

test.describe('Customers API', { tag: ['@api', '@customers'] }, () => {
  test('API-CUSTOMER-001 create a customer', { tag: '@smoke' }, async ({ api, shopApi, cleanup }) => {
    // The email is sent in upper case on purpose.
    const data = aCustomer().withEmail(uniqueEmail().toUpperCase()).withPhone('+1 555 010 0199').build();

    // After the test, log in as this customer and delete it.
    cleanup.add('delete registered customer', async () => {
      const session = await shopApi.logIn(data.email, data.password);
      await shopApi.deleteCustomer(session);
    });

    // POST /customers
    const response = await api.customers.register(data);
    const customer = response.body;

    await test.step('The customer is created with the data we sent', () => {
      expect(response).toHaveStatus(201);
      expect(response).toMatchSchema(Schema.customer);
      expect(customer).toMatchObject({
        email: data.email.toLowerCase(), // saved in lower case
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
      });
      expect(customer.createdAt).toBe(customer.updatedAt);
      expect(response.header('location')).toBe(`/api/customers/${customer.id}`);
    });

    await test.step('The new customer can log in', async () => {
      const login = await api.auth.login({ email: data.email, password: data.password });
      expect(login).toHaveStatus(200);
      expect(login).toMatchSchema(Schema.authSession);
      expect(login.body.customer.id).toBe(customer.id);
    });
  });

  test('API-CUSTOMER-002 retrieve the logged-in customer', async ({ api, customerAccount }) => {
    const { session } = customerAccount;

    // GET /customers/{id}
    const byId = await api.as(session).customers.get(session.customer.id);
    expect(byId).toHaveStatus(200);
    expect(byId).toMatchSchema(Schema.customer);
    expect(byId.body).toEqual(session.customer);

    // GET /auth/me returns the same customer.
    const me = await api.as(session).auth.me();
    expect(me).toHaveStatus(200);
    expect(me.body).toEqual(byId.body);
  });

  test('API-CUSTOMER-003 update a customer with PUT and PATCH', async ({ api, customerAccount }) => {
    const { customer } = customerAccount.session;
    const customersApi = api.as(customerAccount.session).customers;
    const phone = '+44 20 7946 0000';

    await test.step('PUT replaces the whole profile', async () => {
      const response = await customersApi.replace(customer.id, { firstName: 'Grace', lastName: 'Hopper', phone });
      expect(response).toHaveStatus(200);
      expect(response).toMatchSchema(Schema.customer);
      expect(response.body).toMatchObject({ firstName: 'Grace', lastName: 'Hopper', phone, email: customer.email });

      // The "last updated" time is later than before.
      const before = Date.parse(customer.updatedAt);
      const after = Date.parse(response.body.updatedAt);
      expect(after).toBeGreaterThan(before);
    });

    await test.step('PATCH changes only the last name', async () => {
      const response = await customersApi.update(customer.id, { lastName: 'Hopper-Murray' });
      expect(response).toHaveStatus(200);
      expect(response.body).toMatchObject({ firstName: 'Grace', lastName: 'Hopper-Murray', phone });
    });

    await test.step('PUT without a phone removes the phone', async () => {
      const response = await customersApi.replace(customer.id, { firstName: 'Grace', lastName: 'Hopper' });
      expect(response).toHaveStatus(200);
      expect(response.body.phone).toBeNull();
    });

    await test.step('The email cannot be changed', async () => {
      const response = await customersApi.update(customer.id, { email: uniqueEmail() });
      expectError(response, 400, 'VALIDATION_ERROR');

      const saved = await customersApi.get(customer.id);
      expect(saved.body.email).toBe(customer.email);
    });
  });

  // DATA-DRIVEN TEST: the loop creates one test for each row.
  // Each row changes a valid customer to an invalid one. undefined means the field is not sent.
  const nothing = { firstName: undefined, lastName: undefined, email: undefined, password: undefined };
  const invalidCustomers = [
    { name: 'missing first name', change: { firstName: undefined }, wrongFields: ['firstName'] },
    { name: 'malformed email', change: { email: 'not-an-email' }, wrongFields: ['email'] },
    { name: 'password without a digit', change: { password: 'onlyletters' }, wrongFields: ['password'] },
    { name: 'password shorter than 8 characters', change: { password: 'ab1' }, wrongFields: ['password'] },
    { name: 'invalid phone number', change: { phone: 'call me' }, wrongFields: ['phone'] },
    { name: 'empty body', change: nothing, wrongFields: ['email', 'firstName', 'lastName', 'password'] },
  ];

  for (const { name, change, wrongFields } of invalidCustomers) {
    test(`API-CUSTOMER-004 registration is rejected: ${name}`, async ({ api }) => {
      const response = await api.customers.register({ ...aCustomer().build(), ...change });

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(response).toMatchSchema(Schema.error);

      // The error names exactly the wrong fields. Sorted, because their order does not matter.
      const reportedFields = response.error.details?.map((detail) => detail.field).sort();
      expect(reportedFields).toEqual(wrongFields);
    });
  }

  test('API-CUSTOMER-005 registration is rejected for an email that is already registered', async ({ api, customerAccount }) => {
    // Same email as an existing customer, only in upper case.
    const existingEmail = customerAccount.credentials.email.toUpperCase();
    const response = await api.customers.register(aCustomer().withEmail(existingEmail).build());

    expectError(response, 409, 'EMAIL_ALREADY_REGISTERED');
    expect(response).toMatchSchema(Schema.error);
  });

  test('API-CUSTOMER-006 customer records are protected', async ({ api, shopApi, cleanup, customerAccount }) => {
    const { session } = customerAccount;
    const ownId = session.customer.id;

    // Create a second customer. cleanup deletes this customer after the test.
    const other = aCustomer().build();
    const otherCustomer = await shopApi.registerCustomer(other);
    cleanup.add('delete second customer', async () => {
      const otherSession = await shopApi.logIn(other.email, other.password);
      await shopApi.deleteCustomer(otherSession);
    });

    await test.step('Without a token', async () => {
      const response = await api.customers.get(ownId);
      expectError(response, 401, 'UNAUTHORIZED');
    });

    await test.step('With a fake token (one extra letter)', async () => {
      const response = await api.as(`${session.token}x`).customers.get(ownId);
      expectError(response, 401, 'UNAUTHORIZED');
    });

    await test.step("Reading another customer's record", async () => {
      const response = await api.as(session).customers.get(otherCustomer.id);
      expectError(response, 403, 'FORBIDDEN');
    });

    await test.step("Deleting another customer's record", async () => {
      const response = await api.as(session).customers.delete(otherCustomer.id);
      expectError(response, 403, 'FORBIDDEN');
    });
  });

  test('API-CUSTOMER-007 delete a customer', async ({ api, customerAccount }) => {
    const { credentials, session } = customerAccount;

    // DELETE /customers/{id} returns 204, which means "done, nothing to send back".
    const deleted = await api.as(session).customers.delete(session.customer.id);
    expect(deleted).toHaveStatus(204);
    expect(deleted.body).toBeUndefined();

    // The customer no longer exists.
    const lookup = await api.as(session).customers.get(session.customer.id);
    expect(lookup).toHaveStatus(404);

    // The customer can no longer log in.
    const login = await api.auth.login({ email: credentials.email, password: credentials.password });
    expect(login).toHaveStatus(401);
  });
});
