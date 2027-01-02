// The Save of the CV import under way, and who pressed it: the computer's own page, or a phone that
// goes on with the import of its file (ARCHITECTURE §8).
import type { ImportReview, ImportSave } from "@applycalm/core/import-review";
import type { SaveResult } from "../shared/import-review.ts";
import type { Phase } from "./cv-import-kept.ts";

/** A Save from a phone: whose it is, and whether the review with what was changed in it on the
 * computer is still the one that phone showed. */
export interface PhoneSave {
  readonly by: number | undefined;
  readonly agrees: (review: ImportReview, values: Readonly<Record<string, string>>) => boolean;
}

/** What a Save came to. Only a phone's can be `changedSince`, and then it saved nothing. */
export type Came = SaveResult | { readonly kind: "changedSince" };

/** The last Save: the import it was of, the phone that pressed it, and its CVs. */
export interface LastSaved {
  readonly at: number;
  readonly by: number | undefined;
  readonly cvs: readonly number[];
}

/** Whether the review a Save goes by is the one `phone` showed. The computer's own page names none. */
export const agreesIn = (phase: Phase, phone: PhoneSave | undefined) => {
  if (phone === undefined) return undefined;
  const values = phase.kind === "review" ? phase.values : new Map<string, string>();
  return (review: ImportReview) => phone.agrees(review, Object.fromEntries(values));
};

/** The presses of Save, each of which `saves` once. */
export function pressesOf(
  saves: (input: ImportSave, phone?: PhoneSave) => Promise<Came>,
  changed: () => void,
) {
  let saving: { readonly came: Promise<Came>; readonly byPhone: boolean } | undefined;
  // A second press, as after coming back while the first one saves, joins it.
  const press = (input: ImportSave, phone?: PhoneSave): Promise<Came> => {
    saving ??= {
      byPhone: phone !== undefined,
      came: saves(input, phone).finally(() => {
        saving = undefined;
        changed();
      }),
    };
    return saving.came;
  };
  const save = async (input: ImportSave): Promise<SaveResult> => {
    if (saving?.byPhone === true) {
      // The phone hears why its own saved nothing. What the computer shows is then still to be saved.
      const [end] = await Promise.allSettled([saving.came]);
      if (end.status === "fulfilled" && end.value.kind === "saved") return end.value;
      return save(input);
    }
    const came = await press(input);
    if (came.kind === "changedSince") throw new Error("The computer's own Save names no review.");
    return came;
  };
  return {
    save,
    saveFor: (input: ImportSave, phone: PhoneSave): Promise<Came> => {
      const came = press(input, phone);
      // The page knows of its own press, and has to hear of a phone's.
      changed();
      return came;
    },
    settled: () => saving && Promise.allSettled([saving.came]).then(() => undefined),
  };
}
