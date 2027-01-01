import type { PhoneJob } from "@applycalm/core/phone-link/job";
import Pencil from "lucide-react-native/icons/pencil";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import type { Draft } from "@applycalm/core/phone-side/open-job";
import { ANSWER_MAX } from "@applycalm/core/phone-side/press";
import { directionOf } from "../../languages.ts";
import { nameOfLanguage, UNKNOWN_LANGUAGE } from "../../language-names.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Field } from "../../parts/Field.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Option } from "../../parts/Option.tsx";
import { OwnSide } from "../../parts/OwnSide.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import { type Typing, useEndOfTyping, useOverKeyboard } from "../../parts/use-over-keyboard.ts";
import { Words } from "../../parts/Words.tsx";
import { useDirection, useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { needMark } from "../need-words.ts";
import type { CardOf } from "./card.ts";

type Asked = PhoneJob["questions"][number];

interface QuestionProps extends CardOf {
  readonly asked: Asked;
}

/** The saved answer the draft translates, so the person can compare the two before they send. */
function Original({ text, language: code }: NonNullable<Asked["original"]>) {
  const { t } = useTranslation();
  const language = useLanguage();
  const name = nameOfLanguage(code, language);
  return (
    <View style={{ gap: SPACE.s }}>
      <Quoted
        title={
          name === undefined
            ? t("question.originalUnknown")
            : t("question.original", { language: name })
        }
        text={text}
      />
      <Words size="small" tone="inkMuted">
        {code === UNKNOWN_LANGUAGE ? t("question.maybeTranslated") : t("question.translated")}
      </Words>
    </View>
  );
}

/** What the person wrote stays with the application until the computer has it. */
function useDraft({ open, asked }: QuestionProps): [Draft, (draft: Draft) => void] {
  const [draft, setDraft] = useState(
    () => open.draft(asked.number) ?? { text: asked.draft, save: false },
  );
  const write = (next: Draft) => {
    open.write(asked.number, next);
    setDraft(next);
  };
  return [draft, write];
}

/** An answer of Yes or No alone, which sends at once, as on the computer. */
function YesNo({ asked, open, job, off, save }: QuestionProps & { readonly save: boolean }) {
  const { t } = useTranslation();
  const answer = (choice: "yes" | "no") =>
    void open.press({
      name: "answerQuestion",
      input: { application: job.application, number: asked.number, save, choice },
    });
  return (
    <View style={{ gap: SPACE.m }}>
      <Button
        label={t("question.yes")}
        hint={asked.question}
        disabled={off}
        onPress={() => answer("yes")}
      />
      <Button
        label={t("question.no")}
        hint={asked.question}
        disabled={off}
        onPress={() => answer("no")}
      />
    </View>
  );
}

interface AnswerProps extends QuestionProps {
  readonly draft: Draft;
  readonly write: (draft: Draft) => void;
}

/** The field for an answer in the person's own words. */
function Own({ asked, sending, draft, write, typing }: AnswerProps & { readonly typing: Typing }) {
  const { t } = useTranslation();
  const picks = (asked.options ?? []).length > 0;
  const label = picks ? t("question.other") : t("question.answer");
  useEndOfTyping(typing);
  return (
    <View style={{ gap: SPACE.s }}>
      {picks ? null : (
        <Words size="small" weight="strong" tone="inkMuted">
          {label}
        </Words>
      )}
      <Field
        {...typing}
        label={label}
        accessibilityHint={asked.question}
        autoFocus={picks && draft.text === ""}
        editable={!sending}
        value={draft.text}
        maxLength={ANSWER_MAX}
        onChange={(text) => write({ ...draft, text })}
      />
    </View>
  );
}

/** Whether to keep the answer, and the button that sends it. */
function SendAnswer({ asked, open, job, off, sending, draft, write }: AnswerProps) {
  const { t } = useTranslation();
  const { text, save } = draft;
  const card = { application: job.application, number: asked.number };
  const send = () => {
    Keyboard.dismiss();
    const input = { ...card, save, text: text.trim() };
    void open.press({ name: "answerQuestion", input });
  };
  const leaveBlank = () => {
    Keyboard.dismiss();
    void open.press({ name: "answerQuestion", input: { ...card, blank: true } });
  };
  return (
    <>
      {asked.saveable ? <Save {...{ draft, write, sending }} /> : null}
      <View style={{ gap: SPACE.m }}>
        <Button
          kind="main"
          label={t("question.send")}
          hint={asked.question}
          disabled={off || text.trim() === ""}
          onPress={send}
        />
        {asked.optionalDemographic ? (
          <Button
            kind="text"
            label={t("question.leaveBlank")}
            hint={asked.question}
            disabled={off}
            onPress={leaveBlank}
          />
        ) : null}
      </View>
    </>
  );
}

interface OptionsProps extends AnswerProps {
  readonly options: readonly string[];
  readonly own: boolean;
  readonly onOwn: (own: boolean) => void;
}

/** The form's own options, which start at the side the form's language does, and a last one for the
 * person's own words, which is the app's. */
function Options({ options, own, onOwn, asked, off, draft, write }: OptionsProps) {
  const { t } = useTranslation();
  const direction = directionOf(options.join(" "), directionOf(asked.question, useDirection()));
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={asked.question}
      style={{ gap: SPACE.s }}
    >
      {options.map((option) => (
        <Option
          key={option}
          label={option}
          direction={direction}
          chosen={!own && option === draft.text}
          disabled={off}
          onChoose={() => {
            onOwn(false);
            write({ ...draft, text: option });
          }}
        />
      ))}
      <Option
        label={t("question.other")}
        icon={Pencil}
        chosen={own}
        disabled={off}
        onChoose={() => {
          if (own) return;
          onOwn(true);
          write({ ...draft, text: "" });
        }}
      />
    </View>
  );
}

/** An answer the person picks or writes, and then sends. The keyboard leaves all of it in view from
 * the field to Send answer. */
function Answer(props: AnswerProps) {
  const { asked, draft } = props;
  const { options = [] } = asked;
  const { part, onLayout, typing } = useOverKeyboard();
  const [own, setOwn] = useState(() => draft.text !== "" && !options.includes(draft.text));
  const picks = options.length > 0;
  return (
    <>
      {picks ? <Options {...props} {...{ options, own }} onOwn={setOwn} /> : null}
      <View ref={part} collapsable={false} onLayout={onLayout} style={{ gap: SPACE.l }}>
        {own || !picks ? <Own {...props} typing={typing} /> : null}
        <SendAnswer {...props} />
      </View>
    </>
  );
}

function Save({ draft, write, sending }: Pick<AnswerProps, "draft" | "write" | "sending">) {
  const { t } = useTranslation();
  return (
    <Toggle
      label={t("question.save")}
      on={draft.save}
      disabled={sending}
      onTurn={(save) => write({ ...draft, save })}
    />
  );
}

/** What the agent asks, and the person's answer. */
export function QuestionCard(props: QuestionProps) {
  const { t } = useTranslation();
  const { asked, sending } = props;
  const [draft, write] = useDraft(props);
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...needMark("question")} text={t("job.asks")} state />
        <OwnSide of={asked.question}>
          <Words size="heading" weight="strong" heading>
            {asked.question}
          </Words>
        </OwnSide>
        {asked.original === undefined ? null : <Original {...asked.original} />}
        {asked.yesNo === true ? (
          <>
            {asked.saveable ? <Save {...{ draft, write, sending }} /> : null}
            <YesNo {...props} save={draft.save} />
          </>
        ) : (
          <Answer {...props} {...{ draft, write }} />
        )}
      </View>
    </Card>
  );
}
