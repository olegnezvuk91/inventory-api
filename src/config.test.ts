import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

test("uses the defaults when no variables are set", () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: "./data/inventory.db",
  });
});

test("reads the port and the database path from the environment", () => {
  const env = { PORT: "8080", DATABASE_PATH: "/var/lib/shop.db" };

  expect(loadConfig(env)).toEqual({
    port: 8080,
    databasePath: "/var/lib/shop.db",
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
