// What tab-host.ts runs for read-only-boxes.e2e.ts: goes to read-only boxes of forms that send
// something as a field is reached or left, each on a read of its own.
import { personActs } from "@applycalm/browser-engine/agent-press";
import { dropForms } from "@applycalm/browser-engine/held";
import { pressesOf, type Run, sitesOf, type Tab, takeOn } from "./tab-press.ts";

// A page's own scripts run in its frame, which answers while a load of the page waits.
const inFrame = ({ page }: Tab, script: string): Promise<unknown> =>
  page.mainFrame.executeJavaScript(script);

/** Types in the field `name`, and gives how many forms then wait and how many ended meanwhile. */
async function types(tab: Tab, name: string, text: string) {
  const answer = await takeOn(tab, name, (ref) => ({ kind: "type", ref, text }));
  await inFrame(tab, 'fetch("/links").then(() => null)');
  const seen = { answer, held: sitesOf(tab).length, ended: tab.ends.splice(0).length };
  dropForms();
  tab.ends.splice(0);
  personActs(tab.page);
  return seen;
}

const valueOf = (tab: Tab, name: string) =>
  inFrame(tab, `document.querySelector("[name=${name}]").value`);
const shuts = (tab: Tab, name: string, shut: boolean) =>
  inFrame(tab, `document.querySelector("[name=${name}]").readOnly = ${String(shut)}; null`);

async function reaches(tab: Tab) {
  // Nothing was typed on the page yet, so only the box's own form tells what it may send.
  const reached = await types(tab, "Cake day", "Monday");
  const gone = await types(tab, "Pie day", "Monday");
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
  await types(tab, "Moving name", "Mira Haddad");
  const moves = await types(tab, "Oven day", "Monday");
  return { itself, reached, gone, beside, opens, first, theirs, nickname, moves };
}

export const readOnlyOfTab = (run: Run): Promise<void> => pressesOf(run, reaches);
