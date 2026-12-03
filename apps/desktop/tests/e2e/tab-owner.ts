// What tab-run.ts has the agent and the person do to who drives the tab (ARCHITECTURE §4.3): the
// agent's own act, then the person's click on the page, a key, a click inside the board's frame
// from another site, and a click after the agent handed the tab over. It gives back how many
// times each gave the tab to the person, and what an act of the agent's answered after that.
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { agentDrives, type TabOwner } from "@applycalm/browser-engine/owner";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { type WebContents, webContents } from "electron";
import type { Locator, Page } from "playwright-core";

/** The ref of the element with this role and name in a new read, or "" when it shows none. */
async function refOf(reader: PageReader, role: string, name: string): Promise<string> {
  const read = await reader.snapshot();
  const tree = "read" in read ? read.read.tree : "";
  return (
    [...elementsOf(tree)].find(([, seen]) => seen.role === role && seen.name === name)?.[0] ?? ""
  );
}

/**
 * Clicks inside the element `selector` as DevTools clicks, which Chromium routes to the frame
 * under the point, as it routes a person's click. Electron's sendInputEvent goes to the top
 * page only, so it cannot click into a frame from another site.
 */
const personClicks = (reader: PageReader, where: (page: Page) => Locator) =>
  reader.inRead(async (page) => {
    const box = await where(page).boundingBox();
    if (box === null) throw new Error("The element to click is not on the page");
    await page.mouse.click(box.x + 8, box.y + 8);
  });

const heading = (page: Page) => page.locator("h1");
/** The board's first field, inside its frame from localhost. */
const boardField = (page: Page) =>
  page.frameLocator('iframe[title="Application form"]').locator("#first_name");

/** A key the person presses, as Electron sends a key to the tab's page. */
const personPresses = (tab: WebContents) => {
  tab.sendInputEvent({ type: "keyDown", keyCode: "a" });
  tab.sendInputEvent({ type: "keyUp", keyCode: "a" });
};

/** A new owner of `tab`, with the agent driving, and how many times the person took it since. */
function watched(tab: WebContents): { readonly owner: TabOwner; readonly taken: () => number } {
  let taken = 0;
  const owner = agentDrives(tab, () => {
    taken += 1;
  });
  return { owner, taken: () => taken };
}

/** What an act of the agent's answered, or the words it was refused with. */
const answerOf = (act: () => Promise<unknown>) =>
  act().then(
    (answer) => ({ answer }),
    (cause: unknown) => ({ refused: cause instanceof Error ? cause.message : String(cause) }),
  );

/** The agent ticks a box and the person then clicks, on a page of the employer's own site. */
async function onConsent(reader: PageReader, tab: WebContents, consent: string) {
  await navigateTab(tab, reader, consent, { kind: "job-link" });
  const agree = await refOf(reader, "checkbox", "I agree to the privacy notice");
  const scope = { folder: "", confirmedHosts: ["127.0.0.1"], ended: new AbortController().signal };
  const { owner, taken } = watched(tab);
  const check = await owner.agentActs(() =>
    actTab(reader, scope, { kind: "check", ref: agree, checked: true }),
  );
  const afterAgent = taken();
  // A step that sends no input, such as opening a page, asks the same.
  const mayBefore = await answerOf(async () => owner.agentMay());
  await personClicks(reader, heading);
  const afterClick = taken();
  const late = await answerOf(() =>
    owner.agentActs(() => actTab(reader, scope, { kind: "check", ref: agree, checked: false })),
  );
  const mayAfter = await answerOf(async () => owner.agentMay());
  await personClicks(reader, heading);
  owner.stop();
  const afterSecondClick = taken();
  return { check, afterAgent, mayBefore, afterClick, late, mayAfter, afterSecondClick };
}

/**
 * The person's key in the agent's tab while an act of the agent's runs on another page, which is
 * no input of the act's, so it gives them the tab. Gives how many times it did.
 */
async function pressWhileActingElsewhere(tab: WebContents): Promise<number> {
  const other = webContents.getAllWebContents().find((contents) => contents !== tab);
  if (other === undefined) throw new Error("The host shows no page but the tab");
  const here = watched(tab);
  const there = agentDrives(other, () => undefined);
  await there.agentActs(async () => personPresses(tab));
  there.stop();
  here.owner.stop();
  return here.taken();
}

/** The person's key, their click in the board's frame, and a click after the agent handed over. */
async function onEmployer(reader: PageReader, tab: WebContents, employer: string) {
  await navigateTab(tab, reader, employer, { kind: "job-link" });
  await reader.snapshot();
  const key = watched(tab);
  personPresses(tab);
  key.owner.stop();
  const frame = watched(tab);
  await personClicks(reader, boardField);
  frame.owner.stop();
  // The field took the focus, so the click reached the frame and not only the page around it.
  const focused = await reader.inRead((page) =>
    boardField(page).evaluate((field) => field === document.activeElement),
  );
  const handedOver = watched(tab);
  handedOver.owner.toPerson();
  await personClicks(reader, boardField);
  personPresses(tab);
  handedOver.owner.stop();
  const stopped = watched(tab);
  stopped.owner.stop();
  personPresses(tab);
  return {
    key: key.taken(),
    inFrame: frame.taken(),
    focused,
    afterHandOver: handedOver.taken(),
    afterStop: stopped.taken(),
    duringActElsewhere: await pressWhileActingElsewhere(tab),
  };
}

/** Everything the person's input did to who drives the tab, on two pages of the form server. */
export async function ownAsPerson(reader: PageReader, tab: WebContents, page: string) {
  const consent = await onConsent(reader, tab, new URL("/consent", page).href);
  return { consent, employer: await onEmployer(reader, tab, new URL("/employer", page).href) };
}
