import {
  argon2,
  randomBytes,
  timingSafeEqual,
  type Argon2Parameters,
} from "node:crypto";
import { promisify } from "node:util";

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** Rejects if `storedHash` was not created by `hash`. */
  verify(password: string, storedHash: string): Promise<boolean>;
}

type CostParameters = Pick<
  Argon2Parameters,
  "memory" | "passes" | "parallelism"
>;

const COST: CostParameters = { memory: 19456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;

// The PHC string format: the parameters and the salt are stored with the hash,
// so a later change of COST does not break the existing hashes.
const STORED_HASH =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const argon2Async = promisify(argon2);

export const passwordHasher: PasswordHasher = {
  async hash(password) {
    const salt = randomBytes(SALT_BYTES);
    const hash = await deriveHash(password, salt, HASH_BYTES, COST);
    const { memory, passes, parallelism } = COST;
    return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${encode(salt)}$${encode(hash)}`;
  },

  async verify(password, storedHash) {
    const match = STORED_HASH.exec(storedHash);
    if (!match) throw new Error("The stored password hash is malformed");

    const [, memory, passes, parallelism, salt = "", hash = ""] = match;
    const expected = Buffer.from(hash, "base64");
    const actual = await deriveHash(
      password,
      Buffer.from(salt, "base64"),
      expected.length,
      {
        memory: Number(memory),
        passes: Number(passes),
        parallelism: Number(parallelism),
      },
    );
    return timingSafeEqual(actual, expected);
  },
};

function deriveHash(
  password: string,
  salt: Buffer,
  length: number,
  cost: CostParameters,
): Promise<Buffer> {
  return argon2Async("argon2id", {
    message: password,
    nonce: salt,
    tagLength: length,
    ...cost,
  });
}

// PHC strings use Base64 without padding.
function encode(bytes: Buffer): string {
  return bytes.toString("base64").replaceAll("=", "");
}
