// A phone for the tests: the phone's end of the encrypted connection over a real WebSocket, with
// what it hears kept in order.
import { once } from "node:events";
import { WebSocket } from "@effect/platform-node/NodeWS";
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import type { Invite } from "@applycalm/core/phone-link/invite";
import { type LinkEvents, PhoneEnd } from "@applycalm/core/phone-link/link";
import type { FromComputer, FromPhone } from "@applycalm/core/phone-link/messages";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";

type Heard =
  | FromComputer
  | { readonly type: "opened" }
  | { readonly type: "ended"; readonly why: Parameters<LinkEvents<FromComputer>["ended"]>[0] }
  | { readonly type: "closed" };

/** A phone that is paired already, so it asks for nothing. */
export type KnownPhone = Omit<ScriptedPhone, "ask">;

export interface ScriptedPhone {
  readonly own: KeyPair;
  /** What it hears next, waiting for it when nothing is left. */
  readonly next: () => Promise<Heard>;
  readonly send: (message: FromPhone) => Promise<void>;
  /** Sends the code it read, and what it calls itself. */
  readonly ask: (name: string, code?: Invite["code"]) => Promise<void>;
  readonly leave: () => void;
  /** Hears nothing and answers nothing from now on, while its connection stands. */
  readonly losesNetwork: () => void;
}

/** What `wait` gives, or a failure when it takes too long, so a broken test ends. */
export async function inTime<T>(wait: Promise<T>): Promise<T> {
  // Its clock is the system's own, which a test that mocks setTimeout does not hold.
  const late = once(AbortSignal.timeout(20_000), "abort").then(() => {
    throw new Error("Nothing came within 20 seconds");
  });
  return Promise.race([wait, late]);
}

/**
 * What the phone hears next, past what the computer says again every ten seconds: the digits while
 * the person is asked about the phone, or the list once they allowed it.
 */
export async function hearsPast(
  again: "digits" | "list",
  phone: Pick<ScriptedPhone, "next">,
): Promise<Heard> {
  for (;;) {
    const heard = await phone.next();
    const digits = heard.type === "pair" && heard.state === "waiting";
    if (!(again === "digits" ? digits : heard.type === "needsYou")) return heard;
  }
}

/** Keeps what comes until somebody asks for it. */
export function inOrder<T>() {
  const kept: T[] = [];
  let more = Promise.withResolvers<void>();
  return {
    put: (item: T) => {
      kept.push(item);
      more.resolve();
      more = Promise.withResolvers();
    },
    next: async (): Promise<T> => {
      for (;;) {
        const first = kept.shift();
        if (first !== undefined) return first;
        await inTime(more.promise);
      }
    },
  };
}

/**
 * Calls the computer of `invite`. A phone that calls again gives the key it had. It says its first
 * word once `ready` is over.
 */
export function scriptedPhone(
  invite: Invite,
  own = nodeCrypto.newKeyPair(),
  ready: Promise<void> = Promise.resolve(),
): ScriptedPhone {
  const [host] = invite.hosts;
  const socket = new WebSocket(`ws://${host}:${invite.port}`);
  const phone = phoneOver(socket, { own, theirKey: invite.key }, ready);
  return {
    ...phone,
    ask: (name, code = invite.code) => phone.send({ type: "pair", code, name }),
  };
}

/** A phone on `socket`, which leads to the computer that holds `theirKey`. */
export function phoneOver(
  socket: WebSocket,
  { own, theirKey }: { readonly own: KeyPair; readonly theirKey: Uint8Array },
  ready: Promise<void> = Promise.resolve(),
): KnownPhone {
  const heard = inOrder<Heard>();
  const wire = { send: (frame: Uint8Array) => socket.send(frame), close: () => socket.close() };
  const end = new PhoneEnd(nodeCrypto, { own, theirKey }, wire, {
    opened: () => heard.put({ type: "opened" }),
    message: heard.put,
    ended: (why) => heard.put({ type: "ended", why }),
  });
  let work: Promise<unknown> = Promise.resolve();
  // A test that waits for the next thing fails on a fault of the phone's own.
  const then = (step: Promise<void>) => {
    work = Promise.all([work, step]);
  };
  socket.on("open", () => then(ready.then(() => end.start())));
  socket.on("message", (data) => {
    if (data instanceof Uint8Array) then(end.receive(data));
  });
  // A refused call is an error and then a close, and the close is what the tests look for.
  socket.on("error", () => undefined);
  socket.on("close", () => {
    end.end();
    heard.put({ type: "closed" });
  });
  return {
    own,
    next: async () => {
      const next = await heard.next();
      await work;
      return next;
    },
    send: (message) => end.send(message),
    leave: () => socket.terminate(),
    losesNetwork: () => socket.pause(),
  };
}
