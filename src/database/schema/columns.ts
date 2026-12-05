import { customType } from "drizzle-orm/pg-core";

/**
 * PostgreSQL case-insensitive text. Requires `CREATE EXTENSION citext`.
 * Used for email-style identifiers as required by the schema.
 */
export const citext = customType<{ data: string; driverData: string }>({
  dataType() {
    return "citext";
  },
});
