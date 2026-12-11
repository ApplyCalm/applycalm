// The relay and the snapshot on a real tab (ARCHITECTURE §4.2 and §4.5), as the owner chose on
// 2026-12-02: an employer's page from the local form server, whose application form sits in a
// frame from another site. tab-host.ts runs the tab in an Electron of its own, never shown.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { readInHost } from "./tab-host-run.ts";

// The bundle ID of Electron's own app, which runs tab-host.ts.
const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const text = Schema.decodeUnknownSync(Schema.String);
const ACTED = { acted: true };
const Page = Schema.Struct({ address: Schema.String, title: Schema.String, tree: Schema.String });
const treeOf = (read: unknown) =>
  Schema.decodeUnknownSync(Schema.Struct({ read: Page }))(read).read.tree;
const Failure = Schema.fromJsonString(Schema.Struct({ message: Schema.String }));
// LinkedIn's host, which tab-host.ts maps to the local form server, and its made-up page.
const linkedIn = () => {
  const account = new URL("/account", forms.pageUrl("employer"));
  account.hostname = "www.linkedin.com";
  return { address: account.href, title: "Orchard Lane account" };
};

type ReadRun = Awaited<ReturnType<typeof readInHost>>;
const ran: ReadRun[] = [];
before(async () => {
  // Run the full tab-host scenario once and reuse its output across every assertion, as held.e2e.ts does.
  ran.push(await readInHost(freshFolder("snapshot"), forms.pageUrl("employer")));
}, LIMIT);

function snapshotResult(): ReadRun {
  const [first] = ran;
  if (first === undefined) throw new Error("The tab host gave nothing");
  return first;
}

void test(
  "the agent reads an employer's page through the relay, its framed form with refs",
  LIMIT,
  () => {
    const employer = forms.pageUrl("employer");
    const result = snapshotResult();
    assert.deepEqual(result.blank, { refused: "no_page" });
    const { address, title, tree } = result.employer.read;
    assert.equal(address, employer);
    assert.equal(title, "Careers at Orchard Lane");
    assert.match(tree, /heading "Careers at Orchard Lane" \[level=1\] \[ref=e\d+\]/);
    // The board's form is in the frame, so its fields carry a frame's refs.
    for (const field of ["First name", "Last name", "Email"])
      assert.match(tree, new RegExp(`textbox "${field}.*" \\[ref=f\\d+e\\d+\\]`), field);
    assert.match(tree, /button "Submit application" \[ref=f\d+e\d+\]/);
    // A frame from LinkedIn is read as any other frame, as the owner chose on 2026-12-07.
    const withWidget = result.widget.read.tree;
    assert.ok(forms.requests.some((request) => request.path === "/account"));
    assert.match(withWidget, /paragraph \[ref=f\d+e\d+\]: Signed out/);
    assert.match(withWidget, /textbox "First name.*" \[ref=f\d+e\d+\]/);
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
  },
);

