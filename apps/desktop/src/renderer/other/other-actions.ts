// What the buttons of the cards do for an application of another computer: each press goes there
// once, and a card keeps what the person wrote until that computer has it.
import type { OpenJob } from "@applycalm/core/phone-side/open-job";
import type { Press } from "@applycalm/core/phone-side/press";
import { useMemo } from "react";
import type { CardActions } from "../workspace/card-actions.ts";
import { openSite } from "./other-now.ts";
import { otherJobRoute, otherPageRoute } from "./other-route.ts";

type Answer = Extract<Press, { readonly name: "answerQuestion" }>["input"];

interface ActionsOf extends NonNullable<CardActions["there"]> {
  readonly application: string;
  readonly open: OpenJob;
}

export function useOtherActions({ application, open, computer, off }: ActionsOf): CardActions {
  return useMemo(() => {
    const answers = async (input: Answer) =>
      (await open.press({ name: "answerQuestion", input })) ? undefined : ("notTaken" as const);
    return {
      there: { computer, off },
      answerSite: (answer) =>
        void open.press({ name: "answerSite", input: { application, ...answer } }),
      openAskedSite: async (card) => {
        const opened = await openSite({ application, ...card });
        // The person can have gone elsewhere by the time the page is open there.
        if (opened && location.hash === `#${otherJobRoute(application)}`)
          location.hash = otherPageRoute(application);
        return opened;
      },
      answerQuestion: (number, text, save) => answers({ application, number, text, save }),
      leaveBlank: (number) => answers({ application, number, blank: true }),
      answerChoice: (number, choice, save) => answers({ application, number, choice, save }),
      chooseCv: (cv, language) =>
        void open.press({ name: "chooseCv", input: { application, cv, language } }),
      skip: () => void open.press({ name: "skipJob", input: application }),
    };
  }, [application, open, computer, off]);
}
