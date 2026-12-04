// What tab-host.ts runs once Electron is ready: the app's tab in a window that never shows, read
// through the relay, and then by an agent through ApplyCalm's tool server, over MCP as Codex calls
// it. It writes what it read to the file the test names.
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Target } from "@applycalm/browser-engine/guard/navigate";
import { navigateTab, navigateWithin } from "@applycalm/browser-engine/navigate";
import {
  type PageReader,
  pageReaderFor,
  type SnapshotResult,
} from "@applycalm/browser-engine/snapshot";
import { type DownloadPlace, openTab } from "@applycalm/browser-engine/tab";
import { Schema } from "effect";
import { BrowserWindow, type WebContents } from "electron";
import { browserTools, serveTools } from "../../../../packages/harness-bridge/src/tools/server.ts";
import { connect } from "../../../../packages/harness-bridge/src/mcp-client.ts";
import { actAsAgent } from "./tab-act.ts";
import { pageEnds } from "./tab-crash.ts";
import { ownAsPerson } from "./tab-owner.ts";

const SIZE = { width: 1000, height: 800 };
const HIDDEN = { show: false, ...SIZE, webPreferences: { backgroundThrottling: false } };
// No line shows a form here, so the guard cancels each form it refuses.
const NO_LINE = { takes: () => false, held: () => undefined, ended: () => undefined };

interface Run {
  /** The employer's page the tab opens. */
  readonly page: string;
  /** The file the run writes what it read to. */
  readonly result: string;
  /** A restricted site's host, which tab-host.ts maps to the local form server. */
  readonly restricted: string;
}

/** Adds a frame from the restricted site, as an "Apply with LinkedIn" widget, and waits for it. */
const addWidget = (account: string) => `new Promise((loaded) => {
  const frame = document.createElement("iframe");
  frame.title = "Apply with LinkedIn";
  frame.onload = () => loaded(true);
  frame.src = ${JSON.stringify(account)};
  document.body.append(frame);
})`;

const readTree = Schema.decodeUnknownSync(
  Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) }),
);

/** The ref of the element with this role and name in a tree, or "" when it shows none. */
const refIn = (tree: string, role: string, name: string) =>
  [...elementsOf(tree)].find(([, seen]) => seen.role === role && seen.name === name)?.[0] ?? "";

/**
 * What the agent gets from the tool server: its tools, a read here and on `account`, then the job
 * link `page` opened, a ref no read showed and an address the agent wrote itself, and acts on the
 * board's form, whose site is confirmed.
 */
async function askAsAgent(reader: PageReader, tab: WebContents, account: string, page: string) {
  const server = await serveTools(
    browserTools({
      handsOver: false,
      snapshot: reader.snapshot,
      navigate: (target) => navigateTab(tab, reader, page, target),
      act: (action) =>
        actTab(
          reader,
          { folder: "", confirmedHosts: ["localhost"], ended: new AbortController().signal },
          action,
        ),
    }),
  );
  try {
    const agent = await connect(server);
    const read = { name: "ac_browser_snapshot", arguments: {} };
    const navigate = (target: object) =>
      agent.call("tools/call", { name: "ac_browser_navigate", arguments: { target } });
    const listed = await agent.call("tools/list", {});
    const onEmployer = await agent.call("tools/call", read);
    await tab.loadURL(account);
    // Asked in turn, so it comes after whatever the move to the restricted site set going.
    const attachedOnRestricted = await reader.inTurn(async () => tab.debugger.isAttached());
    const onRestricted = await agent.call("tools/call", read);
    const toJob = await navigate({ kind: "job-link" });
    const toUnknown = await navigate({ kind: "snapshot-link", ref: "e999" });
    const written = new URL("/agent-wrote-this?name=Rana", page).href;
    const toWritten = await navigate({ kind: "address", address: written });
    const act = (action: object) =>
      agent.call("tools/call", { name: "ac_browser_act", arguments: { action } });
    const tree = readTree((await agent.call("tools/call", read)).result).structuredContent.tree;
    const first = refIn(tree, "textbox", "First name *");
    const typed = await act({ kind: "type", ref: first, text: "Rana" });
    const clicked = await act({ kind: "click", ref: refIn(tree, "button", "Submit application") });
    const unknown = await act({ kind: "type", ref: "e9999", text: "Rana" });
    const hovered = await act({ kind: "hover", ref: first });
    // A load the person starts that a redirect ends on a restricted site, once it commits there.
    const redirected = once(tab, "did-navigate");
    await tab.loadURL(new URL("/to-account", page).href);
    await redirected;
    const attachedAfterRedirect = await reader.inTurn(async () => tab.debugger.isAttached());
    return {
      typed: typed.result,
      clicked: clicked.result,
      unknown: unknown.result,
      hovered,
      listed: listed.result,
      onEmployer: onEmployer.result,
      onRestricted: onRestricted.result,
      attachedOnRestricted,
      attachedAfterRedirect,
      toJob: toJob.result,
      toUnknown: toUnknown.result,
      toWritten,
    };
  } finally {
    await server.stop();
  }
}

