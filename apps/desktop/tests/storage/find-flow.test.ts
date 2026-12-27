// A look for jobs on the page the person has open, from the press to the list (ARCHITECTURE §6.6).
// Real SQLite and the scripted harness. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import { listLooks, lookOf, setWish } from "@applycalm/core/job-looks";
import { addEntry, saveProfile } from "@applycalm/core/profile";
import { removeSearch } from "@applycalm/core/searches";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import { findFlow } from "../../src/main/find-flow.ts";
import type { OpenPage, PageRead } from "../../src/main/find-page.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";

const SITE = "jobs.example.com";
const LIST = `https://${SITE}/search?q=maps`;
const WISHES = ["Berlin or remote"];
const TREE = [
  "- main [ref=e1]:",
  "  - listitem [ref=e2]:",
  '    - link "Map Editor" [ref=e3]',
  "    - text: Kestrel Maps, Berlin",
  "  - listitem [ref=e4]:",
  '    - link "Map Tester" [ref=e5]',
  "    - text: Orchard Lane, Leeds",
].join("\n");
const LINKS = new Map([
  ["e3", `https://${SITE}/job/1`],
  ["e5", `https://${SITE}/job/2`],
]);
const READ: PageRead = {
  address: LIST,
  title: "Map jobs",
  page: listedPage({ address: LIST, tree: TREE }, LINKS),
};
const job = (link: number, title: string, wish: string) => ({
  link,
  title,
  company: "",
  place: "",
  pay: "",
  wishes: [wish],
  facts: [],
});
const LISTED = {
  name: "ac_jobs_listed",
  arguments: {
    jobs: [job(1, "Map Editor", "yes"), job(2, "Map Tester", "no")],
    questions: [],
    total: 310,
    unlinked: 0,
  },
};
const judged = (count: number) => ({
  name: "ac_jobs_judged",
  arguments: {
    jobs: Array.from({ length: count }, (_none, at) => ({
      job: at + 1,
      verdict: "look",
      fits: null,
      gap: null,
    })),
  },
});
const SETTINGS: Settings = { language: "en", appearance: "system" };
const PROVIDER = { name: null, address: "https://llm.example.com/v1" };
const CODEX = { provider: "codex", model: null } as const;
const HERE = { search: null, wishes: WISHES, agreed: { site: SITE, to: CODEX } };

interface Given {
  /** What each turn runs on, the last one for every turn after. */
  readonly turns?: readonly ((
    confirmed: ConfirmedProvider | undefined,
  ) => ReturnType<typeof fakeHarness>)[];
  readonly page?: Partial<OpenPage>;
  readonly read?: PageRead;
  readonly noPage?: boolean;
  readonly profile?: boolean;
}

async function flowOn(given: Given = {}) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-find-flow-"));
  const workspace = openWorkspace(join(folder, "workspace"));
  if (given.profile !== false) await workspace(addsProfile);
  const settings = settingsKeeper(join(folder, "settings.json"), SETTINGS);
  const { turns = [] } = given;
  const seen = { turns: 0, reads: 0, stays: 0, changes: 0, failures: [] as unknown[] };
  const page: OpenPage = {
    address: LIST,
    agentAtWork: false,
    read: () => {
      seen.reads += 1;
      return Promise.resolve(given.read ?? READ);
    },
    stays: () => {
      seen.stays += 1;
    },
    ...given.page,
  };
  const flow = findFlow({
    harness: (confirmed) => {
      const turn = turns[Math.min(seen.turns, turns.length - 1)];
      seen.turns += 1;
      if (turn === undefined) throw new Error("No turn was to run");
      return turn(confirmed);
    },
    runs: folder,
    agentOf: () => runAgent(folder, settings.current(), undefined),
    settings: settings.current,
    recipientRevision: settings.recipientRevision,
    workspace,
    page: () => (given.noPage ? undefined : page),
    changed: () => {
      seen.changes += 1;
    },
    failed: (error) => seen.failures.push(error),
  });
  const look = async (search: number) => {
    await flow.settled();
    return workspace(lookOf(search));
  };
  return { flow, workspace, seen, look, settings };
}

