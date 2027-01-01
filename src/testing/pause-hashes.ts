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
