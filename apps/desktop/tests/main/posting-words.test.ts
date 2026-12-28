// How the words of a posting are read from its HTML (posting-words.ts), which a stranger wrote.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownIn } from "../../src/main/posting-words.ts";

void test("a script or a style that never ends hides the rest, and one that ends hides itself", () => {
  assert.equal(shownIn("<p>Maps</p><script>say()</script><p>Trees</p>"), "Maps Trees");
  assert.equal(shownIn("<p>Maps</p><style>p { color: red }<p>Trees</p>"), "Maps");
  assert.equal(shownIn("<p>Maps</p><script>say()<p>Trees</p>"), "Maps");
});
