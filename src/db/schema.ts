import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const employees = sqliteTable("employees", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  // Always stored in lower case, so the constraint ignores the letter case.
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "staff"] }).notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const products = sqliteTable("products", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  // Always stored in upper case, so the constraint ignores the letter case.
  sku: text("sku").notNull().unique(),
  unit: text("unit", { enum: ["pcs", "kg", "l", "m"] }).notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const movements = sqliteTable(
  "movements",
  {
    id: integer("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    type: text("type", { enum: ["receipt", "write_off"] }).notNull(),
    // Always positive. The type gives the direction.
    quantityThousandths: integer("quantity_thousandths").notNull(),
    note: text("note"),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("movements_product_id_index").on(table.productId)],
);

export const sessions = sqliteTable("sessions", {
  // The SHA-256 hash of the token in hex. The token itself is never stored.
  tokenHash: text("token_hash").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employees.id),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});
