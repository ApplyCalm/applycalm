// The IPC handlers of the messages for an application's agent, with their pictures and files, and
// what follows one once it is kept. Each parses what the page sends before it is used (rule 26).
import { sourceUrlOf } from "@applycalm/core/applications";
import type { Written } from "@applycalm/core/message-fields";
import { lastQueued } from "@applycalm/core/message-steer";
import { keepMessageStarts, startsOnMessage } from "@applycalm/core/messages";
import { type BrowserWindow, clipboard } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { type AgentMessage, AgentMessageSchema } from "../shared/job.ts";
import { QueuedEditSchema, QueuedMessageSchema } from "../shared/job-queued.ts";
import {
  DocumentAskSchema,
  FormPictureAskSchema,
  PictureAskSchema,
  PicturedMessageSchema,
} from "../shared/job-pictures.ts";
import { handovers } from "./command/handover.ts";
import { handle } from "./ipc.ts";
import { serveAside } from "./job-aside-ipc.ts";
import { jobDocument } from "./job-document.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import { formPictureAddress, keptThen, pictureAddress } from "./job-pictures.ts";
import { editQueued, removeQueued } from "./job-queued.ts";
import type { Current } from "./job-run.ts";
import { passes } from "./passes-on.ts";
import { untilOver, workOf } from "./under-way.ts";

/**
 * The turn the person's word made due, as `again` starts it, unless a turn of the application is
 * at work as it would start, so two words sent at once start one turn (council on #212). It counts
 * as going on from here, so an approval sent right after waits for it.
 */
export function againUnlessAtWork(services: JobServices, id: number, current: Current): void {
  services.runs
    .goOnUnlessAtWork(id, services.workspace(sourceUrlOf(id)), current)
    .catch(services.actionFailed);
}

/**
 * What follows a message the person wrote to the agent, once it is kept. While no turn works, the
 * turn the application is due starts and reads it, as Try again does. A fill starts nothing, since
 * the tab is the person's until their Hand back (ARCHITECTURE §4.3), and while a card waits on the person no turn is due:
 * the next turn reads the message then (Questions 19). A search starts nothing either: it reads
 * the starting words alone, and the person's Try again repeats it (owner, 2026-12-08). Only a
 * search that never began starts, as after a quit before it, since no Try again shows then.
 */
function afterMessage(services: JobServices, id: number, current: Current): Promise<void> {
  services.changed(id);
  if (!current() || services.runs.working(id)) return Promise.resolve();
  const link = async () =>
    (await services.workspace(startsOnMessage(id)))
      ? services.workspace(sourceUrlOf(id))
      : undefined;
  return services.runs.goOnUnlessAtWork(id, link(), current);
}

/** Shows a message once it is kept, and starts the turn that is due where the message `starts` it. */
function keptMessage(services: JobServices, id: number, starts: boolean, current: Current): void {
  services.changed(id);
  if (starts && current() && !services.runs.working(id)) againUnlessAtWork(services, id, current);
}

/**
 * Keeps a message from the box, and answers once it is kept: the turn it starts by `afterMessage`'s
 * rule goes on after the answer, as a message's pictures do, so a failure there is not the send's.
 */
async function messaged(
  services: JobServices,
  { application, text, steer, fields, mentions, handed }: AgentMessage & Pick<Written, "handed">,
  current: Current,
) {
  const id = Number(application);
  const starts = await services.workspace(
    keepMessageStarts(id, { text, fields, mentions, handed }),
  );
  keptMessage(services, id, starts, current);
  if (steer !== true) return;
  const queued = await services.workspace(lastQueued(id, text));
  if (queued !== undefined) services.runs.steer(id, queued);
}

export function serveMessages(
  window: BrowserWindow,
  services: JobServices,
  ordered: Ordered,
): void {
  const said = (message: AgentMessage) =>
    ordered(message.application, (current) => messaged(services, message, current));
  handle(window, CHANNELS.sendJobMessage, AgentMessageSchema, said);
  // A message from the command line tool goes the same way, and a failure of it shows here. One
  // whose turn comes after the tool said that it did not arrive is not kept.
  handovers.serve(({ application, text, handed }, inTime) => {
    const keeping = ordered(application, async (current) => {
      if (inTime()) await messaged(services, { application, text, handed }, current);
    });
    untilOver(workOf(CHANNELS.sendJobMessage), keeping).catch(services.actionFailed);
  });
  // One the agent of another application wrote, once the person said yes to it, goes that way too.
  passes.serve((id, keep) =>
    ordered(String(id), async (current) => keptMessage(services, id, await keep(), current)),
  );
  // A message whose pictures are refused is no message at all, and nothing follows it.
  handle(window, CHANNELS.sendJobPictures, PicturedMessageSchema, (message) =>
    ordered(message.application, (current) =>
      keptThen(services.workspace, services.files.folder, message, (id) =>
        afterMessage(services, id, current),
      ),
    ),
  );
  handle(window, CHANNELS.editJobMessage, QueuedEditSchema, (edit) => editQueued(services, edit));
  handle(window, CHANNELS.removeJobMessage, QueuedMessageSchema, (of) =>
    removeQueued(services, of),
  );
  handle(window, CHANNELS.steerJobMessage, QueuedMessageSchema, ({ application, ...of }) =>
    services.runs.steer(Number(application), of),
  );
  serveAside(window, services, ordered);
  handle(window, CHANNELS.jobDocument, DocumentAskSchema, (ask) =>
    jobDocument(services.workspace, services.files.folder, ask, (text) =>
      clipboard.writeText(text),
    ),
  );
  // A picture goes to the app's own page alone, and only one of the application it names.
  handle(window, CHANNELS.jobPicture, PictureAskSchema, (ask) =>
    pictureAddress(services.workspace, services.files.folder, ask),
  );
  handle(window, CHANNELS.formPicture, FormPictureAskSchema, (ask) =>
    formPictureAddress(services.files.folder, ask),
  );
}
