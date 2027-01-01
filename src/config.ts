export interface Config {
  port: number;
  databasePath: string;
  /** Whether the session cookie is sent only over HTTPS. */
  cookieSecure: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    port: parsePort(env.PORT ?? "3000"),
    databasePath: parseDatabasePath(env.DATABASE_PATH ?? "./data/inventory.db"),
    cookieSecure: parseCookieSecure(env.COOKIE_SECURE ?? "true"),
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

function parseCookieSecure(value: string): boolean {
  if (value !== "true" && value !== "false") {
    throw new Error(
      `COOKIE_SECURE must be "true" or "false", received "${value}"`,
    );
  }
  return value === "true";
}
