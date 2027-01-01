import type { Express } from "express";
import { once } from "node:events";
import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
} from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";
import { expect, onTestFinished, vi } from "vitest";

/**
 * Sends the headers of a JSON request and holds back its body. Resolves when the
 * request has passed authentication. `sendBody` finishes the request.
 */
export async function startRequest(
  app: Express,
  cookie: string,
  method: string,
  path: string,
) {
  const received = Promise.withResolvers<IncomingMessage>();
  const server = createServer((req, res) => {
    app(req, res);
    received.resolve(req);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });

  const { port } = server.address() as AddressInfo;
  const held = httpRequest({
    host: "127.0.0.1",
    port,
    method,
    path,
    headers: { Cookie: cookie, "Content-Type": "application/json" },
  });
  const response = Promise.withResolvers<{ status?: number; body: unknown }>();
  held.on("error", response.reject);
  held.on("response", (res) => {
    json(res).then(
      (body) => response.resolve({ status: res.statusCode, body }),
      response.reject,
    );
  });
  held.flushHeaders();
  const incoming = await received.promise;
  // The body is read only after the session and the role have been checked.
  await vi.waitFor(() => {
    expect(incoming.listenerCount("data")).toBeGreaterThan(0);
  });

  return {
    sendBody(body: object) {
      held.end(JSON.stringify(body));
      return response.promise;
    },
  };
}
