// The IPC handlers of the CV changes card: Approve CV, Send comments and the switches moved after
// it, and those of the saved CV. Each parses what the page sends before it is used (rule 26).
import type { CvApproved } from "@applycalm/core/phone-link/job";
import { askedTailoring } from "@applycalm/core/tailor-ask";
import { type BrowserWindow, shell } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { CvAskSchema, CvSwitchesSchema } from "../shared/cv-ask.ts";
import { CvPageSchema } from "../shared/cv-page.ts";
import { ApplicationIdSchema, CvApprovalSchema } from "../shared/job.ts";
import { type Asker, queueOf } from "./asker.ts";
import { approveCv } from "./cv-approve.ts";
import { askCvChanges, keepCvSwitches } from "./cv-ask.ts";
import { cvPage } from "./cv-page.ts";
import { savedPdf, savedPrint, showCvFile } from "./cv-saved.ts";
import { handle, handlePhone } from "./ipc.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import { noteNotStarted } from "./job-next.ts";
import type { Current } from "./job-run.ts";
import { oneAtATime, pageDrawings } from "./one-at-a-time.ts";
import { pdfPage } from "./pdf-page.ts";
import { CV_PAGE } from "./phone-calls.ts";
import { printCv } from "./print-cv.ts";

/** Serves the CV changes card. `goOn` starts the turn a decision of the person's makes due. */
export function serveTailored(
  window: BrowserWindow,
  services: JobServices,
  ordered: Ordered,
  goOn: (id: number, current: Current) => void,
): void {
  const { runs } = services;
  const deciding = oneAtATime();
  // From Send comments until its turn is over, the card is the agent's, as the page shows it.
  const agents = async (id: number) =>
    (runs.goingOn(id) || runs.working(id)) &&
    (await services.workspace(askedTailoring(id))) !== undefined;
  // After a failed save the page reads the card again, which drops a change that no longer fits.
  // What the person decided starts the turn it makes due. Decisions go one at a time, so a second
  // approval finds the first kept and writes no file over its CV.
  const decided = <No>(
    application: string,
    asker: Asker,
    atWork: No,
    decide: () => Promise<true | No>,
  ) => {
    const id = Number(application);
    const sameJob = runs.stillCurrent(id);
    const step = async (current: Current) => {
      try {
        const kept = await queueOf(deciding, asker).inTurn(async () =>
          (await agents(id)) ? atWork : decide(),
        );
        if (kept !== true) return kept;
        if (!current()) await services.workspace(noteNotStarted(id, !sameJob()));
      } finally {
        services.changed(id);
      }
      if (current() && !runs.working(id)) goOn(id, current);
      return true as const;
    };
    return ordered(application, step, asker);
  };
  // The page asks only whether it is approved, and a phone shows why it is not.
  handle(window, CHANNELS.approveCv, CvApprovalSchema, (request, asker) =>
    decided<CvApproved>(request.application, asker, "agentAtWork", () =>
      approveCv(services.files, request, printCv, asker),
    ),
  );
  handlePhone(CV_PAGE, CvPageSchema, (asked, asker) =>
    queueOf(pageDrawings, asker).inTurn(async () =>
      (await agents(Number(asked.application)))
        ? ("agentAtWork" as const)
        : cvPage(services.files, asked, { print: printCv, draw: pdfPage }, asker),
    ),
  );
  handle(window, CHANNELS.askCvChanges, CvAskSchema, (ask, asker) =>
    decided(ask.application, asker, false, () => askCvChanges(services.files, ask)),
  );
  // It asks for no turn, so it is no request on the application, which would take Continue away. A
  // turn at work read the switches as it started, so one moved since is for the next try.
  handle(window, CHANNELS.keepCvSwitches, CvSwitchesSchema, (switches, asker) =>
    keepCvSwitches(services, switches).catch((error: unknown) => {
      asker.failed(services.actionFailed)(error);
      // The page hears of it too, and puts the switch back.
      throw error;
    }),
  );
}

/** Serves the CV an application was sent with: its print, its PDF and its place on the disk. */
export function serveSavedCv(window: BrowserWindow, services: JobServices): void {
  handle(window, CHANNELS.savedCv, ApplicationIdSchema, (id) =>
    savedPrint(services.workspace, services.files.folder, Number(id)),
  );
  handle(window, CHANNELS.showCvFile, ApplicationIdSchema, (id) =>
    showCvFile(services.workspace, services.files.folder, Number(id), (file) =>
      shell.showItemInFolder(file),
    ),
  );
  handle(window, CHANNELS.savedCvPdf, ApplicationIdSchema, (id) =>
    savedPdf(services.workspace, services.files.folder, Number(id)),
  );
}
