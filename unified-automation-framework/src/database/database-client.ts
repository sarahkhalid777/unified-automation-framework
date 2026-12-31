import { Pool, types, type PoolClient, type QueryResultRow } from 'pg';
import type { DatabaseConfig } from '../config/framework-config';
import { createLogger, type Logger } from '../logging/logger';

type Queryable = Pick<Pool, 'query'> | PoolClient;

// The database driver returns BIGINT columns (all our IDs) as text, because they can be too big for a
// JavaScript number. Test IDs are small, so turn them into numbers that compare directly with the API's.
// A value that really is too big gives an error instead of a wrong number.
const BIGINT_TYPE = 20;

type TextParser = (value: string) => unknown;

function parseBigInt(value: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError(`BIGINT ${value} is too large for a JavaScript number`);
  return number;
}

function getTypeParser(typeId: number): TextParser {
  if (typeId === BIGINT_TYPE) return parseBigInt;
  return types.getTypeParser(typeId, 'text') as TextParser;
}

const typeParsers = { getTypeParser: getTypeParser as typeof types.getTypeParser };

/**
 * Parameterised SQL over a node-postgres pool. Values always go in `params`
 * ($1, $2, ...), never into the SQL string, so test data can't break or inject SQL.
 */
export class DatabaseClient {
  private constructor(
    private readonly connection: Queryable,
    private readonly pool: Pool | undefined,
    private readonly log: Logger,
  ) {}

  static connect(config: DatabaseConfig, log: Logger = createLogger('db')): DatabaseClient {
    const pool = new Pool({
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
      password: config.password,
      ssl: config.ssl ? { rejectUnauthorized: true } : false,
      max: config.maxConnections,
      types: typeParsers,
    });
    pool.on('error', (error) => log.error('Idle database connection failed', { error }));
    return new DatabaseClient(pool, pool, log);
  }

  async query<T extends QueryResultRow>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    const result = await this.run<T>(sql, params);
    return result.rows;
  }

  /** Exactly one row, or an error saying how many there were. */
  async one<T extends QueryResultRow>(sql: string, params: readonly unknown[] = []): Promise<T> {
    const rows = await this.query<T>(sql, params);
    if (rows.length !== 1) throw new Error(`Expected exactly one row, got ${rows.length}: ${firstLine(sql)}`);
    return rows[0]!;
  }

  async maybeOne<T extends QueryResultRow>(sql: string, params: readonly unknown[] = []): Promise<T | undefined> {
    const rows = await this.query<T>(sql, params);
    if (rows.length > 1) throw new Error(`Expected at most one row, got ${rows.length}: ${firstLine(sql)}`);
    return rows[0];
  }

  /** For INSERT/UPDATE/DELETE: returns the number of affected rows. */
  async execute(sql: string, params: readonly unknown[] = []): Promise<number> {
    const result = await this.run(sql, params);
    return result.rowCount ?? 0;
  }

  /** All or nothing: saves everything "work" did, or nothing at all if it throws an error. */
  async transaction<R>(work: (tx: DatabaseClient) => Promise<R>): Promise<R> {
    const connection = await this.beginTransaction();
    try {
      const result = await work(this.clientFor(connection));
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  }

  /** Always undoes what "work" did. For trying out constraints without leaving data behind. */
  async withRollback<R>(work: (tx: DatabaseClient) => Promise<R>): Promise<R> {
    const connection = await this.beginTransaction();
    try {
      return await work(this.clientFor(connection));
    } finally {
      try {
        await connection.query('ROLLBACK');
      } finally {
        connection.release();
      }
    }
  }

  async close(): Promise<void> {
    await this.pool?.end();
  }

  // A transaction needs one connection of its own, taken from the pool.
  private async beginTransaction(): Promise<PoolClient> {
    if (!this.pool) throw new Error('Nested transactions are not supported; use the transaction client you were given');
    const connection = await this.pool.connect();
    try {
      await connection.query('BEGIN');
      return connection;
    } catch (error) {
      connection.release();
      throw error;
    }
  }

  // The same functions (query, one, execute...), but on this one connection.
  private clientFor(connection: PoolClient): DatabaseClient {
    return new DatabaseClient(connection, undefined, this.log);
  }

  private async run<T extends QueryResultRow>(sql: string, params: readonly unknown[]) {
    const started = Date.now();
    try {
      const result = await this.connection.query<T>(sql, [...params]);
      this.log.debug(firstLine(sql), { rows: result.rowCount, durationMs: Date.now() - started });
      return result;
    } catch (error) {
      // Parameters are not logged: they can hold personal data.
      this.log.debug(`FAILED ${firstLine(sql)}`, { durationMs: Date.now() - started, error });
      throw error;
    }
  }
}

// The first line of the SQL, short enough for a log message.
function firstLine(sql: string): string {
  const line = sql.trim().split('\n')[0]!;
  return line.replace(/\s+/g, ' ').slice(0, 120);
}
