import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { FrameDataContext, useFrameData } from "../frame/frame-data.ts";
import { FIRST_OPEN, SETTLED, WORKING_ON } from "../preview/data/index.ts";
import {
  laterCatalog,
  PICKER_ACCOUNTS,
  pickerCatalog,
  PICKS_LATER,
} from "../preview/data/picker.ts";
import { ACCOUNTS } from "../preview/data/providers.ts";
import { kestrelFill } from "../preview/data/kestrel-fill.ts";
import { kestrelRun, type RunState } from "../preview/data/kestrel-run.ts";
import type { Agent } from "../../shared/job.ts";
import type { Application } from "../preview/model.ts";
import type { SettingsState } from "../use-settings.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { AgentHeader } from "./AgentHeader.tsx";
import { AgentPane } from "./AgentPane.tsx";
import { AgentPicker } from "./AgentPicker.tsx";
import { BrowserPane } from "./BrowserPane.tsx";
import { Composer } from "./Composer.tsx";
import { Feed } from "./Feed.tsx";

interface WorkspaceProps {
  readonly route: string;
  readonly openId: string | undefined;
  /** A state of Kestrel's run no approved picture showed, such as "reading". */
  readonly variant?: string | undefined;
  readonly state: SettingsState;
}

/** The application as the page shows it. A job not read yet goes by "New application". */
function shown({ application, unread }: RunState, t: TFunction): Application {
  return unread ? { ...application, role: t("start.newApplication"), company: "" } : application;
}

/** Maya's Work account, on the model, reasoning and speed she picked for Kestrel. */
const PICKED: Agent = {
  account: ACCOUNTS[0]?.id ?? null,
  model: "gpt-6.2-astra",
  effort: "high",
  serviceTier: "priority",
};

/**
 * The agent picker of Kestrel's turn on the agent Maya picked, which keeps her picks on the page.
 * With `picksLater` it takes them only on the test's word, as the app takes a pick a moment later.
 */
function PreviewPicker({
  readCatalog,
  picksLater,
}: {
  readonly readCatalog: (account: string | null) => Promise<CodexView>;
  readonly picksLater: boolean;
}) {
  const [agent, setAgent] = useState(PICKED);
  const take = (change: Partial<Agent>) => setAgent((current) => ({ ...current, ...change }));
  return (
    <AgentPicker
      agent={agent}
      accounts={PICKER_ACCOUNTS}
      readCatalog={readCatalog}
      onPick={(change) => {
        if (picksLater) addEventListener(PICKS_LATER, () => take(change), { once: true });
        else take(change);
      }}
    />
  );
}

/** The working screen: the agent pane and the browser, side by side (DESIGN.md, Panes). */
export function Workspace({ route, openId, variant, state }: WorkspaceProps) {
  const { t } = useTranslation();
  const frame = useFrameData();
  // A settled application left Working on, and still opens from its row of the list.
  const opened =
    [...WORKING_ON, ...SETTLED].find((candidate) => candidate.id === openId) ?? FIRST_OPEN;
  // "agentLater" draws "agent" on a Codex that answers the Work account's models on the test's word,
  // and "agentPicksLater" on an app that takes a pick on the test's word. "agentWaits" is the turn
  // before, when the person has control and picks, so their message box shows Send.
  const later = variant === "agentLater";
  const picksLater = variant === "agentPicksLater";
  const picks = later || picksLater || variant === "agent" || variant === "agentWaits";
  const drawnAs = picks ? (variant === "agentWaits" ? "took" : "agent") : variant;
  const drawn =
    opened.id === "kestrel" && drawnAs !== undefined
      ? (kestrelRun(drawnAs) ?? kestrelFill(drawnAs))
      : undefined;
  const application = drawn === undefined ? opened : shown(drawn, t);
  // Each drawn state starts its message box and its pane afresh, with its own words and driver.
  const drawing = `${application.id}/${variant ?? ""}`;
  // Its row in Working on shows the same state.
  const workingOn = frame.workingOn.map((row) => (row.id === application.id ? application : row));
  return (
    <FrameDataContext value={{ ...frame, workingOn }}>
      <AppFrame screen={route} current="workspace" openId={application.id} state={state}>
        <AgentPane>
          <AgentHeader application={application} />
          <Feed key={application.id} application={application} />
          <Composer
            key={drawing}
            working={application.feed.some((item) => item.kind === "run" && item.live === true)}
            {...(drawn !== undefined && picks
              ? {
                  tools: (
                    <PreviewPicker
                      readCatalog={later ? laterCatalog : pickerCatalog}
                      picksLater={picksLater}
                    />
                  ),
                }
              : {})}
          />
        </AgentPane>
        <BrowserPane key={drawing} application={application} />
      </AppFrame>
    </FrameDataContext>
  );
}
