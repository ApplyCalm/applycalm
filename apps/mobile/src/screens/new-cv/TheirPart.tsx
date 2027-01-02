import { useTranslation } from "react-i18next";
import { Quoted } from "../../parts/Quoted.tsx";
import { type Kind, theirWords } from "./review-words.ts";

interface TheirPartProps {
  /** Undefined where the computer has nothing else than the person read. */
  readonly there: string | undefined;
  readonly kind: Kind;
}

/** What the computer has in a part of a card that the person changed here too. */
export function TheirPart({ there, kind }: TheirPartProps) {
  const { t } = useTranslation();
  if (there === undefined) return null;
  return <Quoted title={t("cvs.theirs")} text={theirWords(t, kind, there)} />;
}
