import type { Request } from "express";
import { HttpError } from "../http/errors.ts";
import { parsePositiveInteger } from "../http/positive-integer.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** Which part of the history a request asks for. */
export interface HistoryPage {
  limit: number;
  /** Only movements with a smaller id. `undefined` starts from the newest. */
  before: number | undefined;
}

export function parseHistoryPage(query: Request["query"]): HistoryPage {
  return { limit: parseLimit(query.limit), before: parseBefore(query.before) };
}

function parseLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_LIMIT;
  const limit = parsePositiveInteger(value);
  if (limit === undefined || limit > MAX_LIMIT) {
    throw invalidQuery(`limit must be an integer from 1 to ${MAX_LIMIT}`);
  }
  return limit;
}

function parseBefore(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const before = parsePositiveInteger(value);
  if (before === undefined) {
    throw invalidQuery("before must be a positive integer");
  }
  return before;
}

function invalidQuery(message: string): HttpError {
  return new HttpError(400, "VALIDATION_ERROR", message);
}
