import { parseCookie } from "cookie";
import type { CookieOptions, Request, Response } from "express";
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
    ...cookieAttributes(secure),
    maxAge: SESSION_DURATION_MS,
  });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(COOKIE_NAME, cookieAttributes(secure));
}

function cookieAttributes(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: "strict", path: "/" };
}
