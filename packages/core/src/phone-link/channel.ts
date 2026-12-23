// Whole messages over Noise's transport messages (§7.3). A message longer than one of those goes
// in parts, one straight after another. Noise counts them and never sends the count, so a part
// that was changed, repeated, left out, moved or recorded earlier does not open.
import { join, NOISE_MESSAGE_MAX, NOTHING, type Session, TAG_BYTES } from "./noise.ts";
import { LinkRefused } from "./refused.ts";

const KINDS = ["json", "picture"] as const;

/** One message before it is sealed, or after its last part opened. */
export interface Packed {
  readonly kind: (typeof KINDS)[number];
  readonly bytes: Uint8Array;
}

/** A part's first byte is its kind's place in `KINDS`, with this added when another part follows. */
const MORE = 2;
/** The bytes of a message that each part but the last holds. */
export const PART_BYTES = NOISE_MESSAGE_MAX - TAG_BYTES - 1;

/** `packed` cut into the parts `Channel.seal` takes, in the order they must go. */
export function partsOf({ kind, bytes }: Packed): Uint8Array[] {
  const count = Math.max(1, Math.ceil(bytes.length / PART_BYTES));
  return Array.from({ length: count }, (_, at) => {
    const more = at + 1 < count ? MORE : 0;
    const from = at * PART_BYTES;
    return join(Uint8Array.of(KINDS.indexOf(kind) + more), bytes.subarray(from, from + PART_BYTES));
  });
}

/** What a part says about itself, or a refusal of one this side could not have written. */
function readPart(part: Uint8Array) {
  const head = part[0] ?? KINDS.length + MORE;
  const more = head >= MORE;
  const kind = KINDS[more ? head - MORE : head];
  const bytes = part.subarray(1);
  // Only the last part may be short. Empty ones could otherwise arrive without end.
  if (kind === undefined || (more && bytes.length !== PART_BYTES))
    throw new LinkRefused({ why: "notUnderstood" });
  return { kind, more, bytes };
}

/** One connection after its handshake. A refusal is final: the caller must end the connection. */
export class Channel {
  readonly #session: Session;
  #parts: Uint8Array[] = [];
  #size = 0;
  #kind: Packed["kind"] | undefined;

  constructor(session: Session) {
    this.#session = session;
  }

  seal(part: Uint8Array): Promise<Uint8Array> {
    return this.#session.sending.seal(NOTHING, part);
  }

  /** The message `frame` completes, if it does, once no message of over `limit` bytes. */
  async open(frame: Uint8Array, limit: number): Promise<Packed | undefined> {
    if (frame.length > NOISE_MESSAGE_MAX) throw new LinkRefused({ why: "tooLarge" });
    const { kind, more, bytes } = readPart(await this.#session.receiving.open(NOTHING, frame));
    if (this.#kind !== undefined && kind !== this.#kind)
      throw new LinkRefused({ why: "notUnderstood" });
    this.#size += bytes.length;
    if (this.#size > limit) throw new LinkRefused({ why: "tooLarge" });
    this.#parts.push(bytes);
    this.#kind = kind;
    if (more) return undefined;
    const whole = { kind, bytes: join(...this.#parts) };
    this.#parts = [];
    this.#size = 0;
    this.#kind = undefined;
    return whole;
  }
}
