import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import FileCheck from "lucide-react-native/icons/file-check";
import FileText from "lucide-react-native/icons/file-text";
import Send from "lucide-react-native/icons/send";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import type { Screens } from "../../app.tsx";
import { joined } from "../../isolated.ts";
import {
  approval,
  changesUnder,
  commentsIn,
  commentsPress,
  type CvChanges,
  offeredIn,
  ownGoes,
  type Review,
  sending as sendingFile,
} from "../../jobs/cv-review.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Rows } from "../../parts/Rows.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
import type { CardOf } from "./card.ts";
import { CvChange, type ReviewProps } from "./CvChange.tsx";
import { revising, sendsAgain } from "./waits.ts";

/** What the computer puts between the parts of a heading in the CV. */
const PART = " · ";

/** Which file goes, as rows of one choice where the person gave a file of their own. */
function Files({ open, off, changes, review }: ReviewProps) {
  const { t } = useTranslation();
  const { original } = changes;
  const made = offeredIn(changes).length === 0 ? t("job.cv.madeUnchanged") : t("job.cv.made");
  if (original === undefined)
    return (
      <View style={{ padding: SPACE.l }}>
        <Words weight="medium">{t("sentFile.made")}</Words>
        <Words size="small" tone="inkMuted">
          {made}
        </Words>
      </View>
    );
  const own = ownGoes(changes, review);
  const choose = (next: boolean) => open.move(sendingFile(changes, review, next));
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("cv.file")}>
      <Rows>
        <Choice
          label={t("sentFile.own")}
          note={original.name}
          chosen={own}
          disabled={off}
          onChoose={() => choose(true)}
        />
        <Choice
          label={t("sentFile.made")}
          note={made}
          chosen={!own}
          disabled={off}
          onChoose={() => choose(false)}
        />
      </Rows>
    </View>
  );
}

/** The file this employer gets, and its pages. */
function FileCard(props: ReviewProps) {
  const { t } = useTranslation();
  const { job, off, changes } = props;
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const { original, pictured } = changes;
  if (original === undefined && pictured !== true) return null;
  return (
    <Card title={t("cv.file")}>
      <Files {...props} />
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        {original === undefined ? null : (
          <>
            {original.hasText ? null : (
              <Marked icon={TriangleAlert} tone="attention" text={t("sentFile.noText")} />
            )}
            <Words size="small" tone="inkMuted">
              {offeredIn(changes).length === 0 ? t("cv.fileHintUnchanged") : t("cv.fileHint")}
            </Words>
          </>
        )}
        {pictured === true ? (
          <Button
            icon={FileText}
            label={t("job.pages.see")}
            disabled={off}
            onPress={() => navigation.navigate("cvPages", { application: job.application })}
          />
        ) : null}
      </View>
    </Card>
  );
}

/** Approve CV. Once the person wrote a comment, sending it is the step's one main action, and so is
 * trying again after a stop, which sends the comments again. */
function Answer({ job, open, off, changes, review }: ReviewProps) {
  const { t } = useTranslation();
  const { application } = job;
  const commented = commentsIn(changes, review).length > 0;
  const again = sendsAgain(job);
  const send = () => {
    Keyboard.dismiss();
    void open.press(commentsPress(application, changes, review));
  };
  return (
    <View style={{ gap: SPACE.m }}>
      {changes.asked === true && !again ? (
        <Words tone="inkMuted">{t("cv.unansweredYet")}</Words>
      ) : null}
      {commented ? (
        <Button
          kind="main"
          icon={Send}
          pointing
          label={t("cv.sendComments")}
          disabled={off}
          onPress={send}
        />
      ) : null}
      <Button
        kind={commented || again ? "plain" : "main"}
        icon={FileCheck}
        label={t("workspace.approveCv")}
        disabled={off}
        onPress={() => void open.press(approval(application, changes, review))}
      />
    </View>
  );
}

interface CvProps extends CardOf {
  readonly changes: CvChanges;
  readonly review: Review;
}

/** The changes the agent proposes to the CV, the file that goes, and Approve CV. */
export function CvCard(props: CvProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { job, changes } = props;
  const atWork = revising(job);
  const all: ReviewProps = { ...props, revising: atWork };
  return (
    <>
      {offeredIn(changes).length === 0 ? <Words>{t("cv.unchanged")}</Words> : null}
      {changes.sections.map((section) => (
        <Card key={section.heading} title={joined(section.heading.split(PART), language)}>
          {changesUnder(section).map((change) => (
            <CvChange key={change.index} {...all} change={change} />
          ))}
        </Card>
      ))}
      {atWork ? null : (
        <>
          <FileCard {...all} />
          <Answer {...all} />
        </>
      )}
    </>
  );
}
