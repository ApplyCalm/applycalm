// A step the agent wants to take in the page, as its card shows it to the person (step-asks.ts),
// and what tells it from the same step on another element.
import type { ActAt } from "@applycalm/browser-engine/refusals";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { AskStep } from "@applycalm/harness-bridge/asks";
import { normalize } from "node:path";

/** An act that changes the page, so one a person can be asked about. */
export type Step = Exclude<Act, { readonly kind: "scroll" }>;

/** `step`, with a file's path as the browser reads it, so ./cv.pdf is the same step as cv.pdf. */
export const plainStep = (step: Step): Step =>
  step.kind === "upload" ? { ...step, path: normalize(step.path) } : step;

/**
 * What tells `step` from another one. The words an agent gives for what the field asks can differ
 * each time it sends the step, and a card shows none of them.
 */
export const keyOfStep = (step: Step): string =>
  JSON.stringify("means" in step ? { ...step, means: undefined } : step);

const DOES = {
  type: "type",
  select: "choose",
  upload: "attach",
  click: "pressButton",
  press: "pressKey",
} as const;

const doesOf = (step: Step): AskStep["does"] => {
  if (step.kind === "check") return step.checked ? "tick" : "untick";
  return DOES[step.kind];
};

function valueOf(step: Step, { option }: ActAt): string | undefined {
  if (step.kind === "type") return step.text;
  // The words the person will see chosen, as the agent may name an option by the page's own value.
  // An option with no words still answers the field when it has a value, so that names it.
  if (step.kind === "select" && option !== undefined)
    return option.label.trim() === "" ? option.value : option.label;
  if (step.kind === "select") return step.option;
  // As the browser reads the file, so a card names the one that goes in.
  if (step.kind === "upload") return normalize(step.path);
  return step.kind === "press" ? step.key : undefined;
}

/** `step` on the element of `at`, by the names the page gives it. */
export function askedStep(step: Step, at: ActAt): AskStep {
  const { name, placeholder = "", groups = [], beside = "", inside = [] } = at.control;
  // Beside a question, the words inside a list may be the answer it shows.
  const own = beside.trim() === "" ? inside.join(" ") : "";
  const field = [name, placeholder, own].find((words) => words.trim() !== "");
  const value = valueOf(step, at);
  const around = [...groups, beside].filter((words) => words.trim() !== "" && words !== field);
  return {
    does: doesOf(step),
    ...(field === undefined ? {} : { field }),
    about: [...new Set(around)],
    ...(value === undefined ? {} : { value }),
  };
}

/** The element a step is on, by its page and by what the read says of it. */
export function placeOfStep({ address, control }: ActAt): string {
  const { role, name, tag, type, groups, placeholder, beside } = control;
  return JSON.stringify([address, role, name, tag, type, groups, placeholder, beside]);
}

/**
 * What the person's yes was to, so a yes for one element lets no other one through, and a yes for one
 * option no other option. The words the page writes for the element tell a group renamed since.
 */
export const agreedAt = (at: ActAt): string =>
  JSON.stringify([placeOfStep(at), at.control.written, at.option]);

/**
 * `step` where the person said no to it, whichever way the agent names the option it chooses and
 * wherever the page has moved that option in its list since.
 */
export const refusedStep = (step: Step, at: ActAt): string =>
  JSON.stringify([
    keyOfStep(at.option === undefined || step.kind !== "select" ? step : { ...step, option: "" }),
    at.option === undefined ? undefined : [at.option.label, at.option.value],
    placeOfStep(at),
  ]);
