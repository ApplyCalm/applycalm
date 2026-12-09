import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { FrameDataContext, useFrameData } from "../frame/frame-data.ts";
import { FIRST_OPEN, SETTLED, WORKING_ON } from "../preview/data/index.ts";
import { laterCatalog, PICKER_ACCOUNTS, pickerCatalog } from "../preview/data/picker.ts";
import { ACCOUNTS } from "../preview/data/providers.ts";
import { kestrelFill } from "../preview/data/kestrel-fill.ts";
import { kestrelRun, type RunState } from "../preview/data/kestrel-run.ts";
import type { Agent } from "../../shared/job.ts";
import type { Application } from "../preview/model.ts";
import type { SettingsState } from "../use-settings.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { AgentHeader } from "./AgentHeader.tsx";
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

/** The agent picker of Kestrel's turn on the agent Maya picked, which keeps her picks on the page. */
function PreviewPicker({
  readCatalog,
}: {
  readonly readCatalog: (account: string | null) => Promise<CodexView>;
}) {
  const [agent, setAgent] = useState(PICKED);
  return (
    <AgentPicker
      agent={agent}
      accounts={PICKER_ACCOUNTS}
      readCatalog={readCatalog}
      onPick={(change) => setAgent((current) => ({ ...current, ...change }))}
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
  // "agentLater" draws "agent" on a Codex that answers the Work account's models on the test's word.
  const later = variant === "agentLater";
  const drawnAs = later ? "agent" : variant;
  const drawn =
    opened.id === "kestrel" && drawnAs !== undefined
      ? (kestrelRun(drawnAs) ?? kestrelFill(drawnAs))
      : undefined;
  const application = drawn === undefined ? opened : shown(drawn, t);
  // Its row in Working on shows the same state.
  const workingOn = frame.workingOn.map((row) => (row.id === application.id ? application : row));
  return (
    <FrameDataContext value={{ ...frame, workingOn }}>
      <AppFrame screen={route} current="workspace" openId={application.id} state={state}>
        <div
          data-part="agent"
          className="flex w-agent-narrow shrink-0 flex-col border-e border-line wide:w-agent"
        >
          <AgentHeader application={application} />
          <Feed key={application.id} application={application} />
          <Composer
            working={application.agentDriving}
            {...(drawn !== undefined && drawnAs === "agent"
              ? { tools: <PreviewPicker readCatalog={later ? laterCatalog : pickerCatalog} /> }
              : {})}
          />
        </div>
        {/* Each drawn state of the run starts its pane afresh, with its own driver. */}
        <BrowserPane key={`${application.id}/${variant ?? ""}`} application={application} />
      </AppFrame>
    </FrameDataContext>
  );
}
