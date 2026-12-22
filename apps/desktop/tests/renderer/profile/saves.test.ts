import assert from "node:assert/strict";
import { test } from "node:test";
import { formShowing, profileSaves } from "../../../src/renderer/profile/saves.ts";
import type { ApplyCalmBridge } from "../../../src/shared/bridge.ts";

// Made-up data only (AGENTS.md, rule 8).
const CONTACT = {
  name: "Rana Example",
  headline: "",
  email: "",
  phone: "",
  place: "",
  notice: "",
  links: [],
  rightToWork: [],
  languages: [],
};
const PROFILE = { jobs: [], others: [], studies: [], certifications: [], skills: [], cvs: [] };

type Saving =
  | "saveContact"
  | "savePreferences"
  | "saveJob"
  | "saveEntry"
  | "saveJobWork"
  | "saveStudy"
  | "saveCertification";

function bridge(): Pick<ApplyCalmBridge, Saving | "removeFromProfile"> {
  return {
    saveContact: () => Promise.resolve(PROFILE),
    savePreferences: () => Promise.resolve(PROFILE),
    saveJob: () => Promise.resolve("7"),
    saveEntry: () => Promise.resolve(PROFILE),
    saveJobWork: () => Promise.resolve(PROFILE),
    saveStudy: () => Promise.resolve(PROFILE),
    saveCertification: () => Promise.resolve(PROFILE),
    removeFromProfile: () => Promise.resolve(PROFILE),
  };
}

void test("after a save on the screen still open, the page goes back to My profile", async () => {
  const visits: string[] = [];
  const saves = profileSaves(
    bridge(),
    () => true,
    (address) => visits.push(address),
  );
  await saves.contact?.(CONTACT);
  await saves.preferences?.({ roles: [], places: [], remote: true });
  await saves.work?.({ jobId: "4", text: "Answered the tickets.", skills: [] });
  assert.deepEqual(visits, ["#profile", "#profile", "#profile"]);
});

void test("a save that ends after the person left the screen takes them nowhere", async () => {
  const visits: string[] = [];
  const saves = profileSaves(
    bridge(),
    () => false,
    (address) => visits.push(address),
  );
  await saves.contact?.(CONTACT);
  const job = { company: "Orchard Lane", role: "Support engineer", from: "2021", to: null };
  await saves.job?.({ jobId: null, ...job });
  assert.deepEqual(visits, []);
});

void test("after a removal the page goes back to My profile, which no longer shows the row", async () => {
  const visits: string[] = [];
  const removed: string[] = [];
  const saves = profileSaves(
    {
      ...bridge(),
      removeFromProfile: (id) => {
        removed.push(id);
        return Promise.resolve(PROFILE);
      },
    },
    () => true,
    (address) => visits.push(address),
  );
  await saves.remove?.("4");
  assert.deepEqual({ removed, visits }, { removed: ["4"], visits: ["#profile"] });
});

void test("a save that ends after the person left and reopened the same form takes them nowhere", async () => {
  const form = formShowing("profile/contact", () => "#profile/contact");
  const visits: string[] = [];
  const saves = profileSaves(bridge(), form.open, (address) => visits.push(address));
  const leave = form.shown();
  assert.equal(form.open(), true);
  // Leaving draws another screen. Coming back to the same address draws a new one.
  leave();
  await saves.contact?.(CONTACT);
  assert.deepEqual(visits, []);
});
