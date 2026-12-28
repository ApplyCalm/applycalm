import { use, useState } from "react";
import { defaultAgent } from "../../shared/fallback.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { type SettingsState, showsAnew } from "../use-settings.ts";
import type { BuildSteps } from "./use-build.ts";

/** Sends the pages or the answers to the agent, and tells when the person's own files hold it up. */
export function useSend(state: SettingsState, { run }: BuildSteps) {
  const address = use(PageAddressContext);
  const [held, setHeld] = useState(false);
  const send = () => {
    setHeld(false);
    void run(async () => {
      const came = await window.applycalm.sendCvBuild(defaultAgent(state.settings));
      setHeld(came === "importOpen");
      if (came !== "sent") return;
      address.go("#cv/import/build");
      // The import says so when Settings name another agent by now, and then has to show that one.
      await showsAnew(state);
    });
  };
  return { send, held };
}
