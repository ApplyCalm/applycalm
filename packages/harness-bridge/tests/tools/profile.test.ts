import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addEntry, type Entry, type Profile, saveProfile } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { fitTools, serveTools, type ToolServer } from "../../src/tools/server.ts";
import { connect } from "../../src/mcp-client.ts";
import { statusWithout } from "./mcp.ts";

const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");

/** A fresh workspace folder with the tool server on it, both gone after the test. */
async function withServer(body: (server: ToolServer, folder: string) => Promise<void>) {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "tools-"));
  // The profile tools read no application, so the run names one the workspace does not hold.
  const server = await serveTools(fitTools({ folder, run: 1 }));
  try {
    await body(server, folder);
  } finally {
    await server.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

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

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
  content: Schema.Array(
    Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) }),
  ),
});
const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });
const Found = Schema.Struct({
  entries: Schema.Array(Schema.Struct({ id: Schema.Number, title: Schema.String })),
});

async function callTool(server: ToolServer, name: string, args: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: args });
  return Schema.decodeUnknownSync(CallResult)(reply.result);
}

async function search(server: ToolServer, query: string): Promise<string[]> {
  const result = await callTool(server, "ac_experience_search", { query });
  assert.equal(result.isError, false);
  return Schema.decodeUnknownSync(Found)(result.structuredContent).entries.map(
    (entry) => entry.title,
  );
}

void test("a request without the run's token, or with another, is refused", () =>
  withServer(async (server) => {
    assert.equal(await statusWithout(server, ""), 401);
    assert.equal(await statusWithout(server, "Bearer not-the-token"), 401);
  }));

// The fit turn's server, the first of a run that reads the profile: it has no browser, job, route
// or site tool. server.test.ts lists the first turn's tools, which read no profile.
void test("the server offers the profile and CV tools, and nothing else", () =>
  withServer(async (server) => {
    const reply = await (await connect(server)).call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result).tools.map((tool) => tool.name);
    assert.deepEqual(names.toSorted(), [
      "ac_experience_search",
      "ac_profile_get",
      "ac_resume_list",
      "ac_resume_propose",
    ]);
  }));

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
