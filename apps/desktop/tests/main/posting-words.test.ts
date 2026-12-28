// How the words of a posting are read from its HTML (posting-words.ts), which a stranger wrote.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownIn } from "../../src/main/posting-words.ts";

/** The quickest of five reads of `text`, so what else the computer does hides nothing. */
function quickest(text: string): number {
  const times = Array.from({ length: 5 }, () => {
    const from = performance.now();
    shownIn(text);
    return performance.now() - from;
  });
  return Math.min(...times);
}

void test("the time to read a text grows with its length, also where no script in it ends", () => {
  for (const opens of ["<script ", "<style>", "<!--"]) {
    const [short, long] = [4_000, 16_000].map((times) => quickest(opens.repeat(times)));
    assert.ok(short !== undefined && long !== undefined);
    // Four times the text took sixteen times as long before.
    assert.ok(
      long < Math.max(short, 0.5) * 10,
      `${opens}: ${String(short)} and ${String(long)} ms`,
    );
  }
});

void test("a script or a style that never ends hides the rest, and one that ends hides itself", () => {
  assert.equal(shownIn("<p>Maps</p><script>say()</script><p>Trees</p>"), "Maps Trees");
  assert.equal(shownIn("<p>Maps</p><style>p { color: red }<p>Trees</p>"), "Maps");
  assert.equal(shownIn("<p>Maps</p><script>say()<p>Trees</p>"), "Maps");
});
