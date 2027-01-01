# Employee authentication

Status: ready-for-agent

## Problem Statement

The shop is about to put its inventory behind an API, but the API cannot tell who is calling it. Anyone who can reach it could read or change shop data. The shop has no way to give an employee access, to limit who manages employees, or to take access away when an employee leaves or a device is lost. Every endpoint added from now on would be open unless its author remembered to protect it.

## Solution

Employees log in with an email and a password and get a session that lasts 7 days. Logout ends it at once. Everything except the health check and login requires a session by default, including endpoints that do not exist yet.

There is no public registration. Someone with access to the server creates the first admin with a command. Admins then create the other employees, change their details and role, reset their passwords, and deactivate or reactivate them. Staff can log in and manage only their own password and session.

## User Stories

### First admin

1. As a shop owner, I want to create the first admin with a command on the server, so that no open endpoint can be used to take over a new installation.
2. As a shop owner, I want the command to ask for the password without showing it, so that it does not appear on the screen or in the shell history.
3. As a shop owner, I want to run the command again later, so that I can regain control if the only admin loses access.
4. As a shop owner, I want the command to reject invalid data and an email that is already taken, so that I do not end up with a broken admin.

### Login

5. As an employee, I want to log in with my email and password, so that I can use the API.
6. As an employee, I want the letter case of my email to be ignored, so that I can log in however I type it.
7. As an employee, I want login to return my details, so that a client can show who is logged in.
8. As an employee, I want to log in on several devices at once, so that I can work at the counter and in the storeroom.
9. As an employee, I want a new login on the same client to replace my previous session there, so that no forgotten session stays active.
10. As an employee, I want a failed login to leave my current session alone, so that a typing mistake does not log me out.
11. As a shop owner, I want every failed login to look the same, so that an attacker cannot learn which emails belong to employees.
12. As a shop owner, I want repeated failed logins to be limited, so that an attacker cannot guess passwords.
13. As an employee, I want one colleague's failed logins not to block me when we share an IP address, so that I can keep working.
14. As a shop owner, I want the total number of login requests from one IP address to be limited, so that login cannot be used to overload the server.

### Session

15. As an employee, I want to stay logged in for 7 days, so that I do not log in on every visit.
16. As a shop owner, I want every session to end 7 days after login, so that a stolen session cannot live forever.
17. As an employee, I want to see my own details, so that a client can restore its state.
18. As an employee, I want logout to end my session at once, so that nobody can continue on a shared device.
19. As an employee, I want logout to end only the current session, so that my other devices stay logged in.
20. As a shop owner, I want a leaked database not to contain usable sessions or readable passwords, so that a leak does not give access.
21. As a shop owner, I want requests from foreign websites to be rejected, so that a malicious page cannot act as a logged-in employee.
22. As a developer, I want to call the API with curl or Postman, so that I can work without a browser client.

### Own password

23. As an employee, I want to change my password, so that the admin who set it no longer knows it.
24. As an employee, I want the change to require my current password, so that someone with my open session cannot take over my login.
25. As an employee, I want a password change to end my other sessions but keep the current one, so that lost devices are logged out and I keep working.
26. As an employee, I want to use a long phrase with any characters, so that my password is strong and easy to remember.
27. As an employee, I want my password to be used exactly as I typed it, so that spaces are not silently removed.
28. As a shop owner, I want guesses of the current password to be limited, so that a stolen session does not reveal the password.

### Employee management

29. As an admin, I want to create an employee with a name, an email, a role and an initial password, so that they can start working.
30. As an admin, I want to list all employees, including deactivated employees, so that I can see who has access.
31. As an admin, I want to view one employee, so that I can check their details.
32. As an admin, I want to correct a name or an email, so that a mistake is not permanent.
33. As an admin, I want a clear error when an email is already taken, so that I can choose another one.
34. As an admin, I want to change the role of an employee, so that their rights match their position.
35. As an admin, I want a role change to take effect on the next request, so that removed rights cannot be used.
36. As an admin, I want to reset the password of an employee, so that a forgotten password does not lock them out.
37. As an admin, I want a password reset to end all sessions of that employee, so that whoever used the old password loses access.
38. As an admin, I want to deactivate an employee and end their sessions at once, so that someone who has left cannot use the API.
39. As an admin, I want to reactivate an employee, so that someone who returns keeps their record.
40. As an admin, I want reactivation not to restore old sessions, so that the employee must log in again.
41. As a shop owner, I want deactivated employees to stay on record, so that future inventory history can refer to them.
42. As a shop owner, I want admins to be unable to change their own role or status, so that there is always at least one active admin.
43. As a shop owner, I want admins to be unable to reset their own password without the current one, so that a stolen admin session cannot take over the login.
44. As a shop owner, I want staff to be unable to view or manage employees, so that only admins control access.