const addsProfile = saveProfile({
  fullName: "Rana Example",
  headline: "Map editor",
  notice: null,
  languages: ["English"],
  email: "rana@example.com",
  phone: "+49 30 000000",
  location: "Berlin",
  links: [],
  workAuthorization: [],
  preferences: {},
});
const ENTRY = {
  type: "role",
  org: "Orchard Lane",
  title: "Map editor",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew maps."],
  skills: ["QGIS"],
  useInCvs: true,
  roleId: null,
} as const;

const started = (answer: { readonly kind: string; readonly search?: string }) => {
  assert.equal(answer.kind, "looking");
  return Number(answer.search);
};

void test("a press reads the page in one turn and judges its jobs in another", async () => {
  const told: string[] = [];
  const hears = (calls: Parameters<typeof fakeHarness>[0]) => () =>
    fakeHarness(calls, {}, (task) => {
      told.push(task);
      return Promise.resolve();
    });
  const { flow, workspace, look, seen } = await flowOn({
    turns: [hears([LISTED]), hears([judged(2)])],
  });
  await workspace(addEntry(ENTRY));
  await workspace(addEntry({ ...ENTRY, org: "Secret Client", useInCvs: false }));
  const search = started(await flow.here(HERE));
  const found = await look(search);
  assert.equal(found.name, "Berlin or remote");
  assert.deepEqual(
    [found.stage, found.problem, found.total, found.pageUrl],
    ["done", null, 310, LIST],
  );
  assert.deepEqual(
    found.jobs.map(({ address, title, verdict }) => [address, title, verdict]),
    [
      [`https://${SITE}/job/1`, "Map Editor", "look"],
      [`https://${SITE}/job/2`, "Map Tester", "look"],
    ],
  );
  assert.equal(seen.stays, 1);
  const [reading = "", judging = ""] = told;
  assert.match(reading, /Berlin or remote/);
  // The reading turn knows nothing of the person, and no turn is told who they are.
  assert.doesNotMatch(reading, /Rana|QGIS|Orchard Lane, 2021|Map editor/);
  assert.match(judging, /QGIS/);
  assert.doesNotMatch(judging, /Rana|rana@|\+49|Secret Client|https:/);
  assert.deepEqual(seen.failures, []);
});

void test("the card comes before the first read of a site, and a yes holds for that site", async () => {
  const { flow, seen, look, workspace } = await flowOn({
    turns: [() => fakeHarness([LISTED])],
    profile: false,
  });
  assert.deepEqual(await flow.here({ ...HERE, agreed: null }), { kind: "ask", site: SITE });
  // A yes to another site's card, or to one that names another AI, is none to this one.
  for (const other of [{ site: "other.example.com" }, { to: { ...CODEX, model: "gpt-9" } }])
    assert.equal((await flow.here({ ...HERE, agreed: { ...HERE.agreed, ...other } })).kind, "ask");
  assert.equal(seen.reads, 0);
  assert.equal((await workspace(listLooks)).length, 0);
  await look(started(await flow.here(HERE)));
  assert.equal(seen.reads, 1);
  await look(started(await flow.here({ ...HERE, agreed: null })));
  assert.equal(seen.reads, 2);
});

const refused = async (given: Given) => {
  const { flow, seen, workspace } = await flowOn(given);
  const answer = await flow.here(HERE);
  assert.equal((await workspace(listLooks)).length, 0, "a refusal leaves no search behind");
  return { answer, reads: seen.reads };
};
const whyNot = (reason: string) => ({ kind: "refused", why: reason });

void test("no page, a private one, or one the agent works in is not read", async () => {
  assert.deepEqual(await refused({ noPage: true }), { answer: whyNot("noPage"), reads: 0 });
  assert.deepEqual(await refused({ page: { address: "about:blank" } }), {
    answer: whyNot("noPage"),
    reads: 0,
  });
  const inbox = { address: `https://${SITE}/messages/12` };
  assert.deepEqual(await refused({ page: inbox }), { answer: whyNot("private"), reads: 0 });
  assert.deepEqual(await refused({ page: { agentAtWork: true } }), {
    answer: whyNot("agentAtWork"),
    reads: 0,
  });
  assert.deepEqual(await refused({ read: { refused: "signIn" } }), {
    answer: whyNot("signIn"),
    reads: 1,
  });
});

