// ac_route_propose and ac_site_confirm over MCP, as Codex calls them, on a real workspace folder
// (ARCHITECTURE §3.6 and §5). The server is one run's, so its calls change that run's application.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { addApplication, listApplications } from "@applycalm/core/applications";
import {
  answerSite,
  confirmedHosts,
  confirmedSite,
  runsOf,
  startRun,
  waitingAsk,
} from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { connect } from "../../src/mcp-client.ts";
import { serveTools, type ToolServer, workspaceTools } from "../../src/tools/server.ts";
import { testFolder } from "./test-folder.ts";

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

// Made-up data only (AGENTS.md, rule 8). The person pasted a link, so the job is not read yet.
const UNREAD = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress" as const,
};
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
const HOST = "apply.workable.example";
const EVIDENCE = "Kestrel Maps' careers page links to this form on Workable.";
const ON_SITE = { kind: "employer_site", url: FORM, evidence: EVIDENCE };

interface Run {
  readonly server: ToolServer;
  readonly folder: string;
  readonly application: number;
  readonly other: number;
}

/**
 * A workspace with two applications, and the tool server of a run of the second one, which calls
 * `answered` with the workspace and the application after each request it answers.
 */
async function withRun(
  body: (run: Run) => Promise<void>,
  answered?: (folder: string, application: number) => void,
) {
  const folder = testFolder("route");
  const other = await store(folder, addApplication(UNREAD));
  const application = await store(folder, addApplication(UNREAD));
  const run = await store(folder, startRun(application, "codex"));
  const server = await serveTools(workspaceTools({ folder, application, run }), () =>
    answered?.(folder, application),
  );
  try {
    await body({ server, folder, application, other });
  } finally {
    await server.stop();
  }
}

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
  content: Schema.Array(
    Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) }),
  ),
});

/** The tool's answer, or undefined when its input broke the schema and MCP refused it. */
async function call(server: ToolServer, name: string, args: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: args });
  return reply.result === undefined
    ? undefined
    : Schema.decodeUnknownSync(CallResult)(reply.result);
}

const routes = async (folder: string) =>
  (await store(folder, listApplications)).map((row) => [row.id, row.route, row.status]);
const eventsOf = async (folder: string, application: number) =>
  (await store(folder, runsOf(application))).flatMap((run) =>
    run.events.map((event) => event.kind),
  );

void test("ac_route_propose keeps the route for the run's application only, and the feed shows it", () =>
  withRun(async ({ server, folder, application, other }) => {
    const result = await call(server, "ac_route_propose", ON_SITE);
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { saved: true });
    assert.deepEqual(await routes(folder), [
      [application, "employer_site", "in_progress"],
      [other, null, "in_progress"],
    ]);
    assert.deepEqual(await eventsOf(folder, application), ["step", "agent"]);
  }));

void test("the server tells the app after each request it answers, once the call's change is kept", async () => {
  // What the run's feed held each time the server told the app, read as it told it.
  const told: Promise<string[]>[] = [];
  await withRun(
    async ({ server }) => {
      await call(server, "ac_route_propose", ON_SITE);
      assert.deepEqual(await told.at(-1), ["step", "agent"]);
    },
    (folder, application) => told.push(eventsOf(folder, application)),
  );
});

const ON_BOARD = {
  kind: "board_form",
  url: "https://jobs.pinboard.example/view/4821",
  evidence: "Kestrel Maps has no page for this job, and Pinboard takes applications itself.",
};

void test("a job board's form is kept with its address, and its site card asks about the board", () =>
  withRun(async ({ server, folder, application, other }) => {
    const result = await call(server, "ac_route_propose", ON_BOARD);
    assert.deepEqual(result?.structuredContent, { saved: true });
    const asked = await call(server, "ac_site_confirm", { domain: "jobs.pinboard.example" });
    assert.deepEqual(asked?.structuredContent, { asked: true });
    assert.deepEqual(await routes(folder), [
      [application, "board_form", "needs_you"],
      [other, null, "in_progress"],
    ]);
    const events = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    const card = events.at(-1);
    assert.equal(card?.kind === "site" && card.board, true);
  }));

void test("a yes to a board covers that board's site, and no form it leads to elsewhere", () =>
  withRun(async ({ server, folder, application }) => {
    const domain = "jobs.pinboard.example";
    await call(server, "ac_route_propose", ON_BOARD);
    await call(server, "ac_site_confirm", { domain });
    const asked = (await store(folder, waitingAsk(application)))?.ask.at ?? "";
    assert.deepEqual((await store(folder, confirmedSite(application))).sites, []);
    await store(folder, answerSite(application, { domain, asked, confirmed: true }));
    const { sites } = await store(folder, confirmedSite(application));
    // What the guard asks before it types, chooses, uploads or clicks (ARCHITECTURE §4.5, layer 6).
    assert.equal(onConfirmedSite("https://jobs.pinboard.example/apply/4821", sites), true);
    for (const other of [
      "https://careers.kestrel-maps.example/apply",
      "https://pinboard.example/apply/4821",
      "https://apply.jobs.pinboard.example/4821",
      "https://jobs.pinboard.example:8443/apply/4821",
      "http://jobs.pinboard.example/apply/4821",
    ])
      assert.equal(onConfirmedSite(other, sites), false, other);
  }));

