// What the person sent starts (ARCHITECTURE §5, step 1): a link on LinkedIn or Indeed starts a run
// as any other link, words start a search, and one word the tab may not open starts nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AgentChoice, agentChoiceOf } from "@applycalm/core/agent-choices";
import { listApplications } from "@applycalm/core/applications";
import { messagesOf } from "@applycalm/core/messages";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import { listThreadStates } from "@applycalm/core/threads";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { NextTurns } from "../../src/main/job-next.ts";
import { type JobRunOptions, nextTurnsOf } from "../../src/main/job-run.ts";
import {
  linkToRun,
  startJob,
  type StartsAs,
  startSent,
  startShown,
  startsOf,
} from "../../src/main/job-start.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Settings } from "../../src/shared/settings.ts";
import type { SavedSearch } from "../../src/shared/searches.ts";
import { shownAgentOf, startsWith } from "../../src/shared/shown-agent.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";
import { lineOf } from "./job-line-setup.ts";
import { nextOf } from "./told-turns.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINKS = [
  "https://orchard-lane.example/careers/support",
  "https://www.linkedin.com/jobs/view/4012345678",
  "https://uk.indeed.com/viewjob?jk=1a2b3c",
];

void test("a link on LinkedIn or Indeed starts an application and its first turn, as any other", () =>
  inWorkspace(async (workspace, folder) => {
    const turns: string[] = [];
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      // The turn ends badly here, so nothing follows it.
      runTurn: async (scope: Parameters<NextTurns["runTurn"]>[0]) => {
        turns.push("link" in scope ? scope.link : "a search");
        return false;
      },
    };
    for (const link of LINKS) assert.equal((await startJob(next, ` ${link} `)).kind, "started");
    assert.deepEqual(turns, LINKS);
    const kept = await workspace(listApplications);
    assert.deepEqual(new Set(kept.map((row) => row.sourceUrl)), new Set(LINKS));
    assert.deepEqual(
      kept.map((row) => row.status),
      ["in_progress", "in_progress", "in_progress"],
    );
  }));

void test("a new application is added in its browser profile before its first turn", () =>
  inWorkspace(async (workspace, folder) => {
    const order: string[] = [];
    const searched = Promise.withResolvers<void>();
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      adds: async (adding, from) => {
        const application = await workspace(adding);
        order.push(`added from ${String(typeof from === "object" ? from.profile : from)}`);
        return application;
      },
      runTurn: async (scope) => {
        order.push("link" in scope ? "a job turn" : "a search");
        if (!("link" in scope)) searched.resolve();
        return false;
      },
    };
    await startJob(next, LINKS[0] ?? "", { from: 7 });
    await startSent(next, LINKS[1] ?? "");
    await startSent(next, "Orchard Lane, support engineer");
    await searched.promise;
    assert.deepEqual(order, [
      "added from 7",
      "a job turn",
      "added from undefined",
      "a job turn",
      "added from undefined",
      "a search",
    ]);
    // One that could not be added starts no turn.
    const refused = new Error("The disk refused.");
    const failing: NextTurns = { ...next, adds: () => Promise.reject(refused) };
    await assert.rejects(startJob(failing, LINKS[0] ?? ""), refused);
    assert.equal(order.length, 6);
  }));

void test("a phone's link takes no browser profile, and a job it chose in a list has the list's", () =>
  inWorkspace(async (workspace, folder) => {
    const from: unknown[] = [];
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      adds: (adding, at) => {
        from.push(at);
        return workspace(adding);
      },
    };
    const by = { phone: 4, allowed: () => true };
    await startJob(next, LINKS[0] ?? "", { by });
    assert.deepEqual(from, []);
    await startJob(next, LINKS[1] ?? "", { by, profile: "work" });
    assert.deepEqual(from, [{ profile: "work" }]);
  }));

void test("text that is no link starts nothing", () => {
  assert.deepEqual(linkToRun("Orchard Lane, support engineer"), { kind: "notLink" });
  assert.deepEqual(linkToRun("file:///Users/rana/cv.pdf"), { kind: "notLink" });
});

