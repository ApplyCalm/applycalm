// The way back from ApplyCalm's own server to the computer's own addresses, for an app that stays
// connected for days. It tries them one after another beside the open connection. The computer keeps
// only the latest call of a device, so the two change over as soon as the handshake begins.
import type { KeyPair } from "../phone-link/crypto.ts";
import { type CallEvents, type CallTools, ComputerCall } from "./call.ts";
import type { Computer } from "./ways.ts";

interface WayBackOptions {
  readonly tools: Omit<CallTools, "meets">;
  /** How often it looks, or undefined for an app that never does. */
  readonly everyMs: number | undefined;
  /** What it looks for now, or undefined while the app has no computer through the server, or while
   * the person does something there that a change would end. */
  readonly wanted: () => { readonly own: KeyPair; readonly computer: Computer } | undefined;
  /** The computer answered on `call`, which takes the place of the open one. */
  readonly takes: (call: ComputerCall, host: string | undefined) => void;
  /** What the call says once it has that place. */
  readonly events: Pick<CallEvents, "heard" | "over">;
}

export class WayBack {
  readonly #options: WayBackOptions;
  #call: ComputerCall | undefined;
  #changing: PromiseWithResolvers<void> | undefined;
  #stopWaiting: (() => void) | undefined;

  constructor(options: WayBackOptions) {
    this.#options = options;
  }

  /** Ends once it is clear which connection is the one, or undefined where it is. Nothing is asked on
   * either before that. */
  settled(): Promise<void> | undefined {
    return this.#changing === undefined ? undefined : this.#allSettled();
  }

  /** One address after another can begin to change over. */
  async #allSettled(): Promise<void> {
    while (this.#changing !== undefined) await this.#changing.promise;
  }

  /** The app is connected, `throughServer` or not. */
  connected(throughServer: boolean): void {
    const { everyMs, tools } = this.#options;
    if (!throughServer) this.end();
    else if (everyMs !== undefined)
      this.#stopWaiting ??= tools.clock.after(everyMs, () => {
        this.#stopWaiting = undefined;
        this.connected(true);
        this.look();
      });
  }

  /** Looks at once, unless it does so already. */
  look(): void {
    if (this.#options.everyMs === undefined || this.#call !== undefined) return;
    const found = this.#options.wanted();
    if (found === undefined) return;
    const { hosts, home } = found.computer;
    this.#tries([...new Set([...hosts, ...(home === undefined ? [] : [home])])]);
  }

  /** The app has another call now, or none. */
  end(): void {
    this.#stopWaiting?.();
    this.#stopWaiting = undefined;
    this.#call?.end();
    this.#call = undefined;
    this.#settles();
  }

  #settles(): void {
    this.#changing?.resolve();
    this.#changing = undefined;
  }

  #tries([host, ...others]: readonly string[]): void {
    this.#call = undefined;
    const found = this.#options.wanted();
    if (host === undefined || found === undefined) return;
    const { own, computer } = found;
    const { tools, takes, events } = this.#options;
    let isTaken = false;
    const call = new ComputerCall(
      tools,
      { own, computer: { key: computer.key, port: computer.port, hosts: [host] } },
      {
        answered: () => {
          // The person can have begun something since the call left.
          const isFree = this.#options.wanted() !== undefined;
          if (isFree) this.#changing = Promise.withResolvers();
          else this.#call = undefined;
          return isFree;
        },
        opened: (at) => {
          isTaken = true;
          this.#call = undefined;
          takes(call, at);
        },
        heard: events.heard,
        over: (why) => {
          this.#settles();
          if (isTaken) events.over(why);
          else this.#tries(others);
        },
      },
    );
    this.#call = call;
    call.start();
  }
}
