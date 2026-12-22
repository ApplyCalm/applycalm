// Whose page each tab shows (ARCHITECTURE §4.5), on a tab played by its history and its events.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import {
  agentWorksOn,
  followPages,
  handedTo,
  inheritPage,
  opensPage,
  ownPage,
  pageEmptied,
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
  readonly navigationHistory = {
    getAllEntries: () => this.entries,
    getActiveIndex: () => this.active,
  };
  getURL = () => this.entries[this.active]?.url ?? "";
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
  opensPage(tab, APPLY, "agent");
  tab.goes(APPLY);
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
  opensPage(tab, "https://jobs.example.com/j/4021", "agent");
  tab.goes("https://jobs.example.com/roles/4021/");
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
  tab.goes(OTHER);
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [false, true]);
  assert.equal(ownPage(tab, 1, []), false);
});

void test("Back brings the page of the application before, and Forward the other's", () => {
  const tab = filling(1);
  tabOwners.bindPrimary(tab.id, 2);
  opensPage(tab, OTHER, "agent");
  tab.goes(OTHER);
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
  opensPage(tab, OTHER, "person");
  tab.goes(OTHER);
  tab.goes("https://careers.example.org/fern/apply");
  assert.equal(ownPage(tab, 1, [APPLY]), false);
  // Its next turn may read it, as the person hands the tab back with it.
  assert.deepEqual([readableFor(tab, 1), readableFor(tab, 2)], [true, false]);
  agentWorksOn(tab);
  assert.equal(ownPage(tab, 1, []), true);
});

void test("the person's reload of the application's page leaves it the application's", () => {
  const tab = filling(1);
  opensPage(tab, APPLY, "person");
  tab.goes(APPLY, true);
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
    opensPage(tab, address, "person");
    tab.goes(address);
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
  opensPage(tab, APPLY, "person");
  tab.goes(APPLY);
  assert.equal(readableFor(tab, 3), false);
  handedTo(tab, 3);
  assert.equal(readableFor(tab, 3), true);
  const others = filling(1);
  handedTo(others, 3);
  assert.deepEqual([readableFor(others, 1), readableFor(others, 3)], [true, false]);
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
