// One call from the phone to the computer: it tries the computer's addresses one after another and
// goes on with the first where the computer that holds the right key answers.
import type { KeyPair, LinkCrypto } from "@applycalm/core/phone-link/crypto";
import { PhoneEnd } from "@applycalm/core/phone-link/link";
import type { FromComputer, FromPhone, Place } from "@applycalm/core/phone-link/messages";
import type { LinkEnding } from "@applycalm/core/phone-link/refused";
import type { Clock } from "./clock.ts";
import { isPrivateAddress } from "./private-addresses.ts";

/** How long an address has to answer. The next one is not called sooner, as the computer keeps
 * only the latest call of a phone. */
export const ANSWER_MS = 5000;
/** How long an open connection may be silent. The computer says its list, or the digits, again every
 * ten seconds, and a computer that went to sleep closes nothing. */
export const QUIET_MS = 35_000;

/** Where a computer is and the key it must hold. */
export interface Computer extends Place {
  readonly key: Uint8Array;
}

/**
 * How a call came to its end: no address answered, one answered without the computer's key, the
 * connection ended after it had opened, or one of the two apps is too old for the other.
 */
export type CallOver = "unreachable" | "wrongComputer" | "lost" | "updatePhone" | "updateComputer";

interface CallEvents {
  readonly opened: (host: string) => void;
  readonly heard: (message: FromComputer) => void;
  /** Said once, and never after `end`. */
  readonly over: (why: CallOver) => void;
}

interface Parties {
  readonly own: KeyPair;
  readonly computer: Computer;
}

export interface CallTools {
  readonly crypto: LinkCrypto;
  readonly clock: Clock;
}

/** Where the computer answers at `host`. An IPv6 address needs brackets before a port. */
export const urlOf = (host: string, port: number): string =>
  `ws://${host.includes(":") ? `[${host}]` : host}:${port}`;

/**
 * Which app is too old, if that ended the call. The computer's key sealed what this app could not
 * read, so a later version of the computer wrote it, and the next call would end the same way.
 */
function outdated(why: LinkEnding): "updatePhone" | "updateComputer" | undefined {
  if (why === "notUnderstood") return "updatePhone";
  return why === "updatePhone" || why === "updateComputer" ? why : undefined;
}

export class ComputerCall {
  readonly #tools: CallTools;
  readonly #parties: Parties;
  readonly #events: CallEvents;
  #line: PhoneEnd | undefined;
  #stopWaiting: () => void = () => undefined;
  /** Whether anything took a call, so "nobody is there" would be wrong. */
  #met = false;
  #over = false;

  constructor(tools: CallTools, parties: Parties, events: CallEvents) {
    this.#tools = tools;
    this.#parties = parties;
    this.#events = events;
  }

  start(): void {
    this.#dial(this.#parties.computer.hosts.filter(isPrivateAddress));
  }

  send(message: FromPhone): Promise<void> {
    if (this.#line === undefined) throw new Error("The call has not begun.");
    return this.#line.send(message);
  }

  /** Ends the call, and asks a computer that may just have allowed this phone to remove it again. */
  async unpair(): Promise<void> {
    this.#over = true;
    this.#stopWaiting();
    // It fails before the connection is open, and then the computer never heard of the phone.
    await Promise.allSettled([(async () => this.send({ type: "unpair" }))()]);
    this.#line?.end();
  }

  /** Ends the call from the phone. */
  end(): void {
    this.#over = true;
    this.#stopWaiting();
    this.#line?.end();
  }

  #finish(why: CallOver): void {
    this.end();
    this.#events.over(why);
  }

  #dial([host, ...others]: readonly string[]): void {
    if (host === undefined) {
      this.#finish(this.#met ? "wrongComputer" : "unreachable");
      return;
    }
    const { own, computer } = this.#parties;
    const socket = new WebSocket(urlOf(host, computer.port));
    socket.binaryType = "arraybuffer";
    let [opened, left] = [false, false];
    const leave = (why?: CallOver) => {
      if (left || this.#over) return;
      left = true;
      this.#stopWaiting();
      line.end();
      if (why !== undefined) this.#finish(why);
      else if (opened) this.#finish("lost");
      else this.#dial(others);
    };
    const wire = {
      // A copy, as a browser's types take no frame that could lie in shared memory.
      send: (frame: Uint8Array) => socket.send(new Uint8Array(frame)),
      close: () => socket.close(),
    };
    const line = new PhoneEnd(this.#tools.crypto, { own, theirKey: computer.key }, wire, {
      opened: () => {
        if (left || this.#over) return;
        opened = true;
        this.#waitForMore(leave);
        this.#events.opened(host);
      },
      message: (message) => {
        if (left || this.#over) return;
        this.#waitForMore(leave);
        this.#events.heard(message);
      },
      ended: (why) => leave(outdated(why)),
    });
    this.#line = line;
    this.#stopWaiting = this.#tools.clock.after(ANSWER_MS, () => leave());
    this.#listen(socket, line, leave);
  }

  #waitForMore(leave: () => void): void {
    this.#stopWaiting();
    this.#stopWaiting = this.#tools.clock.after(QUIET_MS, leave);
  }

  #listen(socket: WebSocket, line: PhoneEnd, leave: () => void): void {
    let work: Promise<unknown> = Promise.resolve();
    // A step fails only on a fault of this app's own, and has then closed the socket.
    const then = (step: Promise<void>) => {
      // Its own result is dropped, as each would hold every one before it.
      work = Promise.allSettled([work, step]).then(() => undefined);
    };
    socket.addEventListener("open", () => {
      // Android goes on connecting after a hang-up, so a socket the phone left can still open.
      if (this.#over || this.#line !== line) {
        socket.close();
        return;
      }
      this.#met = true;
      then(line.start());
    });
    socket.addEventListener("message", ({ data }) => {
      if (data instanceof ArrayBuffer) then(line.receive(new Uint8Array(data)));
      else leave();
    });
    // What came before the close may still be waiting to be decrypted. An error comes with a close.
    socket.addEventListener("close", () => void work.then(() => leave()));
  }
}
