// An Electron main of its own for snapshot.e2e.ts, and for held.e2e.ts when APPLYCALM_TAB_RUN is
// "held". It imports Electron alone and loads tab-run.ts or tab-held.ts itself, because a main file that fails to load makes Electron's default app take the focus and
// wait behind an error box. Any failure here exits with 1 and shows nothing (AGENTS.md, rule 1).
import { app } from "electron";

const fail = (cause: unknown): void => {
  console.error(cause);
  app.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

/** The restricted site whose frame and page the run reads, served by the local form server. */
const RESTRICTED = "www.linkedin.com";

const userData = process.env["APPLYCALM_USER_DATA"];
const page = process.env["APPLYCALM_TAB_URL"];
const result = process.env["APPLYCALM_RESULT"];
const held = process.env["APPLYCALM_TAB_RUN"] === "held";
if (process.platform === "darwin") app.setActivationPolicy("accessory");
if (userData === undefined || page === undefined || result === undefined) {
  fail(new Error("tab-host needs APPLYCALM_USER_DATA, APPLYCALM_TAB_URL and APPLYCALM_RESULT"));
} else {
  // The tab's saved session goes in the test's own folder (AGENTS.md, rule 1).
  app.setPath("userData", userData);
  // The restricted site comes from the local form server, and no other name resolves, so the
  // host reaches no site on the internet (ENGINEERING §2.3).
  app.commandLine.appendSwitch(
    "host-resolver-rules",
    `MAP ${RESTRICTED} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
  );
  // A top-level await of whenReady() hangs an ES module main file, so it is chained.
  void app
    .whenReady()
    .then(async () =>
      held
        ? (await import("./tab-held.ts")).holdTab({ page, result })
        : (await import("./tab-run.ts")).readTab({ page, result, restricted: RESTRICTED }),
    )
    .then(() => app.exit(0), fail);
}
