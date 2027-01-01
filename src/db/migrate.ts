import { loadConfig } from "../config.ts";
import { closeDatabase, openDatabase } from "./database.ts";
import { applyMigrations } from "./migrations.ts";

const { databasePath } = loadConfig(process.env);
const db = openDatabase(databasePath);

try {
  applyMigrations(db);
  console.log(`Migrations applied to ${databasePath}`);
} finally {
  closeDatabase(db);
}
