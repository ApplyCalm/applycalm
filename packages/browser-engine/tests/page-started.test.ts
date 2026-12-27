// Which document of a tab the person or a fill began a form in (Next 942), on a tab played by its
// history and its events. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { followStarted, markStarted, startedOn, visitOf } from "../src/page-started.ts";
import { createTabOwners } from "../src/tab-owners.ts";

const FORM = "https://jobs.example.com/oak/apply";
const THANKS = "https://jobs.example.com/oak/thanks";
const BLANK = "about:blank";

/** A tab whose history holds the addresses it went to, as Chromium's does. */
class Tab extends EventEmitter {
  entries = [{ url: BLANK }];
  active = 0;
  readonly navigationHistory = {
    getAllEntries: () => this.entries,
    getActiveIndex: () => this.active,
  };
  constructor() {
    super();
    followStarted(this);
  }
  #put(url: string, replaces: boolean) {
    if (!replaces) this.active += 1;
    this.entries = [...this.entries.slice(0, this.active), { url }];
  }
  goes(url: string, replaces = false) {
    this.#put(url, replaces);
    this.emit("did-navigate", {}, url);
  }
  /** The page changes its own address, and stays the same page. */
  swaps(url: string) {
    this.#put(url, false);
    this.emit("did-navigate-in-page", {}, url, true);
  }
  back(by = -1) {
    this.active += by;
    this.emit("did-navigate", {}, this.entries[this.active]?.url);
  }
  /** A load of `url` fails, and Chromium's error page takes the place of the page before. */
  fails(url: string) {
    this.#put(url, false);
    this.emit("did-fail-load", {}, -105, "", url, true);
  }
  /** A load that turned out a download, or was stopped, leaves the page as it is. */
  stops(url: string) {
    this.emit("did-fail-load", {}, -3, "", url, true);
  }
}

function started() {
  const tab = new Tab();
  tab.goes(FORM);
  assert.equal(startedOn(tab), false);
  markStarted(tab);
  return tab;
}

void test("a form stays started while its own page shows, whoever has the tab meanwhile", () => {
  const tab = started();
  const owners = createTabOwners();
  const visit = visitOf(tab);
  // Archive and its undo, and a typed address that turns out a download, move no page.
  owners.bindPrimary(10, 1);
  owners.leaveOwner(1);
  owners.returnOwner(1);
  owners.movesOn(10);
  tab.stops(THANKS);
  tab.swaps(`${FORM}#step-2`);
  assert.deepEqual([startedOn(tab), visitOf(tab)], [true, visit]);
});

void test("another document is a new one, and Back brings the started one again", () => {
  const tab = started();
  const visit = visitOf(tab);
  tab.goes(THANKS);
  assert.equal(startedOn(tab), false, "the site's thanks hold nothing to lose");
  assert.notEqual(visitOf(tab), visit);
  tab.back();
  assert.equal(startedOn(tab), true);
  tab.back(1);
  assert.equal(startedOn(tab), false);
});

void test("an address that did not open takes the page's place, and an emptied tab forgets all", () => {
  const tab = started();
  tab.fails(THANKS);
  assert.equal(startedOn(tab), false);
  const other = started();
  other.goes(BLANK);
  other.entries = [{ url: BLANK }];
  other.active = 0;
  assert.equal(startedOn(other), false);
  other.goes(FORM);
  assert.equal(startedOn(other), false, "the same form opened anew has nothing in it");
});
