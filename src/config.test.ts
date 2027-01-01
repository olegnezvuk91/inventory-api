import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

test("uses the defaults when no variables are set", () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: "./data/inventory.db",
    cookieSecure: true,
    trustProxyHops: 0,
  });
});

test("reads every setting from the environment", () => {
  const env = {
    PORT: "8080",
    DATABASE_PATH: "/var/lib/shop.db",
    COOKIE_SECURE: "false",
    ALLOWED_ORIGIN: "https://shop.example",
    TRUST_PROXY_HOPS: "2",
  };

  expect(loadConfig(env)).toEqual({
    port: 8080,
    databasePath: "/var/lib/shop.db",
    cookieSecure: false,
    allowedOrigin: "https://shop.example",
    trustProxyHops: 2,
  });
});

test.each(["1", "65535"])("accepts the boundary PORT %j", (port) => {
  expect(loadConfig({ PORT: port }).port).toBe(Number(port));
});

test.each(["", "abc", "3000abc", "30.5", "-1", "0", "65536"])(
  "rejects the invalid PORT %j",
  (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(
      "PORT must be an integer from 1 to 65535",
    );
  },
);

test.each(["", "   "])("rejects the empty DATABASE_PATH %j", (path) => {
  expect(() => loadConfig({ DATABASE_PATH: path })).toThrow(
    "DATABASE_PATH must not be empty",
  );
});

test("accepts COOKIE_SECURE true", () => {
  expect(loadConfig({ COOKIE_SECURE: "true" }).cookieSecure).toBe(true);
});

test.each(["", "TRUE", "0", "no", " false"])(
  "rejects the invalid COOKIE_SECURE %j",
  (value) => {
    expect(() => loadConfig({ COOKIE_SECURE: value })).toThrow(
      'COOKIE_SECURE must be "true" or "false"',
    );
  },
);

test("has no allowed origin when ALLOWED_ORIGIN is not set", () => {
  expect(loadConfig({}).allowedOrigin).toBeUndefined();
});

test.each([
  "https://shop.example",
  "https://shop.example:8443",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://[::1]:5173",
])("accepts the ALLOWED_ORIGIN %j", (origin) => {
  expect(loadConfig({ ALLOWED_ORIGIN: origin }).allowedOrigin).toBe(origin);
});

test.each([
  "",
  " ",
  "null",
  "*",
  "shop.example",
  "https://",
  "https://shop.example/",
  "https://shop.example/app",
  "https://shop.example?a=1",
  "https://shop.example#a",
  "https://admin@shop.example",
  " https://shop.example",
  "https://shop.example,https://admin.example",
  "https://shop.example https://admin.example",
  "https://shop.example,admin.example",
  "https://*.shop.example",
  "ftp://shop.example",
  // Browsers never send these forms, so they would match no request.
  "https://Shop.example",
  "https://shop.example:443",
])("rejects the invalid ALLOWED_ORIGIN %j", (origin) => {
  expect(() => loadConfig({ ALLOWED_ORIGIN: origin })).toThrow(
    "ALLOWED_ORIGIN must be one exact origin",
  );
});

test("the error for an invalid ALLOWED_ORIGIN does not repeat its value", () => {
  const value = "https://user:secret-password@host";
  let message = "";

  try {
    loadConfig({ ALLOWED_ORIGIN: value });
  } catch (error) {
    message = String(error);
  }

  expect(message).toContain("ALLOWED_ORIGIN must be one exact origin");
  expect(message).not.toContain("secret-password");
  expect(message).not.toContain(value);
});

test.each(["0", "1"])("accepts the TRUST_PROXY_HOPS %j", (hops) => {
  expect(loadConfig({ TRUST_PROXY_HOPS: hops }).trustProxyHops).toBe(
    Number(hops),
  );
});

test.each(["", " ", "-1", "1.5", "1e1", "true", "one", " 1", "9".repeat(20)])(
  "rejects the invalid TRUST_PROXY_HOPS %j",
  (value) => {
    expect(() => loadConfig({ TRUST_PROXY_HOPS: value })).toThrow(
      "TRUST_PROXY_HOPS must be a non-negative integer",
    );
  },
);
