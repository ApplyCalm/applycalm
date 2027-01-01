import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { Sheet } from "../../parts/Sheet.tsx";
import type { HeldForm } from "@applycalm/core/phone-side/waits";
import { ListChoices } from "./ListChoices.tsx";
import { HandBackQuestion } from "./HandBackQuestion.tsx";
import { PageMessage } from "./PageMessage.tsx";
import { SendForm } from "./SendForm.tsx";
import { TabChoices } from "./TabChoices.tsx";

interface LiveSheetProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** The form of this page that waits for Send it. */
  readonly form: HeldForm | undefined;
  /** What the person asked for: the tabs, or to send the form of that name. */
  readonly over: Over | undefined;
  readonly onOver: () => void;
}

export type Over = "tabs" | { readonly form: string };

/**
 * What stands over the page: its own message first, as it waits for that, then the list the person
 * opened, then what a button asked for. An iPhone shows one sheet at a time, so all share this one.
 */
export function LiveSheet({ page, shown, form, over, onOver }: LiveSheetProps) {
  const { box, list, tabs = [], tab, yours, answering } = shown;
  if (box !== undefined && yours) {
    const answers = (ok: boolean) => page.answers(ok);
    return (
      <Sheet shows={`box ${box.id}`} onClose={() => answers(box.kind === "alert")}>
        <PageMessage key={box.id} {...{ box }} ready={!answering} onAnswer={answers} />
      </Sheet>
    );
  }
  if (list !== undefined) {
    const closes = () => page.picks(undefined);
    return (
      <Sheet shows={`list ${list.id}`} onClose={closes}>
        <ListChoices key={list.id} list={list} onPick={(at) => page.picks(at)} onClose={closes} />
      </Sheet>
    );
  }
  const { question } = shown;
  if (question !== undefined && yours)
    return (
      <Sheet shows={question} onClose={() => void page.answerHandBack("cancel", question)}>
        <HandBackQuestion onAnswer={(answer) => void page.answerHandBack(answer, question)} />
      </Sheet>
    );
  if (over === "tabs")
    return (
      <Sheet shows="tabs" onClose={onOver}>
        <TabChoices
          tabs={tabs}
          shown={tab?.id}
          onChoose={(id) => page.choose(id)}
          onClose={onOver}
        />
      </Sheet>
    );
  // A form that takes the place of the one they asked about needs a press of its own.
  if (form === undefined || over?.form !== form.form || !yours) return null;
  const sends = () => {
    onOver();
    void page.sendsForm(form.form);
  };
  return (
    <Sheet shows={`form ${form.form}`} onClose={onOver}>
      <SendForm form={form} onSend={sends} onClose={onOver} />
    </Sheet>
  );
}
