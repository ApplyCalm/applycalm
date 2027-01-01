import { MessageCircle, Trash2 } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, ContentText, Icon, IconButton, TextField } from "@applycalm/ui";
import { CV_COMMENT_MAX } from "../../shared/cv-ask.ts";
import { directionOf } from "../../shared/settings.ts";
import { useLanguage } from "../i18n.ts";
import { closed, deleted, drafted, finished } from "./cv-comments.ts";
import type { CvKeep } from "./cv-keep.ts";

interface CommentProps {
  readonly live: CvKeep;
  /** The change's place in the tailoring's list. */
  readonly index: number;
  /** The button that opens the box, which takes the focus back once the box is gone. */
  readonly opener: RefObject<HTMLButtonElement | null>;
}

/** Opens the box for a comment on the change `line` describes. */
export function CommentButton({
  live,
  index,
  opener,
  line,
}: CommentProps & { readonly line: string }) {
  const { t } = useTranslation();
  const open = live.comments.drafts.has(index);
  return (
    <IconButton
      ref={opener}
      icon={MessageCircle}
      name={t("cv.comment")}
      aria-describedby={line}
      aria-expanded={open}
      disabled={live.saving}
      size="small"
      onClick={() =>
        live.comment((now) =>
          open ? closed(now, index) : drafted(now, index, now.finished.get(index) ?? ""),
        )
      }
    />
  );
}

/** The box, with T3 Code's keys: Cmd or Ctrl with Enter finishes the comment, Escape closes it. */
function CommentBox({ live, index, opener, draft }: CommentProps & { readonly draft: string }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  // It opens on the person's press, or as they left it when they come back to the application.
  const fresh = useRef(document.activeElement === opener.current);
  useEffect(() => {
    if (fresh.current) box.current?.querySelector("textarea")?.focus();
  }, []);
  const leave = (by: typeof closed) => {
    live.comment((now) => by(now, index));
    opener.current?.focus();
  };
  const canAdd = !live.saving && draft.trim() !== "";
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const finishes = event.key === "Enter" && (event.metaKey || event.ctrlKey);
    if (!finishes && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (finishes ? canAdd : !live.saving) leave(finishes ? finished : closed);
  };
  return (
    <div ref={box} onKeyDown={onKeyDown} className="mt-2 flex flex-col gap-2">
      <TextField
        label={t("cv.commentLabel")}
        description={t("cv.commentHint")}
        defaultValue={draft}
        multiline
        rows={2}
        maxLength={CV_COMMENT_MAX}
        disabled={live.saving}
        onChange={(text) => live.comment((now) => drafted(now, index, text))}
      />
      <div className="flex justify-end gap-2">
        <Button kind="plain" size="small" disabled={live.saving} onClick={() => leave(closed)}>
          {t("cv.commentCancel")}
        </Button>
        <Button size="small" disabled={!canAdd} onClick={() => leave(finished)}>
          {t("cv.commentAdd")}
        </Button>
      </div>
    </div>
  );
}

interface WordsProps {
  readonly text: string;
  readonly tone: string;
  /** Whether the agent has it. */
  readonly says: string;
  readonly children?: ReactNode;
}

/** A comment as the agent reads it. */
function CommentWords({ text, tone, says, children }: WordsProps) {
  return (
    <div data-comment="" className="mt-2 flex items-start gap-2 rounded-control bg-sunken p-2">
      <Icon icon={MessageCircle} className={`mt-0.5 ${tone}`} />
      <div className="min-w-0 flex-1">
        <ContentText className="whitespace-pre-wrap wrap-anywhere">{text}</ContentText>
        <p className="text-ink-muted">{says}</p>
      </div>
      {children}
    </div>
  );
}

/** A comment the agent has and has not answered, under its line. */
export function SentComment({ text }: { readonly text: string }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <div lang={language} dir={directionOf(language)}>
      <CommentWords text={text} tone="text-ink-muted" says={t("other.cv.commentSent")} />
    </div>
  );
}

/** The person's comment on a change, under its line: the open box, or the words they finished. */
export function LineComment(props: CommentProps) {
  const { live, index, opener } = props;
  const { t } = useTranslation();
  const language = useLanguage();
  const draft = live.comments.drafts.get(index);
  const text = live.comments.finished.get(index);
  if (draft === undefined && text === undefined) return null;
  return (
    // The sheet reads in the CV's language, and the comment is the person's word to the agent.
    <div lang={language} dir={directionOf(language)}>
      {draft === undefined ? (
        <CommentWords text={text ?? ""} tone="text-link" says={t("cv.commentUnsent")}>
          <IconButton
            icon={Trash2}
            name={t("cv.commentDelete")}
            disabled={live.saving}
            size="small"
            onClick={() => {
              live.comment((now) => deleted(now, index));
              opener.current?.focus();
            }}
          />
        </CommentWords>
      ) : (
        <CommentBox {...props} draft={draft} />
      )}
    </div>
  );
}