### API and operation

45. As a developer, I want new endpoints to require authentication by default, so that I cannot expose one by mistake.
46. As a monitoring system, I want to check the health of the API without a session, so that I need no credentials.
47. As an API client, I want every error to have a stable code in one format, so that I can handle it in code.
48. As an API client, I want validation errors to name the wrong fields, so that I can correct the request.
49. As a shop owner, I want passwords and password hashes to stay out of all responses and logs, and session tokens to be sent only in `Set-Cookie` and never in a JSON response or a log, so that reading them gives nobody access.
50. As an operator, I want the server to refuse to start with invalid security settings, so that I notice a mistake before it matters.
51. As an operator, I want the settings, the command and the endpoints to be documented, so that I can install and use the API.

## Implementation Decisions

### Modules

- **Application factory** (modified): receives the configuration and the password hasher next to the database. It protects every route with the global authentication check, except the two public endpoints.
- **Configuration** (modified): reads and validates three new variables.
- **Error handling** (modified): maps known errors to the codes below. Today it turns every error into `500` and logs the whole error object, which for malformed JSON includes the request body and any password in it.
- **Database schema** (modified): adds employees and sessions, with a generated migration.
- **Password hasher** (new): two asynchronous operations, hash a password and verify a password against a stored hash. It hides the algorithm, the salt and the storage format.
- **Authentication** (new): login, logout, current employee, own password change, and session handling.
- **Employees** (new): the admin endpoints.
- **First admin creation** (new): a function that takes the database, name, email and password. The command only asks for the input and calls it.
- **New direct dependencies**: `cookie` 2.x to read cookies, `zod` to validate input, and `express-rate-limit` for the limits. No other package is added.

### Schema

- **Employee**: integer `id`, `name`, `email`, `passwordHash`, `role` (`admin` or `staff`), `isActive`, `createdAt`. The normalized email has a database-level `UNIQUE` constraint.
- **Session**: the SHA-256 hash of the token, which is unique, a foreign key to the employee, and the expiry time. The raw token is never stored.

### Employees and roles

- A name has 1 to 100 characters. Email is stored in lower case. No confirmation email is sent.
- An employee has exactly one role. All `/employees` endpoints require `admin`.
- Employees are deactivated, never deleted.
- An admin cannot change their own role or status, and cannot reset their own password through the admin endpoint. They can change their own name and email. `CANNOT_MODIFY_SELF` for role or status applies only if the value differs from the current one.
- Changing an email or a role does not end sessions.
- An admin can reset the password of a deactivated employee. This does not reactivate them.

### Passwords

- Argon2id from `node:crypto`, asynchronous, with 19 MiB of memory (19456 KiB), 2 passes and parallelism 1. Each password has its own random salt. The parameters and the salt are stored together with the hash.
- A new password has 15 to 128 characters, counted in Unicode code points, not in bytes or UTF-16 code units. There are no rules about digits, capital letters or symbols. The password is never trimmed or changed.
- Login does not apply the minimum length: a short password is simply a failed login. Login rejects an empty password and one longer than 128 code points with `VALIDATION_ERROR`.

### Sessions

- A token has at least 32 bytes from a cryptographically secure generator. It is sent to the client only in `Set-Cookie`, never in a JSON response or a log.
- A session ends 7 days after login, without renewal and without a refresh token. The server enforces the expiry from the database. The cookie `Max-Age` only matches it.
- An employee can have any number of sessions. Logout deletes the current session and clears the cookie.
- A successful login deletes all expired sessions. It also deletes the session from the cookie of the request, if there is one, and creates the new session in the same transaction.
- Every authenticated request reads the session and the current role and status of the employee from the database.

### Cookie and CSRF protection

- The cookie is `HttpOnly`, `Secure`, `SameSite=Strict` and `Path=/`, without `Domain`. CORS is not enabled.
- Every request with a method other than `GET`, `HEAD` or `OPTIONS` passes an `Origin` check, including login and logout. A missing `Origin` is allowed. Any value other than the configured origin is rejected, including `null`. If no origin is configured, every present `Origin` is rejected.
- Endpoints with a JSON body require `Content-Type: application/json`.
- `GET` requests never change business data.

