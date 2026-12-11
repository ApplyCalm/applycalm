// The agent's acts on the board's form in its frame from another site (ARCHITECTURE §4.3 to
// §4.5), on a tab run as snapshot.e2e.ts runs one. They stand in a file of their own, as the two
// together pass the 400 lines a file may hold (AGENTS.md, rule 11).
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

type ReadRun = Awaited<ReturnType<typeof readInHost>>;
const ran: ReadRun[] = [];
before(async () => {
  ran.push(await readInHost(freshFolder("snapshot-board"), forms.pageUrl("employer")));
}, LIMIT);

function snapshotResult(): ReadRun {
  const [first] = ran;
  if (first === undefined) throw new Error("The tab host gave nothing");
  return first;
}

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
    // The page, the form's frame and the notice written into the form are on the employer's host,
    // and the frame between them is on the board's.
    const [employerSite, boardSite] = [
      new URL(employer).origin,
      new URL(forms.pageUrl("employer")),
    ];
    boardSite.hostname = "localhost";
    const nested = [employerSite, boardSite.origin, employerSite, employerSite];
    assert.deepEqual(board["nestedOrigins"], nested);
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

void test("the host never came to the front while the tests ran", neverInFront);
