// What tab-host.ts runs for act-yes.e2e.ts: acts on a board's own form that stop just before they
// change the page, as while the person has not said yes, and the page changing meanwhile.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import type { ActAt } from "@applycalm/browser-engine/refusals";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { inPage, pressesOf, type Run, type Tab, takeOn } from "./tab-press.ts";

const VALUES =
  '[...document.querySelectorAll("#application-form :is(input, select, textarea)")].map((field) => field.type === "file" ? field.files.length : field.value).join("|")';

const typed = (ref: string): Act => ({ kind: "type", ref, text: "Mira" });
const clicked = (ref: string): Act => ({ kind: "click", ref });

/** Takes the act `asked` gives for `name`, stopped before it changes the page. */
async function look(tab: Tab, name: string, asked: (ref: string) => Act) {
  const seen: ActAt[] = [];
  const answer = await takeOn(tab, name, asked, {
    before: (at) => {
      seen.push(at);
      return "waits_for_yes";
    },
  });
  return { answer, seen };
}

/** What a second look sees of `name` once `change` ran on the page the agent read before it. */
async function sameAfter(tab: Tab, name: string, change: string) {
  const read = await tab.reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = found.find(([, { name: named }]) => named === name)?.[0] ?? "";
  // On the agent's one read, as a page that changes while a card waits is not read anew.
  const again = async () => {
    const seen: ActAt[] = [];
    const before = (at: ActAt) => {
      seen.push(at);
      return "waits_for_yes" as const;
    };
    const ended = new AbortController().signal;
    const scope = { folder: "", confirmedSites: [tab.run.page], ended, before };
    return { answer: await actTab(tab.reader, scope, typed(ref)), seen };
  };
  const { seen: before } = await again();
  await inPage(tab.page, `${change}; null`);
  const { answer, seen } = await again();
  return { answer, same: JSON.stringify(before) === JSON.stringify(seen) };
}

async function waitsIn(tab: Tab) {
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.7 made up");
  const steps: [string, (ref: string) => Act][] = [
    ["First name *", typed],
    [
      "Are you legally authorised to work in the country where you would work? *",
      (ref) => ({ kind: "select", ref, option: "Yes" }),
    ],
    ["Resume/CV *", (ref) => ({ kind: "upload", ref, path: "cv.pdf" })],
    ["Phone", (ref) => ({ kind: "press", ref, key: "Tab" })],
  ];
  const looks = [];
  for (const [name, asked] of steps) {
    const { answer, seen } = await look(tab, name, asked);
    looks.push({ answer, names: seen.map(({ control }) => control.name) });
  }
  const untouched = await inPage(tab.page, VALUES);
  const submit = await look(tab, "Submit application", clicked);
  const scrolled = await look(tab, "", () => ({ kind: "scroll", direction: "down" }));
  const yes = await takeOn(tab, "First name *", typed, { before: () => undefined });
  const no = await takeOn(tab, "Last name *", typed, { before: () => "not_allowed" });
  return {
    looks,
    untouched,
    submit,
    scrolled,
    yes,
    no,
    filled: await inPage(tab.page, VALUES),
    value: await sameAfter(tab, "Phone", 'document.getElementById("phone").value = "1"'),
    retyped: await sameAfter(tab, "Phone", 'document.getElementById("phone").type = "text"'),
    renamed: await sameAfter(
      tab,
      "Email *",
      'document.querySelector("label[for=email]").firstChild.data = "Work email "',
    ),
    regrouped: await sameAfter(
      tab,
      "Phone",
      'const group = document.createElement("fieldset"); group.innerHTML = "<legend>Your referee</legend>"; const label = document.querySelector("label[for=phone]"); label.before(group); group.append(label)',
    ),
    replaced: await sameAfter(
      tab,
      "LinkedIn profile",
      'const old = document.getElementById("question_linkedin"); old.replaceWith(old.cloneNode())',
    ),
  };
}

export const yesOfTab = (run: Run): Promise<void> => pressesOf(run, waitsIn);
