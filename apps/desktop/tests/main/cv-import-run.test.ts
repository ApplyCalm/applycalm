import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { CodexGone } from "@applycalm/harness-bridge/codex/client";
import { ProviderNotConfirmed, ServerNameTaken } from "@applycalm/harness-bridge/codex/lockdown";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { ConfigUnread } from "@applycalm/harness-bridge/codex/provider";
import { CodexNotFound, CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect } from "effect";
import { AccountFolderChanged, CodexHomeChanged } from "../../src/main/codex-accounts.ts";
import { UnusableHome } from "../../src/main/codex-sessions.ts";
import { findEntries, providerLabel, reasonOf, toolTurn } from "../../src/main/cv-import-run.ts";
import { SignInLocked } from "../../src/main/sign-in-file.ts";
import { tempFolder } from "../temp-folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILES = [{ name: "rana-support.pdf", text: "Rana Example\nSupport engineer, Orchard Lane" }];
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: "rana-support.pdf",
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Rana Example", email: null, phone: null, location: null, links: [] },
      entryIds: [],
    },
  ],
  entries: [],
};
const runs = () => tempFolder("import-runs");
/** A run no one stops. */
const going = () => new AbortController().signal;

void test("the agent's proposal comes back, and the run's folder is gone after it", async () => {
  const folder = runs();
  const harness = fakeHarness([{ name: "ac_profile_import_propose", arguments: PROPOSAL }]);
  const outcome = await findEntries(FILES, harness, folder, going());
  assert.deepEqual(outcome, { kind: "found", proposal: PROPOSAL });
  assert.deepEqual(readdirSync(folder), []);
});

void test("a run whose tools cannot start fails and leaves no folder", async () => {
  const folder = runs();
  const turn = {
    folder: "import-",
    words: { prompt: "", compactPrompt: "", task: "" },
    tools: async () => Promise.reject(new Error("No port is free")),
  };
  await assert.rejects(toolTurn(turn, fakeHarness([]), folder, going()), /No port is free/);
  assert.deepEqual(readdirSync(folder), []);
});

void test("a line the agent copied over two lines of the file is one line, and an empty one is none", async () => {
  const entry = {
    id: "orchard",
    type: "role" as const,
    org: "Orchard Lane",
    title: "Support engineer",
    startDate: "2021",
    endDate: null,
    bullets: ["Wrote the help pages \n people read first.", " \r\n ", "أجابت عن\r\nأسئلة العملاء."],
    skills: [],
    files: ["rana-support.pdf"],
  };
  const proposed = { ...PROPOSAL, entries: [entry] };
  const harness = fakeHarness([{ name: "ac_profile_import_propose", arguments: proposed }]);
  const bullets = ["Wrote the help pages people read first.", "أجابت عن أسئلة العملاء."];
  assert.deepEqual(await findEntries(FILES, harness, runs(), going()), {
    kind: "found",
    proposal: { ...PROPOSAL, entries: [{ ...entry, bullets }] },
  });
});

const proposes = (proposal: ImportProposal) => ({
  name: "ac_profile_import_propose",
  arguments: proposal,
});

void test("a file the agent left out is asked for once more, and what it gave stands if none comes", async () => {
  const [first] = FILES;
  assert.ok(first);
  const [cv] = PROPOSAL.cvs;
  assert.ok(cv);
  const files = [first, { name: "rana-writer.pdf", text: "Rana Example\nWriter, Orchard Lane" }];
  const whole = { ...PROPOSAL, cvs: [cv, { ...cv, file: "rana-writer.pdf", name: "Writer" }] };
  const replies: string[] = [];
  const heard = async (reply: unknown) => void replies.push(JSON.stringify(reply));
  const both = fakeHarness([proposes(PROPOSAL), proposes(whole)], {}, undefined, heard);
  assert.deepEqual(await findEntries(files, both, runs(), going()), {
    kind: "found",
    proposal: whole,
  });
  assert.match(replies[0] ?? "", /rana-writer\.pdf/);
  assert.doesNotMatch(replies[1] ?? "rana-writer.pdf", /rana-writer\.pdf/);
  assert.deepEqual(await findEntries(files, fakeHarness([proposes(PROPOSAL)]), runs(), going()), {
    kind: "found",
    proposal: PROPOSAL,
  });
});

void test("a turn that hands nothing back says so", async () => {
  const outcome = await findEntries(FILES, fakeHarness([]), runs(), going());
  assert.deepEqual(outcome, { kind: "nothing" });
});

void test("a turn that fails before it hands anything back is not called empty", async () => {
  const outcome = await findEntries(FILES, fakeHarness([], { ended: "failed" }), runs(), going());
  assert.deepEqual(outcome, { kind: "refused", reason: "stopped" });
});

void test("a proposal handed back before Codex stopped is kept, as the owner chose", async () => {
  const stopped = new CodexGone({ message: "Codex stopped" });
  const harness = fakeHarness([{ name: "ac_profile_import_propose", arguments: PROPOSAL }], {
    stops: stopped,
  });
  assert.deepEqual(await findEntries(FILES, harness, runs(), going()), {
    kind: "found",
    proposal: PROPOSAL,
  });
});

void test("Codex stopping before a proposal refuses the run, as stopped", async () => {
  const harness = fakeHarness([], { stops: new CodexGone({ message: "Codex stopped" }) });
  assert.deepEqual(await findEntries(FILES, harness, runs(), going()), {
    kind: "refused",
    reason: "stopped",
  });
});

void test("a run Codex refuses over the person's provider names that provider", async () => {
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const harness = fakeHarness([], { fails: new ProviderNotConfirmed(provider) });
  assert.deepEqual(await findEntries(FILES, harness, runs(), going()), {
    kind: "provider",
    provider,
  });
});

