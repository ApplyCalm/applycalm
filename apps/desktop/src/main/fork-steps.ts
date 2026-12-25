// What the person does with an application they forked, or with a fork (forks.ts): make one, go on
// past its notice, start from another CV, and bring its CV back.
import {
  bringBack,
  bringBackOf,
  BringBackRefused,
  keepOwnCv,
  NothingBrought,
} from "@applycalm/core/bring-back";
import {
  chooseAnother,
  forkApplication,
  goOnPast,
  HoldChanged,
  NotForkable,
} from "@applycalm/core/forks";
import type { GoOnPast } from "../shared/forks.ts";
import type { JobServices } from "./job-ipc.ts";
import { noteNotStarted } from "./job-next.ts";
import type { Current } from "./job-run.ts";

type Services = Pick<JobServices, "workspace" | "changed" | "adds"> & {
  readonly files: Pick<JobServices["files"], "folder">;
  readonly runs: Pick<JobServices["runs"], "goingOn" | "working" | "stillCurrent">;
};

const busyIn =
  ({ runs }: Pick<Services, "runs">) =>
  (id: number) =>
    runs.goingOn(id) || runs.working(id);

export function forkSteps(services: Services, goOn: (id: number, current: Current) => void) {
  const { workspace, changed, adds, files, runs } = services;
  const busy = busyIn(services);
  return {
    fork: async (application: string): Promise<string> => {
      const from = Number(application);
      // Its tabs open where the person signed in for the first one.
      const made = await adds(forkApplication(files.folder, from), from);
      changed(from);
      changed(made);
      return String(made);
    },
    goOnPast: async ({ application, key }: GoOnPast, current: Current): Promise<void> => {
      const id = Number(application);
      const sameJob = runs.stillCurrent(id);
      let starts = false;
      try {
        starts = await workspace(goOnPast(id, key, busy(id)));
        if (starts && !current()) await workspace(noteNotStarted(id, !sameJob()));
      } catch (error) {
        // The page reads the notice again, which says what holds the application now.
        if (!(error instanceof HoldChanged)) throw error;
      } finally {
        changed(id);
      }
      if (starts && current() && !runs.working(id)) goOn(id, current);
    },
    chooseAnother: async (application: string): Promise<void> => {
      const id = Number(application);
      try {
        if (!busy(id)) await workspace(chooseAnother(id));
      } catch (error) {
        // Another press approved the changes, or chose already.
        if (!(error instanceof NotForkable)) throw error;
      } finally {
        changed(id);
      }
    },
    ...cvSteps(services),
  };
}

/** The steps that take a CV to the application a fork came from, and out of it again. */
function cvSteps(services: Services) {
  const { workspace, changed } = services;
  const busy = busyIn(services);
  return {
    bringBack: async (application: string): Promise<string | null> => {
      const fork = Number(application);
      const to = (await workspace(bringBackOf(fork)))?.origin.id;
      try {
        if (to === undefined || busy(to)) return null;
        return String(await workspace(bringBack(fork)));
      } catch (error) {
        if (error instanceof BringBackRefused) return null;
        throw error;
      } finally {
        changed(fork);
        if (to !== undefined) changed(to);
      }
    },
    keepOwn: async (application: string): Promise<void> => {
      const id = Number(application);
      try {
        if (!busy(id)) await workspace(keepOwnCv(id));
      } catch (error) {
        if (!(error instanceof NothingBrought)) throw error;
      } finally {
        changed(id);
      }
    },
  };
}
