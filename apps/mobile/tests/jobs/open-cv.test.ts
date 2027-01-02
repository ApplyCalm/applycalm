// One CV of the person's on the phone: read, changed, and never saved over a change on the computer
// that the phone has not shown. The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { typing } from "../../src/jobs/cv-draft.ts";
import { CvDesk } from "../../src/jobs/cv-desk.ts";
import type { OpenCv } from "../../src/jobs/open-cv.ts";
import { here, LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { allowed, answers, comesBack, FILE, MAPS, openedCv } from "./cv-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";

const NEXT = { ...MAPS, mark: "b".repeat(64) };
const types = (cv: OpenCv, title: string) => {
  cv.edit();
  const { draft } = cv.shown();
  assert.ok(draft !== undefined);
  cv.write(typing(draft, { title }));
};

void test("a save sends the form and its mark, and then shows the CV as it is now", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    types(cv, "Teacher");
    void cv.save();
    assert.equal(cv.shown().sending, "save");
    // A second press while the first is under way sends nothing.
    void cv.save();
    const { choices: _choices, usedBy: _used, ...form } = MAPS;
    assert.deepEqual(await answers(guest, ["saveCv", 1], "done"), { ...form, title: "Teacher" });
    await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Teacher" });
    const now = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now.told, now.draft, now.cv?.title], ["saved", undefined, "Teacher"]);
    assert.equal(callsOf(guest, "saveCv").length, 1);
  }),
);

void test(
  "a save that sends ApplyCalm's PDF in place of the person's own file says so",
  LIMIT,
  () =>
    openedCv(async ({ guest, cv, shown }) => {
      cv.look();
      await answers(guest, ["cvToEdit", 2], { ...MAPS, file: FILE });
      await shown((now) => now.cv?.file?.goes === true);
      types(cv, "Teacher");
      void cv.save();
      await answers(guest, ["saveCv", 1], "done");
      const file = { ...FILE, goes: false };
      await answers(guest, ["cvToEdit", 3], { ...NEXT, title: "Teacher", file });
      assert.equal((await shown(({ sending }) => sending === undefined)).told, "savedMade");
    }),
);

void test(
  "a CV just made from a file says that it was saved, until the person has read it",
  LIMIT,
  () =>
    openedCv(async ({ guest, cv, shown }) => {
      cv.made();
      cv.look();
      await answers(guest, ["cvToEdit", 2], NEXT);
      assert.equal((await shown((now) => now.cv?.mark === NEXT.mark)).told, "made");
      cv.heard();
      assert.equal(cv.shown().told, undefined);
    }),
);

void test("a CV that changed on the computer is not saved over, and the typing stays", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    types(cv, "Teacher");
    void cv.save();
    await answers(guest, ["saveCv", 1], "changedSince");
    await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Map maker", summary: "New." });
    const now = await shown(({ sending }) => sending === undefined);
    assert.equal(now.told, "changedSince");
    assert.deepEqual([now.draft?.form.title, now.draft?.form.summary], ["Teacher", "New."]);
    assert.deepEqual(now.draft?.theirs, { title: "Map maker" });
    void cv.save();
    const again = (await callTo(guest, "saveCv", 2)).input;
    assert.deepEqual(again, {
      id: "4",
      name: "Maps",
      language: "en",
      title: "Teacher",
      summary: "New.",
      entries: ["1"],
      skillOrder: [],
      template: "modern",
      mark: NEXT.mark,
    });
  }),
);

void test("the computer's CV takes the place of what was typed at the person's word", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    types(cv, "Teacher");
    void cv.save();
    // While the save is on its way nothing takes its place.
    cv.takeTheirs();
    assert.equal(cv.shown().draft?.form.title, "Teacher");
    await answers(guest, ["saveCv", 1], "changedSince");
    await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Map maker" });
    const now = await shown(({ sending }) => sending === undefined);
    assert.equal(now.draft?.clashed, true);
    cv.takeTheirs();
    const { draft, told } = cv.shown();
    assert.deepEqual(
      [draft?.form.title, draft?.theirs, draft?.clashed, told],
      ["Map maker", {}, false, undefined],
    );
    assert.equal(draft?.base.mark, NEXT.mark);
  }),
);

void test("a form takes what the person changed in My profile, and keeps their typing", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    types(cv, "Teacher");
    cv.renew();
    const choices = [...MAPS.choices, { id: "3", name: "Guide", org: "Hill Club", skills: [] }];
    await answers(guest, ["cvToEdit", 2], { ...NEXT, choices });
    const now = await shown(({ draft }) => draft?.base.mark === NEXT.mark);
    assert.deepEqual([now.draft?.form.title, now.draft?.base.choices], ["Teacher", choices]);
    // Nothing was refused, so there is nothing to choose between.
    assert.deepEqual([now.draft?.clashed, now.told], [false, undefined]);
  }),
);

