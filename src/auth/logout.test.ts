import request from "supertest";
import { expect, test } from "vitest";
import {
  createTestApp,
  createTestAppWithAdmin,
  getMe,
  logIn,
} from "../testing/test-app.ts";

const unauthenticated = {
  error: { code: "UNAUTHENTICATED", message: "Authentication is required" },
};

test("logout ends the session at once, also if the old token is sent again", async () => {
  const { app } = await createTestAppWithAdmin();
  const cookie = await logIn(app);

  const logout = await request(app).post("/auth/logout").set("Cookie", cookie);

  expect(logout.status).toBe(204);
  expect(logout.text).toBe("");
  const me = await getMe(app, cookie);
  expect(me.status).toBe(401);
  expect(me.body).toEqual(unauthenticated);
  const secondLogout = await request(app)
    .post("/auth/logout")
    .set("Cookie", cookie);
  expect(secondLogout.status).toBe(401);
  expect(secondLogout.body).toEqual(unauthenticated);
});

test.each([
  ["with Secure", true],
  ["without Secure", false],
])(
  "logout clears the cookie with the attributes from login %s",
  async (_case, cookieSecure) => {
    const { app } = await createTestAppWithAdmin({ config: { cookieSecure } });
    const cookie = await logIn(app);

    const response = await request(app)
      .post("/auth/logout")
      .set("Cookie", cookie);

    const cookies = response.get("Set-Cookie") ?? [];
    expect(cookies).toHaveLength(1);
    const [pair, ...attributes] = cookies[0]!.split("; ");
    expect(pair).toBe("session=");
    expect(attributes.sort()).toEqual(
      [
        "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
        "HttpOnly",
        "Path=/",
        "SameSite=Strict",
        ...(cookieSecure ? ["Secure"] : []),
      ].sort(),
    );
  },
);

test("logout without a valid session gives 401", async () => {
  const { app } = createTestApp();

  const response = await request(app).post("/auth/logout");

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});

test("logout on one client leaves the other clients logged in", async () => {
  const { app } = await createTestAppWithAdmin();
  const laptop = await logIn(app);
  const phone = await logIn(app);

  await request(app).post("/auth/logout").set("Cookie", laptop);

  expect((await getMe(app, laptop)).status).toBe(401);
  expect((await getMe(app, phone)).status).toBe(200);
});
