// A Tailscale of the tests' own, as no test turns the owner's on. What listens at its address does
// so at this computer's own ::1, and who calls there comes from another address of Tailscale's.
import assert from "node:assert/strict";
import { Server, type Socket } from "node:net";

/** This computer's address on Tailscale, and the same once it is signed in to another account. */
export const TAILSCALE_HERE = "100.64.0.9";
export const OTHER_TAILSCALE = "100.64.0.77";
/** Where a scripted phone calls to come over Tailscale. */
export const OVER_TAILSCALE = "[::1]";

const PHONE_THERE = "100.64.0.20";

const comesOver = (socket: Socket) =>
  Object.defineProperty(socket, "remoteAddress", { value: PHONE_THERE });

/** Takes the place of the system's network for both addresses, in this process alone. */
export function standInForTailscale(): void {
  const own: unknown = Reflect.get(Server.prototype, "listen");
  assert.ok(typeof own === "function");
  const listens = new Proxy(own, {
    apply: (listen, server, [port, host, ...rest]: unknown[]): unknown => {
      const there = host === TAILSCALE_HERE || host === OTHER_TAILSCALE;
      if (there && server instanceof Server) server.prependListener("connection", comesOver);
      return Reflect.apply(listen, server, [port, there ? "::1" : host, ...rest]);
    },
  });
  Reflect.set(Server.prototype, "listen", listens);
}
