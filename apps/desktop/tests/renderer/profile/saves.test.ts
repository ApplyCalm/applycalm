import assert from "node:assert/strict";
import { test } from "node:test";
import { profileSaves } from "../../../src/renderer/profile/saves.ts";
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
const PROFILE = { jobs: [], studies: [], skills: [] };

function bridge(): Pick<ApplyCalmBridge, "saveContact" | "addJob" | "saveEntry"> {
  return {
    saveContact: () => Promise.resolve(PROFILE),
    addJob: () => Promise.resolve("7"),
    saveEntry: () => Promise.resolve(PROFILE),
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
  assert.deepEqual(visits, ["#profile"]);
});

void test("a save that ends after the person left the screen takes them nowhere", async () => {
  const visits: string[] = [];
  const saves = profileSaves(
    bridge(),
    () => false,
    (address) => visits.push(address),
  );
  await saves.contact?.(CONTACT);
  await saves.job?.({ company: "Orchard Lane", role: "Support engineer", from: "2021", to: null });
  assert.deepEqual(visits, []);
});
