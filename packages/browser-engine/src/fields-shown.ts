// Which fields a tab shows, so that a look at the page counts only for pictures of the same fields:
// a site can show a step for a moment and go on by itself before anything looks (tab-recorder.ts).
// Tested on real tabs in apps/desktop/tests/e2e/tab-recorded.e2e.ts.
import { createHash } from "node:crypto";
import type { WebContents } from "electron";
import { framesOf } from "./frames.ts";

// Every control with what may name it and whether it shows, also in the page's shadow roots. The
// words around one are cut short, as a form of many fields holds them all. No value is read.
const FIELDS = `(() => {
  const asks = 'input, select, textarea, [contenteditable], [role="textbox"], [role="searchbox"], ' +
    '[role="spinbutton"], [role="combobox"], [role="listbox"], [role="slider"], ' +
    '[role="checkbox"], [role="radio"], [role="switch"]';
  const names = ["type", "autocomplete", "name", "id", "role", "title", "placeholder", "aria-label"];
  const said = (node) => (node?.textContent ?? "").trim().slice(0, 500);
  const around = (node) => {
    for (let at = node.parentElement; at !== null; at = at.parentElement)
      if (said(at) !== "") return said(at);
    return "";
  };
  const byId = (node) => (node.getAttribute("aria-labelledby") ?? "").split(/\\s+/)
    .map((id) => said(id === "" ? null : node.getRootNode().getElementById?.(id)));
  const found = [];
  const walk = (root) => {
    for (const node of root.querySelectorAll("*")) {
      if (node.shadowRoot !== null) walk(node.shadowRoot);
      if (!node.matches(asks)) continue;
      const own = names.map((name) => node.getAttribute(name) ?? "");
      const labels = [...(node.labels ?? [])].map(said);
      const near = [said(node.previousSibling), said(node.nextSibling), around(node)];
      found.push([...own, ...labels, ...byId(node), ...near, node.checkVisibility()]);
    }
  };
  walk(document);
  return JSON.stringify(found);
})()`;
// How long the frames have to answer. One that hangs or moves on may never.
const LIMIT_MS = 1000;

/**
 * A mark of the fields each frame of `page` shows and of its address, which another field, another
 * name of one or another address changes. Nothing when a frame gives no answer.
 */
export async function fieldsShown(page: WebContents): Promise<string | undefined> {
  const each = framesOf(page).map(async (frame) => {
    const said: unknown = await frame.executeJavaScript(FIELDS);
    return JSON.stringify([frame.frameTreeNodeId, frame.url, said]);
  });
  if (each.length === 0) return undefined;
  const { promise: late, resolve } = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => resolve(undefined), LIMIT_MS);
  const [read] = await Promise.allSettled([Promise.race([Promise.all(each), late])]);
  clearTimeout(timer);
  if (read.status === "rejected" || read.value === undefined) return undefined;
  return createHash("sha256").update(read.value.join("\n")).digest("base64");
}
