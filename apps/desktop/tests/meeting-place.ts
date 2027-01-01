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

/** What a phone, or another computer that is one, said of itself as it came. */
export type Came = IncomingMessage["headers"];

export interface MeetingPlace {
  readonly address: string;
  /** The next computer that came, in order. */
  readonly computer: () => Promise<Waiting>;
  /** The next phone that came, in order. */
  readonly phone: () => Promise<Came>;
  /** How many phones came until now. */
  readonly came: () => number;
  /** How many computers wait now. */
  readonly waiting: () => number;
  /** Keeps what the phones say from now on, until what this answers is called. */
  readonly holdBack: () => () => void;
  /** Every socket of a computer that is open now. */
  readonly lines: () => readonly WebSocket[];
  /** Closes each phone that comes from now on with `code`. */
  readonly refuse: (code: number) => void;
  /** Lets each phone that comes from now on wait for its computer, as the real one does for some
   * seconds. */
  readonly keepsPhones: () => void;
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

/** Who waits at the server, and how it joins a phone to its computer. */
function meetings() {
  const waiting = new Map<string, WebSocket>();
  const computers = inOrder<Waiting>();
  const phones = inOrder<Came>();
  let held: (() => void)[] | undefined;
  let refused: number | undefined;
  let keeps = false;
  let came = 0;
  const lines = new Set<WebSocket>();

  const waits = (socket: WebSocket, request: IncomingMessage) => {
    const forPhone = createHash("sha256").update(keyOf(request)).digest("base64url");
    waiting.get(forPhone)?.close(MEET_CLOSED.replaced);
    waiting.set(forPhone, socket);
    lines.add(socket);
    socket.on("close", () => {
      lines.delete(socket);
      if (waiting.get(forPhone) === socket) waiting.delete(forPhone);
    });
    computers.put({ socket, forPhone, version: versionOf(request) });
  };
  const comes = (phone: WebSocket, request: IncomingMessage) => {
    came += 1;
    phones.put(request.headers);
    if (refused !== undefined) return phone.close(refused);
    const key = keyOf(request);
    const computer = waiting.get(key);
    if (computer === undefined) return keeps ? undefined : phone.close(MEET_CLOSED.nobody);
    waiting.delete(key);
    passes(computer, (data) => phone.send(data));
    passes(phone, (data) => {
      if (held === undefined) computer.send(data);
      else held.push(() => computer.send(data));
    });
    computer.on("close", () => phone.close(MEET_CLOSED.left));
    phone.on("close", () => computer.close(MEET_CLOSED.left));
  };
  const holdBack = () => {
    const kept: (() => void)[] = [];
    held = kept;
    return () => {
      held = undefined;
      for (const say of kept) say();
    };
  };
  const refuse = (code: number) => {
    refused = code;
  };
  const keepsPhones = () => {
    keeps = true;
  };
  const more = { keepsPhones, lines: () => [...lines], waiting: () => waiting.size };
  const next = { came: () => came, computer: computers.next, phone: phones.next };
  return { waits, comes, holdBack, refuse, ...more, ...next };
}

export async function meetingPlace(): Promise<MeetingPlace> {
  // Nothing but meetings is here, and an app that asks for more is told so.
  const server = createServer((_request, response) => response.writeHead(404).end());
  const upgrades = new WebSocketServer({ noServer: true });
  const { waits, comes, ...place } = meetings();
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
    ...place,
    address: `http://127.0.0.1:${at.port}`,
    close: async () => {
      for (const socket of upgrades.clients) socket.terminate();
      if (!server.listening) return;
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };
}
