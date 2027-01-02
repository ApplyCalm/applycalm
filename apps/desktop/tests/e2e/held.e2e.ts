// Forms a page sends with no press of the person's, held for Send it (ARCHITECTURE §4.4), in a
// tab of tab-host.ts. Its forms reach the form server on purpose, so it has a server of its own.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { holdInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const Chose = { answer: Schema.Unknown, actMs: Schema.Number };
const Loaded = { sent: Schema.Boolean, title: Schema.Unknown, ended: Schema.String };
const Committed = Schema.Struct({ url: Schema.String, entries: Schema.Number });
const Moved = Schema.Struct({ end: Schema.String, site: Schema.String, againEnd: Schema.String });
const Frame = Schema.Struct({ path: Schema.String, title: Schema.Unknown, value: Schema.Unknown });
const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({
    sameWindow: Schema.Struct({ ...Chose, ...Loaded, heldTitle: Schema.Unknown }),
    dropped: Schema.Struct({
      value: Schema.Unknown,
      path: Schema.String,
      read: Schema.Boolean,
      ended: Schema.String,
    }),
    newWindow: Schema.Struct({ ...Chose, ...Loaded, committed: Committed }),
    newWindowDropped: Schema.Struct({
      committed: Committed,
      end: Schema.String,
      ended: Schema.String,
    }),
    pressedAfterOpen: Schema.Struct({ end: Schema.Unknown }),
    cancelledAtOpening: Schema.Struct({ closed: Schema.Boolean, linesLeft: Schema.Unknown }),
    namedDropped: Schema.Struct({ end: Schema.String }),
    twoFrames: Schema.Struct({
      named: Schema.Boolean,
      firstSent: Schema.Boolean,
      secondSent: Schema.Boolean,
      first: Frame,
      second: Frame,
    }),
    sentThenNewer: Schema.Struct({ named: Schema.String, olderEnd: Schema.String }),
    stopChanged: Schema.Struct({
      changedSent: Schema.Boolean,
      failed: Schema.Unknown,
      newerEnded: Schema.String,
    }),
    ancestor: Schema.Struct({ childEnd: Schema.String }),
    sentTwice: Schema.Struct({ named: Schema.Boolean }),
    unanswered: Schema.Struct({ end: Schema.String, failed: Schema.Unknown }),
    movedUnanswered: Schema.Struct({ end: Schema.String }),
    movedReceived: Schema.Struct({ end: Schema.String }),
    refused: Schema.Struct({ end: Schema.String }),
    movedNowhere: Moved,
    movedOffReceived: Moved,
    movedWithinThenOff: Moved,
    pressedMovedNowhere: Moved,
    movedThenGone: Schema.Struct({ end: Schema.String }),
    closedOnItsWay: Schema.Struct({ end: Schema.String }),
    movedBackToHttp: Schema.Struct({
      backToHttp: Schema.Array(Schema.Boolean),
      withinHttp: Schema.Array(Schema.Boolean),
    }),
    atLimit: Schema.Unknown,
  }),
);
type Seen = ReturnType<typeof readSeen>;

const ran: Seen[] = [];
before(async () => {
  ran.push(readSeen(await holdInHost(freshFolder("held"), forms.pageUrl("employer"))));
}, LIMIT);

function seen(): Seen {
  const [first] = ran;
  if (first === undefined) throw new Error("The tab host gave nothing");
  return first;
}

const PAGE_POSTED = { handoff: "button_needs_human", pagePosted: true };

void test("a form a page sends in its own window is held, the act answers at once, and Send it sends it", () => {
  const { sameWindow } = seen();
  // The act can answer before the guard sees a form sent in its own window, so its answer is not
  // checked here, as the owner chose on 2026-12-04 (§4.4).
  assert.ok(sameWindow.actMs < 5000, `the act took ${String(sameWindow.actMs)} ms`);
  assert.equal(sameWindow.heldTitle, "Orchard Lane start date");
  assert.deepEqual([sameWindow.sent, sameWindow.title], [true, "Application received"]);
  assert.equal(sameWindow.ended, "sent");
});

void test("a dropped form stays on its page unsent, and the tab reads again", () => {
  assert.deepEqual(seen().dropped, {
    value: "March",
    path: "/choice-posts-here",
    read: true,
    ended: "unsent",
  });
});

void test("a form a page sends to a new window opens a tab that holds it, and Send it sends it there", () => {
  const { newWindow } = seen();
  assert.deepEqual(newWindow.answer, PAGE_POSTED);
  assert.ok(newWindow.actMs < 5000, `the act took ${String(newWindow.actMs)} ms`);
  assert.deepEqual(
    [newWindow.sent, newWindow.title, newWindow.ended],
    [true, "Application received", "sent"],
  );
});

void test("a tab a page opened only to send its form closes when that form is dropped", () => {
  const { newWindowDropped } = seen();
  assert.deepEqual(newWindowDropped.committed, seen().newWindow.committed);
  assert.equal(newWindowDropped.end, "closed");
  assert.equal(newWindowDropped.ended, "unsent");
});

void test("a form a page sends to a new window with no press stays held, whatever the person presses after", () => {
  assert.deepEqual(seen().pressedAfterOpen, { end: "held" });
});

