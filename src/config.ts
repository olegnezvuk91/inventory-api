export interface Config {
  port: number;
  databasePath: string;
  /** Whether the session cookie is sent only over HTTPS. */
  cookieSecure: boolean;
  /** The only origin that browser clients may use. */
  allowedOrigin?: string | undefined;
  /** How many own proxies are in front of the application. */
  trustProxyHops: number;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    port: parsePort(env.PORT ?? "3000"),
    databasePath: parseDatabasePath(env.DATABASE_PATH ?? "./data/inventory.db"),
    cookieSecure: parseCookieSecure(env.COOKIE_SECURE ?? "true"),
    allowedOrigin: parseAllowedOrigin(env.ALLOWED_ORIGIN),
    trustProxyHops: parseTrustProxyHops(env.TRUST_PROXY_HOPS ?? "0"),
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

function parseAllowedOrigin(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;

  // The pattern rejects "*" and ",", which `URL` accepts in a host. The
  // comparison rejects everything that a browser would write differently.
  if (
    !/^https?:\/\/[a-z0-9.:[\]_-]+$/.test(value) ||
    URL.parse(value)?.origin !== value
  ) {
    throw new Error(
      // The value may contain a password, so the message must not repeat it.
      `ALLOWED_ORIGIN must be one exact origin in lower case without a path or default port, for example "https://shop.example"`,
    );
  }
  return value;
}

function parseTrustProxyHops(value: string): number {
  const hops = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(hops)) {
    throw new Error(
      `TRUST_PROXY_HOPS must be a non-negative integer, received "${value}"`,
    );
  }
  return hops;
}
