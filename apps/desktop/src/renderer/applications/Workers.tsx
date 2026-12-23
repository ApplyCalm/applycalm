import { useTranslation } from "react-i18next";
import { ContentText } from "@applycalm/ui";
import type { Kept } from "../preview/model.ts";
import { AgentName } from "../workspace/AgentName.tsx";
import { HelperStanding } from "../workspace/Helper.tsx";
import { taskOf } from "../workspace/helper-words.ts";

/** Each agent that worked on the application, with the helpers it asked under its name. */
export function Workers({ workers }: { readonly workers: NonNullable<Kept["workers"]> }) {
  const { t } = useTranslation();
  return (
    <ul data-part="workers" className="flex flex-col gap-3 text-body">
      {workers.map(({ agent, helpers }) => (
        <li key={JSON.stringify(agent)} className="flex flex-col gap-2">
          <AgentName wrap agent={agent} />
          {helpers.length === 0 ? null : (
            <ul className="flex flex-col gap-2 border-s border-line ps-3 text-small">
              {helpers.map((helper) => (
                <li key={helper.id}>
                  <ContentText className="wrap-anywhere">{taskOf(t, helper)}</ContentText>
                  <HelperStanding helper={helper} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
