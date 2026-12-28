// A file a phone sends for a CV, put together from its parts in memory (ARCHITECTURE §8). Nothing
// the phone says of it is trusted: each part must follow the last, and together they must be as long
// as the first one said.
import { CV_FILE_BYTES_MAX, FILE_PART_BYTES } from "@applycalm/core/phone-link/cvs";
import { Schema } from "effect";
import { CvIdSchema, CvMarkSchema } from "../shared/cvs.ts";
import { FileName } from "../shared/import.ts";

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const BASE64_MAX = Math.ceil(FILE_PART_BYTES / 3) * 4;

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
   * nothing. A first part drops the file before it, and one that does not follow drops its own.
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

  drop(): void {
    this.#held = undefined;
  }
}
