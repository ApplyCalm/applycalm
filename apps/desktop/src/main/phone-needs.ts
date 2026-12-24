// What waits on the person in each application, as a connected phone is told it. attention.ts says
// what waits, as it does for the desktop's notifications.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import { type Attention, type AttentionKind, attentionOf } from "@applycalm/core/attention";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { waitingLine } from "@applycalm/core/waiting-line";
import type { Workspace } from "./workspace.ts";

// What no call of a phone answers, by its kind: what the agent wants to do with the person's own
// setup, the provider to use, the first CV, a helper's question where it may send, and a form in the
// tab, for Send it or Hand back.
const ON_COMPUTER: Readonly<Record<AttentionKind, boolean>> = {
  approval: true,
  question: false,
  site: false,
  fit: false,
  cvChanges: false,
  helper: true,
  form: true,
  ready: false,
  agent: true,
  failed: false,
};

/** Whether only the computer answers what waits. A question of the agent's own setup is one too. */
export const onComputer = ({ kind, request }: Attention): { readonly onComputer?: true } =>
  request === true || ON_COMPUTER[kind] ? { onComputer: true } : {};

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
    const line = await this.#workspace(waitingLine);
    const inLine = new Set(line.map(({ application }) => application));
    for (const { id, company, roleTitle, status } of await this.#workspace(listApplications)) {
      if (!AT_WORK.includes(status)) continue;
      const waits = await this.#waitsOf(id);
      if (waits === undefined) continue;
      const named = { application: String(id), company, role: roleTitle };
      const lined = inLine.has(id) ? ({ inLine: true } as const) : {};
      const { kind, key, otherSite } = waits;
      const site = otherSite === true ? { otherSite } : {};
      waiting.push({ ...named, kind, key, ...lined, ...onComputer(waits), ...site });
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
