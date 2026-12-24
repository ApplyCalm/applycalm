import { splitAddress } from "../../live/address.ts";
import type { LivePage } from "../../live/live-page.ts";
import type { PageShown } from "../../live/page-shown.ts";
import { Sheet } from "../../parts/Sheet.tsx";
import { ListChoices } from "./ListChoices.tsx";
import { PageMessage } from "./PageMessage.tsx";
import { TabChoices } from "./TabChoices.tsx";

interface LiveSheetProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** Whether the person asked for the tabs, and what ends that. */
  readonly choosing: boolean;
  readonly onChosen: () => void;
}

/**
 * What stands over the page: its own message first, as it waits for that, then the list the person
 * opened, then its tabs. An iPhone shows one sheet at a time, so all of them share this one.
 */
export function LiveSheet({ page, shown, choosing, onChosen }: LiveSheetProps) {
  const { box, list, tabs = [], tab, yours, answering } = shown;
  if (box !== undefined && yours) {
    const answers = (ok: boolean) => page.answers(ok);
    return (
      <Sheet onClose={() => answers(box.kind === "alert")}>
        <PageMessage
          key={box.id}
          {...{ box }}
          site={splitAddress(tab?.address ?? "").site}
          ready={!answering}
          onAnswer={answers}
        />
      </Sheet>
    );
  }
  if (list !== undefined) {
    const closes = () => page.picks(undefined);
    return (
      <Sheet onClose={closes}>
        <ListChoices key={list.id} list={list} onPick={(at) => page.picks(at)} onClose={closes} />
      </Sheet>
    );
  }
  if (!choosing) return null;
  return (
    <Sheet onClose={onChosen}>
      <TabChoices
        tabs={tabs}
        shown={tab?.id}
        onChoose={(id) => page.choose(id)}
        onClose={onChosen}
      />
    </Sheet>
  );
}
