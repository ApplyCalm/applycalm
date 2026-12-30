// What tab-host.ts runs for read-only-boxes.e2e.ts: goes to read-only boxes of forms that send
// something as a field is reached or left, each on a read of its own.
import assert from "node:assert/strict";
import { personActs } from "@applycalm/browser-engine/agent-press";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms } from "@applycalm/browser-engine/held";
import { agentActing } from "@applycalm/browser-engine/presses";
import { pressesOf, type Run, sitesOf, type Tab, takeOn } from "./tab-press.ts";

// A page's own scripts run in its frame, which answers while a load of the page waits.
const inFrame = ({ page }: Tab, script: string): Promise<unknown> =>
  page.mainFrame.executeJavaScript(script);

/** Takes `asked` on `name`, and gives how many forms then wait and how many ended meanwhile. */
async function acts(tab: Tab, name: string, asked: (ref: string) => Act, taken?: AbortSignal) {
  const answer = await takeOn(tab, name, asked, { taken });
  await inFrame(tab, 'fetch("/links").then(() => null)');
  const seen = { answer, held: sitesOf(tab).length, ended: tab.ends.splice(0).length };
  // While an act counts as running, no press of the person's sends anything.
  assert.equal(agentActing(tab.page), false, `the act on ${name} is over`);
  dropForms();
  tab.ends.splice(0);
  personActs(tab.page);
  return seen;
}

/** Types in `name`. The app gives the person the tab once a form waits, which stops the act. */
async function types(tab: Tab, name: string, text: string) {
  const taken = new AbortController();
  tab.waiting.push(() => taken.abort());
  const seen = await acts(tab, name, (ref) => ({ kind: "type", ref, text }), taken.signal);
  tab.waiting.splice(0);
  return seen;
}

const valueOf = (tab: Tab, name: string) =>
  inFrame(tab, `document.querySelector("[name=${name}]").value`);
const shuts = (tab: Tab, name: string, shut: boolean) =>
  inFrame(tab, `document.querySelector("[name=${name}]").readOnly = ${String(shut)}; null`);

async function reaches(tab: Tab) {
  // Nothing was typed on the page yet, so only the box's own form tells what it may send.
  const kinds = await types(tab, "Loaf kind", "Rye");
  const cleared = await types(tab, "Egg day", "");
  const reached = await types(tab, "Cake day", "Monday");
  const opened = await types(tab, "Jam day", "Monday");
  const jam = await valueOf(tab, "jam_day");
  const leaves = await types(tab, "Honey day", "Monday");
  const gone = await types(tab, "Pie day", "Monday");
  const shared = await acts(tab, "Loaf agreed", (ref) => ({ kind: "check", ref, checked: true }));
  await types(tab, "Roll name", "Mira Haddad");
  const asks = await types(tab, "Roll day", "Monday");
  await types(tab, "Shop name", "Mira Haddad");
  await types(tab, "Shop town", "Orchard Lane");
  // The page shuts the very field that has the focus, as one that checks an answer does.
  await shuts(tab, "shop_town", true);
  const itself = await types(tab, "Shop town", "Old Mill Town");
  await types(tab, "Bread name", "Mira Haddad");
  const beside = await types(tab, "Oven day", "Monday");
  await types(tab, "Bread name", "Samir Khoury");
  const opens = await types(tab, "First name", "Rana");
  const first = await valueOf(tab, "first_name");
  const theirs = await types(tab, "Nickname", "Rana");
  const nickname = await valueOf(tab, "nickname");
  const party = await types(tab, "Party day", "2027-03-09");
  const partyDay = await valueOf(tab, "party_day");
  await types(tab, "Moving name", "Mira Haddad");
  const moves = await types(tab, "Oven day", "Monday");
  const early = { kinds, cleared, opened, jam, leaves, shared, asks };
  return {
    ...early,
    itself,
    reached,
    gone,
    beside,
    opens,
    first,
    theirs,
    nickname,
    party,
    partyDay,
    moves,
  };
}

export const readOnlyOfTab = (run: Run): Promise<void> => pressesOf(run, reaches);
