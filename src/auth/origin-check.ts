import type { RequestHandler } from "express";
import { HttpError } from "../http/errors.ts";

// These methods must not change business data. See ADR 0002.
const UNCHECKED_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Rejects requests that a foreign website makes through the browser of an
 * employee. Clients that send no `Origin`, such as curl, are accepted. Without
 * an allowed origin, every `Origin` is foreign.
 */
export function checkOrigin(allowedOrigin: string | undefined): RequestHandler {
  return (req, _res, next) => {
    const origin = req.get("Origin");
    if (
      !UNCHECKED_METHODS.has(req.method) &&
      origin !== undefined &&
      origin !== allowedOrigin
    ) {
      throw new HttpError(403, "ORIGIN_NOT_ALLOWED", "Origin is not allowed");
    }
    next();
  };
}
