// ApplyCalm's own server for the tests, where a phone away from home and its computer meet
// (packages/server-contract, meeting.ts). It joins the two as the real one does, and can also hold
// back what a phone says, as a server that means harm could.
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage } from "node:http";
import { type WebSocket, WebSocketServer } from "@effect/platform-node/NodeWS";
import { VERSION_HEADER } from "@applycalm/server-contract/caller";
import { MEET_CLOSED, MEET_PATHS } from "@applycalm/server-contract/meeting";
import { inOrder } from "./scripted-phone.ts";

/** A computer that came to wait. */
export interface Waiting {
  readonly socket: WebSocket;
  /** The key that a phone needs to meet it. */
  readonly forPhone: string;
  readonly version: string | undefined;
}

export interface MeetingPlace {
  readonly address: string;
  /** The next computer that came, in order. */
  readonly computer: () => Promise<Waiting>;
  /** How many computers wait now. */
  readonly waiting: () => number;
  /** Keeps what the phones say from now on, until what this answers is called. */
  readonly holdBack: () => () => void;
  readonly close: () => Promise<void>;
}

const keyOf = ({ headers }: IncomingMessage) => headers.authorization?.replace("Bearer ", "") ?? "";
const versionOf = ({ headers }: IncomingMessage) => {
  const version = headers[VERSION_HEADER];
  return typeof version === "string" ? version : undefined;
};

const passes = (from: WebSocket, say: (data: Uint8Array) => void) =>
  from.on("message", (data) => {
    if (data instanceof Uint8Array) say(data);
  });

export async function meetingPlace(): Promise<MeetingPlace> {
  const server = createServer();
  const upgrades = new WebSocketServer({ noServer: true });
  const waiting = new Map<string, WebSocket>();
  const computers = inOrder<Waiting>();
  let held: (() => void)[] | undefined;

  const waits = (socket: WebSocket, request: IncomingMessage) => {
    const forPhone = createHash("sha256").update(keyOf(request)).digest("base64url");
    waiting.get(forPhone)?.close(MEET_CLOSED.replaced);
    waiting.set(forPhone, socket);
    socket.on("close", () => {
      if (waiting.get(forPhone) === socket) waiting.delete(forPhone);
    });
    computers.put({ socket, forPhone, version: versionOf(request) });
  };
  const comes = (phone: WebSocket, request: IncomingMessage) => {
    const key = keyOf(request);
    const computer = waiting.get(key);
    if (computer === undefined) return phone.close(MEET_CLOSED.nobody);
    waiting.delete(key);
    passes(computer, (data) => phone.send(data));
    passes(phone, (data) => {
      if (held === undefined) computer.send(data);
      else held.push(() => computer.send(data));
    });
    computer.on("close", () => phone.close(MEET_CLOSED.left));
    phone.on("close", () => computer.close(MEET_CLOSED.left));
  };
  server.on("upgrade", (request, socket, head) =>
    upgrades.handleUpgrade(request, socket, head, (one) => {
      one.on("error", () => one.terminate());
      if (request.url === MEET_PATHS.computer) waits(one, request);
      else if (request.url === MEET_PATHS.phone) comes(one, request);
      else one.terminate();
    }),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The server has no port.");
  return {
    address: `http://127.0.0.1:${at.port}`,
    computer: computers.next,
    waiting: () => waiting.size,
    holdBack: () => {
      const kept: (() => void)[] = [];
      held = kept;
      return () => {
        held = undefined;
        for (const say of kept) say();
      };
    },
    close: async () => {
      for (const socket of upgrades.clients) socket.terminate();
      server.close();
      await once(server, "close");
    },
  };
}
