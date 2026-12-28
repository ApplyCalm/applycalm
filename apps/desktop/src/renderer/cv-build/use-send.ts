import { use, useState } from "react";
import { defaultAgent } from "../../shared/fallback.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import type { BuildSteps } from "./use-build.ts";

/** Sends the pages or the answers to the agent, and tells when the person's own files hold it up. */
export function useSend({ settings }: SettingsState, { run }: BuildSteps) {
  const address = use(PageAddressContext);
  const [held, setHeld] = useState(false);
  const send = () => {
    setHeld(false);
    void run(async () => {
      const came = await window.applycalm.sendCvBuild(defaultAgent(settings));
      if (came === "sent") address.go("#cv/import/build");
      setHeld(came === "importOpen");
    });
  };
  return { send, held };
}
