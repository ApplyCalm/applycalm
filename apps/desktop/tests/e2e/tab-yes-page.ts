// What tab-host.ts runs for act-yes.e2e.ts on a page of its own: what the person is asked about must
// be what the page then shows and what the act then does, so each look here reads the page as it is.
import { dirname } from "node:path";
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { elementsOf, type Seen } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { ActAt } from "@applycalm/browser-engine/refusals";
import { inPage, pressesOf, type Run, type Tab } from "./tab-press.ts";

type Asked = (ref: string) => Act;
const typed: Asked = (ref) => ({ kind: "type", ref, text: "Mira" });
const chosen =
  (option: string, means?: string): Asked =>
  (ref) => ({ kind: "select", ref, option, ...(means === undefined ? {} : { means }) });
// The guard knows neither "plots" nor "dug", so the agent says what those two fields ask.
const ofPlots = (option: string) => chosen(option, "how many years you kept a garden");
const ofBeds = (option: string) => chosen(option, "how many years you worked in a garden");

/** Reads the page once, and gives what takes acts on the element it shows as `found` says. */
async function readOnce(tab: Tab, found: (seen: Seen) => boolean) {
  const read = await tab.reader.snapshot();
  const shown = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = shown.find(([, seen]) => found(seen))?.[0] ?? "";
  const act = (asked: Asked, before?: ActScope["before"]) => {
    const ended = new AbortController().signal;
    const scope = { folder: dirname(tab.run.result), confirmedSites: [tab.run.page], ended };
    return actTab(tab.reader, { ...scope, before }, asked(ref));
  };
  /** Looks at an act as before the person's yes: its answer, and what a card could show of it. */
  const look = async (asked: Asked) => {
    const seen: ActAt[] = [];
    const answer = await act(asked, (at) => {
      seen.push(at);
      return "waits_for_yes";
    });
    return { answer, seen };
  };
  return { act, look };
}

const named = (name: string) => (seen: Seen) => seen.name === name;

/** The words beside a field with no name of its own, before and after the page changes them. */
async function besideIn(tab: Tab) {
  const { look } = await readOnce(tab, ({ beside }) => beside === "Work email");
  const before = await look(typed);
  await inPage(tab.page, 'document.getElementById("about").textContent = "Referee email"; null');
  const after = await look(typed);
  return [before, after].map(({ answer, seen }) => ({
    answer,
    beside: seen.map(({ control }) => control.beside),
  }));
}

const optionsOf = ({ seen }: { readonly seen: readonly ActAt[] }) =>
  seen.map(({ option }) => option);

/** The option a list would take, before and after the page gives its value to another one. */
async function movedIn(tab: Tab) {
  const { look } = await readOnce(tab, named("Shift"));
  const before = await look(chosen("Morning"));
  await inPage(
    tab.page,
    'const [, early, late] = document.getElementById("shift").options; early.value = "early"; late.value = "Morning"; null',
  );
  const after = await look(chosen("Morning"));
  return [before, after].map(optionsOf);
}

async function pageIn(tab: Tab) {
  const value = (id: string) => inPage(tab.page, `document.getElementById("${id}").value`);
  const plots = await readOnce(tab, named("Plots you kept"));
  const byValue = optionsOf(await plots.look(ofPlots("1")));
  const noOption = await plots.look(ofPlots("Seven"));
  const account = await plots.look(ofPlots("Most of them"));
  const languages = await readOnce(tab, named("Languages"));
  const standing = await languages.look(chosen("Arabic"));
  const nickname = await readOnce(tab, ({ beside }) => beside === "Nickname");
  const quiet = await nickname.act(typed, () => undefined);
  const tools = await readOnce(tab, named("Own tools"));
  await tools.act(chosen("No"), () => undefined);
  const beds = await readOnce(tab, named("Beds you dug"));
  const drawnByValue = await beds.act(ofBeds("2"), () => undefined);
  const drawn = [await value("beds")];
  const drawnByWords = await beds.act(ofBeds("1"), () => undefined);
  drawn.push(await value("beds"));
  return {
    byValue,
    noOption,
    account,
    standing,
    quiet: { answer: quiet, value: await value("nickname") },
    alike: await inPage(tab.page, 'document.getElementById("tools").selectedIndex'),
    drawn: { answers: [drawnByValue, drawnByWords], values: drawn },
    beside: await besideIn(tab),
    moved: await movedIn(tab),
  };
}

export const yesOnPage = (run: Run): Promise<void> => pressesOf(run, pageIn);
