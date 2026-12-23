// What tab-host.ts runs for frame-sites.e2e.ts: types in fields inside frames, with the page's own
// site confirmed, and then the board's beside it.
import { pressesOf, type Run, type Tab, takeOn } from "./tab-press.ts";

const FIELDS = ["Written name", "Drawn name", "Boxed name", "Board name", "Inner name"];

async function typesInEach(tab: Tab, confirmedSites: readonly string[]) {
  const answers: Record<string, unknown> = {};
  for (const name of FIELDS)
    answers[name] = await takeOn(tab, name, (ref) => ({ kind: "type", ref, text: "Mira Haddad" }), {
      confirmedSites,
    });
  return answers;
}

async function typedInFrames(tab: Tab) {
  const board = new URL(tab.run.page);
  board.hostname = "localhost";
  return {
    page: await typesInEach(tab, [tab.run.page]),
    both: await typesInEach(tab, [tab.run.page, board.href]),
  };
}

export const frameSitesOfTab = (run: Run): Promise<void> => pressesOf(run, typedInFrames);
