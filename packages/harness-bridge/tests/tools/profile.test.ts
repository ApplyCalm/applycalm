import assert from "node:assert/strict";
import { test } from "node:test";
import { addEntry, type Entry, type Profile, saveProfile } from "@applycalm/core/profile";
import { Effect, Schema } from "effect";
import { fitTools, serveTools, type ToolServer } from "../../src/tools/server.ts";
import { call, store } from "./fill-run.ts";
import { testFolder } from "./test-folder.ts";

/** A fresh workspace folder with the tool server on it, both gone after the test. */
async function withServer(body: (server: ToolServer, folder: string) => Promise<void>) {
  const folder = testFolder("tools");
  // The profile tools read no application, so the run names one the workspace does not hold.
  const server = await serveTools(fitTools({ folder, run: 1 }));
  try {
    await body(server, folder);
  } finally {
    await server.stop();
  }
}

// Made-up data only (AGENTS.md, rule 8).
const PROFILE: Profile = {
  fullName: "Rana Example",
  headline: "Support engineer",
  notice: "One month",
  languages: ["Arabic, native", "English, fluent"],
  email: "rana@example.com",
  phone: null,
  location: "Alexandria",
  links: ["example.com/rana"],
  workAuthorization: ["Can work in Egypt without a visa"],
  preferences: { remote: "yes" },
};
const blank = {
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const ROLE: Entry = { ...blank, type: "role", org: "Orchard Lane", title: "Support engineer" };
const PAGES: Entry = {
  ...blank,
  type: "project",
  org: "Orchard Lane",
  title: "Help pages",
  bullets: ["Wrote the help pages for the billing page."],
  skills: ["Writing", "SQL"],
};
const ARABIC: Entry = {
  ...blank,
  type: "project",
  org: "Orchard Lane",
  title: "صفحات المساعدة",
  bullets: ["ترجمة صفحات الفوترة"],
  skills: ["الكتابة"],
};

const Found = Schema.Struct({
  entries: Schema.Array(Schema.Struct({ id: Schema.Number, title: Schema.String })),
});

async function callTool(server: ToolServer, name: string, args: object) {
  const result = await call(server, name, args);
  assert.ok(result, `${name} returned no tool result`);
  return result;
}

async function search(server: ToolServer, query: string): Promise<string[]> {
  const result = await callTool(server, "ac_experience_search", { query });
  assert.equal(result.isError, false);
  return Schema.decodeUnknownSync(Found)(result.structuredContent).entries.map(
    (entry) => entry.title,
  );
}

void test("ac_profile_get gives the profile as the person saved it", () =>
  withServer(async (server, folder) => {
    await store(folder, saveProfile(PROFILE));
    const result = await callTool(server, "ac_profile_get", {});
    assert.equal(result.isError, false);
    assert.deepEqual(result.structuredContent, PROFILE);
  }));

void test("ac_profile_get before a profile is saved says so, so the agent asks", () =>
  withServer(async (server) => {
    const result = await callTool(server, "ac_profile_get", {});
    assert.equal(result.isError, true);
    assert.match(result.content[0]?.text ?? "", /not saved a profile/);
  }));

void test("ac_experience_search finds entries by any word, the best match first", () =>
  withServer(async (server, folder) => {
    await store(folder, Effect.all([addEntry(ROLE), addEntry(PAGES), addEntry(ARABIC)]));
    assert.deepEqual(await search(server, "billing sql"), ["Help pages"]);
    // Every entry is at Orchard Lane, and only Help pages names billing too.
    assert.deepEqual(await search(server, "ORCHARD billing"), [
      "Help pages",
      "Support engineer",
      "صفحات المساعدة",
    ]);
    assert.deepEqual(await search(server, "الفوترة"), ["صفحات المساعدة"]);
    assert.deepEqual(await search(server, "chess"), []);
  }));

void test("an empty search lists every entry", () =>
  withServer(async (server, folder) => {
    await store(folder, Effect.all([addEntry(ROLE), addEntry(PAGES)]));
    assert.deepEqual((await search(server, "")).toSorted(), ["Help pages", "Support engineer"]);
  }));
