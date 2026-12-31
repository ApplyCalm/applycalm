// Where phones connect: a server on each address of phone-addresses.ts, all on one port. It has
// a port and rules of its own, apart from the agent's tools (harness-bridge, tools/server.ts).
// T3 Code opens its private listeners the same way (PrivateNetworkListener.ts).
import { createServer, type IncomingMessage, type Server } from "node:http";
import { type AddressInfo, isIPv6, type Socket } from "node:net";
import { type WebSocket, WebSocketServer } from "@effect/platform-node/NodeWS";
import type { Wire } from "@applycalm/core/phone-link/link";
import type { Place } from "@applycalm/core/phone-link/messages";
import { isNearby } from "./phone-addresses.ts";

/** How long a caller has to show that it is a phone the person knows, or holds the code. */
export const STRANGER_MS = 5000;
/** The most callers not yet known at once. One more takes the place of the oldest. */
export const MOST_STRANGERS = 8;
/** How long the other side has to answer a close before the socket is cut. */
const CLOSE_MS = 1000;
/** The longest message of the encrypted connection, one part of it (channel.ts). */
const FRAME_MAX = 65_535;
/** The most that may wait for a slow phone: twice the longest message a phone takes. */
const WAITING_MAX = 8 * 1024 * 1024;
const KEEP_ALIVE_MS = 30_000;
/** How many times in a row a phone may give no sign of life. */
export const MOST_SILENT = 3;

export interface Caller {
  readonly wire: Wire;
  /** Ends the caller's five seconds, once it is known or the person is asked about it. */
  readonly known: () => void;
}

/** What a connection does with what its caller sends. */
export interface Visit {
  /** Takes one message, and ends once it is dealt with. The next one is read after that. */
  readonly receive: (frame: Uint8Array) => Promise<void>;
  /** The five seconds are over and the caller is still not known. */
  readonly late: () => void;
  readonly gone: () => void;
}

interface ListenerOptions {
  readonly meet: (caller: Caller) => Visit;
  /** Hears an error of the app's own, or of the system's. */
  readonly failed: (error: unknown) => void;
}

/** How opening the servers went. An address the system no longer has is in neither. */
export interface Opened {
  readonly hosts: readonly string[];
  /** Addresses where another program holds the port, or the system keeps it for itself. */
  readonly taken: readonly string[];
}

const codeOf = (error: Error): unknown => ("code" in error ? error.code : undefined);

/** A page in a browser names its site here. A phone names nothing, or on Android this server. */
const isOwnOrigin = ({ headers }: IncomingMessage, { address, port }: AddressInfo): boolean =>
  headers.origin === undefined ||
  headers.origin === `http://${isIPv6(address) ? `[${address}]` : address}:${port}`;

