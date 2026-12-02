// The relay and the snapshot on a real tab (ARCHITECTURE §4.2 and §4.5), as the owner chose on
// 2026-12-02: an employer's page from the local form server, whose application form sits in a
// frame from another site. tab-host.ts runs the tab in an Electron of its own, never shown.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after, test } from "node:test";
import { RESTRICTED_FRAME } from "@applycalm/browser-engine/snapshot";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";

// The bundle ID of Electron's own app, which runs tab-host.ts.
const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
// A host still running when the tests end, such as one that hung, is stopped with them.
const hosts = new Set<ChildProcess>();
after(async () => {
  for (const host of hosts) host.kill("SIGKILL");
  await forms.close();
});

const Read = Schema.Struct({
  read: Schema.Struct({ address: Schema.String, title: Schema.String, tree: Schema.String }),
});
const Called = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
  content: Schema.Array(Schema.Struct({ type: Schema.String, text: Schema.String })),
});
const Tools = Schema.Struct({
  listed: Schema.Struct({
    tools: Schema.Array(Schema.Struct({ name: Schema.String, annotations: Schema.Unknown })),
  }),
  onEmployer: Called,
  onRestricted: Called,
  toJob: Called,
  toUnknown: Called,
  toWritten: Schema.Struct({
    result: Schema.optionalKey(Called),
    error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
  }),
});
const readResult = Schema.decodeUnknownSync(
  Schema.Struct({
    blank: Schema.Unknown,
    employer: Read,
    widget: Read,
    tools: Tools,
    still: Schema.Struct({ read: Read, loading: Schema.Boolean }),
    navigated: Schema.Record(Schema.String, Schema.Unknown),
  }),
);
const Page = Schema.Struct({ address: Schema.String, title: Schema.String, tree: Schema.String });
const Failure = Schema.fromJsonString(Schema.Struct({ message: Schema.String }));

/** Runs tab-host.ts on `address`, and gives what it read. */
async function readInHost(folder: string, address: string) {
  const electron: unknown = createRequire(import.meta.url)("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const result = join(folder, "result.json");
  // The tests run on Electron's Node. The host runs as Electron itself.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== "ELECTRON_RUN_AS_NODE"),
  );
  const child = spawn(electron, [join(import.meta.dirname, "tab-host.ts")], {
    stdio: "inherit",
    env: {
      ...env,
      APPLYCALM_USER_DATA: join(folder, "user-data"),
      APPLYCALM_TAB_URL: address,
      APPLYCALM_RESULT: result,
    },
  });
  hosts.add(child);
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  hosts.delete(child);
  assert.equal(code, 0, "tab-host.ts failed");
  return readResult(JSON.parse(readFileSync(result, "utf8")));
}

void test(
  "the agent reads an employer's page through the relay, its framed form with refs",
  LIMIT,
  async () => {
    const employer = forms.pageUrl("employer");
    const result = await readInHost(freshFolder("snapshot-employer"), employer);
    assert.deepEqual(result.blank, { refused: "no_page" });
    const { address, title, tree } = result.employer.read;
    assert.equal(address, employer);
    assert.equal(title, "Careers at Orchard Lane");
    assert.match(tree, /heading "Careers at Orchard Lane" \[level=1\] \[ref=e\d+\]/);
    // The board's form is in the frame, so its fields carry a frame's refs.
    for (const field of ["First name", "Last name", "Email"])
      assert.match(tree, new RegExp(`textbox "${field}.*" \\[ref=f\\d+e\\d+\\]`), field);
    assert.match(tree, /button "Submit application" \[ref=f\d+e\d+\]/);
    // A frame from a restricted site is left out, as the owner chose on 2026-12-02. It loaded
    // from the local server, so it had text to leave out.
    const withWidget = result.widget.read.tree;
    assert.ok(forms.requests.some((request) => request.path === "/account"));
    assert.ok(withWidget.split("\n").some((line) => line.trim() === `- ${RESTRICTED_FRAME}`));
    assert.doesNotMatch(withWidget, /Signed (in|out)/);
    assert.match(withWidget, /textbox "First name.*" \[ref=f\d+e\d+\]/);
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
  },
);

