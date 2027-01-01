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
const SAVED = { stopped: [] };
const MARK = "a".repeat(64);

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
    saveContact: () => Promise.resolve(SAVED),
    savePreferences: () => Promise.resolve(SAVED),
    saveJob: () => Promise.resolve(SAVED),
    saveEntry: () => Promise.resolve(SAVED),
    saveJobWork: () => Promise.resolve(SAVED),
    saveStudy: () => Promise.resolve(SAVED),
    saveCertification: () => Promise.resolve(SAVED),
    removeFromProfile: () => Promise.resolve(SAVED),
  };
}

/** Keeps where the page goes. No save here is refused, unless a test says so. */
const goesTo = (visits: string[], stillOpen = () => true) => ({
  stillOpen,
  go: (address: string) => visits.push(address),
  refused: () => Promise.reject(new Error("Nothing was refused")),
});

void test("a save or a removal that changed nothing leaves the form and reads what is there now", async () => {
  const visits: string[] = [];
  for (const end of ["changedSince", "gone"] as const) {
    let reads = 0;
    const refuses = () => Promise.resolve(end);
    const saves = profileSaves(
      { ...bridge(), saveContact: refuses, removeFromProfile: refuses },
      {
        ...goesTo(visits),
        refused: () => {
          reads += 1;
          return Promise.resolve();
        },
      },
    );
    assert.equal(await saves.contact?.({ ...CONTACT, mark: MARK }), "stays");
    await saves.remove?.({ id: "4", mark: MARK });
    assert.equal(reads, 2);
  }
  assert.deepEqual(visits, []);
});

void test("after a save on the screen still open, the page goes back to My profile", async () => {
  const visits: string[] = [];
  const saves = profileSaves(bridge(), goesTo(visits));
  await saves.contact?.(CONTACT);
  await saves.preferences?.({ roles: [], places: [], remote: true });
  await saves.work?.({ jobId: "4", text: "Answered the tickets.", skills: [] });
  assert.deepEqual(visits, ["#profile", "#profile", "#profile"]);
});

void test("after a removal the page goes back to My profile, which no longer shows the row", async () => {
  const visits: string[] = [];
  const removed: string[] = [];
  const saves = profileSaves(
    {
      ...bridge(),
      removeFromProfile: ({ id }) => {
        removed.push(id);
        return Promise.resolve(SAVED);
      },
    },
    goesTo(visits),
  );
  await saves.remove?.({ id: "4", mark: MARK });
  assert.deepEqual({ removed, visits }, { removed: ["4"], visits: ["#profile"] });
});

const contactForm = () => formShowing("profile/contact", () => "#profile/contact");

void test("a save that ends after the person left and reopened the same form takes them nowhere", async () => {
  const form = contactForm();
  const visits: string[] = [];
  const answer = Promise.withResolvers<typeof SAVED>();
  const saves = profileSaves(
    { ...bridge(), saveContact: () => answer.promise },
    goesTo(visits, form.open),
  );
  const leave = form.shown();
  assert.equal(form.open(), true);
  const saving = saves.contact?.(CONTACT);
  // Leaving draws another screen. Coming back to the same address draws a new one.
  leave();
  const again = contactForm();
  again.shown();
  assert.equal(again.open(), true);
  answer.resolve(SAVED);
  await saving;
  const job = { company: "Orchard Lane", role: "Support engineer", from: "2021", to: null };
  await saves.job?.({ jobId: null, ...job });
  assert.deepEqual(visits, []);
});
