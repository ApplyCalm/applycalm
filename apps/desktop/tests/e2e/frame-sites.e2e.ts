// Whose site a frame of the form's page counts as, on a real Chromium tab: a frame the page writes
// itself is the page's, and any other is asked about by its own address (ARCHITECTURE §4.5).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { frameSitesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const PAGE = forms.pageUrl("frame-sites");
const BOARD = new URL("/frame-sites-inside", PAGE);
BOARD.hostname = "localhost";
// A sandboxed frame has no site, so there is no address to ask the person about.
const BOXED = { handoff: "site_not_confirmed", pageConfirmed: true };
const ASKS = { ...BOXED, frame: BOARD.href };

void test(
  "a frame the page writes itself is filled as part of the page, and one of another site by its address",
  LIMIT,
  async () => {
    const own = { "Written name": ACTED, "Drawn name": ACTED, "Boxed name": BOXED };
    assert.deepEqual(await frameSitesInHost(freshFolder("frame-sites"), PAGE), {
      page: { ...own, "Board name": ASKS, "Inner name": ASKS },
      both: { ...own, "Board name": ACTED, "Inner name": ACTED },
    });
  },
);
