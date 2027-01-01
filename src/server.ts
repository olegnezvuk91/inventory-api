import { createApp } from "./app.ts";
import { passwordHasher } from "./auth/password-hasher.ts";
import { loadConfig } from "./config.ts";
import { closeDatabase, openDatabase } from "./db/database.ts";

const config = loadConfig(process.env);
const db = openDatabase(config.databasePath);

const app = createApp({ db, config, passwordHasher });
const server = app.listen(config.port, (error) => {
  if (error) {
    console.error("Server failed to start:", error);
    closeDatabase(db);
    process.exitCode = 1;
    return;
  }
  console.log(`Server is listening on port ${config.port}`);
});

let isShuttingDown = false;

function shutDown(signal: NodeJS.Signals): void {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} received, shutting down`);
  // The callback runs after all in-flight requests have finished.
  server.close(() => {
    closeDatabase(db);
    console.log("Server stopped");
  });
}

process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);
