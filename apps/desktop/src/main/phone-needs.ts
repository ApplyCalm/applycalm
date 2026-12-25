// What waits on the person in each application, as a connected phone is told it. attention.ts says
// what waits, as it does for the desktop's notifications.
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import { type Attention, type AttentionKind, attentionOf } from "@applycalm/core/attention";
import { listKin } from "@applycalm/core/forks";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { waitingLine } from "@applycalm/core/waiting-line";
import type { Workspace } from "./workspace.ts";

// What no call of a phone answers, by its kind: what the agent wants to do with the person's own
// setup, the provider to use, the first CV and a helper's question where it may send.
const ON_COMPUTER: Readonly<Record<AttentionKind, boolean>> = {
  approval: true,
  question: false,
  site: false,
  fit: false,
  cvChanges: false,
  helper: true,
  form: false,
  ready: false,
  agent: true,
  failed: false,
};

/**
 * Whether only the computer answers what waits. A question of the agent's own setup is one too, and
 * so is a form in the tab, also one that is ready, while `tabLocked` says that no phone may touch it.
 */
export function onComputer(
  { kind, request }: Attention,
  tabLocked: boolean,
): { readonly onComputer?: true } {
  const locked = tabLocked && (kind === "form" || kind === "ready");
  return request === true || locked || ON_COMPUTER[kind] ? { onComputer: true } : {};
}

/**
 * Keeps what each application at work waits on. A turn at work changes its application many times a
 * minute, so only what changed since the last look is read again.
 */
export class PhoneNeeds {
  readonly #workspace: Workspace;
  readonly #tabLocked: () => boolean;
  #known = new Map<number, Attention | undefined>();

  /** `tabLocked` says whether the person's own setup keeps every phone off the live tab. */
  constructor(workspace: Workspace, tabLocked: () => boolean) {
    this.#workspace = workspace;
    this.#tabLocked = tabLocked;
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
    const tabLocked = this.#tabLocked();
    const kin = await this.#workspace(listKin);
    for (const { id, company, roleTitle, status } of await this.#workspace(listApplications)) {
      if (!AT_WORK.includes(status)) continue;
      const waits = await this.#waitsOf(id);
      if (waits === undefined) continue;
      const role = kin.get(id)?.name ?? roleTitle;
      const named = { application: String(id), company, role };
      const lined = inLine.has(id) ? ({ inLine: true } as const) : {};
      const { kind, key, otherSite } = waits;
      const site = otherSite === true ? { otherSite } : {};
      waiting.push({ ...named, kind, key, ...lined, ...onComputer(waits, tabLocked), ...site });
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
