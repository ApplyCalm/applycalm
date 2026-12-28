import type { FormOf } from "../../profile/forms.ts";

/** What a part of My profile opens its forms with. */
export interface Opens {
  readonly opens: (of: FormOf) => void;
}
