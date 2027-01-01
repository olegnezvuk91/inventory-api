import express from "express";
import request from "supertest";
import { afterEach, expect, test, vi } from "vitest";
import { createTestAppWithAdmin, logIn } from "../testing/test-app.ts";
import { errorHandler } from "./errors.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

test("an unknown path with a session responds with a JSON 404", async () => {
  const { app } = await createTestAppWithAdmin();

  const response = await request(app)
    .get("/unknown")
    .set("Cookie", await logIn(app));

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
