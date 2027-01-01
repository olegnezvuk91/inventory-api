export interface Config {
  port: number;
  databasePath: string;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    port: parsePort(env.PORT ?? "3000"),
    databasePath: parseDatabasePath(env.DATABASE_PATH ?? "./data/inventory.db"),
  };
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(
      `PORT must be an integer from 1 to 65535, received "${value}"`,
    );
  }
  return port;
}

function parseDatabasePath(value: string): string {
  if (value.trim() === "") {
    throw new Error("DATABASE_PATH must not be empty");
  }
  return value;
}
