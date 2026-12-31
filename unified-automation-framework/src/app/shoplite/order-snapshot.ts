import type { Locator } from '@playwright/test';
import { Money } from '../../data/value-objects/money';
import type { OrderItemRow, OrderRow } from './database/shoplite-database';
import type { Order } from './model';
import type { ConfirmationPage } from '../../web/pages/confirmation.page';

// The same order as seen by the UI, the API and the database, reduced to one shape
// so the three can be compared with a single equality check.
export interface OrderSnapshot {
  orderNumber: string;
  status: string;
  lines: Array<{ name: string; quantity: number; lineTotalCents: number }>;
  totalCents: number;
  shipTo: string;
}

interface Address {
  name: string;
  address: string;
  city: string;
  postcode: string;
  country: string;
}

// Written the same way as on the confirmation page (sample-app/public/js/confirmation.js).
function addressText(to: Address): string {
  return `${to.name}, ${to.address}, ${to.city} ${to.postcode}, ${to.country}`;
}

// The website, API and database can list the products in a different order, so sort them by name.
function sortByName(lines: OrderSnapshot['lines']): OrderSnapshot['lines'] {
  return [...lines].sort((a, b) => a.name.localeCompare(b.name));
}

export function snapshotFromApi(order: Order): OrderSnapshot {
  const lines = order.items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    lineTotalCents: item.lineTotalCents,
  }));

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    lines: sortByName(lines),
    totalCents: order.totalCents,
    shipTo: addressText(order.shipping),
  };
}

export function snapshotFromDatabase(order: OrderRow, items: OrderItemRow[]): OrderSnapshot {
  const lines = items.map((item) => ({
    name: item.productName,
    quantity: item.quantity,
    lineTotalCents: item.lineTotalCents,
  }));

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    lines: sortByName(lines),
    totalCents: order.totalCents,
    shipTo: addressText({
      name: order.shippingName,
      address: order.shippingAddress,
      city: order.shippingCity,
      postcode: order.shippingPostcode,
      country: order.shippingCountry,
    }),
  };
}

export async function snapshotFromConfirmationPage(page: ConfirmationPage): Promise<OrderSnapshot> {
  await page.panel.waitFor();

  const lineTexts = await page.items.allTextContents();
  const lines = lineTexts.map(parseOrderLine);

  const total = await textOf(page.total);
  return {
    orderNumber: await textOf(page.orderNumber),
    status: await textOf(page.status),
    lines: sortByName(lines),
    totalCents: Money.parse(total).cents,
    shipTo: await textOf(page.shipping),
  };
}

// Splits "2 x City Commuter Tote - $49.98" into quantity, name and price.
function parseOrderLine(text: string) {
  const match = /^(\d+) x (.+) - (\$[\d,]+\.\d{2})$/.exec(text.trim());
  if (!match) throw new Error(`Unexpected order line on the confirmation page: "${text}"`);

  const [, quantity, name, price] = match;
  return { name: name!, quantity: Number(quantity), lineTotalCents: Money.parse(price!).cents };
}

async function textOf(element: Locator): Promise<string> {
  const text = await element.textContent();
  return text!.trim();
}
