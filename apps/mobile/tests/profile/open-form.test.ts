// A form of My profile on the phone: saved, refused for a newer version, and removed, with nothing the
// person typed lost without a yes. The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { typing } from "../../src/profile/form-draft.ts";
import { OpenForm } from "../../src/profile/open-form.ts";
import { allowed } from "../jobs/cv-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { here, LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { answers, ENTRY, JOB, knows, openedForm, PROFILE, returns, STUDY } from "./profile-here.ts";

const OF = { kind: "entry", id: "2" } as const;
const SAVED = { stopped: [] };
const NEXT = { ...ENTRY, mark: "9".repeat(64) };
const types = (form: OpenForm, change: Record<string, string>) => {
  const { draft } = form.shown();
  assert.ok(draft !== undefined, "The form is open");
  form.write(typing(draft, change));
};

void test("a save sends the form with its mark once, and closes the form", LIMIT, () =>
  openedForm([OF, ENTRY], async ({ guest, form, done, shown }) => {
    types(form, { name: "Day map" });
    void form.save();
    void form.save();
    assert.equal(form.shown().sending, "save");
    assert.deepEqual(await answers(guest, ["saveEntry", 1], SAVED), {
      jobId: "1",
      entryId: "2",
      name: "Day map",
      text: "Drew it.",
      skills: ["Ink"],
      useInCvs: true,
      mark: ENTRY.mark,
    });
    const now = await shown(({ end }) => end !== undefined);
    assert.deepEqual(
      [now.end, now.draft, done],
      ["saved", undefined, [{ how: "saved", stopped: [] }]],
    );
    assert.equal(callsOf(guest, "saveEntry").length, 1);
  }),
);

void test("a form nobody changed closes, and one that cannot be saved sends nothing", LIMIT, () =>
  openedForm([OF, ENTRY], async ({ guest, form, done }) => {
    types(form, { name: " " });
    await form.save();
    assert.equal(form.shown().end, undefined);
    types(form, { name: ENTRY.name });
    await form.save();
    assert.deepEqual([form.shown().end, done], ["closed", []]);
    assert.equal(callsOf(guest, "saveEntry").length, 0);
  }),
);

void test("a save that keeps an entry out of CVs names those the person was told of", LIMIT, () =>
  openedForm([OF, ENTRY], async ({ guest, form }) => {
    types(form, { use: "" });
    void form.save([{ id: "7", name: "Maps" }]);
    const { input } = await callTo(guest, "saveEntry");
    assert.ok(
      JSON.stringify(input).includes(`"useInCvs":false,"losing":[{"id":"7","name":"Maps"}]`),
    );
  }),
);

void test(
  "a change on the computer is not saved over, and the person keeps theirs or takes the newer",
  LIMIT,
  () =>
    openedForm([OF, ENTRY], async ({ guest, form, shown }) => {
      types(form, { name: "Day map" });
      void form.save();
      await answers(guest, ["saveEntry", 1], "changedSince");
      await answers(guest, ["profileRow", 2], { ...NEXT, name: "Bus map", text: "New." });
      const now = await shown(({ sending }) => sending === undefined);
      assert.equal(now.told, "changedSince");
      assert.deepEqual([now.draft?.clashed, now.draft?.theirs], [true, { name: "Bus map" }]);
      assert.deepEqual([now.draft?.fields["name"], now.draft?.fields["text"]], ["Day map", "New."]);
      // A second save names the version the person sees now.
      void form.save();
      const { input } = await callTo(guest, "saveEntry", 2);
      assert.deepEqual(input, {
        jobId: "1",
        entryId: "2",
        name: "Day map",
        text: "New.",
        skills: ["Ink"],
        useInCvs: true,
        mark: NEXT.mark,
      });
    }),
);

