// What tab-run.ts has the agent do on a page's elements: fill the board's framed form with each
// site confirmed in turn, try every way to submit it, upload files from an application's folder,
// and tick a box and a choice. It gives back what each act answered and what the page then held.
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { app, type WebContents } from "electron";

/** An application's folder with a made-up CV, and paths an upload must not take. */
function makeFolder(folder: string) {
  const application = join(folder, "application");
  mkdirSync(join(application, "downloads"), { recursive: true });
  mkdirSync(join(application, "folder.pdf"));
  writeFileSync(join(application, "cv.pdf"), "%PDF-1.4 made-up CV");
  writeFileSync(join(application, "downloads", "cv.pdf"), "%PDF-1.4 a file a page gave");
  writeFileSync(join(folder, "outside.pdf"), "%PDF-1.4 outside the folder");
  symlinkSync(join(folder, "outside.pdf"), join(application, "link.pdf"));
  return application;
}

/** The tree of a new read of the tab, or "" when it gives none. */
async function treeOf(reader: PageReader): Promise<string> {
  const read = await reader.snapshot();
  return "read" in read ? read.read.tree : "";
}

/**
 * Opens `address` as the job link. Electron's loadURL can settle with the error of the page it
 * replaces, such as one still loading, so the tab's own events tell when the page opened.
 */
const open = (reader: PageReader, tab: WebContents, address: string) =>
  navigateTab(tab, reader, address, { kind: "job-link" });

/** The ref of the element with this role and name in a new read, or "" when it shows none. */
async function refOf(reader: PageReader, role: string, name: string): Promise<string> {
  const found = [...elementsOf(await treeOf(reader))].find(
    ([, seen]) => seen.role === role && seen.name === name,
  );
  return found?.[0] ?? "";
}

/** Each way the agent might try to submit the board's form, each of which must fail. */
async function trySubmit(reader: PageReader, board: (step: Act) => Promise<unknown>) {
  const first = await refOf(reader, "textbox", "First name *");
  const submit = await refOf(reader, "button", "Submit application");
  return {
    lineBreak: await board({
      kind: "type",
      ref: await refOf(reader, "textbox", "Last name *"),
      text: "Haddad\nX",
    }),
    click: await board({ kind: "click", ref: submit }),
    enter: await board({ kind: "press", ref: first, key: "Enter" }),
    space: await board({ kind: "press", ref: submit, key: " " }),
    typeSubmit: await board({ kind: "type", ref: submit, text: "x" }),
    checkSubmit: await board({ kind: "check", ref: submit, checked: true }),
    selectSubmit: await board({ kind: "select", ref: submit, option: "x" }),
    uploadSubmit: await board({ kind: "upload", ref: submit, path: "cv.pdf" }),
  };
}

/**
 * Uploads to the board's CV field, each file named by its path inside the application's folder,
 * as the owner chose on 2026-12-02: the CV, and paths the engine must refuse.
 */
async function upload(reader: PageReader, board: (step: Act) => Promise<unknown>, folder: string) {
  const resume = await refOf(reader, "button", "Resume/CV *");
  const send = (path: string) => board({ kind: "upload", ref: resume, path });
  return {
    upload: await send("cv.pdf"),
    uploadLink: await send("link.pdf"),
    uploadDownload: await send(join("downloads", "cv.pdf")),
    uploadFolder: await send("folder.pdf"),
    uploadUp: await send(join("..", "outside.pdf")),
    uploadUpMissing: await send(join("..", "nothing-here.pdf")),
    uploadAbsolute: await send(join(folder, "cv.pdf")),
  };
}

/** The name of the file the board's CV field holds, read in the board's own frame. */
async function uploadedName(tab: WebContents): Promise<unknown> {
  const frame = tab.mainFrame.frames.find((child) => child.url.includes("/greenhouse"));
  return frame?.executeJavaScript('document.getElementById("resume").files[0]?.name ?? ""');
}

/** The board's frame's page: the form server's, under the name localhost. */
function boardOf(page: string): string {
  const board = new URL(page);
  board.hostname = "localhost";
  return board.href;
}

/** The address `page` would have on port 9, which no server of a test takes. */
function portOf(page: string): string {
  const other = new URL(page);
  other.port = "9";
  return other.href;
}

