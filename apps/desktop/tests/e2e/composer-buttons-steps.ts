// What the end-to-end tests of the message box's buttons read from the page, and do in it.

/** One of the box's buttons as a person meets it: its name, whether it is off, its hover text. */
export interface BoxButton {
  readonly name: string;
  readonly off: boolean;
  readonly says: string;
}

/** The box's buttons among `names`, from the start of the foot to its end, as the page draws them. */
export function boxButtons(names: readonly string[]): BoxButton[] {
  const form = document.getElementById("composer")?.closest("form");
  if (!(form instanceof HTMLFormElement)) throw new Error("The page has no message box");
  const toEnd = getComputedStyle(form).direction === "rtl" ? -1 : 1;
  return [...form.querySelectorAll("button")]
    .filter((button) => names.includes(button.getAttribute("aria-label") ?? ""))
    .toSorted(
      (one, other) =>
        toEnd * (one.getBoundingClientRect().left - other.getBoundingClientRect().left),
    )
    .map((button) => ({
      name: button.getAttribute("aria-label") ?? "",
      off: button.disabled,
      says: button.title,
    }));
}

/**
 * Keeps each state the box's button `name` passes through from now on, for a state too short to
 * wait for: whether it is off, busy and turning, and its hover text.
 */
export function watchButton(name: string): void {
  const form = document.getElementById("composer")?.closest("form");
  if (!(form instanceof HTMLFormElement)) throw new Error("The page has no message box");
  const states: string[] = [];
  const times: number[] = [];
  const read = () => {
    const button = [...form.querySelectorAll("button")].find(
      (one) => one.getAttribute("aria-label") === name,
    );
    if (button === undefined) return;
    const icon = button.querySelector("svg");
    const turns = icon !== null && getComputedStyle(icon).animationName !== "none";
    const state = [
      button.disabled ? "off" : "on",
      button.ariaBusy === "true" ? "busy" : "idle",
      turns ? "turning" : "still",
      button.title,
    ].join(" | ");
    if (states.at(-1) === state) return;
    states.push(state);
    times.push(performance.now());
    // Kept outside the box, whose changes the watch hears.
    document.body.dataset["buttonStates"] = states.join("\n");
    document.body.dataset["buttonTimes"] = times.join("\n");
  };
  read();
  new MutationObserver(read).observe(form, { subtree: true, childList: true, attributes: true });
}

/** Keeps whether the box's button that reads `words` is off, once it shows, however short. */
export function watchWords(words: string): void {
  const form = document.getElementById("composer")?.closest("form");
  if (!(form instanceof HTMLFormElement)) throw new Error("The page has no message box");
  new MutationObserver(() => {
    const button = [...form.querySelectorAll("button")].find((one) => one.textContent === words);
    if (button) document.body.dataset["buttonWords"] = button.disabled ? "off" : "on";
  }).observe(form, { subtree: true, childList: true, attributes: true, characterData: true });
}

/** What `watchWords` has kept. */
export const watchedWords = (): string | undefined => document.body.dataset["buttonWords"];

/** When the page drew each state `watchButton` has kept, in its own milliseconds. */
export function watchedTimes(): number[] {
  return (document.body.dataset["buttonTimes"] ?? "").split("\n").map(Number);
}

/** The states `watchButton` has kept, the first first. */
export function watchedStates(): string[] {
  return (document.body.dataset["buttonStates"] ?? "").split("\n");
}
