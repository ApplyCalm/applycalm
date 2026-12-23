// The agent's pages kept to the public web (ARCHITECTURE §4.4), in a tab of tab-host.ts that
// tab-public.ts drives: the form server's own sites stand in for the public web, and a made-up
// intranet host and the addresses of this computer for the person's own network.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { publicInHost } from "./tab-host-run.ts";

// The bundle ID of Electron's own app, which runs tab-host.ts.
const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const tried: unknown[] = [];
before(async () => {
  tried.push(await publicInHost(freshFolder("public-web"), forms.pageUrl("employer")));
}, LIMIT);

void test(
  "the agent opens and reads no page of the person's own network, though a page leads or frames it there",
  LIMIT,
  () => {
    const off = { refused: "not_public" };
    // A page that sends the tab there leaves it to the person, and tells the agent nothing of it.
    assert.deepEqual(tried, [
      {
        moved: [off, off, off, off, off],
        failedRead: off,
        dead: [
          { failed: "ERR_NAME_NOT_RESOLVED" },
          { refused: "host_not_found" },
          { failed: "ERR_NAME_NOT_RESOLVED" },
          { failed: "ERR_NAME_NOT_RESOLVED" },
          { failed: "ERR_NAME_NOT_RESOLVED" },
        ],
        keptOn: "/employer-sends-on",
        bounced: [
          { failed: "ERR_TOO_MANY_REDIRECTS" },
          off,
          { failed: "ERR_TOO_MANY_REDIRECTS" },
          { failed: "ERR_NAME_NOT_RESOLVED" },
        ],
        lateOn: "intranet.example",
        hopped: "/greenhouse",
        stopped: "failed",
        sent: [off, off],
        sentTo: forms.pageUrl("greenhouse").replace("127.0.0.1", "intranet.example"),
        left: [off, ["intranet.example", true], "/greenhouse"],
        framed: ["/employer-inside", off, off, off],
        unchecked: [off, off, off, off, off, off, off, off],
        quiet: "Careers at Orchard Lane, quiet",
        quietSays: [],
        afterSwitch: { refused: "host_not_found" },
        emptied: "about:blank",
      },
    ]);
    assert.ok(!forms.requests.some((request) => request.path === "/inside-only"));
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
