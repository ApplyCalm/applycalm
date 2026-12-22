// What tab-host.ts runs for covered.e2e.ts: ticks the boxes and choices of a form that draws its own
// look over each, and those that something else covers.
import { personActs } from "@applycalm/browser-engine/agent-press";
import { dropForms } from "@applycalm/browser-engine/held";
import { actOn, inPage, pressesOf, type Run, sitesOf, type Tab } from "./tab-press.ts";

const OWN = [
  "Yes, I do",
  "Not yet",
  "الآن",
  "I read the rules",
  "Linked rules",
  "Send me offers",
  "Framed terms",
  "Night shifts",
  "Early shifts",
  "Part one",
  "Weekends",
  "الإجازات",
  "Springs back",
];
// Boxes whose words say that they send, each covered or off the page but the last.
const SENDING = [
  "Submit application",
  "إرسال الطلب",
  "News",
  "Updates",
  "Send my form",
  "Apply for more jobs",
];
const OTHERS = [
  "Lent box",
  "Under a button",
  "Switched off",
  "Under the notice",
  "Nowhere",
  "Leave this empty",
  "Behind a panel",
  "Part two",
];

/** What a tick of each of `names` answers, one after the other. */
async function ticksOf(tab: Tab, names: readonly string[]) {
  const answers: [string, unknown][] = [];
  for (const name of names) answers.push([name, await actOn(tab, { kind: "check", name })]);
  return Object.fromEntries(answers);
}

async function coveredIn(tab: Tab) {
  const town = [];
  for (const checked of [true, false, true])
    town.push(await actOn(tab, { kind: "check", name: "In town", checked }));
  // The page's own bar stands over the next choice, at the start of the window.
  await inPage(tab.page, `document.getElementById("licence-yes").scrollIntoView(); undefined`);
  const own = { "In town": town, ...(await ticksOf(tab, OWN)) };
  const sending = await ticksOf(tab, SENDING);
  const answer = await actOn(tab, { kind: "check", name: "Tells its site" });
  const tells = { answer, sites: sitesOf(tab) };
  dropForms();
  personActs(tab.page);
  const others = await ticksOf(tab, OTHERS);
  return { own, sending, tells, others, kept: await inPage(tab.page, "window.kept()") };
}

export const coveredOfTab = (run: Run): Promise<void> => pressesOf(run, coveredIn);
