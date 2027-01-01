# 04: Reject requests from foreign websites

Status: done

Blocked by: 03

Parent: [Employee authentication](../spec.md)

User stories: 21, 22, 50 (`ALLOWED_ORIGIN`), 51

## What to build

A malicious website cannot make the browser of an employee change anything through the API, or log it in or out. A browser client on the configured origin works. Clients without an `Origin` header, such as curl and Postman, keep working.

## Acceptance criteria

- [x] Every request with a method other than `GET`, `HEAD` or `OPTIONS` passes the `Origin` check, including login and logout.
- [x] A request with the configured origin or without `Origin` is accepted.
- [x] A foreign origin and `null` return `403 ORIGIN_NOT_ALLOWED`. The comparison is exact: another scheme, port or subdomain is foreign.
- [x] If `ALLOWED_ORIGIN` is not set, every present `Origin` is rejected.
- [x] A rejected login creates no session, and a rejected logout keeps the session valid.
- [x] The check runs first: a foreign origin without a session returns `403`, and a foreign origin with malformed JSON returns `403`.
- [x] `GET` requests are not checked.
- [x] No CORS headers are sent.
- [x] An `ALLOWED_ORIGIN` that is not one exact origin stops the start with a clear error, for example a value with a path, a list or `null`.
- [x] The README and `.env.example` describe `ALLOWED_ORIGIN`.
- [x] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory, with and without a configured origin.
- Configuration loading: missing, valid and invalid values of `ALLOWED_ORIGIN`.

## Manual verification

1. Start the server with an `ALLOWED_ORIGIN`.
2. Log in with this origin, and then without an `Origin` header. Expect `200` both times.
3. Log in with a foreign origin and with `null`. Expect `403` both times.
4. Log out with a foreign origin. Expect `403`, and check that the session still works.
5. Start the server without `ALLOWED_ORIGIN`. Log in with any origin and expect `403`. Log in without one and expect `200`.
