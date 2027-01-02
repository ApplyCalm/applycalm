// This computer's place at ApplyCalm's own server for one phone (packages/server-contract,
// meeting.ts). One socket waits there. The phone's first message says that it came, and once the
// phone is let in, the next socket waits, so a phone that loses its network finds one again.
import {
  MEET_CLOSED,
  MEET_MESSAGE_MAX,
  MEET_PATHS,
  MEET_PING_MS,
  type MeetKey,
} from "@applycalm/server-contract/meeting";
import { VERSION_HEADER } from "@applycalm/server-contract/caller";
import { WebSocket } from "@effect/platform-node/NodeWS";
import { Redacted } from "effect";
import { type Caller, readsPhone, type Visit, wireOf } from "./phone-socket.ts";

/** How long a phone has from its first message until it is let in. */
export const MEETS_MS = 5000;
/** How long the server has to open a socket. */
const OPENS_MS = 10_000;
/** The first wait before another try, and the longest. Each one doubles, and is up to half shorter or
 * longer, so not every computer comes at once after the server was away. */
const [FIRST_MS, LONGEST_MS] = [2000, 5 * 60_000];
/** Two computers that hold one copy of the data would else push each other out without an end. */
const REPLACED_MS = 10 * 60_000;
/** WebSocket's own code for "try again later". A full server opens a socket before it says so. */
const FULL = 1013;
/** A server that was silent for so long is gone, or this computer slept. */
export const SILENT_MS = 2.5 * MEET_PING_MS;

export interface AtServer {
  readonly address: string;
  /** The version of this app. */
  readonly version: string;
}

/** How a line stands. `calling` is a first try or one after a socket dropped, and `away` one that no
 * server answered or took. */
type LineState = "calling" | "waits" | "away" | "replaced" | "outdated";

interface LineOptions {
  readonly server: AtServer;
  readonly key: MeetKey;
  readonly meet: (caller: Caller) => Visit;
  readonly failed: (error: unknown) => void;
  /** Hears that `state` is another one now. */
  readonly changed: () => void;
}

/** The socket on which the phone is to come, until it is let in. */
interface Next {
  readonly socket: WebSocket;
  /** When the server gave the last sign of life. */
  sign: number;
  /** Whether the server took it. */
  opened: boolean;
  /** Whether the phone spoke. */
  came: boolean;
}

export class MeetingLine {
  readonly #options: LineOptions;
  /** Every socket that is not closed yet, those of a phone that was let in too. */
  readonly #sockets = new Set<WebSocket>();
  #next: Next | undefined;
  #key: MeetKey;
  #tries = 0;
  #again: NodeJS.Timeout | undefined;
  #closed = false;
  #state: LineState = "calling";

  constructor(options: LineOptions) {
    this.#options = options;
    this.#key = options.key;
    this.#open();
  }

  get state(): LineState {
    return this.#state;
  }

  #stands(state: LineState): void {
    if (state === this.#state) return;
    this.#state = state;
    this.#options.changed();
  }

  /** Waits with `key` from now on. A phone that came with the one before stays connected. */
  use(key: MeetKey): void {
    this.#key = key;
    this.#anew();
  }

  /** Leaves the server, and cuts off the phone that came this way. A socket that closes already has
   * its last word on the way, and ends within a second (phone-socket.ts). */
  close(): void {
    this.#closed = true;
    clearTimeout(this.#again);
    for (const socket of this.#sockets)
      if (socket.readyState !== WebSocket.CLOSING) socket.terminate();
  }

  /** Drops a socket the server forgot, such as one from before this computer slept. */
  look(): void {
    const next = this.#next;
    if (next !== undefined && !next.came && Date.now() - next.sign > SILENT_MS)
      next.socket.terminate();
  }

  /** Comes again at once, as this computer has another network now. */
  hurry(): void {
    // An app too old for the server has neither, and does not come again.
    if (this.#next !== undefined || this.#again !== undefined) this.#anew();
  }

  /** Waits on a new socket. A phone that is just coming keeps its own, and the next one after it is
   * new by itself. */
  #anew(): void {
    const next = this.#next;
    if (this.#closed || next?.came === true) return;
    this.#tries = 0;
    this.#open();
    next?.socket.terminate();
  }

  #open(): void {
    clearTimeout(this.#again);
    this.#again = undefined;
    const { server } = this.#options;
    const socket = new WebSocket(
      `${server.address.replace(/^http/u, "ws")}${MEET_PATHS.computer}`,
      {
        headers: {
          authorization: `Bearer ${Redacted.value(this.#key)}`,
          [VERSION_HEADER]: server.version,
        },
        handshakeTimeout: OPENS_MS,
        maxPayload: MEET_MESSAGE_MAX,
        perMessageDeflate: false,
      },
    );
    const next: Next = { socket, sign: Date.now(), opened: false, came: false };
    this.#next = next;
    this.#sockets.add(socket);
    const alive = () => {
      next.sign = Date.now();
    };
    socket.on("open", () => {
      alive();
      next.opened = true;
      if (this.#next === next && !this.#closed) this.#stands("waits");
    });
    socket.on("ping", () => {
      alive();
      // It has held for a while, so the next wait is a short one again.
      this.#tries = 0;
    });
    this.#serve(next);
  }

  #serve(next: Next): void {
    const { socket } = next;
    let visit: Visit | undefined;
    let late: NodeJS.Timeout | undefined;
    // Only now, as of two connections of a phone the one that was met later counts (phone-guests.ts).
    const comes = (): Visit => {
      next.came = true;
      late = setTimeout(() => socket.terminate(), MEETS_MS);
      const known = () => {
        clearTimeout(late);
        if (this.#next === next) this.#joined();
      };
      return this.#options.meet({ wire: wireOf(socket), known, overTailscale: false });
    };
    const receive = (frame: Uint8Array) => (visit ??= comes()).receive(frame);
    const gone = () => {
      clearTimeout(late);
      visit?.gone();
    };
    readsPhone(socket, { receive, gone }, this.#options.failed);
    socket.on("close", (code) => {
      this.#sockets.delete(socket);
      if (this.#next === next) this.#ended(code, next);
    });
  }

  /** The phone was let in, and the next socket waits for its next call. */
  #joined(): void {
    this.#next = undefined;
    this.#tries = 0;
    if (!this.#closed) this.#open();
  }

  /** The socket closed before a phone was let in on it, though one may have `come`. */
  #ended(code: number, { opened, came }: Next): void {
    this.#next = undefined;
    if (this.#closed) return;
    // The server takes this version of the app no more, and a newer one is a new start of it.
    if (code === MEET_CLOSED.tooOld) return this.#stands("outdated");
    if (code === MEET_CLOSED.replaced) this.#stands("replaced");
    else this.#stands(opened && code !== FULL ? "calling" : "away");
    // The server is well then, and a phone that lost its network soon calls again.
    if (came || code === MEET_CLOSED.left) this.#tries = 0;
    const doubled = Math.min(FIRST_MS * 2 ** this.#tries, LONGEST_MS);
    this.#tries += 1;
    const wait = code === MEET_CLOSED.replaced ? REPLACED_MS : doubled * (0.5 + Math.random());
    this.#again = setTimeout(() => this.#open(), wait);
  }
}