void test(
  "a part changed here and on the computer is told as the person comes back from My profile",
  LIMIT,
  () =>
    openedCv(async ({ guest, cv, shown }) => {
      types(cv, "Teacher");
      cv.renew();
      await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Map maker" });
      const { draft } = await shown((now) => now.draft?.base.mark === NEXT.mark);
      assert.deepEqual([draft?.theirs, draft?.clashed], [{ title: "Map maker" }, true]);
      assert.equal(draft?.form.title, "Teacher");
    }),
);

void test("the same CV opened again over its unsaved form leaves what was typed there", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    types(cv, "Teacher");
    // My profile, opened from the form, leads to the CV's page, whose Edit opens the form again.
    cv.look();
    await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Map maker" });
    await shown((now) => now.cv?.mark === NEXT.mark);
    cv.edit();
    const { draft } = cv.shown();
    assert.deepEqual([draft?.form.title, draft?.base.mark], ["Teacher", MAPS.mark]);
    // One nobody changed opens on the CV as it is now.
    cv.drop();
    cv.edit();
    cv.edit();
    assert.equal(cv.shown().draft?.form.title, "Map maker");
  }),
);

void test("a form dropped before the CV came again takes nothing into the next one", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    types(cv, "Teacher");
    cv.renew();
    cv.drop();
    types(cv, "Driver");
    await answers(guest, ["cvToEdit", 2], { ...NEXT, title: "Map maker" });
    const { draft } = await shown((now) => now.cv?.mark === NEXT.mark);
    assert.deepEqual([draft?.base.mark, draft?.theirs], [MAPS.mark, {}]);
  }),
);

void test(
  "what the person typed stays when the CV was removed on the computer",
  LIMIT,
  async () => {
    const ends = [(cv: OpenCv) => cv.renew(), (cv: OpenCv) => void cv.save()];
    for (const [at, press] of ends.entries())
      await openedCv(async ({ guest, cv, shown }) => {
        types(cv, "Teacher");
        press(cv);
        if (at === 1) await answers(guest, ["saveCv", 1], "gone");
        await answers(guest, ["cvToEdit", 2], null);
        const now = await shown(({ end }) => end === "gone");
        assert.deepEqual([now.draft?.form.title, now.sending], ["Teacher", undefined]);
        // Nothing more can be sent about it.
        await cv.save();
        await cv.remove();
        assert.equal(callsOf(guest, "saveCv").length, at);
        assert.equal(callsOf(guest, "removeCv").length, 0);
        cv.drop();
        assert.equal(cv.shown().draft, undefined);
      });
  },
);

void test(
  "a CV read again under an open form leaves the form and its mark as they were",
  LIMIT,
  () =>
    openedCv(async ({ at, cv, shown }) => {
      types(cv, "Teacher");
      const guest = await comesBack(at);
      await answers(guest, ["cvToEdit", 1], { ...NEXT, title: "Map maker" });
      await shown((now) => now.cv?.mark === NEXT.mark);
      void cv.save();
      const { input } = await callTo(guest, "saveCv");
      const { choices: _choices, usedBy: _used, ...form } = MAPS;
      assert.deepEqual(input, { ...form, title: "Teacher" });
    }),
);

void test(
  "a save whose answer was lost is told from the CV once it is read again",
  LIMIT,
  async () => {
    const ends = [
      ["saved", { ...NEXT, title: "Teacher" }],
      ["notArrived", MAPS],
      ["changedSince", { ...NEXT, title: "Map maker" }],
    ] as const;
    for (const [told, now] of ends)
      await openedCv(async ({ at, guest, cv, shown }) => {
        types(cv, "Teacher ");
        void cv.save();
        await callTo(guest, "saveCv");
        const back = comesBack(at);
        await shown((one) => one.told === "lost" && one.old && one.sending === "save");
        await answers(await back, ["cvToEdit", 1], now);
        const end = await shown(({ sending }) => sending === undefined);
        assert.equal(end.told, told);
        assert.equal(end.draft === undefined, told === "saved");
      });
  },
);

void test("the file employers get is chosen by the mark of the CV on show", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void cv.send(false);
    assert.deepEqual(await answers(guest, ["chooseCvSent", 1], "done"), {
      id: "4",
      own: false,
      mark: MAPS.mark,
    });
    await answers(guest, ["cvToEdit", 2], { ...NEXT, file: { ...FILE, goes: false } });
    const now = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now.told, now.cv?.file?.goes], [undefined, false]);
    void cv.send(true);
    await answers(guest, ["chooseCvSent", 2], "changedSince");
    await answers(guest, ["cvToEdit", 3], MAPS);
    await shown(({ told }) => told === "changedSince");
  }),
);

