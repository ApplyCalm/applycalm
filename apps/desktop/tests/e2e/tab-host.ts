// An Electron main of its own for snapshot.e2e.ts, for held.e2e.ts when APPLYCALM_TAB_RUN is
// "held", for tab-scheme.e2e.ts when it is "scheme", for tab-look.e2e.ts when it is "look" and for
// tab-look-all.e2e.ts when it is "look-all". It imports Electron alone and loads the run's file
// itself, because a main file that fails to load makes Electron's default app take the focus and
// wait behind an error box. Any failure here exits with 1 and shows nothing (AGENTS.md, rule 1).
import { app } from "electron";

const fail = (cause: unknown): void => {
  console.error(cause);
  app.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

/** LinkedIn's host, whose frame and page the run reads, served by the local form server. */
const LINKEDIN = "www.linkedin.com";

const userData = process.env["APPLYCALM_USER_DATA"];
const page = process.env["APPLYCALM_TAB_URL"];
const result = process.env["APPLYCALM_RESULT"];
const run = process.env["APPLYCALM_TAB_RUN"];
if (process.platform === "darwin") app.setActivationPolicy("accessory");
if (userData === undefined || page === undefined || result === undefined) {
  fail(new Error("tab-host needs APPLYCALM_USER_DATA, APPLYCALM_TAB_URL and APPLYCALM_RESULT"));
} else {
  // The tab's saved session goes in the test's own folder (AGENTS.md, rule 1).
  app.setPath("userData", userData);
  // LinkedIn's host comes from the local form server, and no other name resolves, so the
  // host reaches no site on the internet (ENGINEERING §2.3).
  app.commandLine.appendSwitch(
    "host-resolver-rules",
    `MAP ${LINKEDIN} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
  );
  // A top-level await of whenReady() hangs an ES module main file, so it is chained.
  void app
    .whenReady()
    .then(async () => {
      if (run === "held") return (await import("./tab-held.ts")).holdTab({ page, result });
      if (run === "scheme") return (await import("./tab-scheme.ts")).schemeOfTab({ page, result });
      if (run === "look") return (await import("./tab-look.ts")).lookOfTab({ page, result });
      if (run === "look-all")
        return (await import("./tab-look-all.ts")).lookOfEveryTab({ page, result });
      return (await import("./tab-run.ts")).readTab({ page, result, linkedIn: LINKEDIN });
    })
    .then(() => app.exit(0), fail);
}
