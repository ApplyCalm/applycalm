// The form of My profile the person has open, which its own screen and the list of currencies share,
// kept in step with the connection. A form starts anew each time it opens.
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import type { FormOf } from "./forms.ts";
import { type FormDone, OpenForm } from "./open-form.ts";

export class ProfileDesk {
  readonly #link: PhoneLink;
  readonly #done: (done: FormDone) => void;
  readonly #forms = new Map<string, OpenForm>();

  constructor(link: PhoneLink, done: (done: FormDone) => void) {
    this.#link = link;
    this.#done = done;
    link.listen(() => {
      for (const form of this.#forms.values()) form.follow();
      if (link.view().state !== "paired") this.#forms.clear();
    });
  }

  form(of: FormOf): OpenForm {
    const key = JSON.stringify(of);
    const held = this.#forms.get(key);
    // One that just saved can still be on its way off the screen as the person adds another row.
    if (held !== undefined && held.shown().end === undefined) return held;
    const form = new OpenForm(of, this.#link, this.#done);
    this.#forms.set(key, form);
    return form;
  }

  /** The person left `form`, and with it what they had not saved. */
  close(form: OpenForm): void {
    for (const [key, held] of this.#forms) if (held === form) this.#forms.delete(key);
  }
}
