import type { Express } from "express";
import { once } from "node:events";
import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
} from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";
import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import {
  adminInput,
  createTestAppWithAdmin,
  getMe,
  logIn,
  updateEmployee,
} from "../testing/test-app.ts";
import { createFirstAdmin } from "./first-admin.ts";

const FIRST_ADMIN_ID = 1;
const SECOND_ADMIN_ID = 2;

/**
 * Sends the headers of an update and holds back its body. Resolves when the
 * request has passed authentication. `sendBody` finishes the request.
 */
async function startUpdate(app: Express, cookie: string, id: number) {
  const received = Promise.withResolvers<IncomingMessage>();
  const server = createServer((req, res) => {
    app(req, res);
    received.resolve(req);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });

  const { port } = server.address() as AddressInfo;
  const held = httpRequest({
    host: "127.0.0.1",
    port,
    method: "PATCH",
    path: `/employees/${id}`,
    headers: { Cookie: cookie, "Content-Type": "application/json" },
  });
  const response = Promise.withResolvers<{ status?: number; body: unknown }>();
  held.on("error", response.reject);
  held.on("response", (res) => {
    json(res).then(
      (body) => response.resolve({ status: res.statusCode, body }),
      response.reject,
    );
  });
  held.flushHeaders();
  const incoming = await received.promise;
  // The body is read only after the session and the role have been checked.
  await vi.waitFor(() => {
    expect(incoming.listenerCount("data")).toBeGreaterThan(0);
  });

  return {
    sendBody(body: object) {
      held.end(JSON.stringify(body));
      return response.promise;
    },
  };
}

test.each([
  ["deactivate", { isActive: false }, 401, "UNAUTHENTICATED"],
  ["demote", { role: "staff" }, 403, "FORBIDDEN"],
])(
  "when two admins %s each other, the later request changes nothing",
  async (_case, changes, status, code) => {
    const { app, db } = await createTestAppWithAdmin();
    const second = {
      ...adminInput,
      name: "Petro",
      email: "petro@shop.example",
    };
    await createFirstAdmin(db, second);
    const firstCookie = await logIn(app);
    const secondCookie = await logIn(app, { email: second.email });

    const held = await startUpdate(app, secondCookie, FIRST_ADMIN_ID);
    const update = await updateEmployee(
      app,
      firstCookie,
      SECOND_ADMIN_ID,
      changes,
    );
    expect(update.status).toBe(200);
    const response = await held.sendBody(changes);

    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ error: { code } });
    expect((await getMe(app, firstCookie)).body).toMatchObject({
      role: "admin",
      isActive: true,
    });
  },
);

test("a logout while the body arrives stops the update", async () => {
  const { app } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  const held = await startUpdate(app, cookie, FIRST_ADMIN_ID);
  await request(app).post("/auth/logout").set("Cookie", cookie);
  const response = await held.sendBody({ name: "Ira" });

  expect(response.status).toBe(401);
  expect((await getMe(app, await logIn(app))).body).toMatchObject({
    name: adminInput.name,
  });
});
