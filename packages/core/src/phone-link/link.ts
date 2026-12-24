// The encrypted connection between a phone and the computer, from its first message to its end. It
// knows no socket: the caller hands it each message that arrives and gives it a way to send one.
import { Channel, type Packed, partsOf } from "./channel.ts";
import type { KeyPair, LinkCrypto } from "./crypto.ts";
import {
  checkHello,
  type FromComputer,
  type FromPhone,
  type NotAllowed,
  OUR_HELLO,
  type Computer,
  readFromComputer,
  readFromPhone,
  readPairAsk,
  writeFromComputer,
  writeFromPhone,
} from "./messages.ts";
import { answerHandshake, NOTHING, type Session, startHandshake } from "./noise.ts";
import { type LinkEnding, LinkRefused } from "./refused.ts";

/** The socket below the connection. Each call sends one binary message. */
export interface Wire {
  readonly send: (frame: Uint8Array) => void;
  readonly close: () => void;
}

export interface LinkEvents<In> {
  /** The other side holds `theirKey`, and the two apps understand each other. */
  readonly opened: (theirKey: Uint8Array) => void;
  readonly message: (message: In) => void;
  /** This side refused what it heard and closed the wire. Nothing is said when the caller ends it. */
  readonly ended: (why: LinkEnding) => void;
}

/** The longest message each side takes. The desktop's longest call holds 100 comments on a CV. */
const FROM_PHONE_MAX = 1024 * 1024;
const FROM_COMPUTER_MAX = 4 * 1024 * 1024;
/** The longest from anyone the person has not allowed: a hello, or a code and a name. */
const STRANGER_MAX = 1024;

const PROLOGUE = new TextEncoder().encode("ApplyCalm phone link");
/** The two messages of the handshake carry no payload, so each has one length. */
const FIRST_BYTES = 96;
const SECOND_BYTES = 48;

interface Shaken {
  readonly session: Session;
  readonly theirKey: Uint8Array;
}

function checkLength(frame: Uint8Array, length: number): void {
  if (frame.length !== length) throw new LinkRefused({ why: "handshake" });
}

/** Runs steps in the order they were given, each after the one before it has ended. */
class Turns {
  #last: Promise<unknown> = Promise.resolve();

  run(step: () => Promise<void>): Promise<void> {
    const turn = this.#last.then(step);
    // Whoever gave the step hears of its failure. The next step must still run, to see the end.
    this.#last = Promise.allSettled([turn]);
    return turn;
  }
}

type Stage = "handshake" | "hello" | "open" | "ended";

/** What the two sides share. Any refusal ends the connection, and nothing is sent or heard after. */
abstract class LinkEnd<In> {
  readonly #wire: Wire;
  readonly #events: LinkEvents<In>;
  readonly #arriving = new Turns();
  readonly #leaving = new Turns();
  #stage: Stage = "handshake";
  #channel: Channel | undefined;
  #theirKey: Uint8Array = NOTHING;

  constructor(wire: Wire, events: LinkEvents<In>) {
    this.#wire = wire;
    this.#events = events;
  }

  protected abstract readonly them: "phone" | "computer";
  protected abstract shake(frame: Uint8Array): Promise<Shaken>;
  /** The longest message this side takes now, and the longest the other side ever takes. */
  protected abstract limit(): number;
  protected abstract readonly theirLimit: number;
  protected abstract read(packed: Packed): In;

  /** Takes the next message from the wire. It fails only on a fault of this app's own. */
  receive(frame: Uint8Array): Promise<void> {
    return this.inTurn(() => this.#take(frame));
  }

  /** Ends the connection from this side. */
  end(): void {
    if (this.#hasEnded()) return;
    this.#stage = "ended";
    this.#channel = undefined;
    this.#wire.close();
  }

  protected inTurn(step: () => Promise<void>): Promise<void> {
    return this.#arriving.run(() => this.#unlessRefused(step));
  }

  protected sendOnWire(frame: Uint8Array): void {
    if (!this.#hasEnded()) this.#wire.send(frame);
  }

  /** Seals `packed` and sends it, after everything given before it. */
  protected post(packed: Packed): Promise<void> {
    if (this.#stage !== "open") throw new Error("The connection is not open.");
    if (packed.bytes.length > this.theirLimit)
      throw new Error("The message is longer than the other side takes.");
    return this.#say(packed);
  }

  #hasEnded(): boolean {
    return this.#stage === "ended";
  }

  async #unlessRefused(step: () => Promise<void>): Promise<void> {
    if (this.#hasEnded()) return;
    try {
      await step();
    } catch (error) {
      const endedBefore = this.#hasEnded();
      this.end();
      if (!(error instanceof LinkRefused)) throw error;
      if (!endedBefore) this.#events.ended(error.why);
    }
  }

  #open(): Channel {
    if (this.#channel === undefined) throw new Error("The connection has no keys.");
    return this.#channel;
  }

  #say(packed: Packed): Promise<void> {
    const channel = this.#open();
    return this.#leaving.run(() =>
      this.#unlessRefused(async () => {
        for (const part of partsOf(packed)) {
          if (this.#hasEnded()) return;
          this.sendOnWire(await channel.seal(part));
        }
      }),
    );
  }

