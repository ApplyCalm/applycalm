// The sentence of one step the agent asks to take in the page, in parts, so that the card can set
// the page's own words and the value apart from the app's.
import type { AskStep } from "@applycalm/harness-bridge/asks";
import type { TFunction } from "i18next";
import { standsAlone } from "./approval-shown.ts";

export type StepPart =
  | { readonly is: "words"; readonly text: string }
  | { readonly is: "field" }
  | { readonly is: "value" };

const MARKS = { field: "<field>", value: "<value>" } as const;
const PLACES = /(<field>|<value>)/u;

function sentence(t: TFunction, step: AskStep): string {
  if (step.does === "type") {
    if (step.value === undefined || step.value === "") return t("approval.stepClear", MARKS);
    return standsAlone(step) ? t("approval.stepWrite", MARKS) : t("approval.stepFill", MARKS);
  }
  if (step.does === "choose") return t("approval.stepChoose", MARKS);
  if (step.does === "tick") return t("approval.stepTick", MARKS);
  if (step.does === "untick") return t("approval.stepUntick", MARKS);
  if (step.does === "attach") return t("approval.stepAttach", MARKS);
  return step.does === "pressButton"
    ? t("approval.stepPress", MARKS)
    : t("approval.stepKey", MARKS);
}

/** What `step` does, in words, with the places where its field and its value stand. */
export const stepSentence = (t: TFunction, step: AskStep): readonly StepPart[] =>
  sentence(t, step)
    .split(PLACES)
    .filter((part) => part !== "")
    .map((part) => {
      if (part === MARKS.field) return { is: "field" };
      return part === MARKS.value ? { is: "value" } : { is: "words", text: part };
    });

/** The last part of a file's path, on either kind of system. */
export const fileName = (path: string): string => path.split(/[\\/]/u).at(-1) ?? path;
