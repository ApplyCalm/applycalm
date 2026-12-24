import type { PhoneJob } from "@applycalm/core/phone-link/job";
import Send from "lucide-react-native/icons/send";
import { use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, View } from "react-native";
import type { Draft } from "../../jobs/open-job.ts";
import { ANSWER_MAX } from "../../jobs/press.ts";
import { nameOfLanguage, UNKNOWN_LANGUAGE } from "../../language-names.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Field } from "../../parts/Field.tsx";
import { LiftOver, type Shown } from "../../parts/Page.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Tick } from "../../parts/Tick.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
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

/** While the person types, the page keeps the field and Send answer over the keyboard. */
function useOverKeyboard() {
  const part = useRef<Shown>(null);
  const typing = useRef(false);
  const lift = use(LiftOver);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", ({ endCoordinates }) => {
      if (typing.current && part.current !== null) lift(part.current, endCoordinates.screenY);
    });
    return () => shown.remove();
  }, [lift]);
  const onFocus = () => {
    typing.current = true;
    // Coming from another field, the keyboard is up already and tells nobody.
    const up = Keyboard.metrics();
    if (up && part.current !== null) lift(part.current, up.screenY);
  };
  const onBlur = () => {
    typing.current = false;
  };
  return { part, onFocus, onBlur };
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

/** An answer in the person's words. Where the form has options, the one picked is sent instead. */
function Answer({ asked, open, job, off, sending, draft, write }: AnswerProps) {
  const { t } = useTranslation();
  const { part, ...typing } = useOverKeyboard();
  const { options = [], number } = asked;
  const { text, save } = draft;
  const label = options.length === 0 ? t("question.answer") : t("question.other");
  const send = () => {
    Keyboard.dismiss();
    const input = { application: job.application, number, save, text: text.trim() };
    void open.press({ name: "answerQuestion", input });
  };
  return (
    <View ref={part} collapsable={false} style={{ gap: SPACE.l }}>
      <View style={{ gap: SPACE.s }}>
        <Words size="small" weight="medium" tone="inkMuted">
          {label}
        </Words>
        <Field
          {...typing}
          label={label}
          accessibilityHint={asked.question}
          editable={!sending}
          value={options.includes(text) ? "" : text}
          maxLength={ANSWER_MAX}
          onChange={(next) => write({ text: next, save })}
        />
      </View>
      {asked.saveable ? <Save {...{ draft, write, sending }} /> : null}
      <Button
        kind="main"
        icon={Send}
        pointing
        label={t("question.send")}
        hint={asked.question}
        disabled={off || text.trim() === ""}
        onPress={send}
      />
    </View>
  );
}

function Save({ draft, write, sending }: Pick<AnswerProps, "draft" | "write" | "sending">) {
  const { t } = useTranslation();
  return (
    <Tick
      label={t("question.save")}
      ticked={draft.save}
      disabled={sending}
      onTick={(save) => write({ ...draft, save })}
    />
  );
}

/** What the agent asks, and the person's answer. */
export function QuestionCard(props: QuestionProps) {
  const { asked, off, sending } = props;
  const [draft, write] = useDraft(props);
  const options = asked.yesNo === true ? [] : (asked.options ?? []);
  const answer =
    asked.yesNo === true ? (
      <>
        {asked.saveable ? <Save {...{ draft, write, sending }} /> : null}
        <YesNo {...props} save={draft.save} />
      </>
    ) : (
      <Answer {...props} {...{ draft, write }} />
    );
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Words weight="medium" heading>
          {asked.question}
        </Words>
        {asked.original === undefined ? null : <Original {...asked.original} />}
        {options.length === 0 ? answer : null}
      </View>
      {options.length === 0 ? null : (
        <View accessibilityRole="radiogroup" accessibilityLabel={asked.question}>
          {options.map((option) => (
            <Choice
              key={option}
              label={option}
              chosen={option === draft.text}
              disabled={off}
              onChoose={() => write({ ...draft, text: option })}
            />
          ))}
        </View>
      )}
      {options.length === 0 ? null : (
        <View style={{ gap: SPACE.l, padding: SPACE.l }}>{answer}</View>
      )}
    </Card>
  );
}
