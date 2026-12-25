// What the computer tells of itself, read in the order that keeps it true (ARCHITECTURE §6.5).
// Electron's part is passed in, so a test can be the computer.
import type { PowerState } from "../shared/background.ts";

export interface Computer {
  readonly lowPower: () => Promise<boolean | undefined>;
  readonly locked: () => boolean;
  readonly onBattery: () => boolean;
  /** How hot a Mac is, in Electron's words. */
  readonly heat: () => string;
  readonly online: () => boolean;
}

export async function powerOf(computer: Computer): Promise<PowerState> {
  // This one takes a moment, in which the screen can lock, so the rest is read after it.
  const lowPower = await computer.lowPower();
  const heat = computer.heat();
  return {
    lowPower,
    onBattery: computer.onBattery(),
    hot: heat === "serious" || heat === "critical",
    offline: !computer.online(),
    locked: computer.locked(),
  };
}
