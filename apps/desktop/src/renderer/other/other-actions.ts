// What the buttons of the cards do for an application of another computer: each press goes there
// once, and a card keeps what the person wrote until that computer has it.
import type { OpenJob } from "@applycalm/core/phone-side/open-job";
import type { Press } from "@applycalm/core/phone-side/press";
import { useMemo } from "react";
import type { CardActions } from "../workspace/card-actions.ts";

type Answer = Extract<Press, { readonly name: "answerQuestion" }>["input"];

export function useOtherActions(application: string, open: OpenJob): CardActions {
  return useMemo(() => {
    const answers = async (input: Answer) =>
      (await open.press({ name: "answerQuestion", input })) ? undefined : ("notTaken" as const);
    return {
      answerSite: (answer) =>
        void open.press({ name: "answerSite", input: { application, ...answer } }),
      answerQuestion: (number, text, save) => answers({ application, number, text, save }),
      leaveBlank: (number) => answers({ application, number, blank: true }),
      answerChoice: (number, choice, save) => answers({ application, number, choice, save }),
    };
  }, [application, open]);
}
