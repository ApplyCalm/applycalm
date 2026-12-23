// What tab-run.ts has the agent and the person do to who drives the tab (ARCHITECTURE §4.3): the
// agent's own act, then the person's click on the page, a key, a click inside the board's frame
// from another site, and a click after the agent handed the tab over. It gives back how many
// times each gave the tab to the person, and what an act of the agent's answered after that.
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { LOAD_LIMIT_MS, navigateTab, navigateWithin } from "@applycalm/browser-engine/navigate";
import { agentDrives, type TabOwner } from "@applycalm/browser-engine/owner";
import { personHandsBack } from "@applycalm/browser-engine/presses";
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

/** The keys a keyboard sends by themselves before the key they are held with. */
const personHolds = (tab: WebContents) => {
  for (const keyCode of ["Meta", "Control", "Shift", "Alt"]) {
    tab.sendInputEvent({ type: "keyDown", keyCode });
    tab.sendInputEvent({ type: "keyUp", keyCode });
  }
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
  const scope = { folder: "", confirmedSites: [consent], ended: new AbortController().signal };
  const { owner, taken } = watched(tab);
  const check = await owner.agentActs(() =>
    actTab(reader, scope, { kind: "check", ref: agree, checked: true }),
  );
  const afterAgent = taken();
  const personsBefore = owner.isPersons();
  // A step that sends no input, such as opening a page, asks the same.
  const mayBefore = await answerOf(async () => owner.agentMay());
  await personClicks(reader, heading);
  const afterClick = taken();
  const personsAfter = owner.isPersons();
  const late = await answerOf(() =>
    owner.agentActs(() => actTab(reader, scope, { kind: "check", ref: agree, checked: false })),
  );
  const mayAfter = await answerOf(async () => owner.agentMay());
  await personClicks(reader, heading);
  owner.stop();
  const afterSecondClick = taken();
  const persons = { before: personsBefore, afterClick: personsAfter };
  return { check, afterAgent, mayBefore, afterClick, late, mayAfter, afterSecondClick, persons };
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
  personHolds(tab);
  const heldAlone = key.taken();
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
  const personsAfterHandOver = handedOver.owner.isPersons();
  await personClicks(reader, boardField);
  personPresses(tab);
  handedOver.owner.stop();
  const stopped = watched(tab);
  stopped.owner.stop();
  personPresses(tab);
  return {
    heldAlone,
    key: key.taken(),
    inFrame: frame.taken(),
    focused,
    afterHandOver: handedOver.taken(),
    personsAfterHandOver,
    afterStop: stopped.taken(),
    duringActElsewhere: await pressWhileActingElsewhere(tab),
  };
}

/**
 * Has the page in `tab` send its form, as a page's script does, and gives its path once that
 * navigation stops loading: its own when the form was refused, the form's action when it left.
 * A page with no form left to send, as after one that left, gives "no form".
 */
async function pathAfterPost(tab: WebContents): Promise<string> {
  const form: unknown = await tab.mainFrame.executeJavaScript('document.querySelector("form")');
  if (form === null) return "no form";
  const path = new Promise<string>((resolve) => {
    tab.once("did-start-navigation", () => {
      tab.once("did-stop-loading", () => resolve(new URL(tab.getURL()).pathname));
    });
  });
  await tab.mainFrame.executeJavaScript('document.querySelector("form").requestSubmit()');
  return await path;
}

/**
 * The form a page sends after the person's click that took the tab from the agent, then after
 * their next press, then after Hand back that followed a press, once the agent's turn drives the
 * tab and before it does (§4.4, as the owner chose on 2026-12-04). Gives the page's path after each.
 */
async function postsWhileDriven(reader: PageReader, tab: WebContents, later: string) {
  await navigateTab(tab, reader, later, { kind: "job-link" });
  const taken = watched(tab);
  personPresses(tab);
  const afterTake = await pathAfterPost(tab);
  // The form that leaves goes where the server counts no application, as other tests count them.
  await tab.mainFrame.executeJavaScript('document.querySelector("form").action = "/sent"');
  personPresses(tab);
  const afterNextPress = await pathAfterPost(tab);
  taken.owner.stop();
  await navigateTab(tab, reader, later, { kind: "job-link" });
  personPresses(tab);
  const handedBack = watched(tab);
  const afterHandBack = await pathAfterPost(tab);
  handedBack.owner.stop();
  await navigateTab(tab, reader, later, { kind: "job-link" });
  await tab.mainFrame.executeJavaScript('document.querySelector("form").action = "/sent"');
  personPresses(tab);
  personHandsBack(tab);
  const beforeTurn = await pathAfterPost(tab);
  return { afterTake, afterNextPress, afterHandBack, beforeTurn };
}

/**
 * The form of a page's `<object>` frame, sent with no press of the person's. Gives the frame's
 * path once the navigation it starts stops loading.
 */
async function objectPost(reader: PageReader, tab: WebContents, page: string): Promise<string> {
  await navigateTab(tab, reader, new URL("/object-posts", page).href, { kind: "job-link" });
  const loads = `new Promise((loaded) => {
    const object = document.querySelector("object");
    if (object.contentDocument?.forms.length) loaded();
    else object.addEventListener("load", () => loaded(), { once: true });
  })`;
  await tab.mainFrame.executeJavaScript(loads);
  const stopped = new Promise<void>((resolve) => {
    tab.once("did-start-navigation", () => {
      tab.once("did-stop-loading", () => resolve());
    });
  });
  const sends = 'document.querySelector("object").contentDocument.forms[0].requestSubmit()';
  await tab.mainFrame.executeJavaScript(sends);
  await stopped;
  const frame = tab.mainFrame.frames.find(({ name }) => name === "form");
  return frame === undefined ? "no frame" : new URL(frame.url).pathname;
}

/**
 * A move of the agent's that waits for the reader's turn while the tab goes to the person, as at
 * Take control while a fill turn reads its site (council on fill-stays-on-site). Gives what the
 * move answered and the tab's address after it.
 */
async function moveWhileTaken(reader: PageReader, tab: WebContents, page: string) {
  const consent = new URL("/consent", page).href;
  await navigateTab(tab, reader, consent, { kind: "job-link" });
  const { owner } = watched(tab);
  const held = Promise.withResolvers<undefined>();
  const holding = reader.inTurn(() => held.promise);
  const move = navigateWithin(LOAD_LIMIT_MS, { mayMove: owner.agentMay });
  const employer = new URL("/employer", page).href;
  const moving = answerOf(() => move(tab, reader, employer, { kind: "job-link" }));
  owner.toPerson();
  held.resolve(undefined);
  await holding;
  const moved = await moving;
  owner.stop();
  return { moved, stayedOn: tab.getURL() };
}

/** Everything the person's input did to who drives the tab, on pages of the form server. */
export async function ownAsPerson(reader: PageReader, tab: WebContents, page: string) {
  const consent = await onConsent(reader, tab, new URL("/consent", page).href);
  const employer = await onEmployer(reader, tab, new URL("/employer", page).href);
  const later = new URL("/choice-posts-later", page).href;
  const posts = await postsWhileDriven(reader, tab, later);
  const inObject = await objectPost(reader, tab, page);
  return {
    consent,
    employer,
    posts: { ...posts, inObject },
    taken: await moveWhileTaken(reader, tab, page),
  };
}
