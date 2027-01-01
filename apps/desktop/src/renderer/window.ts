import type { AppUpdateBridge } from "../shared/app-update.ts";
import type { ApplyCalmBridge } from "../shared/bridge.ts";
import type { FindBridge } from "../shared/find-jobs.ts";
import type { FloatingBridge } from "../shared/floating-tab.ts";
import type { FollowUpBridge } from "../shared/follow-ups.ts";
import type { ForkCalls } from "../shared/forks.ts";
import type { KnownProvidersBridge } from "../shared/known-providers.ts";
import type { SetupBridge } from "../shared/setup-calls.ts";
import type { ToolSetupBridge } from "../shared/tool-calls.ts";
import type { LimitBridge } from "../shared/limits.ts";
import type { MentionCalls } from "../shared/mentions.ts";
import type { OtherComputerBridge } from "../shared/other-computer.ts";
import type { OutsideAgentsBridge } from "../shared/outside-agents.ts";
import type { ProblemBridge } from "../shared/problem-report.ts";
import type { ProfilesBridge } from "../shared/profile-calls.ts";
import type { RecordingBridge } from "../shared/recording-calls.ts";
import type { RewindCalls } from "../shared/job-queued.ts";
import type { StashCalls } from "../shared/message-stash.ts";
import type { ScoutBridge } from "../shared/scout.ts";
import type { SideChatCalls } from "../shared/side-chat.ts";
import type { TracesBridge } from "../shared/traces.ts";
import type { UseCountsBridge } from "../shared/use-counts.ts";
import type { TwoModelCalls } from "../shared/two-models.ts";
import type { UsageBridge } from "../shared/usage.ts";
import type { LineBridge } from "../shared/waiting-line.ts";

declare global {
  interface Window {
    /** Set by the preload script. */
    readonly applycalm: ApplyCalmBridge &
      FollowUpBridge &
      ScoutBridge &
      FindBridge &
      LineBridge &
      LimitBridge &
      UsageBridge &
      ProblemBridge &
      ProfilesBridge &
      KnownProvidersBridge &
      ToolSetupBridge &
      SetupBridge &
      TracesBridge &
      UseCountsBridge &
      FloatingBridge &
      RecordingBridge &
      OtherComputerBridge &
      OutsideAgentsBridge &
      AppUpdateBridge &
      StashCalls &
      MentionCalls &
      SideChatCalls &
      RewindCalls &
      ForkCalls &
      TwoModelCalls;
  }
}
