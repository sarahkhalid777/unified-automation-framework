// The API sends prices in cents (5999), the website shows dollars ($59.99).
export function toDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
