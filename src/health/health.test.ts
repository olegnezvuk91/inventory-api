import request from "supertest";
import { expect, test } from "vitest";
import { createApp } from "../app.ts";
import { useTestDatabase } from "../testing/test-database.ts";

const db = useTestDatabase();

test("GET /health responds with 200 and status ok", async () => {
  const response = await request(createApp({ db })).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});