### Protection by default

- Only `GET /health` and `POST /auth/login` are public. Every other path requires a session, so an unknown path returns `401` without a session and `404` with one.
- "Public" means the exact method and path. Express answers `HEAD` and `OPTIONS` automatically for a path that has a `GET` or another route, so a public route must not answer them before the authentication check. Without a session, `HEAD /health`, `OPTIONS /health` and `OPTIONS /auth/login` return `401`. With a session, `HEAD` behaves like the matching `GET`, without a body.
- The checks run in this order: `Origin`, authentication, role, body format, validation.
- Login has no authentication or role step. Its order is: `Origin`, limit for the IP address, body format, validation, limit for the IP address and email, password verification.
- Own password change has no role step. Its order is: `Origin`, authentication, body format, validation, limit for the employee, password verification.

### Configuration

All three variables are validated at startup, and an invalid value stops the process with a clear error.

| Variable           | Default | Meaning                                                                                                   |
| ------------------ | ------- | --------------------------------------------------------------------------------------------------------- |
| `COOKIE_SECURE`    | `true`  | `true` or `false`. Set to `false` only for local work over HTTP.                                          |
| `ALLOWED_ORIGIN`   | not set | One exact origin, for example `https://shop.example`.                                                     |
| `TRUST_PROXY_HOPS` | `0`     | Number of own proxies in front of the application, a non-negative integer. `0` ignores `X-Forwarded-For`. |

### API contract

| Method and path               | Access        | Input                                      | Success                                    |
| ----------------------------- | ------------- | ------------------------------------------ | ------------------------------------------ |
| `POST /auth/login`            | public        | `email`, `password`                        | `200`, the employee, session cookie        |
| `POST /auth/logout`           | authenticated | none                                       | `204`, cookie cleared                      |
| `GET /auth/me`                | authenticated | none                                       | `200`, the employee                        |
| `PUT /auth/password`          | authenticated | `currentPassword`, `newPassword`           | `204`                                      |
| `POST /employees`             | admin         | `name`, `email`, `role`, `password`        | `201`, the employee                        |
| `GET /employees`              | admin         | none                                       | `200`, all employees, deactivated included |
| `GET /employees/:id`          | admin         | none                                       | `200`, the employee                        |
| `PATCH /employees/:id`        | admin         | any of `name`, `email`, `role`, `isActive` | `200`, the employee                        |
| `PUT /employees/:id/password` | admin         | `password`                                 | `204`                                      |

- An employee in a response contains exactly `id`, `name`, `email`, `role`, `isActive` and `createdAt`. Responses are built from this explicit list, never from the whole database record. `createdAt` is ISO 8601 in UTC.
- The list has no pagination.
- `PATCH` rejects an empty body and unknown fields.
- An `id` with an invalid format returns `400`. A valid `id` that does not exist returns `404`.

### Errors

Errors keep the existing format `{ error: { code, message } }`.

| Status | Code                       | When                                                                                               |
| ------ | -------------------------- | -------------------------------------------------------------------------------------------------- |
| `400`  | `INVALID_JSON`             | The body is malformed JSON                                                                         |
| `400`  | `VALIDATION_ERROR`         | The input is invalid                                                                               |
| `400`  | `INVALID_CURRENT_PASSWORD` | The current password is wrong in an own password change                                            |
| `401`  | `UNAUTHENTICATED`          | The session is missing, unknown, expired or revoked                                                |
| `401`  | `INVALID_CREDENTIALS`      | Login failed: wrong password, unknown email or deactivated employee                                |
| `403`  | `FORBIDDEN`                | The role does not allow the action                                                                 |
| `403`  | `ORIGIN_NOT_ALLOWED`       | The `Origin` is not allowed                                                                        |
| `404`  | `NOT_FOUND`                | The employee or the path does not exist                                                            |
| `409`  | `EMAIL_TAKEN`              | The email is already taken, also for simultaneous requests                                         |
| `409`  | `CANNOT_MODIFY_SELF`       | An admin changes their own role or status, or resets their own password through the admin endpoint |
| `413`  | `PAYLOAD_TOO_LARGE`        | The body is too large                                                                              |
| `415`  | `UNSUPPORTED_MEDIA_TYPE`   | The body is not `application/json`                                                                 |
| `429`  | `TOO_MANY_REQUESTS`        | A limit is exceeded                                                                                |

