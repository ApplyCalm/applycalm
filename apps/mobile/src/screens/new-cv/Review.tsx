import CircleAlert from "lucide-react-native/icons/circle-alert";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import { isolated } from "../../isolated.ts";
import { fieldsIn, type NewCvDraft, readDraft } from "../../jobs/new-cv-draft.ts";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Page } from "../../parts/Page.tsx";
import { Question } from "../../parts/Question.tsx";
import { SectionTitle } from "../../parts/SectionTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { NewCvNow } from "../../use.ts";
import { LeavingReview } from "./LeavingReview.tsx";
import { NewCvPinned } from "./NewCvPinned.tsx";
import { Group, type ReviewFields } from "./ReviewEntries.tsx";
import { ContactPart, CvPart, HeldPart, LinksPart } from "./ReviewFacts.tsx";

interface DiscardProps {
  readonly file: string;
  readonly off: boolean;
  readonly busy: boolean;
  readonly onDiscard: () => void;
}

/** Removes the file with all that was found in it, once the person said yes. */
function Discard({ file, off, busy, onDiscard }: DiscardProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        kind="danger"
        label={t("newCv.review.discard")}
        busy={busy}
        disabled={off}
        onPress={() => setAsking(true)}
      />
      {asking ? (
        <Question
          danger
          title={t("newCv.review.discardAsk")}
          help={t("newCv.review.discardHelp", { file: isolated(file) })}
          yes={t("newCv.review.discard")}
          off={off}
          onYes={() => {
            setAsking(false);
            onDiscard();
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}

function Groups({ draft, fields }: { readonly draft: NewCvDraft; readonly fields: ReviewFields }) {
  const { t } = useTranslation();
  const { groups } = draft.base.review;
  const parts = [
    { title: t("profile.experience"), groups: groups.filter(({ role }) => role !== "") },
    { title: t("newCv.review.others"), groups: groups.filter(({ role }) => role === "") },
  ];
  return parts.map(({ title, groups: here }) =>
    here.length === 0 ? null : (
      <View key={title} style={{ gap: SPACE.s }}>
        <SectionTitle>{title}</SectionTitle>
        <View style={{ gap: SPACE.m }}>
          {here.map((group, at) => (
            // Two jobs of a file may both have no entries, so the place tells them apart.
            <Group key={`${at} ${group.entries[0]?.id ?? ""}`} group={group} fields={fields} />
          ))}
        </View>
      </View>
    ),
  );
}

interface ReviewProps {
  readonly now: NewCvNow;
  readonly draft: NewCvDraft;
}

/** How often Save was pressed, and the fields it could not take the last time. One that comes after
 * that is not wrong before the next Save. */
interface Met {
  readonly tries: number;
  readonly names: readonly string[];
}

/** The fields of the review as they stand, and the press that saves them. */
function useFields({ now: { open, sending, told }, draft }: ReviewProps) {
  const [met, setMet] = useState<Met>({ tries: 0, names: [] });
  const values = fieldsIn(draft);
  const read = readDraft(draft);
  const wrong = "problems" in read ? read.problems : {};
  const problems = Object.fromEntries(
    Object.entries(wrong).filter(([name]) => met.names.includes(name)),
  );
  // While nobody knows what became of a Save, a change would not be in it.
  const busy = sending !== undefined || draft.base.saving === true || told === "lost";
  const fields: ReviewFields = {
    get: (name) => values[name] ?? "",
    write: open.write,
    off: busy,
    problems,
    first: { field: met.names[0], tries: met.tries },
    theirs: draft.theirs,
  };
  const save = () => {
    Keyboard.dismiss();
    setMet({ tries: met.tries + 1, names: Object.keys(wrong) });
    void open.save();
  };
  return { fields, save };
}

/** Says what the person looks at, and that nothing of it is saved yet. */
function Intro({ file }: { readonly file: string }) {
  const { t } = useTranslation();
  return (
    <Outside>
      <Words size="title" weight="bold" heading>
        {t("newCv.review.title")}
      </Words>
      <Words>{t("newCv.review.intro", { file: isolated(file) })}</Words>
      <Words size="small" tone="inkMuted">
        {t("newCv.review.stays")}
      </Words>
    </Outside>
  );
}

/** What the AI found in the file, for the person to check before any of it is saved. */
export function Review({ now, draft }: ReviewProps) {
  const { t } = useTranslation();
  const { fields, save } = useFields({ now, draft });
  const { open, old, sending, told } = now;
  const { review, file, saving } = draft.base;
  const part = { review, fields };
  return (
    <Page
      pinnedScrolls
      pinned={
        <>
          <NewCvPinned now={now} />
          {saving === true && sending !== "save" && told !== "lost" ? (
            <Banner icon={CircleAlert} tone="attention" text={t("newCv.review.savingThere")} />
          ) : null}
        </>
      }
      footer={
        <Button
          kind="main"
          label={sending === "save" ? t("newCv.review.saving") : t("newCv.review.save")}
          busy={sending === "save"}
          disabled={old || fields.off}
          onPress={save}
        />
      }
    >
      <LeavingReview draft={draft} get={fields.get} off={sending !== undefined} />
      <Intro file={file.name} />
      <CvPart {...part} />
      <ContactPart {...part} />
      <LinksPart {...part} />
      <Groups draft={draft} fields={fields} />
      <HeldPart review={review} />
      <Outside>
        <Words size="small" tone="inkMuted">
          {t("newCv.review.later")}
        </Words>
        <Words size="small" tone="inkMuted">
          {t("newCv.review.whichFile")}
        </Words>
      </Outside>
      <Discard
        file={file.name}
        off={old || fields.off}
        busy={sending === "drop"}
        onDiscard={() => void open.drop()}
      />
    </Page>
  );
}
