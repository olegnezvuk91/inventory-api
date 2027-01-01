# 07: Update, deactivate and reactivate employees

Status: ready-for-agent

Blocked by: 06

Parent: [Employee authentication](../spec.md)

User stories: 11 (deactivated employee), 30 (deactivated employees), 32, 33, 34, 35, 38, 39, 40, 41, 42, 44, 51 (endpoint)

## What to build

An admin corrects the name or email of an employee, changes their role, and deactivates or reactivates them. Deactivation ends access at once and keeps the record. There is always at least one active admin, also when two admins act at the same time.

## Acceptance criteria

### Changes

- [ ] `PATCH /employees/:id` changes any of `name`, `email`, `role` and `isActive`, and returns `200` and the employee.
- [ ] An empty body, an unknown field or an invalid value returns `400 VALIDATION_ERROR` and changes nothing.
- [ ] An invalid `id` returns `400`, and one that does not exist returns `404`. Staff get `403`.
- [ ] A taken email returns `409 EMAIL_TAKEN`, also for simultaneous requests.
- [ ] A new role takes effect on the next request of the employee. Changing a role or an email does not end sessions.

### Deactivation

- [ ] Deactivation and the deletion of all sessions of the employee are one transaction. Their old tokens return `401` at once.
- [ ] A deactivated employee cannot log in. The response is identical to the one for a wrong password and an unknown email, and Argon2id runs in all three cases.
- [ ] A deactivated employee stays in the list and can be viewed.
- [ ] After reactivation the employee can log in, and their old sessions still do not work.

### Own role and status

- [ ] An admin who changes their own role or status gets `409 CANNOT_MODIFY_SELF`, and nothing in the request is applied.
- [ ] An admin can change their own name and email, also if the request repeats their current role or status.

### Race conditions

- [ ] `PATCH` checks the session, status and role of the admin again in its transaction.
- [ ] When two admins deactivate or demote each other at the same time, the later request changes nothing. It gets `401` after a deactivation or `403` after a demotion, and at least one active admin remains.
- [ ] Deactivation while the password is being verified during login creates no session and returns `401 INVALID_CREDENTIALS`.
- [ ] If the admin loses the role `admin` while the password is being hashed during employee creation, the result is `403 FORBIDDEN`. If they are deactivated, it is `401 UNAUTHENTICATED`. Nothing is created in either case.
- [ ] The README describes the endpoint.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory.
- Tests for login and employee creation use the wrapper around the real hasher to pause hashing.
- `PATCH` does not hash. Its test for two admins holds back the body of one request until the other has finished. The held request must already have passed authentication.

## Manual verification

1. Create a second admin and a staff employee, and log in as each.
2. Change the role of the staff employee to `admin`. Check that their existing session can now list employees. Change it back and expect `403`.
3. Deactivate the staff employee. Check that their cookie and their login both return `401`, and that they are still in the list.
4. Reactivate them. Check that the old cookie returns `401` and that login works.
5. Deactivate yourself and change your own role. Expect `409` both times.
