# 08: Reset the password of an employee

Status: ready-for-agent

Blocked by: 07

Parent: [Employee authentication](../spec.md)

User stories: 26, 27, 36, 37, 43, 44, 51 (endpoint)

## What to build

An admin sets a new password for another employee who forgot theirs. Everyone who was logged in as this employee is logged out. An admin cannot use this to skip the check of their own current password.

## Acceptance criteria

- [ ] `PUT /employees/:id/password` returns `204`. The new password works and the old one does not.
- [ ] The password change and the deletion of all sessions of the employee are one transaction.
- [ ] The rules for a new password apply, and the password is not trimmed. An invalid password returns `400 VALIDATION_ERROR` and changes nothing.
- [ ] An admin who uses their own `id` gets `409 CANNOT_MODIFY_SELF`, and their password and sessions do not change.
- [ ] An invalid `id` returns `400`, and one that does not exist returns `404`. Staff get `403`.
- [ ] A reset for a deactivated employee changes the password but does not reactivate them.
- [ ] Logout of the admin while the password is being hashed returns `401 UNAUTHENTICATED` and changes nothing.
- [ ] Loss of the role `admin` while the password is being hashed returns `403 FORBIDDEN` and changes nothing.
- [ ] Deactivation of the admin while the password is being hashed returns `401 UNAUTHENTICATED`. The password and the sessions of the target employee do not change. A test covers this.
- [ ] A reset while the old password is being verified during login creates no session and returns `401 INVALID_CREDENTIALS`.
- [ ] Passwords and hashes are absent from responses and logs.
- [ ] The README describes the endpoint.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory.
- Race tests use the wrapper around the real hasher to pause hashing.

## Manual verification

1. Log in as a staff employee, and as the admin in another cookie file.
2. As the admin, reset the password of the staff employee. Expect `204`.
3. Check that the cookie of the staff employee returns `401`.
4. Log in as the staff employee with the old password and with the new one. Expect `401` and `200`.
5. As the admin, reset your own password through this endpoint. Expect `409`.
