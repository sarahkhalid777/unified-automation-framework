import type { DatabaseError } from 'pg';

// For tests that expect the database to refuse something: returns the error so the test can check its code.
export async function expectDatabaseError(query: Promise<unknown>, description: string): Promise<DatabaseError> {
  try {
    await query;
  } catch (error) {
    return error as DatabaseError;
  }
  throw new Error(`The database should have refused this: ${description}`);
}