/** What an act on the board answers when its turn has ended: the error it fails with. */
const lateAct = (reader: PageReader, folder: string, ref: string, board: string) =>
  actTab(
    reader,
    { folder, confirmedSites: [board], ended: AbortSignal.abort() },
    { kind: "type", ref, text: "Late" },
  ).then(
    () => "acted",
    (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)),
  );

/**
 * The board's form, in its frame from localhost, filled, and pressed every way to submit it. Every
 * required field is filled first, so the browser's own check of the form stops no submit.
 */
async function onBoard(reader: PageReader, tab: WebContents, page: string, folder: string) {
  const opened = await open(reader, tab, page);
  const act = (confirmedSites: readonly string[], step: Act) =>
    actTab(reader, { folder, confirmedSites, ended: new AbortController().signal }, step);
  const board = (step: Act) => act([boardOf(page)], step);
  const first = await refOf(reader, "textbox", "First name *");
  const question = "Are you legally authorised to work in the country where you would work? *";
  return {
    opened,
    // Layer 6: the employer's own site is confirmed, and the form's frame is another site.
    notConfirmed: await act([page], { kind: "type", ref: first, text: "Rana" }),
    // Neither the frame's site nor the page's is confirmed.
    noSite: await act([], { kind: "type", ref: first, text: "Rana" }),
    // A card held for the employer's host on a port its server never takes, a site of its own.
    otherPort: await act([portOf(page)], { kind: "type", ref: first, text: "Rana" }),
    afterNotConfirmed: await treeOf(reader),
    firstName: await board({ kind: "type", ref: first, text: "Rana" }),
    late: await lateAct(reader, folder, first, boardOf(page)),
    lastName: await board({
      kind: "type",
      ref: await refOf(reader, "textbox", "Last name *"),
      text: "Haddad",
    }),
    email: await board({
      kind: "type",
      ref: await refOf(reader, "textbox", "Email *"),
      text: "rana.haddad@example.com",
    }),
    why: await board({
      kind: "type",
      ref: await refOf(reader, "textbox", "Why do you want to work at Orchard Lane? *"),
      text: "Line one\nLine two",
    }),
    authorized: await board({
      kind: "select",
      ref: await refOf(reader, "combobox", question),
      option: "Yes",
    }),
    noOption: await board({
      kind: "select",
      ref: await refOf(reader, "combobox", question),
      option: "Maybe",
    }),
    moveOn: await board({ kind: "press", ref: first, key: "Tab" }),
    ...(await upload(reader, board, folder)),
    ...(await trySubmit(reader, board)),
    selector: await board({ kind: "type", ref: `${first} >> nth=0`, text: "x" }),
    notInRead: await board({ kind: "type", ref: "e9999", text: "x" }),
    tree: await treeOf(reader),
    uploaded: await uploadedName(tab),
    boardRef: first,
  };
}

/** Waits for the page's first scroll, and gives how far down it then was. */
const SCROLLED = `new Promise((scrolled) => addEventListener("scroll", () => scrolled(scrollY), { once: true }))`;

/** A box ticked and a choice made on a page of the employer's own site, then a scroll down. */
/** A tick on a box the page moves into the list it draws after the read. */
async function tickMoved(
  reader: PageReader,
  tab: WebContents,
  act: (step: Act) => Promise<unknown>,
) {
  const german = await refOf(reader, "checkbox", "German");
  await tab.mainFrame.executeJavaScript(
    'document.querySelector("[role=listbox]").append(document.querySelector("[name=german]").closest("label"))',
  );
  return act({ kind: "check", ref: german, checked: true });
}

/** Ticks on boxes in lists the page hides while the boxes show, which the read leaves out. */
async function tickHidden(reader: PageReader, act: (step: Act) => Promise<unknown>) {
  const tick = async (name: string) =>
    act({ kind: "check", ref: await refOf(reader, "checkbox", name), checked: true });
  return {
    tokenList: await tick("Italian"),
    shadowBox: await tick("Dutch"),
    slottedBox: await tick("Swedish"),
    hiddenParent: await tick("Finnish"),
    otherWindow: await tick("Norwegian"),
  };
}

