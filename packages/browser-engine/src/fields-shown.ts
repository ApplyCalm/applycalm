// Which fields a tab shows, so that a read of the page counts only for pictures of the same fields:
// a site can show a step for a moment and go on by itself before anything reads it, or show a field
// only while a picture is made (tab-recorder.ts). Tested on real tabs in
// apps/desktop/tests/e2e/tab-recorded.e2e.ts. It asks in a world of ApplyCalm's own, so what a site
// changed in its own world, such as its timers, changes nothing here and hears nothing of it.
import { createHash } from "node:crypto";
import { Schema } from "effect";
import type { WebContents } from "electron";
import { sessionsOf } from "./frame-sessions.ts";
import { framesOf } from "./frames.ts";

// Every control with what may name it and whether it shows, every element's name for a screen
// reader, and the words on show, also in the page's shadow roots. The words go without their digits,
// so a counter that runs changes nothing. No box's value is read. A frame counts as a control, as
// it can hold fields. `meets` hears of each root the fields are in.
const LISTS = `
  const asks = 'input, select, textarea, [contenteditable], [role="textbox"], [role="searchbox"], ' +
    '[role="spinbutton"], [role="combobox"], [role="listbox"], [role="slider"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"], iframe, frame, object, embed';
  const names = ["type", "autocomplete", "name", "id", "role", "placeholder", "aria-labelledby"];
  const plain = (words) => (words ?? "").replace(/\\p{Nd}+/gu, "").replace(/\\s+/g, " ").trim();
  const byId = (node) => (node.getAttribute("aria-labelledby") ?? "").split(/\\s+/)
    .map((id) => plain(id === "" ? "" : node.getRootNode().getElementById?.(id)?.textContent));
  const seen = { opacityProperty: true, visibilityProperty: true };
  const list = (meets = () => undefined) => {
    const found = [location.href];
    const walk = (root) => {
      meets(root);
      const tops = root === document ? [document.body] : [...root.children];
      found.push(tops.map((top) => plain(top?.innerText)));
      for (const node of root.querySelectorAll("*")) {
        if (node.shadowRoot !== null) walk(node.shadowRoot);
        const said = [node.getAttribute("aria-label"), node.getAttribute("title")].map(plain);
        if (said.some((words) => words !== "")) found.push(said);
        if (!node.matches(asks)) continue;
        const own = names.map((name) => node.getAttribute(name) ?? "");
        const labels = [...(node.labels ?? [])].map((label) => plain(label.textContent));
        found.push([...own, ...labels, ...byId(node), node.checkVisibility(seen)]);
      }
    };
    walk(document);
    return JSON.stringify(found);
  };`;

// Notes any change of the fields until KEPT asks, also one the page takes back at once: after each
// change of the document, and before each time it draws, as a style alone can show a field.
const FOLLOWED = `(who) => {
  ${LISTS}
  const held = (globalThis.fieldFollowers ??= {});
  held[who]?.();
  const sees = new MutationObserver(() => looks());
  const all = { attributes: true, characterData: true, childList: true, subtree: true };
  const now = () => list((root) => sees.observe(root, all));
  const first = now();
  let same = true;
  let over = false;
  const looks = () => {
    if (same) same = now() === first;
    if (!same) sees.disconnect();
  };
  const draws = () => {
    if (over || !same) return;
    looks();
    requestAnimationFrame(draws);
  };
  const ends = () => {
    looks();
    over = true;
    sees.disconnect();
    clearTimeout(late);
    delete held[who];
    return same ? first : null;
  };
  // Nobody asks when no picture came, or when a read failed.
  const late = setTimeout(ends, 10000);
  held[who] = ends;
  requestAnimationFrame(draws);
  return first;
}`;
const KEPT = "(who) => globalThis.fieldFollowers?.[who]?.() ?? null";

// How long a page's frames have to answer. One that hangs or moves on may never.
const LIMIT_MS = 1000;

/** What `work` gives, or nothing after `limit`, the time a page's frames have to answer. */
export async function inTime<T>(work: Promise<T>, limit = LIMIT_MS): Promise<T | undefined> {
  const { promise: late, resolve } = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => resolve(undefined), limit);
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Who follows the fields: the picture on its way, or the read at work. Each has its own start. */
type Follower = "picture" | "read";

const WORLD = "applycalm-recording";

interface Tree {
  readonly frame: { readonly id: string };
  readonly childFrames?: readonly Tree[];
}
const Tree: Schema.Codec<Tree> = Schema.Struct({
  frame: Schema.Struct({ id: Schema.String }),
  childFrames: Schema.optionalKey(Schema.Array(Schema.suspend(() => Tree))),
});
const readTree = Schema.decodeUnknownSync(Schema.Struct({ frameTree: Tree }));
const idsOf = ({ frame, childFrames = [] }: Tree): string[] => [
  frame.id,
  ...childFrames.flatMap(idsOf),
];
const readWorld = Schema.decodeUnknownSync(Schema.Struct({ executionContextId: Schema.Number }));
const readSaid = Schema.decodeUnknownSync(
  Schema.Struct({ result: Schema.Struct({ value: Schema.optionalKey(Schema.Unknown) }) }),
);

/** What `script` says in each frame of the process of `session`, with the frame's id before it. */
async function saidInProcess(
  { debugger: debuggee }: WebContents,
  session: string | undefined,
  script: string,
): Promise<(string | undefined)[]> {
  const tree = readTree(await debuggee.sendCommand("Page.getFrameTree", {}, session)).frameTree;
  return Promise.all(
    idsOf(tree).map(async (frameId) => {
      const world = { frameId, worldName: WORLD };
      const { executionContextId: contextId } = readWorld(
        await debuggee.sendCommand("Page.createIsolatedWorld", world, session),
      );
      const params = { expression: script, contextId, returnByValue: true };
      const said = readSaid(await debuggee.sendCommand("Runtime.evaluate", params, session));
      const { value } = said.result;
      return typeof value === "string" ? `${frameId} ${value}` : undefined;
    }),
  );
}

/** What `script` says in each frame of `page`, or nothing when a frame is not known yet. */
async function saidIn(page: WebContents, script: string, who: Follower) {
  const sessions = [undefined, ...sessionsOf(page).values()];
  const asked = `(${script})(${JSON.stringify(who)})`;
  const each = await Promise.all(sessions.map((session) => saidInProcess(page, session, asked)));
  const said = each.flat().filter((one) => one !== undefined);
  const { length } = framesOf(page);
  return length === 0 || said.length !== length ? undefined : said.toSorted().join("\n");
}

/** What `script` says in each frame of `page`, as one mark, or nothing when a frame says nothing. */
async function markOf(
  page: WebContents,
  script: string,
  who: Follower,
): Promise<string | undefined> {
  const [said] = await Promise.allSettled([inTime(saidIn(page, script, who))]);
  if (said.status === "rejected" || said.value === undefined) return undefined;
  return createHash("sha256").update(said.value).digest("base64");
}

/**
 * A mark of the fields and the words each frame of `page` shows and of its address, which another
 * field, another name of one or another address changes. Nothing when a frame gives no answer.
 * Follows the fields from then on, until `fieldsKept` asks for the same `who`.
 */
export const fieldsFollowed = (page: WebContents, who: Follower) => markOf(page, FOLLOWED, who);

/** The mark `fieldsFollowed` gave, or nothing when anything changed since, if only for a moment. */
export const fieldsKept = (page: WebContents, who: Follower) => markOf(page, KEPT, who);
