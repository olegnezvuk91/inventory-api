import { parseCookie } from "cookie";
import type { Request, Response } from "express";
import { SESSION_DURATION_MS } from "./sessions.ts";

const COOKIE_NAME = "session";

export function readSessionCookie(req: Request): string | undefined {
  return parseCookie(req.headers.cookie ?? "")[COOKIE_NAME];
}

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DURATION_MS,
  });
}
