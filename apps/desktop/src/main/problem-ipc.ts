// The page's calls for a problem report. The app sends nothing: a press opens GitHub in the
// person's own browser, at an address only this side knows (PRIVACY.md).
import { listApplications } from "@applycalm/core/applications";
import { loadProfile } from "@applycalm/core/profile";
import type { BrowserWindow } from "electron";
import { Effect, Schema } from "effect";
import {
  PROBLEM_CHANNELS,
  type ProblemCheck,
  ProblemDraftSchema,
  type ProblemOpened,
  ProblemReportSchema,
} from "../shared/problem-report.ts";
import type { ErrorLog } from "./error-log.ts";
import { handle } from "./ipc.ts";
import type { KnownStore } from "./known-providers.ts";
import { copied, opened } from "./open-link.ts";
import { type KnownPerson, privateIn } from "./problem-private.ts";
import { issueAddress, problemDetails } from "./problem-report.ts";
import { systemFacts } from "./system-facts.ts";
import type { Workspace } from "./workspace.ts";

interface ProblemServices {
  readonly workspace: Workspace;
  readonly known: KnownStore;
  readonly recent: ErrorLog["recent"];
}

const knownPerson = Effect.gen(function* () {
  const profile = yield* loadProfile;
  const applications = yield* listApplications;
  const person: KnownPerson = {
    name: profile?.fullName ?? "",
    email: profile?.email ?? "",
    phone: profile?.phone ?? "",
    companies: [...new Set(applications.map(({ company }) => company ?? ""))],
  };
  return person;
});

export function serveProblems(window: BrowserWindow, services: ProblemServices): void {
  const { workspace, known, recent } = services;
  handle(window, PROBLEM_CHANNELS.details, Schema.Undefined, () =>
    problemDetails({ ...systemFacts(), tools: known.now(), errors: recent() }),
  );
  handle(
    window,
    PROBLEM_CHANNELS.check,
    ProblemDraftSchema,
    async (draft): Promise<ProblemCheck> => ({
      whole: issueAddress(draft, process.platform).whole,
      mayHold: privateIn(`${draft.title}\n${draft.body}`, await workspace(knownPerson)),
    }),
  );
  handle(
    window,
    PROBLEM_CHANNELS.open,
    ProblemReportSchema,
    async (report): Promise<ProblemOpened> => {
      const { address, whole } = issueAddress(report, process.platform);
      // Copied first, so the page never opens without the text the person has to paste.
      if (!whole && !(await copied(report.body))) return "noCopy";
      if (!(await opened(address))) return "noBrowser";
      return whole ? "whole" : "pasting";
    },
  );
  handle(window, PROBLEM_CHANNELS.copy, ProblemDraftSchema, ({ title, body }) =>
    copied([title, body].filter((part) => part !== "").join("\n\n")),
  );
}
