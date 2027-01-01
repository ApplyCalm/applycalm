// The other computer as the page has it, against a stand-in for the bridge to the main process.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import { BridgeLink } from "../../../src/renderer/other/bridge-link.ts";
import { otherJobRoute } from "../../../src/renderer/other/other-route.ts";
import { answers as drafts } from "../../../src/renderer/workspace/answer-draft.ts";
import type {
  ComputerAnswer,
  ComputerChange,
  ComputerTabs,
  OtherComputer,
  PairedComputer,
} from "../../../src/shared/other-computer.ts";

const NEED = {
  application: "7",
  company: "Harbour Lane Books",
  role: "Shop manager",
  kind: "question",
  key: "question 1",
} as const;
const PAIRED: PairedComputer = {
  state: "paired",
  connection: "open",
  opened: 1,
  name: "Reading room",
  host: "192.168.4.20",
  waiting: [NEED],
  old: false,
};

const TABS: ComputerTabs = {
  opened: 1,
  said: {
    type: "browserState",
    tabs: [{ id: 4, application: "7", title: "Apply", address: "https://harbour.example/apply" }],
    shown: [{ tab: 4, canGoBack: false, canGoForward: false, loading: false }],
  },
};

/** The bridge, with every read of the view and every question held until the test answers it. */
function bridge() {
  const reads: ((view: OtherComputer) => void)[] = [];
  const asked: unknown[] = [];
  const said: unknown[] = [];
  const told: {
    view: () => void;
    job: (change: ComputerChange) => void;
    tabs: (tabs: ComputerTabs) => void;
  } = { view: () => {}, job: () => {}, tabs: () => {} };
  let answer: ComputerAnswer = { state: "done", value: true };
  let outdated = 0;
  return {
    reads,
    asked,
    said,
    told,
    answers: (next: ComputerAnswer) => void (answer = next),
    outdated: () => outdated,
    link: new BridgeLink({
      getOtherComputer: () => new Promise((resolve) => reads.push(resolve)),
      askComputer: async (ask) => {
        asked.push(ask);
        return answer;
      },
      tellComputer: async (message) => void said.push(message),
      computerOutdated: async () => void (outdated += 1),
      onOtherComputer: (listener) => {
        told.view = listener;
        return () => {};
      },
      onComputerJob: (listener) => {
        told.job = listener;
        return () => {};
      },
      onComputerTabs: (listener) => {
        told.tabs = listener;
        return () => {};
      },
    }),
  };
}
const settled = () => new Promise((resolve) => setImmediate(resolve));

void test("the page shows the last view it asked for, and hears what waits there", async () => {
  const { link, reads, told } = bridge();
  const heard: FromComputer[] = [];
  let changes = 0;
  link.listen(() => void (changes += 1));
  link.onMessage((message) => heard.push(message));
  assert.deepEqual([link.view(), link.isOpen()], [{ state: "starting" }, false]);

  told.view();
  const [first, second] = reads;
  second?.(PAIRED);
  await settled();
  // The read before it ends later, and is older.
  first?.({ state: "alone", removed: false });
  await settled();
  assert.deepEqual([link.view(), link.isOpen(), changes], [PAIRED, true, 1]);
  assert.deepEqual(heard, [{ type: "needsYou", waiting: [NEED] }]);

  told.job({ type: "jobChanged", application: "7" });
  assert.deepEqual(heard.at(-1), { type: "jobChanged", application: "7" });
});

void test("a computer that is away is not open, and one that said nothing tells nothing", async () => {
  const { link, reads, told } = bridge();
  reads[0]?.(PAIRED);
  await settled();
  assert.equal(link.isOpen(), true);
  const heard: FromComputer[] = [];
  link.onMessage((message) => heard.push(message));
  const away = {
    state: "paired",
    connection: "away",
    opened: 1,
    host: "192.168.4.20",
    old: true,
  } as const;
  told.view();
  reads[1]?.(away);
  await settled();
  assert.deepEqual([link.view(), link.isOpen(), heard], [away, false, []]);
});

