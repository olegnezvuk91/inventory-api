import express, { type Express } from "express";
import type { Database } from "./db/database.ts";
import { healthRouter } from "./health/health.routes.ts";
import { errorHandler, notFoundHandler } from "./http/errors.ts";

export interface AppDependencies {
  db: Database;
}

// The skeleton has no endpoint that uses the database yet. Feature routers will
// receive `db` from here instead of importing a global connection.
export function createApp(_dependencies: AppDependencies): Express {
  const app = express();

  app.use(healthRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