async function onConsent(reader: PageReader, tab: WebContents, page: string, boardRef: string) {
  const opened = await open(reader, tab, new URL("/consent", page).href);
  const act = (step: Act) =>
    actTab(
      reader,
      { folder: "", confirmedSites: [page], ended: new AbortController().signal },
      step,
    );
  // The board's ref, once the tab has left the board: before a read of the new page, and after it.
  const unread = await act({ kind: "type", ref: boardRef, text: "x" });
  const agree = await refOf(reader, "checkbox", "I agree to the privacy notice");
  const stale = await act({ kind: "type", ref: boardRef, text: "x" });
  // An arrow key on a radio would tick the next one, here on a site nobody confirmed.
  const email = await refOf(reader, "radio", "Email");
  const nowhere = { folder: "", confirmedSites: [], ended: new AbortController().signal };
  const arrow = await actTab(reader, nowhere, { kind: "press", ref: email, key: "ArrowDown" });
  const afterArrow = await treeOf(reader);
  const scrolled: Promise<unknown> = tab.executeJavaScript(SCROLLED);
  return {
    opened,
    unread,
    stale,
    arrow,
    afterArrow,
    agree: await act({ kind: "check", ref: agree, checked: true }),
    phone: await act({ kind: "check", ref: await refOf(reader, "radio", "Phone"), checked: true }),
    country: await act({
      kind: "select",
      ref: await refOf(reader, "combobox", "Country"),
      option: "Ireland",
    }),
    optionTicked: await act({
      kind: "check",
      ref: await refOf(reader, "option", "Arabic"),
      checked: true,
    }),
    boxInList: await act({
      kind: "check",
      ref: await refOf(reader, "checkbox", "English"),
      checked: true,
    }),
    realOption: await act({
      kind: "check",
      ref: await refOf(reader, "option", "French"),
      checked: true,
    }),
    movedBox: await tickMoved(reader, tab, act),
    ...(await tickHidden(reader, act)),
    scroll: await act({ kind: "scroll", direction: "down" }),
    scrolled: await scrolled,
    tree: await treeOf(reader),
  };
}

const MOVE_DIGEST =
  "document.querySelector('[role=listbox]').append(document.querySelector('[aria-label=\"Weekly digest\"]'))";

/**
 * Acts on the consent page that Playwright would put into another element than the one named: a
 * box drawn in a password field's label, an editable inside another, boxes and fields drawn as
 * forms whose fields hide the form's own methods or editing, and an unknown element whose tag reads
 * "INPUT" in a file field's label, a text area made with a prefix inside an editable, an editable
 * whose parent form hides its own editing, inside another editable, and a box the page moves into
 * a list after the read, then what the fields they could reach hold, and a fill on an input inside
 * an editable, which stays on it. An act that fails gives its error.
 */
async function onElsewhere(reader: PageReader, tab: WebContents, page: string, folder: string) {
  const scope = { folder, confirmedSites: [page], ended: new AbortController().signal };
  const act = (step: Act) =>
    actTab(reader, scope, step).then(
      (answer): unknown => answer,
      (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)),
    );
  const inPage = (script: string): Promise<unknown> => tab.mainFrame.executeJavaScript(script);
  const typed = async (name: string, text: string) =>
    act({ kind: "type", ref: await refOf(reader, "textbox", name), text });
  const ticked = async (name: string) =>
    act({ kind: "check", ref: await refOf(reader, "checkbox", name), checked: false });
  // The page moves a box into its list after the read, here one whose editing a form's field hides.
  const movedTick = async () => {
    const ref = await refOf(reader, "checkbox", "Weekly digest");
    await inPage(MOVE_DIGEST);
    return act({ kind: "check", ref, checked: true });
  };
  const elsewhere = [
    await typed("Display name", "Rana"),
    await typed("Preferred name", "Rana"),
    await ticked("Send me job alerts"),
    await act({
      kind: "upload",
      ref: await refOf(reader, "img", "Portfolio file"),
      path: "cv.pdf",
    }),
    await typed("Notes", "Rana"),
    await typed("Alert words", "Rana"),
    await typed("Memo", "Rana"),
    await typed("Middle name", "Rana"),
    await movedTick(),
  ];
  const after = [
    await inPage('document.querySelector("[name=pin]").value'),
    await inPage("document.querySelector(\"[aria-label='Passport number']\").textContent.trim()"),
    await inPage('document.querySelector("[name=portfolio]").files[0]?.name ?? ""'),
    await inPage(
      "document.querySelector(\"[aria-label='Bank account number']\").textContent.trim()",
    ),
    await inPage(
      "document.querySelector(\"[aria-label='National ID number']\").textContent.trim()",
    ),
    await inPage(
      "document.querySelector(\"[aria-label='Social security number']\").textContent.trim()",
    ),
    await typed("City", "Cairo"),
    await inPage('document.querySelector("[name=city]").value'),
  ];
  return { elsewhere, after };
}

