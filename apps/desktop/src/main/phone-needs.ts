// What each application at work waits for, as a connected phone is told it: the person, the agent or
// nothing. What waits on the person is what the desktop's notifications tell of (waits-now.ts).
import { AT_WORK, listApplications } from "@applycalm/core/applications";
import type { Attention, AttentionKind } from "@applycalm/core/attention";
import { sinceOf } from "@applycalm/core/attention-since";
import { listKin } from "@applycalm/core/forks";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { resting } from "@applycalm/core/settle";
import type { LineRest, WaitingLine } from "../shared/waiting-line.ts";
import type { WaitsNow } from "./waits-now.ts";
import type { Workspace } from "./workspace.ts";

// What no call of a phone answers, by its kind: what the agent wants to do with the person's own
// setup, the provider to use and a helper's question where it may send.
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
  next: false,
};

/**
 * Whether only the computer answers what waits: a request of the agent's own setup, an email, a form
 * whose page closed, and what the tab holds while `tabLocked` keeps every phone off it. A pack is for
 * a form the person may fill in the tab, and a phone has the first CV made from a file of its own.
 */
export function onComputer(
  { kind, request, made, gone, noCv }: Attention,
  tabLocked: boolean,
): { readonly onComputer?: true } {
  const locked = tabLocked && (kind === "form" || kind === "ready");
  const there = ON_COMPUTER[kind] && noCv !== true;
  return request === true || gone !== undefined || made === "email" || locked || there
    ? { onComputer: true }
    : {};
}

export interface NeedsOptions {
  readonly workspace: Workspace;
  readonly waits: WaitsNow;
  /** The line as the page shows it. None where every application shares one tab. */
  readonly line: () => Promise<WaitingLine | undefined>;
  /** Whether the person's own setup keeps every phone off the live tab. */
  readonly tabLocked: () => boolean;
  /** What is new in the searches for jobs, or nothing while nothing is. */
  readonly newJobs?: (() => Promise<NeedsYou["newJobs"]>) | undefined;
  /** How far the import of a CV is, or nothing while none is open. */
  readonly cvImport?: (() => NeedsYou["cvImport"]) | undefined;
}

/** What an application waits on, and since when, where its events say so. */
type Known = { readonly waits: Attention; readonly since: string | undefined } | undefined;
type Named = Pick<NeedsYou["waiting"][number], "application" | "company" | "role">;
const NOBODY: WaitingLine = { running: [], pages: 0, entries: [] };

/** A limit without the agent that is at it. */
const limitOf = ({ at, told, trying }: Extract<LineRest, { readonly at: string }>) => ({
  at,
  told,
  ...(trying && { trying }),
});

/** The line with the names of its applications, or nothing while none waits in it. */
function lineOf(
  { running, entries }: WaitingLine,
  names: ReadonlyMap<string, Named>,
): Pick<NeedsYou, "line"> {
  const named = entries.flatMap(({ application, rests, why, beside, ...entry }) => {
    const name = names.get(application);
    if (name === undefined) return [];
    // A phone says "your AI", as in its other words of a limit, so no account's name goes there.
    const out = rests !== undefined && "signedOut" in rests;
    const limit = rests && (out ? { signedOut: true as const } : { rests: limitOf(rests) });
    const site = why === "site" && { site: names.get(beside ?? "") ?? null };
    return [{ ...name, ...entry, why: why === "site" ? "turn" : why, ...site, ...limit }];
  });
  if (named.length === 0) return {};
  const [first, ...others] = running.flatMap((application) => names.get(application) ?? []);
  const also = others.length === 0 ? {} : { alsoRunning: others };
  return { line: { running: first ?? null, ...also, sideBySide: true, entries: named } };
}

/**
 * Keeps what each application at work waits on. A turn at work changes its application many times a
 * minute, so only what changed since the last look is read again.
 */
export class PhoneNeeds {
  readonly #options: NeedsOptions;
  #known = new Map<number, Known>();
  /** The applications the person had put aside at the last look. */
  #aside: ReadonlySet<number> = new Set();

  constructor(options: NeedsOptions) {
    this.#options = options;
  }

  /** `application` is read again at the next look. */
  changed(application: number): void {
    this.#known.delete(application);
  }

  /** Everything is read again at the next look, as for a phone that has just come. */
  forget(): void {
    this.#known.clear();
  }

  /** Every application at work, the one changed last first, but the line in its own order. */
  async look(): Promise<NeedsYou> {
    const { workspace, tabLocked } = this.#options;
    const waiting: NeedsYou["waiting"][number][] = [];
    const atWork: NonNullable<NeedsYou["atWork"]>[number][] = [];
    const line = (await this.#options.line()) ?? NOBODY;
    const inLine = new Set(line.entries.map(({ application }) => application));
    const aside = await workspace(resting);
    // A snooze can run out with no change, and what waits is not the same before and after it.
    for (const id of aside.symmetricDifference(this.#aside)) this.changed(id);
    this.#aside = aside;
    const applications = (await workspace(listApplications)).filter(
      ({ status, postingClosedAt }) => AT_WORK.includes(status) && postingClosedAt === null,
    );
    const kin = await workspace(listKin);
    const names = new Map<string, Named>();
    for (const { id, company, roleTitle } of applications) {
      const role = kin.get(id)?.name ?? roleTitle;
      const named = { application: String(id), company, role };
      names.set(named.application, named);
      // Its next turn waits for the agent, whatever its last one left.
      if (inLine.has(named.application)) continue;
      const known = await this.#knownOf(id);
      if (known !== undefined) {
        const { waits, since } = known;
        const { kind, key, otherSite, made, gone } = waits;
        const about = {
          ...(since === undefined ? {} : { since }),
          ...(otherSite === true ? { otherSite } : {}),
          ...(made === undefined ? {} : { made }),
          ...(gone === undefined ? {} : { gone }),
        };
        waiting.push({ ...named, kind, key, ...onComputer(waits, tabLocked()), ...about });
      } else if (!aside.has(id)) {
        const working = line.running.includes(named.application)
          ? ({ working: true } as const)
          : {};
        atWork.push({ ...named, ...working });
      }
    }
    const lined = lineOf(line, names);
    const newJobs = await this.#options.newJobs?.();
    const cvImport = this.#options.cvImport?.();
    return {
      type: "needsYou",
      waiting,
      ...lined,
      ...(atWork.length === 0 ? {} : { atWork }),
      ...(newJobs === undefined ? {} : { newJobs }),
      ...(cvImport === undefined ? {} : { cvImport }),
    };
  }

  async #knownOf(id: number): Promise<Known> {
    if (this.#known.has(id)) return this.#known.get(id);
    // Set first, so a change that comes during the read takes it out again.
    this.#known.set(id, undefined);
    try {
      const waits = await this.#options.waits(id);
      const known = waits && {
        waits,
        since: await this.#options.workspace(sinceOf(id, waits)),
      };
      if (this.#known.has(id)) this.#known.set(id, known);
      return known;
    } catch (error) {
      this.#known.delete(id);
      throw error;
    }
  }
}
