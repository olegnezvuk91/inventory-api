import {
  passwordHasher,
  type PasswordHasher,
} from "../auth/password-hasher.ts";

/**
 * Wraps the real hasher and pauses `hash`, but not `verify`, so login works.
 * `started` resolves when `count` hashings have started. None of them finishes
 * before `resume` is called.
 */
export function pauseNewHashes(count: number): {
  hasher: PasswordHasher;
  started: Promise<void>;
  resume: () => void;
} {
  const start = Promise.withResolvers<void>();
  const pause = Promise.withResolvers<void>();
  let startedCount = 0;
  return {
    hasher: {
      ...passwordHasher,
      async hash(password) {
        startedCount++;
        if (startedCount === count) start.resolve();
        await pause.promise;
        return passwordHasher.hash(password);
      },
    },
    started: start.promise,
    resume: pause.resolve,
  };
}

/**
 * Wraps the real hasher. After `pause`, every `hash` and `verify` waits until
 * `resume` is called. The counts include only the calls since `pause`.
 */
export function createPausableHasher() {
  let resumed = Promise.resolve();
  let resume = () => {};
  let started = 0;
  let finished = 0;

  async function run<T>(operation: () => Promise<T>): Promise<T> {
    started++;
    await resumed;
    return operation().finally(() => finished++);
  }

  const hasher: PasswordHasher = {
    hash: (...args) => run(() => passwordHasher.hash(...args)),
    verify: (...args) => run(() => passwordHasher.verify(...args)),
  };
  return {
    hasher,
    pause: () => {
      ({ promise: resumed, resolve: resume } = Promise.withResolvers<void>());
      started = 0;
      finished = 0;
    },
    resume: () => {
      resume();
    },
    started: () => started,
    finished: () => finished,
  };
}
