// What tab-host.ts runs for file-sends.e2e.ts: answers each field of a page that sends something
// once it has its answer: a CV, a tick, an option or a line of text.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { personActs } from "@applycalm/browser-engine/agent-press";
import { dropForms } from "@applycalm/browser-engine/held";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { Schema } from "effect";
import { inPage, pressesOf, type Run, sitesOf, type Tab, takeOn } from "./tab-press.ts";

const FIELDS =
  'Array.from(document.querySelectorAll("[data-sends]"), (one) => [one.getAttribute("aria-label"), one.type])';
const readFields = Schema.decodeUnknownSync(
  Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
);

/** The act that answers the field of `ref`, by the `type` its page gives it. */
function answers(type: string, ref: string): Act {
  if (type === "checkbox" || type === "radio") return { kind: "check", ref, checked: true };
  if (type === "select-one") return { kind: "select", ref, option: "Dawn shift" };
  if (type === "textarea") return { kind: "type", ref, text: "I keep bees." };
  return { kind: "upload", ref, path: "cv.pdf" };
}

const uploads = (tab: Tab, name: string, mayDrive: () => void = () => undefined) =>
  takeOn(tab, name, (ref) => ({ kind: "upload", ref, path: "cv.pdf" }), { mayDrive });

/** An upload whose tab the person takes as it starts, and how far its page then scrolled. */
async function taken(tab: Tab) {
  await inPage(tab.page, "scrollTo(0, 0)");
  const answer = await uploads(tab, "Far down", () => {
    throw new PersonsTab();
  });
  return { answer, scrolled: await inPage(tab.page, "scrollY") };
}

async function sendsIn(tab: Tab) {
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.4 made-up CV");
  const held: Record<string, unknown> = {};
  for (const [name, type] of readFields(await inPage(tab.page, FIELDS))) {
    const answer = await takeOn(tab, name, (ref) => answers(type, ref));
    // What the page asks of its site is answered once what it sent before has left.
    await inPage(tab.page, 'fetch("/links").then(() => null)');
    held[name] = { answer, held: sitesOf(tab).length };
    dropForms();
    personActs(tab.page);
  }
  const answered = await inPage(tab.page, "window.answered");
  const far = await taken(tab);
  // A page that keeps its style from being read shows no one what its field says.
  await inPage(tab.page, "window.getComputedStyle = () => null; null");
  return { held, answered, far, unread: await uploads(tab, "Far down") };
}

export const fileSendsOfTab = (run: Run): Promise<void> => pressesOf(run, sendsIn);