- The message of `VALIDATION_ERROR` names the wrong fields and never repeats the submitted values.
- Unexpected errors still return `500` with `INTERNAL_SERVER_ERROR`. Logs never contain request bodies, cookies, passwords, password hashes or session tokens.

### Limits

- All three limits use fixed 15-minute windows starting with the first counted request for the corresponding key. For the two limits for failed attempts, a reserved attempt is a counted request, also if it is released later. When a window ends, the full limit is available again.
- Fixed windows may allow bursts across adjacent window boundaries. This is accepted.
- The IP key is the IP address of the client. All addresses of one IPv6 `/56` network have the same key.
- Login: 10 failed attempts within a fixed window for each pair of normalized email and IP key. Only `INVALID_CREDENTIALS` counts as a failure.
- Login: 100 requests within a fixed window for each IP key. This limit applies before the body is parsed or validated. It counts every `POST /auth/login` request that passes the `Origin` check, including successful logins, malformed JSON, a wrong content type and invalid input.
- Own password change: 10 failed attempts within a fixed window for each employee, across all their sessions and IP addresses. Only `INVALID_CURRENT_PASSWORD` counts as a failure. Successful changes and all other errors do not count.
- Parallel requests cannot bypass a limit. The request limit counts a request when it arrives. The two limits for failed attempts reserve an attempt before password verification starts, and release it if the result is not a failure. At most 10 verifications can therefore run at once for one pair or one employee, and further requests get `429` without running Argon2id. This maximum also holds across the boundary of two windows.
- Counters are stored in memory, are local to each application instance, and reset on process restart. Several instances do not share them.
- Login runs Argon2id also for an unknown email and a deactivated employee, so that the response time does not reveal whether the employee exists.

### Transactions and race conditions

- Each of these is one transaction: a password change or reset with its session deletions, a deactivation with its session deletions, and a login with its session replacement.
- Hashing is asynchronous and happens before the transaction. The transaction then checks the current state again and writes nothing if a check fails:
  - **Login**: the employee is still active and the password hash is unchanged. Otherwise `401 INVALID_CREDENTIALS`.
  - **Own password change**: the session is still valid and the employee is active, otherwise `401 UNAUTHENTICATED`. The password hash is unchanged, otherwise `400 INVALID_CURRENT_PASSWORD`.
  - **Employee creation and password reset**: the session of the admin is still valid and they are active, otherwise `401 UNAUTHENTICATED`. They still have the role `admin`, otherwise `403 FORBIDDEN`.
- `PATCH` makes the same checks of the admin in its transaction, although it does not hash. Otherwise two admins could deactivate each other while one request body is still arriving, and no active admin would remain.
- A conflict on email is detected from the `UNIQUE` constraint, not only from an earlier lookup.

### First admin command

- An npm script asks for the name, email and password. The password is not shown and cannot be passed as an argument.
- It applies the same rules as employee creation through the API and always creates an active `admin`.
- It can run when employees already exist. Invalid data or a taken email gives a clear error and a non-zero exit code.
- Migrations must be applied first.

## Testing Decisions

A good test checks behavior that a caller can observe, and still passes after a refactoring that keeps this behavior. Tests do not check internal functions, middleware or queries.

### Seams

1. **HTTP through the application factory** (existing, main seam). Real requests through `supertest`, a real in-memory SQLite database and the real migrations. It covers access, roles, sessions, the cookie, CSRF protection, limits, error codes, logs and race conditions. Prior art: the health check test and the test database helper.
2. **Configuration loading** (existing). Valid, default and invalid values of the three new variables. Prior art: the configuration tests.
3. **Password hasher** (new). It is passed to the application factory like the database. Tests use the real Argon2id by default. A wrapper around the real hasher is used only to pause hashing in race tests and to check that hashing happens. The hasher itself is tested for unique salts, stored parameters and verification.
4. **First admin creation** (new). The function is called directly with a database and input. The hidden password input is checked manually in human review.

One exception to observing behavior through HTTP: the deletion of expired sessions cannot be seen in a response, so a test may count the stored sessions in its database after a login.

There are no separate unit tests for middleware, sessions or queries, as long as the HTTP tests fully cover the agreed behavior.

### Isolation

