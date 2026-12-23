// What tab-host.ts runs for point-names.e2e.ts: a person points at controls that show what they
// hold, at a stretched frame, and with the keys at fields the page then takes away. It gives what
// each point was named by, and how much the page was asked for a form with many lists.
import { writeFileSync } from "node:fs";
import { fieldsOf } from "@applycalm/browser-engine/point-fields";
import type { WebContents } from "electron";
import { Schema } from "effect";
import {
  inPage,
  middleOf,
  type PointedTab,
  pointedOn,
  pointedTab,
  type Said,
  type Spot,
} from "./tab-pointed.ts";

const IDS = [
  "alone",
  "degree",
  "place",
  "period",
  "chip",
  "languages",
  "nickname",
  "street",
  "note",
  "remove",
  "file",
  "mail",
  "early",
  "late",
  "part",
  "current",
  "previous",
  "send",
];

const namedBy = (said: Said | undefined) =>
  said?.kind === "picked"
    ? [said.field.kind, said.field.question, said.field.group, said.field.of]
    : said?.kind;

type Pointed = ReturnType<typeof pointedOn>;

/** What a press at `at` picks, past what it says the pointer is over. */
async function picks({ next, said }: Pointed, page: WebContents, at: Spot) {
  const from = said.length;
  const other = () => said.slice(from).find(({ kind }) => kind !== "over");
  await next((pointer) => pointer.press(at));
  while (other() === undefined) await inPage(page, "0");
  return other();
}

/** Goes on with the keys until the field the page asks `question` at. */
async function stepsTo({ next }: Pointed, question: string) {
  for (;;) {
    const said = await next((pointer) => pointer.step(1));
    if (said?.kind !== "over" || said.field?.question === question) return;
  }
}

/** Picks with the keys a field that just went from the page, and one drawn again there. */
async function picksGone(page: WebContents, pointed: Pointed) {
  await stepsTo(pointed, "Degree");
  await inPage(page, "document.getElementById('degree').remove()");
  const gone = await pointed.next((pointer) => pointer.pick());
  await stepsTo(pointed, "Location");
  const again =
    "(() => { const one = document.getElementById('place'); one.replaceWith(one.cloneNode(true)); })()";
  await inPage(page, again);
  const drawn = await pointed.next((pointer) => pointer.pick());
  return { gone, drawn: namedBy(drawn) };
}

/** How many commands a look at the fields takes. */
async function asksFor({ page, reader }: PointedTab): Promise<number> {
  let asked = 0;
  const { debugger: debuggee } = page;
  const send = debuggee.sendCommand.bind(debuggee);
  await reader.aside(async (tab, read, over) => {
    debuggee.sendCommand = (method, params, session) => {
      asked += 1;
      return send(method, params, session);
    };
    await fieldsOf(tab, read, over);
  });
  debuggee.sendCommand = send;
  return asked;
}

/** The ids of the page's own controls, in its order. */
const CONTROLS =
  "[...document.querySelectorAll('form :is(input, select, textarea, button, [role=combobox])[id]')].map(({ id }) => id)";
const readIds = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** What each control of the form at `address` is named by. */
async function namesAt({ page, reader, tab }: PointedTab, address: URL) {
  await tab.open(address);
  await reader.snapshot();
  const pointed = pointedOn(page, reader);
  const names: Record<string, unknown> = {};
  for (const id of readIds(await inPage(page, CONTROLS)))
    names[id] = namedBy(await picks(pointed, page, await middleOf(page, id)));
  pointed.pointer.stop();
  return names;
}

const TWENTY_LISTS = `document.querySelector("form").insertAdjacentHTML("beforeend", Array.from({ length: 20 }, (_, at) => '<p>List ' + at + '</p><button type="button" aria-haspopup="listbox">Any</button>').join("")); 0`;

export async function pointNamesOnTab(run: { readonly page: string; readonly result: string }) {
  const opened = await pointedTab(run.page);
  const { page, reader } = opened;
  await reader.snapshot();
  const pointed = pointedOn(page, reader);
  const names: Record<string, unknown> = {};
  for (const id of IDS) names[id] = namedBy(await picks(pointed, page, await middleOf(page, id)));
  const frame = await middleOf(page, "frame");
  // The lower field starts at 50 of the frame's own pixels, drawn twice as wide and as high as ever.
  names["stretched"] = namedBy(await picks(pointed, page, { x: frame.x - 100, y: frame.y + 5 }));
  const keys = await picksGone(page, pointed);
  pointed.pointer.stop();
  const few = await asksFor(opened);
  await inPage(page, TWENTY_LISTS);
  const many = await asksFor(opened);
  const mixed = await namesAt(opened, new URL("/point-mixed", run.page));
  writeFileSync(run.result, JSON.stringify({ names, mixed, keys, each: (many - few) / 20 }));
  opened.close();
}