void test("a CV the person removes is gone, and one they did not remove stays", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void cv.remove();
    await refuse(guest, await callTo(guest, "removeCv"));
    await answers(guest, ["cvToEdit", 2], MAPS);
    assert.equal((await shown(({ sending }) => sending === undefined)).told, "notTaken");
    types(cv, "Teacher");
    void cv.remove();
    assert.deepEqual(await answers(guest, ["removeCv", 2], "done"), { id: "4", mark: MAPS.mark });
    await answers(guest, ["cvToEdit", 3], null);
    const now = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([now.end, now.cv, now.draft], ["removed", undefined, undefined]);
  }),
);

void test(
  "a removal the computer refused tells of the CV and the file that are there now",
  LIMIT,
  () =>
    openedCv(async ({ guest, cv, shown }) => {
      cv.edit();
      void cv.remove();
      await answers(guest, ["removeCv", 1], "changedSince");
      const file = { ...FILE, name: "Rana 2026.pdf" };
      await answers(guest, ["cvToEdit", 2], { ...NEXT, file });
      const now = await shown(({ sending }) => sending === undefined);
      assert.deepEqual([now.told, now.draft?.base.file?.name], ["notRemoved", "Rana 2026.pdf"]);
      void cv.remove();
      assert.deepEqual((await callTo(guest, "removeCv", 2)).input, { id: "4", mark: NEXT.mark });
    }),
);

void test("a press whose end nobody knows waits until the CV can be read again", LIMIT, () =>
  openedCv(async ({ at, guest, cv, shown }) => {
    types(cv, "Teacher");
    void cv.save();
    await callTo(guest, "saveCv");
    const back = await comesBack(at);
    await refuse(back, await callTo(back, "cvToEdit"));
    const waits = await shown(({ trouble }) => trouble === "failed");
    assert.deepEqual([waits.sending, waits.told], ["save", "lost"]);
    assert.equal(waits.draft?.form.title, "Teacher");
    cv.look();
    await answers(back, ["cvToEdit", 2], { ...NEXT, title: "Teacher" });
    const end = await shown(({ sending }) => sending === undefined);
    assert.deepEqual([end.told, end.draft, end.trouble], ["saved", undefined, undefined]);
  }),
);

void test(
  "a refusal is told once the CV can be read, and the form then names the newer one",
  LIMIT,
  () =>
    openedCv(async ({ guest, cv, shown }) => {
      types(cv, "Teacher");
      void cv.save();
      await answers(guest, ["saveCv", 1], "changedSince");
      await refuse(guest, await callTo(guest, "cvToEdit", 2));
      await shown(({ trouble }) => trouble === "failed");
      cv.look();
      await answers(guest, ["cvToEdit", 3], { ...NEXT, title: "Map maker" });
      const end = await shown(({ sending }) => sending === undefined);
      assert.equal(end.told, "changedSince");
      assert.equal(end.draft?.base.mark, NEXT.mark);
    }),
);

void test(
  "a removal that worked closes the form also when the CV cannot be read after it",
  LIMIT,
  async () => {
    for (const [answer, end] of [
      ["done", "removed"],
      ["gone", "gone"],
    ] as const)
      await openedCv(async ({ guest, cv, shown }) => {
        types(cv, "Teacher");
        void cv.remove();
        await answers(guest, ["removeCv", 1], answer);
        await refuse(guest, await callTo(guest, "cvToEdit", 2));
        const now = await shown(({ sending }) => sending === undefined);
        assert.deepEqual([now.end, now.draft, now.cv], [end, undefined, undefined]);
      });
  },
);

void test("a CV removed on the computer meanwhile says so", LIMIT, () =>
  openedCv(async ({ guest, cv, shown }) => {
    void cv.send(false);
    await answers(guest, ["chooseCvSent", 1], "gone");
    await answers(guest, ["cvToEdit", 2], null);
    assert.equal((await shown(({ sending }) => sending === undefined)).end, "gone");
  }),
);

void test("a form nobody changed sends nothing, and one the person drops is gone", LIMIT, () =>
  openedCv(async ({ guest, cv }) => {
    cv.edit();
    void cv.save();
    assert.equal(cv.shown().draft, undefined);
    types(cv, "Teacher");
    cv.drop();
    assert.equal(cv.shown().draft, undefined);
    assert.equal(callsOf(guest, "saveCv").length, 0);
  }),
);

void test("the person hears why a CV did not open, and can ask again", LIMIT, () =>
  here(async (at) => {
    const guest = await allowed(at);
    const cv = new CvDesk(at.link).cv("4");
    cv.listen(() => undefined);
    await refuse(guest, await callTo(guest, "cvToEdit"));
    await until(() => cv.shown().trouble === "failed");
    cv.look();
    await answers(guest, ["cvToEdit", 2], MAPS);
    await until(() => cv.shown().cv?.name === "Maps");
    assert.equal(cv.shown().trouble, undefined);
  }),
);

void test("a computer from before the CVs on a phone says so", LIMIT, () =>
  here(async (at) => {
    await allowed(at, FIRST_CALLS);
    const cv = new CvDesk(at.link).cv("4");
    cv.listen(() => undefined);
    await until(() => cv.shown().trouble === "updateComputer");
  }),
);
