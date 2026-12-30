// Whose page each tab shows (ARCHITECTURE §4.5), on a tab played by its history and its events.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import {
  agentWorksOn,
  crashStops,
  followPages,
  handedTo,
  inheritPage,
  lastOpened,
  openedNoPage,
  opensPage,
  ownPage,
  pageEmptied,
  pageUser,
  readableFor,
} from "../src/page-owners.ts";
import { tabOwners } from "../src/tab-owners.ts";

const APPLY = "https://jobs.example.com/oak/apply";
const REVIEW = "https://jobs.example.com/oak/apply/review";
const OTHER = "https://careers.example.org/fern?id=13";
const BLANK = "about:blank";
let made = 0;

/** A tab whose history holds the addresses it went to, as Chromium's does. */
class Tab extends EventEmitter {
  readonly id = (made += 1);
  entries = [{ url: BLANK, title: "" }];
  active = 0;
  destroyed = false;
  readonly isDestroyed = () => this.destroyed;
  readonly navigationHistory = {
    getAllEntries: () => {
      if (this.destroyed) throw new TypeError("Object has been destroyed");
      return this.entries;
    },
    getActiveIndex: () => this.active,
  };
  getURL = () => this.entries[this.active]?.url ?? "";
  /** A load of `url` starts, and the site sends it on to each of `sentOn`. */
  starts(url: string, ...sentOn: string[]): this {
    this.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    for (const next of sentOn)
      this.emit("did-redirect-navigation", { url: next, isMainFrame: true });
    return this;
  }
  /** ApplyCalm opens `url` for `by`, and the page there shows. */
  opens(url: string, by: "agent" | "person", replaces = false): void {
    opensPage(this, url, by);
    this.starts(url).goes(url, replaces);
  }
  /** The page goes on to `url`, as by a link, or in place of its own address. */
  goes(url: string, replaces = false): void {
    if (!replaces) this.active += 1;
    this.entries = [...this.entries.slice(0, this.active), { url, title: "" }];
    this.emit("did-navigate", {}, url);
  }
  back(by = -1): void {
    this.active += by;
    this.emit("did-navigate", {}, this.getURL());
  }
}

/** A tab of application `owner`, whose agent opened its form there. */
function filling(owner: number): Tab {
  const tab = new Tab();
  followPages(tab);
  tabOwners.bindPrimary(tab.id, owner);
  tab.opens(APPLY, "agent");
  return tab;
}

void test("every page an application's form leads to stays its own, also once it left work", () => {
  const tab = filling(1);
  tab.goes(REVIEW);
  tabOwners.forgetOwner(1);
  assert.equal(ownPage(tab, 1, []), true);
  assert.equal(ownPage(tab, 2, []), false);
});

void test("a job page its site sent the tab on to, with a slash at its end, is the job's", () => {
  const tab = new Tab();
  followPages(tab);
  tabOwners.bindPrimary(tab.id, 1);
  const roles = "https://jobs.example.com/roles/4021/";
  opensPage(tab, "https://jobs.example.com/j/4021", "agent");
  tab.starts("https://jobs.example.com/j/4021", roles).goes(roles);
  assert.equal(ownPage(tab, 1, ["https://jobs.example.com/j/4021"]), true);
  assert.equal(ownPage(tab, 2, []), false);
});

void test("a turn reads no page of another application until its own opens", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  // The form of the first goes on by itself while the second starts.
  tab.goes(REVIEW);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [true, false]);
  opensPage(tab, OTHER, "agent");
  assert.equal(readableFor(tab, 2), false);
  tab.starts(OTHER).goes(OTHER);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, true]);
  assert.equal(ownPage(tab, 1, []), false);
});

void test("a move the page before had begun shows a page of its own, not of the one opening", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  tab.starts(REVIEW);
  opensPage(tab, OTHER, "agent");
  tab.goes(REVIEW);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [true, false]);
  tab.starts(OTHER).goes(OTHER);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, true]);
});

void test("a move of the page's own in place of the one opening shows a page of its own", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  opensPage(tab, OTHER, "agent");
  tab.starts(OTHER).starts(APPLY, REVIEW).goes(REVIEW);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [true, false]);
});

void test("an address Chromium writes another way is the one opened, and the job's own", () => {
  const link = "https://careers.example.org/fern|oak^1";
  const tab = new Tab();
  followPages(tab);
  tabOwners.bindPrimary(tab.id, 1);
  opensPage(tab, link, "person");
  tab.starts("https://careers.example.org/fern%7Coak%5E1");
  tab.goes("https://careers.example.org/fern%7Coak%5E1");
  assert.equal(readableFor(tab, 1), true);
  assert.equal(ownPage(tab, 1, [link]), true);
});

