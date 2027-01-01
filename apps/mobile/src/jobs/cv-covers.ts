// The first page of each CV as a small picture beside its name. The computer draws one at a time.
// They are held in memory alone, and only while the list is before the person.
import { CvPicture } from "@applycalm/core/phone-link/cvs";
import { Option, Schema } from "effect";
import type { Ask } from "@applycalm/core/phone-side/open-job";

/** The file of a CV that employers get: the person's own, or ApplyCalm's PDF. */
export interface SentCv {
  readonly id: string;
  readonly own: boolean;
}

/** The JPEG of each in base64, or `none` for a file with no picture, as a Word file is. */
type Covers = ReadonlyMap<string, string>;

const NONE = "none";
const EMPTY: Covers = new Map();
const keyOf = ({ id, own }: SentCv): string => `${id} ${own ? "own" : "made"}`;
const decode = Schema.decodeUnknownOption(CvPicture);

/** The picture of `id`'s file, or undefined until it comes and where there is none. */
export function coverOf(covers: Covers, id: string, own: boolean): string | undefined {
  const cover = covers.get(keyOf({ id, own }));
  return cover === NONE ? undefined : cover;
}

export class CvCovers {
  readonly #ask: Ask;
  readonly #listeners = new Set<() => void>();
  #shown = EMPTY;
  #wanted: readonly SentCv[] = [];
  #asking = false;
  /** Raised as the pictures are dropped, so one that comes after is not kept. */
  #round = 0;

  constructor(ask: Ask) {
    this.#ask = ask;
  }

  readonly shown = (): Covers => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person sees `cvs` now, and the computer can be asked. */
  readonly want = (cvs: readonly SentCv[]): void => {
    this.#wanted = cvs;
    if (!this.#asking) void this.#fetch();
  };

  /** Drops every picture. The next `want` asks for them anew. */
  readonly forget = (): void => {
    this.#round += 1;
    this.#wanted = [];
    this.#show(EMPTY);
  };

  async #fetch(): Promise<void> {
    this.#asking = true;
    const missing = () => this.#wanted.find((cv) => !this.#shown.has(keyOf(cv)));
    for (let cv = missing(); cv !== undefined; cv = missing()) {
      const round = this.#round;
      const end = await this.#ask("cvPicture", { id: cv.id, own: cv.own, page: 1 });
      // The next connection asks for the rest.
      if (round === this.#round && end.state === "unknown") break;
      if (round !== this.#round) continue;
      const came = end.state === "done" ? Option.getOrUndefined(decode(end.value)) : undefined;
      const picture = came === undefined || typeof came === "string" ? NONE : came.jpeg;
      this.#show(new Map([...this.#shown, [keyOf(cv), picture]]));
    }
    this.#asking = false;
  }

  #show(shown: Covers): void {
    this.#shown = shown;
    for (const changed of this.#listeners) changed();
  }
}
