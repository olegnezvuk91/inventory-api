import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, MemoryStore, rateLimit } from "express-rate-limit";
import { HttpError } from "./errors.ts";

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Creates a limit for all requests from one IP address in 15 minutes. Every
 * call creates new counters.
 */
export function limitRequests(limit: number, message: string): RequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    keyGenerator: getAddressKey,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(tooManyRequests(message));
    },
  });
}

/** Runs `attempt`, or rejects with `429` if `key` has no attempts left. */
export type FailureLimit = <T>(
  key: string,
  attempt: () => Promise<T>,
) => Promise<T>;

/**
 * Creates a limit for failed attempts in 15 minutes for each key. An attempt
 * fails if it rejects with an `HttpError` that has `failureCode`. Every other
 * result does not count. At most `limit` attempts run at once for each key.
 * Every call creates new counters.
 */
export function limitFailures(
  limit: number,
  failureCode: string,
  message: string,
): FailureLimit {
  const store = new MemoryStore();
  // Only initializes the store. Its middleware could count a successful login
  // as a failure if the client disconnects.
  rateLimit({ windowMs: WINDOW_MS, store });

  // The store forgets running attempts when the 15 minutes end.
  const running = new Map<string, number>();

  return async (key, attempt) => {
    const runningBefore = running.get(key) ?? 0;
    running.set(key, runningBefore + 1);
    // Counting before the attempt stops parallel requests over the limit.
    const { totalHits, resetTime } = await store.increment(key);
    let isFailure = false;
    try {
      if (totalHits > limit || runningBefore >= limit) {
        throw tooManyRequests(message);
      }
      return await attempt();
    } catch (error) {
      isFailure = error instanceof HttpError && error.code === failureCode;
      throw error;
    } finally {
      const runningAfter = running.get(key)! - 1;
      if (runningAfter > 0) running.set(key, runningAfter);
      else running.delete(key);

      // After the reset time the counter no longer includes this attempt.
      if (!isFailure && Date.now() < resetTime!.getTime()) {
        await store.decrement(key);
      }
    }
  };
}

/**
 * Returns the key of a client address. All addresses of one IPv6 /56 network
 * have the same key, because one client can use all of them.
 */
export function getAddressKey(req: Request): string {
  // The address is unknown if the client has already disconnected.
  return ipKeyGenerator(req.ip ?? "unknown");
}

function tooManyRequests(message: string): HttpError {
  return new HttpError(429, "TOO_MANY_REQUESTS", message);
}
