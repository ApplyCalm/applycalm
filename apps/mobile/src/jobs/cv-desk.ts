// The CVs the person opened on the phone since the app started, each kept in step with the
// connection. They are gone with the app, and once the phone has no computer.
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { FileWay } from "./cv-file.ts";
import { OpenCv } from "./open-cv.ts";

export class CvDesk {
  readonly #link: PhoneLink;
  readonly #cvs = new Map<string, OpenCv>();
  /** One file goes from the phone at a time, whichever CV it is for. */
  readonly way = new FileWay();

  constructor(link: PhoneLink) {
    this.#link = link;
    link.listen(() => {
      for (const cv of this.#cvs.values()) cv.follow();
      if (link.view().state !== "paired") this.#cvs.clear();
    });
  }

  cv(id: string): OpenCv {
    const known = this.#cvs.get(id);
    if (known !== undefined) return known;
    const cv = new OpenCv(id, this.#link, this.way);
    this.#cvs.set(id, cv);
    return cv;
  }
}
