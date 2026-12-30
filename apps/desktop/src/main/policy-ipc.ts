// IPC handlers for the organisation's part of Settings, Browser (rule 26).
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import type { PolicyShown } from "../shared/managed-policy.ts";
import { handle } from "./ipc.ts";
import type { ManagedPolicy } from "./managed-policy.ts";
import { opened } from "./open-link.ts";
import { guidesShown } from "./reviewed-playbooks.ts";

/** Serves what the organisation's file says, and the page for help it names. */
export function servePolicy(
  window: BrowserWindow,
  policy: ManagedPolicy | undefined,
  shipped: readonly Playbook[],
): void {
  handle(window, CHANNELS.managedPolicy, Schema.Undefined, (): PolicyShown | null =>
    policy === undefined
      ? null
      : {
          organization: policy.organization,
          sites: policy.sites,
          guides: guidesShown(policy, shipped),
          help: policy.supportUrl !== undefined,
        },
  );
  handle(window, CHANNELS.openPolicyHelp, Schema.Undefined, async () =>
    policy?.supportUrl === undefined ? false : opened(policy.supportUrl),
  );
}