void test(
  "the computer's version takes the place of what was typed at the person's word",
  LIMIT,
  () =>
    openedForm([OF, ENTRY], async ({ guest, form, shown }) => {
      types(form, { name: "Day map" });
      void form.save();
      form.takeTheirs();
      assert.equal(form.shown().draft?.fields["name"], "Day map");
      await answers(guest, ["saveEntry", 1], "changedSince");
      await answers(guest, ["profileRow", 2], { ...NEXT, name: "Bus map" });
      await shown(({ sending }) => sending === undefined);
      form.takeTheirs();
      const { draft, told } = form.shown();
      assert.deepEqual(
        [draft?.fields["name"], draft?.clashed, draft?.theirs, told],
        ["Bus map", false, {}, undefined],
      );
      assert.equal(draft?.base.mark, NEXT.mark);
    }),
);

void test("a save whose answer was lost is told from what the computer has", LIMIT, async () => {
  const ends = [
    ["saved", { ...NEXT, name: "Day map" }],
    ["notArrived", ENTRY],
    ["changedSince", { ...NEXT, name: "Bus map" }],
  ] as const;
  for (const [how, value] of ends)
    await openedForm([OF, ENTRY], async ({ at, guest, form, done, shown }) => {
      types(form, { name: "Day map" });
      void form.save();
      await callTo(guest, "saveEntry");
      const back = returns(at);
      await shown((now) => now.told === "lost" && now.old && now.sending === "save");
      await answers(await back, ["profileRow", 1], value);
      const now = await shown(({ sending }) => sending === undefined);
      assert.equal(now.end ?? now.told, how);
      assert.deepEqual(done, how === "saved" ? [{ how: "saved", stopped: undefined }] : []);
      assert.equal(now.draft === undefined, how === "saved");
    });
});

void test(
  "only the reply to an address change names the CV that switched to ApplyCalm’s PDF",
  LIMIT,
  async () => {
    const stopped = [{ id: "7", name: "Maps" }];
    for (const lost of [false, true])
      await openedForm([{ kind: "contact" }, PROFILE], async ({ at, guest, form, done, shown }) => {
        const place = "Port Merrow";
        types(form, { place });
        void form.save();
        if (lost) {
          await callTo(guest, "saveContact");
          assert.ok(PROFILE.contact);
          await answers(await returns(at), ["getProfile", 1], {
            ...PROFILE,
            contact: { ...PROFILE.contact, place },
            marks: { ...PROFILE.marks, contact: NEXT.mark },
          });
        } else await answers(guest, ["saveContact", 1], { stopped });
        await shown(({ end }) => end === "saved");
        assert.deepEqual(done, [{ how: "saved", stopped: lost ? undefined : stopped }]);
      });
  },
);

const MSC = { id: "9", what: "MSc", where: "Hill School", from: 2020 };
const WITH_MSC = { ...PROFILE, studies: [...PROFILE.studies, MSC] };
const { to: _to, ...UNENDED } = STUDY;
const mscRow = (from: number) => ({ ...UNENDED, ...MSC, from });

void test("a new row whose answer was lost is not added twice", LIMIT, () =>
  openedForm([{ kind: "study", id: null }, PROFILE], async ({ at, guest, form, done, shown }) => {
    types(form, { what: "MSc", where: "Hill School", from: "2020" });
    void form.save();
    const { input } = await callTo(guest, "saveStudy");
    assert.equal(JSON.stringify(input).includes("mark"), false);
    const back = await returns(at);
    await answers(back, ["getProfile", 1], WITH_MSC);
    assert.equal(await answers(back, ["profileRow", 1], mscRow(2020)), "9");
    await shown(({ end }) => end === "saved");
    // No CV shows a row that is new.
    assert.deepEqual(done, [{ how: "saved", stopped: [] }]);
    assert.equal(callsOf(back, "saveStudy").length, 0);
  }),
);

