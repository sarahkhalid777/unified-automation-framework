import Ajv, { type AnySchema, type ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';

export interface SchemaResult {
  valid: boolean;
  errors: string[];
}

// Compiling a schema is the expensive part, so one validator per worker caches compiled schemas.
// Schemas with an $id are registered once and can $ref each other.
export class SchemaValidator {
  private readonly ajv = new Ajv({ allErrors: true, strict: true });

  constructor(schemas: readonly AnySchema[] = []) {
    addFormats(this.ajv);
    for (const schema of schemas) this.ajv.addSchema(schema);
  }

  /** `schema` is either the $id of a registered schema or a schema itself. */
  validate(schema: AnySchema | string, data: unknown): SchemaResult {
    const check = typeof schema === 'string' ? this.ajv.getSchema(schema) : this.compile(schema);
    if (!check) throw new Error(`Unknown schema "${JSON.stringify(schema)}"`);

    if (check(data)) return { valid: true, errors: [] };

    const errors = check.errors ?? [];
    return { valid: false, errors: errors.map(describeError) };
  }

  private compile(schema: AnySchema) {
    // Already compiled earlier? Then use that one.
    if (typeof schema === 'object' && typeof schema.$id === 'string') {
      const existing = this.ajv.getSchema(schema.$id);
      if (existing) return existing;
    }
    return this.ajv.compile(schema);
  }
}

// For example: "/items/0 must have required property 'sku'".
function describeError(error: ErrorObject): string {
  const where = error.instancePath || '(root)';
  const problem = error.message ?? error.keyword;
  if (error.keyword === 'additionalProperties') {
    return `${where} ${problem} "${String(error.params.additionalProperty)}"`;
  }
  return `${where} ${problem}`;
}
