import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewPage, type Taken } from "./review-page.ts";

const CHANGED = "not the approved picture: 3487 pixels differ, from (34, 41) to (293, 73)";
const taken: Taken[] = [
  { name: "workspace/kestrel-ar-dark-smallest", fault: "no approved picture yet", approved: false },
  { name: "applications-en-light-usual", fault: undefined, approved: true },
  { name: "applications-en-light-smallest", fault: CHANGED, approved: true },
  { name: "applications-ar-light-smallest", fault: CHANGED, approved: true },
  { name: "error-lost/answers-en-dark-usual", fault: "no approved picture yet", approved: false },
];
const page = reviewPage({ taken, expected: 5, approvedFolder: "../../../../docs/design/approved" });

/** How many times `part` stands in the page. */
const count = (part: string) => page.split(part).length - 1;

void test("the page shows each picture that waits and none that is approved", () => {
  assert.equal(count("<figure"), 4);
  assert.equal(count('src="applications-en-light-usual.png"'), 0);
  assert.match(page, /5 pictures.*4 wait.*2 differ.*2 have none/s);
});

void test("the page groups the pictures by screen, each screen under its own heading", () => {
  const headings = [...page.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((match) => match[1]);
  assert.deepEqual(headings, ["workspace/kestrel", "applications", "error-lost/answers"]);
  const applications = page.slice(page.indexOf(">applications</h2>"));
  // English comes before Arabic, as the pass takes them.
  assert.ok(
    applications.indexOf("applications-en-light-smallest.png") <
      applications.indexOf("applications-ar-light-smallest.png"),
  );
});

void test("a changed picture stands beside its approved one, with the two laid over each other", () => {
  const approved = "../../../../docs/design/approved/applications-en-light-smallest.webp";
  // Once beside the new picture, and once under it where the page shows what changed.
  assert.equal(count(`src="${approved}"`), 2);
  assert.equal(count('src="applications-en-light-smallest.png"'), 2);
  assert.match(page, /3487 pixels differ, from \(34, 41\) to \(293, 73\)/);
});

void test("a picture with no approved one stands alone", () => {
  assert.equal(count('src="workspace/kestrel-ar-dark-smallest.png"'), 1);
  assert.equal(count("workspace/kestrel-ar-dark-smallest.webp"), 0);
});

void test("each picture has its size, so the page loads only those in view", () => {
  assert.match(page, /src="applications-en-light-smallest.png"[^>]*width="960" height="640"/);
  assert.match(page, /src="error-lost\/answers-en-dark-usual.png"[^>]*width="1280" height="800"/);
  assert.equal(count("<img"), count('loading="lazy"'));
});

void test("a run that took fewer pictures than the pass has says so", () => {
  const short = reviewPage({ taken, expected: 616, approvedFolder: "approved" });
  assert.match(short, /took 5 of its 616 pictures/);
  assert.doesNotMatch(page, /of its/);
});

void test("the words of a name or a fault cannot become markup", () => {
  const odd = reviewPage({
    taken: [{ name: 'a"<b>-en-light-usual', fault: "<script>", approved: false }],
    expected: 1,
    approvedFolder: "approved",
  });
  for (const raw of ["<script>", "<b>", '"<b']) assert.equal(odd.includes(raw), false, raw);
});

void test("the screens stand in the order the pass took them, whichever picture came in first", () => {
  const mixed: Taken[] = [
    { name: "first-en-light-usual", fault: undefined, approved: true },
    { name: "second-en-light-usual", fault: CHANGED, approved: true },
    { name: "first-ar-dark-usual", fault: CHANGED, approved: true },
  ];
  const ordered = reviewPage({ taken: mixed, expected: 3, approvedFolder: "approved" });
  const headings = [...ordered.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((match) => match[1]);
  assert.deepEqual(headings, ["first", "second"]);
});

void test("a link names a file beside the page, whatever the picture's name holds", () => {
  const name = "javascript:alert(1)//a#b?c-en-light-usual";
  const odd = reviewPage({
    taken: [{ name, fault: CHANGED, approved: true }],
    expected: 1,
    approvedFolder: "../approved",
  });
  const links = [...odd.matchAll(/ (?:src|href)="([^"]+)"/g)].flatMap(([, link]) =>
    link === undefined || link.startsWith("#") ? [] : [link],
  );
  const now = "javascript%3Aalert(1)/a%23b%3Fc-en-light-usual.png";
  const approved = "../approved/javascript%3Aalert(1)/a%23b%3Fc-en-light-usual.webp";
  // Each picture once in its panel, once as that panel's link and once where the two are laid over each other.
  assert.deepEqual(links.toSorted(), [approved, approved, approved, now, now, now]);
});

void test("a name that is not a picture's is refused", () => {
  assert.throws(
    () =>
      reviewPage({
        taken: [{ name: "workspace", fault: "x", approved: false }],
        expected: 1,
        approvedFolder: "a",
      }),
    /workspace/,
  );
});
