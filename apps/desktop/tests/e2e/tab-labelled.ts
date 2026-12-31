// What tab-host.ts runs for labelled.e2e.ts: reads a form that hides its radio buttons, boxes and
// file fields and draws them on labels, links and buttons, and answers it through them.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 800 };

interface Run {
  readonly page: string;
  readonly result: string;
}

export const treeOf = async (reader: PageReader): Promise<string> => {
  const read = await reader.snapshot();
  if ("read" in read) return read.read.tree;
  throw new Error(`The page gave no read: ${JSON.stringify(read)}`);
};

/** Each line of `tree` that `wanted` picks by its element, with its groups, and its ref left out. */
function linesWith(tree: string, wanted: (element: ElementLine) => boolean): readonly string[] {
  const lines = tree.split("\n");
  return elementLinesOf(tree).flatMap((element) => {
    if (!wanted(element)) return [];
    const { ref = "", index, seen } = element;
    const line = (lines[index] ?? "").trim().replace(` [ref=${ref}]`, "").replace("- ", "");
    return [[line, ...(seen.groups ?? [])].join(" < ")];
  });
}

/** The controls the page hides that the agent may act on. */
export const hiddenIn = (tree: string) => linesWith(tree, ({ ref }) => ref?.at(0) === "h");

/** The choices the read shows with no ref, as the person's are. */
export const theirsIn = (tree: string) =>
  linesWith(
    tree,
    ({ ref, seen }) => ref === undefined && ["checkbox", "radio"].includes(seen.role),
  );

/** The lines from the one that shows `words` on, `count` of them, each ref left out. */
function around(tree: string, words: string, count: number): readonly string[] {
  const lines = tree
    .split("\n")
    .map((line) => line.replaceAll(/ \[(?:ref=\w+|cursor=pointer)\]/g, ""));
  const from = lines.findIndex((line) => line.includes(words));
  const depth = (lines[from] ?? "").search(/\S/);
  return lines.slice(from, from + count).map((line) => line.slice(depth));
}

/** Ticks and uploads by the name of a control, each by a ref of one read. */
async function actsOf(
  reader: PageReader,
  run: Run,
  { confirmedSites = [run.page], mayDrive = () => undefined }: Partial<ActScope> = {},
) {
  const lines = elementLinesOf(await treeOf(reader));
  const folder = join(dirname(run.result), "application");
  const scope = { folder, confirmedSites, ended: new AbortController().signal, mayDrive };
  const refOf = (name: string) => {
    const named = lines.filter(({ ref, seen }) => ref !== undefined && seen.name === name);
    return (named.find(({ ref }) => ref?.startsWith("h")) ?? named[0])?.ref ?? "";
  };
  const tick = (name: string, checked = true) =>
    actTab(reader, scope, { kind: "check", ref: refOf(name), checked });
  const upload = (name: string) =>
    actTab(reader, scope, { kind: "upload", ref: refOf(name), path: "cv.pdf" });
  return { tick, upload, refOf };
}

export const inPage = async (page: WebContents, code: string): Promise<unknown> =>
  page.executeJavaScript(code);

const IN_PAGE = `(() => {
  const all = (root) => [...root.querySelectorAll("*")].flatMap((one) => [one, ...(one.shadowRoot ? all(one.shadowRoot) : [])]);
  const inside = document.querySelector("iframe").contentDocument;
  return [...all(document), ...all(inside)].filter((one) => one.localName === "input");
})()`;
const ticked = (page: WebContents) =>
  inPage(page, `${IN_PAGE}.filter((one) => one.checked).map((one) => one.id)`);
const holding = (page: WebContents) =>
  inPage(page, `${IN_PAGE}.filter((one) => one.files?.length > 0).map((one) => one.id)`);
const clicked = (page: WebContents) => inPage(page, "window.clicked.splice(0)");

/** What stays the person's, or is no such control. */
async function refusedIn(reader: PageReader, run: Run) {
  const { tick, upload } = await actsOf(reader, run);
  const away = await actsOf(reader, run, { confirmedSites: [] });
  return {
    passport: await upload("Upload a copy of your passport number page"),
    twoFiles: await upload("Upload two files"),
    leadsAway: await upload("Upload your photo here"),
    pastes: await upload("Paste resume"),
    birth: await tick("February"),
    sends: await tick("Submit application"),
    closed: await tick("Closed"),
    undone: await tick("Undone"),
    unpicked: await tick("كثيرا", false),
    unconfirmed: [await away.tick("No, later"), await away.upload("خطاب التقديم اختر الملف")],
  };
}

