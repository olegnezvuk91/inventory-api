import request from "supertest";
import { expect, test } from "vitest";
import { startRequest } from "../testing/hold-body.ts";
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

    const held = await startRequest(
      app,
      secondCookie,
      "PATCH",
      `/employees/${FIRST_ADMIN_ID}`,
    );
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

  const held = await startRequest(
    app,
    cookie,
    "PATCH",
    `/employees/${FIRST_ADMIN_ID}`,
  );
  await request(app).post("/auth/logout").set("Cookie", cookie);
  const response = await held.sendBody({ name: "Ira" });

  expect(response.status).toBe(401);
  expect((await getMe(app, await logIn(app))).body).toMatchObject({
    name: adminInput.name,
  });
});