/**
 * Reads a page that never ends loading, once its document is there, as the agent reads a page
 * the person opened a while ago whose tracking picture still hangs.
 */
async function readStillLoading(reader: PageReader, tab: WebContents, slow: string) {
  const parsed = once(tab, "dom-ready");
  // The load ends only when the next page replaces it, which the result notes.
  const load = tab.loadURL(slow).then(
    () => "loaded",
    (cause: unknown) => String(cause),
  );
  await parsed;
  const read = await reader.snapshot();
  return { read, loading: tab.isLoading(), load };
}

/** The ref of the link named `name` in a new read of the tab, or "" when it has none. */
async function linkRef(reader: PageReader, name: string): Promise<string> {
  const read = await reader.snapshot();
  const tree = "read" in read ? read.read.tree : "";
  return new RegExp(`link "${name}" \\[ref=([a-z0-9]+)\\]`).exec(tree)?.[1] ?? "";
}

/** What the agent gets when it opens the job link, and then links of that page, by their refs. */
async function navigateAsAgent(reader: PageReader, tab: WebContents, links: string) {
  const go = (target: Target) => navigateTab(tab, reader, links, target);
  const toJob = await go({ kind: "job-link" });
  const linkedIn = await linkRef(reader, "Our page on LinkedIn");
  const apply = await linkRef(reader, "Apply for Support Engineer");
  const toApply = await go({ kind: "snapshot-link", ref: apply });
  // The board's page has not been read, so a ref of the links page names nothing on it.
  const stale = await go({ kind: "snapshot-link", ref: linkedIn });
  const notARef = await go({ kind: "snapshot-link", ref: "e1 >> text=Apply" });
  // The links page named careers.orchard-lane.example, and so the site above it, which no
  // name resolves to here.
  const namedHome = await go({ kind: "site-home", address: "http://orchard-lane.example/" });
  const unnamedHome = await go({ kind: "site-home", address: "http://made-up.example/" });
  const open = async (name: string) => {
    await go({ kind: "job-link" });
    return go({ kind: "snapshot-link", ref: await linkRef(reader, name) });
  };
  const toLinkedIn = await open("Our page on LinkedIn");
  const afterLinkedIn = tab.getURL();
  return {
    toJob,
    toApply,
    stale,
    notARef,
    namedHome,
    unnamedHome,
    quoted: await open("Job #12: Support Engineer"),
    framed: await open("Support Engineer, on the board"),
    toLinkedIn,
    afterLinkedIn,
    toDownload: await open("A sample CV"),
  };
}

/** What the agent gets when it opens the link of a page whose links resolve against its <base>. */
async function navigateBased(reader: PageReader, tab: WebContents, page: string) {
  const based = new URL("/based", page).href;
  await navigateTab(tab, reader, based, { kind: "job-link" });
  const ref = await linkRef(reader, "Apply on the board");
  return navigateTab(tab, reader, based, { kind: "snapshot-link", ref });
}