const ON_PORTAL = {
  kind: "employer_site",
  url: "https://vacancies.gov.qz/jobs/4821",
  evidence: "The ministry lists this job on its own portal.",
};
const PORTAL = { domain: "vacancies.gov.qz" };

/** What the site card says of the page once the agent asked about ON_PORTAL with `signs`. */
const askedWith = async ({ server, folder, application }: Run, signs: object) => {
  await call(server, "ac_route_propose", ON_PORTAL);
  const asked = await call(server, "ac_site_confirm", { ...PORTAL, ...signs });
  const events = (await store(folder, runsOf(application))).flatMap((run) => run.events);
  const card = events.findLast((event) => event.kind === "site");
  return { asked: asked?.structuredContent, portal: card?.portal === true };
};

void test("ac_site_confirm with a sign of a government portal asks on the portal's card", async () => {
  for (const sign of ["national_sign_in", "national_number", "state_portal"])
    await withRun(async (run) => {
      const { asked, portal } = await askedWith(run, { portalSigns: [sign] });
      assert.deepEqual([sign, asked, portal], [sign, { asked: true }, true]);
      const [mine] = await routes(run.folder);
      assert.deepEqual(mine, [run.application, "board_form", "needs_you"]);
    });
});

void test("ac_site_confirm with no sign asks about a government's host as about any employer's", async () => {
  for (const signs of [{}, { portalSigns: [] }])
    await withRun(async (run) => {
      assert.deepEqual(await askedWith(run, signs), { asked: { asked: true }, portal: false });
      assert.equal((await routes(run.folder))[0]?.[1], "employer_site");
    });
});

void test("ac_site_confirm refuses a sign it does not know, and asks nothing", () =>
  withRun(async (run) => {
    const { asked, portal } = await askedWith(run, { portalSigns: ["looks_official"] });
    assert.deepEqual([asked, portal], [undefined, false]);
    assert.deepEqual(await eventsOf(run.folder, run.application), ["step", "agent"]);
  }));

void test("a route with no web address is refused and kept nowhere", () =>
  withRun(async ({ server, folder, application }) => {
    for (const wrong of [
      { kind: "employer_site", evidence: EVIDENCE },
      { kind: "board_form", evidence: EVIDENCE },
      { ...ON_SITE, url: "mailto:jobs@kestrel.example" },
      { ...ON_SITE, evidence: "" },
    ]) {
      const result = await call(server, "ac_route_propose", wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong));
    }
    assert.deepEqual(
      (await routes(folder)).map((row) => row[1]),
      [null, null],
    );
    assert.deepEqual(await eventsOf(folder, application), []);
  }));

void test("a route whose host ends in a dot is refused with words that say why", () =>
  withRun(async ({ server }) => {
    const reply = await (
      await connect(server)
    ).call("tools/call", {
      name: "ac_route_propose",
      arguments: { ...ON_SITE, url: `https://${HOST}./jobs/12` },
    });
    assert.match(JSON.stringify(reply), /no dot at its end/);
  }));

void test("ac_site_confirm asks about the route's host and answers at once, confirming nothing", () =>
  withRun(async ({ server, folder, application }) => {
    await call(server, "ac_route_propose", ON_SITE);
    const result = await call(server, "ac_site_confirm", { domain: HOST });
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { asked: true });
    assert.equal((await routes(folder))[0]?.[2], "needs_you");
    assert.deepEqual(await eventsOf(folder, application), ["step", "agent", "site"]);
    assert.deepEqual(await store(folder, confirmedHosts(application)), []);
  }));

void test("ac_site_confirm for another host, or before a route, says why and asks nothing", () =>
  withRun(async ({ server, folder, application }) => {
    const early = await call(server, "ac_site_confirm", { domain: HOST });
    assert.equal(early?.isError, true);
    assert.match(early?.content[0]?.text ?? "", /ac_route_propose/);
    await call(server, "ac_route_propose", ON_SITE);
    const other = await call(server, "ac_site_confirm", { domain: "kestrelmaps.example" });
    assert.equal(other?.isError, true);
    assert.deepEqual(await eventsOf(folder, application), ["step", "agent"]);
  }));

void test("a form on a site an organisation keeps the agent off is no route and asks for no yes", async (t) => {
  t.after(() => keepOffSites([]));
  await withRun(async ({ server, folder, application }) => {
    // Routed before the organisation named the site.
    await call(server, "ac_route_propose", ON_SITE);
    keepOffSites(["workable.example"]);
    const kept = await eventsOf(folder, application);
    for (const [name, given] of [
      ["ac_route_propose", ON_SITE],
      ["ac_route_propose", { ...ON_SITE, kind: "board_form" }],
      ["ac_site_confirm", { domain: HOST }],
    ] as const) {
      const refused = await call(server, name, given);
      assert.equal(refused?.isError, true, name);
      assert.match(refused?.content[0]?.text ?? "", /keeps you off that site.*board_only/);
    }
    assert.deepEqual(await eventsOf(folder, application), kept);
    const byHand = { kind: "board_only", url: FORM, evidence: "The person applies there." };
    assert.equal((await call(server, "ac_route_propose", byHand))?.isError, false);
  });
});
