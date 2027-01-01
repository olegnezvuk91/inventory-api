import { expect, test } from "vitest";
import { passwordHasher } from "./password-hasher.ts";

const password = "correct horse battery staple";

test("verifies the password that was hashed and rejects another one", async () => {
  const storedHash = await passwordHasher.hash(password);

  expect(await passwordHasher.verify(password, storedHash)).toBe(true);
  expect(await passwordHasher.verify(`${password}!`, storedHash)).toBe(false);
});

test("stores Argon2id, its parameters and the salt with the hash", async () => {
  expect(await passwordHasher.hash(password)).toMatch(
    /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
  );
});

test("gives equal passwords different hashes", async () => {
  const first = await passwordHasher.hash(password);
  const second = await passwordHasher.hash(password);

  expect(first).not.toBe(second);
});

test("verifies with the stored parameters, not the current ones", async () => {
  // Created with the reference implementation:
  // echo -n "password" | argon2 somesalt -id -v 13 -t 2 -m 16 -p 1
  const storedHash =
    "$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc";

  expect(await passwordHasher.verify("password", storedHash)).toBe(true);
  expect(await passwordHasher.verify("Password", storedHash)).toBe(false);
});

test("keeps the spaces around the password", async () => {
  const storedHash = await passwordHasher.hash(`  ${password} `);

  expect(await passwordHasher.verify(`  ${password} `, storedHash)).toBe(true);
  expect(await passwordHasher.verify(password, storedHash)).toBe(false);
});

test("rejects a malformed stored hash without repeating it", async () => {
  await expect(passwordHasher.verify(password, "not-a-hash")).rejects.toThrow(
    /^The stored password hash is malformed$/,
  );
});
