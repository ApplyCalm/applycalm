import { createContext, useContext, useMemo } from "react";
import type { AppUpdate } from "../../shared/app-update.ts";
import type { KeptWorkspace } from "../../shared/backup.ts";
import type { ErrorsSeen } from "../../shared/errors.ts";
import type { ImportStatus } from "../../shared/import-state.ts";
import type { OtherComputer } from "../../shared/other-computer.ts";
import type { SavedSearch } from "../../shared/searches.ts";
import type { ThreadState } from "../../shared/threads.ts";
import type { WaitingLine } from "../../shared/waiting-line.ts";
import { NOW } from "../preview/data/index.ts";
import type { Listed } from "../preview/model.ts";
import type { LineJobs } from "./line-rows.ts";
import { named } from "./names.ts";
import type { JobFailure, SetFailures } from "./save-failure.ts";
import type { WaitingLink } from "./use-job-link.ts";
import type { OutsideWaiting } from "./use-outside-job.ts";
import type { FrameSearch } from "./use-sidebar-search.ts";

/** A damaged workspace that ApplyCalm keeps, and what the buttons of its notice do. */
export interface ShownKeptWorkspace extends KeptWorkspace {
  readonly show: () => void;
  readonly dismiss: () => void;
}

/** What the frame shows of the person's own data: their applications in progress and name. */
export interface FrameData {
  readonly workingOn: readonly Listed[];
  /** The applications could not be read, so `workingOn` holds none of them. */
  readonly listFailed?: true;
  /** Reads the sidebar's lists again. A preview page has nothing to read. */
  readonly readAgain?: () => Promise<void>;
  /** The applications at rest, which Settled holds under Working on. A preview page has none. */
  readonly settled?: readonly Listed[];
  /** When each application that was sent went out. A preview page has none. */
  readonly sent?: readonly string[];
  readonly threads?: readonly ThreadState[];
  /** The applications that wait for the one at work. A preview page has none. */
  readonly line?: WaitingLine;
  /** Each application whose job the agent has not read, with its link when the person gave one. */
  readonly unread?: LineJobs["unread"];
  /** The job searches, in the person's order. Undefined on a preview page and until they are read. */
  readonly searches?: readonly SavedSearch[];
  /** The job search whose change could not be saved, by its name. */
  readonly searchFailure?: {
    readonly name: string | undefined;
    readonly setName: (name: string | undefined) => void;
  };
  /** A save can fail after the workspace that started it has closed. */
  readonly jobFailures?: {
    readonly failures: readonly JobFailure[];
    readonly set: SetFailures;
  };
  /** Undefined until the person has a profile. */
  readonly person: { readonly first: string; readonly initial: string } | undefined;
  /** What starts each address in the frame: "#" in the app, "#preview/" on a preview page. */
  readonly base: string;
  /** The time each row's last change counts from: when the app read them, or the preview's own. */
  readonly now: Date;
  /** The sidebar's search over every application. A preview page has none. */
  readonly search?: FrameSearch | undefined;
  /** The errors nothing caught since the app started, and how the person dismisses them. */
  readonly errors:
    | {
        readonly seen: ErrorsSeen;
        readonly showFile: (() => void) | undefined;
        readonly dismiss: (() => void) | undefined;
      }
    | undefined;
  /** Set while its folder is there. A preview page has none. */
  readonly keptWorkspace?: ShownKeptWorkspace | undefined;
  /** A job's link from outside the app that waits for the person. A preview page has none. */
  readonly jobLink?: WaitingLink | undefined;
  /** The job an agent outside ApplyCalm suggests. Undefined on most preview pages. */
  readonly outside?: OutsideWaiting | undefined;
  /** The other computer whose applications this one opens. A preview page has none. */
  readonly other?: OtherComputer;
  /** The CV import: the AI reads the files, or something in it waits. A preview page has none. */
  readonly cvImport?: ImportStatus;
  /** The app's own update. Undefined on most preview pages and until it is read. */
  readonly update?: AppUpdate | undefined;
}

/** The frame of a first run: nothing in progress and no profile yet. */
export const FIRST_RUN: FrameData = {
  workingOn: [],
  person: undefined,
  base: "#",
  now: NOW,
  errors: undefined,
};

export const FrameDataContext = createContext<FrameData>(FIRST_RUN);

/** The frame's data, each application by the name the person gave it, if they gave one. */
export function useFrameData(): FrameData {
  const data = useContext(FrameDataContext);
  const { threads, workingOn, settled, search } = data;
  return useMemo(() => {
    const found = search?.found;
    return {
      ...data,
      workingOn: named(workingOn, threads),
      ...(settled === undefined ? {} : { settled: named(settled, threads) }),
      ...(search === undefined || found === undefined
        ? {}
        : { search: { ...search, found: { ...found, rows: named(found.rows, threads) } } }),
    };
  }, [data, threads, workingOn, settled, search]);
}