void test("a lost answer about the pay they look for leaves no CV in doubt", LIMIT, () =>
  openedForm([{ kind: "preferences" }, PROFILE], async ({ at, guest, form, done, shown }) => {
    const { preferences } = PROFILE;
    assert.ok(preferences?.salary);
    types(form, { salaryLow: "31000" });
    void form.save();
    await callTo(guest, "savePreferences");
    await answers(await returns(at), ["getProfile", 1], {
      ...PROFILE,
      preferences: { ...preferences, salary: { ...preferences.salary, low: 31_000 } },
      marks: { ...PROFILE.marks, preferences: NEXT.mark },
    });
    await shown(({ end }) => end === "saved");
    assert.deepEqual(done, [{ how: "saved", stopped: [] }]);
  }),
);

void test("another row of the same name does not pass for the one that was lost", LIMIT, () =>
  openedForm([{ kind: "study", id: null }, PROFILE], async ({ at, guest, form, done, shown }) => {
    types(form, { what: "MSc", where: "Hill School", from: "2015" });
    void form.save();
    await callTo(guest, "saveStudy");
    const back = await returns(at);
    await answers(back, ["getProfile", 1], WITH_MSC);
    await answers(back, ["profileRow", 1], mscRow(2020));
    const now = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now.told, now.draft?.fields["from"], done], ["sameName", "2015", []]);
    // It is sent again only at the person's own press.
    void form.save();
    await callTo(back, "saveStudy");
  }),
);

void test("a lost save waits while the row that may be it cannot be read", LIMIT, () =>
  openedForm([{ kind: "study", id: null }, PROFILE], async ({ at, guest, form, shown }) => {
    types(form, { what: "MSc", where: "Hill School", from: "2020" });
    void form.save();
    await callTo(guest, "saveStudy");
    const back = await returns(at);
    await answers(back, ["getProfile", 1], WITH_MSC);
    await refuse(back, await callTo(back, "profileRow"));
    assert.equal((await shown(({ trouble }) => trouble === "failed")).sending, "save");
    form.look();
    await answers(back, ["getProfile", 2], WITH_MSC);
    await answers(back, ["profileRow", 2], mscRow(2020));
    await shown(({ end }) => end === "saved");
  }),
);

void test(
  "a removal names the mark of all its question said, and one refused is not repeated",
  LIMIT,
  () =>
    openedForm([{ kind: "job", id: "1" }, JOB], async ({ guest, form, done, shown }) => {
      void form.remove();
      const sent = await answers(guest, ["removeFromProfile", 1], "changedSince");
      assert.deepEqual(sent, { id: "1", mark: JOB.removal.mark });
      const cvs = [...JOB.removal.cvs, { id: "8", name: "Teaching" }];
      const removal = { mark: "8".repeat(64), cvs };
      await answers(guest, ["profileRow", 2], { ...JOB, removal });
      const now = await shown(({ sending }) => sending === undefined);
      assert.deepEqual([now.told, now.draft?.base.removal?.cvs], ["notRemoved", cvs]);
      void form.remove();
      const again = await answers(guest, ["removeFromProfile", 2], SAVED);
      assert.deepEqual(again, { id: "1", mark: removal.mark });
      await shown(({ end }) => end === "removed");
      assert.deepEqual(done, [{ how: "removed", stopped: [] }]);
    }),
);

void test("a removal whose answer was lost is over once the row is gone", LIMIT, () =>
  openedForm([OF, ENTRY], async ({ at, guest, form, done, shown }) => {
    void form.remove();
    await callTo(guest, "removeFromProfile");
    await answers(await returns(at), ["profileRow", 1], null);
    await shown(({ end }) => end === "removed");
    assert.deepEqual(done, [{ how: "removed", stopped: undefined }]);
  }),
);

void test("what the person typed stays when its row was removed on the computer", LIMIT, () =>
  openedForm([OF, ENTRY], async ({ guest, form, done, shown }) => {
    types(form, { text: "Drew all of it." });
    void form.save();
    await answers(guest, ["saveEntry", 1], "gone");
    const now = await shown(({ end }) => end === "gone");
    assert.deepEqual([now.draft?.fields["text"], done], ["Drew all of it.", []]);
    // Nothing more can be sent about it.
    await form.save();
    await form.remove();
    assert.equal(callsOf(guest, "saveEntry").length, 1);
    assert.equal(callsOf(guest, "removeFromProfile").length, 0);
  }),
);