void test("a tab opened only to send a form that no line can show by then closes", () => {
  // Asked as the tab opened, then again as its request came, when the form was cancelled.
  assert.deepEqual(seen().cancelledAtOpening, { closed: true, linesLeft: -1 });
});

void test("a tab a page opened by a name only to send its form closes when that form is dropped", () => {
  assert.equal(seen().namedDropped.end, "closed");
});

void test("a tab holds one form: a newer one from another frame replaces it, and that frame keeps its form", () => {
  const { twoFrames } = seen();
  assert.equal(twoFrames.named, true, "the newer form names the one it replaced");
  assert.deepEqual([twoFrames.firstSent, twoFrames.secondSent], [false, true]);
  assert.deepEqual(twoFrames.first, {
    path: "/choice-posts-here",
    title: "Orchard Lane start date",
    value: "March",
  });
  assert.equal(twoFrames.second.title, "Application received");
});

void test("a form Send it let go is no longer held, so a newer form on its tab replaces none", () => {
  assert.deepEqual(seen().sentThenNewer, { named: "none", olderEnd: "sent" });
});

void test("an older form whose page makes window.stop() do nothing is cancelled all the same", () => {
  const { stopChanged } = seen();
  assert.equal(stopChanged.changedSent, false);
  // Chromium's net::ERR_BLOCKED_BY_CLIENT: the session cancelled the request.
  assert.equal(stopChanged.failed, -20);
  assert.equal(stopChanged.newerEnded, "unsent");
});

void test("a newer form in a frame of the page whose own form is held ends unsent", () => {
  assert.equal(seen().ancestor.childEnd, "unsent");
});

void test("a page that sends its form again while it is held: the newer takes the older's line", () => {
  assert.equal(seen().sentTwice.named, true, "the newer form names the one it replaced");
});

void test("a form Send it let go whose site gives no answer ends with no answer, and reached it once", () => {
  // Chromium's net::ERR_INVALID_HTTP_RESPONSE: the site's answer was not HTTP.
  assert.deepEqual(seen().unanswered, { end: "noAnswer", failed: -370 });
  const unanswered = forms.requests.filter((request) => request.path === "/unanswered");
  assert.equal(unanswered.length, 1);
});

void test("a form Send it let go that its site moves on ends as the new address answers", () => {
  // A 307 sends the same form again, so the first site's answer is not the last.
  assert.deepEqual([seen().movedUnanswered.end, seen().movedReceived.end], ["noAnswer", "sent"]);
  const moved = forms.requests.filter((request) => request.path === "/moved-unanswered");
  assert.equal(moved.length, 1);
});

void test("a form Send it let go whose connection is refused never left this computer, so it ends unsent", () => {
  assert.equal(seen().refused.end, "unsent");
});

void test("a form Send it let go that its site moves on to another site is held again there, and goes on Send it", () => {
  const { port } = new URL(forms.pageUrl("employer"));
  // The first site had the form, so its line ends sent.
  assert.deepEqual(seen().movedOffReceived, {
    end: "sent",
    site: `localhost:${port}`,
    againEnd: "sent",
  });
  const moved = forms.requests.filter((request) => request.path === "/moved-off");
  assert.deepEqual(
    moved.map((request) => request.method),
    ["POST"],
  );
});

void test("a form Send it let go that its site moved on to another site that refuses it is held again there, and ends unsent", () => {
  const { end, site, againEnd } = seen().movedNowhere;
  assert.deepEqual([end, againEnd], ["sent", "unsent"]);
  assert.match(site, /^127\.0\.0\.1:\d+$/);
  assert.notEqual(site, new URL(forms.pageUrl("employer")).host);
});

void test("a press of the person's just before Send it does not let a form its site moves to another site go there", () => {
  const { end, site, againEnd } = seen().pressedMovedNowhere;
  assert.deepEqual([end, againEnd], ["sent", "unsent"]);
  assert.equal(site, seen().movedNowhere.site);
});

void test("a form its site moves on within itself and then to another site is held again at the other site", () => {
  const { end, site, againEnd } = seen().movedWithinThenOff;
  assert.deepEqual([end, againEnd], ["sent", "unsent"]);
  assert.equal(site, seen().movedNowhere.site);
});

void test("a form Send it let go that its site had and moved on within the site, which then refuses it, ends with no answer", () => {
  assert.equal(seen().movedThenGone.end, "noAnswer");
});

void test("a form Send it let go whose tab closes before its site answers ends with no answer", () => {
  assert.equal(seen().closedOnItsWay.end, "noAnswer");
});

void test("a form Send it let go that its site moves to https goes back to http only on a Send it", () => {
  assert.deepEqual(seen().movedBackToHttp, {
    backToHttp: [true, false],
    withinHttp: [true, true],
  });
});

void test("with every tab taken, a form the agent's act sends to a new window is held in one tab more, and nothing else gets one", () => {
  assert.deepEqual(seen().atLimit, {
    answer: PAGE_POSTED,
    again: PAGE_POSTED,
    tabs: 1,
    window: false,
    title: "Application received",
    ended: "sent",
  });
});

void test("only the forms Send it let go reached the server", () => {
  assert.equal(forms.requests.filter((request) => request.submit).length, 7);
});

void test("the app never came to the front while the tests ran", neverInFront);
