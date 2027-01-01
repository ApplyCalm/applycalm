// The while in which nothing takes a press after a sheet came, changed or closed.
import type { Clock } from "@applycalm/core/phone-side/clock";

/** The usual longest gap of a double press, whose second one would else land on what stands there
 * now, as the desktop has it (renderer/workspace/stop-phase.ts). */
export const LANDED_MS = 500;

export class Landing {
  readonly #clock: Clock;
  #stop: (() => void) | undefined;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  /** A sheet came, moved, shows something else or closed. */
  readonly landed = (): void => {
    this.#stop?.();
    this.#stop = this.#clock.after(LANDED_MS, () => (this.#stop = undefined));
  };

  /** Whether a press does nothing now. */
  readonly holds = (): boolean => this.#stop !== undefined;
}