void test("a press the computer refused is told, and can be made again", LIMIT, () =>
  openedForm([OF, ENTRY], async ({ guest, form, shown }) => {
    types(form, { name: "Day map" });
    void form.save();
    await refuse(guest, await callTo(guest, "saveEntry"));
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "notTaken");
    void form.save();
    await answers(guest, ["saveEntry", 2], SAVED);
    await shown(({ end }) => end === "saved");
  }),
);

void test("the person hears why a form did not open, and can ask again", LIMIT, () =>
  here(async (at) => {
    const guest = await knows(at);
    const form = new OpenForm(OF, at.link, () => undefined);
    const close = form.listen(() => undefined);
    await refuse(guest, await callTo(guest, "profileRow"));
    await until(() => form.shown().trouble === "failed");
    form.look();
    await answers(guest, ["profileRow", 2], ENTRY);
    await until(() => form.shown().draft !== undefined);
    assert.equal(form.shown().trouble, undefined);
    close();
  }),
);

void test("a computer from before the profile on a phone says so", LIMIT, () =>
  here(async (at) => {
    await allowed(at, FIRST_CALLS);
    const form = new OpenForm(OF, at.link, () => undefined);
    form.listen(() => undefined);
    await until(() => form.shown().trouble === "updateComputer");
  }),
);

void test(
  "what was typed for a row that is gone opens as a new one at the person's word",
  LIMIT,
  () =>
    openedForm([{ kind: "job", id: "1" }, JOB], async ({ guest, form, shown }) => {
      types(form, { role: "Lead" });
      void form.save();
      await answers(guest, ["saveJob", 1], "gone");
      const gone = await shown(({ end }) => end === "gone");
      assert.deepEqual(gone.anew, { kind: "job", id: null });
      form.startAnew();
      // The person types on while the computer is asked.
      types(form, { company: "Hill Club" });
      await answers(guest, ["getProfile", 1], { ...PROFILE, jobs: [] });
      const now = await shown(({ old }) => !old);
      assert.deepEqual([now.end, now.draft?.fields["role"]], [undefined, "Lead"]);
      void form.save();
      const { input } = await callTo(guest, "saveJob", 2);
      assert.deepEqual(input, {
        jobId: null,
        company: "Hill Club",
        role: "Lead",
        from: "2021",
        to: null,
      });
    }),
);

void test(
  "an entry whose job is gone too keeps what was typed and can't be added again",
  LIMIT,
  () =>
    openedForm([OF, ENTRY], async ({ guest, form, shown }) => {
      types(form, { name: "Day map" });
      void form.save();
      await answers(guest, ["saveEntry", 1], "gone");
      assert.deepEqual((await shown(({ end }) => end === "gone")).anew, {
        kind: "entry",
        id: null,
        job: "1",
      });
      form.startAnew();
      await answers(guest, ["getProfile", 1], { ...PROFILE, jobs: [] });
      const now = await shown(({ end }) => end === "gone");
      assert.deepEqual([now.anew, now.draft?.fields["name"]], [undefined, "Day map"]);
    }),
);

void test(
  "a save that did not arrive leaves the form with the CVs that show the entry now",
  LIMIT,
  () =>
    openedForm([OF, ENTRY], async ({ at, guest, form, shown }) => {
      types(form, { name: "Day map" });
      void form.save();
      await callTo(guest, "saveEntry");
      const cvs = [{ id: "8", name: "Teaching" }];
      const removal = { mark: "7".repeat(64), cvs };
      await answers(await returns(at), ["profileRow", 1], { ...ENTRY, removal });
      const now = await shown(({ sending }) => sending === undefined);
      assert.deepEqual([now.told, now.draft?.base.removal?.cvs], ["notArrived", cvs]);
      assert.equal(now.draft?.fields["name"], "Day map");
    }),
);
