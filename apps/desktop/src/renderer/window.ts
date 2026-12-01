import type { ApplyCalmBridge } from "../shared/bridge.ts";

declare global {
  interface Window {
    /** Set by the preload script. */
    readonly applycalm: ApplyCalmBridge;
  }
}