void test("Back brings the page of the application before, and Forward the other's", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  tab.opens(OTHER, "agent");
  // The tab's name drops the empty page it began with.
  tab.entries.shift();
  tab.active -= 1;
  tab.back();
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [true, false]);
  tab.back(1);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, true]);
  // Back to a page whose site sends the tab on is no one's, as the app cannot tell.
  tab.back();
  tab.active = 1;
  tab.emit("did-navigate", {}, OTHER);
  tab.entries = [{ url: "https://jobs.example.com/login", title: "" }, ...tab.entries.slice(1)];
  tab.back();
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, false]);
});

void test("a page the person took the tab to is not the application's to close", () => {
  const tab = filling(1);
  tab.opens(OTHER, "person");
  tab.goes("https://careers.example.org/fern/apply");
  assert.equal(ownPage(tab, 1, [APPLY]), false);
  // Its next turn may read it, as the person hands the tab back with it.
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [true, false]);
  agentWorksOn(tab);
  assert.equal(ownPage(tab, 1, []), true);
});

void test("the person's reload of the application's page leaves it the application's", () => {
  const tab = filling(1);
  tab.opens(APPLY, "person", true);
  assert.equal(ownPage(tab, 1, []), true);
});

void test("an address that opened nothing gives the tab to no one", () => {
  for (const nothing of ["did-stop-loading", "will-prevent-unload"]) {
    const tab = filling(1);
    opensPage(tab, OTHER, "person");
    tab.emit(nothing);
    tab.goes(REVIEW);
    assert.equal(ownPage(tab, 1, []), true, nothing);
  }
});

void test("a load that failed shows no page of the application before", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  opensPage(tab, OTHER, "agent");
  tab.starts(OTHER);
  tab.emit("did-fail-load", {}, -3, "ERR_ABORTED", APPLY, true);
  assert.equal(readableFor(tab, 2), false);
  tab.active += 1;
  tab.entries = [...tab.entries, { url: OTHER, title: "" }];
  tab.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", OTHER, true);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, true]);
});

void test("a page on its way is judged by who opens it", () => {
  const tab = filling(1);
  opensPage(tab, OTHER, "person");
  assert.equal(ownPage(tab, 1, []), false);
  opensPage(tab, REVIEW, "agent");
  assert.equal(ownPage(tab, 1, []), true);
});

void test("a tab of no application closes at the job's full address alone", () => {
  const link = "https://careers.example.org/fern?id=12";
  const arabic = "https://careers.example.org/وظائف?id=12";
  const tab = new Tab();
  followPages(tab);
  const at = (address: string) => {
    tab.opens(address, "person");
    return ownPage(tab, 1, [link, arabic]);
  };
  assert.equal(at(link), true);
  assert.equal(at(OTHER), false);
  assert.equal(at("https://careers.example.org/fern"), false);
  assert.equal(at(new URL(arabic).href), true);
  assert.equal(at("https://careers.example.org/وظائف?id=13"), false);
  assert.equal(at("https://careers.example.org/وظائف/محاسب"), false);
});

void test("another application's page stays, also at the same job link", () => {
  const tab = filling(2);
  assert.equal(ownPage(tab, 1, [APPLY]), false);
});

void test("Hand back gives an application the page the person opened, and no other's", () => {
  const tab = new Tab();
  followPages(tab);
  tab.opens(APPLY, "person");
  assert.equal(readableFor(tab, 3), false);
  handedTo(tab, 3);
  assert.equal(readableFor(tab, 3), true);
  const others = filling(1);
  handedTo(others, 3);
  assert.deepEqual([readableFor(others, 1), readableFor(others, 3)], [true, false]);
});

void test("a Hand back that has to wait after all gives no page, nor one the site led to since", () => {
  for (const moves of [false, true]) {
    const tab = new Tab();
    followPages(tab);
    tab.opens(APPLY, "person");
    const takesBack = handedTo(tab, 3);
    if (moves) tab.goes(REVIEW);
    assert.equal(readableFor(tab, 3), true);
    takesBack();
    assert.equal(readableFor(tab, 3), false);
  }
  const closed = new Tab();
  followPages(closed);
  closed.opens(APPLY, "person");
  const none = handedTo(closed, 3);
  closed.destroyed = true;
  none();
  const own = filling(1);
  handedTo(own, 1)();
  assert.equal(readableFor(own, 1), true, "the page its agent opened stays its own");
});

void test("a page the person opens where no turn worked is not the application's until Hand back", () => {
  const tab = new Tab();
  followPages(tab);
  tabOwners.bindPersons(tab.id, 1);
  tab.opens(OTHER, "person");
  assert.equal(readableFor(tab, 1), false);
  // A turn that takes the tab reads the page no sooner.
  tabOwners.bindPrimary(tab.id, 1);
  assert.equal(readableFor(tab, 1), false);
  handedTo(tab, 1);
  assert.equal(readableFor(tab, 1), true);
});

