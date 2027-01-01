// What became of the held forms that the person let go with Send it on a live page (live-page.ts).
import type { Picture } from "../../phone-link/live-tab.ts";
import type { PageShown, Told } from "./page-shown.ts";
import type { LiveLink } from "./tabs.ts";

interface HeldSend {
  readonly application: string;
  /** Names the form to the computer. */
  readonly form: string;
}

/** The page before the person, which two tabs can number alike. */
type Page = Pick<Picture, "tab" | "document">;

export class Sends {
  /** The form whose Send it has no answer yet, or never got one. */
  #open: string | undefined;
  /** The page that the last form to go out left. */
  #left: Page | undefined;

  /** Sends the form of the page `on`, and gives what to show of it. The computer refuses one it
   * let go before, so a refusal says that it did not go only where no Send it before is open. */
  async asks(
    link: Pick<LiveLink, "ask">,
    send: HeldSend,
    on: Page | undefined,
  ): Promise<Pick<Partial<PageShown>, "told" | "sent">> {
    const { application, form } = send;
    const before = this.#open === form;
    this.#open = form;
    const { state } = await link.ask("sendHeldForm", { application, form });
    const didNot = state === "refused" && !before;
    if (didNot || state === "done") this.#open = undefined;
    if (state !== "done") return { told: didNot ? "refused" : "maybeSent" };
    // Only the numbers, as the picture shows what the person filled in.
    this.#left = on && { tab: on.tab, document: on.document };
    return { told: "formSent", sent: form };
  }

  /** What to say once the page is another one than `on`, which the person wanted to hand back. */
  leftOf(on: Page | undefined): Told {
    const left = on !== undefined && on.tab === this.#left?.tab;
    return left && on.document === this.#left?.document ? "formSent" : "formChanged";
  }
}