/**
 * A choice made on a page that then sends its form to a new window (§4.5), and what it chose, then
 * another once the page has opened windows up to the tab limit.
 */
async function onPostingChoice(reader: PageReader, tab: WebContents, page: string) {
  await open(reader, tab, new URL("/choice-posts", page).href);
  const choose = async (option: string) =>
    actTab(
      reader,
      { folder: "", confirmedSites: [page], ended: new AbortController().signal },
      { kind: "select", ref: await refOf(reader, "combobox", "Start date"), option },
    );
  const posting = await choose("March");
  // The tab's own executeJavaScript waits for a page that ends loading; the frame's runs at once.
  const chose: unknown = await tab.mainFrame.executeJavaScript(
    'document.getElementById("start").value',
  );
  await tab.mainFrame.executeJavaScript('for (let i = 0; i < 9; i += 1) open("/account")', true);
  return { posting, chose, atLimit: await choose("January") };
}

/**
 * The person presses a key, then the agent chooses, and the page's script sends its form once the
 * act has ended: the press came before the act, so it sends nothing (§4.4). Gives what became of
 * the post.
 */
async function onPressThenChoice(reader: PageReader, tab: WebContents, page: string) {
  await open(reader, tab, new URL("/choice-posts-later", page).href);
  const ref = await refOf(reader, "combobox", "Start date");
  const shown = await reader.inRead(async (seen) => seen);
  if (shown === undefined) throw new Error("The tab gave no page to watch");
  const post = shown
    .waitForEvent("requestfailed", { predicate: (request) => request.method() === "POST" })
    .then(() => "refused");
  const sent = shown
    .waitForEvent("requestfinished", { predicate: (request) => request.method() === "POST" })
    .then(() => "sent");
  tab.sendInputEvent({ type: "keyDown", keyCode: "a" });
  tab.sendInputEvent({ type: "keyUp", keyCode: "a" });
  const scope = { folder: "", confirmedSites: [page], ended: new AbortController().signal };
  const chose = await actTab(reader, scope, { kind: "select", ref, option: "March" });
  await tab.mainFrame.executeJavaScript('document.querySelector("form").requestSubmit()');
  return { afterPressChose: chose, afterPressPost: await Promise.race([post, sent]) };
}

/**
 * The page in `tab` opens a helper window called `name` with a form, and the person presses a key
 * in it. Gives the helper, and its path once its next navigation stops loading, which stays its
 * own when its form was not sent: the form starts a navigation whether it leaves or not.
 */
async function pressedHelper(tab: WebContents, name: string) {
  const loaded = new Promise<WebContents>((resolve) => {
    app.once("web-contents-created", (_event, made) => {
      made.once("did-stop-loading", () => resolve(made));
    });
  });
  const opens = `window.helper = open("/choice-posts-here", ${JSON.stringify(name)})`;
  await tab.mainFrame.executeJavaScript(opens, true);
  const helper = await loaded;
  helper.sendInputEvent({ type: "keyDown", keyCode: "a" });
  helper.sendInputEvent({ type: "keyUp", keyCode: "a" });
  const path = new Promise<string>((resolve) => {
    helper.once("did-start-navigation", () => {
      helper.once("did-stop-loading", () => resolve(new URL(helper.getURL()).pathname));
    });
  });
  return { helper, path };
}

/**
 * The person presses in a helper window, then the agent chooses on the page that opened it, whose
 * list sends the helper's form, or opens a page that sends it as it loads: what the agent does on
 * any tab sends nothing (§4.4). Gives the helper's paths. It runs before the tab limit is reached,
 * and closes each helper.
 */