- Each test gets its own database, sessions and limit counters. The existing test database helper shares one database in a test file, so it needs a per-test form. A new application instance for each test gives new counters.
- Tests that replace the time restore the real time afterwards, also when they fail. They replace only the date and not the timers, because hashing and HTTP need real timers.

### Acceptance criteria

1. **Access**: without a session only `GET /health` and `POST /auth/login` work. Tests check that `HEAD /health`, `OPTIONS /health` and `OPTIONS /auth/login` return `401` without a session. A test proves that a newly added route is protected automatically.
2. **First start**: on an empty database it is possible to apply the migrations, create an admin with the command and log in.
3. **Roles**: staff get `403` on all `/employees` endpoints. An admin can perform all operations.
4. **Sessions**: tests cover logout, the 7-day expiry, session replacement, several devices, and revocation after deactivation, password change and password reset. Reactivation does not restore sessions.
5. **Cookie and CSRF**: tests check all cookie attributes, an allowed, foreign, missing and `null` `Origin`, and `415`.
6. **Passwords**: tests check the limits of 15 and 128 code points, including characters that take two UTF-16 code units, that spaces are kept, and that equal passwords have different hashes.
7. **Secrets**: passwords, hashes and tokens are absent from responses and logs, and the token appears only in `Set-Cookie`. One test sends malformed JSON that contains a password.
8. **Login**: the three reasons for failure give identical responses. A test confirms that Argon2id runs in all three cases.
9. **Limits**: tests cover all three limits, also with parallel requests that start before any of them finishes. They check that login requests with malformed or invalid bodies count towards the limit for the IP address, and that `X-Forwarded-For` is ignored without a configured proxy. They also check that a window starts with the first counted request. For both limits for failed attempts, they check that at most 10 verifications run at once across a window boundary, and that a reserved attempt is released after a success, an unexpected error and a client disconnect during an attempt with the correct password. For the login limits, they check that an IPv6 `/56` network has one key.
10. **Race conditions**: tests cover these cases, and pause hashing where it is involved:
    - deactivation and password reset during login;
    - a changed password hash during an own password change;
    - logout during an own password change, employee creation and password reset;
    - loss of the `admin` role, and deactivation of the admin, during employee creation and password reset;
    - simultaneous creation of employees with the same email;
    - two admins who deactivate or demote each other at the same time. The test holds back the body of one request until the other has finished. The held request then changes nothing and gets `401` after a deactivation or `403` after a demotion, and at least one active admin remains.
11. **Errors**: each code in the error table is covered by a test and has the agreed format.
12. **Configuration**: an invalid value of any new variable stops the start with a clear error.
13. **Documentation**: the README and `.env.example` describe the new variables. The README also describes the command and the endpoints.
14. **Checks**: tests, lint, typecheck and the format check pass. The code review is done, and examples of real requests are shown with secrets masked.

## Out of Scope

- Public registration, email confirmation and password recovery by email.
- Rights for specific inventory operations. They will be decided with the inventory feature.
- Roles other than `admin` and `staff`, and permissions for a single employee.
- Asking for the password again before admin actions.
- JWT, refresh tokens, session renewal and bearer tokens.
- A list of own sessions and logout from all devices as a separate action.
- CORS, a list of several allowed origins, and a browser client.
- Limits that survive a restart or are shared between processes.
- Multi-factor authentication and an audit log.
- Deleting employees, and pagination or search in the employee list.

## Further Notes

- ADR-0002 records why the API uses server-side sessions and not JWT, and how CSRF protection works. The terms are defined in `GLOSSARY.md`.
- Accepted risk: a stolen admin session can create another admin. Only asking for the password again would prevent this.
- Accepted risk: an attacker who tries many emails from one IP address is stopped only by the limit of 100 requests.
- Accepted risk: the limits use fixed windows, so up to 19 failed logins for one pair, 19 failed password changes for one employee, or 199 login requests from one IP key, can arrive within a short time around a window boundary.
- Accepted risk: a shop behind one IP address shares the limit of 100 login requests.
- Accepted risk: the limit for the own password change is shared by all sessions of the employee. Someone with a stolen session can send 10 wrong current passwords in every window, and the employee then gets `429` even with the correct password. To recover, an admin resets the password of the employee, which ends all their sessions, including the stolen one. If the employee is the only admin, someone with access to the server creates another admin with the command, and that admin resets the password.
- The minimum of 15 characters follows the current NIST recommendation for login with only a password.
- If the only admin forgets their password, a new admin created with the command can reset it.