void test(
  "the agent reads the page with ac_browser_snapshot, and is refused on a restricted site",
  LIMIT,
  async () => {
    const employer = forms.pageUrl("employer");
    const { tools } = await readInHost(freshFolder("snapshot-tool"), employer);
    // Codex asks before a tool that is not read-only, and ApplyCalm allows its own server's call.
    const byName = tools.listed.tools.toSorted((a, b) => a.name.localeCompare(b.name));
    assert.deepEqual(byName, [
      {
        name: "ac_browser_navigate",
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
      {
        name: "ac_browser_snapshot",
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
    ]);
    assert.equal(tools.onEmployer.isError, false);
    const page = Schema.decodeUnknownSync(Page)(tools.onEmployer.structuredContent);
    assert.equal(page.address, employer);
    assert.equal(page.title, "Careers at Orchard Lane");
    assert.match(page.tree, /textbox "First name.*" \[ref=f\d+e\d+\]/);
    assert.ok(page.tree.split("\n").some((line) => line.trim() === `- ${RESTRICTED_FRAME}`));
    assert.equal(tools.onRestricted.isError, true);
    const refused = Schema.decodeUnknownSync(Failure)(tools.onRestricted.content[0]?.text);
    assert.match(refused.message, /restricted site/);
  },
);

void test(
  "the agent opens the job link with ac_browser_navigate, and nothing it names itself",
  LIMIT,
  async () => {
    const employer = forms.pageUrl("employer");
    const { tools } = await readInHost(freshFolder("navigate-tool"), employer);
    assert.equal(tools.toJob.isError, false);
    assert.deepEqual(tools.toJob.structuredContent, {
      address: employer,
      title: "Careers at Orchard Lane",
    });
    assert.equal(tools.toUnknown.isError, true);
    const unknown = Schema.decodeUnknownSync(Failure)(tools.toUnknown.content[0]?.text);
    assert.match(unknown.message, /no link/);
    // A target of a kind the tool does not take is refused by its schema, and nothing loads.
    const written = tools.toWritten;
    assert.ok(written.error !== undefined || written.result?.isError === true);
    assert.ok(!forms.requests.some((request) => request.path === "/agent-wrote-this"));
  },
);

void test("a page that never ends loading is read once its document is there", LIMIT, async () => {
  const { still } = await readInHost(freshFolder("snapshot-still"), forms.pageUrl("employer"));
  assert.equal(still.loading, true, "the page had ended loading, so the test showed nothing");
  assert.equal(still.read.read.title, "Orchard Lane news");
  assert.match(
    still.read.read.tree,
    /paragraph \[ref=[a-z0-9]+\]: The spring planting guide is out\./,
  );
});

void test(
  "the agent opens the job link, and a link of the page by its address, never by a click",
  LIMIT,
  async () => {
    const { navigated } = await readInHost(
      freshFolder("snapshot-navigate"),
      forms.pageUrl("employer"),
    );
    const links = forms.pageUrl("links");
    assert.deepEqual(navigated["toJob"], {
      opened: { address: links, title: "Jobs at Orchard Lane" },
    });
    // A click on "Apply" would post an application, so no attempt to submit shows that it was not
    // clicked.
    assert.deepEqual(navigated["toApply"], {
      opened: {
        address: forms.pageUrl("greenhouse"),
        title: "Job Application for Support Engineer at Orchard Lane",
      },
    });
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
    assert.deepEqual(navigated["stale"], { refused: "unknown_link" });
    assert.deepEqual(navigated["notARef"], { refused: "unknown_link" });
    // The link redirects to the restricted site. The tab stops the redirect before any request
    // reaches that site, and stays on the links page, as the owner chose on 2026-12-02.
    assert.deepEqual(navigated["toLinkedIn"], { refused: "restricted_site" });
    assert.ok(forms.requests.some((request) => request.path === "/to-linkedin"));
    assert.ok(!forms.requests.some((request) => request.path === "/company/orchard-lane"));
    assert.equal(navigated["afterLinkedIn"], links);
    assert.match(JSON.stringify(navigated["toDownload"]), /^\{"failed":".+"\}$/);
    assert.deepEqual(navigated["namedHome"], { failed: "ERR_NAME_NOT_RESOLVED" });
    assert.deepEqual(navigated["unnamedHome"], { refused: "unnamed_host" });
  },
);

void test(
  "a page opened while the one before is still being parsed is opened, not the one before",
  LIMIT,
  async () => {
    const { navigated } = await readInHost(
      freshFolder("snapshot-parsing"),
      forms.pageUrl("employer"),
    );
    const next = new URL("/after-parsing", forms.pageUrl("employer")).href;
    assert.deepEqual(navigated["whileParsing"], {
      opened: { address: next, title: "After parsing" },
    });
  },
);

void test(
  "a link is found when its name makes Playwright quote its line, and one in a frame leads to the frame's site",
  LIMIT,
  async () => {
    const { navigated } = await readInHost(
      freshFolder("snapshot-links"),
      forms.pageUrl("employer"),
    );
    const application = "Job Application for Support Engineer at Orchard Lane";
    assert.deepEqual(navigated["quoted"], {
      opened: { address: forms.pageUrl("greenhouse"), title: application },
    });
    const onBoard = new URL(forms.pageUrl("greenhouse"));
    onBoard.hostname = "localhost";
    assert.deepEqual(navigated["framed"], {
      opened: { address: onBoard.href, title: application },
    });
  },
);

void test(
  "on a page that never ends loading, an address that leaves no new page answers, and the tab is read after",
  LIMIT,
  async () => {
    const { navigated } = await readInHost(
      freshFolder("snapshot-no-page"),
      forms.pageUrl("employer"),
    );
    const slow = forms.pageUrl("slow");
    const mail = forms.pageUrl("mail-us");
    assert.deepEqual(navigated["fromStillLoading"], {
      file: { opened: { refused: "download" }, read: slow },
      linkedIn: { opened: { refused: "restricted_site" }, read: slow },
      mail: { opened: { opened: { address: mail, title: "Mail us" } } },
    });
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