/** Ticks by a read from before the page changed what each label says. */
async function changedIn(reader: PageReader, page: WebContents, run: Run) {
  const stale = await actsOf(reader, run);
  await inPage(
    page,
    `document.getElementById("renamed").nextSibling.data = "Send"; document.getElementById("gone").closest("label").style.display = "none"; const two = document.getElementById("split-label").cloneNode(); two.textContent = "submit"; document.getElementById("split-label").firstChild.data = "Evenings"; document.getElementById("split-label").after(two); undefined`,
  );
  return [
    await stale.tick("Mornings"),
    await stale.tick("Afternoons"),
    // Its words are the same, now over two labels, one of which says that it sends.
    await stale.tick("Evenings submit"),
  ];
}

async function labelledIn(
  reader: PageReader,
  page: WebContents,
  run: Run,
  forms: { held: number },
) {
  const tree = await treeOf(reader);
  const read = {
    hidden: hiddenIn(tree),
    theirs: theirsIn(tree),
    march: around(tree, "Can you start in March?", 7),
    nights: around(tree, "I can work at night", 2),
    certificate: around(tree, "Certificate*", 4),
  };
  const { tick, upload, refOf } = await actsOf(reader, run);
  const before = refOf("Yes, in March");
  const ticks = {
    none: await tick("Yes, in March"),
    again: await tick("Yes, in March"),
    unseen: await tick("كثيرا"),
    nothing: await tick("I can work at night"),
    untouched: await tick("I can work at weekends", false),
    shadow: await tick("I can work in shifts"),
    beside: await tick("I agree to the long privacy notice of Orchard Lane"),
    frame: await tick("I walk"),
    // Nothing on the page is pressed, so what is drawn in, over or as the label takes nothing.
    allLink: await tick("All of it a link"),
    covered: await tick("Under a notice"),
    drawnButton: await tick("Drawn as a button"),
  };
  const presses = await clicked(page);
  const uploads = {
    label: await upload("Resume*"),
    drawn: await upload("خطاب التقديم اختر الملف"),
    button: await upload("Certificate* Choose File*"),
    link: await upload("إرفاق نموذج العمل"),
    away: await upload("Transcript"),
  };
  const after = {
    ticked: await ticked(page),
    holding: await holding(page),
    clicked: await clicked(page),
    address: page.getURL() === run.page,
    march: around(await treeOf(reader), "Can you start in March?", 7),
    // A control keeps its ref while its name stays, as one Playwright shows does.
    keepsRef: (await actsOf(reader, run)).refOf("Yes, in March") === before && before !== "",
  };
  const refused = await refusedIn(reader, run);
  const changed = await changedIn(reader, page, run);
  const tells = await (await actsOf(reader, run)).tick("Tells its site");
  const heldBefore = forms.held;
  // A form the tab stopped is the person's to send, so a fill turn gives them the tab at once.
  const mayDrive = () => {
    if (forms.held > heldBefore) throw new PersonsTab();
  };
  const posts = await (await actsOf(reader, run, { mayDrive })).tick("Posts the form");
  return { read, ticks, presses, uploads, after, refused, changed, tells, posts };
}

export async function labelledOfTab(run: Run): Promise<void> {
  const folder = join(dirname(run.result), "application");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "cv.pdf"), "%PDF-1.4 made-up CV");
  return withFormReader(run.result, async (reader, page, forms) => {
    await navigateTab(page, reader, run.page, { kind: "job-link" });
    return labelledIn(reader, page, run, forms);
  });
}

export async function withFormReader(
  result: string,
  read: (reader: PageReader, page: WebContents, forms: { held: number }) => Promise<object>,
): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  try {
    const forms = { held: 0 };
    const { page, place } = openTab(window, {
      onState: () => undefined,
      downloads: () => undefined,
      personDrives: () => false,
      agentHas: () => true,
      noMoreBoxes: () => "",
      forms: { takes: () => true, held: () => (forms.held += 1), ended: () => undefined },
    });
    place({ x: 0, y: 0, ...SIZE });
    const reader = pageReaderFor(page);
    try {
      writeFileSync(result, JSON.stringify(await read(reader, page, forms)));
    } finally {
      await reader.close();
    }
  } finally {
    window.destroy();
  }
}
