// The app's own workspace, whose jobs are told apart by the systems a test build has a stand-in for.
import { systemsStandIn } from "./test-run.ts";
import { openWorkspace } from "./workspace.ts";

export type { Workspace } from "./workspace.ts";

export const openAppWorkspace = (folder: string) =>
  openWorkspace(folder, systemsStandIn(process.env, APPLYCALM_TEST_BUILD));
