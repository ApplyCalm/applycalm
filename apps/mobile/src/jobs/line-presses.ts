// What the person presses on the waiting line in the list, each once and one at a time. The next
// list the computer sends shows where the line stands.
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import type { Told } from "@applycalm/core/phone-side/open-job";

export type LinePress =
  | {
      readonly name: "moveInLine";
      readonly input: { readonly application: string; readonly before: string | null };
    }
  | { readonly name: "startWaiting"; readonly input: string }
  | {
      readonly name: "stopJob";
      readonly input: { readonly application: string; readonly inLine: true };
    }
  | { readonly name: "goOnWithLine" };

export interface LineShown {
  /** A press is under way. Every other one waits for it. */
  readonly sending: boolean;
  /** `lost` until the computer sends its list again. */
  readonly told: Extract<Told, "lost" | "notTaken"> | undefined;
}

export class LinePresses {
  readonly #link: PhoneLink;
  readonly #listeners = new Set<() => void>();
  #shown: LineShown = { sending: false, told: undefined };

  constructor(link: PhoneLink) {
    this.#link = link;
    link.onMessage(({ type }) => {
      if (type === "needsYou" && this.#shown.told === "lost") this.heard();
    });
  }

  readonly shown = (): LineShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person has read what was said about their last press. */
  readonly heard = (): void => this.#show({ told: undefined });

  readonly press = async (press: LinePress): Promise<void> => {
    if (this.#shown.sending || !this.#link.isOpen()) return;
    this.#show({ sending: true, told: undefined });
    const end = await this.#link.ask(press.name, "input" in press ? press.input : undefined);
    // Start now answers false when no page is free for it.
    const refused = end.state === "refused" || (end.state === "done" && end.value === false);
    const lost = end.state === "unknown" ? "lost" : undefined;
    this.#show({ sending: false, told: refused ? "notTaken" : lost });
  };

  #show(change: Partial<LineShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }
}
