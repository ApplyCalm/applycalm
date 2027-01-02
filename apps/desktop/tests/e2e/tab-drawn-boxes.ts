// What tab-host.ts runs for drawn-boxes.e2e.ts: reads each small page of drawn-boxes.html, which
// hides its boxes with no label and draws a square and words beside them, and ticks them.
import { type Case, hiddenOf, type Run, tickIn, toldTo } from "./tab-labelled-open.ts";
import { theirsIn, treeOf, withFormReader } from "./tab-labelled.ts";
import { inPage } from "./tab-press.ts";

const pressedIn = ({ page }: Case) => inPage(page, "window.pressed.splice(0)");
const tickedIn = ({ page }: Case) =>
  inPage(page, '[...document.querySelectorAll("input:checked")].map((one) => one.id)');

/** Ticks each of `names` by the refs of one read, and gives what each answered. */
async function ticksOf(on: Case, tree: string, names: readonly string[]) {
  const ticks: [string, unknown][] = [];
  for (const name of names) ticks.push([name, await tickIn(on, tree, name)]);
  return Object.fromEntries(ticks);
}

/** Several boxes in one block, each before or after a part of its own with its words. */
async function severalOf(on: Case) {
  const hidden = await hiddenOf(on, "several");
  const tree = await treeOf(on.reader);
  const ticks = await ticksOf(on, tree, [
    "Mondays",
    "مساء",
    "Packing",
    "I read the safety plan",
    "Crane",
    "Keep my details",
    "Keep my place",
    "✓ I can cook",
    "By bus",
  ]);
  const off = await tickIn(on, tree, { name: "Tuesdays", checked: false });
  const pressed = await pressedIn(on);
  const refused = await ticksOf(on, tree, [
    "Sundays",
    "Submit application",
    "now",
    "By post",
    "By phone",
    "at once",
  ]);
  return {
    hidden,
    theirs: theirsIn(tree),
    ticks,
    off,
    pressed,
    refused,
    none: await pressedIn(on),
    ticked: await tickedIn(on),
    address: on.page.getURL().split("#").length,
  };
}

/** Boxes whose words stand beside a star, a message or another part with words. */
async function notedOf(on: Case) {
  const hidden = await hiddenOf(on, "noted");
  const tree = await treeOf(on.reader);
  const names = hidden.map((line) => /"(.*)"/.exec(line)?.[1] ?? "");
  const unclear = names.filter((name) =>
    /^Read the terms|Submit application$|(?:your details|by noon)$/.test(name),
  );
  const ticks = await ticksOf(
    on,
    tree,
    names.filter((name) => !unclear.includes(name)),
  );
  const pressed = await pressedIn(on);
  return {
    ticks,
    pressed,
    unclear: await ticksOf(on, tree, unclear),
    pressedUnclear: await pressedIn(on),
    ticked: await tickedIn(on),
  };
}

/** Boxes whose block says something else once they were read: a count, and another question. */
async function askedOf(on: Case) {
  await hiddenOf(on, "several");
  const tree = await treeOf(on.reader);
  const write = (where: string, words: string) =>
    inPage(on.page, `[...document.querySelectorAll("${where}")].at(-1).textContent = "${words}";`);
  await write(".count", "1 of 2 chosen");
  const counted = await tickIn(on, tree, "By bike");
  await write(".question", "Date of birth");
  return { counted, asked: await tickIn(on, tree, "Crane") };
}

/** How many choices of each kind a page of long blocks and lists shows. */
async function crowdOf(on: Case) {
  const from = performance.now();
  const hidden = await hiddenOf(on, "crowd");
  const ms = performance.now() - from;
  const count = (words: string) => hidden.filter((line) => line.includes(words)).length;
  return {
    ms,
    list: count("Skill number"),
    blocks: count("before") + count("after"),
    own: count("long one"),
  };
}

export async function drawnBoxesOfTab(run: Run): Promise<void> {
  return withFormReader(run.result, async (reader, page, forms) => {
    const on = { page, reader, run, told: toldTo(page), forms };
    return {
      several: await severalOf(on),
      noted: await notedOf(on),
      asked: await askedOf(on),
      crowd: await crowdOf(on),
    };
  });
}
