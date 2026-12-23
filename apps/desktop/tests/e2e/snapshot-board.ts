// What snapshot.e2e.ts checks of the agent's acts on the board's form in its frame from another
// site (ARCHITECTURE §4.3 to §4.5), on that file's one run of the tab. It stands in a file of its
// own, as the two together pass the 400 lines a file may hold (AGENTS.md, rule 11).
import assert from "node:assert/strict";
import { Schema } from "effect";
import type { FormServer } from "../forms/server.ts";

const text = Schema.decodeUnknownSync(Schema.String);
const ACTED = { acted: true };

type Board = Readonly<Record<string, unknown>>;

/** Checks what the agent's acts on the board's form got in `board`, a run on `forms`. */
export function checkBoard(board: Board, forms: FormServer): void {
  const employer = forms.pageUrl("employer");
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
  checkSites(board, employer);
  assert.match(
    text(board["afterNotConfirmed"]),
    /textbox "First name \*"(?: \[active\])? \[required\] \[ref=f\d+e\d+\]$/m,
  );
  for (const done of ["firstName", "lastName", "email", "why", "authorized", "moveOn", "upload"])
    assert.deepEqual(board[done], ACTED, done);
  assert.deepEqual(board["noOption"], { refused: "no_such_option" });
  // An act whose turn ended found the field and changed nothing: the first name stays Rana.
  assert.equal(board["late"], "The turn has ended.");
  const tree = text(board["tree"]);
  assert.match(tree, /textbox "First name \*" \[required\] \[ref=f\d+e\d+\]: Rana$/m);
  // The line break was refused, so the last name is the one typed before it.
  assert.match(
    tree,
    /textbox "Last name \*"(?: \[active\])? \[required\] \[ref=f\d+e\d+\]: Haddad$/m,
  );
  assert.match(
    tree,
    /textbox "Email \*" \[required\] \[ref=f\d+e\d+\]: rana\.haddad@example\.com$/m,
  );
  assert.match(
    tree,
    /textbox "Why do you want to work at Orchard Lane\? \*" \[required\] \[ref=f\d+e\d+\]: Line one/,
  );
  assert.match(tree, /option "Yes" \[selected\]/);
  assert.equal(board["uploaded"], "cv.pdf");
  checkUploads(board);
}

/** Layer 6 on the board's acts: the frame's site, the page's around it and a frame's frames. */
function checkSites(board: Board, employer: string): void {
  // The form's frame is from localhost, so with only the employer's own site confirmed, the field
  // is handed to the person and stays empty. The answer says that the page holding the frame is on
  // the site, with the frame's address to ask about, and neither when that page is off the site too.
  const form = new URL("/greenhouse", employer);
  form.hostname = "localhost";
  const asked = { handoff: "site_not_confirmed", pageConfirmed: true, frame: form.href };
  assert.deepEqual(board["notConfirmed"], asked);
  assert.deepEqual(board["noSite"], { handoff: "site_not_confirmed" });
  // A card on the employer's host at another port confirms neither the page nor the frame.
  assert.deepEqual(board["otherPort"], { handoff: "site_not_confirmed" });
  // The form in a frame of a confirmed site's frame, in a page off the site: the page is off it.
  assert.deepEqual(board["nestedFrame"], { handoff: "site_not_confirmed" });
  // The page, the form's frame and the notice written into the form are on the employer's host,
  // and the frame between them is on the board's.
  const employerSite = new URL(employer).origin;
  const boardSite = new URL(employer);
  boardSite.hostname = "localhost";
  const nested = [employerSite, boardSite.origin, employerSite, employerSite];
  assert.deepEqual(board["nestedOrigins"], nested);
}

/** The uploads the guard refuses: each out of the application's folder, or no file. */
function checkUploads(board: Board): void {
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
}
