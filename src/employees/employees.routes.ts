import { eq } from "drizzle-orm";
import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import type { AppDependencies } from "../app.ts";
import { recheckAdmin, requireAdmin } from "../auth/require-admin.ts";
import { getCurrentSessionToken } from "../auth/require-session.ts";
import { deleteEmployeeSessions } from "../auth/sessions.ts";
import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
import { HttpError } from "../http/errors.ts";
import { jsonBody, validateBody } from "../http/json-body.ts";
import {
  emailSchema,
  nameSchema,
  newPasswordSchema,
  roleSchema,
} from "./employee-rules.ts";
import {
  employeeColumns,
  isEmailTakenError,
  toEmployeeResponse,
  type Employee,
} from "./employee.ts";

const createEmployeeSchema = z.object(
  {
    name: nameSchema,
    email: emailSchema,
    role: roleSchema,
    password: newPasswordSchema,
  },
  "must be a JSON object",
);

const updateEmployeeSchema = z
  .strictObject(
    {
      name: nameSchema,
      email: emailSchema,
      role: roleSchema,
      isActive: z.boolean("must be true or false"),
    },
    {
      error: (issue) =>
        issue.code === "unrecognized_keys"
          ? `has unknown fields: ${issue.keys.join(", ")}`
          : "must be a JSON object",
    },
  )
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    error: "must have at least one field",
    // A body with only unknown fields is not empty.
    when: ({ issues }) => issues.length === 0,
  });

const resetPasswordSchema = z.object(
  { password: newPasswordSchema },
  "must be a JSON object",
);

type EmployeeChanges = z.output<typeof updateEmployeeSchema>;

export function createEmployeesRouter({
  db,
  passwordHasher,
}: AppDependencies): Router {
  const router = Router();
  // Must stay first, before the body and the id are checked.
  router.use("/employees", requireAdmin);

  router.post("/employees", jsonBody, async (req, res) => {
    const { password, ...details } = validateBody(
      createEmployeeSchema,
      req.body,
    );
    const passwordHash = await passwordHasher.hash(password);

    // Immediate, so that no other process can write between the check and the
    // insert.
    const employee = db.transaction(
      (tx) => {
        recheckAdmin(tx, getCurrentSessionToken(res));
        return insertEmployee(tx, { ...details, passwordHash });
      },
      { behavior: "immediate" },
    );
    res.status(201).json(toEmployeeResponse(employee));
  });

  router.get("/employees", (_req, res) => {
    const all = db
      .select(employeeColumns)
      .from(employees)
      .orderBy(employees.id)
      .all();
    res.json(all.map(toEmployeeResponse));
  });

  router.get("/employees/:id", (req, res) => {
    const employee = db
      .select(employeeColumns)
      .from(employees)
      .where(eq(employees.id, parseId(req.params.id)))
      .get();
    if (!employee) throw employeeNotFound();
    res.json(toEmployeeResponse(employee));
  });

  router.patch<{ id: string }>("/employees/:id", jsonBody, (req, res) => {
    const id = parseId(req.params.id);
    const changes = validateBody(updateEmployeeSchema, req.body);

    // Immediate, so that no other process can write between the checks and the
    // update.
    const employee = db.transaction(
      (tx) => {
        const admin = recheckAdmin(tx, getCurrentSessionToken(res));
        if (admin.id === id) checkKeepsRoleAndStatus(admin, changes);
        const updated = updateEmployee(tx, id, changes);
        if (!updated.isActive) deleteEmployeeSessions(tx, id);
        return updated;
      },
      { behavior: "immediate" },
    );
    res.json(toEmployeeResponse(employee));
  });

  router.put<{ id: string }>(
    "/employees/:id/password",
    jsonBody,
    async (req, res) => {
      const id = parseId(req.params.id);
      const { password } = validateBody(resetPasswordSchema, req.body);
      // The session and the role can change while the body arrives.
      const admin = recheckAdmin(db, getCurrentSessionToken(res));
      // Otherwise a stolen session could replace the password of its admin.
      if (admin.id === id) {
        throw cannotModifySelf("You cannot reset your own password");
      }
      const passwordHash = await passwordHasher.hash(password);

      // They can also change during hashing. Immediate, so that no other process
      // can write between the check and the update.
      db.transaction(
        (tx) => {
          recheckAdmin(tx, getCurrentSessionToken(res));
          updateEmployee(tx, id, { passwordHash });
          deleteEmployeeSessions(tx, id);
        },
        { behavior: "immediate" },
      );
      res.status(204).end();
    },
  );

  router.use("/employees", handleMalformedId);

  return router;
}

function insertEmployee(
  tx: Pick<Database, "insert">,
  values: typeof employees.$inferInsert,
): Employee {
  try {
    return tx.insert(employees).values(values).returning(employeeColumns).get();
  } catch (error) {
    throw explainWriteError(error);
  }
}

// Guarantees that at least one active admin always remains.
function checkKeepsRoleAndStatus(
  admin: Employee,
  { role = admin.role, isActive = admin.isActive }: EmployeeChanges,
): void {
  if (role !== admin.role || isActive !== admin.isActive) {
    throw cannotModifySelf("You cannot change your own role or status");
  }
}

function cannotModifySelf(message: string): HttpError {
  return new HttpError(409, "CANNOT_MODIFY_SELF", message);
}

function updateEmployee(
  tx: Pick<Database, "update">,
  id: number,
  changes: EmployeeChanges | { passwordHash: string },
): Employee {
  let employee: Employee | undefined;
  try {
    employee = tx
      .update(employees)
      .set(changes)
      .where(eq(employees.id, id))
      .returning(employeeColumns)
      .get();
  } catch (error) {
    throw explainWriteError(error);
  }
  if (!employee) throw employeeNotFound();
  return employee;
}

function explainWriteError(error: unknown): unknown {
  return isEmailTakenError(error)
    ? new HttpError(409, "EMAIL_TAKEN", "Email is already taken")
    : error;
}

function employeeNotFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Employee not found");
}

function parseId(value: string): number {
  const id = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(id)) {
    throw invalidId();
  }
  return id;
}

// Express fails to decode an id such as "%zz" before the route handler runs.
const handleMalformedId: ErrorRequestHandler = (error, _req, _res, next) => {
  next(error instanceof URIError ? invalidId() : error);
};

function invalidId(): HttpError {
  return new HttpError(
    400,
    "VALIDATION_ERROR",
    "id must be a positive integer",
  );
}
