import request from "supertest";
import { expect, test } from "vitest";
import { createTestApp } from "../testing/test-app.ts";

test("GET /health responds with 200 and status ok", async () => {
  const response = await request(createTestApp().app).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});
