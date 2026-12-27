// The folders of Working on, one for each job search. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  movedBefore,
  searchFolders,
  searchOf,
  shownOrder,
} from "../../../src/renderer/frame/search-groups.ts";
import type { ThreadState } from "../../../src/shared/threads.ts";

const row = (
  id: string,
  state: { readonly pinned?: boolean; readonly snoozed?: boolean } = {},
) => ({
  id,
  pinned: state.pinned ?? false,
  snoozed: state.snoozed ?? false,
});
const state = (applicationId: string, searchId: string | null): ThreadState => ({
  applicationId,
  pinned: false,
  snoozedUntil: null,
  settledAt: null,
  searchId,
  name: null,
});
const agent = { account: null, model: null, effort: null, serviceTier: null };
const BACKEND = { id: "1", name: "Backend, remote", agent, ownAgent: false, look: null };
const DESIGN = { id: "2", name: "وظائف التصميم", agent, ownAgent: false, look: null };
const MAPS = { id: "3", name: "Maps in Leeds", agent, ownAgent: false, look: null };
const threads = [state("10", "2"), state("11", null), state("12", "1"), state("14", "1")];

void test("each search holds its rows in the list's order, and the rest stand in none", () => {
  const folders = searchFolders(
    [row("14"), row("10"), row("11"), row("12"), row("13")],
    [BACKEND, DESIGN, MAPS],
    threads,
  );
  assert.deepEqual(
    folders?.map(({ search, rows }) => [search?.name, rows.map(({ id }) => id)]),
    [
      ["Backend, remote", ["14", "12"]],
      ["وظائف التصميم", ["10"]],
      ["Maps in Leeds", []],
      [undefined, ["11", "13"]],
    ],
  );
});

void test("a pinned or a snoozed row stands in no folder", () => {
  const folders = searchFolders(
    [row("14", { pinned: true }), row("12"), row("11", { snoozed: true })],
    [BACKEND],
    threads,
  );
  assert.deepEqual(
    folders?.map(({ search, rows }) => [search?.id, rows.map(({ id }) => id)]),
    [["1", ["12"]]],
  );
});

void test("with no search, or before they are read, there are no folders", () => {
  assert.equal(searchFolders([row("10")], [], threads), undefined);
  assert.equal(searchFolders([row("10")], undefined, threads), undefined);
  assert.equal(searchOf(undefined, "10"), null);
  assert.equal(searchOf(threads, "10"), "2");
});

void test("the shortcuts follow the rows as the sidebar shows them, without the ones folded away", () => {
  const rows = [
    row("9", { pinned: true }),
    ...["10", "11", "12", "14"].map((id) => row(id)),
    row("13", { snoozed: true }),
  ];
  const order = (folded: string | undefined, openId?: string) =>
    shownOrder(
      rows,
      searchFolders(rows, [BACKEND, DESIGN], threads)?.map((folder) => ({
        ...folder,
        open: folder.search?.id !== folded,
      })),
      openId,
    ).map(({ id }) => id);
  assert.deepEqual(order("none"), ["9", "12", "14", "10", "11", "13"]);
  assert.deepEqual(order("1"), ["9", "10", "11", "13"]);
  assert.deepEqual(order("1", "14"), ["9", "14", "10", "11", "13"]);
  assert.equal(shownOrder(rows, undefined, undefined), rows);
});

void test("a search moves one place, and the first and the last have an end they can't pass", () => {
  const all = [BACKEND, DESIGN, MAPS];
  assert.equal(movedBefore(all, "1", "up"), undefined);
  assert.deepEqual(movedBefore(all, "3", "up"), { before: "2" });
  assert.deepEqual(movedBefore(all, "1", "down"), { before: "3" });
  assert.deepEqual(movedBefore(all, "2", "down"), { before: null });
  assert.equal(movedBefore(all, "3", "down"), undefined);
  assert.equal(movedBefore(all, "9", "down"), undefined);
});
