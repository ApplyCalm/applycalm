import { CV_NAME_MAX, CV_SUMMARY_MAX, CV_TITLE_MAX } from "@applycalm/core/phone-link/cvs";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import { isChanged, problemsOf, typing } from "../jobs/cv-draft.ts";
import type { OpenCv } from "../jobs/open-cv.ts";
import { Button } from "../parts/Button.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import type { Screens } from "../screens.ts";
import { useCv } from "../use.ts";
import { CvPinned } from "./cv/CvPinned.tsx";
import {
  EntriesPart,
  LanguagePart,
  OwnFile,
  type PartProps,
  SkillsPart,
  TemplatePart,
} from "./cv/CvParts.tsx";
import { RemoveCv } from "./cv/RemoveCv.tsx";
import { TextPart } from "./cv/TextPart.tsx";
import { Leaving } from "./Leaving.tsx";

interface TextsProps extends PartProps {
  /** How often the person pressed Save, after which what is missing is said. */
  readonly tries: number;
}

/** What the CV says of itself. */
function Texts({ draft, write, off, tries }: TextsProps) {
  const { t } = useTranslation();
  const { form, theirs } = draft;
  const problems = problemsOf(draft);
  return (
    <>
      <TextPart
        short
        label={t("cvs.name")}
        hint={t("cvs.nameHint")}
        value={form.name}
        maxLength={CV_NAME_MAX}
        editable={!off}
        problem={tries > 0 && problems.name ? t("cvs.nameNeeded") : undefined}
        tries={problems.name ? tries : 0}
        theirs={theirs.name}
        onChange={(name) => write(typing(draft, { name }))}
      />
      <TextPart
        short
        label={t("cvs.titleOf")}
        hint={t("cvs.titleHint")}
        value={form.title}
        maxLength={CV_TITLE_MAX}
        editable={!off}
        theirs={theirs.title}
        onChange={(title) => write(typing(draft, { title }))}
      />
      <TextPart
        label={t("cvs.summary")}
        value={form.summary}
        editable={!off}
        tries={problems.summary && !problems.name ? tries : 0}
        problem={problems.summary ? t("cvs.summaryLong", { most: CV_SUMMARY_MAX }) : undefined}
        theirs={theirs.summary}
        onChange={(summary) => write(typing(draft, { summary }))}
      />
    </>
  );
}

/** The way to My profile. The form takes what the person changed there as they come back to it. */
function useToProfile(open: OpenCv, go: () => void): () => void {
  const there = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !there.current) return;
    there.current = false;
    open.renew();
  }, [focused, open]);
  return () => {
    there.current = true;
    go();
  };
}

/** The form of a CV, with one Save for all of it and the way to remove the CV at its foot. */
export function CvEdit({ route, navigation }: NativeStackScreenProps<Screens, "cvEdit">) {
  const { t } = useTranslation();
  const now = useCv(route.params.id);
  const [tries, setTries] = useState(0);
  const { draft, open, old, sending, end } = now;
  const over = draft === undefined;
  const focused = useIsFocused();
  useEffect(() => {
    if (!over) return;
    // The person removed the CV here, so they go back to the others.
    if (end === "removed") navigation.popToTop();
    else if (focused) navigation.goBack();
  }, [over, end, focused, navigation]);
  useEffect(() => open.drop, [open]);
  const toProfile = useToProfile(open, () => navigation.navigate("profile"));
  if (over) return <View style={{ flex: 1 }} />;
  const problems = problemsOf(draft);
  const save = () => {
    Keyboard.dismiss();
    setTries(tries + 1);
    if (!problems.name && !problems.summary) void open.save();
  };
  const part = { draft, write: open.write, off: sending !== undefined };
  return (
    <Page
      pinned={<CvPinned now={now} onForm />}
      footer={
        <Button
          kind="main"
          label={t("cvs.save")}
          disabled={old || sending !== undefined}
          onPress={save}
        />
      }
    >
      <Leaving unsaved={isChanged(draft)} help={t("cvs.dropHelp")} onDrop={open.drop} />
      <Texts {...part} tries={tries} />
      <LanguagePart {...part} />
      <TemplatePart {...part} />
      <EntriesPart {...part} onProfile={toProfile} />
      <SkillsPart {...part} />
      <Outside>
        {draft.base.file?.goes === true ? (
          <Words size="small" tone="inkMuted">
            {t("cvs.swaps")}
          </Words>
        ) : null}
        <Words size="small" tone="inkMuted">
          {t("cvs.keepFile")}
        </Words>
      </Outside>
      <OwnFile base={draft.base} old={old} />
      <RemoveCv cv={draft.base} open={open} off={old || sending !== undefined} />
    </Page>
  );
}
