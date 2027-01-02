// What the app starts again with. Made-up places only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { againWith } from "../../src/main/start-again.ts";

const LINK = "applycalm-job://open?link=https%3A%2F%2Fjobs.example.com%2F1";

void test("an AppImage starts again as the file the person opened, as its mount goes with the app", () => {
  const env = { APPIMAGE: "/home/rana/ApplyCalm.AppImage", APPDIR: "/tmp/.mount_apply" };
  const inside = { env, execPath: "/tmp/.mount_apply/applycalm", argv: ["applycalm", "--flag"] };
  assert.deepEqual(againWith(inside), { execPath: env.APPIMAGE, args: ["--flag"] });
  // A terminal can hand the variables of another AppImage to a copy from the .deb.
  const installed = { ...inside, execPath: "/opt/ApplyCalm/applycalm" };
  assert.equal(againWith(installed).execPath, "/opt/ApplyCalm/applycalm");
});

void test("a link that a page had is left out, and one no page had yet goes along", () => {
  const started = { env: {}, execPath: "/opt/ApplyCalm/applycalm", argv: ["applycalm", LINK] };
  assert.deepEqual(againWith(started).args, []);
  assert.deepEqual(againWith(started, "keepsLink").args, [LINK]);
});