export class PhoneListener {
  readonly #options: ListenerOptions;
  readonly #servers = new Map<string, Server>();
  /** What it was last told to listen on, in the order a phone tries them. */
  #addresses: readonly string[] = [];
  #port = 0;
  readonly #sockets = new Map<Socket, string>();
  readonly #strangers = new Map<Socket, NodeJS.Timeout>();
  readonly #visits = new Map<Socket, Visit>();
  /** What asks each phone for a sign of life. */
  readonly #asks = new Set<() => void>();
  readonly #upgrades = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    perMessageDeflate: false,
    maxPayload: FRAME_MAX,
  });

  constructor(options: ListenerOptions) {
    this.#options = options;
  }

  /** Where a phone finds this computer now. */
  get place(): Place {
    return { hosts: this.#hosts(), port: this.#port };
  }

  /** Listens on `port` of exactly these addresses from now on. */
  async listen(addresses: readonly string[], port: number): Promise<Opened> {
    for (const address of this.#servers.keys())
      if (!addresses.includes(address) || this.#port !== port) this.#shut(address);
    this.#port = port;
    this.#addresses = addresses;
    const taken: string[] = [];
    for (const address of addresses) {
      if (this.#servers.has(address)) continue;
      if ((await this.#open(address, port)) === "taken") taken.push(address);
    }
    return { hosts: this.#hosts(), taken };
  }

  /**
   * Asks every phone for a sign of life, and cuts off one that gave none. The socket of a phone that
   * lost its network can stay open for many minutes, and it would count as connected all that time.
   */
  asksPhones(): void {
    for (const ask of this.#asks) ask();
  }

  /** Stops listening and cuts every connection. */
  close(): void {
    for (const address of this.#servers.keys()) this.#shut(address);
  }

  /** The addresses it listens on now. One that came later keeps its place in the order. */
  #hosts(): string[] {
    return this.#addresses.filter((address) => this.#servers.has(address));
  }

  #shut(address: string): void {
    this.#servers.get(address)?.close();
    this.#servers.delete(address);
    for (const [socket, at] of this.#sockets) if (at === address) socket.destroy();
  }

  #open(address: string, port: number): Promise<"open" | "taken" | "gone"> {
    const server = createServer({ maxHeaderSize: 4096, headersTimeout: STRANGER_MS });
    // The port answers a phone's connection and nothing else.
    server.on("request", (_, response) =>
      response.writeHead(426, { connection: "close", upgrade: "websocket" }).end(),
    );
    server.on("connection", (socket) => this.#arrive(socket, address));
    server.on("upgrade", (request, _, head) => this.#upgrade(request, head));
    return new Promise((resolve, reject) => {
      server.once("error", (error) => {
        const code = codeOf(error);
        // Windows answers EACCES for a port it keeps for itself.
        if (code === "EADDRINUSE" || code === "EACCES") resolve("taken");
        else if (code === "EADDRNOTAVAIL") resolve("gone");
        else reject(error);
      });
      server.listen(port, address, () => {
        server.removeAllListeners("error");
        // A call the system could not take, such as with too many files open. The server goes on.
        server.on("error", this.#options.failed);
        this.#servers.set(address, server);
        resolve("open");
      });
    });
  }

  #arrive(socket: Socket, address: string): void {
    if (!isNearby(socket.remoteAddress, address)) {
      socket.destroy();
      return;
    }
    const [oldest] = this.#strangers.keys();
    if (oldest !== undefined && this.#strangers.size >= MOST_STRANGERS) {
      // Its `close` comes later, and the next caller must not count it or end it again.
      this.#known(oldest);
      oldest.destroy();
    }
    socket.setKeepAlive(true, KEEP_ALIVE_MS);
    this.#sockets.set(socket, address);
    this.#strangers.set(
      socket,
      setTimeout(() => this.#late(socket), STRANGER_MS),
    );
    // Such as a caller that cuts off. Its `close`, which follows, is what counts here.
    socket.on("error", () => socket.destroy());
    socket.once("close", () => {
      this.#known(socket);
      this.#sockets.delete(socket);
      this.#visits.delete(socket);
    });
  }

  #known(socket: Socket): void {
    clearTimeout(this.#strangers.get(socket));
    this.#strangers.delete(socket);
  }

  #late(socket: Socket): void {
    const visit = this.#visits.get(socket);
    if (visit === undefined) socket.destroy();
    else visit.late();
  }

  #upgrade(request: IncomingMessage, head: Buffer): void {
    const { socket } = request;
    const at = socket.address();
    if (!("port" in at) || !isOwnOrigin(request, at)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    this.#upgrades.handleUpgrade(request, socket, head, (phone) => this.#welcome(phone, socket));
  }

  #welcome(phone: WebSocket, socket: Socket): void {
    const visit = this.#options.meet({
      wire: wireOf(phone),
      known: () => this.#known(socket),
    });
    this.#visits.set(socket, visit);
    let waiting = 0;
    const dealtWith = () => {
      waiting -= 1;
      if (waiting === 0) phone.resume();
    };
    phone.on("message", (data, isBinary) => {
      if (!isBinary || !(data instanceof Uint8Array)) {
        phone.terminate();
        return;
      }
      waiting += 1;
      phone.pause();
      void visit
        .receive(data)
        .catch((error: unknown) => {
          phone.terminate();
          this.#options.failed(error);
        })
        .finally(dealtWith);
    });
    let silent = 0;
    const ask = () => {
      // Nothing is read of a phone whose last message is still dealt with, its answers neither.
      if (waiting > 0) return;
      if (silent === MOST_SILENT) phone.terminate();
      else phone.ping();
      silent += 1;
    };
    this.#asks.add(ask);
    phone.on("pong", () => {
      silent = 0;
    });
    // Such as a message over the limit. The socket closes after it, and `gone` hears that.
    phone.on("error", () => phone.terminate());
    phone.on("close", () => {
      this.#asks.delete(ask);
      visit.gone();
    });
  }
}

function wireOf(phone: WebSocket): Wire {
  return {
    send: (frame) => {
      phone.send(frame);
      if (phone.bufferedAmount > WAITING_MAX) phone.terminate();
    },
    close: () => {
      // What was sent before still leaves, such as the word that a phone is refused.
      phone.close();
      const cut = setTimeout(() => phone.terminate(), CLOSE_MS);
      phone.once("close", () => clearTimeout(cut));
      phone.resume();
    },
  };
}
