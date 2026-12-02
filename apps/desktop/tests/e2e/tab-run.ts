// What tab-host.ts runs once Electron is ready: the app's tab in a window that never shows, read
// through the relay, and then by an agent through ApplyCalm's tool server, over MCP as Codex calls
// it. It writes what it read to the file the test names.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";
import { startBrowserTools } from "../../../../packages/harness-bridge/src/tools/server.ts";
import { connect } from "../../../../packages/harness-bridge/tests/tools/mcp.ts";

const SIZE = { width: 1000, height: 800 };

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

/** What the agent gets from the tool server: its tools, then a read here and on `account`. */
async function askAsAgent(reader: PageReader, tab: WebContents, account: string) {
  const server = await startBrowserTools({ snapshot: reader.snapshot });
  try {
    const agent = await connect(server);
    const read = { name: "ac_browser_snapshot", arguments: {} };
    const listed = await agent.call("tools/list", {});
    const onEmployer = await agent.call("tools/call", read);
    await tab.loadURL(account);
    const onRestricted = await agent.call("tools/call", read);
    return {
      listed: listed.result,
      onEmployer: onEmployer.result,
      onRestricted: onRestricted.result,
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

export async function readTab({ page, result, restricted }: Run): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const tab = openTab(window, () => undefined);
  tab.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(tab.page);
  const account = `http://${restricted}:${new URL(page).port}/account`;
  const blank = await reader.snapshot();
  await tab.page.loadURL(page);
  const employer = await reader.snapshot();
  await tab.page.executeJavaScript(addWidget(account));
  const widget = await reader.snapshot();
  const tools = await askAsAgent(reader, tab.page, account);
  const slow = await readStillLoading(reader, tab.page, new URL("/slow", page).href);
  await reader.close();
  const still = { read: slow.read, loading: slow.loading };
  writeFileSync(result, `${JSON.stringify({ blank, employer, widget, tools, still })}\n`);
}
