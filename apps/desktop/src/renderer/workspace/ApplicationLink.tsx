// The name of another application of the person's in a line or a card, which opens it.
import { FOCUS } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import type { LookedApplication } from "../../shared/looked-at.ts";
import { applicationName } from "./looked-words.ts";

export function ApplicationLink({ to }: { readonly to: LookedApplication }) {
  const { t } = useTranslation();
  return (
    <a
      href={`#workspace/${to.id}`}
      className={`min-w-0 rounded-control text-link wrap-anywhere underline underline-offset-2 ${FOCUS}`}
    >
      {applicationName(t, to)}
    </a>
  );
}