void test("words start an application with no link, the words its first message, and a search turn", () =>
  inWorkspace(async (workspace, folder) => {
    const tasks: string[] = [];
    const searched = Promise.withResolvers<void>();
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      // The search ends badly here, so no turn follows it.
      runTurn: async (scope) => {
        tasks.push("search" in scope ? ((await scope.search.turn())?.task ?? "") : "a job turn");
        searched.resolve();
        return false;
      },
    };
    const started = await startSent(next, " Orchard Lane, support engineer\n");
    assert.equal(started.kind, "started");
    const [kept] = await workspace(listApplications);
    assert.deepEqual(
      [kept?.sourceUrl, kept?.roleTitle, kept?.company, kept?.status],
      [null, null, null, "in_progress"],
    );
    const messages = await workspace(messagesOf(kept?.id ?? 0));
    assert.deepEqual(
      messages.map((message) => message.text),
      ["Orchard Lane, support engineer"],
    );
    await searched.promise;
    assert.equal(tasks.length, 1);
    assert.match(tasks[0] ?? "", /\{"words":"Orchard Lane, support engineer"\}$/);
  }));

void test("from the message box a link starts its run as before, and a file's address starts nothing", () =>
  inWorkspace(async (workspace, folder) => {
    const turns: string[] = [];
    const next: NextTurns = {
      ...nextOf(folder, workspace),
      runTurn: async (scope) => {
        turns.push("link" in scope ? scope.link : "a search");
        return false;
      },
    };
    assert.deepEqual(await startSent(next, "file:///Users/rana/cv.pdf"), { kind: "notLink" });
    assert.deepEqual(await workspace(listApplications), []);
    assert.equal((await startSent(next, LINKS[0] ?? "")).kind, "started");
    assert.deepEqual(turns, [LINKS[0]]);
  }));

const CODEX: Settings = { language: "en", appearance: "light" };
const PI: Settings = { ...CODEX, piModel: "openai/sample" };

const startsNone = () => assert.fail("a list alone starts so");

void test("a job sent to an AI Settings no longer names starts nothing, and says so", () =>
  inWorkspace(async (workspace, folder) => {
    const sent: string[] = [];
    const searches: (number | null)[] = [];
    const send = async (text: string, search: number | null) => {
      sent.push(text);
      searches.push(search);
      return { kind: "started" as const, application: 4 };
    };
    const starts = (settings: Settings) => ({
      workspace,
      settings: () => settings,
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, settings, picked),
      runs: { send, start: startsNone },
      actionFailed: assert.ifError,
      namedStands: () => assert.fail("the page names the agent of Settings"),
    });
    const job = {
      sent: LINKS[0] ?? "",
      to: { provider: "codex", model: null },
      search: null,
    } as const;
    assert.deepEqual(await startShown(starts(PI), job), {
      kind: "agentChanged",
    });
    const other = { ...job, to: { provider: "pi", model: "openai/other" } } as const;
    assert.deepEqual(await startShown(starts(PI), other), {
      kind: "agentChanged",
    });
    assert.deepEqual(sent, []);
    assert.deepEqual(await startShown(starts(CODEX), job), {
      kind: "started",
      application: "4",
    });
    await startShown(starts(CODEX), { ...job, search: "7" });
    assert.deepEqual(sent, [job.sent, job.sent]);
    assert.deepEqual(searches, [null, 7]);
    // A job search's own agent stands in place of Settings', on the page and at the start.
    const search = await workspace(addSearch("Backend roles, remote"));
    const own = { account: null, model: null, effort: "high", serviceTier: null };
    await workspace(changeSearchAgent(search, {}, () => ({ ...own, piModel: "openai/own" })));
    const inside = { ...job, search: String(search) };
    assert.deepEqual(await startShown(starts(CODEX), inside), { kind: "agentChanged" });
    const shown = { ...inside, to: { provider: "pi", model: "openai/own" } } as const;
    assert.equal((await startShown(starts(CODEX), shown)).kind, "started");
    assert.deepEqual(searches, [null, 7, search]);
  }));

const setupIdOf = (provider: string, last: number) =>
  `${provider}-00000000-0000-4000-8000-00000000000${last}`;
const setups = (["claude", "pi", "opencode"] as const).flatMap((provider) => [
  { id: setupIdOf(provider, 1), name: "Work" },
  { id: setupIdOf(provider, 2), name: "Research" },
]);
const WITH_SETUPS: readonly Settings[] = [
  { ...CODEX, setups, agentSetup: setupIdOf("claude", 1), cliModel: "claude/opus" },
  { ...PI, setups, agentSetup: setupIdOf("pi", 1) },
  {
    ...CODEX,
    setups,
    agentSetup: setupIdOf("opencode", 1),
    openCode: { source: "direct", model: "mistral/sample" },
  },
];