void test("only what a page here has a button for is asked", async () => {
  const { link, asked, answers, outdated } = bridge();
  assert.deepEqual(await link.ask("getJob", "7"), { state: "done", value: true });
  answers({ state: "unknown" });
  assert.deepEqual(await link.ask("stopJob", "7"), { state: "unknown" });
  for (const name of ["startJob", "renamePhone"] as const)
    assert.deepEqual(await link.ask(name, { application: "7" }), { state: "refused" });
  assert.deepEqual(asked, [
    { name: "getJob", input: "7" },
    { name: "stopJob", input: "7" },
  ]);
  link.outdated();
  assert.equal(outdated(), 1);
});

void test("what it says of its tabs counts once the page knows of that connection", async () => {
  const { link, reads, said, told } = bridge();
  const heard: FromComputer[] = [];
  const order: string[] = [];
  link.listen(() => order.push(link.isOpen() ? "open" : "lost"));
  link.onMessage((message) => {
    heard.push(message);
    order.push(message.type);
  });
  // The other computer names its tabs while the page still reads that it is there.
  told.tabs(TABS);
  link.tell({ type: "unwatch" });
  assert.deepEqual([heard, said], [[], []]);
  reads[0]?.({ ...PAIRED, waiting: [] });
  await settled();
  assert.deepEqual(order, ["open", "needsYou", "browserState"]);

  const control = { type: "control", tab: 4, yours: true, locked: null } as const;
  told.tabs({ opened: 1, said: control });
  // What is left of an earlier connection, or comes before the page knows of the next one.
  told.tabs({ opened: 2, said: { type: "unwatched", tab: 4 } });
  assert.deepEqual(heard.at(-1), control);
  link.tell({ type: "watch", tab: 4, width: 900, height: 700 });
  assert.deepEqual(said, [{ type: "watch", tab: 4, width: 900, height: 700 }]);
});

void test("a connection that came back between two looks was lost all the same", async () => {
  const { link, reads, told } = bridge();
  const order: string[] = [];
  link.listen(() => order.push(link.isOpen() ? "open" : "lost"));
  link.onMessage(({ type }) => order.push(type));
  reads[0]?.({ ...PAIRED, waiting: [] });
  await settled();
  told.tabs({ ...TABS, opened: 2 });
  told.view();
  reads[1]?.({ ...PAIRED, waiting: [], opened: 2 });
  await settled();
  assert.deepEqual(order, ["open", "needsYou", "lost", "open", "needsYou", "browserState"]);
  // The next look finds the same connection.
  told.view();
  reads[2]?.({ ...PAIRED, waiting: [], opened: 2 });
  await settled();
  assert.deepEqual(order.slice(6), ["open", "needsYou"]);
});

void test("what the person wrote for one computer is gone once this one left it", async () => {
  const { reads, told } = bridge();
  const key = `${otherJobRoute("7")}/3`;
  const own = "7/3";
  for (const one of [key, own]) drafts.change(one, () => ({ text: "Mornings", save: false }));
  reads[0]?.({ ...PAIRED, connection: "away", old: true });
  await settled();
  assert.equal(drafts.get(key)?.text, "Mornings");

  // Another computer can have a question 3 of an application 7 too.
  told.view();
  reads[1]?.({ state: "alone", removed: false });
  await settled();
  assert.equal(drafts.get(key), undefined);
  // This computer's own application 7 keeps its draft.
  assert.equal(drafts.get(own)?.text, "Mornings");
});

void test("the tabs of a computer the person forgot are forgotten too", async () => {
  const { link, reads, told } = bridge();
  const heard: string[] = [];
  link.onMessage(({ type }) => heard.push(type));
  reads[0]?.({ ...PAIRED, waiting: [] });
  await settled();
  told.tabs(TABS);
  told.view();
  reads[1]?.({ state: "alone", removed: false });
  await settled();
  // The next one's first connection has the same number.
  told.view();
  reads[2]?.({ ...PAIRED, waiting: [] });
  await settled();
  assert.deepEqual(heard, ["needsYou", "browserState", "needsYou"]);
});
