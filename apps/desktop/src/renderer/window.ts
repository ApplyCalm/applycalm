import type { ApplyCalmBridge } from "../shared/bridge.ts";
import type { FollowUpBridge } from "../shared/follow-ups.ts";
import type { ScoutBridge } from "../shared/scout.ts";

declare global {
  interface Window {
    /** Set by the preload script. */
    readonly applycalm: ApplyCalmBridge & FollowUpBridge & ScoutBridge;
  }
}