void test("a job starts with the account the page showed, and not once Settings names another", () =>
  inWorkspace(async (workspace, folder) => {
    const starts = (settings: Settings) => ({
      workspace,
      settings: () => settings,
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, settings, picked),
      runs: {
        send: async () => ({ kind: "started" as const, application: 4 }),
        start: startsNone,
      },
      actionFailed: assert.ifError,
      namedStands: () => assert.fail("the page names the agent of Settings"),
    });
    const job = { sent: LINKS[0] ?? "", search: null };
    for (const settings of WITH_SETUPS) {
      const to = shownAgentOf(startsWith(settings, undefined));
      assert.match(to.account ?? "", /1$/);
      assert.equal((await startShown(starts(settings), { ...job, to })).kind, "started");
      const other = { ...settings, agentSetup: setupIdOf(to.provider, 2) };
      assert.equal((await startShown(starts(other), { ...job, to })).kind, "agentChanged");
      const { agentSetup: _own, ...own } = settings;
      assert.equal((await startShown(starts(own), { ...job, to })).kind, "agentChanged");
    }
    // A job search's own agent can be an added account too.
    const id = await workspace(addSearch("Backend roles, remote"));
    const pick = { model: null, effort: null, serviceTier: null, cliModel: "claude/opus" };
    const account = setupIdOf("claude", 2);
    await workspace(changeSearchAgent(id, {}, () => ({ ...pick, account })));
    const agent = { ...pick, account, cli: "claude", model: "claude/opus" } as const;
    const search: SavedSearch = {
      id: String(id),
      name: "Remote",
      ownAgent: true,
      agent,
      look: null,
    };
    const [settings = CODEX] = WITH_SETUPS;
    const to = shownAgentOf(startsWith(settings, search));
    assert.equal(to.account, account);
    const inside = { ...job, to, search: search.id };
    assert.equal((await startShown(starts(settings), inside)).kind, "started");
  }));

void test("a default picked after the person sent a job does not take its first turn", () =>
  inWorkspace(async (workspace, folder) => {
    let settings = CODEX;
    const asked: string[] = [];
    const { options, application, link } = await setup(workspace, folder, (_, _own, agent) => {
      asked.push(agent?.piModel ?? "codex");
      return fakeHarness([], { ended: "failed" });
    });
    const agentOf: JobRunOptions["agentOf"] = (pick) => runAgent(folder, settings, pick);
    const runs = sharedRuns({ ...options, agentOf }, readerManager(options.changed));
    const { next } = nextTurnsOf(runs, oneAtATime());
    const turned = Promise.withResolvers<void>();
    // The job's own turn needs the tab, so a turn with no tools stands in for it here.
    const runTurn: NextTurns["runTurn"] = async (scope) => {
      const chosen = scope.chosen === undefined ? {} : { chosen: scope.chosen };
      const turn = { application, link, turn: words(link), tools: emptyServer };
      await next.runTurn({ ...turn, ...chosen });
      await next.runTurn(turn);
      turned.resolve();
      return false;
    };
    const quiet = { ...next, changed: () => undefined, runTurn };
    const sending = startsOf(quiet, agentOf).send(LINKS[0] ?? "", null);
    // The person picks another default as the application is made, before its turn starts.
    settings = PI;
    assert.equal((await sending).kind, "started");
    await turned.promise;
    // The turn after it follows Settings, as every turn with no pick does.
    assert.deepEqual(asked, ["codex", "openai/sample"]);
  }));

void test("a link and words sent inside a job search both start in it", () =>
  inWorkspace(async (workspace, folder) => {
    const search = await workspace(addSearch("Remote support"));
    const next = nextOf(folder, workspace);
    const started: number[] = [];
    for (const sent of [LINKS[0] ?? "", "Support Engineer at Orchard Lane"]) {
      const result = await startSent(next, sent, search);
      if (result.kind === "started") started.push(result.application);
    }
    const states = await workspace(listThreadStates);
    assert.equal(started.length, 2);
    assert.deepEqual(
      started.map((id) => states.find((state) => state.applicationId === id)?.searchId),
      [search, search],
    );
  }));

