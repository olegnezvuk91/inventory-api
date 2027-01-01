import express from "express";
import request from "supertest";
import { afterEach, expect, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { useTestDatabase } from "../testing/test-database.ts";
import { errorHandler } from "./errors.ts";

const db = useTestDatabase();

afterEach(() => {
  vi.restoreAllMocks();
});

test("an unknown path responds with a JSON 404", async () => {
  const response = await request(createApp({ db })).get("/unknown");

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Resource not found" },
  });
});

test("an unexpected error responds with a JSON 500 and is only logged", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("secret detail");
  const app = express();
  app.get("/failing", () => {
    throw failure;
  });
  app.use(errorHandler);

  const response = await request(app).get("/failing");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error" },
  });
  expect(response.text).not.toContain("secret detail");
  expect(log).toHaveBeenCalledWith(expect.any(String), failure);
});
