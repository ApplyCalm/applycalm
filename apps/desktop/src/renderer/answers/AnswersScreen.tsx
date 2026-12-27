import { useContext, useEffect, useState } from "react";
import type { SavedAnswer } from "../../shared/answers.ts";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import { type PageAddress, PageAddressContext } from "../frame/page-address.ts";
import { useRead } from "../use-read.ts";
import type { SettingsState } from "../use-settings.ts";
import { type AnswerSaves, AnswersPages } from "./AnswersPages.tsx";
import { SavedAnswers } from "./SavedAnswers.tsx";

type Loaded = { readonly answers: readonly SavedAnswer[] } | { readonly failed: true };

async function readAnswers(): Promise<Loaded> {
  try {
    return { answers: await window.applycalm.listSavedAnswers() };
  } catch (error) {
    // The page says the answers were not read. The cause goes to the developer console.
    console.error(error);
    return { failed: true };
  }
}

type Bridge = Pick<ApplyCalmBridge, "editSavedAnswer" | "removeSavedAnswer">;

/**
 * The edit and the removal of the screen at `route`. After each one the page goes back to Saved
 * answers, which reads the answers again, unless the person left the form while it saved. `shown`
 * marks while this screen shows, so a save that ends after they left and reopened the same form
 * moves nothing.
 */
function answerSaves(bridge: Bridge, route: string, address: PageAddress) {
  let showing = false;
  const back = () => {
    if (showing && address.current() === `#${route}`) address.go("#answers");
  };
  const saves: AnswerSaves = {
    edit: async (edit) => {
      await bridge.editSavedAnswer(edit);
      back();
    },
    remove: async (id) => {
      await bridge.removeSavedAnswer(id);
      back();
    },
  };
  const shown = () => {
    showing = true;
    return () => {
      showing = false;
    };
  };
  return { saves, shown };
}

/** Saved answers as the main process keeps them in the workspace's SQLite file. */
export function AnswersScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const address = useContext(PageAddressContext);
  const [saving] = useState(() => answerSaves(window.applycalm, route, address));
  useEffect(() => saving.shown(), [saving]);
  // Root gives each address its own screen, so the answers are read again after each save.
  const { loaded, again } = useRead(readAnswers);
  if (loaded === undefined || "failed" in loaded)
    return (
      <SavedAnswers
        route={route}
        state={state}
        answers={undefined}
        readAgain={loaded === undefined ? undefined : again}
      />
    );
  return (
    <AnswersPages
      route={route}
      path={route.split("/").slice(1)}
      state={state}
      answers={loaded.answers}
      saves={saving.saves}
      query=""
    />
  );
}
