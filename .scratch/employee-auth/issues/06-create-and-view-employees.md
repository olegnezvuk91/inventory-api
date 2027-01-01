# 06: Create and view employees

Status: ready-for-agent

Blocked by: 03, 05

Parent: [Employee authentication](../spec.md)

User stories: 26, 27, 29, 30, 31, 33, 44, 51 (endpoints)

## What to build

An admin creates an employee with a name, an email, a role and an initial password. The new employee can log in at once. The admin can list all employees and view one. Staff cannot do any of this.

## Acceptance criteria

- [ ] `POST /employees` returns `201` and the new active employee, who can log in with the given password.
- [ ] `GET /employees` returns all employees without pagination. `GET /employees/:id` returns one.
- [ ] Responses contain exactly the agreed employee fields. Passwords and hashes are absent from responses and logs.
- [ ] Staff get `403 FORBIDDEN` on all three endpoints, also with an invalid `id` or an invalid body. Without a session the result is `401`.
- [ ] Invalid input returns `400 VALIDATION_ERROR`. The rules for the name, email and password are the same as in the first admin command. Tests cover the password limits of 15 and 128 code points and a password with spaces at both ends.
- [ ] An `id` with an invalid format returns `400 VALIDATION_ERROR`. A valid `id` that does not exist returns `404 NOT_FOUND`.
- [ ] An email that is taken, also in another letter case, returns `409 EMAIL_TAKEN`.
- [ ] Two simultaneous requests with the same email create one employee. One request returns `201` and the other `409`.
- [ ] After hashing, the transaction that creates the employee checks that the session of the admin is valid, that they are active, and that they still have the role `admin`. If a check fails, nothing is created.
- [ ] Logout of the admin while the password is being hashed returns `401 UNAUTHENTICATED` and creates nothing.
- [ ] The README describes the endpoints.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory. Tests create the first admin with the function from ticket 01 and the other employees through the API.
- Race tests use the wrapper around the real hasher to pause hashing.
- Ticket 07 tests the loss of the role and the deactivation of the admin during creation, because it adds these actions.

## Manual verification

1. Log in as the admin and create a staff employee. Expect `201` and no hash in the body.
2. List the employees and view the new one.
3. Create an employee with the same email in capital letters. Expect `409`.
4. Log in as the staff employee and request the list. Expect `403`.
5. As the admin, request an employee with the `id` `abc` and with an `id` that does not exist. Expect `400` and `404`.