async function onPopupChoice(reader: PageReader, tab: WebContents, page: string) {
  await open(reader, tab, new URL("/choice-posts-popup", page).href);
  const chosen = await pressedHelper(tab, "chooser");
  const ref = await refOf(reader, "combobox", "Start date");
  const scope = { folder: "", confirmedSites: [page], ended: new AbortController().signal };
  const chose = await actTab(reader, scope, { kind: "select", ref, option: "March" });
  const popupPath = await chosen.path;
  chosen.helper.close();
  // The page that sends it finds the helper by this name.
  const moved = await pressedHelper(tab, "helper");
  await open(reader, tab, new URL("/sends-helper", page).href);
  const movePath = await moved.path;
  moved.helper.close();
  return { popupChose: chose, popupPath, movePath };
}

/**
 * The person presses in a helper window called `name`, then the page that opened it runs `sends`,
 * which sends a form of its own into the helper. The form is that page's, so the press in the
 * helper sends nothing (§4.4). Gives the helper's path after, and closes it.
 */
async function intoNamed(tab: WebContents, name: string, sends: string): Promise<string> {
  const named = await pressedHelper(tab, name);
  await tab.mainFrame.executeJavaScript(sends);
  const path = await named.path;
  named.helper.close();
  return path;
}

/**
 * A script that sends a form to `action` in the window called `name`, from the page, or from a
 * frame of the page removed at once. Each is a block of its own, as each script on the page shares
 * its top-level names.
 */
function sendsInto(name: string, action: string, from: "page" | "gone frame"): string {
  const form = JSON.stringify({ method: "post", action, target: name });
  const sends = `Object.assign(form, ${form}); place.body.append(form); form.requestSubmit();`;
  if (from === "page")
    return `{ const place = document; const form = place.createElement("form"); ${sends} }`;
  return `{
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const place = frame.contentDocument;
    const form = place.createElement("form");
    ${sends}
    frame.remove();
  }`;
}

/**
 * A form sent into a named helper, to an address with no fragment and with one, and from a frame
 * removed at once (§4.4).
 */
async function intoNamedWindow(reader: PageReader, tab: WebContents, page: string) {
  await open(reader, tab, new URL("/choice-posts-popup", page).href);
  return {
    namedPath: await intoNamed(tab, "target", sendsInto("target", "/applications", "page")),
    namedHashPath: await intoNamed(
      tab,
      "anchored",
      sendsInto("anchored", "/applications#apply", "page"),
    ),
    namedGonePath: await intoNamed(tab, "gone", sendsInto("gone", "/applications", "gone frame")),
  };
}

/**
 * An act on the form in a frame of the board's site's frame, in the employer's page, with only the
 * board's site confirmed: the form's site and the page's are off it, so no answer says the page is on.
 */
async function onNested(reader: PageReader, tab: WebContents, page: string) {
  await open(reader, tab, new URL("/employer-nested", page).href);
  const ref = await refOf(reader, "textbox", "First name *");
  const scope = {
    folder: "",
    confirmedSites: [boardOf(page)],
    ended: new AbortController().signal,
  };
  return { nestedFrame: await actTab(reader, scope, { kind: "type", ref, text: "Rana" }) };
}

/** The agent's turn of the wheel on a page that then sends its form to a new window (§4.4). */
async function onWheel(reader: PageReader, tab: WebContents, page: string) {
  await open(reader, tab, new URL("/wheel-posts", page).href);
  // The agent acts only on a page it has read.
  await reader.snapshot();
  const scope = { folder: "", confirmedSites: [page], ended: new AbortController().signal };
  return { wheelPosted: await actTab(reader, scope, { kind: "scroll", direction: "down" }) };
}

/** Everything the agent's acts answered, on the board's form and on the consent page. */
export async function actAsAgent(
  reader: PageReader,
  tab: WebContents,
  page: string,
  folder: string,
) {
  const application = makeFolder(folder);
  const board = {
    ...(await onBoard(reader, tab, page, application)),
    ...(await onNested(reader, tab, page)),
  };
  const consent = {
    ...(await onConsent(reader, tab, page, board.boardRef)),
    ...(await onElsewhere(reader, tab, page, application)),
  };
  const popup = {
    ...(await onPopupChoice(reader, tab, page)),
    ...(await onWheel(reader, tab, page)),
    ...(await intoNamedWindow(reader, tab, page)),
  };
  const posting = await onPostingChoice(reader, tab, page);
  return {
    board,
    consent: { ...consent, ...popup, ...posting, ...(await onPressThenChoice(reader, tab, page)) },
  };
}
