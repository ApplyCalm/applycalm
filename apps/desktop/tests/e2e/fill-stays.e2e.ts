// While it fills, the agent holds the person's profile, so the tab opens the job link and pages on
// the site the person confirmed, and no other (ARCHITECTURE §4.4, Questions 60). A link to another
// host is refused and the tab stays where it was.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { handoff, read, SUMMARY, tabPage, turnsIn } from "./fill-steps.ts";
import { heard, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The job link is a careers page on the form's host. It frames the board's openings from another
// host of this machine, whose link leads to the same form there.
const LINKS = forms.pageUrl("links");
const FORM = forms.pageUrl("greenhouse");
const ON_SITE = "Job #12: Support Engineer";
const OFF_SITE = "Support Engineer, on the board";
const LEFT =
  "The form goes on at a site you have not confirmed. Open it yourself if it is the employer's.";

const toJob = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
/** Opens the link the latest read names `name`. */
const follow = (name: string) => ({
  name: "ac_browser_navigate",
  arguments: { target: { kind: "snapshot-link", ref: { refOf: { role: "link", name } } } },
});

const Opened = Schema.Struct({
  isError: Schema.Literal(false),
  structuredContent: Schema.Struct({ address: Schema.String }),
});
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});

void test(
  "while it fills, the agent opens a link on the site the person confirmed, and a link to another host is refused",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        toJob,
        read,
        follow(ON_SITE),
        toJob,
        read,
        follow(OFF_SITE),
        handoff("site_not_confirmed", LEFT),
      ],
    };
    const app = await appWith("fill-stays", "en", turnsIn("en", FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: LINKS, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("header")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await shown(page.getByText(LEFT));
      // The first turn's move and the fill turn's four: the job link, the form on the confirmed
      // host, the job link again, and the board's link, which ApplyCalm refused.
      const [, , onSite, , offSite, ...more] = heard(app.userData, "ac_browser_navigate");
      assert.deepEqual(more, []);
      assert.equal(Schema.decodeUnknownSync(Opened)(onSite).structuredContent.address, FORM);
      const { message } = Schema.decodeUnknownSync(Refused)(offSite).content[0].text;
      assert.match(message, /^While you fill, ApplyCalm opens only the job link and pages on/);
      // The tab stayed on the careers page.
      assert.equal(tabPage(app, LINKS).url(), LINKS);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
