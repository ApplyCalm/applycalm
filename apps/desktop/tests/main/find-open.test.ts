// Opening a page a web search listed and reading it once it has drawn its jobs (ARCHITECTURE §6.6).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import { opensPage, readDrawn } from "../../src/main/find-open.ts";
import type { PageRead } from "../../src/main/find-page.ts";

const LIST = "https://jobs.example.com/list";
const onWeb = () => Promise.resolve(["93.184.216.34"]);
const atHome = () => Promise.resolve(["192.168.1.1"]);

interface Tab {
  readonly loading: boolean;
  readonly failed?: string;
  /** The id of the tab on show. */
  readonly id?: number;
}

function browser(states: readonly (Tab | undefined)[]) {
  const did: string[] = [];
  let at = 0;
  return {
    did,
    open: (address: string) => {
      did.push(address);
      return Promise.resolve(true);
    },
    shown: () => {
      const now = states[Math.min(at++, states.length - 1)];
      if (now === undefined) return undefined;
      const { id = 1, ...tab } = now;
      return { ...tab, tabs: [{ id, address: LIST, title: "" }], shown: 0 };
    },
    reload: () => {
      did.push("reload");
    },
  };
}

void test("a page opens once its load has ended, and one that fails says so", async () => {
  const tab = browser([{ loading: true }, { loading: true }, { loading: false }]);
  assert.equal(await opensPage({ ...tab, resolve: onWeb }, LIST), "opened");
  assert.deepEqual(tab.did, [LIST]);
  const lost = browser([{ loading: true }, { loading: false, failed: "ERR_TIMED_OUT" }]);
  assert.equal(await opensPage({ ...lost, resolve: onWeb }, LIST), "notOpened");
});

void test("a page that never ends loading is read as it is", async () => {
  const slow = browser([{ loading: true }]);
  assert.equal(await opensPage({ ...slow, resolve: onWeb }, LIST, 150), "opened");
});

void test("a page whose last try failed is loaded again", async () => {
  const tab = browser([{ loading: false, failed: "ERR_TIMED_OUT" }, { loading: false }]);
  assert.equal(await opensPage({ ...tab, resolve: onWeb }, LIST), "opened");
  assert.deepEqual(tab.did, [LIST, "reload"]);
});

void test("a page the person left for another tab or application while it loaded is not read", async () => {
  const other = browser([{ loading: true }, { loading: true }, { loading: false, id: 2 }]);
  assert.equal(await opensPage({ ...other, resolve: onWeb }, LIST), "away");
  const away = browser([{ loading: true }, { loading: true }, undefined]);
  assert.equal(await opensPage({ ...away, resolve: onWeb }, LIST), "away");
});

void test("nothing opens off the public web, nor with as many tabs as the browser takes", async () => {
  const tab = browser([{ loading: false }]);
  assert.equal(await opensPage({ ...tab, resolve: atHome }, LIST), "notOpened");
  assert.equal(await opensPage({ ...tab, resolve: onWeb }, "http://127.0.0.1/list"), "notOpened");
  assert.deepEqual(tab.did, []);
  const full = { ...tab, open: () => Promise.resolve(false) };
  assert.equal(await opensPage({ ...full, resolve: onWeb }, LIST), "noTab");
});

const LINKS = new Map([["e3", "https://jobs.example.com/1"]]);
const reads = (tree: readonly string[]): PageRead => ({
  address: LIST,
  title: "Jobs",
  page: listedPage({ address: LIST, tree: tree.join("\n") }, LINKS),
});
const EMPTY = reads(["- main [ref=e1]: Loading"]);
const DRAWN = reads(["- main [ref=e1]:", '  - link "Map Editor" [ref=e3]']);
const PACE = { wait: 1, most: 5000 };

function answers(all: readonly PageRead[]) {
  let at = 0;
  const read = () => Promise.resolve(all[Math.min(at++, all.length - 1)] ?? EMPTY);
  return { read, times: () => at };
}

void test("a list a script draws is read once it stays the same", async () => {
  const page = answers([EMPTY, { refused: "unreadable" }, EMPTY, DRAWN, DRAWN]);
  assert.equal(await readDrawn(page.read, PACE), DRAWN);
  assert.equal(page.times(), 5);
});

void test("a page that asks for a password is read once, and one with no list to the end", async () => {
  const signIn = answers([{ refused: "signIn" }]);
  assert.deepEqual(await readDrawn(signIn.read, PACE), { refused: "signIn" });
  assert.equal(signIn.times(), 1);
  assert.equal(await readDrawn(answers([EMPTY]).read, { wait: 1, most: 20 }), EMPTY);
});
