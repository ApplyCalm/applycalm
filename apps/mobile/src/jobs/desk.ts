// The applications the person opened on the phone since the app started, each kept in step with the
// connection. They are gone with the app, and once the phone has no computer.
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { OpenJob } from "./open-job.ts";

export class JobDesk {
  readonly #link: PhoneLink;
  readonly #jobs = new Map<string, OpenJob>();
  #open: boolean;

  constructor(link: PhoneLink) {
    this.#link = link;
    this.#open = link.isOpen();
    link.listen(() => this.#follow());
    link.onMessage((message) => {
      if (message.type === "jobChanged") this.#jobs.get(message.application)?.look();
    });
  }

  job(application: string): OpenJob {
    const known = this.#jobs.get(application);
    if (known !== undefined) return known;
    const job = new OpenJob(application, this.#link, this.#open);
    this.#jobs.set(application, job);
    return job;
  }

  #follow(): void {
    this.#open = this.#link.isOpen();
    for (const job of this.#jobs.values()) job.connection(this.#open);
    if (this.#link.view().state !== "paired") this.#jobs.clear();
  }
}
