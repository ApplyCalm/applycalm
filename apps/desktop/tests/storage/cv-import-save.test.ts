import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { addEntry, listEntries, loadProfile, saveProfile } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { ChoiceRefused, saveImport } from "../../src/main/cv-import-save.ts";

// Made-up data only (AGENTS.md, rule 8): Maya imports an English and an Arabic design CV.
const EN = "maya-design.pdf";
const AR = "مايا-تصميم.docx";
const contact = (phone: string) => ({
  fullName: "Maya Haddad",
  email: "maya@example.com",
  phone,
  location: "Leeds",
  links: ["https://example.com/maya"],
});
const entry = (fields: Partial<ImportProposal["entries"][number]>) => ({
  id: "x",
  type: "project" as const,
  org: "",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: [EN],
  ...fields,
});
const cv = (file: string, language: string, phone: string, entryIds: string[]) => ({
  file,
  language,
  name: language === "ar" ? "تصميم" : "Design",
  title: "Web designer",
  summary: "Designs and builds sites for small presses.",
  contact: contact(phone),
  entryIds,
});
const PROPOSAL: ImportProposal = {
  cvs: [
    cv(EN, "en", "+44 7700 900481", ["corvid", "handoff", "moth", "zines"]),
    cv(AR, "ar", "+44 7700 900127", ["corvid", "handoff"]),
  ],
  entries: [
    entry({ id: "corvid", type: "role", org: "Corvid Studio", title: "Frontend engineer" }),
    entry({
      id: "handoff",
      org: "Corvid Studio",
      title: "Design handoff kit",
      bullets: ["Built it."],
    }),
    entry({ id: "moth", type: "role", org: "Pale Moth Press", title: "Web designer" }),
    entry({ id: "zines", org: "Pale Moth Press", title: "Zine archive" }),
  ],
};
const INPUT = {
  cvs: [
    { file: EN, name: "Design", title: "Web designer" },
    { file: AR, name: "تصميم", title: "مصممة ويب" },
  ],
  contact: { phone: "+44 7700 900127" },
  keep: ["handoff", "zines"],
};

/** Runs `body` on the workspace's SQLite file in `folder`, as the app does. */
const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));
const fresh = () => mkdtempSync(join(tmpdir(), "applycalm-import-save-"));
const saved = Effect.gen(function* () {
  return { profile: yield* loadProfile, entries: yield* listEntries, cvs: yield* listCvs };
});

void test("a first import makes the profile, the jobs, the kept entries and one CV a file", async () => {
  const folder = fresh();
  await run(folder, saveImport(PROPOSAL, INPUT));
  const { profile, entries, cvs } = await run(folder, saved);
  assert.equal(profile?.fullName, "Maya Haddad");
  assert.equal(profile?.phone, "+44 7700 900127", "the phone the person chose");
  assert.deepEqual(profile?.links, ["https://example.com/maya"]);
  const byTitle = new Map(entries.map((found) => [found.title, found]));
  assert.equal(byTitle.get("Design handoff kit")?.roleId, byTitle.get("Frontend engineer")?.id);
  assert.equal(byTitle.get("Zine archive")?.roleId, byTitle.get("Web designer")?.id);
  const ids = (...titles: string[]) => titles.map((title) => byTitle.get(title)?.id);
  assert.deepEqual(
    cvs
      .map((kept) => ({ name: kept.name, title: kept.title, entryIds: kept.entryIds }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
    [
      {
        name: "Design",
        title: "Web designer",
        entryIds: ids("Frontend engineer", "Design handoff kit", "Web designer", "Zine archive"),
      },
      {
        name: "تصميم",
        title: "مصممة ويب",
        entryIds: ids("Frontend engineer", "Design handoff kit"),
      },
    ],
  );
});

void test("what My profile holds is not saved twice, and new entries join its job", async () => {
  const folder = fresh();
  const {
    id: _id,
    files: _files,
    ...held
  } = entry({
    type: "role",
    org: "Corvid Studio",
    title: "Frontend Engineer",
  });
  const roleId = await run(folder, addEntry({ ...held, useInCvs: true, roleId: null }));
  await run(folder, saveImport(PROPOSAL, INPUT));
  const { entries, cvs } = await run(folder, saved);
  const roles = entries.filter((found) => found.type === "role" && found.org === "Corvid Studio");
  assert.deepEqual(
    roles.map((found) => found.id),
    [roleId],
  );
  const handoff = entries.find((found) => found.title === "Design handoff kit");
  assert.equal(handoff?.roleId, roleId);
  assert.ok(
    cvs.every((kept) => kept.entryIds[0] === roleId),
    "each CV shows the held job",
  );
});

void test("an entry the person unticked is not saved, and no CV shows it", async () => {
  const folder = fresh();
  await run(folder, saveImport(PROPOSAL, { ...INPUT, keep: ["handoff"] }));
  const { entries, cvs } = await run(folder, saved);
  assert.equal(
    entries.some((found) => found.title === "Zine archive"),
    false,
  );
  const savedIds = new Set(entries.map((found) => found.id));
  assert.ok(cvs.every((kept) => kept.entryIds.every((id) => savedIds.has(id))));
  assert.equal(cvs.find((kept) => kept.name === "Design")?.entryIds.length, 3);
});

void test("a choice the files did not offer is refused, and nothing is saved", async () => {
  const folder = fresh();
  const before = { headline: null, notice: null, languages: [], workAuthorization: [] };
  await run(folder, saveProfile({ ...contact("+44 7700 900999"), ...before, preferences: {} }));
  const refused = await run(
    folder,
    Effect.flip(saveImport(PROPOSAL, { ...INPUT, contact: { phone: "+1 555 0100" } })),
  );
  assert.ok(refused instanceof ChoiceRefused);
  const { profile, entries, cvs } = await run(folder, saved);
  assert.equal(profile?.phone, "+44 7700 900999");
  assert.deepEqual([entries.length, cvs.length], [0, 0]);
});

void test("a contact fact My profile holds as blank takes the one the files give", async () => {
  const folder = fresh();
  const before = { headline: null, notice: null, languages: [], workAuthorization: [] };
  const blank = { ...contact("+44 7700 900127"), email: " ", location: "" };
  await run(folder, saveProfile({ ...blank, ...before, preferences: {} }));
  await run(folder, saveImport(PROPOSAL, INPUT));
  const { profile } = await run(folder, saved);
  assert.equal(profile?.email, "maya@example.com");
  assert.equal(profile?.location, "Leeds");
});
