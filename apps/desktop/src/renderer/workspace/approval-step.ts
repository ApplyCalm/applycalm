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
  // Only a name the page gives stands in quotation marks, so the app's own words show as such.
  const field =
    step.field === undefined ? MARKS.field : t("approval.fieldName", { name: MARKS.field });
  const marks = { field, value: MARKS.value };
  // An empty text, and an option with no words, both leave the field with no answer.
  const takesValue = step.does === "type" || step.does === "choose";
  if (takesValue && (step.value ?? "") === "") return t("approval.stepClear", marks);
  if (step.does === "type")
    return standsAlone(step) ? t("approval.stepWrite", marks) : t("approval.stepFill", marks);
  if (step.does === "choose") return t("approval.stepChoose", marks);
  if (step.does === "tick") return t("approval.stepTick", marks);
  if (step.does === "untick") return t("approval.stepUntick", marks);
  if (step.does === "attach") return t("approval.stepAttach", marks);
  return step.does === "pressButton"
    ? t("approval.stepPress", marks)
    : t("approval.stepKey", marks);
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
