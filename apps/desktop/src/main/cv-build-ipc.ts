// The IPC handlers of a CV built with the agent (rule 26; ARCHITECTURE §7, step 1). The page of the
// app names no address to open and gives no text of a page: the main process reads the tab on show.
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import {
  BUILD_CHANNELS,
  type BuildAsk,
  BuildAnswerSchema,
  BuildForSchema,
  BuildPlaceSchema,
  PartIdSchema,
  ReadPartSchema,
  StartBuildSchema,
} from "../shared/cv-build.ts";
import { AgentSchema } from "../shared/settings.ts";
import { BuildDraftSchema } from "./cv-build-draft.ts";
import { type CvBuild, cvBuild, type CvBuildOptions } from "./cv-build.ts";
import { draftsOf } from "./cv-drafts.ts";
import { type OwnPage, readOwn } from "./cv-own-page.ts";
import { asksToSignIn } from "./find-page.ts";
import type { FindTabs } from "./find-tabs.ts";
import { handle } from "./ipc.ts";
import type { TabUsers } from "./job-readers.ts";
import type { SettingsKeeper } from "./settings-store.ts";

interface BuildServices extends Omit<CvBuildOptions, "page" | "words" | "changed" | "keep"> {
  readonly find: Pick<FindTabs, "onShow">;
  readonly jobs: Pick<TabUsers, "readOnce">;
}

/** The page on show, with the one read of it. */
const pageOf =
  ({ find, jobs, failed }: BuildServices) =>
  (): OwnPage | undefined => {
    const shown = find.onShow();
    if (shown === undefined) return undefined;
    const { page, address, title, agentAtWork } = shown;
    return {
      address,
      title,
      agentAtWork,
      asksSignIn: () => jobs.readOnce(page, (reader) => asksToSignIn(reader, failed)),
      read: () => jobs.readOnce(page, (reader) => readOwn(reader, failed)),
    };
  };

/** What the review calls the answers, and each question as the person read it. */
const wordsIn = ({ t }: i18n) => ({
  get answers() {
    return t("cvBuild.yourAnswers");
  },
  questionOf: ({ about, question }: BuildAsk): string => {
    if (about === "contact") return t("cvBuild.asks.contact");
    if (about === "reach") return t("cvBuild.asks.contactMore");
    if (about === "work") return t("cvBuild.asks.work");
    if (about === "study") return t("cvBuild.asks.study");
    if (about === "skills") return t("cvBuild.asks.skills");
    return question ?? "";
  },
});

export interface ServedBuild extends Pick<CvBuild, "saved" | "sent" | "status" | "quit"> {
  /** Whether a quit now would lose the pages read or the answers, as they could not be written. */
  readonly loses: () => boolean;
  /** The write of them under way, if any, which a quit waits for before it asks. */
  readonly settled: () => Promise<void> | undefined;
}

/** Serves the one CV built with the agent, once it has back what it held before a restart. */
export async function serveCvBuild(
  window: BrowserWindow,
  text: i18n,
  services: BuildServices & Pick<SettingsKeeper, "onSaved"> & { readonly told: () => void },
): Promise<ServedBuild> {
  const { workspace, failed, told } = services;
  const drafts = draftsOf({ workspace, part: "build", schema: BuildDraftSchema, failed });
  const build = cvBuild({
    ...services,
    page: pageOf(services),
    words: wordsIn(text),
    keep: drafts.keep,
    changed: () => {
      if (!window.isDestroyed()) window.webContents.send(BUILD_CHANNELS.changed);
      told();
    },
  });
  services.onSaved(build.settingsSaved);
  const before = await drafts.load();
  if (before !== undefined) build.restore(before);
  handle(window, BUILD_CHANNELS.get, BuildForSchema, build.get);
  handle(window, BUILD_CHANNELS.start, StartBuildSchema, build.start);
  handle(window, BUILD_CHANNELS.read, ReadPartSchema, build.read);
  handle(window, BUILD_CHANNELS.drop, PartIdSchema, build.drop);
  handle(window, BUILD_CHANNELS.send, AgentSchema, build.send);
  handle(window, BUILD_CHANNELS.ask, AgentSchema, build.ask);
  handle(window, BUILD_CHANNELS.confirm, Schema.Undefined, build.confirm);
  handle(window, BUILD_CHANNELS.stop, Schema.Undefined, build.stop);
  handle(window, BUILD_CHANNELS.answer, BuildAnswerSchema, build.answer);
  handle(window, BUILD_CHANNELS.back, BuildPlaceSchema, build.back);
  handle(window, BUILD_CHANNELS.finish, Schema.Undefined, build.finish);
  handle(window, BUILD_CHANNELS.end, Schema.Undefined, build.end);
  return {
    saved: build.saved,
    sent: build.sent,
    status: build.status,
    loses: () => !drafts.safe(),
    settled: drafts.settled,
    quit: async () => {
      await build.quit();
      await drafts.settled();
    },
  };
}
