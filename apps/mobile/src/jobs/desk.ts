// The applications the person opened on the phone since the app started, each kept in step with the
// connection. They are gone with the app, and once the phone has no computer.
import type { PhoneLink } from "../link/phone-link.ts";
import { OpenJob } from "./open-job.ts";

const isOpen = (link: PhoneLink): boolean => {
  const view = link.view();
  return view.state === "paired" && view.connection === "open";
};

export class JobDesk {
  readonly #link: PhoneLink;
  readonly #jobs = new Map<string, OpenJob>();
  #open: boolean;

  constructor(link: PhoneLink) {
    this.#link = link;
    this.#open = isOpen(link);
    link.listen(() => this.#follow());
    link.onJobChanged((application) => this.#jobs.get(application)?.look());
  }

  job(application: string): OpenJob {
    const known = this.#jobs.get(application);
    if (known !== undefined) return known;
    const job = new OpenJob(application, this.#link.ask, this.#open);
    this.#jobs.set(application, job);
    return job;
  }

  #follow(): void {
    this.#open = isOpen(this.#link);
    for (const job of this.#jobs.values()) job.connection(this.#open);
    if (this.#link.view().state !== "paired") this.#jobs.clear();
  }
}
