# 09: Change your own password

Status: ready-for-agent

Blocked by: 05, 08

Parent: [Employee authentication](../spec.md)

User stories: 23, 24, 25, 26, 27, 28, 51 (endpoint)

## What to build

An employee with any role replaces their password after entering the current one, so that the admin who set it no longer knows it. Their other devices are logged out, and the current one stays logged in. Someone with a stolen session cannot guess the current password without limit.

## Acceptance criteria

- [ ] `PUT /auth/password` with the correct current password returns `204`. The new password works for login and the old one does not.
- [ ] The password change and the deletion of all other sessions of the employee are one transaction. The current session stays valid.
- [ ] A wrong current password returns `400 INVALID_CURRENT_PASSWORD` and changes nothing.
- [ ] The rules for a new password apply, and the password is not trimmed. An invalid new password returns `400 VALIDATION_ERROR`.
- [ ] Without a session the result is `401 UNAUTHENTICATED`.
- [ ] After 10 `INVALID_CURRENT_PASSWORD` results in 15 minutes for one employee, the next attempt returns `429 TOO_MANY_REQUESTS`, also from another session and with the correct password. Other employees are not affected.
- [ ] Successful changes and validation errors do not count as failed attempts. Attempts are allowed again after 15 minutes.
- [ ] Parallel requests cannot bypass the limit. At most 10 verifications run at once for one employee, and further requests get `429` without running Argon2id.
- [ ] Logout while the password is being hashed returns `401 UNAUTHENTICATED` and changes nothing.
- [ ] If two requests from one session with the same current password run at the same time, one returns `204` and the other `400 INVALID_CURRENT_PASSWORD`. The password from the successful request stays.
- [ ] Passwords and hashes are absent from responses and logs.
- [ ] The README describes the endpoint and the limit.
- [ ] All 14 acceptance criteria of the parent spec are met. This is the last ticket, so check them for the whole feature.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory. Each test gets a new application and so new counters.
- Race and parallel tests use the wrapper around the real hasher to pause hashing and count its calls.
- Tests that replace the date restore the real time also when they fail.

## Manual verification

1. Log in as one employee with two cookie files.
2. With the first one, change the password with a wrong current password. Expect `400`.
3. Change it with the correct one. Expect `204`.
4. Request `GET /auth/me` with both cookies. Expect `200` for the first and `401` for the second.
5. Log in with the old password and with the new one. Expect `401` and `200`.
6. Send wrong current passwords until the limit is reached. Expect `429`.