void test("the person is asked about each address their Codex settings name", () => {
  const backend = "https://chatgpt.made-up.example/";
  const address = "https://llm.example.com/v1";
  assert.equal(providerLabel({ name: "corp", address }), address);
  assert.equal(providerLabel({ name: "corp", address: null }), "corp");
  const service = "Amazon Bedrock";
  assert.equal(providerLabel({ name: "corp", address: null, service }), service);
  assert.equal(providerLabel({ name: null, address: null, backend }), backend);
  assert.equal(providerLabel({ name: "corp", address, backend }), `${address}\n${backend}`);
  assert.equal(providerLabel({ name: null, address, backend: address }), address);
});

void test("a Stop ends a turn still at work, which stops, and keeps nothing it found", async () => {
  const folder = runs();
  const stop = new AbortController();
  let interrupted = false;
  // The tool has taken the proposal when the person presses Stop, and the turn goes on.
  const released = (signal: AbortSignal) =>
    new Promise<void>((resolve) => {
      signal.addEventListener("abort", () => {
        interrupted = true;
        resolve();
      });
      stop.abort();
    });
  const harness = fakeHarness([{ name: "ac_profile_import_propose", arguments: PROPOSAL }], {
    released,
  });
  assert.deepEqual(await findEntries(FILES, harness, folder, stop.signal), { kind: "cancelled" });
  assert.ok(interrupted, "the turn went on after the Stop");
  assert.deepEqual(readdirSync(folder), []);
});

void test("a Stop before the turn starts runs no turn", async () => {
  const stop = new AbortController();
  stop.abort();
  let told = false;
  const harness = fakeHarness([], {}, () => {
    told = true;
    return Promise.resolve();
  });
  assert.deepEqual(await findEntries(FILES, harness, runs(), stop.signal), { kind: "cancelled" });
  assert.equal(told, false);
});

void test("a Stop while the folder and the tools start runs no turn, and leaves no folder", async () => {
  const folder = runs();
  const stop = new AbortController();
  let told = false;
  const harness = fakeHarness([], { waits: true }, () => {
    told = true;
    return Promise.resolve();
  });
  // The run is making its folder when the person presses Stop.
  const pending = findEntries(FILES, harness, folder, stop.signal);
  stop.abort();
  assert.deepEqual(await pending, { kind: "cancelled" });
  assert.equal(told, false);
  assert.deepEqual(readdirSync(folder), []);
});

void test("a turn asked for after a Stop ends as it begins", async () => {
  const stop = new AbortController();
  const waiting = fakeHarness([], { waits: true });
  // The Stop comes as the turn is asked for, before the run listens for a Stop.
  const harness = {
    runTurn: (turn: HarnessTurn) => {
      stop.abort();
      return waiting.runTurn(turn);
    },
    runSearch: waiting.runSearch,
  };
  assert.deepEqual(await findEntries(FILES, harness, runs(), stop.signal), { kind: "cancelled" });
});

void test("each way Codex can refuse a run has a reason the page can show", () => {
  assert.equal(reasonOf(new CodexNotFound({ message: "spawn codex ENOENT" })), "codexMissing");
  assert.equal(reasonOf(new CodexSignedOut({ inFile: true })), "signedOut");
  assert.equal(reasonOf(new SignInLocked()), "signInLocked");
  assert.equal(reasonOf(new ProviderNotConfirmed({ name: null, address: "x" })), "provider");
  assert.equal(reasonOf(new ServerNameTaken({ name: "applycalm" })), "serverName");
  assert.equal(reasonOf(new CodexGone({ message: "Codex stopped" })), "stopped");
  assert.equal(reasonOf(new ConfigUnread({ message: "made-up setting" })), "stopped");
  assert.equal(reasonOf(new CodexTurnFailed({ message: "Quota exceeded." })), "stopped");
  const limited = new CodexTurnFailed({ message: "Limit", limit: { said: "Limit" } });
  assert.equal(reasonOf(limited), "usageLimit");
  assert.equal(reasonOf(new CodexHomeChanged({ home: "/made-up/side" })), "homeChanged");
  assert.equal(reasonOf(new UnusableHome()), "folderUnusable");
  assert.equal(reasonOf(new AccountFolderChanged()), "accountFolderChanged");
});

void test("an error that is not Codex's is the app's own, and rises", () => {
  assert.throws(() => reasonOf(new TypeError("a bug")), TypeError);
});

const refused = async (limit: { said: string; resetsAt?: string }) => {
  const runTurn = () => Effect.fail(new CodexTurnFailed({ message: "Limit", limit }));
  return findEntries(FILES, { runTurn, runSearch: runTurn }, runs(), going());
};

void test("a run refused at a usage limit says when it resets, where the agent did", async () => {
  const resetsAt = "2026-12-03T14:00:00.000Z";
  const told = { kind: "refused", reason: "usageLimit" };
  assert.deepEqual(await refused({ said: "Limit", resetsAt }), { ...told, resetsAt });
  assert.deepEqual(await refused({ said: "Limit" }), told);
});

const refusal = (step: string) => {
  const runTurn = () => Effect.fail(new CliFailure({ provider: "grok", step }));
  return findEntries(FILES, { runTurn, runSearch: runTurn }, runs(), going());
};

void test("a refusal says at which step a provider's own tool stopped, and nothing else of it", async () => {
  const told = { kind: "refused", reason: "cliFailed" };
  assert.deepEqual(await refusal("startup"), { ...told, step: "startup" });
  assert.deepEqual(await refusal("/Users/rana/.grok"), told);
  assert.deepEqual(await refusal("effort"), { kind: "refused", reason: "cliEffort" });
});
