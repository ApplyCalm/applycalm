// The phone app's own code for the person's profile against the whole app (ARCHITECTURE §8): the
// profile as it lists it, a fact changed there that the computer's open page then shows, a new entry,
// a change on both that is not saved over, and a removal with the CVs that lose it. The AI is the
// scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-profile
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneProfile } from "@applycalm/core/phone-link/profile";
import type { Page } from "playwright-core";
import NAMES from "../../../mobile/src/currency-names.json" with { type: "json" };
import type { PhoneLink } from "../../../mobile/src/link/phone-link.ts";
import { typing } from "../../../mobile/src/profile/form-draft.ts";
import type { Fields, FormOf } from "../../../mobile/src/profile/forms.ts";
import { MyProfile } from "../../../mobile/src/profile/my-profile.ts";
import type { FormShown } from "../../../mobile/src/profile/open-form.ts";
import { ProfileDesk } from "../../../mobile/src/profile/profile-desk.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { importTurn } from "./fit-steps.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();

/** The profile on the phone, and its forms as the person opens them. */
function profileOn(link: PhoneLink) {
  const profile = new MyProfile(link);
  const desk = new ProfileDesk(link, profile.tells);
  profile.watched(true);
  const opens = async (of: FormOf) => {
    const form = desk.form(of);
    form.listen(() => undefined);
    const settled = (what: string, fits: (now: FormShown) => boolean) =>
      until(what, () => {
        const now = form.shown();
        return !now.old && now.sending === undefined && fits(now) ? now : undefined;
      });
    const types = (change: Fields) => {
      const { draft } = form.shown();
      assert.ok(draft !== undefined, "The form is open");
      form.write(typing(draft, change));
    };
    await settled("the form", ({ draft }) => draft !== undefined);
    return { form, settled, types };
  };
  return { profile, opens };
}

const there = (page: Page) => page.evaluate(() => window.applycalm.getProfile());

/** The names the phone has for the currencies are those of the app's own page. */
async function namesFit(page: Page): Promise<void> {
  for (const language of ["en", "ar"] as const) {
    const names = await page.evaluate(
      ([code, of]) => {
        const all = new Intl.DisplayNames(code, { type: "currency" });
        return of.map((one) => all.of(one));
      },
      [language, Object.keys(NAMES[language])] as const,
    );
    assert.deepEqual(names, Object.values(NAMES[language]));
  }
}

/** Changes `job` on both, takes the computer's version, and removes the job with its entries. */
async function clashes(
  page: Page,
  opens: ReturnType<typeof profileOn>["opens"],
  job: PhoneProfile["jobs"][number],
): Promise<void> {
  const edit = await opens({ kind: "job", id: job.id });
  const { id: jobId, company } = job;
  const input = { jobId, company, role: "Role from there", from: "2020", to: null };
  await page.evaluate((next) => window.applycalm.saveJob(next), input);
  edit.types({ role: "Role from the phone" });
  await edit.form.save();
  const refused = await edit.settled("the refusal", ({ told }) => told === "changedSince");
  assert.deepEqual(refused.draft?.theirs, { role: "Role from there" });
  assert.equal(refused.draft?.fields["role"], "Role from the phone");
  const roleThere = async () => (await there(page)).jobs.find(({ id }) => id === job.id)?.role;
  assert.equal(await roleThere(), "Role from there");
  edit.form.takeTheirs();
  assert.equal(edit.form.shown().draft?.fields["role"], "Role from there");

  const goes = edit.form.shown().draft?.base.removal;
  assert.ok(goes !== undefined, "The question names what goes");
  assert.ok(goes.entries.some(({ name }) => name === "Bus map"));
  assert.ok(goes.cvs.length > 0, "A CV shows the job");
  await edit.form.remove();
  await edit.settled("the removal", ({ end }) => end === "removed");
  const after = await there(page);
  assert.equal(
    after.jobs.some(({ id }) => id === job.id),
    false,
  );
  assert.equal(
    after.cvs.some(({ rows }) => rows.includes(job.id)),
    false,
  );
}

void test(
  "the profile changed on the phone is changed on the computer, and a change there is not saved over",
  LIMIT,
  async () => {
    const { app, phone, invite } = await withPhone("phone-profile", "en", [importTurn("en")]);
    phone.leave();
    const { link } = await startPhone(phone.own, invite);
    try {
      const { page } = app;
      await namesFit(page);
      await until("the connection", () => link.isOpen() || undefined);
      const { profile, opens } = profileOn(link);
      const listed = await until("the profile", () => profile.shown().profile);
      const own = await there(page);
      assert.deepEqual(listed.contact, own.contact);
      assert.deepEqual(
        listed.jobs.map(({ id, role }) => [id, role]),
        own.jobs.map(({ id, role }) => [id, role]),
      );
      const [job] = listed.jobs;
      assert.ok(job !== undefined, "The import saved a job");

      await page.goto("applycalm://app/index.html#profile");
      const contact = await opens({ kind: "contact" });
      contact.types({ place: "Port Merrow", links: "example.org/rana" });
      await contact.form.save();
      await contact.settled("the save", ({ end }) => end === "saved");
      assert.equal(profile.shown().told, "saved");
      // My profile was open all along. It reads again as its window comes back to the front.
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(page.getByText("Port Merrow", { exact: true }));

      const entry = await opens({ kind: "entry", id: null, job: job.id });
      entry.types({ name: "Bus map", text: "Drew it.", skills: "Ink" });
      await entry.form.save();
      await entry.settled("the new entry", ({ end }) => end === "saved");
      const added = (await there(page)).jobs.find(({ id }) => id === job.id)?.entries.at(-1);
      assert.deepEqual([added?.name, added?.text, added?.skills], ["Bus map", "Drew it.", ["Ink"]]);

      await clashes(page, opens, job);
      await until("the shorter profile", () =>
        profile.shown().profile?.jobs.every(({ id }) => id !== job.id),
      );
    } finally {
      link.back();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