/** What the agent gets when it opens a page while the one the tab shows is still being parsed. */
async function navigateWhileParsing(reader: PageReader, tab: WebContents, page: string) {
  const committed = once(tab, "did-navigate");
  void tab.loadURL(new URL("/parsing", page).href);
  await committed;
  return navigateTab(tab, reader, new URL("/after-parsing", page).href, { kind: "job-link" });
}

// An address that sends no event, or a page that gives no read, waits this long, where the app
// waits LOAD_LIMIT_MS or READ_LIMIT_MS.
const SHORT_LIMIT_MS = 1_000;

/** The address of a read, or why there is none. */
const addressRead = (read: SnapshotResult) => ("read" in read ? read.read.address : read);

/**
 * What the agent gets on a page that never ends loading, the person's page with a hung picture,
 * when it opens an address that leaves no new page: a file and a redirect the tab stops and an
 * answer with no content, each read after, and a page whose own script tries an email address
 * while it is parsed.
 */
async function navigateFromStillLoading(reader: PageReader, tab: WebContents, page: string) {
  const go = async (path: string, navigate = navigateTab) => {
    const parsed = once(tab, "dom-ready");
    void tab.loadURL(new URL("/slow", page).href);
    await parsed;
    return navigate(tab, reader, new URL(path, page).href, { kind: "job-link" });
  };
  const read = async () => addressRead(await reader.snapshot());
  return {
    file: { opened: await go("/cv.pdf"), read: await read() },
    linkedIn: { opened: await go("/to-linkedin"), read: await read() },
    noContent: {
      opened: await go("/no-content", navigateWithin(SHORT_LIMIT_MS)),
      read: await read(),
    },
    // The page stopped before its body, so readLimited reads it, with a reader of its own.
    mail: { opened: await go("/mail-us") },
  };
}

// The person typed in the form, so its page asks to stay when the tab would leave it.
const ASK_TO_STAY = `window.askToStay = (event) => event.preventDefault();
addEventListener("beforeunload", window.askToStay);`;
const STOP_ASKING = `removeEventListener("beforeunload", window.askToStay);`;

/** What the agent gets when its tab closes while the load waits on an address that never answers. */
async function navigateClosing(page: string) {
  const window = new BrowserWindow({ show: false, ...SIZE });
  const reader = pageReaderFor(window.webContents);
  const never = new URL("/never", page).href;
  const opening = navigateWithin(SHORT_LIMIT_MS)(window.webContents, reader, never, {
    kind: "job-link",
  });
  window.destroy();
  const opened = await opening;
  await reader.close();
  return opened;
}

/**
 * What the agent gets on the employer's page when it opens an address that never answers, and
 * when the page asks to stay, with the tab's address after each, and when a tab closes.
 */
async function navigateBlocked(reader: PageReader, tab: WebContents, page: string) {
  const go = (path: string, navigate = navigateTab) =>
    navigate(tab, reader, new URL(path, page).href, { kind: "job-link" });
  // The tab's events tell when the page opened, as loadURL can settle with the page it replaces.
  await go(page);
  const neverAnswers = await go("/never", navigateWithin(SHORT_LIMIT_MS));
  const afterNever = tab.getURL();
  await tab.executeJavaScript(ASK_TO_STAY, true);
  const stays = await go("/links");
  const stayedOn = tab.getURL();
  await tab.executeJavaScript(STOP_ASKING, true);
  return { neverAnswers, afterNever, stays, stayedOn, closing: await navigateClosing(page) };
}

/**
 * What a reader with a short limit gives on a page whose script tried an email address before its
 * body came, so it has none to read, and while a load the reader did not start never answers.
 */
