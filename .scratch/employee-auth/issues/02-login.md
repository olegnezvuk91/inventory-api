# 02: Log in and protect the API by default

Status: done

Blocked by: 01

Parent: [Employee authentication](../spec.md)

User stories: 5, 6, 7, 11, 15, 16, 17, 20 (sessions), 45, 46, 47, 48, 49, 50 (`COOKIE_SECURE`), 51

## What to build

An employee logs in with an email and a password, receives a session cookie that lasts 7 days, and can see their own details. Everything except `GET /health` and `POST /auth/login` requires a session, including endpoints added later.

Errors get stable codes in the existing format. Malformed JSON no longer causes `500` or puts the request body in the log.

Not in this ticket: session replacement and deletion of expired sessions (03), the `Origin` check (04), limits (05), and the repeated check of the employee after hashing during login (07 and 08, which add the actions that make it necessary).

## Acceptance criteria

### Login and session

- [x] `POST /auth/login` returns `200`, the employee and the session cookie. The letter case of the email does not matter.
- [x] The employee in a response has exactly the fields from the spec, built from an explicit list. `createdAt` is ISO 8601 in UTC.
- [x] `GET /auth/me` returns the current employee. The role and status are read from the database on each request.
- [x] The cookie is `HttpOnly`, `SameSite=Strict`, `Path=/`, has no `Domain`, and has a `Max-Age` of 7 days. It is `Secure` unless `COOKIE_SECURE` is `false`.
- [x] The token has at least 32 cryptographically secure random bytes. The database stores only its SHA-256 hash.
- [x] The session works just before 7 days after login and returns `401 UNAUTHENTICATED` after that. Use does not extend it.
- [x] A missing, unknown or malformed session cookie returns `401 UNAUTHENTICATED`.
- [x] A wrong password and an unknown email give identical `401 INVALID_CREDENTIALS` responses, and Argon2id runs in both cases. Login also refuses a deactivated employee in the same way. Ticket 07 tests this, because nobody can be deactivated before it.
- [x] A password shorter than 15 code points is a normal failed login. An empty password or one longer than 128 code points returns `400 VALIDATION_ERROR`.

### Protection by default

- [x] Without a session only `GET /health` and `POST /auth/login` work. `HEAD /health`, `OPTIONS /health` and `OPTIONS /auth/login` return `401`.
- [x] With a session, `HEAD /health` behaves like `GET /health` without a body.
- [x] An unknown path returns `401` without a session and `404 NOT_FOUND` with one.
- [x] A test proves that a newly added route is protected automatically.

### Errors, secrets and configuration

- [x] Tests cover `INVALID_JSON`, `VALIDATION_ERROR`, `PAYLOAD_TOO_LARGE` and `UNSUPPORTED_MEDIA_TYPE` with the statuses from the spec.
- [x] `VALIDATION_ERROR` names the wrong fields and does not repeat the submitted values.
- [x] Unexpected errors still return `500 INTERNAL_SERVER_ERROR`.
- [x] Passwords, hashes and tokens are absent from JSON responses and logs. The token appears only in `Set-Cookie`. One test sends malformed JSON that contains a password.
- [x] An invalid `COOKIE_SECURE` stops the start with a clear error.
- [x] `cookie` 2.x is added as a direct dependency.
- [x] The README describes the endpoints. The README and `.env.example` describe `COOKIE_SECURE`.
- [x] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory, with a real in-memory database, the real migrations and the real Argon2id. Each test gets its own database and application.
- A wrapper around the real hasher is used only to check that hashing happens.
- The expiry test replaces only the date, and restores the real time also when it fails.
- Configuration loading: default, valid and invalid values of `COOKIE_SECURE`.

## Manual verification

1. On a new database, apply the migrations, create an admin with the command and start the server with `COOKIE_SECURE=false`.
2. Request `GET /health` and `GET /auth/me` without a cookie. Expect `200` and `401`.
3. Log in and save the cookie. Check that the body has no token and no hash.
4. Request `GET /auth/me` with the cookie. Expect the details of the admin.
5. Send malformed JSON with a password to login. Expect `400`, and no password in the server log.
6. Start the server with an invalid `COOKIE_SECURE`. Expect a clear error.
