import { eq } from "drizzle-orm";
import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import type { AppDependencies } from "../app.ts";
import { recheckAdmin, requireAdmin } from "../auth/require-admin.ts";
import { getCurrentSessionToken } from "../auth/require-session.ts";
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
    if (!employee) {
      throw new HttpError(404, "NOT_FOUND", "Employee not found");
    }
    res.json(toEmployeeResponse(employee));
  });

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
    if (isEmailTakenError(error)) {
      throw new HttpError(409, "EMAIL_TAKEN", "Email is already taken");
    }
    throw error;
  }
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
