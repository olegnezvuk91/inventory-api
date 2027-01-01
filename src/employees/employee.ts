import { SqliteError } from "better-sqlite3";
import { employees } from "../db/schema.ts";

/** An employee without the password hash. */
export type Employee = Omit<typeof employees.$inferSelect, "passwordHash">;

/** The columns of `Employee`, for a select that must not read the hash. */
export const employeeColumns = {
  id: employees.id,
  name: employees.name,
  email: employees.email,
  role: employees.role,
  isActive: employees.isActive,
  createdAt: employees.createdAt,
};

/** Whether a write to `employees` failed because the email is taken. */
export function isEmailTakenError(error: unknown): boolean {
  // The email is the only unique column that a write sets.
  return (
    error instanceof SqliteError && error.code === "SQLITE_CONSTRAINT_UNIQUE"
  );
}

/** Lists every field on purpose: a new column must not appear in responses. */
export function toEmployeeResponse(employee: Employee) {
  return {
    id: employee.id,
    name: employee.name,
    email: employee.email,
    role: employee.role,
    isActive: employee.isActive,
    createdAt: employee.createdAt.toISOString(),
  };
}
