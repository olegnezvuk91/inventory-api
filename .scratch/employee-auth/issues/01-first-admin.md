# 01: Create the first admin with a command

Status: ready-for-agent

Blocked by: None (can start immediately)

Parent: [Employee authentication](../spec.md)

User stories: 1, 2, 3, 4, 20 (passwords), 26, 27, 51 (command)

## What to build

Someone with access to the server runs an npm script, enters a name, an email and a password, and gets an active admin in the database. The password is not shown while it is typed. The command works on a new installation and can be run again later to regain control.

This ticket adds the employee record, password hashing and the rules for a name, an email and a new password. Later tickets reuse them. It also prepares the tests: each test can get its own database.

This ticket has no HTTP endpoint. Do not add one only to verify the result.

## Acceptance criteria

- [ ] A generated migration adds employees with the fields from the spec. The database enforces a unique normalized email.
- [ ] The command creates an active employee with the role `admin`. The email is stored in lower case.
- [ ] The command asks for the password without showing it. The password cannot be passed as an argument.
- [ ] The command can create another admin when employees already exist.
- [ ] Invalid data or a taken email, also in another letter case, creates nothing, gives a clear error and a non-zero exit code.
- [ ] Without applied migrations the command fails with a clear error.
- [ ] A name has 1 to 100 characters. A new password has 15 to 128 Unicode code points. Tests cover both password limits, including characters that take two UTF-16 code units.
- [ ] The password is not trimmed or changed: a password with leading and trailing spaces verifies only with those spaces.
- [ ] Passwords are hashed with Argon2id and the parameters from the spec, asynchronously. The salt and the parameters are stored with the hash, and equal passwords have different hashes.
- [ ] The output of the command never contains the password or its hash.
- [ ] `zod` is added as a direct dependency.
- [ ] The README describes the command.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- First admin creation: call the function directly with a real in-memory database with the real migrations.
- Password hasher: test salts, stored parameters and verification on the module itself, with the real Argon2id.
- The test database helper gets a form that gives each test its own database.

## Manual verification

1. Point the database path at a new temporary file and apply the migrations.
2. Run the command in a real terminal. Check that the password does not appear while you type it.
3. Open the database file and check the new record: role `admin`, active, email in lower case, and a hash instead of the password.
4. Run the command again with the same email. Check the error and the exit code.
5. Run it with another email. Check that a second admin exists.
