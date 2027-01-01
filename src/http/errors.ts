import type { ErrorRequestHandler, RequestHandler, Response } from "express";

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, "NOT_FOUND", "Resource not found");
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  console.error("Unexpected error:", error);

  // The response has already started, so let Express close the connection.
  if (res.headersSent) {
    next(error);
    return;
  }

  sendError(res, 500, "INTERNAL_SERVER_ERROR", "Internal server error");
};

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  res.status(status).json({ error: { code, message } });
}