void test("a page that moved on to another site or to messages as it was read is not kept", async () => {
  for (const [address, why] of [
    [`https://${SITE}/messages/12`, "private"],
    ["https://elsewhere.example.com/jobs", "unreadable"],
  ] as const) {
    const { flow, seen, workspace } = await flowOn({ read: { ...READ, address } });
    assert.deepEqual(await flow.here(HERE), { kind: "refused", why });
    assert.equal(seen.turns, 0);
    assert.equal((await workspace(listLooks)).length, 0);
  }
});

void test("a page with no jobs says so, and a second press reads into the same search", async () => {
  const none = { ...LISTED, arguments: { ...LISTED.arguments, jobs: [] } };
  const { flow, look, workspace } = await flowOn({
    turns: [() => fakeHarness([none]), () => fakeHarness([LISTED]), () => fakeHarness([judged(2)])],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  const empty = await look(search);
  assert.deepEqual([empty.stage, empty.problem], ["failed", "noList"]);
  const again = started(await flow.here({ ...HERE, search: String(search), wishes: [] }));
  assert.equal(again, search);
  assert.equal((await look(search)).stage, "done");
});

void test("a wish taken off keeps its answers, so it can come back with no AI", async () => {
  let task = "";
  const { flow, look, workspace } = await flowOn({
    turns: [() => fakeHarness([LISTED], {}, (words) => Promise.resolve(void (task = words)))],
    profile: false,
  });
  const search = started(await flow.here(HERE));
  await look(search);
  await workspace(setWish(search, "Berlin or remote", false));
  await flow.here({ ...HERE, search: String(search), wishes: [] });
  await look(search);
  assert.match(task, /Berlin or remote/);
});

const ended = async (turn: () => ReturnType<typeof fakeHarness>) => {
  const { flow, look } = await flowOn({ turns: [turn] });
  const { stage, problem, resetsAt } = await look(started(await flow.here(HERE)));
  return { stage, problem, resetsAt };
};

void test("a turn that gives nothing or is refused says why", async () => {
  const limit = { resetsAt: "2026-12-27T18:00:00.000Z" };
  const failed = { stage: "failed", resetsAt: null };
  assert.deepEqual(await ended(() => fakeHarness([])), { ...failed, problem: "noAnswer" });
  assert.deepEqual(await ended(() => fakeHarness([], { ended: "failed" })), {
    ...failed,
    problem: "stopped",
  });
  const over = new CodexTurnFailed({ message: "", limit });
  assert.deepEqual(await ended(() => fakeHarness([], { fails: over })), {
    stage: "failed",
    problem: "usageLimit",
    resetsAt: limit.resetsAt,
  });
});

void test("an empty profile keeps the list and says what is missing, and judging goes on later", async () => {
  const { flow, look, workspace, seen } = await flowOn({
    turns: [() => fakeHarness([LISTED]), () => fakeHarness([judged(2)])],
    profile: false,
  });
  const search = started(await flow.here(HERE));
  const before = await look(search);
  assert.deepEqual([before.stage, before.problem], ["failed", "noProfile"]);
  assert.equal(before.jobs.length, 2);
  assert.equal(seen.turns, 1);
  await workspace(addsProfile);
  await workspace(addEntry(ENTRY));
  assert.deepEqual(await flow.judge(String(search)), { kind: "looking", search: String(search) });
  const after = await look(search);
  assert.deepEqual([after.stage, after.problem], ["done", null]);
  assert.deepEqual(
    after.jobs.map(({ verdict }) => verdict),
    ["look", "look"],
  );
});

void test("a job the judging turn leaves out is not asked about again and again", async () => {
  const { flow, look, workspace, seen } = await flowOn({
    turns: [() => fakeHarness([LISTED]), () => fakeHarness([judged(1)])],
  });
  await workspace(addEntry(ENTRY));
  const found = await look(started(await flow.here(HERE)));
  assert.equal(found.stage, "done");
  assert.deepEqual(
    found.jobs.map(({ verdict }) => verdict),
    ["look", null],
  );
  assert.equal(seen.turns, 2);
});

void test("one list is read at a time, and Stop ends it", { timeout: 20_000 }, async () => {
  const atWork = Promise.withResolvers<void>();
  const { flow, look } = await flowOn({
    turns: [
      () =>
        fakeHarness([LISTED], { waits: true }, undefined, () => {
          atWork.resolve();
          return Promise.resolve();
        }),
    ],
  });
  const search = started(await flow.here(HERE));
  await atWork.promise;
  assert.deepEqual(await flow.here(HERE), { kind: "busy", search: String(search) });
  assert.deepEqual(await flow.judge(String(search)), { kind: "busy", search: String(search) });
  await flow.stop(String(search));
  const { stage, problem, jobs } = await look(search);
  assert.deepEqual([stage, problem, jobs.length], ["stopped", null, 0]);
});

void test("a provider is asked about once, and the look goes on where it stood", async () => {
  const asks = (
    confirmed: ConfirmedProvider | undefined,
    call: typeof LISTED | ReturnType<typeof judged>,
  ) =>
    confirmed?.address === PROVIDER.address
      ? fakeHarness([call])
      : fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) });
  const { flow, look, workspace, seen } = await flowOn({
    turns: [
      (confirmed) => asks(confirmed, LISTED),
      (confirmed) => asks(confirmed, LISTED),
      (confirmed) => asks(confirmed, judged(2)),
    ],
  });
  await workspace(addEntry(ENTRY));
  const search = started(await flow.here(HERE));
  assert.equal((await look(search)).stage, "stopped");
  assert.deepEqual(flow.asks(search), { places: PROVIDER.address, eachTime: false });
  assert.equal(started(await flow.confirm(String(search))), search);
  assert.equal((await look(search)).stage, "done");
  assert.equal(flow.asks(search), null);
  assert.equal(seen.reads, 1, "the page is not read twice");
});

