import MessageCircle from "lucide-react-native/icons/message-circle";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import { isolated } from "../../isolated.ts";
import {
  type Changed,
  type ChangedLine,
  COMMENT_MAX,
  commenting,
  type CvChanges,
  isKept,
  keeping,
  type Review,
} from "@applycalm/core/phone-side/cv-review";
import { Button } from "../../parts/Button.tsx";
import { Field } from "../../parts/Field.tsx";
import { IconButton } from "../../parts/IconButton.tsx";
import { OwnSide } from "../../parts/OwnSide.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import { useEndOfTyping, useOverKeyboard } from "../../parts/use-over-keyboard.ts";
import { Words, type WordsProps } from "../../parts/Words.tsx";
import { ICON, SPACE, TOUCH } from "../../theme/tokens.ts";
import type { CardOf } from "./card.ts";

export interface ReviewProps extends CardOf {
  readonly changes: CvChanges;
  readonly review: Review;
  /** The agent works on the person's comments, so nothing can be changed. */
  readonly revising: boolean;
}

/** The icon of the button at its end stands at the card's padding, and the button reaches past it. */
const ROW = {
  flexDirection: "row",
  alignItems: "center",
  gap: SPACE.m,
  marginEnd: (ICON.alone - TOUCH) / 2,
} as const;

interface CaptionedProps extends Pick<WordsProps, "tone" | "struck"> {
  readonly caption: string;
  readonly children: string;
}

/** A line of the CV, or a comment on one, under the word that says what it is. */
function Captioned({ caption, children, ...look }: CaptionedProps) {
  return (
    <View style={{ gap: SPACE.xs }}>
      <Words size="small" tone="inkMuted">
        {caption}
      </Words>
      <OwnSide of={children}>
        <Words {...look}>{children}</Words>
      </OwnSide>
    </View>
  );
}

/** What a change does to a line. A line that leaves the CV is struck, and so is a dropped offer. */
function LineOf({ line, kept }: { readonly line: ChangedLine; readonly kept: boolean }) {
  const { t } = useTranslation();
  const gone = kept ? ({ struck: true, tone: "danger" } as const) : {};
  const offered = kept ? {} : ({ struck: true, tone: "inkMuted" } as const);
  if (line.change.kind === "removed")
    return (
      <Captioned caption={t("job.cv.removed")} {...gone}>
        {line.text}
      </Captioned>
    );
  if (line.was === undefined)
    return (
      <Captioned caption={t("job.cv.added")} {...offered}>
        {line.text}
      </Captioned>
    );
  return (
    <>
      <Captioned caption={t("job.cv.before")} {...gone}>
        {line.was}
      </Captioned>
      <Captioned caption={t("job.cv.after")} {...offered}>
        {line.text}
      </Captioned>
    </>
  );
}

interface CommentProps extends ReviewProps {
  readonly index: number;
  readonly text: string;
}

/** What the person asks the agent to do otherwise. It is sent with the others, by Send comments. */
function Comment({ open, sending, review, index, text }: CommentProps) {
  const { t } = useTranslation();
  const { part, onLayout, typing } = useOverKeyboard();
  const [typed, setTyped] = useState(false);
  useEndOfTyping(typing);
  const turn = (on: boolean) => {
    setTyped(on);
    (on ? typing.onFocus : typing.onBlur)();
  };
  const write = (next: string | undefined) => open.set(commenting(review, index, next));
  return (
    <View ref={part} collapsable={false} onLayout={onLayout} style={{ gap: SPACE.s }}>
      <Words size="small" weight="strong" tone="inkMuted">
        {t("cv.commentLabel")}
      </Words>
      <Field
        onFocus={() => turn(true)}
        onBlur={() => turn(false)}
        autoFocus={text === ""}
        label={t("cv.commentLabel")}
        accessibilityHint={t("cv.commentHint")}
        editable={!sending}
        value={text}
        maxLength={COMMENT_MAX}
        onChange={write}
      />
      <View style={ROW}>
        <Words size="small" tone="inkMuted" fills>
          {text.trim() === "" ? t("cv.commentHint") : t("job.cv.unsent")}
        </Words>
        <IconButton
          icon={Trash2}
          label={t("cv.commentDelete")}
          disabled={sending}
          onPress={() => write(undefined)}
        />
      </View>
      {typed ? <Button label={t("job.cv.typed")} onPress={() => Keyboard.dismiss()} /> : null}
    </View>
  );
}

interface ChangeProps extends ReviewProps {
  readonly change: Changed;
}

/** The person's own part of a change: the switch, and a comment that asks for another one. */
function Decide(props: ChangeProps) {
  const { t } = useTranslation();
  const { open, off, changes, review, change } = props;
  const { index, lines } = change;
  const text = review.comments.get(index);
  const about = lines.map((line) => line.text).join(" ");
  return (
    <View style={{ marginBottom: -SPACE.s }}>
      <View style={ROW}>
        <Toggle
          fills
          label={t("cv.keep")}
          hint={about}
          on={isKept(changes, review, index)}
          disabled={off}
          onTurn={(kept) => open.move(keeping(review, index, kept))}
        />
        <IconButton
          icon={MessageCircle}
          label={t("cv.comment")}
          hint={about}
          disabled={off || text !== undefined}
          onPress={() => open.set(commenting(review, index, ""))}
        />
      </View>
      {text === undefined ? null : <Comment {...props} {...{ index, text }} />}
    </View>
  );
}

/** One change of the CV: the line before and after, where it comes from, and whether it is kept. */
export function CvChange(props: ChangeProps) {
  const { t } = useTranslation();
  const { changes, review, change, revising } = props;
  const kept = isKept(changes, review, change.index);
  const sent = changes.asked === true ? review.sent : [];
  return (
    <View style={{ gap: SPACE.m, padding: SPACE.l }}>
      {change.lines.map((line, at) => (
        <LineOf key={`${at} ${line.text}`} {...{ line, kept }} />
      ))}
      {change.sources.map((source, at) => (
        <Words key={`${at} ${source}`} size="small" tone="inkMuted">
          {t("cv.from", { entry: isolated(source) })}
        </Words>
      ))}
      {sent
        .filter(({ index }) => index === change.index)
        .map(({ text }, at) => (
          <Captioned key={`${at} ${text}`} caption={t("cv.commentLabel")}>
            {text}
          </Captioned>
        ))}
      {revising ? (
        <Words size="small" weight="strong" tone="inkMuted">
          {kept ? t("cv.kept") : t("cv.dropped")}
        </Words>
      ) : (
        <Decide {...props} />
      )}
    </View>
  );
}