  async #take(frame: Uint8Array): Promise<void> {
    if (this.#stage === "handshake") return this.#meet(frame);
    const greeting = this.#stage === "hello";
    const packed = await this.#open().open(frame, this.limit());
    if (packed === undefined || this.#hasEnded()) return;
    if (greeting) await this.#greet(packed);
    else this.#events.message(this.read(packed));
  }

  async #meet(frame: Uint8Array): Promise<void> {
    const { session, theirKey } = await this.shake(frame);
    if (this.#hasEnded()) return;
    this.#channel = new Channel(session);
    this.#theirKey = theirKey;
    this.#stage = "hello";
    if (this.them === "computer") await this.#say(OUR_HELLO);
  }

  /** The computer answers a hello also when it then refuses it, so the phone can say why too. */
  async #greet(packed: Packed): Promise<void> {
    if (this.them === "phone") await this.#say(OUR_HELLO);
    if (this.#hasEnded()) return;
    checkHello(packed, this.them);
    this.#stage = "open";
    this.#events.opened(this.#theirKey);
  }
}

/** The phone's end. It calls the computer whose key was in the QR code, and no other. */
export class PhoneEnd extends LinkEnd<FromComputer> {
  readonly #crypto: LinkCrypto;
  readonly #keys: { readonly own: KeyPair; readonly theirKey: Uint8Array };
  #finish: ((second: Uint8Array) => Promise<{ readonly session: Session }>) | undefined;
  protected readonly them = "computer";
  protected readonly theirLimit = FROM_PHONE_MAX;

  constructor(
    crypto: LinkCrypto,
    keys: { readonly own: KeyPair; readonly theirKey: Uint8Array },
    wire: Wire,
    events: LinkEvents<FromComputer>,
  ) {
    super(wire, events);
    this.#crypto = crypto;
    this.#keys = keys;
  }

  /** Starts the handshake, once the wire is open. */
  start(): Promise<void> {
    return this.inTurn(async () => {
      const side = { ...this.#keys, prologue: PROLOGUE };
      const { first, finish } = await startHandshake(this.#crypto, side, NOTHING);
      this.#finish = finish;
      this.sendOnWire(first);
    });
  }

  send(message: FromPhone): Promise<void> {
    return this.post(writeFromPhone(message));
  }

  protected async shake(frame: Uint8Array): Promise<Shaken> {
    checkLength(frame, SECOND_BYTES);
    if (this.#finish === undefined) throw new LinkRefused({ why: "handshake" });
    const { session } = await this.#finish(frame);
    return { session, theirKey: this.#keys.theirKey };
  }

  protected limit(): number {
    return FROM_COMPUTER_MAX;
  }

  protected read(packed: Packed): FromComputer {
    return readFromComputer(packed);
  }
}

/**
 * The computer's end. Until `allow` it hears nothing from the phone but a code and a name, and says
 * nothing but how the pairing stands.
 */
export class ComputerEnd extends LinkEnd<FromPhone> {
  readonly #crypto: LinkCrypto;
  readonly #own: KeyPair;
  #allowed = false;
  protected readonly them = "phone";
  protected readonly theirLimit = FROM_COMPUTER_MAX;

  constructor(crypto: LinkCrypto, own: KeyPair, wire: Wire, events: LinkEvents<FromPhone>) {
    super(wire, events);
    this.#crypto = crypto;
    this.#own = own;
  }

  /** The person allowed the phone that holds the key `opened` named, now or before. */
  allow(computer: Computer): Promise<void> {
    const told = this.post(writeFromComputer({ type: "pair", state: "allowed", ...computer }));
    this.#allowed = true;
    return told;
  }

  /** Tells a phone the person has not allowed how its pairing stands. */
  answerPairing(answer: NotAllowed): Promise<void> {
    return this.post(writeFromComputer(answer));
  }

  send(message: Exclude<FromComputer, { readonly type: "pair" }>): Promise<void> {
    if (!this.#allowed) throw new Error("The person has not allowed this phone.");
    return this.post(writeFromComputer(message));
  }

  protected async shake(frame: Uint8Array): Promise<Shaken> {
    checkLength(frame, FIRST_BYTES);
    const side = { own: this.#own, prologue: PROLOGUE };
    const { session, theirKey, second } = await answerHandshake(this.#crypto, side, frame, NOTHING);
    this.sendOnWire(second);
    return { session, theirKey };
  }

  protected limit(): number {
    return this.#allowed ? FROM_PHONE_MAX : STRANGER_MAX;
  }

  protected read(packed: Packed): FromPhone {
    return this.#allowed ? readFromPhone(packed) : readPairAsk(packed);
  }
}