void test("a yes to a provider is none once the person picked another agent", async () => {
  const { flow, look, settings, seen } = await flowOn({
    turns: [() => fakeHarness([], { fails: new ProviderNotConfirmed(PROVIDER) })],
  });
  const search = started(await flow.here(HERE));
  await look(search);
  await settings.edit((now) => ({
    ...now,
    openCode: { source: "direct", model: "openai/sample" },
  }));
  assert.equal(started(await flow.confirm(String(search))), search);
  assert.equal((await look(search)).stage, "stopped");
  assert.equal(flow.asks(search), null);
  assert.equal(seen.turns, 1);
});

void test("a search removed while its page is read ends with no error", async () => {
  const { flow, workspace, seen } = await flowOn({ turns: [() => fakeHarness([LISTED])] });
  const search = started(await flow.here(HERE));
  await workspace(removeSearch(search));
  await flow.settled();
  assert.deepEqual(seen.failures, []);
  assert.equal((await workspace(listLooks)).length, 0);
});

void test("an error of the app's own is told, and the look does not stay at work", async () => {
  const { flow, look, seen } = await flowOn();
  const { stage, problem } = await look(started(await flow.here(HERE)));
  assert.deepEqual([stage, problem], ["failed", "stopped"]);
  assert.equal(seen.failures.length, 1);
});

void test("a quit ends the look at work, and none starts after", { timeout: 20_000 }, async () => {
  const { flow, look, seen } = await flowOn({
    turns: [() => fakeHarness([], { waits: true })],
  });
  const search = started(await flow.here(HERE));
  await flow.quit();
  assert.equal((await look(search)).stage, "stopped");
  const turns = seen.turns;
  assert.deepEqual(await flow.here(HERE), { kind: "refused", why: "unreadable" });
  assert.equal(seen.turns, turns);
});