void test("a page the person opens where no turn worked shows in the application it was opened in", () => {
  const tab = Object.assign(new Tab(), { isCrashed: () => false });
  followPages(tab);
  tabOwners.bindPersons(tab.id, 1);
  tab.opens(OTHER, "person");
  tab.goes(REVIEW);
  tabOwners.bindPrimary(tab.id, 2);
  assert.equal(pageUser(tab), 1, "also once another application's turn took the tab");
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, false]);
  const nobodys = Object.assign(new Tab(), { isCrashed: () => false });
  followPages(nobodys);
  nobodys.opens(OTHER, "person");
  assert.equal(pageUser(nobodys), undefined);
});

void test("a tab a page opens is of the page's application, and an emptied one of none", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  const child = new Tab();
  inheritPage(tab, child);
  followPages(child);
  child.goes(OTHER);
  assert.equal(ownPage(child, 1, []), true);
  pageEmptied(tab);
  assert.deepEqual([ownPage(tab, 1, []), readableFor(tab, 1)], [false, false]);
});

void test("a page opened to look at goes with its application, and one the person typed there stays", () => {
  const looksAt = (application: number) => {
    const tab = new Tab();
    tabOwners.bindSource(tab.id, application);
    followPages(tab);
    tab.opens(APPLY, "person");
    return tab;
  };
  const tab = looksAt(1);
  tab.goes(REVIEW);
  assert.deepEqual([ownPage(tab, 1, []), ownPage(tab, 2, [])], [true, false]);
  assert.equal(ownPage(tab, 2, [REVIEW]), false, "nor with a copy that has the same form");
  const popup = new Tab();
  inheritPage(tab, popup);
  followPages(popup);
  popup.goes(REVIEW);
  assert.equal(ownPage(popup, 1, []), true, "with the window its page opened");
  const empty = new Tab();
  tabOwners.bindSource(empty.id, 1);
  inheritPage(tab, empty);
  followPages(empty);
  empty.opens(OTHER, "person");
  assert.equal(ownPage(empty, 1, []), false, "but not what the person typed in an empty one");
  tab.opens(OTHER, "person");
  assert.equal(ownPage(tab, 1, []), false, "an address typed over it is the person's own page");
  tab.back();
  assert.equal(ownPage(tab, 1, []), true, "back on the page of the card");
  const failed = new Tab();
  tabOwners.bindSource(failed.id, 1);
  followPages(failed);
  opensPage(failed, APPLY, "person");
  openedNoPage(failed);
  failed.opens(APPLY, "person");
  assert.equal(ownPage(failed, 1, []), true, "also when its first load came to nothing");
});

void test("a tab that showed no page is told by what ApplyCalm opened in it, not by its page", () => {
  const tab = new Tab();
  followPages(tab);
  opensPage(tab, APPLY, "person");
  tab.starts(APPLY).emit("did-stop-loading");
  assert.deepEqual([lastOpened(tab), ownPage(tab, 1, [APPLY])], [APPLY, true]);
  assert.equal(ownPage(tab, 1, [OTHER]), false);
  pageEmptied(tab);
  assert.deepEqual([lastOpened(tab), ownPage(tab, 1, [APPLY])], [undefined, false]);
  tab.starts(REVIEW);
  assert.equal(lastOpened(tab), undefined);
});

void test("a crash stops the job whose page it ends, or whose opening it cuts off", () => {
  const first = new Tab();
  followPages(first);
  tabOwners.bindPrimary(first.id, 1);
  opensPage(first, APPLY, "agent");
  // Chromium says that the load stopped, and then that the page crashed.
  first.starts(APPLY).emit("did-stop-loading");
  assert.deepEqual([crashStops(first, 1), crashStops(first, 2)], [true, false]);
  const next = filling(1);
  tabOwners.bindPrimary(next.id, 2);
  assert.equal(crashStops(next, 2), false);
  opensPage(next, OTHER, "agent");
  next.starts(OTHER);
  // A load in a process of its own goes on as the page before crashes.
  assert.equal(crashStops(next, 2), false);
  next.emit("did-stop-loading");
  assert.equal(crashStops(next, 2), true);
  next.goes(REVIEW);
  assert.deepEqual([crashStops(next, 1), crashStops(next, 2)], [true, false]);
});

void test("a tab shows its last application's page until the next one's shows or crashes", () => {
  const tab = filling(1);
  let crashed = false;
  const user = () => pageUser(Object.assign(tab, { isCrashed: () => crashed }));
  assert.equal(user(), 1);
  tabOwners.bindPrimary(tab.id, 2);
  opensPage(tab, OTHER, "agent");
  tab.starts(OTHER);
  assert.equal(user(), 1, "the page before stands until the load shows");
  tab.goes(OTHER);
  assert.equal(user(), 2);
  tabOwners.bindPrimary(tab.id, 3);
  opensPage(tab, APPLY, "agent");
  tab.starts(APPLY).emit("did-stop-loading");
  assert.equal(user(), 2, "a load that came to nothing leaves it too");
  crashed = true;
  assert.equal(user(), 3, "the crash of the load is the next one's to see");
});
