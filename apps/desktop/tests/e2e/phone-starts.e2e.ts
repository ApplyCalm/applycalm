// A scripted phone the person allowed starts an application from a job link, finds it in the list of
// all of them and takes another name, in the whole app (ARCHITECTURE §8). The AI is the scripted
// stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-starts
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { LinkStarted, PhoneApplications } from "@applycalm/core/phone-link/applications";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, openSettings, shown, watchFront } from "./app.ts";
import { turnsIn } from "./fill-steps.ts";
import { withPhone } from "./phone-person.ts";
import { phoneRow } from "./phone-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const NEW_NAME = "هاتف العمل";

void test(
  "a phone starts an application from a link, lists it and names itself",
  LIMIT,
  async () => {
    const { app, person } = await withPhone("phone-starts", "en", turnsIn("en", FORM, []));
    try {
      const asks = async <T>(
        answer: Schema.ConstraintDecoder<T>,
        ...call: Parameters<typeof person.call>
      ) => {
        const heard = await person.call(...call);
        return Schema.decodeUnknownSync(answer)(heard.done ? heard.value : assert.fail(call[0]));
      };
      const began = Date.now();
      const started = await asks(LinkStarted, "startJob", { sent: FORM });
      assert.ok(started.kind === "started");
      const { application } = started;
      await person.waitsFor("site", application);
      const since = Date.parse(person.waiting()[0]?.since ?? "");
      assert.ok(since >= began && since <= Date.now());
      const again = await asks(LinkStarted, "startJob", { sent: FORM });
      assert.deepEqual(again, { kind: "already", application });
      const { applications, total } = await asks(PhoneApplications, "listApplications", {
        after: null,
      });
      const rows = applications.map((one) => [one.application, one.company, one.status]);
      assert.deepEqual([rows, total], [[[application, "Orchard Lane", "needsYou"]], 1]);

      // Settings is open as the phone takes the name, and shows it without being asked again.
      await openSettings(app.page, "phones");
      await shown(phoneRow(app.page, "Rana’s phone"));
      assert.equal((await person.call("renamePhone", { name: " " })).done, false);
      assert.equal((await person.call("renamePhone", { name: NEW_NAME })).done, true);
      await shown(phoneRow(app.page, NEW_NAME));
      assert.equal(await phoneRow(app.page, "Rana’s phone").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
