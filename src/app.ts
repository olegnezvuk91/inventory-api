import express, { type Express } from "express";
import { createAuthRouter } from "./auth/auth.routes.ts";
import { checkOrigin } from "./auth/origin-check.ts";
import type { PasswordHasher } from "./auth/password-hasher.ts";
import { requireSession } from "./auth/require-session.ts";
import type { Config } from "./config.ts";
import type { Database } from "./db/database.ts";
import { createEmployeesRouter } from "./employees/employees.routes.ts";
import { healthRouter } from "./health/health.routes.ts";
import { errorHandler, notFoundHandler } from "./http/errors.ts";
import { createMovementsRouter } from "./movements/movements.routes.ts";
import { createProductsRouter } from "./products/products.routes.ts";

export interface AppDependencies {
  db: Database;
  config: Pick<Config, "cookieSecure" | "allowedOrigin" | "trustProxyHops">;
  passwordHasher: PasswordHasher;
}

// Everything else requires a session, also HEAD and OPTIONS on these paths.
const PUBLIC_ENDPOINTS = new Set(["GET /health", "POST /auth/login"]);

export function createApp(dependencies: AppDependencies): Express {
  const app = express();
  // With 0, `req.ip` ignores X-Forwarded-For.
  app.set("trust proxy", dependencies.config.trustProxyHops);

  // Must stay first, before the session and the body are checked.
  app.use(checkOrigin(dependencies.config.allowedOrigin));
  // Must stay before every router, so that new routes are protected.
  app.use(requireSession(dependencies.db, PUBLIC_ENDPOINTS));
  app.use(healthRouter);
  app.use(createAuthRouter(dependencies));
  app.use(createEmployeesRouter(dependencies));
  app.use(createProductsRouter(dependencies));
  app.use(createMovementsRouter(dependencies));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