void test(
  "the agent reads the page with ac_browser_snapshot, on LinkedIn as on any other site",
  LIMIT,
  () => {
    const employer = forms.pageUrl("employer");
    const { tools } = snapshotResult();
    // Codex asks before a tool that is not read-only, and ApplyCalm allows its own server's call.
    const byName = tools.listed.tools.toSorted((a, b) => a.name.localeCompare(b.name));
    assert.deepEqual(byName, [
      {
        name: "ac_browser_act",
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
      {
        name: "ac_browser_navigate",
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
      {
        name: "ac_browser_snapshot",
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
    ]);
    assert.equal(tools.onEmployer.isError, false);
    const page = Schema.decodeUnknownSync(Page)(tools.onEmployer.structuredContent);
    assert.equal(page.address, employer);
    assert.equal(page.title, "Careers at Orchard Lane");
    assert.match(page.tree, /textbox "First name.*" \[ref=f\d+e\d+\]/);
    assert.match(page.tree, /paragraph \[ref=f\d+e\d+\]: Signed out/);
    assert.equal(tools.onLinkedIn.isError, false);
    const { tree, ...posting } = Schema.decodeUnknownSync(Page)(tools.onLinkedIn.structuredContent);
    assert.deepEqual(posting, linkedIn());
    assert.match(tree, /paragraph \[ref=[a-z0-9]+\]: Signed out/);
  },
);

void test(
  "the agent opens the job link with ac_browser_navigate, and nothing it names itself",
  LIMIT,
  () => {
    const employer = forms.pageUrl("employer");
    const { tools } = snapshotResult();
    assert.equal(tools.toJob.isError, false);
    assert.deepEqual(tools.toJob.structuredContent, {
      address: employer,
      title: "Careers at Orchard Lane",
    });
    assert.equal(tools.toUnknown.isError, true);
    const unknown = Schema.decodeUnknownSync(Failure)(tools.toUnknown.content[0]?.text);
    assert.match(unknown.message, /no link/);
    // A target of a kind the tool does not take is refused by its schema, and nothing loads.
    const written = tools.toWritten;
    assert.ok(written.error !== undefined || written.result?.isError === true);
    assert.ok(!forms.requests.some((request) => request.path === "/agent-wrote-this"));
  },
);

void test(
  "the agent fills a field with ac_browser_act, and its click on Submit goes to the person",
  LIMIT,
  () => {
    const { tools } = snapshotResult();
    assert.equal(tools.typed.isError, false);
    assert.deepEqual(tools.typed.structuredContent, { acted: true });
    const message = (called: typeof tools.clicked) =>
      Schema.decodeUnknownSync(Failure)(called.content[0]?.text).message;
    assert.equal(tools.clicked.isError, true);
    assert.match(message(tools.clicked), /the person/);
    assert.equal(tools.unknown.isError, true);
    assert.match(message(tools.unknown), /no element/);
    // An action of a kind the tool does not take is refused by its schema.
    const hovered = tools.hovered;
    assert.ok(hovered.error !== undefined || hovered.result?.isError === true);
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
  },
);

void test("a page that never ends loading is read once its document is there", LIMIT, () => {
  const { still } = snapshotResult();
  assert.equal(still.loading, true, "the page had ended loading, so the test showed nothing");
  assert.equal(still.read.read.title, "Orchard Lane news");
  assert.match(
    still.read.read.tree,
    /paragraph \[ref=[a-z0-9]+\]: The spring planting guide is out\./,
  );
});

void test(
  "the agent opens the job link, and a link of the page by its address, never by a click",
  LIMIT,
  () => {
    const { navigated } = snapshotResult();
    const links = forms.pageUrl("links");
    assert.deepEqual(navigated["toJob"], {
      opened: { address: links, title: "Jobs at Orchard Lane" },
    });
    // A click on "Apply" would post an application, so no attempt to submit shows that it was not
    // clicked.
    assert.deepEqual(navigated["toApply"], {
      opened: {
        address: forms.pageUrl("greenhouse"),
        title: "Job Application for Support Engineer at Orchard Lane",
      },
    });
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
    assert.deepEqual(navigated["stale"], { refused: "unknown_link" });
    assert.deepEqual(navigated["notARef"], { refused: "unknown_link" });
    // The link redirects to LinkedIn, which opens as any other site (owner, 2026-12-07).
    assert.deepEqual(navigated["toLinkedIn"], { opened: linkedIn() });
    // The link's own load, from this computer, carries the client hints, and the load it moves
    // on to, at a plain http address, carries none, as Chromium sends none there (§4.6).
    const moved = forms.requests.findIndex((request) => request.path === "/to-linkedin");
    const landed = forms.requests.slice(moved + 1).find((request) => request.path === "/account");
    assert.notEqual(forms.requests[moved]?.hints[0], "");
    assert.deepEqual(landed?.hints, ["", "", ""]);
    assert.match(JSON.stringify(navigated["toDownload"]), /^\{"failed":".+"\}$/);
    assert.deepEqual(navigated["namedHome"], { failed: "ERR_NAME_NOT_RESOLVED" });
    assert.deepEqual(navigated["unnamedHome"], { refused: "unnamed_host" });
    // A click on the link of a page with a <base> goes where the base says, and so does the tab.
    const board = new URL(forms.pageUrl("greenhouse"));
    board.hostname = "localhost";
    assert.deepEqual(navigated["based"], {
      opened: {
        address: board.href,
        title: "Job Application for Support Engineer at Orchard Lane",
      },
    });
  },
);

void test(
  "a page opened while the one before is still being parsed is opened, not the one before",
  LIMIT,
  () => {
    const { navigated } = snapshotResult();
    const next = new URL("/after-parsing", forms.pageUrl("employer")).href;
    assert.deepEqual(navigated["whileParsing"], {
      opened: { address: next, title: "After parsing" },
    });
  },
);

void test(
  "a link is found when its name makes Playwright quote its line, and one in a frame leads to the frame's site",
  LIMIT,
  () => {
    const { navigated } = snapshotResult();
    const application = "Job Application for Support Engineer at Orchard Lane";
    assert.deepEqual(navigated["quoted"], {
      opened: { address: forms.pageUrl("greenhouse"), title: application },
    });
    const onBoard = new URL(forms.pageUrl("greenhouse"));
    onBoard.hostname = "localhost";
    assert.deepEqual(navigated["framed"], {
      opened: { address: onBoard.href, title: application },
    });
  },
);

void test(
  "on a page that never ends loading, an address that leaves no new page answers, and the tab is read after",
  LIMIT,
  () => {
    const { navigated, downloads } = snapshotResult();
    const slow = forms.pageUrl("slow");
    const mail = forms.pageUrl("mail-us");
    assert.deepEqual(navigated["fromStillLoading"], {
      file: { opened: { refused: "download" }, read: slow },
      noContent: { opened: { failed: "ERR_TIMED_OUT" }, read: slow },
      mail: { opened: { opened: { address: mail, title: "Mail us" } } },
    });
    // The file is saved where the tab places it, with no dialog, here and by the link opened before.
    const saved = { name: "cv.pdf", completed: true, text: "%PDF-1.4" };
    assert.deepEqual(downloads, [saved, saved]);
  },
);

void test(
  "an address that never answers ends at the limit, a page that asks to stay keeps the tab, a read that gets nothing ends at its limit (Next 36), and a read waits for a framed form that answers late, and to its limit for one that never does",
  LIMIT,
  () => {
    const { navigated, limited, lateForms, crashed, crashedLoading } = snapshotResult();
    const employer = forms.pageUrl("employer");
    assert.deepEqual(navigated["blocked"], {
      neverAnswers: { failed: "ERR_TIMED_OUT" },
      afterNever: employer,
      stays: { refused: "page_asks_to_stay" },
      stayedOn: employer,
      closing: { failed: "ERR_TIMED_OUT" },
    });
    assert.deepEqual(limited, {
      noBody: { refused: "read_timed_out" },
      neverAnswers: { refused: "read_timed_out" },
    });
    assert.match(treeOf(lateForms.late), /textbox "First name.*" \[ref=f\d+e\d+\]/);
    assert.deepEqual(lateForms.never, { refused: "read_timed_out" });
    assert.match(treeOf(lateForms.madeDuringLoad), /textbox "First name.*" \[ref=f\d+e\d+\]/);
    // A wait on a frame leaves Playwright detached when its reader closes, and throws nothing when
    // the renderer crashes (council on #110).
    assert.deepEqual([lateForms.attachedAfterClose, crashed], [false, { ended: true, thrown: [] }]);
    // Nor when it crashes while its page waits on a navigation, as the owner saw on 2026-12-04.
    assert.deepEqual(crashedLoading, { thrown: [] });
    // Empty frames on a page that never ends loading hold no read.
    assert.match(treeOf(lateForms.blankFrames.madeBefore), /textbox "First name" \[ref=e\d+\]/);
    assert.match(treeOf(lateForms.blankFrames.madeDuring), /textbox "First name" \[ref=e\d+\]/);
  },
);

void test(
  "a move between pages asked for during an act waits for the act to end (Next 37)",
  LIMIT,
  () => {
    const { navigated } = snapshotResult();
    assert.deepEqual(navigated["duringAct"], {
      acted: ACTED,
      moved: { opened: { address: forms.pageUrl("links"), title: "Jobs at Orchard Lane" } },
    });
  },
);

void test(
  "the agent fills the board's form in its frame, and no act of its submits the form",
  LIMIT,
  () => {
    const employer = forms.pageUrl("employer");
    const { board } = snapshotResult().acted;
    assert.deepEqual(board["opened"], {
      opened: { address: employer, title: "Careers at Orchard Lane" },
    });
    // The agent tried every way to press Submit on the filled form, and nothing reached its action.
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
    assert.deepEqual(board["lineBreak"], { refused: "line_break_in_field" });
    for (const pressed of ["click", "enter", "space"])
      assert.deepEqual(board[pressed], { handoff: "button_needs_human" }, pressed);
    assert.deepEqual(board["typeSubmit"], { refused: "not_a_field" });
    assert.deepEqual(board["checkSubmit"], { refused: "not_a_choice" });
    assert.deepEqual(board["selectSubmit"], { refused: "not_a_choice" });
    assert.deepEqual(board["uploadSubmit"], { refused: "not_a_file_field" });
    // Layer 6: the form's frame is from localhost, so with only the employer's own site
    // confirmed, the field is handed to the person and stays empty. The answer says that the page
    // holding the frame is on the site, and says nothing of it when that page is off the site too.
    assert.deepEqual(board["notConfirmed"], { handoff: "site_not_confirmed", pageConfirmed: true });
    assert.deepEqual(board["noSite"], { handoff: "site_not_confirmed" });
    // A card on the employer's host at another port confirms neither the page nor the frame.
    assert.deepEqual(board["otherPort"], { handoff: "site_not_confirmed" });
    // The form in a frame of a confirmed site's frame, in a page off the site: the page is off it.
    assert.deepEqual(board["nestedFrame"], { handoff: "site_not_confirmed" });
    assert.match(
      text(board["afterNotConfirmed"]),
      /textbox "First name \*"(?: \[[a-z]+\])* \[ref=f\d+e\d+\]$/m,
    );
    for (const done of ["firstName", "lastName", "email", "why", "authorized", "moveOn", "upload"])
      assert.deepEqual(board[done], ACTED, done);
    assert.deepEqual(board["noOption"], { refused: "no_such_option" });
    // An act whose turn ended found the field and changed nothing: the first name stays Rana.
    assert.equal(board["late"], "The turn has ended.");
    const tree = text(board["tree"]);
    assert.match(tree, /textbox "First name \*" \[ref=f\d+e\d+\]: Rana$/m);
    // The line break was refused, so the last name is the one typed before it.
    assert.match(tree, /textbox "Last name \*"(?: \[[a-z]+\])* \[ref=f\d+e\d+\]: Haddad$/m);
    assert.match(tree, /textbox "Email \*" \[ref=f\d+e\d+\]: rana\.haddad@example\.com$/m);
    assert.match(
      tree,
      /textbox "Why do you want to work at Orchard Lane\? \*" \[ref=f\d+e\d+\]: Line one/,
    );
    assert.match(tree, /option "Yes" \[selected\]/);
    assert.equal(board["uploaded"], "cv.pdf");
    // A link out of the folder, a file a page gave, a folder, a path up and out, and a full path.
    assert.deepEqual(board["uploadLink"], { refused: "outside_application_folder" });
    assert.deepEqual(board["uploadDownload"], { refused: "in_downloads" });
    assert.deepEqual(board["uploadFolder"], { refused: "not_a_file" });
    // A path out of the folder is refused before the disk is asked, so the answer never tells
    // the agent whether a file there exists.
    assert.deepEqual(board["uploadUp"], { refused: "outside_application_folder" });
    assert.deepEqual(board["uploadUpMissing"], { refused: "outside_application_folder" });
    assert.deepEqual(board["uploadAbsolute"], { refused: "outside_application_folder" });
    // A ref the latest read did not show names nothing, and no selector reaches a locator.
    assert.deepEqual(board["selector"], { refused: "unknown_element" });
    assert.deepEqual(board["notInRead"], { refused: "unknown_element" });
  },
);

void test(
  "the agent ticks a box and a choice and scrolls, a ref of a page left behind names nothing, and a choice whose page sends its form to a new window goes to the person",
  LIMIT,
  () => {
    const { consent } = snapshotResult().acted;
    assert.deepEqual(consent["opened"], {
      opened: { address: forms.pageUrl("consent"), title: "Before you apply" },
    });
    assert.deepEqual(consent["unread"], { refused: "not_read" });
    assert.deepEqual(consent["stale"], { refused: "unknown_element" });
    // Every key press asks where it lands, as the owner chose on 2026-12-02, so no radio moved.
    assert.deepEqual(consent["arrow"], { handoff: "site_not_confirmed" });
    assert.doesNotMatch(text(consent["afterArrow"]), /radio "[^"]*" \[checked\]/);
    for (const done of ["agree", "phone", "scroll"]) assert.deepEqual(consent[done], ACTED, done);
    // A dropdown that is not a <select> needs clicks, so the act is refused and the tab stays the
    // agent's, as the owner chose on 2026-12-04.
    const listed = { refused: "drawn_list" };
    assert.deepEqual(consent["country"], listed);
    // A tick on an option of a list the page draws, or on a box in one, chooses in it too, even
    // when the option is an <option>, when the page moves the box into the list after the read, and
    // when it hides the list, whose role is a list of words, which holds the box across a shadow
    // root or a slot, around a form whose field hides the form's parent, or around a shadow root
    // another window made.
    const ticked = ["optionTicked", "boxInList", "realOption", "movedBox", "tokenList"];
    const hidden = ["shadowBox", "slottedBox", "hiddenParent", "otherWindow"];
    for (const name of [...ticked, ...hidden]) assert.deepEqual(consent[name], listed, name);
    assert.doesNotMatch(
      text(consent["tree"]),
      /(?:option "(?:Arabic|French)"|checkbox "(?:English|German|Italian|Dutch|Swedish|Finnish|Norwegian)") \[checked/,
    );
    // A fill Playwright would pass from the box the agent named to a label's control is refused,
    // as is one it would focus on the editable around it, from a text area made with a prefix or
    // through a form that hides its editing too, an act on a form whose fields hide its methods or
    // editing, but for a box moved into a list, and an upload from an unknown element whose tag
    // reads "INPUT" to its label's file field, while a fill on an input inside an editable stays on
    // the input.
    const elsewhere = Array.from({ length: 8 }, () => ({ refused: "acts_elsewhere" }));
    const held = ["", "", "", "", "", "", ACTED, "Cairo"];
    assert.deepEqual([consent["elsewhere"], consent["after"]], [[...elsewhere, listed], held]);
    // The choice is made, and the form the page then sends is the person's to send (§4.4).
    const posted = { handoff: "button_needs_human", pagePosted: true };
    assert.deepEqual([consent["posting"], consent["chose"]], [posted, "March"]);
    // A turn of the wheel that makes the page send its form hands it over too.
    assert.deepEqual(consent["wheelPosted"], posted);
    // With ten tabs open, the tab refuses the post at its limit, and the person still hears of it.
    assert.deepEqual(consent["atLimit"], posted);
    // A press the person made before the agent's act sends nothing the page posts after it (§4.4).
    assert.deepEqual([consent["afterPressChose"], consent["afterPressPost"]], [ACTED, "refused"]);
    // A popup's form that the agent's act on the first tab sends goes nowhere, though the person
    // had just pressed in the popup (§4.4).
    assert.deepEqual([consent["popupChose"], consent["popupPath"]], [ACTED, "/choice-posts-here"]);
    // Nor does one that a page the agent opens in the first tab sends as it loads.
    assert.equal(consent["movePath"], "/choice-posts-here");
    // Nor does a form the first tab sends into the popup by its name, as the press was the popup's,
    // to an address with a fragment too, which the request leaves out.
    const HELPER = "/choice-posts-here";
    const named = [consent["namedPath"], consent["namedHashPath"], consent["namedGonePath"]];
    assert.deepEqual(named, [HELPER, HELPER, HELPER]);
    const tree = text(consent["tree"]);
    assert.match(tree, /checkbox "I agree to the privacy notice" \[checked\]/);
    assert.match(tree, /radio "Phone" \[checked\]/);
    assert.match(tree, /radio "Email" \[ref=/);
    assert.ok(Schema.decodeUnknownSync(Schema.Number)(consent["scrolled"]) > 0);
  },
);

void test(
  "the person's click or key outside the agent's acts gives them the tab, in a frame from another site too",
  LIMIT,
  () => {
    const { owned } = snapshotResult();
    // The agent's own act clicks the box, which is no input of the person's.
    assert.deepEqual(owned.consent.check, ACTED);
    assert.equal(owned.consent.afterAgent, 0);
    assert.deepEqual(owned.consent.mayBefore, {});
    // The person's click gives them the tab once, and the agent acts and moves it no more.
    assert.equal(owned.consent.afterClick, 1);
    assert.deepEqual(owned.consent.late, { refused: "The tab is the person's now." });
    assert.deepEqual(owned.consent.mayAfter, { refused: "The tab is the person's now." });
    assert.equal(owned.consent.afterSecondClick, 1);
    // The owner says whose the tab is, so the app shows the person's popup at once (council, #115).
    assert.deepEqual(owned.consent.persons, { before: false, afterClick: true });
    // A key, and a click that focused a field of the board's frame from localhost, each give the
    // tab to the person, as does a key while an act runs on another page. Input after the agent
    // handed it over, or after the watch stopped, takes nothing.
    assert.deepEqual(owned.employer, {
      key: 1,
      inFrame: 1,
      focused: true,
      afterHandOver: 0,
      personsAfterHandOver: true,
      afterStop: 0,
      duringActElsewhere: 1,
    });
    // The click that takes the tab only takes it, and Hand back ends the presses before it. A form
    // in an `<object>` frame is weighed as one in a frame is.
    const later = "/choice-posts-later";
    const here = "/choice-posts-here";
    const posts = { afterTake: later, afterNextPress: "/sent", afterHandBack: later };
    const handedBack = { beforeTurn: later };
    assert.deepEqual(owned.posts, { ...posts, ...handedBack, inObject: here });
    // A move that waited for its turn while the tab went to the person opens nothing.
    assert.deepEqual(owned.taken, {
      moved: { refused: "The tab is the person's now." },
      stayedOn: forms.pageUrl("consent"),
    });
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
