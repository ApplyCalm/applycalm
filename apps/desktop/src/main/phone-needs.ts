// What waits on the person in each application, as a connected phone is told it. attention.ts says
// what waits, as it does for the desktop's notifications.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import { type Attention, attentionOf } from "@applycalm/core/attention";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import type { Workspace } from "./workspace.ts";

// The provider to use and the first CV, which only the desktop asks for.
const ON_COMPUTER = { onComputer: true } as const;

/**
 * Keeps what each application at work waits on. A turn at work changes its application many times a
 * minute, so only what changed since the last look is read again.
 */
export class PhoneNeeds {
  readonly #workspace: Workspace;
  #known = new Map<number, Attention | undefined>();

  constructor(workspace: Workspace) {
    this.#workspace = workspace;
  }

  /** `application` is read again at the next look. */
  changed(application: number): void {
    this.#known.delete(application);
  }

  /** Everything is read again at the next look, as for a phone that has just come. */
  forget(): void {
    this.#known.clear();
  }

  /** Every application that waits on the person, the one changed last first. */
  async look(): Promise<NeedsYou> {
    const waiting: NeedsYou["waiting"][number][] = [];
    for (const { id, company, roleTitle, status } of await this.#workspace(listApplications)) {
      if (!AT_WORK.includes(status)) continue;
      const waits = await this.#waitsOf(id);
      if (waits === undefined) continue;
      const named = { application: String(id), company, role: roleTitle };
      waiting.push({ ...named, ...waits, ...(waits.kind === "agent" ? ON_COMPUTER : {}) });
    }
    return { type: "needsYou", waiting };
  }

  async #waitsOf(id: number): Promise<Attention | undefined> {
    if (this.#known.has(id)) return this.#known.get(id);
    // Set first, so a change that comes during the read takes it out again.
    this.#known.set(id, undefined);
    try {
      const waits = await this.#workspace(attentionOf(id));
      if (this.#known.has(id)) this.#known.set(id, waits);
      return waits;
    } catch (error) {
      this.#known.delete(id);
      throw error;
    }
  }
}
