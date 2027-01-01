import { SqliteError } from "better-sqlite3";
import { z } from "zod";
import { passwordHasher } from "../auth/password-hasher.ts";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import {
  emailSchema,
  nameSchema,
  newPasswordSchema,
} from "./employee-rules.ts";

const inputSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: newPasswordSchema,
});

export type FirstAdminInput = z.input<typeof inputSchema>;

/** An expected failure. The message is safe to show: it contains no input. */
export class FirstAdminError extends Error {
  override name = "FirstAdminError";
}

/** Creates an active admin, also when other employees already exist. */
export async function createFirstAdmin(
  db: Database,
  input: FirstAdminInput,
): Promise<void> {
  const { name, email, password } = parseInput(input);
  const passwordHash = await passwordHasher.hash(password);

  try {
    db.insert(employees)
      .values({ name, email, passwordHash, role: "admin" })
      .run();
  } catch (error) {
    throw explainInsertError(error);
  }
}

function explainInsertError(error: unknown): unknown {
  if (!(error instanceof SqliteError)) return error;
  // The email is the only unique column that the command sets.
  if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
    return new FirstAdminError("email is already taken");
  }
  if (error.message === "no such table: employees") {
    return new FirstAdminError(
      "The database has no employees table. Run `npm run db:migrate` first",
    );
  }
  return error;
}

function parseInput(input: FirstAdminInput): FirstAdminInput {
  const result = inputSchema.safeParse(input);
  if (result.success) return result.data;

  throw new FirstAdminError(
    result.error.issues
      .map((issue) => `${issue.path.join(".")} ${issue.message}`)
      .join("\n"),
  );
}
