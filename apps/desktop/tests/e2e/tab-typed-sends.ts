// What tab-host.ts runs for typed-sends.e2e.ts: types in the fields of forms that send something
// as they hear it.
import { personActs } from "@applycalm/browser-engine/agent-press";
import { dropForms } from "@applycalm/browser-engine/held";
import { inPage, pressesOf, type Run, sitesOf, type Tab, takeOn } from "./tab-press.ts";

async function types(tab: Tab, name: string, text: string) {
  const answer = await takeOn(tab, name, (ref) => ({ kind: "type", ref, text }));
  // What the page asks of its site is answered once what it sent before has left.
  await inPage(tab.page, 'fetch("/links").then(() => null)');
  const held = sitesOf(tab).length;
  dropForms();
  personActs(tab.page);
  return { answer, held };
}

async function typedIn(tab: Tab) {
  const name = await types(tab, "Full name", "Mira Haddad");
  await takeOn(tab, "Shift", (ref) => ({ kind: "select", ref, option: "Dawn shift" }));
  return {
    name,
    last: await types(tab, "Email", "mira@orchard.example"),
    more: await types(tab, "Motto", "Bread and butter"),
    saves: await types(tab, "Baker's name", "Omar Farouk"),
    savesLast: await types(tab, "Baker's town", "Orchard Lane"),
    checks: await types(tab, "Your street", "12 Mill Street"),
    unmarked: await types(tab, "Favourite loaf", "Sourdough"),
    unmarkedLast: await types(tab, "Favourite oven", "Wood fired"),
  };
}

export const typedSendsOfTab = (run: Run): Promise<void> => pressesOf(run, typedIn);
