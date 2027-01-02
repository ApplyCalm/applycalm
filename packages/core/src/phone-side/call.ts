// One call from the phone to the computer: it tries the ways there one after another (ways.ts) and
// goes on with the first where the computer that holds the right key answers.
import type { KeyPair, LinkCrypto } from "../phone-link/crypto.ts";
import { PhoneEnd } from "../phone-link/link.ts";
import type { Computer as Said, FromComputer, FromPhone } from "../phone-link/messages.ts";
import type { LinkEnding } from "../phone-link/refused.ts";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import type { Clock } from "./clock.ts";
import type { Kept } from "./kept.ts";
import type { PhoneLink } from "./phone-link.ts";
import { isTailscaleAddress } from "./private-addresses.ts";
import {
  type CallSocket,
  type Computer,
  type Dials,
  type Meets,
  type Way,
  waysTo,
} from "./ways.ts";

/**
 * How a call came to its end: no address answered, one answered without the computer's key, the
 * connection ended after it had opened, or one of the two apps is too old for the other.
 */
export type CallOver = "unreachable" | "wrongComputer" | "lost" | "updatePhone" | "updateComputer";

export interface CallEvents {
  /** Something took the call at an address, and knows nothing of this app yet. With `false` the call
   * is given up there, and no more is said of it. */
  readonly answered?: () => boolean;
  /** The computer answered at its address `host`, or through the server where there is none. */
  readonly opened: (host: string | undefined) => void;
  readonly heard: (message: FromComputer) => void;
  /** The server says that this app is too old for it. The call goes on with the addresses. */
  readonly tooOldForServer?: () => void;
  /** The server says to come back later, which it can do on an open call too. */
  readonly serverIsFull?: () => void;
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
  /** The way to ApplyCalm's own server, in a build that has its address. */
  readonly meets?: Meets | undefined;
  /** In place of the system's own WebSocket, for an app that can hold it to a longest message. */
  readonly dials?: Dials;
}

/**
 * Which app is too old, if that ended the call. The computer's key sealed what this app could not
 * read, so a later version of the computer wrote it, and the next call would end the same way.
 */
function outdated(why: LinkEnding): "updatePhone" | "updateComputer" | undefined {
  if (why === "notUnderstood") return "updatePhone";
  return why === "updatePhone" || why === "updateComputer" ? why : undefined;
}

/** WebSocket's own code for "try again later". */
const LATER = 1013;

/** What the events of one socket go to. */
interface Listening {
  readonly line: PhoneEnd;
  /** Something took the call. */
  readonly met: () => void;
  readonly closed: (code: number | undefined) => void;
  readonly leave: () => void;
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
    const { meets, dials } = this.#tools;
    this.#dial(waysTo(this.#parties.computer, meets, dials));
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

  #dial([way, ...others]: readonly Way[]): void {
    if (way === undefined) {
      this.#finish(this.#met ? "wrongComputer" : "unreachable");
      return;
    }
    const { own, computer } = this.#parties;
    const socket = way.open();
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
        this.#waitForMore(way, leave);
        this.#events.opened(way.host);
      },
      message: (message) => {
        if (left || this.#over) return;
        this.#waitForMore(way, leave);
        // At once, as the computer tells by it how old the person's presses are (phone-beat.ts).
        if (message.type === "beat") void Promise.allSettled([line.send(message)]);
        else this.#events.heard(message);
      },
      ended: (why) => leave(outdated(why)),
    });
    this.#line = line;
    this.#stopWaiting = this.#tools.clock.after(way.answerMs, () => leave());
    // The server takes every call, so there it says nothing of the computer.
    const met = () => {
      this.#met ||= way.host !== undefined;
    };
    // Any device at an address could close with the same code.
    const closed = (code: number | undefined) => {
      if (way.host === undefined && !left && !this.#over) {
        if (code === MEET_CLOSED.tooOld) this.#events.tooOldForServer?.();
        if (code === LATER) this.#events.serverIsFull?.();
      }
      leave();
    };
    this.#listen(socket, { line, met, closed, leave });
  }

  #waitForMore({ quietMs }: Way, leave: () => void): void {
    this.#stopWaiting();
    this.#stopWaiting = this.#tools.clock.after(quietMs, () => leave());
  }

  #listen(socket: CallSocket, { line, met, closed, leave }: Listening): void {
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
      met();
      if (this.#events.answered?.() === false) this.end();
      else then(line.start());
    });
    socket.addEventListener("message", ({ data }) => {
      if (data instanceof ArrayBuffer) then(line.receive(new Uint8Array(data)));
      else leave();
    });
    // What came before the close may still be waiting to be decrypted. An error comes with a close.
    socket.addEventListener("close", ({ code }) => {
      void work.then(() => closed(code));
    });
  }
}

/** Answers how to tell the computer, on `call`, what the phone's safe holds of it, if it took it: the
 * key at the server, which the computer waits with only then, and its address on Tailscale, which
 * its Settings waits for. Both are said on each connection, as a word can get lost. */
export function saysKept(
  link: Pick<PhoneLink, "ask" | "carries">,
  call: ComputerCall | undefined,
  { meet: key }: Pick<Said, "meet">,
): (held: Kept | undefined) => void {
  return (held) => {
    if (held === undefined) return;
    const { hosts, port } = held;
    if (hosts.some(isTailscaleAddress) && link.carries("confirmPlace"))
      void link.ask("confirmPlace", { hosts, port });
    if (key === undefined || key === null) return;
    // It fails only when the call is over, and the next one says it.
    void Promise.allSettled([(async () => call?.send({ type: "meetKept", key }))()]);
  };
}
