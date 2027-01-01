# 09: Change your own password

Status: ready-for-agent

Blocked by: 05, 08

Parent: [Employee authentication](../spec.md)

User stories: 23, 24, 25, 26, 27, 28, 51 (endpoint)

## What to build

An employee with any role replaces their password after entering the current one, so that the admin who set it no longer knows it. Their other devices are logged out, and the current one stays logged in. Someone with a stolen session cannot guess the current password without limit.

The limit works like the limit for failed logins in ticket 05, with the employee as the key. It uses a fixed 15-minute window starting with the first counted attempt of the employee. A reserved attempt is a counted attempt, also if it is released later. Fixed windows may allow bursts across adjacent window boundaries. The limit applies after validation and before password verification.

## Acceptance criteria

- [ ] `PUT /auth/password` with the correct current password returns `204`. The new password works for login and the old one does not.
- [ ] The password change and the deletion of all other sessions of the employee are one transaction. The current session stays valid.
- [ ] A wrong current password returns `400 INVALID_CURRENT_PASSWORD` and changes nothing.
- [ ] The rules for a new password apply, and the password is not trimmed. An invalid new password returns `400 VALIDATION_ERROR`.
- [ ] Without a session the result is `401 UNAUTHENTICATED`.
- [ ] After 10 `INVALID_CURRENT_PASSWORD` results within a fixed window for one employee, the next attempt in that window returns `429 TOO_MANY_REQUESTS`, also from another session and with the correct password. Other employees are not affected.
- [ ] Only `INVALID_CURRENT_PASSWORD` counts as a failed attempt. Successful changes and all other errors, such as validation errors, `401 UNAUTHENTICATED` and unexpected errors, do not count.
- [ ] Attempts are allowed again when the fixed window ends, 15 minutes after its first counted attempt.
- [ ] Parallel requests cannot bypass the limit. A failed attempt is reserved before the asynchronous password verification and released if the result is not a failure. At most 10 attempts are reserved and running at once for one employee, and further requests get `429` without running Argon2id. This maximum also holds across a window boundary.
- [ ] Counters are stored in memory, are local to each application instance, and reset on process restart.
- [ ] Logout while the password is being hashed returns `401 UNAUTHENTICATED` and changes nothing.
- [ ] If two requests from one session with the same current password run at the same time, one returns `204` and the other `400 INVALID_CURRENT_PASSWORD`. The password from the successful request stays.
- [ ] Passwords and hashes are absent from responses and logs.
- [ ] The README describes the endpoint and the limit.
- [ ] All 14 acceptance criteria of the parent spec are met. This is the last ticket, so check them for the whole feature.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory. Each test gets a new application and so new counters.
- Race and parallel tests use the wrapper around the real hasher to pause hashing and count its calls.
- A window starts with the first counted attempt, not with the last one.
- At most 10 verifications run at once for one employee across a window boundary.
- A reserved attempt is released after a success, an unexpected error, a logout during hashing and a client disconnect during a correct change. It is kept after a wrong current password, also if the client disconnects.
- Tests that replace the date restore the real time also when they fail.

## Manual verification

1. Log in as one employee with two cookie files.
2. With the first one, change the password with a wrong current password. Expect `400`.
3. Change it with the correct one. Expect `204`.
4. Request `GET /auth/me` with both cookies. Expect `200` for the first and `401` for the second.
5. Log in with the old password and with the new one. Expect `401` and `200`.
6. Send wrong current passwords until the limit is reached. Expect `429`.
7. Restart the server and change the password with the correct current password. Expect `204`.
