// A scripted phone the person allowed starts an application from a job link, finds it in the list of
// all of them and takes another name, in the whole app (ARCHITECTURE §8). It checks the calls, and
// the models behind the phone app's screens. No screen of the phone app runs here. The AI is the
// scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-starts
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { LinkStarted, PhoneApplications } from "@applycalm/core/phone-link/applications";
import { Schema } from "effect";
import { ApplicationList } from "../../../mobile/src/jobs/application-list.ts";
import { StartLink } from "../../../mobile/src/jobs/start-link.ts";
import { chosenRows, joined } from "../../../mobile/src/screens/applications/rows.ts";
import { keepsName } from "../../../mobile/src/settings/phone-name.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, openSettings, shown, watchFront } from "./app.ts";
import { turnsIn } from "./fill-steps.ts";
import { FORK } from "./fork-steps.ts";
import { clock, startPhone } from "./phone-app.ts";
import { confirmsSite, type Person, withPhone } from "./phone-person.ts";
import { phoneRow } from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
const NEW_NAME = "هاتف العمل";

/** What the computer gives `person` for a call it carries out. */
async function answerTo<T>(
  person: Person,
  answer: Schema.ConstraintDecoder<T>,
  ...call: Parameters<Person["call"]>
) {
  const heard = await person.call(...call);
  return Schema.decodeUnknownSync(answer)(heard.done ? heard.value : assert.fail(call[0]));
}

void test(
  "a phone starts an application from a link, lists it and names itself",
  LIMIT,
  async () => {
    const { app, person } = await withPhone("phone-starts", "en", turnsIn("en", FORM, []));
    try {
      const began = Date.now();
      const started = await answerTo(person, LinkStarted, "startJob", { sent: FORM });
      assert.ok(started.kind === "started");
      const { application } = started;
      await person.waitsFor("site", application);
      const since = Date.parse(person.waiting()[0]?.since ?? "");
      assert.ok(since >= began && since <= Date.now());
      const again = await answerTo(person, LinkStarted, "startJob", { sent: FORM });
      assert.deepEqual(again, { kind: "already", application });
      const { applications, total } = await answerTo(
        person,
        PhoneApplications,
        "listApplications",
        {
          after: null,
        },
      );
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

void test("a phone hears of a name given at the computer to an archived copy", LIMIT, async () => {
  const { app, person } = await withPhone("phone-starts-name", "en", turnsIn("en", FORM, []));
  try {
    const started = await answerTo(person, LinkStarted, "startJob", { sent: FORM });
    assert.ok(started.kind === "started");
    await confirmsSite(person, FORM, started.application);
    await person.waitsFor("fit", started.application);
    const fork = await app.page.evaluate(
      (id) => window.applycalm.forkApplication(id),
      started.application,
    );
    const hearsOfFork = async (): Promise<void> => {
      const heard = await person.hear();
      if (heard.type !== "jobChanged" || heard.application !== fork) return hearsOfFork();
    };
    const roleOfFork = async () => {
      const list = await answerTo(person, PhoneApplications, "listApplications", { after: null });
      return list.applications.find(({ application }) => application === fork)?.role;
    };
    await app.page.evaluate(
      (application) => window.applycalm.moveApplication({ application, status: "archived" }),
      fork,
    );
    await hearsOfFork();
    assert.equal(await roleOfFork(), FORK);
    const name = "Map engineer, short CV";
    await app.page.evaluate((rename) => window.applycalm.renameApplication(rename), {
      application: fork,
      name,
    });
    await hearsOfFork();
    assert.equal(await roleOfFork(), name);
  } finally {
    await app.close();
  }
});

void test("the phone app's models start a link, list it and name the phone", LIMIT, async () => {
  const turns = turnsIn("en", FORM, []);
  const { app, phone, invite } = await withPhone("phone-starts-app", "en", turns);
  phone.leave();
  const before = Date.now();
  const { link } = await startPhone(phone.own, invite);
  try {
    await until("the connection", () => link.isOpen() || undefined);
    // Both run on this computer, so its time lies between the two.
    const told = Math.floor(link.computerNow() ?? assert.fail("The computer tells its time"));
    assert.ok(told >= before && told <= Date.now(), `${before}, ${told}, ${Date.now()}`);
    const list = new ApplicationList(link, clock);
    list.watched(true);
    /** The rows of the list, with what waits, once they `fit`. */
    const rows = (what: string, fits: (says: readonly string[]) => boolean) =>
      until(what, () => {
        const view = link.view();
        const listed = list.shown().rows;
        if (view.state !== "paired" || listed === undefined) return undefined;
        const all = joined(listed, { ...view, waiting: view.waiting ?? [] });
        return fits(all.map(({ says }) => says.kind)) ? all : undefined;
      });
    assert.deepEqual(await rows("an empty list", () => true), []);
    const start = new StartLink(link);
    assert.equal(await start.send("Map engineer"), undefined);
    assert.deepEqual(start.shown().told, { kind: "notLink" });
    const application = await start.send(FORM);
    assert.ok(application !== undefined);
    const waits = await rows("the site to check", (says) => says.join() === "needs");
    assert.equal(waits[0]?.application, application);
    assert.equal(chosenRows(waits, "needsYou", "orchard").length, 1);
    assert.equal(await start.send(FORM), undefined);
    assert.deepEqual(start.shown().told, { kind: "already", application });

    await openSettings(app.page, "phones");
    assert.equal(await keepsName(link, ` ${NEW_NAME} `), "saved");
    await shown(phoneRow(app.page, NEW_NAME));
    const view = link.view();
    assert.equal(view.state === "paired" ? view.phone : undefined, NEW_NAME);
  } finally {
    link.back();
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
