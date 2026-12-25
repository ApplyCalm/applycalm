// Serves the sign-in and sign-out of the providers whose own tool ApplyCalm runs.
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { CliKeySchema, ProviderSignInSchema, type ToolKey } from "../shared/providers.ts";
import type { CodexSignInLinkResult } from "../shared/settings-info.ts";
import type { CliServices } from "./cli-catalog.ts";
import { cliRuns } from "./cli-runs.ts";
import { handle } from "./ipc.ts";
import { copied, opened } from "./open-link.ts";
import { providerSignIns, type SignInServices } from "./provider-sign-ins.ts";
import { signInLimit } from "./test-run.ts";
import { CLOSED } from "./vendor-sign-in.ts";

/** Serves them, and answers how the app's quit ends those still running, or the page one of them. */
export function serveProviderSignIns(
  window: BrowserWindow,
  services: CliServices & Pick<SignInServices, "cliCatalog" | "signInChanged" | "tools">,
): { readonly quit: () => Promise<void>; readonly cancel: (key: ToolKey) => void } {
  const closed = new AbortController();
  window.once("closed", () => closed.abort(CLOSED));
  const signIns = providerSignIns({
    ...services,
    ...signInLimit(process.env, APPLYCALM_TEST_BUILD),
    runs: cliRuns,
    closed: closed.signal,
    open: opened,
    tell: (page) => {
      if (!window.isDestroyed()) window.webContents.send(CHANNELS.providerSignInPage, page);
    },
  });
  handle(window, CHANNELS.signInProvider, ProviderSignInSchema, signIns.run);
  handle(window, CHANNELS.cancelProviderSignIn, CliKeySchema, signIns.cancel);
  handle(window, CHANNELS.signOutProvider, CliKeySchema, signIns.signOut);
  // The page names the setup and never holds its link.
  handle(window, CHANNELS.openProviderSignIn, CliKeySchema, async (key) => {
    const link = signIns.link(key);
    if (link === undefined) return "ended" satisfies CodexSignInLinkResult;
    return (await opened(link)) ? "opened" : ("notOpened" satisfies CodexSignInLinkResult);
  });
  handle(window, CHANNELS.copyProviderSignInLink, CliKeySchema, async (key) => {
    const link = signIns.link(key);
    if (link === undefined) return "ended" satisfies CodexSignInLinkResult;
    return (await copied(link)) ? "copied" : ("notCopied" satisfies CodexSignInLinkResult);
  });
  const quit = () => {
    closed.abort(CLOSED);
    return signIns.quit();
  };
  return { quit, cancel: signIns.cancel };
}
