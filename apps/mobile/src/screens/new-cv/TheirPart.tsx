import { useTranslation } from "react-i18next";
import { isolated } from "../../isolated.ts";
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
  const words = theirWords(t, kind, there);
  // A phone number has no letter that tells which way it is read.
  return <Quoted title={t("cvs.theirs")} text={kind === "fact" ? isolated(words) : words} />;
}
