// The "Open in ApplyCalm" link (ARCHITECTURE §9): any web page can send one, so it carries one job
// address or nothing. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import {
  JOB_BOOKMARK,
  type JobLink,
  jobLinkIn,
  keepLink,
  LINK_SCHEME,
  parseJobLink,
  readJobLink,
  withoutJobLinks,
} from "../../src/shared/job-link.ts";
import { SENT_MAX } from "../../src/shared/sent-job.ts";

const JOB = "https://orchard-lane.example/careers/support?ref=a&lang=ar#apply";
const linkTo = (address: string) => `${LINK_SCHEME}://new?address=${encodeURIComponent(address)}`;
const REFUSED: JobLink = { kind: "refused" };

void test("a link gives the one address it carries, whole", () => {
  assert.deepEqual(readJobLink(linkTo(JOB)), { kind: "address", address: JOB });
  assert.deepEqual(readJobLink(linkTo("http://orchard-lane.example/jobs/7")), {
    kind: "address",
    address: "http://orchard-lane.example/jobs/7",
  });
});

void test("a link reads the same when the system wrote its scheme in capitals or added a slash", () => {
  const rest = `address=${encodeURIComponent(JOB)}`;
  for (const link of [
    `${LINK_SCHEME.toUpperCase()}://new?${rest}`,
    `${LINK_SCHEME}://new/?${rest}`,
  ])
    assert.deepEqual(readJobLink(link), { kind: "address", address: JOB }, link);
});

void test("an address in another alphabet comes out in the letters the network uses", () => {
  const read = readJobLink(linkTo("https://وظائف.example/دعم\u202e"));
  assert.equal(read.kind, "address");
  // A letter that turns the text around, or looks like another, cannot hide in the box.
  assert.match(read.kind === "address" ? read.address : "", /^https:\/\/xn--[\x21-\x7e]+$/);
});

void test("a link that carries anything but one web address is refused", () => {
  for (const address of [
    "",
    "Orchard Lane, support engineer",
    "orchard-lane.example/careers",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<p>job</p>",
    "file:///Users/rana/cv.pdf",
    "/Users/rana/cv.pdf",
    "C:\\Users\\rana\\cv.pdf",
    "applycalm://app/index.html#settings/advanced",
    linkTo(JOB),
    "ftp://orchard-lane.example/job",
    "view-source:https://orchard-lane.example/careers",
    "https://rana@orchard-lane.example/careers",
    "https://rana:secret@orchard-lane.example/careers",
    "https://orchard-lane.example/one https://orchard-lane.example/two",
    "https://orchard-lane.example/one\nhttps://orchard-lane.example/two",
    "https://",
  ])
    assert.deepEqual(readJobLink(linkTo(address)), REFUSED, address);
});

void test("a link that asks for anything but a new application is refused", () => {
  const address = encodeURIComponent(JOB);
  for (const link of [
    "",
    LINK_SCHEME,
    `${LINK_SCHEME}:`,
    `${LINK_SCHEME}://new`,
    `${LINK_SCHEME}://new?`,
    `${LINK_SCHEME}://new?url=${address}`,
    `${LINK_SCHEME}://new?address=${address}&address=${address}`,
    `${LINK_SCHEME}://new?address=${address}&send=1`,
    `${LINK_SCHEME}://new/settings?address=${address}`,
    `${LINK_SCHEME}://settings?address=${address}`,
    `${LINK_SCHEME}://app/index.html?address=${address}`,
    `${LINK_SCHEME}://rana:secret@new?address=${address}`,
    `${LINK_SCHEME}://new:80?address=${address}`,
    `${LINK_SCHEME}://new?address=${address}#send`,
    `${LINK_SCHEME}:new?address=${address}`,
    `applycalm://new?address=${address}`,
    `https://new?address=${address}`,
    JOB,
  ])
    assert.deepEqual(readJobLink(link), REFUSED, link);
});

void test("a link takes an address as long as the box does, and no longer", () => {
  const start = "https://orchard-lane.example/";
  const longest = start.padEnd(SENT_MAX, "a");
  assert.deepEqual(readJobLink(linkTo(longest)), { kind: "address", address: longest });
  assert.deepEqual(readJobLink(linkTo(`${longest}a`)), REFUSED);
  // Two letters that grow past the box's limit once they are written as the network does.
  assert.deepEqual(readJobLink(linkTo(`${start.padEnd(SENT_MAX - 2, "a")}وو`)), REFUSED);
  assert.deepEqual(readJobLink(`${linkTo(JOB)}${"%20".repeat(1_000_000)}`), REFUSED);
});