void test("an application keeps the agent it started with once another default is picked", () =>
  inWorkspace(async (workspace, folder) => {
    let settings = CODEX;
    const next = nextOf(folder, workspace);
    const starts = startsOf(next, (picked) => runAgent(folder, settings, picked));
    const own = { account: null, model: null, effort: null, serviceTier: null };
    const link = await starts.start(LINKS[0] ?? "");
    const named = await starts.send("Support Engineer at Orchard Lane", null);
    settings = PI;
    for (const started of [link, named]) {
      assert.ok(started.kind === "started");
      assert.deepEqual(await workspace(agentChoiceOf(started.application)), own);
    }
  }));

const MANY = Array.from({ length: 100 }, (_, job) => `https://orchard-lane.example/jobs/${job}`);
/** A turn that works on until the test is over, so the others stay in the line. */
const worksOn = () => Promise.withResolvers<boolean>().promise;
const TO_CODEX = { provider: "codex", model: null } as const;

void test("a hundred links sent at once wait in the line in their order, with the agent shown", () =>
  inWorkspace(async (workspace, folder) => {
    const search = await workspace(addSearch("Remote support"));
    const agentOf = (picked: AgentChoice | undefined) => runAgent(folder, CODEX, picked);
    const { line } = lineOf(workspace);
    const next = { ...nextOf(folder, workspace), line: line.up, runTurn: worksOn };
    const started = await startShown(
      {
        workspace,
        settings: () => CODEX,
        agentOf,
        runs: startsOf(next, agentOf),
        actionFailed: assert.ifError,
        namedStands: () => assert.fail("the page names the agent of Settings"),
      },
      { sent: MANY.join("\n"), to: TO_CODEX, search: String(search) },
    );
    const { entries, running } = await line.view();
    const kept = await workspace(listApplications);
    const linkOf = (id: string) => kept.find((row) => String(row.id) === id)?.sourceUrl;
    const inLine = [...running, ...entries.map((one) => one.application)];
    assert.deepEqual(inLine.map(linkOf), MANY);
    assert.deepEqual(started, { kind: "started", application: running[0] });
    const states = (await workspace(listThreadStates)).filter((one) => one.searchId === search);
    assert.deepEqual(new Set(states.map((one) => one.applicationId)), new Set(inLine.map(Number)));
  }));

void test("where one of several fails to start, the page hears how many did and which did not", () =>
  inWorkspace(async (workspace, folder) => {
    const failures: unknown[] = [];
    const broken = new Error("the disk is full");
    const services = (most: number) => {
      const sent: string[] = [];
      const start = async (link: string) => {
        if (sent.length === most) throw broken;
        return { kind: "started" as const, application: sent.push(link) };
      };
      return {
        workspace,
        settings: () => CODEX,
        agentOf: (picked: AgentChoice | undefined) => runAgent(folder, CODEX, picked),
        runs: { start, send: startsNone },
        actionFailed: (error: unknown) => void failures.push(error),
        namedStands: () => assert.fail("the page names the agent of Settings"),
      };
    };
    const job = { sent: LINKS.join("\n"), to: TO_CODEX, search: null };
    assert.deepEqual(await startShown(services(2), job), {
      kind: "someStarted",
      count: 2,
      rest: LINKS.slice(2),
    });
    assert.deepEqual(failures, [broken]);
    // With none started it fails as a link alone does, and the box keeps every line.
    await assert.rejects(startShown(services(0), job), broken);
  }));

void test("every link of a list goes to the agent and the browser profile of the first", () =>
  inWorkspace(async (workspace, folder) => {
    const search = await workspace(addSearch("Remote support"));
    const pick = { account: null, model: null, effort: null, serviceTier: null };
    const seen: (StartsAs | undefined)[] = [];
    const starts = {
      workspace,
      settings: () => CODEX,
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, CODEX, picked),
      runs: {
        send: startsNone,
        start: async (_link: string, as?: StartsAs) => {
          seen.push(as);
          // The search gets an agent of its own as the first one starts.
          const own = { ...pick, piModel: "openai/own" };
          if (seen.length === 1) await workspace(changeSearchAgent(search, {}, () => own));
          return { kind: "started" as const, application: 40 + seen.length };
        },
      },
      actionFailed: assert.ifError,
      namedStands: () => assert.fail("the page names the agent of Settings"),
    };
    const job = { sent: LINKS.join("\n"), to: TO_CODEX, search: String(search) };
    assert.deepEqual(await startShown(starts, job), { kind: "started", application: "41" });
    assert.deepEqual(
      seen.map((as) => as?.from),
      [undefined, 41, 41],
    );
    const chosen = seen.map((as) => as?.chosen);
    assert.deepEqual(chosen, [pick, pick, pick]);
  }));
