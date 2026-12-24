// What tab-host.ts runs for act-yes.e2e.ts on a page with frames: one frame loads another document
// between the agent's read and an act, or while a card waits, as a chat or a notice does.
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";

/** Loads another document in the frame of the page with the id `id`. */
const loads = (tab: Tab, id: string) =>
  inPage(
    tab.page,
    `new Promise((done) => { const frame = document.getElementById("${id}"); frame.addEventListener("load", () => done(null), { once: true }); frame.contentWindow.location.reload(); })`,
  );

/** What the fields of the page and of its form's frame hold. */
const VALUES =
  '[...document.querySelectorAll("input"), ...document.getElementById("questions").contentDocument.querySelectorAll("#first_name, #last_name")].map(({ value }) => value).join("|")';

/** Reads the page once, and gives what looks at typing in a field of it, and what types there. */
async function readOnce(tab: Tab) {
  const read = await tab.reader.snapshot();
  const shown = [...elementsOf("read" in read ? read.read.tree : "")];
  const act = (name: string, before: ActScope["before"]) => {
    const ref = shown.find(([, seen]) => seen.name === name)?.[0] ?? "";
    const scope = { folder: "", confirmedSites: [tab.run.page], before };
    const ended = new AbortController().signal;
    return actTab(tab.reader, { ...scope, ended }, { kind: "type", ref, text: "Mira" });
  };
  return {
    look: (name: string) => act(name, () => "waits_for_yes"),
    yes: (name: string) => act(name, () => undefined),
  };
}

/** Two fields of one frame, asked about and typed in as another frame loads each time. */
async function asOthersLoad(tab: Tab, [first, second]: readonly [string, string]) {
  const { look, yes } = await readOnce(tab);
  await loads(tab, "chat");
  const looks = [await look(first), await look(second)];
  await loads(tab, "chat");
  const typed = [await yes(first)];
  await loads(tab, "chat");
  typed.push(await yes(second));
  return { looks, typed };
}

async function framesIn(tab: Tab) {
  const own = await asOthersLoad(tab, ["Full name", "Town"]);
  const framed = await asOthersLoad(tab, ["First name *", "Last name *"]);
  const filled = await inPage(tab.page, VALUES);
  const { look, yes } = await readOnce(tab);
  await loads(tab, "questions");
  // Reading the page for one field shows the new document of the frame to Playwright too.
  const beside = await look("Full name");
  const reloaded = [await look("First name *"), await yes("First name *")];
  return { own, framed, filled, beside, reloaded, left: await inPage(tab.page, VALUES) };
}

export const yesInFrames = (run: Run): Promise<void> => pressesOf(run, framesIn);
