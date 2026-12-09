// What the end-to-end tests of the thread's look read from the page, and do in it.

/** What the person's message at `index` shows of its words, its cut, its button and its corners. */
export function messageFacts(index: number): {
  shows: number;
  holds: number;
  rem: number;
  cut: boolean;
  fades: boolean;
  button: string | null;
  open: string | null;
  end: [number, number];
  start: [number, number];
} {
  const bubble = document.querySelectorAll("[data-from=person]")[index];
  // The words stand in a part of their own, inside the part that cuts them.
  const cutter = bubble?.querySelector("p")?.parentElement?.parentElement;
  if (!(bubble instanceof HTMLElement) || !(cutter instanceof HTMLElement))
    throw new Error(`The feed has no message of the person at ${index}`);
  const button = bubble.querySelector("button");
  const corners = getComputedStyle(bubble);
  return {
    shows: cutter.clientHeight,
    holds: cutter.scrollHeight,
    rem: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
    cut: cutter.hasAttribute("data-find-fold"),
    fades: getComputedStyle(cutter).maskImage.includes("linear-gradient"),
    button: button?.textContent ?? null,
    open: button?.getAttribute("aria-expanded") ?? null,
    end: [
      Number.parseFloat(corners.borderStartEndRadius),
      Number.parseFloat(corners.borderEndEndRadius),
    ],
    start: [
      Number.parseFloat(corners.borderStartStartRadius),
      Number.parseFloat(corners.borderEndStartRadius),
    ],
  };
}

/** Where the feed stands, in px from its start. */
export function feedTop(): number {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  return feed.scrollTop;
}

/** Puts the feed on its very start. */
export async function toStart(): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  feed.scrollTop = 0;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/** How far the foot of the first message's cut lies under the top of the feed's view. */
export function cutFromTop(): number {
  const feed = document.querySelector("[data-part=feed]");
  const cutter = document.querySelector("[data-find-fold]");
  if (feed === null || cutter === null) throw new Error("The feed has no cut message");
  return cutter.getBoundingClientRect().bottom - feed.getBoundingClientRect().top;
}

/** How far the button at `words` lies inside the feed's view: under its top, and over its foot. */
export function buttonInView(words: string): { fromTop: number; fromFoot: number } {
  const feed = document.querySelector("[data-part=feed]");
  const button = [...document.querySelectorAll("[data-from=person] button")].find(
    (found) => found.textContent === words,
  );
  if (feed === null || button === undefined) throw new Error(`The feed has no button ${words}`);
  const view = feed.getBoundingClientRect();
  const box = button.getBoundingClientRect();
  return { fromTop: box.top - view.top, fromFoot: view.bottom - box.bottom };
}

/** Whether the match find has in hand lies in the feed's view, under the find bar. */
export function inHandInView(): boolean {
  const feed = document.querySelector("[data-part=feed]");
  const bar = document.querySelector("[data-part=find]");
  const [mark] = [...(CSS.highlights.get("applycalm-find-in-hand") ?? [])];
  if (feed === null || bar === null || !(mark instanceof AbstractRange)) return false;
  // A mark keeps where its words were when it was made. A range made now reads them.
  const range = new Range();
  range.setStart(mark.startContainer, mark.startOffset);
  range.setEnd(mark.endContainer, mark.endOffset);
  const rect = range.getBoundingClientRect();
  return (
    rect.top >= bar.getBoundingClientRect().bottom &&
    rect.bottom <= feed.getBoundingClientRect().bottom
  );
}

/**
 * Presses "Scroll to end" and one frame later the button at `words` of a message, as a person can
 * while the feed is on its way. Notes where the feed stood at that press.
 */
export async function pressOnTheWay(asked: {
  readonly toEnd: string;
  readonly words: string;
}): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  const buttons = [...document.querySelectorAll("button")];
  const toEnd = buttons.find((found) => found.textContent === asked.toEnd);
  const button = buttons.find((found) => found.textContent === asked.words);
  if (!(feed instanceof HTMLElement) || toEnd === undefined || button === undefined)
    throw new Error("The page has no feed, no Scroll to end, or no such button");
  toEnd.click();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  feed.dataset["pressTop"] = String(feed.scrollTop);
  button.click();
}

/**
 * Presses the message's button, which reads `first`, and again once it reads `second`: after
 * the frame that answered the first press and before the next one. Notes where the feed stood at
 * the second press.
 */
export async function pressTwice(asked: {
  readonly first: string;
  readonly second: string;
}): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  const button = document.querySelector("[data-from=person] button");
  if (!(feed instanceof HTMLElement) || !(button instanceof HTMLElement))
    throw new Error("The feed has no message with a button");
  if (button.textContent !== asked.first) throw new Error(`The button reads ${button.textContent}`);
  button.click();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // A message's task runs once the frame has told its changes of size, and before the next frame.
  await new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.addEventListener("message", resolve, { once: true });
    channel.port1.start();
    channel.port2.postMessage(0);
  });
  if (button.textContent !== asked.second)
    throw new Error(`The button reads ${button.textContent}`);
  feed.dataset["pressTop"] = String(feed.scrollTop);
  button.click();
}

/** How far the feed went since the press that `pressOnTheWay` or `pressTwice` noted, in px. */
export function sincePress(): number {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  return feed.scrollTop - Number(feed.dataset["pressTop"]);
}

/** Writes `phrases` into a field one after another with no frame between, as fast keys can. */
export function writeAtOnce(field: Element, phrases: readonly string[]): void {
  if (!(field instanceof HTMLInputElement)) throw new Error("The field is no input");
  for (const phrase of phrases) {
    // The setter of every input, past the one React put on this field, so React hears a change.
    Reflect.set(HTMLInputElement.prototype, "value", phrase, field);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
