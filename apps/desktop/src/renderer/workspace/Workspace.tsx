import { AppFrame } from "../frame/AppFrame.tsx";
import { FIRST_OPEN, SETTLED, WORKING_ON } from "../preview/data/index.ts";
import type { SettingsState } from "../use-settings.ts";
import { AgentHeader } from "./AgentHeader.tsx";
import { BrowserPane } from "./BrowserPane.tsx";
import { Composer } from "./Composer.tsx";
import { Feed } from "./Feed.tsx";

interface WorkspaceProps {
  readonly route: string;
  readonly openId: string | undefined;
  readonly state: SettingsState;
}

/** The working screen: the agent pane and the browser, side by side (DESIGN.md, Panes). */
export function Workspace({ route, openId, state }: WorkspaceProps) {
  // A settled application left Working on, and still opens from its row of the list.
  const application =
    [...WORKING_ON, ...SETTLED].find((candidate) => candidate.id === openId) ?? FIRST_OPEN;
  return (
    <AppFrame screen={route} current="workspace" openId={application.id} state={state}>
      <div
        data-part="agent"
        className="flex w-agent-narrow shrink-0 flex-col border-e border-line wide:w-agent"
      >
        <AgentHeader application={application} />
        <Feed key={application.id} application={application} />
        <Composer working={application.agentDriving} />
      </div>
      <BrowserPane key={application.id} application={application} />
    </AppFrame>
  );
}
