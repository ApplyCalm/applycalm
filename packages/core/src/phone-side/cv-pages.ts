// The pages of the PDF that an approval would send, or of a CV of the person's, as the computer
// draws them. They are held in memory alone, for as long as their screen is open and in front. One
// page is asked for at a time.
import { CvPicture } from "../phone-link/cvs.ts";
import { type ApproveCv, CV_PAGES_MAX, CvPage, type PagePicture } from "../phone-link/job.ts";
import { Option, Schema } from "effect";
import type { Ask } from "./open-job.ts";

/** Why there are no pages: the CV changed, is gone or waits no more, the agent is at work, or the
 * file is one the computer draws no pages of. */
export type NoPages = Exclude<Extract<CvPage | CvPicture, string>, "noPage">;

export interface PagesShown {
  /** How many pages the phone shows, once the computer said. */
  readonly count: number | undefined;
  /** Whether the PDF has more than the phone shows. */
  readonly more: boolean;
  readonly pictures: ReadonlyMap<number, PagePicture>;
  /** The pages that did not come. */
  readonly failed: ReadonlySet<number>;
  readonly none: NoPages | undefined;
  /** Names the CV these pages were drawn from. An approval names its own. */
  readonly mark: string | undefined;
}

const EMPTY: PagesShown = {
  count: undefined,
  more: false,
  pictures: new Map(),
  failed: new Set(),
  none: undefined,
  mark: undefined,
};

// The one with a mark comes first, as the other would pass over it.
const decode = Schema.decodeUnknownOption(Schema.Union([CvPicture, CvPage]));

/** The file of a CV that employers get: the person's own, or ApplyCalm's PDF. */
export interface SentCv {
  readonly id: string;
  readonly own: boolean;
}

/** What the pages are of: an approval the person could give, or a CV as it is saved. */
type Of = typeof ApproveCv.Type | SentCv;

export class CvPages {
  readonly #ask: Ask;
  readonly #of: Of;
  readonly #listeners = new Set<() => void>();
  #shown = EMPTY;
  /** The pages in view, which are asked for in order. */
  #wanted: readonly number[] = [];
  #asking = false;
  /** Whether the person has them in front of them. */
  #watched = true;
  /** Raised as the pages are dropped, so one that comes after is not kept. */
  #round = 0;

  constructor(ask: Ask, of: Of) {
    this.#ask = ask;
    this.#of = of;
  }

  readonly shown = (): PagesShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person sees `pages` now. A page they left before its turn came is not asked for. */
  want(pages: readonly number[]): void {
    this.#wanted = pages;
    if (!this.#asking) void this.#fetch();
  }

  /** Asks for `page` again, which did not come. */
  again(page: number): void {
    const failed = new Set(this.#shown.failed);
    failed.delete(page);
    this.#show({ failed });
    this.want([page, ...this.#wanted.filter((other) => other !== page)]);
  }

  /** The connection is open again, so a page it took with it is asked for anew. */
  resume(): void {
    this.#show({ failed: EMPTY.failed });
    this.want(this.#wanted);
  }

  /** The person sees the pages' screen, or another one or another app over it. Pages nobody sees are
   * dropped, and none is asked for until they are back. */
  watched(now: boolean): void {
    if (now === this.#watched) return;
    this.#watched = now;
    if (now) this.want(this.#wanted);
    else this.forget();
  }

  /** Drops every page. The next `want` asks for them anew. */
  forget(): void {
    this.#round += 1;
    this.#wanted = [];
    this.#shown = EMPTY;
    for (const changed of this.#listeners) changed();
  }

  #next(): number | undefined {
    const { count, pictures, failed, none } = this.#shown;
    if (none !== undefined || !this.#watched) return undefined;
    return this.#wanted.find(
      (page) => page <= (count ?? 1) && !pictures.has(page) && !failed.has(page),
    );
  }

  async #fetch(): Promise<void> {
    this.#asking = true;
    for (let page = this.#next(); page !== undefined; page = this.#next()) {
      const round = this.#round;
      const end = await this.#ask("revision" in this.#of ? "cvPage" : "cvPicture", {
        ...this.#of,
        page,
      });
      if (round === this.#round)
        this.#took(page, end.state === "done" ? decode(end.value) : Option.none());
    }
    this.#asking = false;
  }

  #took(page: number, came: Option.Option<CvPage | CvPicture>): void {
    const { pictures, failed } = this.#shown;
    if (Option.isNone(came)) this.#show({ failed: new Set([...failed, page]) });
    else if (came.value === "noPage") this.#shorter(page);
    else if (typeof came.value === "string") this.#show({ pictures: new Map(), none: came.value });
    else {
      const { pages } = came.value;
      const mark = "mark" in came.value ? came.value.mark : undefined;
      // The CV changed between two pages, so those from before are asked for anew.
      const same = pictures.size === 0 || mark === this.#shown.mark;
      this.#show({
        count: Math.min(pages, CV_PAGES_MAX),
        more: pages > CV_PAGES_MAX,
        pictures: new Map([...(same ? pictures : []), [page, came.value]]),
        ...(same ? {} : { failed: EMPTY.failed }),
        mark,
      });
    }
  }

  /** The file has fewer pages than the phone was told, so it is another one by now. */
  #shorter(page: number): void {
    if (page === 1) {
      this.#show({ failed: new Set([page]) });
      return;
    }
    this.#wanted = [1];
    this.#show(EMPTY);
  }

  #show(change: Partial<PagesShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
