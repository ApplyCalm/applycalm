import { createContext, useContext } from "react";
import type { ErrorsSeen } from "../../shared/errors.ts";
import type { SavedSearch } from "../../shared/searches.ts";
import type { ThreadState } from "../../shared/threads.ts";
import { NOW } from "../preview/data/index.ts";
import type { Listed } from "../preview/model.ts";
import type { FrameSearch } from "./use-sidebar-search.ts";

/** What the frame shows of the person's own data: their applications in progress and name. */
export interface FrameData {
  readonly workingOn: readonly Listed[];
  /** The applications at rest, which Settled holds under Working on. A preview page has none. */
  readonly settled?: readonly Listed[];
  readonly threads?: readonly ThreadState[];
  /** The job searches, in the person's order. Undefined on a preview page and until they are read. */
  readonly searches?: readonly SavedSearch[];
  /** The job search whose change could not be saved, by its name. */
  readonly searchFailure?: {
    readonly name: string | undefined;
    readonly setName: (name: string | undefined) => void;
  };
  /** A save can fail after the workspace that started it has closed. */
  readonly jobFailure?: {
    readonly role: string | undefined;
    readonly setRole: (role: string | undefined) => void;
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

export function useFrameData(): FrameData {
  return useContext(FrameDataContext);
}
