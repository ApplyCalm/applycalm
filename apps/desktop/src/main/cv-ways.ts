// The ways to a new CV (ARCHITECTURE §7, step 1): the import of files, and a CV built with the agent,
// which goes through that import.
import type { BrowserWindow } from "electron";
import type { i18n } from "i18next";
import { serveCvBuild } from "./cv-build-ipc.ts";
import { type ServedImport, serveCvImport } from "./cv-import-ipc.ts";
import type { FindTabs } from "./find-tabs.ts";
import type { TabUsers } from "./job-readers.ts";

type ImportOptions = Omit<Parameters<typeof serveCvImport>[2], "phonesNow">;
type PhonesNow = Parameters<typeof serveCvImport>[2]["phonesNow"];

/** What the rest of the app asks of the import. */
export type ServedWays = Omit<ServedImport, "kept" | "tell" | "goesOnWith">;

interface WaysOptions extends ImportOptions {
  readonly find: Pick<FindTabs, "onShow">;
  /** The applications at work, which are served after this and share the reading of a page. */
  readonly jobs: () => Pick<TabUsers, "readOnce"> | undefined;
}

export async function serveCvWays(
  window: BrowserWindow,
  text: i18n,
  { jobs: atWork, ...options }: WaysOptions,
  phonesNow: PhonesNow,
): Promise<ServedWays> {
  const imports = await serveCvImport(window, text, { ...options, phonesNow });
  const readOnce: TabUsers["readOnce"] = async (page, use) => {
    const jobs = atWork();
    if (jobs === undefined) throw new Error("A page was read before the app had started");
    return jobs.readOnce(page, use);
  };
  const { kept, tell: told, goesOnWith, ...served } = imports;
  const build = await serveCvBuild(window, text, {
    ...options,
    jobs: { readOnce },
    imports: kept,
    told,
  });
  goesOnWith(build);
  return {
    ...served,
    quit: async () => {
      await Promise.all([imports.quit(), build.quit()]);
    },
  };
}
