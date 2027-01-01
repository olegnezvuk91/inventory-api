import type { ErrorRequestHandler } from "express";
import { HttpError } from "./errors.ts";

/** Parses an id from a path. Anything but a positive integer is an error. */
export function parseId(value: string): number {
  const id = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(id)) {
    throw invalidId();
  }
  return id;
}

/**
 * Express fails to decode an id such as "%zz" before the route handler runs.
 * Register this after the routes that have an id.
 */
export const handleMalformedId: ErrorRequestHandler = (
  error,
  _req,
  _res,
  next,
) => {
  next(error instanceof URIError ? invalidId() : error);
};

function invalidId(): HttpError {
  return new HttpError(
    400,
    "VALIDATION_ERROR",
    "id must be a positive integer",
  );
}
