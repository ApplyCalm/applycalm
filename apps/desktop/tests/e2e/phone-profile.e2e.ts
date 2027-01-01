// The phone app's own code for the person's profile against the whole app (ARCHITECTURE §8): the
// profile as it lists it, a fact changed there that the computer's open page then shows, a new entry,
// a change on both that is not saved over, a form left open on the computer, and a removal with the CVs
// that lose it. The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-profile
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { PhoneProfile } from "@applycalm/core/phone-link/profile";
import type { Page } from "playwright-core";
import NAMES from "../../../mobile/src/currency-names.json" with { type: "json" };
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { typing } from "../../../mobile/src/profile/form-draft.ts";
import type { Fields, FormOf } from "../../../mobile/src/profile/forms.ts";
import { MyProfile } from "../../../mobile/src/profile/my-profile.ts";
import type { FormShown } from "../../../mobile/src/profile/open-form.ts";
import { ProfileDesk } from "../../../mobile/src/profile/profile-desk.ts";
import { LIMIT, shown, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";
import { attachmentShot, importTurn } from "./fit-steps.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/phone-profile");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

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
/** The CVs whose own file goes to employers. */
const sending = (page: Page) =>
  page.evaluate(async () =>
    (await window.applycalm.listCvs()).flatMap(({ name, original }) =>
      original?.goes === true ? [name] : [],
    ),
  );

/** A form left open on the computer while the phone changes what it is about: nothing goes over the
 * phone's change, and the person takes that or saves over it. */
async function leftOpen(page: Page, opens: ReturnType<typeof profileOn>["opens"]): Promise<void> {
  const say = messagesOf("en");
  const place = page.getByLabel(say("profile.place"), { exact: true });
  const notice = page.getByLabel(say("profile.notice"), { exact: true });
  const save = page.getByRole("button", { name: say("contact.save") });
  const clash = page.locator("[data-part=profile-clash]");
  const moves = async (to: string) => {
    const contact = await opens({ kind: "contact" });
    contact.types({ place: to });
    await contact.form.save();
    await contact.settled("the move", ({ end }) => end === "saved");
  };
  await page.goto("applycalm://app/index.html#profile/contact");
  await shown(place);
  await notice.fill("Two months");
  await moves("Hill End");
  await save.click();
  await shown(clash.getByText("Hill End", { exact: true }));
  assert.equal(await notice.inputValue(), "Two months");
  assert.equal((await there(page)).contact?.notice, undefined);
  // Enter in a field is the form's usual Save, which never chooses between the two. The card takes the
  // focus anew once that save was refused.
  await notice.press("Enter");
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute("data-part") === "profile-clash");
  await until("the second refusal", async () => (await focused()) || undefined);
  const { contact: kept } = await there(page);
  assert.deepEqual([kept?.place, kept?.notice], ["Hill End", undefined]);
  await attachmentShot(page, join(shots, "en-left-open.png"));
  const takes = async (to: string) => {
    await clash.getByRole("button", { name: say("profile.clash.take") }).click();
    await until("the newer version", async () => (await place.inputValue()) === to || undefined);
    assert.equal(await notice.inputValue(), "");
  };
  await takes("Hill End");
  // The phone changes it again and again, and the person takes each one after a single refusal.
  for (const to of ["Port Merrow", "Quay Street"]) {
    await notice.fill("Three months");
    await moves(to);
    await save.click();
    await shown(clash.getByText(to, { exact: true }));
    await takes(to);
  }
  await notice.fill("Three months");
  await moves("Old Town");
  await save.click();
  await shown(clash.getByText("Old Town", { exact: true }));
  await clash.getByRole("button", { name: say("cvs.clash.over") }).click();
  await shown(page.getByText("Three months", { exact: true }));
  assert.equal((await there(page)).contact?.place, "Quay Street");
  await setUpAgain(page, async () => {
    const wishes = await opens({ kind: "preferences" });
    wishes.types({ roles: "Night cartographer" });
    await wishes.form.save();
    await wishes.settled("the wish", ({ end }) => end === "saved");
    await moves("Stone Bridge");
  });
}

/** The set-up opened again asks for the same facts, and saves nothing over the phone's change either. */
async function setUpAgain(page: Page, moves: () => Promise<void>): Promise<void> {
  const say = messagesOf("en");
  const place = page.getByLabel(say("profile.place"), { exact: true });
  const notice = page.getByLabel(say("profile.notice"), { exact: true });
  const finish = page.getByRole("button", { name: say("setup.preferences.finish") });
  await page.goto("applycalm://app/index.html#setup/preferences");
  await shown(finish);
  await notice.fill("Four months");
  await moves();
  await finish.click();
  const clash = page.locator("[data-part=profile-clash]");
  await shown(clash.getByText("Stone Bridge", { exact: true }));
  await shown(clash.getByText("Night cartographer", { exact: true }));
  assert.equal((await there(page)).contact?.place, "Stone Bridge");
  assert.equal(await notice.inputValue(), "Four months");
  await attachmentShot(page, join(shots, "en-set-up.png"));
  await clash.getByRole("button", { name: say("profile.clash.take") }).click();
  await until(
    "the newer place",
    async () => (await place.inputValue()) === "Stone Bridge" || undefined,
  );
  await notice.fill("Four months");
  await finish.click();
  await until(
    "the save",
    async () => (await there(page)).contact?.notice === "Four months" || undefined,
  );
  assert.equal((await there(page)).contact?.place, "Stone Bridge");
}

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
  await page.evaluate(async (next) => {
    const mark = (await window.applycalm.getProfile()).marks.rows[next.jobId]?.row ?? "";
    await window.applycalm.saveJob({ ...next, mark });
  }, input);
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
      // The import keeps each CV's file, which lacks the new address.
      const { how, stopped = [] } = profile.shown().told ?? {};
      assert.deepEqual([how, stopped.map(({ name }) => name)], ["saved", ["Maps", "Support"]]);
      assert.deepEqual(await sending(page), []);
      // My profile was open all along. It reads again as its window comes back to the front.
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(page.getByText("Port Merrow", { exact: true }));

      await leftOpen(page, opens);
      const entry = await opens({ kind: "entry", id: null, job: job.id });
      entry.types({ name: "Bus map", text: "Drew it.", skills: "Ink" });
      await entry.form.save();
      await entry.settled("the new entry", ({ end }) => end === "saved");
      const added = (await there(page)).jobs.find(({ id }) => id === job.id)?.entries.at(-1);
      assert.deepEqual([added?.name, added?.text, added?.skills], ["Bus map", "Drew it.", ["Ink"]]);

      await clashes(page, opens, job);
      await until(
        "the shorter profile",
        () => profile.shown().profile?.jobs.every(({ id }) => id !== job.id) || undefined,
      );
    } finally {
      link.back();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
