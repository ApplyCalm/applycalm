// The line a screen reader hears names only the providers whose status a check changed.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderStatus } from "../../../../src/renderer/settings/providers/provider-words.ts";
import { newsAfter, NO_NEWS } from "../../../../src/renderer/settings/providers/row-news.ts";

const row = (key: string, status: ProviderStatus, last?: ProviderStatus) => ({ key, status, last });

void test("only a changed status is news, and it stays until the next round of checks", () => {
  const asked = newsAfter(NO_NEWS, [
    row("grok", "found", "found"),
    row("opencode", "found", "found"),
    row("claude", "checking"),
  ]);
  assert.equal(asked.changed.size, 0);
  const one = newsAfter(asked, [
    row("grok", "found"),
    row("opencode", "error"),
    row("claude", "checking"),
  ]);
  assert.deepEqual([...one.changed], [["opencode", "error"]]);
  // Claude Code answers for the first time, which tells of no change.
  const all = newsAfter(one, [
    row("grok", "found"),
    row("opencode", "error"),
    row("claude", "found"),
  ]);
  assert.deepEqual([...all.changed], [["opencode", "error"]]);
  const again = newsAfter(all, [
    row("grok", "found", "found"),
    row("opencode", "checking", "error"),
    row("claude", "found", "found"),
  ]);
  assert.equal(again.changed.size, 0);
  const back = newsAfter(again, [
    row("grok", "found"),
    row("opencode", "found"),
    row("claude", "found"),
  ]);
  assert.deepEqual([...back.changed], [["opencode", "found"]]);
});

void test("a look that finds nothing new keeps the same news, so the page can stop there", () => {
  const rows = [row("grok", "found", "found"), row("opencode", "checking")];
  const asked = newsAfter(NO_NEWS, rows);
  assert.equal(newsAfter(asked, rows), asked);
});
