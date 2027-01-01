// A job link the person sends to start an application. It goes once for each press. When the answer
// is lost, only the list tells whether it started, and the computer starts no link twice.
import { LinkStarted } from "@applycalm/core/phone-link/applications";
import { Option, Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { linkIn } from "./pasted-link.ts";

/** Why no application opened after a press. */
export type StartTold =
  | Exclude<LinkStarted, { readonly kind: "started" }>
  | { readonly kind: "noLinkCopied" | "refused" | "unsure" | "updateComputer" };

export interface StartShown {
  readonly sending: boolean;
  readonly told: StartTold | undefined;
}

const decode = Schema.decodeUnknownOption(LinkStarted);

export class StartLink {
  readonly #link: PhoneLink;
  readonly #listeners = new Set<() => void>();
  #shown: StartShown = { sending: false, told: undefined };

  constructor(link: PhoneLink) {
    this.#link = link;
  }

  readonly shown = (): StartShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The person changed the text, so what was said of it is over. */
  readonly typed = (): void => this.#show({ ...this.#shown, told: undefined });

  /** The link in what the person copied, which takes the place of what they typed. */
  readonly pasted = (copied: string): string | undefined => {
    if (this.#shown.sending) return undefined;
    const link = linkIn(copied);
    this.#show({
      sending: false,
      told: link === undefined ? { kind: "noLinkCopied" } : undefined,
    });
    return link;
  };

  /** Sends the text and gives the application it started, if it did. */
  readonly send = async (text: string): Promise<string | undefined> => {
    if (this.#shown.sending || !this.#link.isOpen()) return undefined;
    this.#show({ sending: true, told: undefined });
    const end = await this.#link.ask("startJob", { sent: text.trim() });
    const over = (told: StartTold | undefined) => this.#show({ sending: false, told });
    if (end.state !== "done") {
      over({ kind: end.state === "unknown" ? "unsure" : end.state });
      return undefined;
    }
    const came = Option.getOrUndefined(decode(end.value));
    if (came === undefined) this.#link.outdated();
    over(came === undefined ? { kind: "unsure" } : came.kind === "started" ? undefined : came);
    return came?.kind === "started" ? came.application : undefined;
  };

  #show(shown: StartShown): void {
    this.#shown = shown;
    for (const changed of this.#listeners) changed();
  }
}