async function readLimited(tab: WebContents, page: string) {
  const reader = pageReaderFor(tab, SHORT_LIMIT_MS);
  try {
    await navigateTab(tab, reader, new URL("/mail-us", page).href, { kind: "job-link" });
    const noBody = await reader.snapshot();
    void tab.loadURL(new URL("/never", page).href);
    const neverAnswers = await reader.snapshot();
    return { noBody, neverAnswers };
  } finally {
    await reader.close();
  }
}

/**
 * What a reader that never read before gives right after a move to a page whose framed form
 * answers late, and to one whose framed form never answers.
 */
async function readLateForms(tab: WebContents, page: string) {
  const reader = pageReaderFor(tab, SHORT_LIMIT_MS);
  const go = (path: string) =>
    navigateTab(tab, reader, new URL(path, page).href, { kind: "job-link" });
  try {
    await go("/late-form");
    const late = await reader.snapshot();
    await go("/never-form");
    const never = await reader.snapshot();
    return { late, never };
  } finally {
    await reader.close();
  }
}

/** What a reader made while the late form's frame is still on its way gives at once. */
async function readMadeDuringLoad(tab: WebContents, page: string) {
  const parsed = once(tab, "dom-ready");
  void tab.loadURL(new URL("/late-form", page).href);
  await parsed;
  const reader = pageReaderFor(tab, SHORT_LIMIT_MS);
  try {
    return await reader.snapshot();
  } finally {
    await reader.close();
  }
}

/** Whether Playwright is attached after a reader closes while its read waits for a frame. */
async function closeDuringFrameWait(tab: WebContents, page: string) {
  const reader = pageReaderFor(tab, SHORT_LIMIT_MS);
  await navigateTab(tab, reader, new URL("/late-form", page).href, { kind: "job-link" });
  const reading = reader.snapshot();
  // One turn of the event loop, so the read waits on the frame when the reader closes.
  await new Promise((next) => setImmediate(next));
  await reader.close();
  await reading;
  return tab.debugger.isAttached();
}

const nothing = async () => undefined;

/**
 * Whether Playwright is still attached after a read that waited behind another turn while the tab
 * passed a restricted site on its way back to the employer's page.
 */
async function passRestricted(reader: PageReader, tab: WebContents, account: string, page: string) {
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const holding = reader.inTurn(async () => held);
  const reading = reader.snapshot();
  await tab.loadURL(account);
  await tab.loadURL(page);
  release();
  await holding;
  await reading;
  return reader.inTurn(async () => tab.debugger.isAttached());
}

/** Resolves once a frame of `tab` other than its main one begins to load `path`. */
function frameStarts(tab: WebContents, path: string): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  const started = ({ url, isMainFrame }: { url: string; isMainFrame: boolean }) => {
    if (isMainFrame || new URL(url).pathname !== path) return;
    tab.off("did-start-navigation", started);
    resolve();
  };
  tab.on("did-start-navigation", started);
  return promise;
}

/**
 * What a reader made before a move to a page with empty frames that never ends loading gives, and
 * one made while that page loads, each read asked for as the page removes a frame on its way.
 */
async function readBlankFrames(tab: WebContents, page: string) {
  const open = async () => {
    const parsed = once(tab, "dom-ready");
    const gone = frameStarts(tab, "/never");
    void tab.loadURL(new URL("/blank-frames", page).href);
    await Promise.all([parsed, gone]);
  };
  const read = async (made: () => Promise<void>, opened: () => Promise<void>) => {
    await made();
    const reader = pageReaderFor(tab, SHORT_LIMIT_MS);
    try {
      await opened();
      const reading = reader.snapshot();
      // The tab's own executeJavaScript waits for the page to end loading, which this one never does.
      const slot = `document.querySelector('iframe[title="Gone slot"]').remove()`;
      await tab.mainFrame.executeJavaScript(slot);
      return await reading;
    } finally {
      await reader.close();
    }
  };
  return { madeBefore: await read(nothing, open), madeDuring: await read(open, nothing) };
}

// The form's first field takes no typing until its page's script allows it, a moment later.
const LATE_FIELD = `const field = document.getElementById("first_name");
field.disabled = true;
setTimeout(() => { field.disabled = false; }, 500);`;

