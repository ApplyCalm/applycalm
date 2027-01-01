import type { BrowserWindow } from "electron";
import { SetupIdSchema } from "../shared/providers.ts";
import { SETUP_CHANNELS, setupAddOn, SetupLookSchema } from "../shared/setup-calls.ts";
import { handle } from "./ipc.ts";
import { addSetup, changeLook, removeSetup, type SetupServices } from "./setups.ts";

/** Adding or removing a setup waits for a launch field still being saved (tool-setup-ipc.ts). */
export function serveSetups(
  window: BrowserWindow,
  services: SetupServices,
  /** Ends a sign-in to the setup that goes. */
  cancelSignIn: (id: string) => void,
): void {
  const { tools, editSettings, searchRoots } = services;
  handle(window, SETUP_CHANNELS.add, setupAddOn(searchRoots.platform), (add) =>
    tools.saving.inTurn(() => addSetup(services, add)),
  );
  handle(window, SETUP_CHANNELS.look, SetupLookSchema, (look) =>
    editSettings((current) => changeLook(current, look)),
  );
  handle(window, SETUP_CHANNELS.remove, SetupIdSchema, (id) => {
    cancelSignIn(id);
    return tools.saving.inTurn(() => removeSetup(services, id));
  });
}
