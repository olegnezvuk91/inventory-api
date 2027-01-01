# 03: Log out and replace a session

Status: ready-for-agent

Blocked by: 02

Parent: [Employee authentication](../spec.md)

User stories: 8, 9, 10, 18, 19, 51 (endpoint)

## What to build

An employee logs out, and that session stops working at once. Other devices stay logged in. A new login on the same client replaces the session it had, so that no forgotten session stays active. A failed login changes nothing.

## Acceptance criteria

- [ ] `POST /auth/logout` deletes the current session, clears the cookie with matching attributes and returns `204`.
- [ ] The old token returns `401 UNAUTHENTICATED` after logout, also if the client sends it again.
- [ ] Logout without a valid session returns `401 UNAUTHENTICATED`.
- [ ] An employee can be logged in on several clients at once. Logout on one does not affect the others.
- [ ] A successful login with an existing session cookie creates a new session and deletes the previous one in one transaction. This also applies if the previous session belongs to another employee.
- [ ] A failed login leaves the current session valid.
- [ ] A successful login deletes all expired sessions and no other valid sessions.
- [ ] The README describes the endpoint.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory. Several clients are separate cookie stores.
- Deletion of expired sessions cannot be seen in a response. A test may count the stored sessions in its database after a login.
- Tests that replace the date restore the real time also when they fail.

## Manual verification

1. Log in as the admin with two separate cookie files.
2. Log out with the first one. Expect `204`.
3. Request `GET /auth/me` with both. Expect `401` for the first and `200` for the second.
4. Log in again with the second cookie file, but keep a copy of the old cookie. Expect `401` with the copy and `200` with the new cookie.
5. Send a wrong password with the current cookie. Check that the cookie still works.