/**
 * What an act and a move between pages give when the agent asks for both at once, the act still
 * waiting on a field its page allows a moment later.
 */
async function navigateDuringAct(reader: PageReader, tab: WebContents, page: string) {
  const go = (path: string) =>
    navigateTab(tab, reader, new URL(path, page).href, { kind: "job-link" });
  await go("/greenhouse");
  const read = await reader.snapshot();
  const ref = refIn("read" in read ? read.read.tree : "", "textbox", "First name *");
  await tab.executeJavaScript(LATE_FIELD, true);
  const scope = {
    folder: "",
    confirmedHosts: [new URL(page).hostname],
    ended: new AbortController().signal,
  };
  const [acted, moved] = await Promise.all([
    actTab(reader, scope, { kind: "type", ref, text: "Rana" }),
    go("/links"),
  ]);
  return { acted, moved };
}

interface Downloaded {
  readonly name: string;
  readonly completed: boolean;
  /** The file's text once it came whole. */
  readonly text: string;
}

/** Places each download the tab's page starts in `folder`, and gives how each one ended. */
function placeDownloads(folder: string) {
  mkdirSync(folder, { recursive: true });
  const ended: Promise<Downloaded>[] = [];
  const place = (name: string): DownloadPlace => {
    const path = join(folder, String(ended.length));
    const { promise, resolve } = Promise.withResolvers<Downloaded>();
    ended.push(promise);
    const end = (completed: boolean) =>
      resolve({ name, completed, text: completed ? readFileSync(path, "utf8") : "" });
    return { path, ended: end };
  };
  return { place, all: () => Promise.all(ended) };
}

export async function readTab({ page, result, restricted }: Run): Promise<void> {
  const window = new BrowserWindow(HIDDEN);
  const downloads = placeDownloads(join(dirname(result), "downloading"));
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: downloads.place,
    personDrives: () => false,
    forms: NO_LINE,
  });
  tab.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(tab.page);
  const account = `http://${restricted}:${new URL(page).port}/account`;
  const blank = await reader.snapshot();
  await tab.page.loadURL(page);
  const employer = await reader.snapshot();
  await tab.page.executeJavaScript(addWidget(account));
  const widget = await reader.snapshot();
  const tools = {
    ...(await askAsAgent(reader, tab.page, account, page)),
    attachedAfterPassing: await passRestricted(reader, tab.page, account, page),
  };
  const slow = await readStillLoading(reader, tab.page, new URL("/slow", page).href);
  const navigated = {
    ...(await navigateAsAgent(reader, tab.page, new URL("/links", page).href)),
    based: await navigateBased(reader, tab.page, page),
    whileParsing: await navigateWhileParsing(reader, tab.page, page),
    fromStillLoading: await navigateFromStillLoading(reader, tab.page, page),
    blocked: await navigateBlocked(reader, tab.page, page),
    duringAct: await navigateDuringAct(reader, tab.page, page),
  };
  const acted = await actAsAgent(reader, tab.page, page, join(dirname(result), "act"));
  const owned = await ownAsPerson(reader, tab.page, page);
  await reader.close();
  const limited = await readLimited(tab.page, page);
  const lateForms = {
    ...(await readLateForms(tab.page, page)),
    madeDuringLoad: await readMadeDuringLoad(tab.page, page),
    attachedAfterClose: await closeDuringFrameWait(tab.page, page),
    blankFrames: await readBlankFrames(tab.page, page),
  };
  const saved = await downloads.all();
  const read = {
    blank,
    employer,
    widget,
    tools,
    still: { read: slow.read, loading: slow.loading },
    navigated,
    acted,
    owned,
    limited,
    lateForms,
    downloads: saved,
    ...(await pageEnds(tab.page, page, SHORT_LIMIT_MS)),
  };
  writeFileSync(result, `${JSON.stringify(read)}\n`);
}
