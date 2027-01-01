import express, { type RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "./errors.ts";

// Without `strict: false` the parser calls valid JSON such as `null` malformed.
const parseJson = express.json({ strict: false });

/** Parses a JSON body. A body of another type is an error, not ignored. */
export const jsonBody: RequestHandler = (req, res, next) => {
  // `null` means that there is no body. Validation reports that.
  if (req.is("application/json") === false) throw unsupportedMediaType();

  parseJson(req, res, (error?: unknown) => {
    next(error === undefined ? undefined : toHttpError(error));
  });
};

/** A schema for a JSON object that must not have any other fields. */
export function strictBodySchema<Shape extends z.ZodRawShape>(shape: Shape) {
  return z.strictObject(shape, {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? `has unknown fields: ${issue.keys.join(", ")}`
        : "must be a JSON object",
  });
}

/** Returns the validated body. The error names the fields but no values. */
export function validateBody<Schema extends z.ZodType>(
  schema: Schema,
  body: unknown,
): z.output<Schema> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;

  throw new HttpError(
    400,
    "VALIDATION_ERROR",
    result.error.issues
      .map((issue) => `${issue.path.join(".") || "body"} ${issue.message}`)
      .join("; "),
  );
}

// The errors of the parser contain the body, so they must not reach the log.
function toHttpError(error: unknown): unknown {
  const status =
    error instanceof Error && "status" in error ? error.status : undefined;
  switch (status) {
    case 400:
      return new HttpError(
        400,
        "INVALID_JSON",
        "Request body is malformed JSON",
      );
    case 413:
      return new HttpError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Request body is too large",
      );
    case 415:
      return unsupportedMediaType();
    default:
      return error;
  }
}

function unsupportedMediaType(): HttpError {
  return new HttpError(
    415,
    "UNSUPPORTED_MEDIA_TYPE",
    "Request body must be application/json in a supported charset and encoding",
  );
}
