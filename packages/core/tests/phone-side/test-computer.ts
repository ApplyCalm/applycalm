// A computer for the phone's tests: the desktop's own listener on a real port, and the computer's
// end of the connection behind it. The test plays the person at the computer.
import { randomBytes, randomInt } from "node:crypto";
import { ComputerEnd } from "../../src/phone-link/link.ts";
import type { FromPhone } from "../../src/phone-link/messages.ts";
import type { Invite } from "../../src/phone-link/invite.ts";
import { Redacted } from "effect";
import type { MeetKey } from "@applycalm/server-contract/meeting";
import { MeetingLine } from "../../../../apps/desktop/src/main/meeting-line.ts";
import { PhoneListener } from "../../../../apps/desktop/src/main/phone-listener.ts";
import type { Caller, Visit } from "../../../../apps/desktop/src/main/phone-socket.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

export const HERE = "127.0.0.1";

export interface Guest {
  readonly key: Uint8Array;
  readonly end: LaterEnd;
  readonly heard: FromPhone[];
  /** Whether its connection is over. */
  gone: boolean;
}

/** Shorter than the limit of a test, which would end while its look went on and kept the run open. */
const IN_VAIN_MS = 15_000;

/** Waits until `look` finds something, and fails once it waited in vain. */
export async function until<T>(
  look: () => T | undefined | false,
  signal?: AbortSignal,
): Promise<T> {
  const end = performance.now() + IN_VAIN_MS;
  for (;;) {
    signal?.throwIfAborted();
    const found = look();
    if (found !== undefined && found !== false) return found;
    if (performance.now() > end) throw new Error(`Nothing came of ${look.toString()}`);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/** A computer of a later version, which can say what this phone app does not know. */
class LaterEnd extends ComputerEnd {
  say(message: object): Promise<void> {
    return this.post({ kind: "json", bytes: new TextEncoder().encode(JSON.stringify(message)) });
  }
}

export class TestComputer {
  readonly own = nodeCrypto.newKeyPair();
  /** Every phone that got through the handshake, the latest last. */
  readonly guests: Guest[] = [];
  readonly faults: unknown[] = [];
  /** How many connections came, also those that got nowhere. */
  calls = 0;
  #port = 0;
  #line: MeetingLine | undefined;
  readonly #hears = {
    failed: (error: unknown) => this.faults.push(error),
    meet: (caller: Caller) => this.#meet(caller),
  };
  readonly #listener = new PhoneListener(this.#hears);

  #meet({ wire, known }: Caller): Visit {
    this.calls += 1;
    let guest: Guest | undefined;
    const end: LaterEnd = new LaterEnd(nodeCrypto, this.own, wire, {
      opened: (key) => {
        known();
        guest = { key, end, heard: [], gone: false };
        this.guests.push(guest);
      },
      message: (message) => guest?.heard.push(message),
      ended: () => undefined,
    });
    return {
      receive: (frame) => end.receive(frame),
      late: () => end.end(),
      gone: () => {
        end.end();
        if (guest !== undefined) guest.gone = true;
      },
    };
  }

  /** Waits for the phone at the server at `address` too, or with another `key` from now on. */
  waitsAt(address: string, key: MeetKey): void {
    if (this.#line === undefined)
      this.#line = new MeetingLine({
        server: { address, version: "1.2.3" },
        key,
        ...this.#hears,
        changed: () => undefined,
      });
    else this.#line.use(key);
  }

  get place() {
    return { hosts: [HERE], port: this.#port };
  }

  /** Opens on the port it had, or on a free one. */
  async open(): Promise<void> {
    do if (this.#port === 0) this.#port = randomInt(20_000, 32_000);
    while ((await this.#listener.listen([HERE], this.#port)).hosts.length === 0 && this.#missed());
  }

  #missed(): boolean {
    this.#port = 0;
    return true;
  }

  /** Leaves its network. It still waits at the server, where it does. */
  leaveHome(): void {
    this.#listener.close();
  }

  close(): void {
    this.#listener.close();
    this.#line?.close();
  }

  invite(): Invite {
    const code = Redacted.make(randomBytes(16).toString("base64url"));
    return { ...this.place, key: this.own.publicKey, code };
  }

  /** The phone that got through last, once there are `count` of them. */
  guest(count = 1, signal?: AbortSignal): Promise<Guest> {
    return until(() => (this.guests.length >= count ? this.guests.at(-1) : undefined), signal);
  }
}
