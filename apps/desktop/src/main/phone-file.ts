// A file a phone sends for a CV, put together from its parts in memory (ARCHITECTURE §8). Nothing
// the phone says of it is trusted: each part must follow the last, and together they must be as long
// as the first one said.
import { CV_FILE_BYTES_MAX, FILE_PART_BYTES } from "@applycalm/core/phone-link/cvs";
import { Schema } from "effect";
import { CvIdSchema, CvMarkSchema } from "../shared/cvs.ts";
import { FileName } from "../shared/import.ts";
import { Refused } from "./asker.ts";

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const BASE64_MAX = Math.ceil(FILE_PART_BYTES / 3) * 4;

/** The longest a whole file waits for its turn and is read. A read of the CV can wait all of it, and the
 * phone gives up on an answer after 30 seconds. */
export const CHECK_MS = 20_000;

/** One part of a file. Each says all of this again, so a part of another file never joins it. */
export const FilePart = Schema.Struct({
  /** The CV the file is for, as the phone showed it when the person picked the file. */
  id: CvIdSchema,
  mark: CvMarkSchema,
  name: FileName,
  /** How long the whole file is, and how much of it went before this part. */
  size: Count,
  from: Count,
  bytes: Schema.String.check(Schema.isMaxLength(BASE64_MAX)).pipe(
    Schema.decodeTo(Schema.Uint8ArrayFromBase64),
    // The last letters of base64 leave room for a byte or two more.
    Schema.check(Schema.makeFilter((bytes) => bytes.length <= FILE_PART_BYTES)),
  ),
});
type FilePart = typeof FilePart.Type;

interface Held extends Pick<FilePart, "id" | "mark" | "name"> {
  readonly bytes: Uint8Array;
  filled: number;
}

const isOf = (held: Held, part: FilePart) =>
  held.id === part.id &&
  held.mark === part.mark &&
  held.name === part.name &&
  held.bytes.length === part.size &&
  held.filled === part.from;

/** The one file a connection is sending. It is dropped with the connection. */
export class FileParts {
  #held: Held | undefined;

  /**
   * Adds `part`. It answers with all bytes of the file once this was the last one, and then holds
   * nothing. A first part drops the file before it, and one that does not follow what is held drops
   * that.
   */
  take(part: FilePart): Uint8Array | "more" | "apart" {
    const { id, mark, name, size, from, bytes } = part;
    if (from === 0 && size <= CV_FILE_BYTES_MAX)
      this.#held = { id, mark, name, bytes: new Uint8Array(size), filled: 0 };
    const held = this.#held;
    const filled = from + bytes.length;
    const follows = held !== undefined && isOf(held, part) && filled <= size;
    // An empty part would wait for a next one without end.
    if (!follows || (bytes.length === 0 && size > 0)) {
      this.drop();
      return "apart";
    }
    held.bytes.set(bytes, from);
    held.filled = filled;
    if (filled < size) return "more";
    this.drop();
    return held.bytes;
  }

  /** The file being sent now, to name it to `drop` later. */
  get held(): object | undefined {
    return this.#held;
  }

  /** Drops `file`, or nothing once another took its place. */
  drop(file = this.held): void {
    if (this.#held === file) this.#held = undefined;
  }
}

/** Whose file is being checked, and for which CV. */
interface Sent {
  readonly id: string;
  readonly phone: number | undefined;
}
const nameOf = ({ id, phone }: Sent) => `${phone} ${id}`;

/** The whole files that are checked now. A phone that lost the answer reads the CV to know what became
 * of its file, so that read waits until the file was kept or turned away. */
export class FileChecks {
  readonly #running = new Map<string, Promise<unknown>>();

  /** Runs `check`, which every `settled` of the same phone and CV waits for from now on. */
  during<T>(sent: Sent, check: () => Promise<T>): Promise<T> {
    const name = nameOf(sent);
    const checking = check();
    const all = Promise.allSettled([this.#running.get(name), checking]);
    this.#running.set(name, all);
    // An earlier check can outlast this one, and is still waited for then.
    void all.finally(() => {
      if (this.#running.get(name) === all) this.#running.delete(name);
    });
    return checking;
  }

  /** Ends once no file is checked for that CV. It never fails. */
  async settled(sent: Sent): Promise<void> {
    await this.#running.get(nameOf(sent));
  }
}

/** What `reads` gives, unless it takes longer than the phone can wait. A read still in line then is
 * never made. */
export async function inTime<T>(reads: (over: AbortSignal) => Promise<T>): Promise<T> {
  const late = Promise.withResolvers<never>();
  const over = new AbortController();
  const timer = setTimeout(() => {
    const why = new Refused("The file waited too long to be read.");
    over.abort(why);
    late.reject(why);
  }, CHECK_MS);
  try {
    return await Promise.race([reads(over.signal), late.promise]);
  } finally {
    clearTimeout(timer);
  }
}
