// Buttons that say they take a file and lead to no field the agent may use, on a real Chromium tab,
// and an upload the person stops halfway: no file goes in, and nothing leaves (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { fileButtonsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

/** A press that led to no field the agent may use, with what its page did instead. */
const none = (...got: string[]) => ({
  answer: { refused: "no_file_field" },
  got,
  pressed: 1,
  held: 0,
});
const unpressed = (answer: object) => ({ answer, got: [], pressed: 0, held: 0 });

void test("a button that opens no file field of its own gets no file", LIMIT, async () => {
  const address = forms.pageUrl("file-buttons");
  const folder = freshFolder("file-buttons-refused");
  const waits = { handoff: "button_needs_human", pagePosted: true, kept: false };
  assert.deepEqual(await fileButtonsInHost(folder, address, "file-buttons-refused"), {
    uploads: {
      // It sends the form as it is pressed, so it gets no file.
      "Upload letter": { answer: waits, got: [], pressed: 1, held: 1 },
      "Add attachment": none("menu"),
      "Attach resume": none(),
      "Browse files": { ...none(), answer: { refused: "sensitive_field" } },
      "Upload portfolio": none(),
      "Select a file": none("no picker"),
      // A button with no type sends its form, so it is the person's.
      "Upload transcript": unpressed({ refused: "not_a_file_field" }),
      // Each opens a field for a photo, which gets no CV.
      "Lebenslauf hochladen": none(),
      "Upload your CV": none(),
      "Upload CV and Easy Apply": unpressed({ refused: "not_a_file_field" }),
      // The person reads "Apply now" on it.
      "Upload my CV": unpressed({ refused: "not_a_file_field" }),
      // The button, the field's label and the field's own name ask for something else.
      "Upload photo": none(),
      "Choose a file": none(),
      "Upload a document": { ...none(), answer: { refused: "sensitive_field" } },
    },
    // Its field takes no Word file, which no read shows, so the agent hears the types and tries again.
    word: { ...none(), answer: { refused: "other_file_type", takes: ".pdf, application/rtf" } },
    thenPdf: { answer: { acted: true }, got: ["pdf cv.pdf", "sent pdf"], pressed: 1, held: 0 },
    persons: { answer: { refused: "persons_tab" }, got: [], pressed: 1, held: 0 },
    later: { answer: { refused: "persons_tab" }, got: [], pressed: 1, held: 0 },
    away: unpressed({ handoff: "site_not_confirmed" }),
    bySocket: unpressed({ refused: "no_file_field" }),
  });
  const sent = forms.requests.filter(({ method }) => method !== "GET").map(({ path }) => path);
  assert.deepEqual(sent, ["/file/pdf"]);
});
