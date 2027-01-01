// How the words of a posting are read from its HTML (posting-words.ts), which a stranger wrote.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownIn, showsWords } from "../../src/main/posting-words.ts";

void test("a paragraph ends the hidden one before it, however its tag is written", () => {
  for (const [opens, closes] of [
    ["<p>", "</p>"],
    ["<P>", "</P>"],
  ])
    assert.equal(shownIn(`<p hidden>Old${opens}Required${closes}`), "Required");
  assert.equal(shownIn("<P HIDDEN>Old</P><P>Required</P>"), "Required");
});

void test("a hidden paragraph nobody closed ends at the next block, and at the end of its own", () => {
  for (const tag of ["div", "h3", "H3", "ul", "SECTION", "table", "dl"])
    assert.equal(shownIn(`<p hidden>Old<${tag}>Required</${tag}>`), "Required", tag);
  assert.equal(shownIn("<div><p hidden>Old</div>Required"), "Required");
  assert.equal(shownIn("<ul><li><p hidden>Old<li>Required</ul>"), "Required");
  assert.equal(shownIn("<p hidden>Old <b>and</b><br>older <i>words</i></p>Required"), "Required");
});

void test("a tag kept in a template or a button ends no hidden paragraph around it", () => {
  for (const tag of ["template", "button", "object", "noscript"]) {
    const page = `<p hidden><${tag}><P>Old</P><div>Old</div></${tag}>Old</p><p>Required</p>`;
    assert.equal(shownIn(page), "Required", tag);
  }
});

void test("words that a page breaks over two lines or holds together are the same words", () => {
  for (const between of [" ", "<br>", "&nbsp;", "\n ", "</p><p>", "<!-- by the site --> "])
    assert.equal(showsWords(`<p>No longer${between}open</p>`, "no longer open"), true, between);
  assert.equal(showsWords("<p>No longer<b>open</b></p>", "no longer open"), false);
  assert.equal(showsWords("<template>No longer<br>open</template>", "no longer open"), false);
});

void test("a posting can spell its closing notice with HTML character references", () => {
  for (const gap of ["&#160;", "&#xA0;", "&#XA0;", "&#32;"])
    assert.ok(showsWords(`<p>No longer${gap}open</p>`, "no longer open"), gap);
  assert.equal(shownIn("It&#8217;s &ndash; it&rsquo;s"), "It’s – it’s");
  // A browser reads 128 to 159 as the signs of Windows, which older pages wrote.
  assert.equal(shownIn("It&#146;s &#147;closed&#x94; &mdash; &hellip;"), "It’s “closed” — …");
  assert.equal(shownIn("&#x110000; &#xD800; &#0; &amp;#39;"), "� � � &#39;");
});

void test("a script or a style that never ends hides the rest, and one that ends hides itself", () => {
  assert.equal(shownIn("<p>Maps</p><script>say()</script><p>Trees</p>"), "Maps Trees");
  assert.equal(shownIn("<p>Maps</p><style>p { color: red }<p>Trees</p>"), "Maps");
  assert.equal(shownIn("<p>Maps</p><script>say()<p>Trees</p>"), "Maps");
});
