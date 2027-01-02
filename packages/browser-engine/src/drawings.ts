// Waits until a tab's page drew what it shows, so a picture made after that is no older
// (pictures.ts). Tested on real tabs in apps/desktop/tests/e2e/phone-stream-ends.e2e.ts.
import { Schema } from "effect";
import type { WebContents, WebFrameMain } from "electron";
import { framesOf } from "./frames.ts";
import { loadHeld } from "./held.ts";

// Chromium may begin a page's next frame before it drew the last, so the second can come too early.
// It lets few of them wait to be drawn, and by the fourth the page's change was.
const DRAWS =
  "let more = 4; const next = () => (more-- > 0 ? requestAnimationFrame(next) : done(true)); next();";
/** Ends once a page drew what it shows now. */
export const DRAWN = `new Promise((done) => { ${DRAWS} })`;
// A frame that was never painted, or is scrolled out of sight, draws nothing to wait for.
const FRAME_DRAWN = `new Promise((ends) => {
  const sight = new IntersectionObserver((seen) => {
    if (!seen.at(-1).isIntersecting) done("away");
  });
  const done = (how) => { sight.disconnect(); ends(how); };
  if (performance.getEntriesByName("first-paint").length === 0) return done("drawn");
  sight.observe(document.documentElement);
  ${DRAWS}
})`;

/**
 * Lets a watched tab draw in a window nobody can see, or ends that: one the person closed while the
 * app goes on, one behind another window or a locked screen. Chromium on Windows stops drawing in
 * each of them and on Linux in a closed one, and a picture asked for then never comes. A Mac draws on.
 */
export function drawsUnseen(page: WebContents, draws: boolean): void {
  if (process.platform !== "darwin") page.setBackgroundThrottling(!draws);
}

// How often to look whether a frame that has yet to answer is still there, as one that goes or
// moves on never answers.
const LOOK_MS = 50;
// How long to wait for a frame that hangs, which takes no tap either.
const LIMIT_MS = 1000;

/**
 * Ends once `frame` drew what it shows now, or stays out of sight. One that just came into sight can
 * first hear that it is out of it, so it is asked twice. The wait is not the frame's own, whose timers
 * Chromium holds for up to a second while the window is out of sight.
 */
async function drew(frame: WebFrameMain): Promise<void> {
  const how: unknown = await frame.executeJavaScript(FRAME_DRAWN);
  if (how !== "away") return;
  await new Promise((done) => setTimeout(done, LOOK_MS));
  await frame.executeJavaScript(FRAME_DRAWN);
}

/** Whether `frame` and the frames around it are shown. The page itself may be out of sight. */
const isShown = (frame: WebFrameMain): boolean =>
  frame.parent === null || (frame.visibilityState === "visible" && isShown(frame.parent));

/** Whether `frame` draws apart from what holds it, as one from another site does. */
const isApart = ({ parent, processId }: WebFrameMain): boolean =>
  parent !== null && parent.processId !== processId;

/** What changes as a frame moves on to another document. */
const documentOf = ({ processId, routingId }: WebFrameMain) => `${processId}:${routingId}`;

/** Ends once each frame that draws apart from its page drew what it shows now, or shows no more. */
export async function framesDrew(page: WebContents): Promise<void> {
  const waited = new Map<WebFrameMain, string>();
  const { promise, resolve } = Promise.withResolvers<void>();
  const looks = () => {
    for (const [frame, document] of waited)
      if (frame.isDestroyed() || documentOf(frame) !== document || !isShown(frame))
        waited.delete(frame);
    if (waited.size === 0) resolve();
  };
  for (const frame of framesOf(page).filter((each) => isApart(each) && isShown(each))) {
    waited.set(frame, documentOf(frame));
    const answered = () => {
      waited.delete(frame);
      looks();
    };
    void drew(frame).then(answered, answered);
  }
  looks();
  const looking = setInterval(looks, LOOK_MS);
  const late = setTimeout(resolve, LIMIT_MS);
  await promise;
  clearInterval(looking);
  clearTimeout(late);
}

const WORLD = "applycalm-pictures";
const readTree = Schema.decodeUnknownSync(
  Schema.Struct({ frameTree: Schema.Struct({ frame: Schema.Struct({ id: Schema.String }) }) }),
);
const readWorld = Schema.decodeUnknownSync(Schema.Struct({ executionContextId: Schema.Number }));
const readAnswer = Schema.decodeUnknownSync(
  Schema.Struct({ result: Schema.Struct({ value: Schema.Unknown }) }),
);

/** Whether a form of the page, or of a frame of it, waits for the person's Send it. */
const isHeld = (page: WebContents): boolean => loadHeld(page, 0);

/**
 * What asks the page, in a world its own scripts cannot reach. While a form of it waits for Send it,
 * Chromium answers nothing through the debugger, and the page's own frame does.
 */
export async function asksOf(page: WebContents): Promise<(expression: string) => Promise<unknown>> {
  if (isHeld(page)) return async (expression) => page.mainFrame.executeJavaScript(expression);
  const { debugger: debuggee } = page;
  const { frame } = readTree(await debuggee.sendCommand("Page.getFrameTree")).frameTree;
  const world = { frameId: frame.id, worldName: WORLD };
  const { executionContextId: contextId } = readWorld(
    await debuggee.sendCommand("Page.createIsolatedWorld", world),
  );
  return async (expression) => {
    const params = { expression, contextId, awaitPromise: true };
    return readAnswer(await debuggee.sendCommand("Runtime.evaluate", params)).result.value;
  };
}

/**
 * What `work` says of the page, or no once a form of it begins or ends its wait for Send it, as what
 * was asked before may then get no answer.
 */
export async function untilHeld(page: WebContents, work: Promise<boolean>): Promise<boolean> {
  const before = isHeld(page);
  const { promise: turned, resolve } = Promise.withResolvers<boolean>();
  const looking = setInterval(() => {
    if (isHeld(page) !== before) resolve(false);
  }, LOOK_MS);
  try {
    return await Promise.race([work, turned]);
  } finally {
    clearInterval(looking);
  }
}
