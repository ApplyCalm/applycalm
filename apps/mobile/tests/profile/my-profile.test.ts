// The person's profile on the phone, asked for as they come to it. The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { MyProfile } from "../../src/profile/my-profile.ts";
import { allowed } from "../jobs/cv-here.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";
import { here, LIMIT } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { answers, knows, PROFILE, returns } from "./profile-here.ts";

const nameIn = (profile: MyProfile) => profile.shown().profile?.contact?.name;
const { contact: _known, ...NOBODY } = PROFILE;
const named = (name: string) => ({
  ...NOBODY,
  contact: { name, links: [], rightToWork: [], languages: [] },
});

void test("the profile is read as the person comes to it, and again each time they do", LIMIT, () =>
  here(async (at) => {
    const guest = await knows(at);
    const profile = new MyProfile(at.link);
    assert.equal(callsOf(guest, "getProfile").length, 0);
    profile.watched(true);
    assert.equal(profile.shown().looking, true);
    assert.equal(await answers(guest, ["getProfile", 1], named("Rana")), undefined);
    await until(() => nameIn(profile) === "Rana");
    await until(() => !profile.shown().looking);
    profile.watched(false);
    profile.watched(true);
    await answers(guest, ["getProfile", 2], named("Mina"));
    await until(() => nameIn(profile) === "Mina");
  }),
);

void test("what a form did is said as the person comes back from it, until they go on", LIMIT, () =>
  here(async (at) => {
    const guest = await knows(at);
    const profile = new MyProfile(at.link);
    profile.watched(true);
    await answers(guest, ["getProfile", 1], PROFILE);
    await until(() => profile.shown().profile);
    profile.watched(false);
    profile.tells({ how: "saved", stopped: [] });
    profile.watched(true);
    assert.equal(profile.shown().told?.how, "saved");
    profile.watched(false);
    assert.equal(profile.shown().told, undefined);
    // One that leads to CVs stays while the person looks at them one after another.
    profile.tells({ how: "saved", stopped: [{ id: "7", name: "Maps" }] });
    profile.watched(true);
    profile.watched(false);
    assert.equal(profile.shown().told?.stopped?.length, 1);
    profile.heard();
    assert.equal(profile.shown().told, undefined);
    // So does one that could not name them, as nothing else says that they need a look.
    profile.tells({ how: "saved", stopped: undefined });
    profile.watched(true);
    profile.watched(false);
    assert.equal(profile.shown().told?.how, "saved");
  }),
);

void test("a look that brought nothing says so over the profile from before", LIMIT, () =>
  here(async (at) => {
    const guest = await knows(at);
    const profile = new MyProfile(at.link);
    profile.watched(true);
    await answers(guest, ["getProfile", 1], PROFILE);
    await until(() => profile.shown().profile);
    const back = await returns(at);
    await refuse(back, await callTo(back, "getProfile"));
    await until(() => profile.shown().trouble === "failed");
    assert.equal(nameIn(profile), "Rana Example");
    profile.again();
    await answers(back, ["getProfile", 2], named("Mina"));
    await until(() => nameIn(profile) === "Mina");
    assert.equal(profile.shown().trouble, undefined);
  }),
);

void test("nothing of the profile stays once the phone forgets its computer", LIMIT, () =>
  here(async (at) => {
    const guest = await knows(at);
    const profile = new MyProfile(at.link);
    profile.watched(true);
    await answers(guest, ["getProfile", 1], PROFILE);
    await until(() => profile.shown().profile);
    await at.link.forget();
    await until(() => profile.shown().profile === undefined);
  }),
);

void test("a computer from before the profile on a phone says so", LIMIT, () =>
  here(async (at) => {
    await allowed(at, FIRST_CALLS);
    const profile = new MyProfile(at.link);
    profile.watched(true);
    await until(() => profile.shown().trouble === "updateComputer");
  }),
);