void test("the words a program started with hold one link, more than one, or none", () => {
  const one = linkTo(JOB);
  const program = "/Applications/ApplyCalm.app/Contents/MacOS/ApplyCalm";
  assert.equal(jobLinkIn([program, "--allow-file-access-from-files", "/Users/rana"]), undefined);
  // Chromium adds switches of its own, and may put them after the link.
  assert.deepEqual(jobLinkIn([program, "--original-process-start-time=1", one, "--flag"]), {
    kind: "address",
    address: JOB,
  });
  assert.deepEqual(jobLinkIn([program, one, one]), REFUSED);
  assert.deepEqual(jobLinkIn([program, linkTo("javascript:alert(1)")]), REFUSED);
  assert.deepEqual(jobLinkIn([program, `${LINK_SCHEME.toUpperCase()}:x`]), REFUSED);
  // The app's own pages and a bare address are no link of this kind.
  assert.equal(jobLinkIn([program, "applycalm://app/index.html#settings", JOB]), undefined);
});

void test("an address that waits stays, and says when another link came after it", () => {
  const first: JobLink = { kind: "address", address: JOB };
  const other: JobLink = { kind: "address", address: "https://kestrel-maps.example/jobs/7" };
  const followed: JobLink = { ...first, later: true };
  assert.deepEqual(keepLink(undefined, first), first);
  assert.deepEqual(keepLink(first, other), followed);
  assert.deepEqual(keepLink(first, REFUSED), followed);
  assert.deepEqual(keepLink(followed, other), followed);
  // A second press on the same page brings nothing new.
  assert.deepEqual(keepLink(first, first), first);
  assert.deepEqual(keepLink(followed, first), followed);
  // The main process kept two while the page loaded.
  assert.deepEqual(keepLink(first, followed), followed);
});

void test("a refused link holds no address, so the next link takes its place", () => {
  const first: JobLink = { kind: "address", address: JOB };
  assert.deepEqual(keepLink(undefined, REFUSED), REFUSED);
  assert.deepEqual(keepLink(REFUSED, REFUSED), REFUSED);
  assert.deepEqual(keepLink(REFUSED, first), first);
});

void test("the app starts itself again with its own words and without the link", () => {
  const words = ["/opt/ApplyCalm/main.js", "--remote-debugging-port=0", linkTo(JOB), "--lang=ar"];
  const own = words.filter((word) => word !== linkTo(JOB));
  assert.deepEqual(withoutJobLinks(words), own);
  assert.deepEqual(withoutJobLinks([...own, `${LINK_SCHEME.toUpperCase()}:x`]), own);
  // Only the link goes. The app's own address and a bare one are no link of this kind.
  assert.deepEqual(withoutJobLinks([JOB, "applycalm://app/index.html"]), [
    JOB,
    "applycalm://app/index.html",
  ]);
});

void test("the page takes a link only as the main process reads one", () => {
  assert.deepEqual(parseJobLink({ kind: "address", address: JOB }), {
    kind: "address",
    address: JOB,
  });
  const followed = { kind: "address", address: JOB, later: true };
  assert.deepEqual(parseJobLink(followed), followed);
  assert.deepEqual(parseJobLink({ kind: "refused" }), REFUSED);
  assert.equal(parseJobLink(null), null);
  for (const raw of [undefined, JOB, { kind: "address" }, { kind: "send", address: JOB }])
    assert.throws(() => parseJobLink(raw));
});

void test("the bookmark hands over the page's address and touches nothing else", () => {
  assert.match(JOB_BOOKMARK, /^javascript:/);
  // Browsers cut a bookmark's address at a space or a line end when it is pasted in some fields.
  assert.doesNotMatch(JOB_BOOKMARK, /[\s"<>]/);
  const read: string[] = [];
  const written: string[] = [];
  const location = {
    get href() {
      read.push("href");
      return JOB;
    },
    set href(next: string) {
      written.push(next);
    },
  };
  // Any other name of the page, such as document, is missing here, so using one would throw.
  const answer: unknown = runInNewContext(JOB_BOOKMARK.slice("javascript:".length), { location });
  // A browser would write a string the bookmark answers over the page.
  assert.equal(answer, undefined);
  assert.deepEqual(read, ["href"]);
  assert.deepEqual(written.map(readJobLink), [{ kind: "address", address: JOB }]);
});
