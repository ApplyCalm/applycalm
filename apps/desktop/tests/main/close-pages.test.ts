// The pages of an application the person deleted, on tabs played by their events. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handedTo } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { closePages } from "../../src/main/close-pages.ts";

const FORM = "https://jobs.example.com/oak/apply";
let made = 9700;

/** A tab on the form, which the person opened by themselves. */
function nobodys() {
  const state = { closed: false };
  const page = {
    id: (made += 1),
    getURL: () => FORM,
    isDestroyed: () => state.closed,
    close: () => void (state.closed = true),
    navigationHistory: {
      getAllEntries: () => [{ url: FORM, title: "" }],
      getActiveIndex: () => 0,
    },
  };
  return page;
}

/** A tab on the form, which application 7 opened. */
function tab() {
  const page = nobodys();
  handedTo(page, 7);
  return page;
}

const stays = ({ id }: { readonly id: number }) => new Error(`Tab ${id} stays`);

void test("a page that can't be emptied leaves none of the others open, and each failure is told", async () => {
  const [one, two, child] = [tab(), tab(), tab()];
  tabOwners.inheritChild(one.id, child.id);
  try {
    const closing = closePages([one, two, child], 7, [], (page) => Promise.reject(stays(page)));
    await assert.rejects(closing, { errors: [stays(one), stays(two)] });
    assert.equal(child.isDestroyed(), true);
  } finally {
    for (const { id } of [one, two, child]) tabOwners.forget(id);
  }
});

void test("a tab the person opened in it goes at once too, whatever page they typed in there", async () => {
  const [first, own, others] = [nobodys(), nobodys(), nobodys()];
  tabOwners.bindPrimary(first.id, 7);
  tabOwners.inheritChild(first.id, own.id);
  tabOwners.markOwn(own.id);
  // It left work before the delete, so no application has its tabs any more.
  tabOwners.leaveOwner(7);
  tabOwners.bindPrimary(first.id, 8);
  tabOwners.inheritChild(first.id, others.id);
  tabOwners.markOwn(others.id);
  try {
    await closePages([first, own, others], 7, [], async () => undefined);
    assert.deepEqual([own.isDestroyed(), others.isDestroyed()], [true, false]);
  } finally {
    for (const { id } of [first, own, others]) tabOwners.forget(id);
  }
});
